"""Re-qualify four X11 window captures against the one native PG journal."""
import hashlib
from io import BytesIO
import json
import os
import re
from pathlib import Path
from subprocess import run as run_command
import sys

from PIL import Image, ImageChops
from board_capture import enabled_coop_exit, populated_board


def max_rgb(image):
    red, green, blue = image.split()
    return ImageChops.lighter(red, ImageChops.lighter(green, blue))


def pixel_bands(occupied, offset):
    spans = []
    start = None
    for index, present in enumerate([*occupied, False], offset):
        if present and start is None:
            start = index
        elif not present and start is not None:
            spans.append((start, index - 1))
            start = None
    return spans


def min_grid_gap(spans):
    if len(spans) != 8:
        return None
    return min(right[0] - left[1] - 1 for left, right in zip(spans, spans[1:]))


def measure_opening_board(frame, bounds, reference):
    left, top, side = bounds
    x, y = left + 4, top + 4
    inside = frame.crop((x, y, left + side - 3, top + side - 3)).convert('RGB')
    width, height = inside.size
    brightness = max_rgb(inside)
    thresholds = {}
    for threshold in (90, 100, 120):
        mask = brightness.point(lambda value: 255 if value >= threshold else 0)
        pixels = mask.tobytes()
        columns = pixel_bands((any(pixels[column::width]) for column in range(width)), x)
        rows = pixel_bands((any(pixels[row * width:(row + 1) * width]) for row in range(height)), y)
        thresholds[threshold] = {'columnBandsInclusive': columns, 'rowBandsInclusive': rows,
                                 'minColumnGapPx': min_grid_gap(columns), 'minRowGapPx': min_grid_gap(rows)}

    columns = thresholds[90]['columnBandsInclusive']
    rows = thresholds[90]['rowBandsInclusive']
    if not columns or not rows:
        return {'thresholds': thresholds, 'brightPixelBounds': None, 'rgbComparisonToFirst': None}, None
    area = (columns[0][0], rows[0][0], columns[-1][1] + 1, rows[-1][1] + 1)
    art = frame.crop(area).convert('RGB')
    comparison = None
    if reference is not None and area == reference[0]:
        difference = max_rgb(ImageChops.difference(reference[1], art))
        total = art.width * art.height
        comparison = {'sampledPixels': total, 'differingPixels': total - difference.histogram()[0]}
    return {'thresholds': thresholds, 'brightPixelBounds': area,
            'rgbSha256': hashlib.sha256(art.tobytes()).hexdigest(), 'rgbComparisonToFirst': comparison}, (area, art)


run = Path(sys.argv[1])
expected_size = list(map(int, sys.argv[2].split('x')))
acceptance = json.loads((run/'four-native-run.json').read_text())
assert acceptance['harnessRevision'] == (run/'source-sha.txt').read_text().strip()
assert acceptance['playerRevision'] == (run/'player-source-sha.txt').read_text().strip()
assert acceptance['accounts'] == acceptance['sessions'] == 4
assert acceptance['distinctTickets'] >= 4
assert acceptance['startVersion'] == 1
rotation_mode = os.environ.get('PACKAGED_QA_FOUR_ROTATION')
forced_recovery = rotation_mode in ('2', '3', '4')
settle_fire = rotation_mode in ('3', '4')
turn_count = 9 if settle_fire else 8 if forced_recovery else 4
opening_started = acceptance['openingStartedUnixMs']
opening_ended = acceptance['openingEndedUnixMs']
assert 0 < opening_ended - opening_started <= 15_000
assert [item['seat'] for item in acceptance['seats']] == [0, 1, 2, 3]
displays, processes, assigned = set(), set(), set()
clients = []
opening_art_reference = None
for slot in range(4):
    local = run/f'client-{slot}'
    evidence = json.loads((local/'board.json').read_text())
    assert evidence['clientSlot'] == slot
    window = (local/'window-id').read_text().strip()
    assert int(window, 16) > 0
    display = (local/'display').read_text().strip()
    pid = int((local/'player-pid').read_text())
    assert pid > 0
    assigned.add(evidence['assignedSeat'])
    displays.add(display)
    processes.add(pid)
    name = '09-native-jewel-board.png'
    assert evidence['picture'] == name
    frame = local/name
    with Image.open(frame) as image:
        assert image.format == 'PNG'
        size = list(image.size)
        assert size == expected_size
        # Keep this visual observation independent of native acceptance. A
        # local highlight can legitimately change pixels in the same state.
        art_measurements, art_sample = measure_opening_board(image, evidence['bounds'], opening_art_reference)
        if slot == 0:
            opening_art_reference = art_sample
    assert list(populated_board(frame) or []) == evidence['bounds']
    frame_hash = hashlib.sha256(frame.read_bytes()).hexdigest()
    assert (evidence['visibleTurn'], evidence['visibleActiveSeat']) == (0, 0)
    assert opening_started <= evidence['capturedUnixMs'] < opening_ended
    clients.append({**evidence, 'picture': f'client-{slot}/{name}', 'dimensions': size,
                    'display': display, 'window': window, 'pid': pid, 'sha256': frame_hash,
                    'openingBoardArt': art_measurements})
