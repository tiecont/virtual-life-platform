#!/usr/bin/env python3
"""Build temporary contact sheets and record operator Vision decisions.

Example: python3 tools/pet-pipeline/vision-audit.py grids
         python3 tools/pet-pipeline/vision-audit.py record /tmp/grid-001-decisions.jsonl
         python3 tools/pet-pipeline/vision-audit.py status --last 300
         python3 tools/pet-pipeline/vision-audit.py crop --first 1 --last 300
"""

import argparse
from collections import Counter
import fcntl
import hashlib
import json
import math
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parents[2] / 'artifacts/pokiwar-production'
COLUMNS, ROWS = 6, 5
CELL_WIDTH, CELL_HEIGHT, HEADER = 240, 218, 33
PER_GRID = COLUMNS * ROWS
STATUSES = {'keep', 'split_2', 'split_3', 'discard'}
CROPS = {'auto_clean', 'trim_top', 'trim_bottom', 'trim_sides'}
ELEMENTS = {'Kim', 'Mộc', 'Thủy', 'Hỏa', 'Thổ'}
RANKS = {'D', 'C', 'B', 'A', 'S', 'Huyền Thoại', 'Mega', 'Mega S', 'Galaxy', 'Ancient', 'Titan'}
FONT_PATHS = (
    '/usr/share/fonts/noto/NotoSansMono-Bold.ttf',
    '/usr/share/fonts/noto/NotoSansMono-Regular.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
)


def save_text(path, content):
    with NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as temporary:
        name = Path(temporary.name)
        try:
            temporary.write(content)
            temporary.flush()
            name.replace(path)
        finally:
            name.unlink(missing_ok=True)


def build_index(inventory, gallery):
    known_images = set()
    for manifest in sorted(gallery.rglob('manifest.json')):
        data = json.loads(manifest.read_text())
        known_images.update((manifest.parent / image).resolve().relative_to(gallery).as_posix()
                            for pet in data['pets'] for image in pet['images'])
    groups = json.loads(inventory.read_text())
    index = []
    for group in groups:
        if any(not image['thumbnail'] and image['path'] not in known_images for image in group['files']):
            relative = group['representative']
            path = (gallery / relative).resolve()
            if not path.is_relative_to(gallery) or not path.is_file():
                raise ValueError(f'Ảnh đại diện không hợp lệ: {relative}')
            index.append({'id': f'#{len(index)+1:04d}', 'path': relative, 'group_id': group['group_id']})
    if not index or len({entry['group_id'] for entry in index}) != len(index):
        raise ValueError('Inventory không có nhóm ảnh hợp lệ hoặc có mã nhóm trùng.')
    return index


def get_index(output, gallery):
    path = output / 'vision-audit-index.json'
    if path.exists():
        data = json.loads(path.read_text())
        rows = data['images']
        if data['schema_version'] != 1 or [entry['id'] for entry in rows] != [
                f'#{number:04d}' for number in range(1, len(rows) + 1)]:
            raise ValueError('Chỉ mục Vision không hợp lệ.')
        return rows
    if (output / 'vision-decisions.jsonl').exists():
        raise ValueError('Đã có quyết định Vision. Cần chỉ mục gốc để giữ nguyên mã ảnh.')
    rows = build_index(output / 'image-inventory.json', gallery)
    save_text(path, json.dumps({'schema_version': 1, 'images': rows}, ensure_ascii=False) + '\n')
    return rows


def choose_font():
    for path in FONT_PATHS:
        if Path(path).is_file():
            return ImageFont.truetype(path, 24)
    return ImageFont.load_default(size=24)


