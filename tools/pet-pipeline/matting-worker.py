#!/usr/bin/env python3
"""
Low-RAM, single-worker, checkpointed BiRefNet (birefnet-general-lite) Alpha Matting
+ Edge Defringe worker for SOP Law 5 (core_body_raw.png 512x512 RGBA).
"""
import gc
import json
import os
import resource
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
import scipy.ndimage as ndi
from PIL import Image
from rembg import new_session, remove


def estimate_border_bg(rgb: np.ndarray) -> np.ndarray:
    """Estimate dominant outer-frame background RGB from border strips."""
    top = rgb[:12, :, :].reshape(-1, 3)
    bot = rgb[-12:, :, :].reshape(-1, 3)
    left = rgb[:, :12, :].reshape(-1, 3)
    right = rgb[:, -12:, :].reshape(-1, 3)
    border = np.concatenate([top, bot, left, right], axis=0)
    return np.median(border, axis=0).astype(np.float32)


def defringe_and_clean(orig_rgb: np.ndarray, matte_rgba: np.ndarray) -> np.ndarray:
    """
    SOP Law 5 edge defringe:
    - Keeps opaque interior pixels (alpha >= 245) 100% untouched.
    - Unmixes background spill on semi-transparent border pixels (0 < alpha < 245).
    - Zeroes ultra-low alpha haze (< 10) to avoid dirty halo boxes on dark arenas.
    """
    out = matte_rgba.copy()
    alpha = out[:, :, 3].astype(np.float32) / 255.0
    bg = estimate_border_bg(orig_rgb)

    # Clear negligible background mist
    low_mask = out[:, :, 3] < 10
    out[low_mask] = 0

    # Defringe semi-transparent boundary pixels only
    edge_mask = (out[:, :, 3] >= 10) & (out[:, :, 3] < 245)
    if np.any(edge_mask):
        a = np.clip(alpha[edge_mask][:, None], 0.18, 1.0)
        fg = (orig_rgb[edge_mask].astype(np.float32) - (1.0 - a) * bg[None, :]) / a
        out[:, :, :3][edge_mask] = np.clip(fg, 0.0, 255.0).astype(np.uint8)

    # Keep interior opaque pixels strictly equal to original source RGB (no blur/redraw)
    solid_mask = out[:, :, 3] >= 245
    out[:, :, :3][solid_mask] = orig_rgb[solid_mask]
    out[:, :, 3][solid_mask] = 255
    return out


def scrub_disconnected_corner_watermark(rgba: np.ndarray) -> np.ndarray:
    """
    Zero-alpha ONLY completely disconnected tiny bottom-right neutral-grey
    watermark islands (leaves 100% of connected Pet pixels untouched).
    """
    h, w = rgba.shape[:2]
    labels, count = ndi.label(rgba[:, :, 3] > 16, structure=np.ones((3, 3), dtype=int))
    if count <= 1:
        return rgba
    max_area = int(h * w * 0.0035)
    min_cx = w * 0.64
    min_cy = h * 0.64
    out = rgba.copy()
    for cid in range(1, count + 1):
        mask = labels == cid
        area = int(mask.sum())
        if area == 0 or area >= max_area:
            continue
        ys, xs = np.where(mask)
        if float(xs.mean()) <= min_cx or float(ys.mean()) <= min_cy:
            continue
        rgb = rgba[ys, xs, :3].astype(np.float32)
        chroma = float(np.mean(rgb.max(axis=1) - rgb.min(axis=1)))
        luma = float(np.mean(rgb))
        if chroma < 24.0 and 45.0 <= luma <= 185.0:
            out[mask] = 0
    return out