assert len(displays) == len(processes) == 4
assert assigned == {0, 1, 2, 3}
assert clients[0]['assignedSeat'] == 0
if rotation_mode in ('1', '2', '3', '4'):
    rotation = json.loads((run/'four-rotation-journal.json').read_text())
    assert rotation['matchId'] == acceptance['matchId']
    issuers = [0, 1, 2, 3, None, 1, 2, 3, 0] if settle_fire else [0, 1, 2, 3] * (turn_count // 4)
    assert [row['issuerSeat'] for row in rotation['turns']] == issuers
    assert [row['version'] for row in rotation['turns']] == list(range(2, turn_count + 2))
    assert len({row['commandId'] for row in rotation['turns']}) == turn_count
    windows = [clients]
    opening_ended = min(opening_ended, rotation['turns'][0]['startedUnixMs'])
    assert all(opening_started <= client['captureStartedUnixMs'] <= client['capturedUnixMs'] < opening_ended
               for client in clients)
    for row in rotation['turns']:
        turn = row['turn']
        assert (turn, row['activeSeat']) == (row['version'] - 1, turn % 4)
        row['captures'] = []
        if settle_fire and turn == 4:
            windows.append(row['captures'])
            continue
        for slot, client in enumerate(clients):
            local = run/f'client-{slot}'
            screen = json.loads((local/f'handoff-{turn}.json').read_text())
            assert screen['clientSlot'] == slot and screen['assignedSeat'] == client['assignedSeat']
            assert screen['turn'] == turn and screen['activeSeat'] == row['activeSeat']
            assert row['startedUnixMs'] <= screen['captureStartedUnixMs'] <= screen['capturedUnixMs'] < row['endedUnixMs']
            name = f'10-team-turn-{turn}.png'
            assert screen['picture'] == name
            path = local/name
            with Image.open(path) as image:
                assert image.format == 'PNG' and list(image.size) == expected_size
            assert list(populated_board(path) or []) == screen['bounds']
            row['captures'].append({**screen, 'picture': f'client-{slot}/{name}',
                                    'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})
        windows.append(row['captures'])
    recoveries = []
    submissions = {}
    finish_input = None
    for slot, client in enumerate(clients):
        seat = client['assignedSeat']
        local = run/f'client-{slot}'
        inputs = json.loads((local/'rotation-input.json').read_text())
        for index, item in enumerate(inputs, start=1):
            action = item['action']
            assert action in {'end-turn', 'reconnect', 'retry'} or settle_fire and action == 'skill'
            name = f'rotation-input-{index:02d}-{action}.png'
            assert name == item['picture']
            path = local/name
            with Image.open(path) as image:
                assert image.format == 'PNG' and list(image.size) == expected_size
                x, y = item['position']
                assert 0 <= x < image.width and 0 <= y < image.height
            at = item['clickedUnixMs']
            start = item['captureStartedUnixMs']
            end = item['capturedUnixMs']
            assert opening_started <= start <= end <= at
            if not settle_fire or item['turn'] != turn_count:
                assert at < windows[-1][slot]['capturedUnixMs']
            entry = {**item, 'clientSlot': slot, 'assignedSeat': seat,
                     'picture': f'client-{slot}/{name}',
                     'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
            if action == 'end-turn':
                turn = item['turn']
                assert seat == turn % 4 and 0 <= turn < turn_count and turn not in submissions
                assert max(frame['capturedUnixMs'] for frame in windows[turn]) <= at
                assert at <= rotation['turns'][turn]['startedUnixMs']
                assert populated_board(path) is not None
                submissions[turn] = entry
            elif action == 'skill':
                assert finish_input is None and item['turn'] == turn_count and seat == turn_count % 4
                assert max(frame['capturedUnixMs'] for frame in windows[-1]) <= at
                finish_input = entry
            else:
                recoveries.append(entry)
    assert set(submissions) == {turn for turn, issuer in enumerate(issuers) if issuer is not None}
    for turn, row in enumerate(rotation['turns']):
        if turn in submissions:
            row['input'] = submissions[turn]
    if settle_fire:
        held, expired = rotation['turns'][3:5]
        assert expired['action'] == 'expireTurn' and expired['startedUnixMs'] >= held['deadlineUnixMs']
    if forced_recovery:
        recovery = json.loads((run/'four-forced-recovery.json').read_text())
        assert recovery['matchId'] == acceptance['matchId']
        assert recovery['before'] == recovery['after']
        assert recovery['before']['version'] == rotation['turns'][3]['version']
        assert recovery['before']['contentHash'] == acceptance['contentHash']
        assert recovery['generationAfter'] > recovery['generationBefore']
        assert [item['seat'] for item in recovery['admissions']] == list(range(4))
        recovery['clients'] = []
        for slot, client in enumerate(clients):
            local = run/f'client-{slot}'
            seat = client['assignedSeat']
            offline = json.loads((local/'forced-offline.json').read_text())
            joined = (windows[5][slot] if settle_fire else json.loads((local/'forced-rejoined.json').read_text()))
            joined_image = local/Path(joined['picture']).name
            admit_at = recovery['admissions'][seat]['consumedUnixMs']
            click = next(entry for entry in recoveries if entry['clientSlot'] == slot
                         and entry['picture'].endswith(('-reconnect.png', '-retry.png'))
                         and entry['capturedUnixMs'] == offline['capturedUnixMs'])
            for frame in (offline, joined):
                assert frame['clientSlot'] == slot and frame['assignedSeat'] == seat
                with Image.open(local/Path(frame['picture']).name) as image:
                    assert image.format == 'PNG' and list(image.size) == expected_size
            last_pre_restart = 3 if settle_fire else 4
            assert windows[last_pre_restart][slot]['capturedUnixMs'] <= recovery['stoppedUnixMs'] <= offline['captureStartedUnixMs']
            assert offline['capturedUnixMs'] <= recovery['restartedUnixMs']
            assert recovery['restartedUnixMs'] <= click['clickedUnixMs'] <= admit_at <= joined['captureStartedUnixMs']
            assert (joined['turn'], joined['activeSeat']) == ((5, 1) if settle_fire else (4, 0))
            assert list(populated_board(joined_image) or []) == joined['bounds']
            assert enabled_coop_exit(joined_image)
            if not settle_fire:
                assert joined['capturedUnixMs'] < rotation['turns'][3]['deadlineUnixMs']
            assert joined['capturedUnixMs'] <= submissions[8 if settle_fire and seat == 0 else seat + 4]['clickedUnixMs']
            recovery['clients'].append({'seat': seat, 'input': click, 'after': joined,
                                        'admissionToUsableHudMs': joined['capturedUnixMs'] - admit_at})
        acceptance['forcedRecovery'] = recovery
    if settle_fire:
        settlement = json.loads((run/'four-forced-fire-settlement.json').read_text())
        assert settlement['matchId'] == acceptance['matchId'] and settlement['issuerSeat'] == turn_count % 4
        assert settlement['terminalVersion'] == turn_count + 2
        assert finish_input is not None and finish_input['clickedUnixMs'] <= settlement['committedUnixMs']
        assert [reward['seat'] for reward in settlement['rewards']] == list(range(4))
        assert all(reward['outcome'] == 'won' for reward in settlement['rewards'])
        settlement['input'] = finish_input
        settlement['captures'] = []
        for slot, client in enumerate(clients):
            local = run/f'client-{slot}'
            frame = json.loads((local/'forced-fire-reward.json').read_text())
            assert frame['clientSlot'] == slot and frame['assignedSeat'] == client['assignedSeat']
            assert settlement['committedUnixMs'] <= frame['captureStartedUnixMs'] <= frame['capturedUnixMs']
            image_path = local/'forced-fire-reward.png'
            assert frame['picture'] == image_path.name
            with Image.open(image_path) as image:
                assert image.format == 'PNG' and list(image.size) == expected_size
                footer = image.convert('RGB').crop((0, image.height - 119, image.width, image.height - 31))
                payload = BytesIO()
                footer.resize((footer.width * 2, footer.height * 2), Image.Resampling.LANCZOS).save(payload, format='PNG')
            text = run_command(['tesseract', 'stdin', 'stdout', '--tessdata-dir',
                                os.environ['PACKAGED_QA_TESSDATA'], '--psm', '6'],
                               input=payload.getvalue(), capture_output=True, check=True).stdout.decode().lower()
            assert 'rewards received' in text
            settlement['captures'].append({**frame, 'sha256': hashlib.sha256(image_path.read_bytes()).hexdigest()})
        acceptance['fireSettlement'] = settlement
    if rotation_mode == '4':
        water = json.loads((run/'four-water-host-gate.json').read_text())
        assert water['mapId'] == 'tideglass-lagoon' and water['requiredPoints'] == 5000
        assert water['balances'] == [{'seat': seat, 'points': 250} for seat in range(4)]
        water['captures'] = []
        for slot, client in enumerate(clients):
            local = run/f'client-{slot}'
            frame = json.loads((local/'water-host-gate.json').read_text())
            assert frame['clientSlot'] == slot and frame['assignedSeat'] == client['assignedSeat']
            assert settlement['captures'][slot]['capturedUnixMs'] < frame['captureStartedUnixMs'] <= frame['capturedUnixMs']
            image_path = local/'water-host-gate.png'
            assert frame['picture'] == image_path.name
            with Image.open(image_path) as image:
                assert image.format == 'PNG' and list(image.size) == expected_size
                panel = image.convert('RGB').crop((0, 0, image.width, 400))
                payload = BytesIO()
                panel.resize((panel.width * 2, panel.height * 2), Image.Resampling.LANCZOS).save(payload, format='PNG')
            text = run_command(['tesseract', 'stdin', 'stdout', '--tessdata-dir',
                                os.environ['PACKAGED_QA_TESSDATA'], '--psm', '6'],
                               input=payload.getvalue(), capture_output=True, check=True).stdout.decode().lower()
            assert 'tideglass lagoon' in text and 'room hosting locked' in text
            assert re.search(r'250\s*/\s*5[,]?000', text)
            water['captures'].append({**frame, 'sha256': hashlib.sha256(image_path.read_bytes()).hexdigest()})
        acceptance['waterHostingGate'] = water

    for slot in {entry['clientSlot'] for entry in recoveries}:
        seat = clients[slot]['assignedSeat']
        first_click = min(entry['clickedUnixMs'] for entry in recoveries if entry['clientSlot'] == slot)
        admissions = [*rotation['admissions'], *recovery['admissions']] if forced_recovery else rotation['admissions']
        assert any(admission['seat'] == seat and first_click <= admission['consumedUnixMs'] <= windows[-1][slot]['capturedUnixMs']
                   for admission in admissions), f'Visible recovery for seat {seat} had no subsequent consumed admission'
    rotation['visibleRecovery'] = {'exercised': bool(recoveries),
                                   'inputs': sorted(recoveries, key=lambda entry: entry['clickedUnixMs'])}
    acceptance['rotation'] = rotation
print(json.dumps({**acceptance, 'result': 'PASS', 'clients': clients}, indent=2))