def grid_image(entries, gallery, font):
    sheet = Image.new('RGB', (COLUMNS * CELL_WIDTH, ROWS * CELL_HEIGHT), '#777777')
    draw = ImageDraw.Draw(sheet)
    for number, entry in enumerate(entries):
        x = number % COLUMNS * CELL_WIDTH
        y = number // COLUMNS * CELL_HEIGHT
        draw.rectangle((x + 1, y + 1, x + CELL_WIDTH - 2, y + CELL_HEIGHT - 2),
                       fill='#a6a6a6', outline='#383838', width=2)
        draw.rectangle((x + 2, y + 2, x + CELL_WIDTH - 3, y + HEADER), fill='#252525')
        draw.text((x + 8, y + 4), entry['id'], font=font, fill='white')
        path = (gallery / entry['path']).resolve()
        if not path.is_relative_to(gallery):
            raise ValueError(f'Đường dẫn ngoài gallery: {entry["path"]}')
        bounds = (CELL_WIDTH - 10, CELL_HEIGHT - HEADER - 7)
        with Image.open(path) as source:
            source.draft('RGB', (max(bounds), max(bounds)))
            ImageOps.exif_transpose(source, in_place=True)
            source.thumbnail(bounds, Image.Resampling.LANCZOS)
            image = source.convert('RGBA') if 'A' in source.getbands() or 'transparency' in source.info else source.convert('RGB')
        left = x + (CELL_WIDTH - image.width) // 2
        top = y + HEADER + (CELL_HEIGHT - HEADER - image.height) // 2
        sheet.paste(image, (left, top), image if image.mode == 'RGBA' else None)
    return sheet


def selected_range(first, last, total):
    last = total if last is None else last
    if not 1 <= first <= last <= total:
        raise ValueError(f'Phạm vi phải nằm trong 1–{total}.')
    return first, last


def grids(index, gallery, directory, first, last):
    total = (len(index) + PER_GRID - 1) // PER_GRID
    first, last = selected_range(first, last, total)
    directory.mkdir(parents=True, exist_ok=True)
    font = choose_font()
    for number in range(first, last + 1):
        destination = directory / f'grid_{number:03d}.jpg'
        if destination.exists():
            continue
        start = (number - 1) * PER_GRID
        sheet = grid_image(index[start:start + PER_GRID], gallery, font)
        with NamedTemporaryFile(dir=directory, delete=False) as temporary:
            temporary_path = Path(temporary.name)
            try:
                sheet.save(temporary, format='JPEG', quality=88, subsampling=0)
                temporary.flush()
                temporary_path.replace(destination)
            finally:
                temporary_path.unlink(missing_ok=True)
    print(f'{last-first+1} lưới có sẵn tại {directory} | {index[(first-1)*PER_GRID]["id"]}–'
          f'{index[min(last*PER_GRID, len(index))-1]["id"]}')


def read_jsonl(path):
    with path.open(encoding='utf-8') as stream:
        for line, text in enumerate(stream, 1):
            if text.strip():
                try:
                    yield json.loads(text)
                except json.JSONDecodeError as error:
                    raise ValueError(f'{path.name} dòng {line}: {error.msg}') from error


def validate_decision(row, by_id):
    if not isinstance(row, dict):
        raise ValueError('Mỗi dòng quyết định phải là một object.')
    fields = {'id', 'status', 'crop_mode', 'stage', 'group_hint', 'element', 'pokiwar_rank'}
    if not fields <= row.keys() or row.keys() - fields - {'source_group_id', 'note'}:
        raise ValueError(f'Trường quyết định không hợp lệ: {row.get("id")}')
    identifier = row['id']
    if not isinstance(identifier, str) or identifier not in by_id:
        raise ValueError(f'Mã ảnh không có trong chỉ mục: {identifier}')
    status, stage, crop = row['status'], row['stage'], row['crop_mode']
    if status not in STATUSES:
        raise ValueError(f'{identifier}: trạng thái không hợp lệ.')
    if status == 'discard':
        if any(row[key] is not None for key in ('stage', 'crop_mode', 'group_hint', 'element', 'pokiwar_rank')):
            raise ValueError(f'{identifier}: ảnh loại bỏ phải để trống dữ liệu Pet.')
    else:
        stages = stage if isinstance(stage, list) else [stage]
        expected = 1 if status == 'keep' else int(status[-1])
        if (len(stages) != expected or (isinstance(stage, list) == (status == 'keep'))
                or any(type(item) is not int or item not in (1, 2, 3) for item in stages)
                or len(set(stages)) != expected):
            raise ValueError(f'{identifier}: danh sách dạng trái sang phải không hợp lệ.')
        if crop not in CROPS or row['element'] not in ELEMENTS or row['pokiwar_rank'] not in RANKS:
            raise ValueError(f'{identifier}: chế độ cắt, hệ hoặc bậc không hợp lệ.')
        hint = row['group_hint']
        if hint is not None and (not isinstance(hint, str) or not hint.strip()):
            raise ValueError(f'{identifier}: mã nhóm không hợp lệ.')
    if 'note' in row and (not isinstance(row['note'], str) or not row['note'].strip()):
        raise ValueError(f'{identifier}: ghi chú không hợp lệ.')
    group = by_id[identifier]['group_id']
    if row.get('source_group_id', group) != group:
        raise ValueError(f'{identifier}: nhóm ảnh đã thay đổi.')
    return {**row, 'source_group_id': group}


