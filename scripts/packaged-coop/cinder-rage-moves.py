"""Rank legal first-wave matches from visible Icarus Cinder screenshots."""
import argparse
import json
from collections import Counter
from pathlib import Path

from PIL import Image

from board_capture import board_bounds, cell_center

OBJECTIVES = ('rage', 'mana', 'damage', 'sustain')
# This evidence-only reference is a real full board with all nine known icons.
# Each key is its zero-based cell on the existing 556a70e8 Cinder intro frame.
REFERENCE_CELLS = {
    'rage': 0, 'special': 2, 'sword': 3, 'frost': 5, 'mana': 8,
    'astral': 12, 'shield': 16, 'heart': 17, 'nature': 29,
}

def crop(image, bounds, index):
    x, y = cell_center(bounds, index)
    half = round((bounds[2] - 12) / 8 * .32)
    return image.crop((x - half, y - half, x + half, y + half)).resize(
        (15, 15), Image.Resampling.BILINEAR).tobytes()

def distance(first, second):
    return sum((a - b) ** 2 for a, b in zip(first, second)) / len(first)

def classify(filename, calibration):
    bounds = board_bounds(filename)
    with Image.open(filename) as source:
        image = source.convert('RGB')
        cells, unclear = [], []
        for cell in range(64):
            pixels = crop(image, bounds, cell)
            ranked = sorted((distance(pixels, sample), kind)
                            for kind, sample in calibration.items())
            best, kind = ranked[0]
            if best > 7200 or best > .81 * ranked[1][0]:
                unclear.append(cell)
            cells.append(kind)
    if unclear:
        raise ValueError(f'Unclear rendered icons at cells {unclear}. Capture a settled board.')
    return bounds, cells

def matched(board):
    result = set()
    for index, kind in enumerate(board):
        if index % 8 < 6 and board[index + 1] == board[index + 2] == kind:
            result.update((index, index + 1, index + 2))
        if index < 48 and board[index + 8] == board[index + 16] == kind:
            result.update((index, index + 8, index + 16))
    return result

def legal_moves(board, bounds, objective):
    if matched(board):
        raise ValueError('The rendered board has an unresolved match. Capture after the board settles.')
    candidates = []
    for first in range(64):
        adjacent = []
        if first % 8 < 7:
            adjacent.append(first + 1)
        if first < 56:
            adjacent.append(first + 8)
        for second in adjacent:
            if board[first] == board[second]:
                continue
            swapped = board.copy()
            swapped[first], swapped[second] = swapped[second], swapped[first]
            cells = matched(swapped)
            if not cells:
                continue
            counts = Counter(swapped[cell] for cell in cells)
            # These are unmultiplied first-wave values, not forecasts. The
            # actual move still resolves through Rust and its hidden refills.
            rage = counts['rage'] * 10 + counts['special'] * 6
            mana = counts['mana'] * 12 + counts['special'] * 7
            sustain = counts['heart'] * 12 + counts['shield'] * 15
            sword = counts['sword']
            metrics = dict(rage=rage, mana=mana, damage=sword, sustain=sustain)
            candidates.append({
                'cells': [first, second],
                'clicks': [cell_center(bounds, first), cell_center(bounds, second)],
                'matched': dict(counts),
                'baseFirstWaveRage': rage,
                'baseFirstWaveMana': mana,
                'baseFirstWaveHealPlusShield': sustain,
                'rank': [metrics[objective], sustain, rage, len(cells)],
            })
    return sorted(candidates, key=lambda row: row['rank'], reverse=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('screenshot', type=Path)
    parser.add_argument('--reference', required=True, type=Path,
                        help='Existing 556a70e8 cinder-02-intro.png with the nine reference icons')
    parser.add_argument('--objective', choices=OBJECTIVES, default='rage')
    parser.add_argument('--limit', type=int, default=5)
    args = parser.parse_args()
    bounds = board_bounds(args.reference)
    with Image.open(args.reference) as source:
        image = source.convert('RGB')
        calibration = {kind: crop(image, bounds, index) for kind, index in REFERENCE_CELLS.items()}
    bounds, cells = classify(args.screenshot, calibration)
    recommended = legal_moves(cells, bounds, args.objective)
    print(json.dumps({'objective': args.objective, 'cells': cells, 'moves': recommended[:args.limit]}, indent=2))

if __name__ == '__main__':
    main()
