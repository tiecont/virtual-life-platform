"""Compare both lanes independently in every locally cached channel preview.
Usage: run from the legend cache with the local CV environment. Representatives
are inspection aids, never decisions about which characters the user wants.
"""
from pathlib import Path
import json
import numpy as np
import cv2 as cv

cv.setNumThreads(1)
def read_frames(i):
    folder=Path('checks')/str(i)
    meta=json.loads((folder/'info').read_text())
    w,h,_,_,fps=meta['story']
    remaining=round(meta['duration']*fps)
    for j in range(meta['length']):
        grid=cv.imread(str(folder/f'{j}.jpg'))
        for y in range(0,grid.shape[0]-h+1,h):
            for x in range(0,grid.shape[1]-w+1,w):
                if remaining<=0:return
                yield grid[y:y+h,x:x+w]
                remaining-=1

def lane(frame,i,right):
    h,w=frame.shape[:2]
    low,high=(.124,.37) if 10<=i<=89 else (0,.345)
    if right:low,high=1-high,1-low
    return frame[round(.16*h):round(.80*h) if 10<=i<=89 else round(.92*h),round(low*w):round(high*w)]

def audit():
    coverage=json.loads(Path('coverage.json').read_text())
    results={}
    for index,info in sorted(coverage.items(), key=lambda v:int(v[0])):
        i=int(index)
        frames=list(read_frames(i))
        assert len(frames)==info['count']
        results[index]={'step':info['sampleStep'],'frames':len(frames)}
        for side in ['left','right']:
            # Group visually similar moments WITHIN a single video and lane.
            # Track both stable appearances and single-frame outliers.
            regions=[lane(f,i,side=='right') for f in frames]
            data=np.stack([cv.resize(r,(12,16),interpolation=cv.INTER_AREA)for r in regions]).astype('f')
            diff=np.mean(abs(data[1:]-data[:-1]),axis=(1,2,3))
            z=data.reshape(len(frames),-1)
            q=(z*z).mean(1)
            distances=np.sqrt(np.maximum(0,q[:,None]+q-2*(z@z.T)/z.shape[1]))
            groups=[]
            unassigned=np.ones(len(frames),bool)
            while unassigned.any():
                nearest=(distances<40)&unassigned
                count=nearest.sum(1)
                best=np.where(unassigned,count,-1).argmax()
                members=np.where(nearest[best])[0]
                medoid=members[distances[np.ix_(members,members)].mean(1).argmin()]
                groups.append([int(medoid),[int(k) for k in members]])
                unassigned[members]=False
            assert sorted(j for _,ids in groups for j in ids)==list(range(len(frames)))
            results[index][side]={'groups':groups,'changes':int((diff>=24).sum())}
    Path('side-audit.json').write_text(json.dumps(results,separators=(',',':')))
    print(len(results),sum(v['frames']for v in results.values()),{s:sum(len(v[s]['groups'])for v in results.values())for s in ['left','right']})
if __name__=='__main__':audit()

def sheets():
    from PIL import Image,ImageDraw
    data=json.loads(Path('side-audit.json').read_text())
    maps=[]
    for lo,hi in [(1,9),(10,36),(37,47),(48,89),(90,128)]:
        tiles=[]
        for i in range(lo,hi+1):
            info=data[str(i)]
            frames=list(read_frames(i))
            for side in ['left','right']:
                for j,ids in info[side]['groups']:
                    img=lane(frames[j],i,side=='right')
                    tiles.append((i,side[0],j*info['step'],len(ids),img))
        for offset in range(0,len(tiles),400):
            group=tiles[offset:offset+400]
            dest=Image.new('RGB',(20*47,((len(group)+19)//20)*64),'#141516')
            draw=ImageDraw.Draw(dest)
            for k,(i,s,t,n,img) in enumerate(group):
                x,y=k%20*47,k//20*64
                dest.paste(Image.fromarray(img[:,:,::-1]).resize((46,51)),(x,y))
                draw.text((x,y+50),str(i)+s+('+' if n>2 else ''),fill='#9bffdf' if s=='l' else '#ffc990',font_size=10)
                maps.append((len(maps),i,s,t,n))
            dest.save(f'lanes-{lo}-{offset}.jpg',quality=91)
    Path('side-map.json').write_text(json.dumps(maps))
if __name__=="__main__":sheets()
