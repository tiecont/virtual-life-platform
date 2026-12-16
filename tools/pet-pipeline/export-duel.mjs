// Encode a completed, full-rate review-duel run. Never infer missing action frames.
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [source, output] = process.argv.slice(2)
if (!source || !output?.endsWith('.mp4')) throw Error('Usage: export-duel.mjs CAPTURE_DIR OUTPUT.mp4')
const path = file => join(source, file)
const json = file => JSON.parse(readFileSync(path(file), 'utf8'))
const [match] = json('battle.json')
const {finished, fps, frames, cues} = json('timing.json')
const skip = 5 // Initial texture upload at 60 Hz
const hits = cues.filter(([,key]) => key === 'damage_impact')
if (!finished || !match.winner || fps !== 60 || hits.length !== match.moves.length ||
    !Number.isSafeInteger(frames) || frames <= skip || frames > 9000 ||
    statSync(path('game.f32')).size !== frames*6400) throw Error('Incomplete review capture')
const repeats = [], hashes = []
for (let i = 0; i < frames; i++) {
  const hash = createHash('sha256').update(readFileSync(path(i+'.jpg'))).digest('hex')
  if (hash === hashes.at(-1)) repeats.push(i)
  hashes.push(hash)
}
const audit = {
  seed: match.seed, hash: match.hash, frames, skip, unique: new Set(hashes).size,
  hits: hits.map(([frame],i) => ({frame, move:match.moves[i], repeats:repeats.filter(n=>n >= frame-12 && n <= frame+10)})),
  repeats,
}
writeFileSync(path('frames-check.json'), JSON.stringify(audit,null,2))
const duration = (frames-skip)/fps
const audio = ['-f','f32le','-ar','48000','-ac','2','-i',path('game.f32')]
const ffmpeg = args => {
  const result = execFileSync('ffmpeg', ['-nostdin','-hide_banner','-nostats','-n','-threads','3','-filter_threads','2',...args],
    {stdio:['ignore','ignore','pipe'],encoding:'utf8'})
  return result
}
const normalize = 'atrim=start_sample='+skip*800+',asetpts=PTS-STARTPTS,loudnorm=I=-14:TP=-1.8:LRA=8'
// Store the measurement to make the second pass reproducible.
const pass = spawnSync('ffmpeg', ['-nostdin','-hide_banner','-nostats',...audio,
  '-af',normalize+':print_format=json','-f','null','-'], {encoding:'utf8'})
if (pass.status !== 0) throw Error(pass.stderr)
const measure = pass.stderr
const j = JSON.parse(measure.slice(measure.indexOf('{'),measure.lastIndexOf('}')+1))
if (!Number.isFinite(Number(j.input_i))) throw Error('Missing program audio')
writeFileSync(path('loudness.json'),JSON.stringify(j,null,2))
const correction = ':measured_I='+j.input_i+':measured_LRA='+j.input_lra+':measured_TP='+j.input_tp+
  ':measured_thresh='+j.input_thresh+':offset='+j.target_offset+':linear=true'
ffmpeg(['-framerate',String(fps),'-start_number',String(skip),'-i',path('%d.jpg'),...audio,
  '-map','0:v:0','-map','1:a:0','-t',String(duration),'-af',normalize+correction+
  ',aresample=48000,asetpts=N/SR/TB,afade=t=out:st='+Math.max(0,duration-.68)+':d=0.68',
  '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
  '-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709',
  '-c:v','libx264','-preset','veryfast','-threads','4','-crf','15','-g','120',
  '-c:a','aac','-b:a','224k','-ar','48000','-movflags','+faststart',
  '-metadata','title=Pokiwar • '+match.player+' × '+match.opponent,resolve(output)])
const probe = JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
  'stream=width,height,r_frame_rate,duration,codec_name,channels,nb_frames,start_time,sample_rate','-of','json',resolve(output)],{encoding:'utf8'}))
const [video,sound] = probe.streams
if (+video.nb_frames !== frames-skip || video.r_frame_rate !== '60/1' || sound.channels !== 2 ||
    Math.abs(Number(sound.duration)-duration) > .022) throw Error('Output stream duration mismatch')
writeFileSync(path('probe.json'), JSON.stringify(probe,null,2))
console.log({duration,hits:hits.length,hitRepeats:audit.hits.flatMap(h=>h.repeats).length,probe:probe.streams})
