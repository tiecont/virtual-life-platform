"""Local review comparisons. Signatures are never used to infer Pet ranks."""
from pathlib import Path
import hashlib,json,sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]/'artifacts/pokiwar-production'
OUT=ROOT/'studio-ready'
CACHE=Path('/tmp/aetheria-recheck')
CACHE.mkdir(exist_ok=True)
def read(p):
    return json.loads(p.read_text())

def visual_signature(rgb):
    # Grid averaging of the displayed part of the crop, ignoring letterbox padding.
    h,w=rgb.shape[:2]
    if min(h,w)<24:
        rgb=np.repeat(np.repeat(rgb,24//h+1,0),24//w+1,1)
        h,w=rgb.shape[:2]
    ys=np.arange(25)*h//24
    xs=np.arange(25)*w//24
    sums=np.add.reduceat(np.add.reduceat(rgb,ys[:-1],axis=0,dtype=np.int32),xs[:-1],axis=1,dtype=np.int32)
    return (sums/(np.diff(ys)[:,None]*np.diff(xs)[None,:])[:,:,None]).astype('uint8')

def sheet_features(b):
    with Image.open(OUT/'batch-previews'/f"{b['key']}.webp") as image:
        a=np.asarray(image)
        output=[]
        for i,c in enumerate(b['cells']):
            x,y=i%8*256,i//8*256
            w,h=c['rect'][2:]
            u,v=round(w*256/max(w,h)),round(h*256/max(w,h))
            u,v=max(1,u),max(1,v)
            x+=(256-u)//2
            y+=(256-v)//2
            output.append(visual_signature(a[y:y+v,x:x+u,:3]))
        return output

def ref_features(path):
    with Image.open(path) as image:
        a=np.asarray(image.convert('RGBA'))
        valid=a[:,:,3]>64
        y,x=np.where(valid)
        if not len(y): return np.zeros((24,24,3),dtype=np.uint8)
        a=a[y.min():y.max()+1,x.min():x.max()+1]
        rgb=np.where((a[:,:,3]>64)[:,:,None],a[:,:,:3],np.array([29,40,44],dtype=np.uint8))
        return visual_signature(rgb)

def gather():
    catalog=read(OUT/'batch-previews.json')
    originals=read(ROOT/'library/original/catalog.json')
    users=read(OUT/'pet-studio-crop-review.json')
    refs=[]
    for p in originals['pets']:
        for f in p['forms']+[{'images':p.get('unassigned',[])}]:
            if f:
                for i in f['images']:
                    refs.append((ROOT/'library/original/assets'/(i['asset']+'.webp'),p['rank'],'original'))
    for c in users['decisions']:
        if c['choice']=='discard':
            refs.append((OUT/'vision-thumbnails'/Path(c['path']).with_suffix('.webp').name,'','discard'))
    with ThreadPoolExecutor(5) as pool:
        features=[r for b in pool.map(sheet_features,catalog['batches']) for r in b]
        features+=list(pool.map(ref_features,[r[0] for r in refs]))
    a=np.stack(features)
    np.save(CACHE/'sig.npy',a)
    (CACHE/'ref.json').write_text(json.dumps([(p.stem,r,s) for p,r,s in refs]))
    a.reshape(len(a),8,3,8,3,3).mean(axis=(2,4)).astype('uint8').tofile(CACHE/'compare.bin')
    print(a.shape)

if __name__=='__main__':gather()
