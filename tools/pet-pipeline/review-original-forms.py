"""Rank cross-form candidates locally for human review. Never assigns stages or modifies Original.

With NumPy, Pillow and onnxruntime, pass a local DINOv2-small ONNX encoder:
  python tools/pet-pipeline/review-original-forms.py --model PATH --output DIRECTORY
The first column is the query. Other columns are visual neighbors, not confirmed matches.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw

LIBRARY = Path(__file__).resolve().parents[2] / 'artifacts/pokiwar-production/library/original'


def inventory(library):
    catalog = json.loads((library / 'catalog.json').read_text())
    entries = {}
    for pet in catalog['pets']:
        for stage, form in enumerate([{'images': pet.get('unassigned', [])}, *pet['forms']]):
            if not form:
                continue
            if stage and form['stage'] != stage:
                raise ValueError(pet['pet_id'])
            for image in form['images']:
                key = image['asset']
                path = library / 'assets' / (key + '.webp')
                if key in entries or path.resolve().parent != (library / 'assets').resolve() or not path.is_file():
                    raise ValueError(key)
                entries[key] = (stage, pet['pet_id'], path)
    if len(entries) != catalog['stats']['image_count']:
        raise ValueError('Catalog count mismatch')
    return dict(sorted(entries.items()))


def display(path, size):
    with Image.open(path) as src:
        im = src.convert('RGBA')
        im = im.crop(im.getbbox()).copy()
        im.thumbnail((size, size))
        canvas = Image.new('RGB', (size, size), '#cacdd3')
        canvas.paste(im, ((size-im.width)//2, (size-im.height)//2), im)
        return canvas


def unit(x):
    return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9)


def encode(files, model):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 5
    session = ort.InferenceSession(str(model), opts, providers=['CPUExecutionProvider'])
    embeddings = []
    for offset in range(0, len(files), 12):
        batch = np.stack([np.asarray(display(path, 224)) for path in files[offset:offset+12]]).astype('f')
        batch -= [123.675, 116.28, 103.53]
        batch /= [58.395, 57.12, 57.375]
        result = session.run(None, {'pixel_values': np.ascontiguousarray(batch.transpose(0,3,1,2))})[0]
        embeddings.append(np.hstack([unit(result[:,0]), unit(result[:,1:].mean(axis=1))]))
        if not offset % 120:
            print(offset, len(files), flush=True)
    return np.vstack(embeddings)


def review(entries, vectors, output):
    features = unit(vectors - vectors.mean(axis=0))
    scores = features @ features.T
    keys = list(entries)
    # Similar alternate poses can also appear under separate adult records.
    pairs = [(float(scores[i,j]), a, keys[j]) for i,a in enumerate(keys) if entries[a][0] == 3
             for j in np.flatnonzero(scores[i,:i] > .48)
             if entries[keys[j]][0] == 3 and entries[keys[j]][1] != entries[a][1]]
    pairs.sort(reverse=True)
    (output / 'adult-pairs.json').write_text(json.dumps(pairs, indent=2))
    for start in range(0, len(pairs), 45):
        page = Image.new('RGB', (5*232, 9*120), '#182733')
        draw = ImageDraw.Draw(page)
        for n, (_, left, right) in enumerate(pairs[start:start+45]):
            for side, key in enumerate((left, right)):
                x,y = n%5*232+side*101, n//5*120
                page.paste(display(entries[key][2], 99), (x,y))
                draw.text((x+3,y+99), key, fill='white')
        page.save(output / f'adults-{start//45}.jpg', quality=90)
    ranked = {}
    for i, key in enumerate(keys):
        stage, owner, _ = entries[key]
        if stage == 3:
            continue
        others = [keys[j] for j in np.argsort(-scores[i]) if entries[keys[j]][1] != owner]
        ranked[key] = {str(k): [x for x in others if entries[x][0] == k][:12]
                       for k in (1, 2, 3) if k != stage}
    (output / 'neighbors.json').write_text(json.dumps(ranked, indent=2))
    for stage in (0, 1, 2):
        todo = [key for key in ranked if entries[key][0] == stage]
        for start in range(0, len(todo), 10):
            rows = todo[start:start + 10]
            page = Image.new('RGB', (11*98, len(rows)*106), '#1b2432')
            draw = ImageDraw.Draw(page)
            for row, key in enumerate(rows):
                match = ranked[key]
                choices = match['2'][:4] if stage != 2 else match['1'][:4]
                for col, asset in enumerate([key, *choices, *match['3'][:6]]):
                    x, y = col*98, row*106
                    page.paste(display(entries[asset][2], 88), (x,y))
                    draw.text((x+3,y+89), asset[:15], fill=['#ffcf67','#80ebd3','#ffffff'][min(2, (col>0)+(col>4))])
            page.save(output / f'rank-{stage}-{start//10}.jpg', quality=90)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.output.resolve().is_relative_to(LIBRARY.resolve()):
        parser.error('Choose a review directory outside Original')
    args.output.mkdir(exist_ok=True, parents=True)
    entries = inventory(LIBRARY)
    files = [row[2] for row in entries.values()]
    fingerprint = hashlib.sha256(args.model.read_bytes())
    for path in files:
        fingerprint.update(path.name.encode())
        fingerprint.update(hashlib.sha256(path.read_bytes()).digest())
    cache = args.output / (fingerprint.hexdigest() + '.npy')
    if not cache.exists():
        np.save(cache, encode(files, args.model))
    review(entries, np.load(cache, allow_pickle=False), args.output)
    print('Reviewed', len(files), 'Original images')


if __name__ == '__main__':
    main()
