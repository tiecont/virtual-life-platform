#!/usr/bin/env python3
"""Build a local, reviewable Pet Studio catalog. Requires Pillow and NumPy."""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import ctypes as c
from ctypes.util import find_library
from dataclasses import dataclass
import fcntl
from hashlib import sha256
from io import BytesIO
import json
import math
import os
from pathlib import Path
import re
import runpy
from shutil import disk_usage, which
import subprocess
from threading import local
import unicodedata

import numpy as np
from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ROOT = ROOT / 'artifacts/pokiwar-production'
IMAGE_SUFFIXES = {'.gif', '.jpeg', '.jpg', '.png', '.webp'}
LABELS = {
    'D': 'D', 'C': 'C', 'B': 'B', 'A': 'A', 'S': 'S', 'legendary': 'Huyền Thoại',
    'mega': 'Mega', 'mega_s': 'Mega S', 'galaxy': 'Galaxy',
    'galaxy_awakened': 'Galaxy Đột Phá', 'ancient': 'Ancient', 'titan': 'Titan',
    'special_fantasy': 'Đặc biệt / Fantasy',
}
BASIC_RANKS = {'D', 'C', 'B', 'A'}
ELEMENTS = ['Kim', 'Mộc', 'Thủy', 'Hỏa', 'Thổ']
ADMIN_LABELS = {**LABELS, 'legendary': 'Huyền thoại'}
BLUEPRINT_ELEMENTS = dict(zip(('metal', 'wood', 'water', 'fire', 'earth'), ELEMENTS))
TIMELINE_SOURCES = {'album-mo-rong', 'video-bo-sung'}
OCR_ALIASES = {
    'arius thien ha': ('arius thien ha', 'arius'), 'ho con': ('ho con',),
    'seya': ('seya', 'seiya'), 'hac kiem': ('hac kiem',),
    'hac hon': ('hac hon',), 'flygon': ('flygon',),
}
# Observations from the catalog previews. Image size alone is not evidence of
# armor, a large aura or an evolution. IDs are stable across rank-only builds.
REVIEWED_APPEARANCES = {
    'than-long': {'large_aura', 'layers'},
    'phuong-hoang-icarus': {'large_aura', 'wings', 'humanoid'},
    'elpidios-sieu-cap': {'weapon', 'armor', 'layers', 'humanoid'},
    'zidarose-sieu-cap': {'weapon', 'armor', 'wings'},
    'concept-5e301e3f3f1a9989': {'weapon', 'wings', 'humanoid'},
    'concept-2703da2827d4b875': {'armor', 'massive'},
    'concept-2ef39cf6be932584': {'large_aura', 'wings', 'layers'},
    'concept-d3b916ed53f2483d': {'weapon', 'armor', 'wings', 'layers', 'humanoid'},
    'concept-eea95be24049c151': {'large_aura', 'layers', 'humanoid'},
    'concept-2117e5bcc0f88f1b': {'armor', 'massive'},
    'concept-173f3d176becf162': {'large_aura', 'layers', 'humanoid'},
    'concept-76dac4f9898d798b': {'armor', 'weapon', 'humanoid'},
    'concept-94434493816d3c29': {'large_aura', 'layers', 'humanoid'},
    'concept-44695c23bee6f3f7': {'armor', 'massive'},
    'concept-ff49496b726003a1': {'armor', 'wings', 'layers', 'humanoid'},
}
REVIEWED_THEMES = {
    'concept-5f8dea9ef9a83f74': ['Dáng thú vằn, ứng viên Hổ Con'],
    'concept-5e301e3f3f1a9989': ['Kiếm sĩ', 'Bóng tối'],
    'concept-9567a7c27d99fb48': ['Rồng'],
    'than-long': ['Rồng'],
}
GRID = np.arange(32) + .5
DCT = np.cos(np.pi / 32 * np.arange(8)[:, None] * GRID)


@dataclass
class Source:
    relative: str
    thumbnail: bool
    names: tuple[str, ...]
    digest: str = ''
    width: int = 0
    height: int = 0
    phash: int = 0
    dhash: int = 0
    small: object = None
    error: str = ''

    @property
    def aspect(self):
        return self.width / self.height


@dataclass
class Sprite:
    path: str
    origin: Source
    crop: tuple[int, int, int, int] | None
    width: int
    height: int
    palette: tuple
    complexity: float
    shape: tuple
    foreground: float
    episode: bool
    box_order: int | None = None


def normalize(text):
    text = unicodedata.normalize('NFKD', text.lower().replace('đ', 'd'))
    text = ''.join(c for c in text if not unicodedata.combining(c))
    return ' '.join(re.findall(r'[a-z0-9]+', text))


def read_image(path):
    with Image.open(path) as raw:
        display = ImageOps.exif_transpose(raw)
        return display.convert('RGBA')


def rgb_composite(image):
    return Image.alpha_composite(Image.new('RGBA', image.size, 'white'), image).convert('RGB')


def encode_bits(array):
    return int.from_bytes(np.packbits(array).tobytes(), 'big')


def fingerprint(gallery, source):
    path = gallery / source.relative
    try:
        source.digest = sha256(path.read_bytes()).hexdigest()
        image = read_image(path)
        source.width, source.height = image.size
        rgb = rgb_composite(image)
        gray = rgb.convert('L')
        pixels = np.asarray(gray.resize((32, 32), Image.Resampling.LANCZOS))
        dct = (DCT @ pixels @ DCT.T).ravel()
        dct[0] = 0
        differences = np.asarray(gray.resize((9, 8), Image.Resampling.LANCZOS))
        source.phash = encode_bits(dct > np.median(dct[1:]))
        source.dhash = encode_bits(differences[:, 1:] > differences[:, :-1])
        source.small = np.asarray(rgb.resize((12, 12), Image.Resampling.LANCZOS), dtype=np.int16)
    except (OSError, ValueError) as error:
        source.error = str(error)
    return source


def gallery_records(gallery):
    manifests = sorted(gallery.rglob('manifest.json'), key=lambda path: (len(path.parts), path))
    allowed_paths = set()
    names_by_key = {}
    names_by_path = defaultdict(set)
    manifest_counts = {}

    def resolve(manifest, entry):
        path = (manifest.parent / entry).resolve()
        if not path.is_relative_to(gallery):
            raise ValueError(f'Reference outside gallery in {manifest}: {entry}')
        return path.relative_to(gallery).as_posix()

    for path in manifests:
        data = json.loads(path.read_text())
        entries = {resolve(path, item) for item in data['images']}
        allowed_paths.update(entries)
        manifest_counts[path.relative_to(gallery).as_posix()] = {
            'images': len(entries), 'named_pets': len(data['pets']),
        }
        for pet in data['pets']:
            key = normalize(pet['name'])
            names_by_key.setdefault(key, pet['name'])
            for entry in pet['images']:
                relative = resolve(path, entry)
                allowed_paths.add(relative)
                names_by_path[relative].add(key)
    on_disk = {
        path.relative_to(gallery).as_posix() for path in gallery.rglob('*')
        if path.is_file() and path.suffix.lower() in IMAGE_SUFFIXES
    }
    rows = [
        Source(path, 'thu-nho' in Path(path).parts, tuple(sorted(names_by_path[path])))
        for path in sorted(allowed_paths | on_disk)
    ]
    return rows, names_by_key, manifest_counts


