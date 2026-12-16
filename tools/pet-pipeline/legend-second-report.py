"""Generate an auditable one-second coverage ledger. Run from the legend cache."""
import json, math, sys, time
from pathlib import Path
from collections import Counter
root=Path('fps1')
out=Path('../../../review-legend')
videos=[r.strip().split('|',2)for r in Path('videos').read_text().splitlines()]
assert len(videos)==len(set(row[0] for row in videos))==128
def publish():
    done=[];missing=[]
    for i,(k,d,title) in enumerate(videos,1):
        folder=root/str(i)
        if not (folder/'lanes.json').exists():
            missing.append(i);continue
        row=json.loads((folder/'lanes.json').read_text())
        n=row['n']
        assert row['key']==k and row['index']==i and n==math.ceil(float(row['duration'])-1e-5)
        info=dict(video=i,seconds=n,duration=float(row['duration']),previewHeight=row['height'])
        for side in ('left','right','center'):
            if side=='center' and i!=3:continue
            groups=row[side]
            assert sorted(j for g in groups for j in g['members'])==list(range(n))
            info[side]=len(groups)
        done.append(info)
    count=sum(r['seconds'] for r in done)
    summary=dict(videos=len(done),frames=count,panels=2*count,stepSeconds=1,
                 leftGroups=sum(r['left'] for r in done),rightGroups=sum(r['right'] for r in done),
                 middleAlbumGroups=sum(r.get('center',0)for r in done),
                 missing=missing)
    report=dict(summary=summary,method='Lấy mẫu video mỗi giây, đối chiếu từng phía với ảnh xem trước và gom các khung tương tự trong cùng video. Số nhóm không phải số Pet.',videos=done)
    target=out/'coverage-1s.json'
    tmp=target.with_suffix('.tmp');tmp.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    tmp.replace(target)
    print(len(done),count,2*count,summary['leftGroups'],summary['rightGroups'],flush=True)
    return len(done)
while True:
    if publish()==128 or '--watch' not in sys.argv or (root/'stop').exists():break
    time.sleep(15)