def review_records(path, by_id):
    records = {}
    if path.exists():
        for row in read_jsonl(path):
            checked = validate_decision(row, by_id)
            if checked['id'] in records:
                raise ValueError(f'Mã đã xuất hiện nhiều lần: {checked["id"]}')
            records[checked['id']] = checked
    return records


def record(path, submission, by_id):
    records = review_records(path, by_id)
    updated = 0
    for row in read_jsonl(submission):
        checked = validate_decision(row, by_id)
        if checked['id'] in records:
            raise ValueError(f'Đã có quyết định cho {checked["id"]}. Không ghi đè.')
        records[checked['id']] = checked
        updated += 1
    if not updated:
        raise ValueError('Không có quyết định để ghi.')
    save_text(path, ''.join(json.dumps(records[identifier], ensure_ascii=False) + '\n' for identifier in sorted(records)))
    print(f'Đã thêm {updated} quyết định. Lũy kế {len(records)}/{len(by_id)}.')


def report(path, index, first, last, pending):
    records = review_records(path, {entry['id']: entry for entry in index})
    first, last = selected_range(first, last, len(index))
    selected = index[first-1:last]
    remaining = [entry for entry in selected if entry['id'] not in records]
    if pending:
        print(json.dumps(remaining, ensure_ascii=False, indent=2))
        return
    counts = Counter(records[entry['id']]['status'] for entry in selected if entry['id'] in records)
    print(json.dumps({'range': [selected[0]['id'], selected[-1]['id']], 'counts': dict(counts),
                      'pending': len(remaining), 'reviewed': len(records), 'total': len(index),
                      'completion_percent': round(100 * len(records) / len(index), 2)}, ensure_ascii=False, indent=2))


def read_crop_regions(path, decisions):
    proposals = {}
    for row in read_jsonl(path) if path.is_file() else ():
        identifier, regions = row['id'], row['regions']
        decision = decisions.get(identifier)
        stages = decision['stage'] if decision else None
        stages = stages if isinstance(stages, list) else [stages]
        if not decision or decision['status'] == 'discard' or identifier in proposals:
            raise ValueError(f'{identifier}: chỉ thêm vùng cắt cho ảnh đã duyệt giữ hoặc tách.')
        if sorted(part['stage'] for part in regions) != sorted(stages):
            raise ValueError(f'{identifier}: vùng cắt không khớp các dạng đã duyệt.')
        for part in regions:
            if ('box' in part) == ('polygon' in part):
                raise ValueError(f'{identifier}: cần đúng một hình chữ nhật hoặc đa giác cho mỗi dạng.')
            if 'box' in part:
                left, top, right, bottom = part['box']
                if not (0 <= left < right <= 100 and 0 <= top < bottom <= 100):
                    raise ValueError(f'{identifier}: hình chữ nhật nằm ngoài ảnh hoặc không có diện tích.')
            elif len(part['polygon']) < 3 or not all(0 <= x <= 100 and 0 <= y <= 100 for x, y in part['polygon']):
                raise ValueError(f'{identifier}: đa giác nằm ngoài ảnh hoặc không đủ điểm.')
            for exclusion in part.get('exclude', []):
                if len(exclusion) < 3 or not all(0 <= x <= 100 and 0 <= y <= 100 for x, y in exclusion):
                    raise ValueError(f'{identifier}: vùng loại bỏ nằm ngoài ảnh hoặc không đủ điểm.')
        proposals[identifier] = {part['stage']: part for part in regions}
    return proposals


def clean_outer_border(image):
    alpha = image.getchannel('A')
    if alpha.getextrema()[0] < 255:
        return alpha.getbbox()
    rgb = image.convert('RGB')
    w, h = rgb.size
    edge = rgb.getpixel((0, 0))
    if any(max(abs(a - b) for a, b in zip(edge, rgb.getpixel(point))) > 8
           for point in ((w - 1, 0), (0, h - 1), (w - 1, h - 1))):
        return None
    diff = ImageChops.difference(rgb, Image.new('RGB', rgb.size, edge))
    bounds = diff.point(lambda value: 255 if value > 8 else 0).getbbox()
    # Fill or transparency at the edge is eligible for trimming. Preserve a
    # small source margin for anti-aliased highlights near the subject.
    if bounds:
        x0, y0, x1, y1 = bounds
        return (max(0, x0 - 3), max(0, y0 - 3), min(w, x1 + 3), min(h, y1 + 3))
    return None