def source_priority(source):
    return (source.thumbnail, -source.width * source.height, not source.names, source.relative)


def band_keys(value):
    return [(i, value >> (8 * i) & 255) for i in range(8)]


def group_duplicates(sources):
    exact = defaultdict(list)
    for source in sources:
        if not source.error:
            exact[source.digest].append(source)
    groups = []
    buckets = defaultdict(list)
    for identical in sorted(exact.values(), key=lambda rows: source_priority(min(rows, key=source_priority))):
        candidate = min(identical, key=source_priority)
        labels = set().union(*(row.names for row in identical))
        keys = band_keys(candidate.phash)
        matches = {}
        for index in {index for key in keys for index in buckets[key]}:
            other, other_labels, _ = groups[index]
            if labels and other_labels and labels.isdisjoint(other_labels):
                continue
            hash_distance = (other.phash ^ candidate.phash).bit_count()
            if hash_distance > 6 or abs(math.log(other.aspect / candidate.aspect)) > .085:
                continue
            gradient_distance = (other.dhash ^ candidate.dhash).bit_count()
            if gradient_distance > 9:
                continue
            color_error = np.abs(other.small - candidate.small).mean()
            if color_error <= 13:
                matches[index] = (hash_distance + gradient_distance, color_error, index)
        if matches:
            index = min(matches.values())[2]
            _, group_labels, group_rows = groups[index]
            group_labels.update(labels)
            group_rows.extend(identical)
        else:
            index = len(groups)
            for key in keys:
                buckets[key].append(index)
            groups.append((candidate, labels, list(identical)))
    return exact, groups


