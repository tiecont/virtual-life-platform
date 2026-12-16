"""Exercise batch counts, visual assets and isolated votes with the current local build."""
import json
import sys
from collections import Counter
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

server = runpy.run_path(str(Path(__file__).with_name('review_batches.py')))
Review = server['Review']
output = server['DEFAULT']
audit = json.loads((output/'vision-batches-audit.json').read_text())
manifest = json.loads((output/'vision-batches.json').read_text())
web = Review(output)
batches = web.catalog['batches']
cells = [cell for batch in batches for cell in batch['cells']]
blocked = {key for key, reason, _ in audit['ledger'] if reason == 'linked_to_prior_discard'}
shown = {cell['code'].split('-')[0] for cell in cells}
assert len(shown) + len(blocked) == audit['stats']['files'] == 11293
assert not (shown & blocked)
assert len(web.items) == len(cells) == audit['stats']['views']
assert all(0 < len(b['cells']) <= 40 for b in batches)
assert not any(k in json.dumps(web.catalog) for k in ('source_url', 'local-gallery', 'nguon-cong-dong', 'https://'))
old = {Path(r['path']).name[:4] for r in json.loads((output/'pet-studio-crop-review.json').read_text())['decisions'] if r['choice']=='discard'}
assert all(cell['ref'][1:] not in old for cell in cells)
assert len({cell['previous'] for cell in cells if cell['previous']})==44
if (output/'review-proposals.json').exists():
    hints = {cell['id']: cell['hint'] for cell in cells}
    copies = Counter(h['duplicateOf'] for h in hints.values() if h['duplicateOf'])
    assert all(hints[key]['duplicateOf'] is None for key in copies)
    assert all(h['copies'] == copies[key] for key, h in hints.items())
    assert all(h['rank'] or h['basis']=='uncertain' for h in hints.values())
    assert not any(cell['hint']['duplicateOf'] for cell in cells if cell['previous'])
    assert not web.enlarged('/review-hd/../batch-decisions.json').is_file()
    print('Ranked representatives:',sum(bool(h['rank']) and not h['duplicateOf'] and not h['inOriginal']
                                        for h in hints.values()),'alternates:',sum(copies.values()))
if '--hd' in sys.argv:
    for key in web.items:
        with web.enlarged('/review-hd/'+key+'.jpg').open('rb') as stream:
            with Image.open(stream) as image:
                assert image.format == 'JPEG' and 768 <= max(image.size) <= 2048, key
                stream.seek(-2,2)
                assert stream.read() == b'\xff\xd9', key
    print('Verified enlarged JPEG previews:', len(web.items))
def decode(file):
    with Image.open(file) as im:
        assert im.size == (2048,1280)
        im.load()
with ThreadPoolExecutor(4) as pool:
    list(pool.map(decode,web.files.values()))
with TemporaryDirectory() as tmp:
    test=Path(tmp)
    (test/'batch-previews').symlink_to(output/'batch-previews',target_is_directory=True)
    (test/'batch-previews.json').write_text(json.dumps(web.catalog))
    r=Review(test)
    key=cells[0]['id']
    for choice in ('keep','remake','discard',None):
        r.decisions({'id':key, 'choice':choice, 'rank':'A','before':r.decisions().get(key)})
        assert Review(test).decisions().get(key,{}).get('choice')==choice
    r.legacy.write_text(json.dumps({cells[0]['previous']:{'choice':'discard','rank':''}}))
    assert r.decisions()[key]['choice']=='discard'
    for bad in ({'id':key,'choice':'keep'}, {'id':'invalid','choice':'discard'},
                {'id':cells[1]['id'],'choice':'keep','rank':'wrong'}):
        try:
            r.decisions(bad)
        except ValueError:
            pass
        else:
            raise AssertionError('Invalid vote accepted')
print('Verified:',len(shown),'frames,',len(cells),'views in',len(batches),'batches,',len(blocked),'linked to prior votes')

# Use a separate workspace to exercise the same vote API without touching user data.
VideoReview = server['VideoReview']
with TemporaryDirectory() as tmp:
    test = Path(tmp)
    folder = test/'review-library'
    folder.mkdir()
    key = 'f'*28
    entry = {'id':key,'rank':'A','hdWidth':1080,'hdHeight':720}
    (folder/'catalog.json').write_text(json.dumps({'items':[entry]}))
    r = VideoReview(test)
    assert not r.file('/review-library/../catalog.json').is_file()
    for choice in ('keep', 'remake', 'discard', None):
        before = r.decisions().get(key)
        change = {'id':key, 'choice':choice, 'before':before, 'rank':'S'}
        r.decisions(change)
        saved = VideoReview(test).decisions().get(key,{})
        assert saved.get('choice') == choice
        assert saved.get('rank','') == ('S' if choice in ('keep','remake') else '')
        try:
            r.decisions(change)
        except ValueError:
            pass
        else:
            raise AssertionError('Stale vote accepted')
    assert not r.legacy.exists()
print('Verified isolated video votes, undo, ranks and conflicting writes')

LegendReview = server['LegendReview']
with TemporaryDirectory() as tmp:
    test = Path(tmp)
    folder = test/'review-legend'
    folder.mkdir()
    key = 'a'*28
    sample = {'id':key,'rank':'ancient','side':'left','start':.1,'span':.35}
    path = folder/'catalog.json'
    path.write_text(json.dumps({'items':[sample]}))
    (folder/(key+'.jpg')).write_bytes(b'local test')
    review = LegendReview(test)
    assert review.file('/review-legend/'+key+'.jpg').is_file()
    assert not review.file('/review-legend/../catalog.json').is_file()
    assert not review.file('/review-library/'+key+'-hd.png').is_file()
    for choice in ('keep', 'remake', 'discard', None):
        before = review.decisions().get(key)
        vote = {'id': key, 'choice': choice, 'rank':'mega_s', 'before':before}
        review.decisions(vote)
        saved = LegendReview(test).decisions().get(key,{})
        assert saved.get('choice') == choice
        assert saved.get('rank','') == ('mega_s' if choice in ('keep','remake') else '')
        try:
            review.decisions(vote)
        except ValueError:
            pass
        else:
            raise AssertionError('Stale vote accepted')
    assert not (test/'video-library-decisions.json').exists()
    path.write_text(json.dumps({'items':[dict(sample,side='center',start=.25,span=.5)]}))
    assert key in LegendReview(test).items
    for bad in [dict(sample,side='none'),dict(sample,span=.9),dict(sample,id='../test')]:
        path.write_text(json.dumps({'items':[bad]}))
        try:
            LegendReview(test)
        except ValueError:
            pass
        else:
            raise AssertionError('Invalid still accepted')
print('Verified local reference files, vote isolation, rank, undo and concurrent edits')
