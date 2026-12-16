"""Compare every sampled second against previous previews, separately by side.
Members (including one-frame events) remain indexed. Groups only order inspection.
Use --watch while the scan is running. No selections are written here.
"""
import importlib.util,sys,time,json
from pathlib import Path
import numpy as np, cv2 as cv
cv.setNumThreads(1)
mod=importlib.util.spec_from_file_location('audit',Path(__file__).with_name('audit-legend-sides.py'))
aud=importlib.util.module_from_spec(mod);mod.loader.exec_module(aud)
root=Path('fps1')
def region(im,i,side):
    h,w=im.shape[:2]
    if side=='center':return im[round(h*.15):round(h*.78),round(w*.29):round(w*.71)]
    return aud.lane(im,i,side=='right')
def vector(im,i,side):
    return cv.resize(region(im,i,side),(10,12),interpolation=cv.INTER_AREA).ravel()
def sqdist(x,y):
    return np.maximum(0,((x*x).sum(1)[:,None]+(y*y).sum(1)-2*(x@y.T))/x.shape[1])
def cluster(x,base):
    near=np.sqrt(sqdist(x,base).min(1))
    distances=sqdist(x,x)
    nearset=distances<37**2
    size=nearset.sum(1)
    seen=np.zeros(len(x),bool);out=[]
    while not seen.all():
        seed=int(np.where(seen,-1,size).argmax())
        mem=np.flatnonzero(nearset[seed]&~seen)
        costs=distances[np.ix_(mem,mem)].mean(1)
        t=int(mem[costs.argmin()])
        seen[mem]=True
        size-=nearset[mem].sum(0)
        out.append(dict(t=t,novel=round(float(near[t]),2),far=int(mem[near[mem].argmax()]),peak=round(float(near[mem].max()),2),members=mem.tolist()))
    assert sorted(t for g in out for t in g['members'])==list(range(len(x)))
    return out
def run(i):
    folder=root/str(i)
    doc=json.loads((folder/'ok.json').read_text())
    sides=['left','right']+(['center'] if i==3 else [])
    images=[cv.imread(str(folder/f'{t:05}.jpg'))for t in range(doc['n'])]
    if any(x is None for x in images):raise ValueError(i)
    base=list(aud.read_frames(i))
    for side in sides:
        x,y=[np.float32([vector(im,i,side)for im in seq])for seq in (images,base)]
        doc[side]=cluster(x,y)
    (folder/'lanes.tmp').write_text(json.dumps(doc,separators=(',',':')))
    (folder/'lanes.tmp').replace(folder/'lanes.json')
    print(i,len(images),*[len(doc[s])for s in sides],flush=True)
if __name__=='__main__':
    while True:
        for f in root.glob('*/ok.json'):
            if not (f.parent/'lanes.json').exists():run(int(f.parent.name))
        if '--watch' not in sys.argv or len(list(root.glob('*/lanes.json')))==128 or (root/'stop').exists():break
        time.sleep(3)
