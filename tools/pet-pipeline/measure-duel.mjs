// Local visual timing audit for the two fixed-camera layouts. Emit only
// aggregate measurements and timestamp ranges. No source pixels are saved.
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import assert from 'node:assert/strict'

const { values } = parseArgs({ options: {
  reference: { type: 'string' }, video: { type: 'string' },
  baseline: { type: 'string' }, capture: { type: 'string' },
  'check-cadence': { type: 'boolean' },
  'check-links': { type: 'boolean' },
} })
if (!values.video && !values.reference && !values.capture) throw Error('Expected --video, --reference or --capture')
if (values['check-cadence'] && !values.capture) throw Error('--check-cadence requires --capture')
if (values['check-links'] && !values.capture) throw Error('--check-links requires --capture')

function summary(values) {
  if (!values.length) throw Error('No complete intervals for this layout')
  const sorted = values.slice().sort((a,b) => a-b)
  const percentile = p => {
    const i = (sorted.length - 1) * p
    const a = sorted[Math.floor(i)], b = sorted[Math.ceil(i)]
    return +(a + (b-a)*(i-Math.floor(i))).toFixed(3)
  }
  return { n: sorted.length, p25: percentile(.25), median: percentile(.5), p75: percentile(.75) }
}

async function exposure(file, original = false) {
  const width = original ? 640 : 208, height = original ? 360 : 208
  const filter = original ? 'fps=10,scale=640:360' : 'fps=10,crop=416:416:336:138,scale=208:208'
  // Board presence comes from contrast between the seven dark vertical
  // dividers and cell interiors. The two layouts have different tile pitches.
  const lines = original ? [259,281,304,326,349,371,394] : [26,52,78,104,130,156,182]
  const shift = original ? 10 : 13, top = original ? 60 : 6, bottom = original ? 228 : 202
  const intervals = []
  for (const start of original ? [176,675,919,1220] : [0]) {
    const proc = spawn('ffmpeg', ['-nostdin','-loglevel','error','-threads','3','-ss',String(start),
      '-i',file,...(original ? ['-t','56'] : []),'-filter_threads','2','-vf',filter,
      '-pix_fmt','gray','-f','rawvideo','-'], { stdio: ['ignore','pipe','inherit'] })
    const done = new Promise((resolve,reject) => {
      proc.once('error',reject)
      proc.once('close',resolve)
    })
    let carry = Buffer.alloc(0), frame = 0, previous, edge
    for await (const chunk of proc.stdout) {
      carry = Buffer.concat([carry,chunk])
      while (carry.length >= width*height) {
        let contrast = 0
        for (let y=top; y<bottom; y++) for (const x of lines) {
          const i = y*width + x
          contrast += carry[i+shift] - carry[i]
        }
        const visible = contrast > 49 * lines.length * (bottom-top)
        if (previous !== undefined && visible !== previous) {
          // Drop the two partial intervals cut by the sampling window.
          if (edge !== undefined) intervals.push({ start: +(start+edge/10).toFixed(1),
            visible: previous, seconds: (frame-edge)/10 })
          edge = frame
        }
        previous = visible
        frame++
        carry = carry.subarray(width*height)
      }
    }
    assert.equal(await done,0)
    assert.equal(carry.length,0)
    if (original) assert.equal(frame,560)
  }
  // Short flashes occur during counterattacks. Exclude flashes and long
  // menu holds from the summary, retaining the complete intervals below.
  const measure = visible => summary(intervals.filter(i => i.visible===visible && i.seconds>=.4 && i.seconds<10)
    .map(i=>i.seconds))
  return { board: measure(true), hidden: measure(false), intervals }
}

async function review(dir) {
  const json = async name => JSON.parse(await readFile(join(dir,name+'.json'),'utf8'))
  const [battle] = await json('battle'), motion = await json('motion')
  const timing = await json('timing'), audit = await json('frames-check')
  assert(timing.finished && timing.fps===60 && battle.hash===audit.hash)
  assert.deepEqual(audit.hits.map(h=>h.move),battle.moves)
  assert.deepEqual(motion.starts.map(row=>row.slice(1)),motion.expected)
  const actors = {}
  for (const side of ['player','opponent']) {
    const samples = motion.samples.filter(r=>r[1]===side && r[2]!=='faint')
    assert(samples.length)
    let still = 0, maxStill = 0
    for (let i=1; i<samples.length; i++) {
      const row = samples[i], prev = samples[i-1]
      still = row.slice(3).every((v,j) => v===prev[j+3]) ? still+1 : 0
      maxStill = Math.max(maxStill,still)
    }
    const gems = [...new Set(motion.starts.filter(s=>s[1]===side).map(s=>s[2]))]
    actors[side] = { samples:samples.length, maxStill, gems }
  }
  const chains = [], cadence = {}
  const starts = timing.cues.filter(([,name])=>name==='pet_action_started')
  assert.equal(starts.length,audit.hits.length,'Missing or extra attack start')
  let index = 0
  for (const [i,events] of battle.turns.entries()) {
    const n = events.filter(e => e==='damage_impact').length
    const frames = audit.hits.slice(index,index+n).map((hit,j)=>{
      const start = starts[index+j][0]
      const duration = hit.frame - start
      assert(duration>0 && (index+j===0 || start>audit.hits[index+j-1].frame),'Out of order attack')
      const group = cadence[hit.move] ??= {opening:[], continuation:[]}
      group[j===0?'opening':'continuation'].push(duration)
      return hit.frame
    })
    if (n>1) {
      const side = battle.actions[i].actor
      const samples = motion.samples.filter(row=>row[1]===side)
      const home = samples[0][3]
      const links = frames.slice(1).map((end,j)=>{
        const start = frames[j]
        const path = samples.filter(row=>row[0]>=start && row[0]<end)
        assert.equal(path.length,end-start,'Incomplete motion trace')
        const away = path.map(row=>Math.abs(row[3]-home))
        const idle = path.filter(row=>row[2]==='idle').length
        const minAway = Math.min(...away)
        if (values['check-links']) {
          assert.equal(idle,0,`Action ${i+1} returned to idle after hit ${j+1}`)
          // A stationary caster can start at home. Once across the arena
          // the actor must not return to that mark before the next hit.
          if (away[0]>100) assert(minAway>1,`Action ${i+1} reset after hit ${j+1}`)
        }
        return { idle, minAway, maxAway:Math.max(...away) }
      })
      chains.push({ action:i+1, side, links,
        seconds:frames.map(f=>+((f-audit.skip)/60).toFixed(3)), gaps:frames.slice(1).map((f,j)=>f-frames[j]) })
    }
    index+=n
  }
  assert.equal(index,audit.hits.length)
  if (values['check-links']) assert(chains.length,'No linked attacks to compare')
  if (values['check-cadence']) {
    let compared = 0
    for (const [move,{opening,continuation}] of Object.entries(cadence)) {
      if (!opening.length || !continuation.length) continue
      const ticks = opening.concat(continuation)
      assert(Math.max(...ticks)-Math.min(...ticks)<=1,move+' duration changed inside the chain')
      compared++
    }
    assert(compared>0,'No matching opener and continuation to compare')
  }
  return { hash:battle.hash, clusters:motion.starts.length, impacts:index, cadence,
    repeatedAtContacts:audit.hits.filter(h=>h.repeats.length), actors, chains }
}

const report = { sampleHz:10 }
if (values.reference) report.reference = await exposure(values.reference,true)
if (values.baseline) report.baseline = await exposure(values.baseline)
if (values.video) report.current = await exposure(values.video)
if (values.capture) report.game = await review(values.capture)
console.log(JSON.stringify(report,null,2))