def flat_mask(image):
    probe = image.copy()
    probe.thumbnail((192, 192))
    rgba = np.asarray(probe)
    if np.mean(rgba[:, :, 3] < 25) >= .08:
        return rgba[:, :, 3] > 45, np.array([0, 0, 0, 0]), True
    pixels = np.asarray(rgb_composite(probe), dtype=np.int16)
    height, width = pixels.shape[:2]
    if min(width, height) < 16:
        return None, None, False
    band = max(2, round(width * .035))
    edges = np.concatenate((pixels[:, :band].reshape(-1, 3), pixels[:, -band:].reshape(-1, 3)))
    edge_bins = (edges // 20).tolist()
    most_common, _ = Counter(map(tuple, edge_bins)).most_common(1)[0]
    near = np.max(np.abs(edges - (np.asarray(most_common) * 20 + 10)), axis=1) <= 24
    if near.mean() >= .55:
        background = np.median(edges[near], axis=0).astype(int)
        mask = np.max(np.abs(pixels - background), axis=2) > 30
        return mask, np.append(background, 255), True
    left = np.median(pixels[:, :band], axis=1)
    right = np.median(pixels[:, -band:], axis=1)
    if np.mean(np.max(np.abs(left - right), axis=1) <= 25) < .72:
        return None, None, False
    gradient = ((left + right) / 2)[:, None, :]
    mask = np.max(np.abs(pixels - gradient), axis=2) > 32
    return mask, np.append(np.median(gradient[:, 0, :], axis=0).astype(int), 255), False


def intervals(active):
    padded = np.pad(active.astype('int8'), (1, 1))
    indices = np.flatnonzero(np.diff(padded))
    return list(zip(indices[::2], indices[1::2]))


def subject_bounds(mask, split):
    height, width = mask.shape
    if not .04 <= mask.mean() <= .75:
        return []
    # Margin text can run through a true gutter. Measure the subject band, then
    # reject gutters that would isolate only a logo, legend or small UI object.
    band = mask[round(height * .12):round(height * .88), :]
    density = band.mean(axis=0)
    separators = [(a + b) // 2 for a, b in intervals(density < .065)
                  if b - a >= max(3, width * .027) and a >= width * .18 and b <= width * .82]
    seams = separators if split and width / height >= 1.35 else []
    chunks = list(zip([0, *seams], [*seams, width]))
    use_split = 2 <= len(chunks) <= 3 and all(
        right - left >= width * .19 and mask[:, left:right].mean() >= .09
        and np.count_nonzero(mask[:, left:right].mean(axis=1) > .04) >= height * .41
        and band[:, left:right].sum() >= .036 * band.size
        for left, right in chunks
    )
    boxes = []
    for left, right in chunks if use_split else [(0, width)]:
        slab = mask[:, left:right].copy()
        # Strip disconnected, thin header/footer UI only across an empty horizontal band.
        rows = intervals(slab.mean(axis=1) >= .028)
        if len(rows) >= 2:
            if rows[0][1] < height * .18 and rows[1][0] - rows[0][1] >= height * .035:
                slab[:rows[0][1], :] = False
            if rows[-1][0] > height * .82 and rows[-1][0] - rows[-2][1] >= height * .035:
                slab[rows[-1][0]:, :] = False
        # A narrow disconnected side rail commonly contains a logo or UI controls.
        columns = intervals(slab.mean(axis=0) >= .025)
        if not use_split and len(columns) >= 2:
            if columns[0][1] < width * .14 and columns[1][0] - columns[0][1] >= width * .035:
                slab[:, :columns[0][1]] = False
            if columns[-1][0] > width * .86 and columns[-1][0] - columns[-2][1] >= width * .035:
                slab[:, columns[-1][0]:] = False
        yy, xx = np.nonzero(slab)
        if not len(xx):
            return []
        boxes.append((int(xx.min()) + left, int(yy.min()), int(xx.max()) + left + 1, int(yy.max()) + 1))
    return boxes


def features(image, mask=None):
    preview = image.resize((48, 48), Image.Resampling.LANCZOS)
    bright = np.asarray(rgb_composite(preview))
    hsv = np.asarray(rgb_composite(preview).convert('HSV'))
    if mask is None:
        weight = np.asarray(preview)[:, :, 3] > 40
    else:
        weight = np.asarray(Image.fromarray(mask).resize((48, 48), Image.Resampling.NEAREST))
    hue, saturation, value = (hsv[:, :, i][weight] for i in range(3))
    strong = (saturation >= 65) & (value >= 46)
    bins = np.minimum((hue[strong].astype(int) + 10) // 21, 12) % 12
    hist = np.bincount(bins, minlength=12)
    palette = np.append(hist, len(hue) - len(bins)) / max(len(hue), 1)
    gray = bright.astype(np.float32).mean(axis=2)
    vertical = (np.abs(np.diff(gray, axis=0)) > 18) & (weight[1:] | weight[:-1])
    horizontal = (np.abs(np.diff(gray, axis=1)) > 18) & (weight[:, 1:] | weight[:, :-1])
    complexity = (vertical.sum() + horizontal.sum()) / max(2 * weight.sum(), 1)
    shape = np.concatenate((weight.mean(axis=0).reshape(8, 6).mean(axis=1),
                            weight.mean(axis=1).reshape(8, 6).mean(axis=1)))
    return tuple(palette), round(float(complexity), 4), tuple(shape), round(float(weight.mean()), 4)


def relative_to_output(path, output):
    return Path(os.path.relpath(path, output)).as_posix()


def export_piece(image, box, background, source, output):
    cut = image.crop(box)
    pad_x = max(1, math.ceil(cut.width * .05))
    pad_y = max(1, math.ceil(cut.height * .05))
    result = Image.new('RGBA', (cut.width + 2 * pad_x, cut.height + 2 * pad_y), tuple(background))
    result.alpha_composite(cut, (pad_x, pad_y))
    if background[3] == 255:
        result = result.convert('RGB')
    identity = sha256(f'v1:{source.digest}:{box}:{tuple(int(x) for x in background)}'.encode()).hexdigest()
    relative = f'sprites/{identity[:32]}.png'
    destination = output / relative
    if not destination.exists():
        temporary = destination.with_suffix('.pending')
        result.save(temporary, format='PNG', compress_level=4)
        temporary.replace(destination)
    return relative, result.size


def prepare_sprite(gallery, output, source, labels):
    folder = Path(source.relative)
    episode = folder.parts[0] in TIMELINE_SOURCES or folder.parent.name.startswith('tap-')
    image_path = gallery / source.relative
    if episode and not labels:
        return [], 'episode_frame'
    image = read_image(image_path)
    mask, background, flat = flat_mask(image)
    small = min(source.width, source.height) < 100
    portrait = .42 < source.aspect < 1.32 and min(source.width, source.height) >= 240
    community = folder.parts[0] == 'nguon-cong-dong'
    plausible_art = mask is not None and .07 <= mask.mean() <= .72 and (flat or not community)
    if not labels and (small or folder.parts[0] == 'nguon-luu-tru' or not (plausible_art or portrait)):
        return [], 'review_source'
    if not labels and community and not plausible_art:
        return [], 'review_source'

    boxes = subject_bounds(mask, split=flat or bool(labels)) if plausible_art else []
    # Entire transparent canvases already carry their own margin unless there's a split.
    normalized = []
    for index, box in enumerate(boxes):
        height, width = mask.shape
        x0, y0, x1, y1 = box
        if len(boxes) == 1 and ((x1 - x0) * (y1 - y0) > width * height * .85 or not flat):
            continue
        native = (
            max(0, math.floor(x0 * image.width / width) - 2),
            max(0, math.floor(y0 * image.height / height) - 2),
            min(image.width, math.ceil(x1 * image.width / width) + 2),
            min(image.height, math.ceil(y1 * image.height / height) + 2),
        )
        relative, (piece_width, piece_height) = export_piece(image, native, background, source, output)
        metrics = features(image.crop(native), mask[y0:y1, x0:x1])
        normalized.append(Sprite(relative, source, native, piece_width, piece_height,
                                 *metrics, episode, index if len(boxes) > 1 else None))
    if normalized:
        return normalized, 'atlas' if len(normalized) > 1 else 'trim'
    metrics = features(image, mask if plausible_art else None)
    return [Sprite(relative_to_output(image_path, output), source, None, *image.size,
                   *metrics, episode)], 'reference'


def number(sprite):
    match = re.search(r'(\d+)$', Path(sprite.origin.relative).stem)
    return int(match[1]) if match else None


def related(left, right):
    color_delta = np.abs(np.asarray(left.palette) - right.palette).sum()
    contour_delta = np.abs(np.asarray(left.shape) - right.shape).mean()
    neither_flat = left.foreground >= .98 or right.foreground >= .98
    return not neither_flat and color_delta <= .27 and contour_delta <= .23


def automatic_clusters(sprites):
    folders = defaultdict(list)
    for sprite in sprites:
        folders[Path(sprite.origin.relative).parent].append(sprite)
    for parent, items in sorted(folders.items()):
        pending = []
        for sprite in sorted(items, key=lambda s: (s.origin.relative, s.box_order or 0)):
            first = pending[0] if pending else None
            dist = number(sprite) - number(first) if first and number(first) is not None and number(sprite) is not None else -1
            same_atlas = first and sprite.origin.relative == first.origin.relative and sprite.box_order is not None
            consecutive = 0 < dist <= 2 and parent.parts[0] in {'images', 'pet-nu'}
            if pending and (len(pending) == 3 or not (same_atlas or consecutive)
                            or not all(related(item, sprite) for item in pending)):
                yield pending
                pending = []
            pending.append(sprite)
        if pending:
            yield pending


def get_element(sprites):
    if not sprites:
        return None, None
    hist = np.mean([sprite.palette for sprite in sprites], axis=0)
    scores = [
        hist[12], sum(hist[3:7]), sum(hist[7:11]),
        hist[0] + hist[11] + .65 * hist[1], .35 * hist[1] + hist[2],
    ]
    best = max(range(len(scores)), key=scores.__getitem__)
    return ELEMENTS[best], round(float(scores[best] - sorted(scores)[-2]), 3)


def rank_estimate(name, evidence, *, identifier, named, registered_rank=None):
    key = normalize(name)
    if registered_rank:
        return registered_rank, 'bậc đã lưu trong Admin Flow Library'
    keywords = [
        ('galaxy_awakened', r'\b(thien ha dot pha|galaxy awakened)\b'),
        ('mega_s', r'\bmega s\b'), ('mega', r'\bmega\b'),
        ('legendary', r'\b(huyen thoai|legendary)\b'),
        ('titan', r'\btitan\b'), ('ancient', r'\b(ancient|co dai|nguyen thuy)\b'),
        ('S', r'\bs$'), ('galaxy', r'\b(thien ha|galaxy)\b'),
    ]
    for rank, pattern in keywords:
        if re.search(pattern, key):
            return rank, 'nhãn trong tên gallery'
    if not evidence:
        if named:
            return 'A', 'bậc sàn cho Pet đã có tên, chờ ảnh mẫu'
        return None, 'chưa có ảnh để ước lượng'

    clean = [image for image in evidence if not image['episode_frame']]
    details = max(image['foreground_edge_density'] for image in clean or evidence)
    large_frame = any(min(image['width'], image['height']) >= 900 for image in clean)
    visual = REVIEWED_APPEARANCES.get(identifier, set()) if clean else set()
    combat = visual & {'weapon', 'armor', 'wings', 'humanoid'}
    if 'massive' in visual and 'armor' in visual and large_frame:
        return 'titan', 'thân hình đồ sộ, giáp rõ và khung ảnh lớn đã đối chiếu'
    if 'large_aura' in visual and visual & {'wings', 'layers'}:
        return 'legendary', 'hào quang chiếm bố cục cùng nhiều lớp hoặc cánh đã đối chiếu'
    if 'armor' in visual and 'layers' in visual and len(combat) >= 3 and (large_frame or len(clean) >= 2):
        return 'mega_s', 'giáp nhiều lớp cùng trang bị hoặc cánh đã đối chiếu'
    if {'armor', 'weapon'} <= visual and (large_frame or len(clean) >= 2):
        return 'mega', 'giáp và vũ khí thể hiện rõ trên ảnh đã đối chiếu'
    if len(combat) >= 2 and len(clean) >= 2:
        return 'S', 'nhiều ảnh rõ cùng đặc điểm chiến đấu đã đối chiếu'
    if named:
        return 'A', 'bậc sàn cho Pet đã có tên trong gallery'
    if len(clean) >= 3:
        return 'A', 'ba ảnh ứng viên trong cùng cụm, cần duyệt thứ tự dạng'
    if len(clean) >= 2 or details >= .81:
        return 'B', 'nhiều ảnh hoặc mật độ chi tiết cao'
    if details >= .64:
        return 'C', 'mật độ chi tiết trung bình'
    return 'D', 'tạo hình ít chi tiết'


def sprite_row(sprite):
    return {
        'path': sprite.path, 'source_gallery_path': sprite.origin.relative,
        'source_sha256': sprite.origin.digest, 'width': sprite.width, 'height': sprite.height,
        'crop_box': sprite.crop, 'padding_per_side': .05 if sprite.crop else None,
        'foreground_edge_density': sprite.complexity, 'episode_frame': sprite.episode,
    }


def pet_row(name, identifier, sprites, named=False, registered=None):
    registered = registered or {}
    completed_paths = registered.get('forms')
    rank, basis = rank_estimate(name, [sprite_row(sprite) for sprite in sprites],
                                identifier=identifier, named=named, registered_rank=registered.get('rank'))
    element, color_margin = get_element(sprites)
    if registered.get('element'):
        element, color_margin = registered['element'], None
    fixed = rank is not None and rank not in BASIC_RANKS
    def maturity(sprite):
        return sprite.complexity + .25 * sprite.foreground

    def preference(sprite):
        return (sprite.episode, min(sprite.width, sprite.height) < 180,
                -maturity(sprite), sprite.path)

    ordered = sorted(sprites, key=preference)
    limit = 1 if fixed else 3
    selected = sorted(ordered[:limit], key=maturity)
    stage_paths = completed_paths or [sprite.path for sprite in selected]
    count = sum(path is not None for path in stage_paths)
    expected = 1 if fixed else 3
    adequate_size = all(min(sprite.width, sprite.height) >= 180 for sprite in selected)
    has_context_frame = any(sprite.episode for sprite in selected)
    ready = count == expected and adequate_size and not has_context_frame
    return {
        'pet_id': identifier, 'name': name, 'pokiwar_rank': rank, 'admin_tier': ADMIN_LABELS.get(rank),
        'rank_basis': basis, 'element': element, 'element_palette_margin': color_margin,
        'stage_count': count, 'stages': stage_paths + [None] * (3 - len(stage_paths)),
        'stage_evidence': [sprite_row(sprite) for sprite in selected] if not completed_paths else [],
        'alternative_images': [sprite_row(sprite) for sprite in ordered[limit:]],
        'reference_images': [sprite_row(sprite) for sprite in ordered] if completed_paths else [],
        'expected_stage_count': expected,
        'progression_type': 'fixed_legendary' if fixed else ('evolvable' if rank else None),
        'studio_status': 'completed' if completed_paths else ('ready_for_flow' if ready else 'missing_stages'),
        'readiness_reason': ('verified_local_flow_forms' if completed_paths else
                             'insufficient_forms' if count < expected else
                             'context_frame_needs_clean_reference' if has_context_frame else
                             'low_resolution_reference' if not adequate_size else 'complete_reference_proposal'),
        'review_required': not bool(completed_paths),
        'identity_basis': 'manifest' if named else 'automatic_candidate',
    }


def registered_concepts(gallery, output):
    """A concept is complete if its library files match the Admin registration."""
    approved = defaultdict(dict)
    cache = ROOT / '.asset-cache/intake/flow-library'
    for entry in sorted(cache.glob('*/asset.json')):
        data = json.loads(entry.read_text())
        classification = data.get('classification', {})
        name = classification.get('petName') or classification.get('petKey')
        form = classification.get('form')
        if name and form and classification.get('stage') == 'concept':
            approved[normalize(name)].setdefault(form, {})[data['sha256']] = classification.get('rank')
    ready = {}
    for key, admin_forms in approved.items():
        folder = gallery.parent / 'library' / key.replace(' ', '-')
        paths = [folder / f'form-{form}' / 'concept_raw.png' for form in (1, 2, 3)]
        if not all(path.is_file() for path in paths):
            continue
        ranks = [admin_forms.get(str(form), {}).get(sha256(path.read_bytes()).hexdigest())
                 for form, path in enumerate(paths, 1)]
        if not ranks[0] or len(set(ranks)) != 1:
            continue
        rank = next((value for value, label in ADMIN_LABELS.items() if normalize(label) == normalize(ranks[0])), None)
        if rank not in BASIC_RANKS:
            continue
        ready[key] = {'forms': [relative_to_output(path, output) for path in paths], 'rank': rank}
        slug = key.replace(' ', '_')
        for blueprint in sorted((ROOT / 'assets/intake/pet').glob(f'*_{slug}_01/blueprint.json')):
            element = json.loads(blueprint.read_text()).get('pet', {}).get('element')
            if element in BLUEPRINT_ELEMENTS:
                ready[key]['element'] = BLUEPRINT_ELEMENTS[element]
                break
    return ready


def native_ocr(language):
    library = find_library('tesseract')
    if not library:
        return None
    api = c.CDLL(library)
    signatures = {
        'Create': (c.c_void_p, []),
        'Init3': (c.c_int, [c.c_void_p, c.c_char_p, c.c_char_p]),
        'SetPageSegMode': (None, [c.c_void_p, c.c_int]),
        'SetVariable': (c.c_int, [c.c_void_p, c.c_char_p, c.c_char_p]),
        'SetImage': (None, [c.c_void_p, c.c_char_p, c.c_int, c.c_int, c.c_int, c.c_int]),
        'GetTsvText': (c.c_void_p, [c.c_void_p, c.c_int]),
        'Clear': (None, [c.c_void_p]),
        'ClearAdaptiveClassifier': (None, [c.c_void_p]),
        'Delete': (None, [c.c_void_p]),
    }
    for name, (returns, arguments) in signatures.items():
        fn = getattr(api, f'TessBaseAPI{name}')
        fn.restype, fn.argtypes = returns, arguments
    api.TessDeleteText.argtypes = [c.c_void_p]
    api.TessDeleteText.restype = None
    os.environ.setdefault('OMP_THREAD_LIMIT', '1')
    worker = local()

    class Engine:
        def __init__(self):
            self.handle = api.TessBaseAPICreate()
            if api.TessBaseAPIInit3(self.handle, None, language.encode()) != 0:
                raise OSError('Tesseract could not initialize its language model')
            api.TessBaseAPISetPageSegMode(self.handle, 11)
            api.TessBaseAPISetVariable(self.handle, b'debug_file', os.fsencode(os.devnull))

        def __del__(self):
            api.TessBaseAPIDelete(self.handle)

    def recognize(image):
        if not hasattr(worker, 'engine'):
            worker.engine = Engine()
        handle = worker.engine.handle
        pixels = image.tobytes()
        api.TessBaseAPISetImage(handle, pixels, image.width, image.height, 3, image.width * 3)
        result = api.TessBaseAPIGetTsvText(handle, 0)
        if not result:
            return None
        try:
            return 'level\n' + c.string_at(result).decode(errors='replace')
        finally:
            api.TessDeleteText(result)
            api.TessBaseAPIClearAdaptiveClassifier(handle)
            api.TessBaseAPIClear(handle)

    return recognize


def tesseract_job(gallery, source, targets, language, recognize=None):
    try:
        img = rgb_composite(read_image(gallery / source.relative))
        img.thumbnail((1000, 800))
        if img.width < 520:
            img = img.resize((520, round(img.height * 520 / img.width)), Image.Resampling.LANCZOS)
        if recognize:
            tsv = recognize(img)
        else:
            stream = BytesIO()
            img.save(stream, format='PNG', compress_level=1)
            result = subprocess.run(
                ['tesseract', 'stdin', 'stdout', '-l', language, '--psm', '11', 'tsv'],
                input=stream.getvalue(), capture_output=True, timeout=12,
                env={**os.environ, 'OMP_THREAD_LIMIT': '1'},
            )
            tsv = result.stdout.decode(errors='replace') if result.returncode == 0 else None
    except (OSError, subprocess.TimeoutExpired):
        return None
    if tsv is None:
        return None
    lines = defaultdict(list)
    for row in tsv.splitlines()[1:]:
        columns = row.split('\t', 11)
        if len(columns) == 12 and columns[0] == '5' and float(columns[10]) >= 54:
            lines[tuple(columns[1:5])].append(columns[11])
    hits = []
    for words in lines.values():
        phrase = normalize(' '.join(words))
        for target, aliases in targets.items():
            for alias in aliases:
                if f' {alias} ' in f' {phrase} ':
                    hits.append((target, source.relative, phrase, alias))
                    break
    return hits


def search_missing(gallery, sources, names, root, jobs, enabled, limit):
    wanted = {key: OCR_ALIASES.get(key, (key,)) for key in names}
    report = {
        key: {'name': name, 'result': 'unresolved', 'matches': []}
        for key, name in names.items()
    }
    alias_patterns = {key: [f' {alias} ' for alias in aliases] for key, aliases in wanted.items()}
    for source in sources:
        path = f' {normalize(source.relative)} '
        for key, patterns in alias_patterns.items():
            if any(pattern in path for pattern in patterns):
                report[key]['matches'].append({'source': source.relative, 'evidence': 'filename'})
    cache = root / 'ocr-search.json'
    tried = failures = 0
    language = None
    tesseract = which('tesseract') if enabled else None
    if tesseract and wanted:
        languages = subprocess.check_output([tesseract, '--list-langs'], text=True).splitlines()[1:]
        language = next((code for code in ('vie', 'eng', 'afr') if code in languages), None)
    if language:
        snapshot = sha256(json.dumps([wanted, language, [s.digest for s in sources]], sort_keys=True).encode()).hexdigest()
        saved = json.loads(cache.read_text()) if cache.exists() else {}
        if saved.get('fingerprint') == snapshot:
            hits = saved['matches']
            tried = saved['tried']
            failures = saved['failures']
        else:
            hits = []
        until = min(len(sources), tried + limit) if limit else len(sources)
        if tried < until:
            try:
                recognize = native_ocr(language)
            except (OSError, AttributeError):
                recognize = None
            with ThreadPoolExecutor(max_workers=jobs) as pool:
                results = pool.map(lambda s: tesseract_job(gallery, s, wanted, language, recognize),
                                   sources[tried:until])
                for result in results:
                    tried += 1
                    failures += result is None
                    if result:
                        hits.extend(result)
                    if tried % 150 == 0:
                        write_json(cache, {'fingerprint': snapshot, 'matches': hits,
                                           'tried': tried, 'failures': failures})
                    if tried % 750 == 0:
                        print(f'OCR: {tried}/{len(sources)}', flush=True)
            write_json(cache, {'fingerprint': snapshot, 'matches': hits, 'tried': tried, 'failures': failures})
        for key, path, phrase, alias in hits:
            target = report[key]
            if len(target['matches']) < 30 and not any(item['source'] == path for item in target['matches']):
                target['matches'].append({'source': path, 'evidence': 'ocr', 'text': phrase, 'alias': alias})
    for entry in report.values():
        if entry['matches']:
            entry['result'] = 'candidates_need_review'
    return list(report.values()), {'scanned': tried, 'total': len(sources), 'failures': failures,
                                  'language': language, 'complete': tried == len(sources)}


def write_json(path, value):
    temporary = path.with_suffix(path.suffix + '.pending')
    temporary.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')
    temporary.replace(path)


def refresh_ocr(args, gallery, output, catalog, sources):
    missing = {normalize(entry['name']): entry['name'] for entry in catalog['missing_named_pets']}
    search, ocr_stats = search_missing(gallery, sources, missing, output, args.jobs, args.ocr, args.ocr_limit)
    for entry in search:
        for match in entry['matches']:
            match['path'] = relative_to_output(gallery / match['source'], output)
    catalog['missing_named_pets'] = search
    catalog['stats']['ocr'] = ocr_stats


def name_review(catalog):
    missing = {entry['name'] for entry in catalog['missing_named_pets']}
    targets = [{'pet_id': pet['pet_id'], 'name': pet['name']} for pet in catalog['pets'] if pet['name'] in missing]
    vision = catalog.get('mode') == 'vision'
    candidates = []
    for pet in catalog['pets']:
        rank = pet['pokiwar_rank']
        stages = [(stage, path) for stage, path in enumerate(pet['stages'], 1) if path]
        paths = [path for _, path in stages]
        if vision and not paths:
            continue
        if not vision:
            paths = list(dict.fromkeys(paths + [image['path'] for image in pet['alternative_images']]))
        themes = (pet.get('themes', []) if vision else
                  REVIEWED_THEMES.get(pet['pet_id'], []) if 2 <= len(paths) <= 3 else [])
        if rank not in {'galaxy', 'ancient'} and not themes:
            continue
        candidate = {'pet_id': pet['pet_id'], 'name': pet['name'], 'pokiwar_rank': rank,
                     'themes': themes, 'paths': paths[:3]}
        if vision:
            candidate['forms'] = [stage for stage, _ in stages]
        candidates.append(candidate)
    candidates.sort(key=lambda pet: (not pet['paths'], pet['pokiwar_rank'] not in {'galaxy', 'ancient'},
                                    pet['pokiwar_rank'], pet['name']))
    return {'targets': targets, 'candidates': candidates}


def vision_groups(decisions, names):
    parents = {identifier: identifier for identifier in decisions}

    def root(identifier):
        while identifier != parents[identifier]:
            parents[identifier] = parents[parents[identifier]]
            identifier = parents[identifier]
        return identifier

    labels = {}
    for identifier, row in decisions.items():
        hint = row['group_hint']
        if not hint:
            continue
        if hint.startswith('#'):
            if hint not in parents:
                continue
            other = hint
        else:
            other = labels.setdefault(normalize(hint), identifier)
        left, right = sorted((root(identifier), root(other)))
        parents[right] = left

    groups = defaultdict(list)
    for identifier, row in decisions.items():
        groups[root(identifier)].append(row)
    for identifier, rows in groups.items():
        named = {normalize(row['group_hint']) for row in rows if row['group_hint']
                 and normalize(row['group_hint']) in names}
        key = next(iter(named)) if len(named) == 1 else None
        yield identifier, key, rows


def vision_pet(identifier, name, records, previous=None):
    previous = previous or {}
    if previous.get('studio_status') == 'completed':
        return previous
    evidence = []
    alternatives = []
    stages = [None, None, None]
    for stage in (1, 2, 3):
        options = [record for record in records if record['stage'] == stage]
        if not options:
            continue
        options.sort(key=lambda record: (-min(record['size']), record['audit_id']))
        primary, *other = options
        stages[stage - 1] = primary['path']
        evidence.append(primary)
        alternatives.extend(other)
    lead = evidence[-1] if evidence else {}
    rank = lead.get('rank') or previous.get('pokiwar_rank')
    element = lead.get('element') or previous.get('element')
    complete = len(evidence) == 3
    notes = ' '.join(normalize(record['note']) for record in records)
    themes = [label for label, pattern in (
        ('Hổ', r'\b(?:ho van|ho con|ho trang|ho den|ho lua|ho vang|ma manh ho)\b'),
        ('Kiếm sĩ', r'\b(?:kiem si|kiem khach|swordsman)\b'),
        ('Bóng tối', r'\b(?:bong toi|hac hon|hac am|dark|hac kiem)\b'),
        ('Rồng', r'\b(?:rong|long thu|dragon|flygon)\b'),
    ) if len(evidence) >= 2 and re.search(pattern, notes)]
    return {
        'pet_id': identifier, 'name': name, 'pokiwar_rank': rank, 'admin_tier': ADMIN_LABELS.get(rank),
        'rank_basis': 'Phân bậc qua kiểm duyệt Vision.' if evidence else previous.get('rank_basis', ''),
        'element': element, 'stage_count': len(evidence), 'stages': stages, 'stage_evidence': evidence,
        'alternative_images': alternatives, 'expected_stage_count': 3, 'progression_type': 'evolvable',
        'studio_status': 'ready_for_flow' if complete else 'missing_stages',
        'readiness_reason': None, 'review_required': False, 'themes': themes,
        'identity_basis': 'manifest' if previous else 'vision',
    }


def vision_thumbnail(output, path):
    source = output / path
    preview = output / 'vision-thumbnails' / source.with_suffix('.webp').name
    if not preview.is_file() or preview.stat().st_mtime_ns < source.stat().st_mtime_ns:
        temporary = preview.with_suffix('.pending')
        try:
            with Image.open(source) as image:
                image.thumbnail((384, 384), Image.Resampling.LANCZOS)
                image.save(temporary, 'WEBP', quality=84, method=4)
            temporary.replace(preview)
        finally:
            temporary.unlink(missing_ok=True)
    return preview.relative_to(output).as_posix()


def prepare_vision_review(incoming, queue, pets, *, strict):
    if (incoming.get('type') != 'pet-studio-crop-review' or incoming.get('schema_version') not in (1, 2)
            or not isinstance(incoming.get('decisions'), list) or not isinstance(incoming.get('ranks', {}), dict)):
        raise ValueError('Tệp sao lưu lượt duyệt Pet Studio không hợp lệ.')
    by_path = {crop['path']: crop for crop in queue}
    ranks = {crop['pet_id']: crop['rank'] for crop in queue}
    ranks.update({pet['pet_id']: pet['pokiwar_rank'] for pet in pets if pet['pokiwar_rank']})
    overrides = {pet_id: rank for pet_id, rank in incoming.get('ranks', {}).items()
                 if pet_id in ranks and isinstance(rank, str) and rank in LABELS}
    if strict and len(overrides) != len(incoming.get('ranks', {})):
        raise ValueError('Tệp lượt duyệt có Pet hoặc bậc không hợp lệ.')
    decisions = {}
    forms = defaultdict(dict)
    for decision in incoming['decisions']:
        crop = by_path.get(decision['path'])
        choice = decision.get('choice')
        if (not crop or decision.get('version') != crop['version']
                or choice not in ('keep', 'remake', 'discard') or decision['path'] in decisions):
            if strict:
                raise ValueError(f"Lựa chọn sai hoặc khác phiên bản ảnh: {decision['path']}")
            continue
        pet_id, stage = crop['pet_id'], crop['stage']
        if choice != 'discard' and stage in forms[pet_id]:
            if strict:
                raise ValueError(f'{pet_id} có nhiều lựa chọn cho Dạng {stage}.')
            continue
        path = crop['path']
        row = {'path': path, 'choice': choice, 'version': crop['version']}
        image = dict(path=path, stage=stage, audit_id=crop['audit_id'], version=crop['version'], action=choice)
        if choice == 'remake':
            note = decision.get('remake_note', '')
            if not isinstance(note, str) or len(note) > 500:
                raise ValueError(f'Hướng làm lại không hợp lệ: {path}')
            row['remake_note'] = image['remake_note'] = note
        decisions[path] = row
        if choice != 'discard':
            forms[pet_id][stage] = image
    selected = []
    for pet_id, selected_forms in sorted(forms.items()):
        images = [selected_forms[stage] for stage in sorted(selected_forms)]
        lead = by_path[images[-1]['path']]
        selected.append({
            'pet_id': pet_id, 'name': lead['pet_name'], 'element': lead['element'],
            'pokiwar_rank': overrides.get(pet_id, ranks[pet_id]),
            'stage_count': len(images),
            'stages': [selected_forms.get(stage, {}).get('path') for stage in (1, 2, 3)],
            'images': images,
        })
    review = {'type': 'pet-studio-crop-review', 'schema_version': 2,
              'decisions': list(decisions.values()), 'ranks': overrides}
    approved = {'type': 'pet-studio-approved-catalog', 'schema_version': 2,
                'asset_root': 'artifacts/pokiwar-production/studio-ready', 'pets': selected}
    return review, approved


def import_vision_review(output, source, queue, pets):
    review_path = output / 'pet-studio-crop-review.json'
    if source is None and not review_path.exists():
        return None
    incoming = json.loads((source or review_path).read_text())
    review, approved = prepare_vision_review(incoming, queue, pets, strict=source is not None)
    if source:
        write_json(review_path, review)
    write_json(output / 'pet-studio-approved-catalog.json', approved)
    return review


def publish_vision_catalog(gallery, output, review_source=None):
    audit = runpy.run_path(str(Path(__file__).with_name('vision-audit.py')))
    previous = json.loads((output / 'master-catalog.json').read_text())
    with (output / '.vision-audit.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_SH)
        index = {row['id']: row for row in audit['get_index'](output, gallery)}
        reviewed = audit['review_records'](output / 'vision-decisions.jsonl', index)
        crops = json.loads((output / 'vision-crops/manifest.json').read_text())['images']
    named = {normalize(pet['name']): pet for pet in previous['pets'] if pet['identity_basis'] == 'manifest'}
    rows = {identifier: decision for identifier, decision in reviewed.items() if decision['status'] != 'discard'}
    ranks = {normalize(label): rank for rank, label in LABELS.items()}
    records = {}
    limited = []
    queue = defaultdict(list)
    for identifier, decision in rows.items():
        entry = crops.get(identifier, {})
        outputs = entry.get('outputs', [])
        expected = [decision['stage']] if decision['status'] == 'keep' else sorted(decision['stage'])
        if (entry.get('source_group_id') != index[identifier]['group_id'] or
                entry.get('decision') != decision['status'] or
                sorted(item['stage'] for item in outputs) != expected):
            raise ValueError(f'{identifier} thiếu bản cắt theo quyết định Vision.')
        records[identifier] = []
        for item in outputs:
            file = Path(item['path'])
            if item['kind'] != 'crop' or file.name != item['path'] or not (output / 'vision-crops' / file).is_file():
                raise ValueError(f'{identifier} có bản cắt không hợp lệ.')
            record = {
                'path': f'vision-crops/{file.name}', 'audit_id': identifier, 'stage': item['stage'],
                'size': item['size'], 'crop_box': item['source_box_px'], 'crop_flag': item.get('review'),
                'note': decision.get('note', ''), 'element': decision['element'],
                'rank': ranks[normalize(decision['pokiwar_rank'])],
            }
            queue[identifier].append({
                'path': record['path'], 'stage': record['stage'], 'audit_id': identifier,
                'folder': index[identifier]['path'].split('/')[0], 'crop_flag': record['crop_flag'],
                'element': record['element'], 'rank': record['rank'], 'version': entry['signature'],
            })
            if record['crop_flag']:
                limited.append(record)
            else:
                records[identifier].append(record)
    grouped_named = defaultdict(list)
    anonymous = []
    for identifier, key, members in vision_groups(rows, named):
        images = [record for row in members for record in records[row['id']]]
        if key and named[key]['studio_status'] != 'completed':
            grouped_named[key].extend(images)
            pet_id, name = named[key]['pet_id'], named[key]['name']
        else:
            pet_id, name = f'vision-{identifier[1:]}', f'Pet {identifier}'
            if images:
                anonymous.append(vision_pet(pet_id, name, images))
        for row in members:
            for item in queue[row['id']]:
                item.update(pet_id=pet_id, pet_name=name)
    pets = [vision_pet(pet['pet_id'], pet['name'], grouped_named[key], pet) for key, pet in named.items()]
    pets.extend(anonymous)
    pets.sort(key=lambda pet: (pet['studio_status'] != 'completed', -pet['stage_count'],
                               pet['identity_basis'] != 'manifest', pet['pet_id']))
    all_images = [image for images in records.values() for image in images]
    stats = {key: previous['stats'][key] for key in ('originals', 'original_visual_unique', 'named_pets')}
    stats.update(
        vision_reviewed=len(reviewed), vision_total=len(index), vision_pending=len(index) - len(reviewed),
        vision_decisions=dict(Counter(row['status'] for row in reviewed.values())),
        vision_crops=len(all_images) + len(limited), vision_catalog_crops=len(all_images),
        vision_crop_limits=dict(Counter(item['crop_flag'] for item in limited)), pet_clusters=len(pets),
        stage_counts=dict(Counter(pet['stage_count'] for pet in pets)),
        rank_counts=dict(Counter(pet['pokiwar_rank'] or 'unclassified' for pet in pets)),
    )
    catalog = {
        'schema_version': 1, 'mode': 'vision', 'rank_labels': LABELS, 'elements': ELEMENTS,
        'admin_contract': previous['admin_contract'], 'gallery_manifests': previous['gallery_manifests'],
        'stats': stats, 'pets': pets, 'limited_crops': limited, 'missing_named_pets': [
            entry for entry in previous['missing_named_pets']
            if not any(pet['name'] == entry['name'] and pet['stage_count'] for pet in pets)],
    }
    review_queue = [item for images in queue.values() for item in images]
    (output / 'vision-thumbnails').mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        paths = pool.map(lambda item: vision_thumbnail(output, item['path']), review_queue)
        for item, thumbnail in zip(review_queue, paths, strict=True):
            item['thumbnail'] = thumbnail
    review = import_vision_review(output, review_source, review_queue, pets)
    if review:
        catalog['imported_crop_review'] = review
        catalog['imported_crop_review_id'] = sha256(json.dumps(review, sort_keys=True).encode()).hexdigest()
    publish_catalog(output, catalog, review_queue)
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    return 0


def publish_catalog(output, catalog, source_queue, *, update_disk=True):
    catalog['name_review'] = name_review(catalog)
    if update_disk:
        catalog['stats']['free_after_bytes'] = disk_usage(output).free
    template = Path(__file__).with_name('studio-catalog.html').read_text()
    compact = {
        **{key: value for key, value in catalog.items() if key != 'limited_crops'},
        'pets': [{key: value for key, value in pet.items() if key not in {'stage_evidence', 'reference_images'}}
                 for pet in catalog['pets']],
        'sourceQueue': source_queue,
    }
    data = json.dumps(compact, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    temporary = output / 'index.html.pending'
    temporary.write_text(template.replace('##CATALOG_DATA##', data))
    temporary.replace(output / 'index.html')
    if update_disk:
        catalog['stats']['free_after_bytes'] = disk_usage(output).free
    write_json(output / 'master-catalog.json', catalog)


def rerank_catalog(gallery, output):
    catalog = json.loads((output / 'master-catalog.json').read_text())
    if catalog.get('mode') == 'vision':
        return publish_vision_catalog(gallery, output)
    inventory = json.loads((output / 'image-inventory.json').read_text())
    sprites = {image['path']: image for group in inventory for image in group['sprites']}
    before = catalog['stats']['rank_counts']
    changed = 0
    for pet in catalog['pets']:
        if pet['studio_status'] == 'completed':
            continue
        paths = [*filter(None, pet['stages']), *(image['path'] for image in pet['alternative_images'])]
        evidence = [sprites[path] for path in dict.fromkeys(paths) if path in sprites]
        rank, basis = rank_estimate(pet['name'], evidence, identifier=pet['pet_id'],
                                    named=pet['identity_basis'] == 'manifest')
        changed += pet['pokiwar_rank'] != rank
        pet.update(pokiwar_rank=rank, admin_tier=ADMIN_LABELS.get(rank), rank_basis=basis)
    counts = dict(Counter(pet['pokiwar_rank'] or 'unclassified' for pet in catalog['pets']))
    catalog['stats']['rank_counts'] = counts
    source_queue = [{'path': relative_to_output(gallery / group['representative'], output),
                     'group': group['disposition'], 'folder': group['representative'].split('/')[0]}
                    for group in inventory if not group['sprites']]
    publish_catalog(output, catalog, source_queue, update_disk=False)
    print(json.dumps({'previous_ranks': before, 'ranks': counts, 'changed': changed,
                      'review_candidates': len(catalog['name_review']['candidates'])}, ensure_ascii=False, indent=2))
    return 0


def run(args):
    gallery = args.gallery.resolve()
    output = args.output.resolve()
    if output.is_relative_to(gallery):
        raise ValueError('Output must be outside the source gallery.')
    if args.rerank_only:
        return rerank_catalog(gallery, output)
    if args.vision:
        return publish_vision_catalog(gallery, output, args.import_review)
    output.mkdir(parents=True, exist_ok=True)
    (output / 'sprites').mkdir(exist_ok=True)
    previous_inventory = output / 'image-inventory.json'
    if args.resume_ocr:
        catalog = json.loads((output / 'master-catalog.json').read_text())
        inventory = json.loads(previous_inventory.read_text())
        sources = [Source(group['representative'], False, (), digest=group['sha256'])
                   for group in inventory if 'thu-nho' not in Path(group['representative']).parts]
        refresh_ocr(args, gallery, output, catalog, sources)
        publish_catalog(output, catalog, json.loads((output / 'review-sources.json').read_text()))
        print(json.dumps(catalog['stats']['ocr'], ensure_ascii=False), flush=True)
        return 0
    previous_sprites = set()
    if previous_inventory.exists():
        previous_sprites = {sprite['path'] for group in json.loads(previous_inventory.read_text())
                            for sprite in group['sprites'] if sprite['crop_box']}
    free_before = disk_usage(output).free
    rows, names, manifests = gallery_records(gallery)
    print(f'Scanning {len(rows)} paths', flush=True)
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        rows = list(pool.map(lambda row: fingerprint(gallery, row), rows))
    exact, groups = group_duplicates(rows)
    exact_representatives = {digest: min(members, key=source_priority).relative
                             for digest, members in exact.items()}
    print(f'{len(exact)} exact groups, {len(groups)} visual groups', flush=True)
    origins = defaultdict(list)
    tentative = []
    inventory = []
    group_stats = Counter()
    unassigned = []

    for source, labels, members in groups:
        if source.thumbnail and not labels:
            sprites, disposition = [], 'thumbnail_only'
        else:
            sprites, disposition = prepare_sprite(gallery, output, source, labels)
        group_stats[disposition] += 1
        for label in labels:
            origins[label].extend(sprites)
        if not labels:
            tentative.extend(sprites)
        if not sprites:
            unassigned.append({'path': relative_to_output(gallery / source.relative, output),
                               'group': disposition, 'folder': source.relative.split('/')[0]})
        inventory.append({
            'representative': source.relative, 'group_id': source.digest,
            'disposition': disposition, 'pet_names': [names[label] for label in sorted(labels)],
            'identity_conflict': len(labels) > 1,
            'sha256': source.digest, 'phash': f'{source.phash:016x}', 'dhash': f'{source.dhash:016x}',
            'files': [{'path': row.relative, 'sha256': row.digest,
                       'relation': ('representative' if row is source else 'exact'
                                    if row.relative != exact_representatives[row.digest] else 'perceptual'),
                       'exact_representative': exact_representatives[row.digest],
                       'thumbnail': row.thumbnail} for row in sorted(members, key=source_priority)],
            'sprites': [sprite_row(sprite) for sprite in sprites],
        })

    pets = []
    registered = registered_concepts(gallery, output)
    for key, name in names.items():
        slug = key.replace(' ', '-')
        pets.append(pet_row(name, slug, origins[key], named=True, registered=registered.get(key)))

    for index, candidates in enumerate(automatic_clusters(tentative), 1):
        identity = sha256(' '.join(sorted(s.path for s in candidates)).encode()).hexdigest()[:16]
        pets.append(pet_row(f'Cụm {index:04d}', f'concept-{identity}', candidates))

    missing = {key: name for key, name in names.items() if not origins[key]}
    ocr_sources = [source for source, _, _ in groups if not source.thumbnail]
    print(f'Cataloged {len(pets)} Pet candidates. Searching {len(missing)} unresolved names.', flush=True)
    output_sprites = [sprite for group in inventory for sprite in group['sprites']]
    originals = [source for source in rows if not source.thumbnail and not source.error]
    target = [source for source in originals if not source.names]
    original_groups = [group for group in groups if any(not row.thumbnail for row in group[2])]
    target_groups = [group for group in groups if any(not row.thumbnail and not row.names for row in group[2])]
    stats = {
        'images_indexed': len(rows), 'originals': len(originals),
        'unassigned_originals': len(target), 'named_originals': len(originals) - len(target),
        'thumbnail_paths': sum(source.thumbnail for source in rows),
        'exact_unique': len(exact), 'visual_unique': len(groups),
        'original_exact_unique': len({source.digest for source in originals}),
        'original_visual_unique': len(original_groups),
        'target_exact_unique': len({source.digest for source in target}), 'target_visual_unique': len(target_groups),
        'dispositions': dict(group_stats), 'sprite_references': len(output_sprites),
        'atlas_sprites': sum(len(item['sprites']) for item in inventory if item['disposition'] == 'atlas'),
        'generated_sprites': sum(item['crop_box'] is not None for item in output_sprites),
        'pet_clusters': len(pets), 'named_pets': len(names),
        'named_status_counts': dict(Counter(pet['studio_status'] for pet in pets if pet['identity_basis'] == 'manifest')),
        'rank_counts': dict(Counter(pet['pokiwar_rank'] or 'unclassified' for pet in pets)),
        'stage_counts': dict(Counter(pet['stage_count'] for pet in pets)),
        'status_counts': dict(Counter(pet['studio_status'] for pet in pets)),
        'transform_bytes': sum((output / s['path']).stat().st_size for s in output_sprites if s['crop_box']),
        'free_before_bytes': free_before,
        'input_errors': [{'path': row.relative, 'error': row.error} for row in rows if row.error],
    }
    catalog = {
        'schema_version': 1, 'rank_labels': LABELS, 'elements': ELEMENTS,
        'admin_contract': {
            'rank_field': 'classification.rank', 'rank_max_length': 24,
            'stage_field': 'classification.form', 'stage_values': ['1', '2', '3'],
            'source': 'apps/admin-web/server/flow-library.ts',
        },
        'gallery_manifests': manifests, 'stats': stats,
        'missing_named_pets': [{'name': name} for name in missing.values()], 'pets': pets,
    }
    write_json(output / 'image-inventory.json', inventory)
    write_json(output / 'review-sources.json', unassigned)
    refresh_ocr(args, gallery, output, catalog, ocr_sources)
    publish_catalog(output, catalog, unassigned)
    current_sprites = {sprite['path'] for sprite in output_sprites}
    for obsolete in previous_sprites - current_sprites:
        if re.fullmatch(r'sprites/[0-9a-f]{32}\.png', obsolete):
            (output / obsolete).unlink(missing_ok=True)
    stats['free_after_bytes'] = disk_usage(output).free
    write_json(output / 'master-catalog.json', catalog)
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    return 1 if stats['input_errors'] else 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--gallery', type=Path, default=DEFAULT_ROOT / 'local-gallery')
    parser.add_argument('--output', type=Path, default=DEFAULT_ROOT / 'studio-ready')
    parser.add_argument('--jobs', type=int, default=min(8, os.cpu_count() or 1))
    parser.add_argument('--no-ocr', dest='ocr', action='store_false',
                        help='Only use local filenames when auditing unlinked named slots.')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--resume-ocr', action='store_true',
                      help='Continue OCR from the current inventory without rebuilding sprites.')
    mode.add_argument('--rerank-only', action='store_true',
                      help='Recompute ranks and review candidates from existing JSON without opening images.')
    mode.add_argument('--vision', action='store_true',
                      help='Publish the reviewed Vision decisions and saved cuts as the local catalog.')
    parser.add_argument('--import-review', type=Path,
                        help='Persist a Pet Studio review backup and its approved catalog. Requires --vision.')
    parser.add_argument('--ocr-limit', type=int, default=0,
                        help='Maximum additional OCR images to scan in this invocation (0 = all).')
    options = parser.parse_args()
    if options.import_review and not options.vision:
        parser.error('--import-review requires --vision')
    if not 1 <= options.jobs <= 32:
        parser.error('--jobs must be between 1 and 32')
    if options.ocr_limit < 0 or (options.resume_ocr and not options.ocr):
        parser.error('invalid OCR options')
    if options.output.resolve().is_relative_to(options.gallery.resolve()):
        parser.error('--output must be outside the gallery')
    options.output.mkdir(parents=True, exist_ok=True)
    with (options.output / '.catalog.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            parser.error('another build is writing to --output')
        raise SystemExit(run(options))
