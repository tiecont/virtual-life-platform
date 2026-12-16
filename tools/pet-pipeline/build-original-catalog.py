#!/usr/bin/env python3
"""Import the approved review as a local, read-only Pet Studio Original library."""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import fcntl
from hashlib import file_digest
import json
from pathlib import Path
import re
import runpy
from shutil import copyfile
from tempfile import NamedTemporaryFile


BUILD = runpy.run_path(str(Path(__file__).with_name('build-studio-catalog.py')))
ASSET = re.compile(r'vision-crops/(\d{4}-form-[123])\.png')
WEB_FILE = re.compile(r'[a-z0-9-]+\.webp')


def read(path):
    return json.loads(path.read_text())


def digest(path):
    with path.open('rb') as image:
        return file_digest(image, 'sha256').hexdigest()


def review_image(output, name):
    # After import, the Original asset is the only copy retained.
    if not WEB_FILE.fullmatch(name):
        raise ValueError('Tên ảnh Original không hợp lệ.')
    original = output.parent / 'library' / 'original' / 'assets' / ('web-' + name)
    if original.is_file() and not original.is_symlink():
        return original
    return output / 'pokiwar-web-review-images' / name


def import_web_review(output, imported):
    snapshot = output / 'original-web-import.json'
    if not snapshot.is_file():
        return None
    batch = read(snapshot)
    pets = {pet['pet_id']: pet for pet in imported}
    owners = {}
    for pet in imported:
        for form in filter(None, pet['forms']):
            for image in form['images']:
                owners[digest(output / 'vision-thumbnails' / f"{image['asset']}.webp")] = pet['pet_id']

    stats = {'batch_id': batch['batch_id'], 'selected_pets': len(batch['entries']), 'new_pets': 0,
             'images': 0, 'duplicates': 0, 'unassigned': 0, 'verified_by_form': {}, 'defaulted_by_form': {}}
    for entry in batch['entries']:
        pet_id = f"web-{entry['id']}"
        if pet_id in pets:
            raise ValueError(f'Mã Pet Original bị trùng: {pet_id}')
        files = []
        for image in entry['images']:
            file = image['file']
            stage = image['stage']
            if not WEB_FILE.fullmatch(file) or (stage is not None and (
                    type(stage) is not int or stage not in (1, 2, 3) or not image.get('form_evidence'))):
                raise ValueError(f'Ảnh nguồn hoặc bằng chứng dạng không hợp lệ: {file}')
            files.append((image, digest(review_image(output, file))))

        matches = {owners[key] for _, key in files if key in owners}
        if len(matches) > 1:
            raise ValueError(f'Ảnh của {pet_id} trùng với nhiều Pet Original.')
        if matches:
            pet = pets[next(iter(matches))]
        else:
            pet = {'pet_id': pet_id, 'name': entry['name'], 'element': '', 'rank': '',
                   'forms': [None, None, None], 'aliases': []}
            pets[pet_id] = pet
            imported.append(pet)
            stats['new_pets'] += 1
        pet['series'] = entry['series']
        if matches and entry['name'] not in pet['aliases'] and entry['name'] != pet['name']:
            pet['aliases'].append(entry['name'])

        for image, key in files:
            if key in owners:
                stats['duplicates'] += 1
                continue
            owners[key] = pet['pet_id']
            stage = image['stage']
            asset = {'asset': f"web-{Path(image['file']).stem}", 'audit_id': '', 'action': 'keep',
                     'remake_note': '', 'caption': image['caption']}
            # Reviewed Original references without a numbered form default to form 3.
            # Keep the intake snapshot and counts distinct from source-confirmed stages.
            counts = stats['verified_by_form']
            if stage is None:
                stage = 3
                counts = stats['defaulted_by_form']
            form = pet['forms'][stage - 1]
            if form is None:
                form = pet['forms'][stage - 1] = {'stage': stage, 'images': []}
            form['images'].append(asset)
            counts[stage] = counts.get(stage, 0) + 1
            stats['images'] += 1
    return stats


