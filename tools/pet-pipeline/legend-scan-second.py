"""Sample the review channel once per second. Run in the legend cache.
No account or browser credentials required. Each video is independently resumable."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json,math,os,shutil,subprocess as sp,sys,time
root=Path('fps1')
videos=[r.strip().split('|',2) for r in Path('videos').read_text().splitlines()]
def call(args,timeout):
    return sp.run(args,timeout=timeout,capture_output=True)
def one(i):
    key,duration,title=videos[i-1]
    d=root/str(i);d.mkdir(exist_ok=True,parents=True)
    if (d/'ok.json').exists():return
    src=d/'source'
    try:
        if not src.exists():
            if shutil.disk_usage(d).free<7*1024**3:raise ValueError('storage')
            partial=d/'partial'
            if partial.exists():partial.replace(d/'partial.part')
            r=call(['yt-dlp','--ignore-config','--no-playlist','--no-warnings','--quiet','--socket-timeout','24','--retries','2','--extractor-retries','1','--continue','-f',os.getenv('LEGEND_FORMAT','160/134/18/bv[height<=360][protocol=https]'),'-o',str(d/'partial'),'https://www.youtube.com/watch?v='+key],600)
            if r.returncode:
                print(i,'unavailable',r.stderr.decode(errors='replace').split('https://')[0][-125:],flush=True)
                return
            (d/'partial').replace(src)
        r=call(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,duration','-of','json',str(src)],12)
        v=json.loads(r.stdout)['streams'][0];seconds=float(v['duration'])
        if abs(int(duration)-seconds)>3:raise ValueError('duration')
        r=call(['ffmpeg','-v','error','-nostdin','-y','-threads','2','-i',str(src),'-an','-vf','fps=fps=1:start_time=0:round=up','-threads','1','-q:v','3','-start_number','0',str(d/'%05d.jpg')],240)
        count=len(list(d.glob('*.jpg')))
        if r.returncode or count!=math.ceil(seconds-1e-5) or any(not(d/f'{j:05}.jpg').is_file()for j in range(count)):
            print(i,'check',seconds,count,r.stderr[-90:],flush=True);return
        (d/'tmp.json').write_text(json.dumps(dict(index=i,key=key,n=count,**v)))
        (d/'tmp.json').replace(d/'ok.json')
        src.unlink()
        print(i,count,'ok',time.strftime('%H:%M:%S'),flush=True)
    except Exception as e:print(i,'error',type(e).__name__,str(e)[:60],flush=True)
if __name__=='__main__':
    seq=list(dict.fromkeys([117,38,43,100,12,5,10,42,3]+list(range(1,129))))
    with ThreadPoolExecutor(int(os.getenv('WORKERS',7)))as pool:list(pool.map(one,list(map(int,sys.argv[1:])) or seq))