def region_pixels(image, region):
    w, h = image.size
    def pixels(polygon):
        return [(min(w - 1, round(w * x / 100)), min(h - 1, round(h * y / 100))) for x, y in polygon]

    if 'box' in region:
        x0, y0, x1, y1 = region['box']
        bounds = (math.floor(w * x0 / 100), math.floor(h * y0 / 100),
                  math.ceil(w * x1 / 100), math.ceil(h * y1 / 100))
        points = None
    else:
        points = pixels(region['polygon'])
        bounds = (min(x for x, _ in points), min(y for _, y in points),
                  max(x for x, _ in points) + 1, max(y for _, y in points) + 1)
    if points is None and not region.get('exclude'):
        return image.crop(bounds), bounds
    left, top = bounds[:2]
    piece = image.crop(bounds)
    mask = Image.new('L', piece.size, 255 if points is None else 0)
    drawing = ImageDraw.Draw(mask)
    if points is not None:
        drawing.polygon([(x - left, y - top) for x, y in points], fill=255)
    for exclusion in region.get('exclude', []):
        drawing.polygon([(x - left, y - top) for x, y in pixels(exclusion)], fill=0)
    piece.putalpha(ImageChops.multiply(piece.getchannel('A'), mask))
    if region.get('exclude') and (visible := piece.getchannel('A').getbbox()):
        piece = piece.crop(visible)
        bounds = (left + visible[0], top + visible[1], left + visible[2], top + visible[3])
    return piece, bounds


def write_crop(path, piece):
    px, py = max(1, math.ceil(piece.width * .05)), max(1, math.ceil(piece.height * .05))
    canvas = ImageOps.expand(piece, border=(px, py), fill=(0, 0, 0, 0))
    with NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
        name = Path(temporary.name)
        try:
            canvas.save(temporary, 'PNG', compress_level=3)
            temporary.flush()
            name.replace(path)
        finally:
            name.unlink(missing_ok=True)
    return canvas.size


def crop_entry(gallery, directory, entry, decision, regions, previous):
    source = (gallery / entry['path']).resolve()
    if not source.is_relative_to(gallery):
        raise ValueError(f'{entry["id"]}: ảnh gốc nằm ngoài gallery.')
    signature = hashlib.sha256(json.dumps([1, entry['group_id'], decision, regions], sort_keys=True).encode()).hexdigest()
    if (previous and previous['signature'] == signature and previous['outputs']
            and all(item['kind'] == 'crop' and (directory / item['path']).is_file()
                    for item in previous['outputs'])):
        return previous
    info = {'id': entry['id'], 'source': entry['path'], 'source_group_id': entry['group_id'],
            'decision': decision['status'], 'group_hint': decision['group_hint'],
            'element': decision['element'], 'pokiwar_rank': decision['pokiwar_rank'],
            'signature': signature, 'outputs': []}
    if not regions and (decision['status'] != 'keep' or decision['crop_mode'] != 'auto_clean'):
        info['issue'] = 'missing_reviewed_region'
        return info
    with Image.open(source) as original:
        ImageOps.exif_transpose(original, in_place=True)
        image = original.convert('RGBA')
    for stage, region in (regions.items() if regions else [(decision['stage'], None)]):
        if region:
            piece, bounds = region_pixels(image, region)
        else:
            bounds = clean_outer_border(image) or (0, 0, *image.size)
            piece = image.crop(bounds)
        if not piece.getchannel('A').getbbox():
            raise ValueError(f'{entry["id"]}: vùng Dạng {stage} không có nội dung.')
        filename = f'{entry["id"][1:]}-form-{stage}.png'
        size = write_crop(directory / filename, piece)
        info['outputs'].append({'stage': stage, 'path': filename, 'kind': 'crop', 'size': list(size),
                                'source_box_px': list(bounds), 'region': region,
                                'review': region.get('review') if region else None})
    return info