def coverage(output, gallery, review, index):
    inventory = read(output / 'image-inventory.json')
    by_group = {item['group_id']: item for item in index.values()}
    on_disk = {path.relative_to(gallery).as_posix() for path in gallery.rglob('*')
               if path.is_file() and path.suffix.lower() in BUILD['IMAGE_SUFFIXES']}
    inventoried = {item['path'] for group in inventory for item in group['files']}
    decisions = {row['id']: row['status'] for row in map(json.loads, (output / 'vision-decisions.jsonl').open())}
    omitted = [{
        'source': group['representative'], 'names': group['pet_names'],
        'thumbnail_only': all(item['thumbnail'] for item in group['files']),
    } for group in inventory if group['group_id'] not in by_group]
    albums = defaultdict(Counter)
    for path in on_disk:
        albums[path.split('/')[0]]['files'] += 1
    for row in index.values():
        album = albums[row['path'].split('/')[0]]
        album['reviewed'] += row['id'] in decisions
        album['discarded_by_vision'] += decisions.get(row['id']) == 'discard'
    for decision in review['decisions']:
        source = index['#' + Path(decision['path']).name[:4]]['path']
        albums[source.split('/')[0]][decision['choice']] += 1
    return {
        'schema_version': 1, 'total_files': len(on_disk), 'inventoried_files': len(inventoried & on_disk),
        'visual_groups': len(inventory), 'vision_reviewed': len(decisions),
        'operator_reviewed': len(review['decisions']), 'discarded_by_vision': sum(x == 'discard' for x in decisions.values()),
        'albums': dict(sorted(albums.items())), 'excluded_groups': omitted,
        'unindexed_files': sorted(on_disk - inventoried), 'missing_files': sorted(inventoried - on_disk),
    }


def save_local_library(output, catalog):
    """Publish only reviewed files. Admin must work without the review workspace."""
    library = output.parent / 'library' / 'original'
    assets = library / 'assets'
    assets.mkdir(parents=True, exist_ok=True)
    files = {}
    for pet in catalog['pets']:
        images = [image for form in pet['forms'] if form for image in form['images']]
        for image in images + pet.get('unassigned', []):
            asset = image['asset']
            if asset.startswith('web-'):
                files[f'{asset}.webp'] = review_image(output, f'{asset[4:]}.webp')
            else:
                files[f'{asset}.png'] = output / 'vision-crops' / f'{asset}.png'
                files[f'{asset}.webp'] = output / 'vision-thumbnails' / f'{asset}.webp'

    for name, original in files.items():
        destination = assets / name
        checksum = digest(original)
        if destination.is_symlink():
            raise ValueError(f'Original cần tệp độc lập: {name}')
        if destination.exists() and digest(destination) == checksum:
            continue
        with NamedTemporaryFile(dir=assets, delete=False) as temporary:
            pending = Path(temporary.name)
        try:
            copyfile(original, pending)
            if digest(pending) != checksum:
                raise ValueError(f'Bản sao Original không khớp: {name}')
            pending.replace(destination)
        finally:
            pending.unlink(missing_ok=True)
    BUILD['write_json'](library / 'catalog.json', catalog)


