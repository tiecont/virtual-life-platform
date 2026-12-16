"""Rank already reviewed layouts and collapse repeats. Never writes operator decisions."""
from collections import Counter
from pathlib import Path
import hashlib,json,runpy,subprocess
import numpy as np

base=Path(__file__).resolve().parent
inspect=runpy.run_path(str(base/'inspect-review.py'))
read,OUT,CACHE=map(inspect.get,('read','OUT','CACHE'))
labels=runpy.run_path(str(base/'build-studio-catalog.py'))['LABELS']
batchfile=OUT/'batch-previews.json'
catalog=read(batchfile)
cells=[dict(cell,kind=batch['category']) for batch in catalog['batches'] for cell in batch['cells']]
n=len(cells)
digest=hashlib.sha256(batchfile.read_bytes()).hexdigest()

def collect():
    inspect['gather']()
    exe=CACHE/'pairs'
    subprocess.run(['g++','-O3','-fopenmp','-march=native',str(base/'compare-regions.cpp'),'-o',str(exe)],check=True)
    with (CACHE/'compare.bin').open('rb') as src,(CACHE/'pairs.bin').open('wb') as dest:
        subprocess.run([str(exe),str(n)],stdin=src,stdout=dest,check=True)
    (CACHE/'digest').write_text(digest)

def ranks():
    result={}
    for row in (base/'review-ranks.txt').read_text().splitlines():
        if row.startswith('#') or not row.strip(): continue
        prefix,spans,tiers=row.split()
        assert set(tiers.split('/'))<=labels.keys()
        for span in spans.split(','):
            ends=span.split('-')
            for i in range(int(ends[0]),int(ends[-1])+1):
                result[f'{prefix}{i:05}']=tiers.split('/')
    return result

def get_pairs():
    p=np.fromfile(CACHE/'pairs.bin','u2').reshape(-1,3)
    p=p[p[:,2]<192*18]
    return p[np.lexsort((p[:,1],p[:,0]))]

def metrics(p,a):
    out=[]
    for chunk in np.array_split(p, max(1,len(p)//800)):
        x,y=a[chunk[:,0]],a[chunk[:,1]]
        d=np.abs(x-y)
        out.append([d.mean((1,2,3)),d[:,6:19,6:18].mean((1,2,3)),(d.mean(-1)>43).mean((1,2))])
    return np.hstack(out)

def compare(p,a,stats,refs):
    d,c,z=stats
    mask=(d<18)&(c<19)&(z<.145)&(p[:,2]<192*13)
    score=d*.45+c*.35+p[:,2]/192*.2
    q=p[mask]
    gray=a.mean(axis=3).astype('f')
    gradient=np.diff(gray,axis=2)
    detail=np.sqrt(np.square(gradient).mean((1,2)))
    gradient/=np.maximum(1.,detail[:,None,None])
    neighbors=[[] for _ in cells]
    known={}
    for part in np.array_split(np.flatnonzero(mask),max(1,len(q)//900)):
        i,j=p[part,0],p[part,1]
        corr=(gradient[i]*gradient[j]).mean((1,2))
        for pos,sim in zip(part,corr):
            left,right=map(int,p[pos,:2])
            a1=cells[left]
            dist=score[pos]
            if right>=n:
                if dist<8 and sim>.88 and refs[right-n][2]=='original':
                    if left not in known or dist<known[left][0]:
                        known[left]=(dist,right-n)
                continue
            a2=cells[right]
            near=(a1['code'][0]=='V' and a2['code'][0]=='V' and
                  abs(int(a1['code'][1:6])-int(a2['code'][1:6]))<190 and
                  a1['code'][6:]==a2['code'][6:] and a1['kind']==a2['kind'])
            if a1['code'][:6]==a2['code'][:6] and dist>2:continue
            if dist<2 or (dist<9 and sim>.81) or (near and dist<14 and sim>.62 and c[pos]<17):
                neighbors[left].append(right)
                neighbors[right].append(left)
    return neighbors,known,detail

def build():
    if not (CACHE/'digest').exists() or (CACHE/'digest').read_text()!=digest:
        collect()
    refs=read(CACHE/'ref.json')
    features=np.load(CACHE/'sig.npy').astype('i2')
    p=get_pairs()
    file=CACHE/('metrics-'+digest+'.npy')
    if not file.exists():
        np.save(file,metrics(p,features))
    stats=np.load(file)
    assert features.shape[0]==n+len(refs) and len(p)==stats.shape[1]
    neighbors,known,detail=compare(p,features,stats,refs)
    ranks_by_key=ranks()
    choices=read(OUT/'batch-decisions.json') if (OUT/'batch-decisions.json').exists() else {}
    def preference(i):
        cell=cells[i]
        w,h=cell['rect'][2:]
        return (cell['id'] in choices,cell['kind']=='first44',i in known,
                len(neighbors[i]),min(w,h),detail[i],-i)
    owners={}
    for i in sorted(range(n),key=preference,reverse=True):
        if i in owners:continue
        owners[i]=i
        # No transitive merging: every alternate matches its displayed representative directly.
        for j in neighbors[i]:
            if cells[j]['id'] not in choices and cells[j]['kind']!='first44':
                owners.setdefault(j,i)
    counts=Counter(owners.values())
    output={}
    for i,cell in enumerate(cells):
        k=cell['code']
        slots=ranks_by_key.get(k[:6],[])
        suggestion=slots[min(len(slots)-1,int(k.split('-')[1])-1 if '-' in k else 0)] if slots else None
        if cell['kind']=='check' or k[:6] in {'V01829','V05768'}:
            suggestion=None
        reason='scene' if k.startswith('V') and cell['kind']=='battle' else 'visual'
        if i in known:
            suggestion=refs[known[i][1]][1] or suggestion
            reason='original'
        if k[:6] in {'V01829','V05768'}:
            suggestion=None
        if not suggestion:reason='uncertain'
        owner=owners[i]
        output[cell['id']]={'rank':suggestion,'basis':reason,
            'duplicateOf':cells[owner]['id'] if owner!=i else None,
            'copies':counts[i]-1 if owner==i else 0,
            'inOriginal':i in known}
    for row in output.values():
        if row['duplicateOf']:
            parent=output[row['duplicateOf']]
            if parent['rank'] and row['basis']!='original':
                row['rank']=parent['rank']
    result={'digest':digest,'suggestions':output}
    pending=OUT/'review-proposals.pending'
    pending.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')))
    pending.replace(OUT/'review-proposals.json')
    print('original matches',len(known),'clusters',len(counts),'repeats',n-len(counts))
    print(Counter(v['rank'] for v in output.values() if not v['duplicateOf'] and not v['inOriginal']))
    print('no proposal outside check',[c['code'] for c in cells if c['kind']!='check' and not output[c['id']]['rank']][:50])
if __name__=='__main__':build()