def crop_visible(output, gallery, index, first, last, region_file):
    first, last = selected_range(first, last, len(index))
    by_id = {entry['id']: entry for entry in index}
    decisions = review_records(output / 'vision-decisions.jsonl', by_id)
    regions = read_crop_regions(region_file, decisions)
    directory = output / 'vision-crops'
    directory.mkdir(exist_ok=True)
    path = directory / 'manifest.json'
    manifest = json.loads(path.read_text()) if path.is_file() else {'schema_version': 1, 'images': {}}
    entries = manifest['images']
    counts = Counter()
    for entry in index[first-1:last]:
        identifier = entry['id']
        decision = decisions.get(identifier)
        if not decision or decision['status'] == 'discard':
            entries.pop(identifier, None)
            counts['discarded' if decision else 'unreviewed'] += 1
            continue
        result = crop_entry(gallery, directory, entry, decision, regions.get(identifier), entries.get(identifier))
        entries[identifier] = result
        counts.update(item['kind'] for item in result['outputs'])
        counts['needs_review'] += sum(bool(item.get('review')) for item in result['outputs'])
        counts['needs_regions'] += bool(result.get('issue'))
    save_text(path, json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'range': [index[first-1]['id'], index[last-1]['id']], 'counts': counts},
                     ensure_ascii=False, indent=2))


def recheck_queue(output, index):
    """Do not equate a Vision skip or perceptual similarity with an operator vote."""
    votes = json.loads((output / 'pet-studio-crop-review.json').read_text())['decisions']
    crops = json.loads((output / 'vision-crops/manifest.json').read_text())['images']
    reviewed = {row['path']: row for row in votes}
    completed = set()
    for key, crop in crops.items():
        if crop['outputs'] and all(reviewed.get('vision-crops/' + part['path'], {}).get('version')
                                   == crop['signature'] for part in crop['outputs']):
            completed.add(key)
    ids = {row['group_id']: row['id'] for row in index}
    groups = json.loads((output / 'image-inventory.json').read_text())
    queue = []
    for group in groups:
        key = ids.get(group['group_id'])
        for item in group['files']:
            if item['thumbnail'] or item['relation'] == 'exact':
                continue
            if item['relation'] == 'representative':
                if key in completed:
                    continue
                reason = 'outside_index' if not key else 'not_presented'
            else:
                reason = 'compare_with_reviewed' if key in completed else 'similar_frame'
            queue.append({'id': key if key and item['relation'] == 'representative' else item['sha256'],
                          'path': item['path'], 'sha256': item['sha256'], 'reason': reason})
    if len({row['id'] for row in queue}) != len(queue):
        raise ValueError('Mã kiểm tra lại bị trùng.')
    save_text(output / 'vision-recheck.json', json.dumps(queue, ensure_ascii=False) + '\n')
    print(json.dumps({'queue': Counter(row['reason'] for row in queue),
                      'operator_decisions': Counter(row['choice'] for row in votes)}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--gallery', type=Path, default=ROOT / 'local-gallery')
    parser.add_argument('--output', type=Path, default=ROOT / 'studio-ready')
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('recheck')
    grid_parser = commands.add_parser('grids')
    grid_parser.add_argument('--directory', type=Path, default=Path('/tmp/pet-vision-grids'))
    for command in (grid_parser, commands.add_parser('status'), commands.add_parser('pending')):
        command.add_argument('--first', type=int, default=1)
        command.add_argument('--last', type=int)
    commands.add_parser('record').add_argument('submission', type=Path)
    crop = commands.add_parser('crop')
    crop.add_argument('--first', type=int, default=1)
    crop.add_argument('--last', type=int)
    crop.add_argument('--regions', type=Path)
    args = parser.parse_args()
    output, gallery = args.output.resolve(), args.gallery.resolve()
    try:
        with (output / '.vision-audit.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            index = get_index(output, gallery)
            path = output / 'vision-decisions.jsonl'
            if args.command == 'recheck':
                recheck_queue(output, index)
            elif args.command == 'grids':
                grids(index, gallery, args.directory.resolve(), args.first, args.last)
            elif args.command == 'record':
                record(path, args.submission, {entry['id']: entry for entry in index})
            elif args.command == 'crop':
                crop_visible(output, gallery, index, args.first, args.last,
                             args.regions or output / 'vision-crop-regions.jsonl')
            else:
                report(path, index, args.first, args.last, args.command == 'pending')
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