def build_original(output, source, duplicate_file):
    review = read(output / 'pet-studio-crop-review.json')
    selection = read(output / 'pet-studio-approved-catalog.json')
    index = {row['id']: row for row in read(output / 'vision-audit-index.json')['images']}
    crops = read(output / 'vision-crops/manifest.json')['images']
    catalog = read(output / 'master-catalog.json')
    edits = read(duplicate_file) if duplicate_file.exists() else {'same_pet': []}
    pets = {pet['pet_id']: pet for pet in selection['pets']}
    images = {image['path']: (pet, image) for pet in pets.values() for image in pet['images']}
    reviewed = {row['path']: row for row in review['decisions']}
    expected = {f"vision-crops/{item['path']}": (row['signature'], item)
                for row in crops.values() for item in row['outputs']}
    if (len(reviewed) != len(review['decisions']) or set(reviewed) != set(expected) or
            any(row['version'] != expected[path][0] for path, row in reviewed.items()) or
            set(images) != {path for path, row in reviewed.items() if row['choice'] != 'discard'}):
        raise ValueError('Lượt duyệt chưa khớp hoàn toàn với bản cắt hiện tại.')
    if any((image['version'], image['stage'], image['action'], image.get('remake_note', '')) != (
            reviewed[path]['version'], expected[path][1]['stage'], reviewed[path]['choice'],
            reviewed[path].get('remake_note', '')) for path, (_, image) in images.items()):
        raise ValueError('Dạng hoặc ghi chú ảnh đã chốt không khớp với lượt duyệt.')

    def inspect(path):
        match = ASSET.fullmatch(path)
        if not match or not (output / 'vision-thumbnails' / f'{match[1]}.webp').is_file():
            raise ValueError(f'Bản cắt hoặc ảnh xem trước không hợp lệ: {path}')
        return path, digest(output / path)

    identical = defaultdict(list)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for path, key in pool.map(inspect, images):
            identical[key].append(path)

    parents = dict.fromkeys(pets)
    suppressed = {}

    def root(pet_id):
        while parents[pet_id] is not None:
            pet_id = parents[pet_id]
        return pet_id

    def link_pets(primary, related):
        if primary not in pets or related not in pets or primary == related:
            raise ValueError(f'Cặp nhóm Pet không thuộc lượt duyệt: {primary}, {related}')
        left, right = root(primary), root(related)
        if left != right:
            parents[right] = left

    def merge(primary, duplicate, evidence):
        if primary not in images or duplicate not in images or primary == duplicate:
            raise ValueError(f'Cặp trùng không thuộc lượt duyệt: {primary}, {duplicate}')
        left, right = (images[path][0]['pet_id'] for path in (primary, duplicate))
        if left != right:
            link_pets(left, right)
        suppressed.setdefault(duplicate, {'path': duplicate, 'retained_path': primary, 'evidence': evidence,
                                          'decision': reviewed[duplicate]})

    for match in edits['same_pet']:
        merge(f"vision-crops/{match['retain']}.png", f"vision-crops/{match['duplicate']}.png", match['evidence'])
    for paths in identical.values():
        if len(paths) < 2:
            continue
        primary = min(paths, key=lambda path: (path in suppressed, reviewed[path]['choice'] != 'keep', path))
        for duplicate in paths:
            if duplicate != primary:
                merge(primary, duplicate, 'Cùng SHA-256 PNG')

    confirmed_groups = [{key: pair[key] for key in ('retain', 'related', 'evidence')}
                        for pair in edits.get('confirmed_groups', [])]
    for pair in confirmed_groups:
        link_pets(pair['retain'], pair['related'])

    remaining = defaultdict(lambda: defaultdict(list))
    for path, (pet, image) in images.items():
        if path not in suppressed:
            remaining[root(pet['pet_id'])][image['stage']].append((pet, image))
    imported = []
    for pet_id, by_stage in sorted(remaining.items()):
        pet = pets[pet_id]
        merged_ids = [key for key in pets if root(key) == pet_id]
        ranks = {review['ranks'][key] for key in merged_ids if key in review['ranks']}
        if len(ranks) > 1:
            raise ValueError(f'{pet_id} có nhiều bậc đã chọn sau khi gộp.')
        forms = []
        for stage in (1, 2, 3):
            alternates = sorted(by_stage.get(stage, []), key=lambda option: (
                option[0]['pet_id'] != pet_id, option[1]['action'] != 'keep', option[1]['path']))
            if not alternates:
                forms.append(None)
                continue
            images_for_stage = []
            for _, image in alternates:
                asset = ASSET.fullmatch(image['path'])[1]
                images_for_stage.append({
                    'asset': asset, 'audit_id': image['audit_id'], 'action': image['action'],
                    'remake_note': image.get('remake_note', ''),
                })
            forms.append({'stage': stage, 'images': images_for_stage})
        imported.append({
            'pet_id': pet_id, 'name': edits.get('names', {}).get(pet_id, pet['name']), 'element': pet['element'],
            'rank': next(iter(ranks), pet['pokiwar_rank']), 'forms': forms,
            'aliases': [key for key in merged_ids if key != pet_id],
        })
    legacy_groups = len(imported)
    web_review = import_web_review(output, imported)
    web_images = web_review['images'] if web_review else 0
    imported.sort(key=lambda pet: ('series' not in pet,
                                   -sum(form is not None for form in pet['forms']), pet['pet_id']))
    report = coverage(output, source, review, index)
    stats = {
        'pet_count': len(imported), 'selected_before_dedup': len(images),
        'image_count': len(images) - len(suppressed) + web_images, 'duplicate_images': len(suppressed),
        'merged_groups': len(pets) - legacy_groups,
        'stages': dict(Counter(sum(form is not None for form in pet['forms']) for pet in imported)),
        'by_form': dict(Counter(form['stage'] for pet in imported for form in pet['forms'] if form)),
        'keep': sum(reviewed[path]['choice'] == 'keep' for path in images if path not in suppressed) + web_images,
        'remake': sum(reviewed[path]['choice'] == 'remake' for path in images if path not in suppressed),
    }
    if web_review:
        stats['web_review'] = {key: value for key, value in web_review.items() if key != 'batch_id'}
    BUILD['write_json'](output / 'pokiwar-source-coverage.json', report)
    BUILD['write_json'](output / 'original-merge-audit.json', {
        'duplicates': list(suppressed.values()), 'confirmed_groups': confirmed_groups,
    })
    original = {
        'type': 'pet-studio-original-catalog', 'schema_version': 1, 'stats': stats, 'pets': imported,
        'rank_labels': catalog['rank_labels'],
    }
    save_local_library(output, original)
    BUILD['write_json'](output / 'pet-studio-original-catalog.json', original)
    print(json.dumps(stats, ensure_ascii=False, indent=2))


def main():
    root = BUILD['DEFAULT_ROOT']
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=root / 'studio-ready')
    parser.add_argument('--gallery', type=Path, default=root / 'local-gallery')
    parser.add_argument('--duplicates', type=Path)
    args = parser.parse_args()
    with (args.output / '.catalog.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        build_original(args.output, args.gallery, args.duplicates or args.output / 'original-duplicate-review.json')


if __name__ == '__main__':
    main()
