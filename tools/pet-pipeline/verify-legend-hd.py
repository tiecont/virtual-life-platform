"""Verify image pairs through the same localhost routes used by the review page."""
from collections import Counter
from pathlib import Path
from urllib.request import urlopen
from io import BytesIO
import json
import hashlib
from PIL import Image

def fetch(route):
    with urlopen('http://127.0.0.1:3439'+route,timeout=15) as response:
        return response.read()

folder=Path(__file__).resolve().parents[2]/'artifacts/pokiwar-production/studio-ready/review-legend'
data=json.loads(fetch('/api/legend'))
report=json.loads((folder/'side-report.json').read_text())
assert report['summary']==data['summary']
original=json.loads((folder/'catalog.json').read_text())['items']
items=data['items']
assert [(p['id'],p['code']) for p in original]==[(p['id'],p['code']) for p in items[:len(original)]]
assert len(items)==len(set(p['id']for p in items))==len(set(p['code']for p in items))==len(set(p['hdSha256']for p in items))
assert sorted(p['code']for p in items)==sorted(code for row in report['videos']for side in ['left','right','center']for code in row.get(side,[]))
for p in items:
    assert p['rank']in data['labels'] and max(p['hdWidth'],p['hdHeight'])==1080
    box=p['crop']
    assert 0<=box['left']<=p['frameWidth']-p['width'] and 0<=box['top']<=p['frameHeight']-p['height']
    for kind,w,h in [('original','width','height'),('hd','hdWidth','hdHeight')]:
        b=fetch('/review-legend/edits/'+p['id']+'-'+kind+'.png')
        assert hashlib.sha256(b).hexdigest()==p[kind+'Sha256']
        img=Image.open(BytesIO(b))
        assert img.size==(p[w],p[h]) and img.format=='PNG'
        img.verify()
print('Verified',len(items)*2,'PNGs',Counter(p['side']for p in items),'stable IDs',len(original),'previous votes',len(json.loads(fetch('/api/library'))['votes']))
