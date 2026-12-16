#!/usr/bin/env python3
"""Build a private, offline comparison for a batch in library/<batch>/.

Use --batch lo-02 with before/catalog.json and groups.json in that folder.
Pass the initial Pet IDs in review order using --pets vision-1234 ...
The catalog and originals are read-only inputs. Rebuild only after grouping.
"""
import argparse
import hashlib
import json
from pathlib import Path

LIBRARY = Path(__file__).resolve().parents[2] / 'artifacts/pokiwar-production/library'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def inventory(catalog):
    pets, assets = {}, {}
    for pet in catalog['pets']:
        key = pet['pet_id']
        if key in pets or len(pet['forms']) != 3:
            raise ValueError(key)
        pets[key] = pet
        for stage, form in enumerate([{'images': pet.get('unassigned', [])}, *pet['forms']]):
            if form is None:
                continue
            if stage and (form['stage'] != stage or not form['images']):
                raise ValueError(key)
            for image in form['images']:
                asset = image['asset']
                if asset in assets or Path(asset).name != asset:
                    raise ValueError(asset)
                for suffix in (['.webp'] if asset.startswith('web-') else ['.webp', '.png']):
                    path = LIBRARY / 'original/assets' / (asset + suffix)
                    if not path.is_file():
                        raise FileNotFoundError(path)
                assets[asset] = (key, stage, image)
    if (len(pets), len(assets)) != (catalog['stats']['pet_count'], catalog['stats']['image_count']):
        raise ValueError('Inventory mismatch')
    return pets, assets


def prior_review(folder, previous, current):
    review = read(previous / (folder.name + '-duyet.json'))
    catalog = previous / 'catalog.json'
    if (review['batch'] != folder.name or
            review['catalog_sha256'] != hashlib.sha256(catalog.read_bytes()).hexdigest()):
        raise ValueError('Review does not match the previous catalog')
    prior, _ = inventory(read(catalog))
    approved, returned = {}, {}
    for decision in review['decisions']:
        key = decision['pet_id']
        pet = prior[key]
        forms = [[i['asset'] for i in form['images']] if form else [] for form in pet['forms']]
        if (key not in current or key in approved or key in returned or
                decision['forms'] != forms or decision['status'] not in ('approved', 'revise') or
                decision['unassigned'] != [i['asset'] for i in pet.get('unassigned', [])]):
            raise ValueError('Invalid review entry ' + key)
        if decision['status'] == 'approved':
            if pet != current[key]:
                raise ValueError('Approved group changed ' + key)
            approved[key] = dict(status='approved', note=decision['note'])
        else:
            returned[key] = decision['note']
    updates = read(folder / 'rechecks.json')
    if set(updates) != set(returned):
        raise ValueError('Missing or unexpected follow-up groups')
    rechecks = {}
    for key, note in returned.items():
        if updates[key] == {'closed': True} and current[key] != prior[key]:
            continue
        if not isinstance(updates[key], str) or not updates[key].strip():
            raise ValueError('Invalid response to review for ' + key)
        rechecks[key] = dict(note=note, change=updates[key])
    return approved, rechecks


def build(folder, batch, previous=None):
    baseline = read(folder / 'before/catalog.json')
    # Account for the Original form-3 default when comparing a pre-migration batch.
    for pet in baseline['pets']:
        pending = pet.get('unassigned', [])
        if pending and all(img['asset'].startswith('web-') and img['action'] == 'keep' for img in pending):
            if pet['forms'][2] is None:
                pet['forms'][2] = {'stage': 3, 'images': []}
            pet['forms'][2]['images'].extend(pet.pop('unassigned'))
    old, before = inventory(baseline)
    current, after = inventory(read(LIBRARY / 'original/catalog.json'))
    reasons, links = {}, {}
    for row in read(folder / 'groups.json'):
        primary, other = row['retain'], row['related']
        if (primary not in old or other not in old or other in links or
                other not in current[primary]['aliases'] or not row['evidence'].strip()):
            raise ValueError(row)
        links[other] = primary
        reasons.setdefault(primary, []).append(row['evidence'])
    if set(old) - set(links) != set(current) or not set(batch) <= set(current):
        raise ValueError('Unexpected change in Pet IDs')
    for key, pet in current.items():
        if key not in reasons and old[key] != pet:
            raise ValueError('Unexpected change to ' + key)
        if any(old[key][field] != pet[field] for field in ('name', 'element', 'rank')):
            raise ValueError('Unexpected metadata for ' + key)
    if after != {asset: (links.get(owner, owner), slot, image)
                 for asset, (owner, slot, image) in before.items()}:
        raise ValueError('Unexpected asset, form, owner or image metadata change')
    approved, rechecks = prior_review(folder, previous, current) if previous else ({}, {})
    ids = list(dict.fromkeys([*rechecks, *batch, *reasons, *current]))
    pets = sorted((current[k] for k in ids), key=lambda p: p['pet_id'] not in reasons and p['pet_id'] not in rechecks)
    digest = hashlib.sha256((LIBRARY / 'original/catalog.json').read_bytes()).hexdigest()
    payload = dict(before=len(old), imageCount=len(after), pets=pets, batch=batch,
                   batchId=folder.name, catalogSha256=digest, approved=approved, rechecks=rechecks,
                   reasons={k: ' '.join(notes) for k, notes in reasons.items()},
                   ranks={k: old[v[0]]['rank'] for k, v in before.items()})
    template = Path(__file__).with_name('original-form-review.html').read_text(encoding='utf-8')
    encoded = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    (folder / 'index.html').write_text(template.replace('__REVIEW_DATA__', encoded), encoding='utf-8')
    print(f'{len(after)} images verified, {len(reasons)} groups, {len(links)} links')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--batch', required=True)
    parser.add_argument('--pets', nargs='*', default=[])
    parser.add_argument('--previous', type=Path, help='Prior catalog and exported review directory')
    args = parser.parse_args()
    folder = (LIBRARY / args.batch).resolve()
    if folder.parent != LIBRARY.resolve() or folder.name == 'original':
        parser.error('Choose a review folder under library/')
    build(folder, args.pets, args.previous)