def fit_arena_512(rgba: np.ndarray) -> Image.Image:
    """Crop tight to foreground alpha and center-fit onto 512x512 with ~10% safe margin."""
    mask = rgba[:, :, 3] > 16
    ys, xs = np.where(mask)
    if len(xs) < 200 or len(ys) < 200:
        raise RuntimeError(f"BiRefNet produced near-empty foreground ({len(xs)} pixels)")
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    cropped = Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")
    cw, ch = cropped.size
    target_max = 442  # ~7% margin on each side inside 512x512
    scale = target_max / float(max(cw, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    ox = (512 - nw) // 2
    oy = (512 - nh) // 2 + 6  # slight ground-anchored balance
    oy = max(16, min(512 - nh - 16, oy))
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def mem_available_mb() -> int:
    for line in Path("/proc/meminfo").read_text().splitlines():
        if line.startswith("MemAvailable:"):
            return int(line.split()[1]) // 1024
    return 8192


def wait_for_ram_headroom(min_avail_mb: int = 6200, max_wait_s: int = 30) -> None:
    waited = 0
    while waited < max_wait_s:
        avail = mem_available_mb()
        if avail >= min_avail_mb:
            return
        gc.collect()
        time.sleep(3)
        waited += 3


def main() -> None:
    if len(sys.argv) != 2:
        print("Usage: matting-worker.py <jobs.json>", file=sys.stderr)
        sys.exit(2)
    jobs = json.loads(Path(sys.argv[1]).read_text("utf-8"))
    pending = [j for j in jobs if not Path(j["out"]).is_file()]
    if not pending:
        print(f"[matte] All {len(jobs)} items already checkpointed.")
        return

    t_load = time.time()
    opts = ort.SessionOptions()
    opts.enable_cpu_mem_arena = False
    opts.enable_mem_pattern = False
    opts.intra_op_num_threads = int(os.environ.get("OMP_NUM_THREADS", "2"))
    opts.inter_op_num_threads = 1
    model_name = os.environ.get("REMBG_MODEL", "birefnet-general-lite")
    session = new_session(model_name, sess_opts=opts, providers=["CPUExecutionProvider"])
    rss_mb = int(Path("/proc/self/statm").read_text().split()[1]) * 4096 / (1024 * 1024)
    print(
        f"[matte] Loaded {model_name} (no-arena, threads={opts.intra_op_num_threads}) in "
        f"{time.time() - t_load:.1f}s (rss={rss_mb:.0f}MB); processing {len(pending)}/{len(jobs)} images",
        flush=True,
    )

    done = 0
    for job in pending:
        wait_for_ram_headroom()
        t0 = time.time()
        src_path = Path(job["src"])
        out_path = Path(job["out"])
        out_path.parent.mkdir(parents=True, exist_ok=True)
        # Resize 2K to 1024x1024 (BiRefNet native input resolution) for crisp, fast matting
        orig = Image.open(src_path).convert("RGB")
        if orig.size != (1024, 1024):
            orig = orig.resize((1024, 1024), Image.Resampling.LANCZOS)
        orig_np = np.array(orig, dtype=np.uint8)
        matte = remove(orig, session=session)
        matte_np = np.array(matte.convert("RGBA"), dtype=np.uint8)
        cleaned = scrub_disconnected_corner_watermark(defringe_and_clean(orig_np, matte_np))
        canvas = fit_arena_512(cleaned)

        arr = np.array(canvas, dtype=np.uint8)
        fg_ratio = float((arr[:, :, 3] > 16).mean())
        if fg_ratio < 0.04 or fg_ratio > 0.92:
            raise RuntimeError(f"Quality gate failed for {job['petId']}: fg_ratio={fg_ratio:.3f}")

        tmp_path = out_path.with_suffix(".tmp.png")
        canvas.save(tmp_path, format="PNG", optimize=True)
        os.replace(tmp_path, out_path)
        done += 1
        del orig, orig_np, matte, matte_np, cleaned, canvas, arr
        gc.collect()
        rss_mb = int(Path("/proc/self/statm").read_text().split()[1]) * 4096 / (1024 * 1024)
        peak_mb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0
        print(
            f"[matte {done}/{len(pending)}] {job['petId']} ({job['code']}-D{job['form']}) "
            f"fg={fg_ratio * 100:.1f}% rss={rss_mb:.0f}MB peak={peak_mb:.0f}MB in {time.time() - t0:.1f}s",
            flush=True,
        )


if __name__ == "__main__":
    main()
