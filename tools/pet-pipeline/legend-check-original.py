"""Find visual correspondences for manual verification against the review history."""
from pathlib import Path
import cv2 as cv, json,numpy as np
from concurrent.futures import ThreadPoolExecutor
cv.setNumThreads(1)
refs=json.load(open('../refs.json'))
refs+=[['H','../../review-library/'+p['id']+'-original.png']for p in json.load(open('../../../review-library/catalog.json'))['items'][419:]]
def feature(im):
    h,w=im.shape[:2];s=320/max(h,w)
    g=cv.resize(im,None,fx=s,fy=s,interpolation=cv.INTER_AREA if s<1 else cv.INTER_CUBIC)
    kp,d=cv.SIFT_create(nfeatures=300,contrastThreshold=.027).detectAndCompute(g,None)
    if d is None:return np.zeros((0,2),'f'),np.zeros((0,128),'f')
    return np.array([k.pt for k in kp],'f'),d
def ref(p):
    return feature(cv.imread('../'+p[1],cv.IMREAD_GRAYSCALE))
cache=Path('local-sift.npz')
if not cache.exists():
    with ThreadPoolExecutor(3)as e:
        a=list(e.map(ref,refs))
    np.savez(cache,pts=np.vstack([p for p,d in a]),desc=np.vstack([d for p,d in a]),num=np.repeat(np.arange(len(a)),[len(p)for p,d in a]))
db=np.load(cache);x,d,ids=db['pts'],db['desc'],db['num']
print(len(ids),flush=True)
engine=cv.flann_Index(d,dict(algorithm=1,trees=4))
def matches(im):
    p,v=feature(im)
    if not len(v):return []
    ind,dist=engine.knnSearch(v,6,params=dict(checks=72))
    a,b=np.where(dist<np.minimum(92000,dist[:,5:]*.87))
    ref=ids[ind[a,b]]
    out=[]
    for j in np.argsort(-np.bincount(ref))[:7]:
        f=ref==j
        if f.sum()<4:break
        u=p[a[f]];w=x[ind[a[f],b[f]]]
        m,k=cv.estimateAffinePartial2D(u,w,ransacReprojThreshold=5)
        if m is None or k.sum()<4:continue
        selected=u[k.ravel()>0]
        count=len(np.unique(selected.round(),axis=0))
        if count>=4 and np.ptp(selected,axis=0).min()>14:out.append((int(j),count))
    return sorted(out,key=lambda r:-r[1])
base=Path('../../../review-legend')
result={}
for row in json.load(open(base/'hd.json'))['items']:
    result[row['code']]=matches(cv.imread(str(base/'edits'/(row['id']+'-original.png')),0))
for f in sorted(Path('stills').glob('3-*.jpg')):
    im=cv.imread(str(f),0)
    if im is not None:result[f.stem]=matches(im[255:810,595:1350])
json.dump(result,open('sift-pairs.json','w'))
print({k:[(refs[j][0],j,n) for j,n in v]for k,v in result.items()if v},flush=True)
