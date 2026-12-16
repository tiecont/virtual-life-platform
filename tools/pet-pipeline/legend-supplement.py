"""Map manually verified additional appearances to stable review IDs."""
from pathlib import Path
from hashlib import sha256
import json
from PIL import Image
import re
from collections import Counter

cache=Path('../../../review-legend')
catalog=json.loads((cache/'catalog.json').read_text())
names={p['name'].lower()for p in catalog['items']}
names.update(p['name'].lower()for p in json.load(open('../../../review-library/catalog.json'))['items'])
names.update(p['name'].lower()for p in json.load(open('../../../pet-studio-original-catalog.json'))['pets'])
names.update(k.split('-',1)[-1].replace('-',' ') for k in json.load(open('../../../pokiwar-web-review-decisions.json'))['decisions'])
titles=[l.strip().split('|',2)[2] for l in open('videos')]
out=[]
for row in Path('plusR').read_text().splitlines():
    k,rank,name=row.split(' ',2)
    assert re.fullmatch('[0-9]+-[0-9]+[lr]',k) and name.lower() not in names,name
    names.add(name.lower())
    i,t=map(int,k[:-1].split('-'))
    fn=k[:-1]+'.jpg'
    src=Path('stills')/fn
    w,h=Image.open(src).size
    col='pukiwo'if i<=7 else 'pokiwar'
    key=sha256((col+':'+name.lower()).encode()).hexdigest()[:28]
    x,s=(.11,.315) if 10<=i<=89 else (0,.412)
    right=k[-1]=='r'
    out.append(dict(code='L%03d'%(75+len(out)),id=key,collection=col,side='right' if right else 'left',name=name,rank=rank,stage=None,extra=True,width=w,height=h,start=1-x-s-.000001 if right else x,span=s,sha256=sha256(src.read_bytes()).hexdigest(),video=i,second=t,time=f'{t//60}:{t%60:02}',title=titles[i-1],still=fn))
Path('supplement.json').write_text(json.dumps(out,ensure_ascii=False,indent=2))
print(len(out),Counter(p['side']for p in out))
