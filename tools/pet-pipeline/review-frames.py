"""Prepare indexed sheets and review-only regions for the local web dashboard."""
import json, hashlib, argparse
from pathlib import Path
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageOps
from tempfile import NamedTemporaryFile

ROOT=Path(__file__).resolve().parents[2]/'artifacts/pokiwar-production'
OUT=ROOT/'studio-ready'
GALLERY=ROOT/'local-gallery'
TMP=Path('/tmp/aetheria-recheck')
def read(name):
    return json.loads((OUT/name).read_text())

def save(file,data):
    with NamedTemporaryFile('w',dir=file.parent,delete=False) as f:
        json.dump(data,f,ensure_ascii=False,separators=(',',':'))
    Path(f.name).replace(file)

def sheets():
    queue=read('vision-recheck.json')
    TMP.mkdir(parents=True,exist_ok=True)
    video=sorted((r for r in queue if '/tap-' in r['path']),key=lambda r:r['path'])
    still=sorted((r for r in queue if '/tap-' not in r['path']),key=lambda r:r['path'])
    def render(args):
        key,w,h,n,m,rows=args
        sheet=Image.new('RGB',(44+n*(w+1),m*(h+2)), '#34373c')
        draw=ImageDraw.Draw(sheet)
        for i,r in enumerate(rows):
            file=GALLERY/r['path']
            if hashlib.sha256(file.read_bytes()).hexdigest()!=r['sha256']:raise ValueError(file)
            with Image.open(file) as img:
                r['size']=img.size
                img.draft('RGB',(w*2,h*2))
                img.thumbnail((w,h))
                x,y=44+i%n*(w+1),i//n*(h+2)
                if not i%n: draw.text((1,y+h//2-6),r['key'],fill='white')
                sheet.paste(img.convert('RGB'),(x+(w-img.width)//2,y+(h-img.height)//2))
        sheet.save(TMP/(key+'.jpg'),quality=89)
    tasks=[]
    for prefix,seq,w,h,n,m in [('V',video,60,34,20,20),('S',still,110,104,10,10)]:
        for i,r in enumerate(seq):r['key']=f'{prefix}{i:05}'
        for i in range(0,len(seq),n*m):
            tasks.append((prefix+str(i//(n*m)),w,h,n,m,seq[i:i+n*m]))
    with ThreadPoolExecutor(6) as pool:list(pool.map(render,tasks))
    assert len(queue)==len(video)+len(still)==len(set(r['sha256'] for r in queue))
    save(TMP/'frames.json',video+still)
    print(len(video),len(still),Counter(tuple(r['size']) for r in video).most_common(6))
    for i,r in enumerate(video):
        if i==0 or video[i-1]['path'].split('/')[:-1]!=r['path'].split('/')[:-1]:print(i,r['path'].split('/')[-2],end=' ')

def layouts():
    layout = {}
    for line in Path(__file__).with_name('review-layouts.txt').read_text().splitlines():
        if not line or line.startswith('#'):
            continue
        prefix, rule, *spans = line.split()
        for span in spans:
            limits = span.split('-')
            for i in range(int(limits[0]), int(limits[-1])+1):
                layout[f'{prefix}{i:05}'] = rule
    return layout


def margin_bounds(row):
    """Measure margins only on sheets visually marked as single, flat-backdrop frames."""
    import numpy as np
    with Image.open(GALLERY / row['path']) as im:
        w, h = im.size
        thumb = im.convert('RGB')
        thumb.thumbnail((500,500))
        a = np.asarray(thumb, dtype=np.int16)
    background = np.median(a[[0,-1], :, :], axis=(0,1))
    yy, xx = np.where(abs(a-background).max(axis=2)>33)
    if not len(xx):
        return [0,0,w,h]
    x0, x1 = max(0, int(xx.min())-3), min(a.shape[1], int(xx.max())+4)
    y0, y1 = max(0, int(yy.min())-3), min(a.shape[0], int(yy.max())+4)
    return [round(x0*w/a.shape[1]), round(y0*h/a.shape[0]),
            round((x1-x0)*w/a.shape[1]), round((y1-y0)*h/a.shape[0])]


def regions(row, rule):
    w,h=row['size']
    if rule=='uncertain':
        return 'check', [[0,0,w,h]]
    if rule=='profile':
        n=int(row['key'][1:])
        side=72 if n<655 else 92 if n<760 else 112 if n<825 else 143
        return 'profile',[[155-side//2,max(0,136-side),side,min(side,137)]]
    if rule=='isolated':
        return 'solo',[margin_bounds(row)]
    if rule=='full':
        return 'single',[[0,0,w,h]]
    if rule.startswith('grid'):
        cols,rows=map(int,rule[4:].split('x'))
        edges=[(x*100/cols,y*100/rows,(x+1)*100/cols,(y+1)*100/rows)
               for y in range(rows) for x in range(cols)]
    else:
        if rule=='duel':
            rule='11,15,39,81;61,15,89,81'
        edges=[tuple(map(float,part.split(','))) for part in rule.split(';')]
    result=[]
    for x1,y1,x2,y2 in edges:
        l,t=round(x1*w/100),round(y1*h/100)
        result.append([l,t,round(x2*w/100)-l,round(y2*h/100)-t])
    return ('battle' if row['key'][0]=='V' and len(result)==2 else
            'sheet' if len(result)>1 else 'single'),result


def publish():
    frames=json.loads((TMP/'frames.json').read_text())
    identity = hashlib.sha256(''.join(r['sha256'] for r in frames).encode()).hexdigest()
    if identity != '0c4a9303ee9ea0b9dc14f48b3f778fe13b477ba9798453a9cae0cc2d01a66d75':
        raise ValueError('Danh sách ảnh đã thay đổi. Giữ nguyên bộ vùng cắt đã duyệt và lập lô mới.')
    old={r['id']:r['sha256'] for r in read('vision-recheck.json')}
    assert all(old[r['id']]==r['sha256'] for r in frames)
    index={r['group_id']:r['id'] for r in read('vision-audit-index.json')['images']}
    original={file['sha256']:index.get(g['group_id']) for g in read('image-inventory.json') for file in g['files']}
    rejected=set()
    operator=read('pet-studio-crop-review.json')['decisions']
    reviewed=set()
    for r in operator:
        key='#'+Path(r['path']).name[:4]
        reviewed.add(key)
        if r['choice']=='discard':
            rejected.add(key)
    prior=read('vision-focus.json')
    rules=layouts()
    verified = json.loads(Path(__file__).with_name('review-prior-matches.json').read_text())
    report=[]
    active=[]
    for r in frames:
        k=r['key']
        match=original[r['sha256']]
        if k in verified:
            if match != verified[k] or match not in rejected:
                raise ValueError('Cần đối chiếu lại ảnh đã bỏ: ' + k)
            report.append([k,'linked_to_prior_discard',match])
            continue
        assert r['id'] not in reviewed
        rule=rules.get(k,'uncertain')
        category,boxes=regions(r,rule)
        if r['id'] in prior:
            category='first44'
        elif match in reviewed and match not in rejected:
            category='variant'
        w,h=r['size']
        assert all(0<=x<x+width<=w and 0<=y<y+height<=h for x,y,width,height in boxes),k
        report.append([k,category,len(boxes)])
        old_vote=None
        if r['id'] in prior:
            old_vote=hashlib.sha256(json.dumps([r['sha256'],prior[r['id']]]).encode()).hexdigest()
        active.append(dict(key=k,ref=r['id'] if r['id'].startswith('#') else '',
                           category=category,boxes=boxes,sha256=r['sha256'],path=r['path'],
                           size=r['size'],previous=old_vote))
    stats={'files':len(frames),'active':len(active),'prior_linked':len(frames)-len(active),
           'views':sum(len(r['boxes']) for r in active),'by_kind':dict(Counter(r['category'] for r in active)),
           'regions':dict(Counter(r['category'] for r in active for _ in r['boxes']))}
    assert len(report)==len(set(x[0] for x in report))==len(frames)
    print(json.dumps(stats))
    save(OUT/'vision-batches-audit.json',{'stats':stats,'ledger':report})
    save(OUT/'vision-batches.json',{'stats':stats,'frames':active})

def compare():
    data=read('vision-batches-audit.json')['ledger']
    rows={r['key']:r for r in json.loads((TMP/'frames.json').read_text())}
    rejected={('#'+Path(v['path']).name[:4]): v['path'] for v in read('pet-studio-crop-review.json')['decisions'] if v['choice']=='discard'}
    pairs=[(key,ref) for key,kind,ref in data if kind=='linked_to_prior_discard']
    for offset in range(0,len(pairs),80):
        sheet=Image.new('RGB',(1440,990),'#363b41')
        d=ImageDraw.Draw(sheet)
        for i,(key,ref) in enumerate(pairs[offset:offset+80]):
            x,y=i%8*180,i//8*99
            d.text((x,y),key+' / '+ref)
            for col,path in enumerate([GALLERY/rows[key]['path'],OUT/rejected[ref]]):
                with Image.open(path) as img:
                    img.draft('RGB',(120,120))
                    img.thumbnail((85,82))
                    sheet.paste(img,(x+col*87,y+14))
        sheet.save(TMP/f'P{offset//80}.jpg',quality=90)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['sheets','publish','compare'])
    args=parser.parse_args()
    if args.action=='compare':
        compare()
    elif args.action=='sheets':
        sheets()
    else:
        publish()
