// Local game review. Use the headless shell only. The simulation, Pixi renderer,
// DOM, player input, AI and audio graph run inside the actual Vite application.
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { join } from 'node:path'
const {values: options} = parseArgs({ options: {
  port: {type:'string',default:'5196'}, seed: {type:'string',default:'65'},
  player: {type:'string',default:'solpyreon'}, opponent: {type:'string',default:'titancrag'},
  out: {type:'string'}, scan: {type:'string'}, frames: {type:'string',default:'5400'},
  every: {type:'string',default:'1'}, clean: {type:'boolean'},
} })
for (const id of [options.player, options.opponent]) {
  if (!/^[a-z0-9_-]+$/.test(id)) throw Error('Invalid catalog ID')
}
const local = new URL('http://127.0.0.1:' + Number(options.port))
const fps = 60
const limit = Number(options.frames)
if (!(limit > 0 && limit <= 9000 && Number.isInteger(limit)) || !options.out) throw Error('Expected --out DIR and up to 9000 frames')
const dir = options.out
await mkdir(dir, {recursive:true})
const browser = await chromium.launch({headless:true, args:[
  '--enable-begin-frame-control','--run-all-compositor-stages-before-draw',
  '--disable-threaded-animation','--disable-threaded-scrolling',
  '--autoplay-policy=no-user-gesture-required','--mute-audio',
  ...(process.env.POKIWAR_VULKAN === '1'
    ? ['--use-gl=angle','--use-angle=vulkan','--use-vulkan=native','--enable-features=Vulkan','--disable-vulkan-surface','--enable-gpu']
    : ['--enable-unsafe-swiftshader']),
]})
try {
  const page = await browser.newPage({viewport:{width:1088,height:720}})
  page.on('pageerror', error => console.error('page error',error))
  page.on('console', e => { if(e.type()==='error') console.error(e.text()) })
  const cdp = await page.context().newCDPSession(page)
  await page.route('**/*',route=>new URL(route.request().url()).origin===local.origin ? route.continue() : route.abort())
  // Let the compositor supply real rendering and advance game time in exact 60 Hz increments.
  await page.addInitScript(({fps,limit})=>{
    let now=0, serial=0, start=0
    const raf=new Map(), timers=new Map(), animations=new WeakMap()
    window.requestAnimationFrame = fn=>{ raf.set(++serial,fn); return serial }
    window.cancelAnimationFrame = id=>raf.delete(id)
    window.setTimeout = (fn,delay,...args)=>{ timers.set(++serial,{fn,args,at:now+(Number(delay)||0)}); return serial }
    window.clearTimeout = id=>timers.delete(id)
    window.performance.now=()=>now
    const contexts=[]
    // Use the real WebAudio graph with a silent, offline destination. No sound
    // reaches the user's output devices, even when a frame takes longer to render.
    window.AudioContext=class extends window.OfflineAudioContext {
      constructor(){
        super(2, Math.ceil((limit/fps+2)*48000),48000)
        contexts.push(this)
      }
      get state(){return 'running'}
      get currentTime(){return Math.max(0,(now-start)/1000)}
      async resume(){}
      async suspend(){}
      createBufferSource(){
        const node=super.createBufferSource()
        const play=node.start.bind(node)
        node.start=(when,...args)=>play(when||this.currentTime,...args)
        return node
      }
    }
    window.audioOut=async()=>{
      const buffers=await Promise.all(contexts.map(c=>c.startRendering()))
      if(!buffers.length)throw Error('No Web Audio context')
      const samples=new Float32Array(buffers[0].length*2)
      for(const b of buffers)for(let c=0;c<2;c++){
        const data=b.getChannelData(c)
        for(let i=0;i<data.length;i++)samples[2*i+c]+=data[i]
      }
      const bytes=new Uint8Array(samples.buffer)
      for(let i=0;i<bytes.length;i+=98304)await window.saveAudio(window.btoa(String.fromCharCode(...bytes.subarray(i,i+98304))))
      return contexts.length
    }
    window.advance=async frame=>{
      window.reviewFrame=frame
      if(frame===0) start=now+1000/fps
      now=frame>=0 ? start+frame*1000/fps : now+1000/fps
      for(const [id,t] of [...timers])if(t.at<=now && timers.delete(id)){
        t.fn(...t.args)
        await Promise.resolve()
      }
      for(const [id,fn] of [...raf])if(raf.delete(id)){fn(now);await Promise.resolve()}
      for(const a of document.getAnimations()){
        if(a.playState==='finished')continue
        if(!animations.has(a)){animations.set(a,now);a.pause()}
        a.currentTime=now-animations.get(a)
        if(a.currentTime>=a.effect.getComputedTiming().endTime)a.finish()
      }
      const $=s=>document.querySelector(s)
      const root=$('#app')
      return {opened:!$('.opening') && !!root?.dataset.hash,ready:$('.board-hit')?.dataset.locked==='false' && !root?.inert,
        cue:root?.dataset.cue,hash:root?.dataset.hash,result:$('.result:not([hidden])')?.innerText,
        error:$('.error:not([hidden])')?.textContent}
    }
  },{fps,limit})
  const pcm=[]
  await page.exposeFunction('saveAudio',s=>{pcm.push(Buffer.from(s,'base64'))})
  await page.goto(local.href,{waitUntil:'domcontentloaded'})
  let previous
  const frame=async (f, capture=false)=>{
    const state=await page.evaluate(t=>window.advance(t),f)
    if(state.error)throw Error(state.error)
    const paint=()=>cdp.send('HeadlessExperimental.beginFrame',{
      interval:1000/fps, ...(capture?{screenshot:{format:'jpeg',quality:91}}:{})})
    let {screenshotData}=await paint()
    // A begin-frame-controlled compositor can report no damage. A regular
    // Page.captureScreenshot would stall waiting for another native frame.
    for(let retry=0;capture&&!screenshotData&&retry<12;retry++){
      await new Promise(resolve=>setTimeout(resolve,16))
      ;({screenshotData}=await paint())
    }
    if(capture){
      if(!screenshotData)throw Error('Missing frame '+f)
      // If the GPU submitted the previous surface, flush the compositor
      // once more at the same simulation timestamp. Never interpolate images.
      if(f>=160 && screenshotData===previous){
        const again=await paint()
        if(again.screenshotData)screenshotData=again.screenshotData
      }
      previous=screenshotData
      await writeFile(join(dir,f+'.jpg'),Buffer.from(screenshotData,'base64'))
    }
    return state
  }
  for(let i=0;;i++){
    if((await frame(-1)).opened)break
    if(i>500)throw Error('Game did not open')
  }
  // Observe the real presentation without replacing any clocks, poses or
  // game events. Keep these measurements separate from the battle record.
  if (!options.scan) await page.evaluate(async () => {
    const { PetRig } = await import('/src/scene/pet-rig.ts')
    const { GemResponse } = await import('/src/scene/gem-response.ts')
    const sides = new WeakMap()
    const trace = window.motionReview = { expected: [], starts: [], samples: [] }
    const start = GemResponse.prototype.start
    GemResponse.prototype.start = function(gem,count,...args) {
      trace.starts.push([window.reviewFrame,sides.get(this),gem,count])
      return start.call(this,gem,count,...args)
    }
    const tick = PetRig.prototype.updateIdle
    PetRig.prototype.updateIdle = function(...args) {
      sides.set(this.absorption,this.side)
      tick.apply(this,args)
      const motion = this.performance
      if (!motion || !(window.reviewFrame >= 0)) return
      const p = name => motion.joint(this.absorption.light,name)
      const body = p('body'), head = p('head'), tip = p('tailFin') ?? p('second')
      if (!body || !head || !tip) return
      const coords = [this.root.parent.x,this.root.parent.y,body.x,body.y,head.x,head.y,tip.x,tip.y]
      trace.samples.push([window.reviewFrame,this.side,this.state,...coords.map(n=>+n.toFixed(2))])
    }
  })
  const battles=await page.evaluate(async([first,count,player,opponent])=>{
    const {WasmCombatAdapter}=await import('/src/combat/adapter.ts')
    const {buildCatalogMatchConfig,CATALOG_CARDS_BY_ID,CATALOG_RAGE_SKILLS_BY_ID,getPetUltimateCard}=await import('/src/combat/catalog.ts')
    const engine=new WasmCombatAdapter(buildCatalogMatchConfig(player,opponent))
    const expectedCards = getPetUltimateCard(player) ? 1 : 0
    const results=[]
    for(let seed=first;seed<first+count;seed++){
      let r=await engine.start(BigInt(seed))
      const actions=[],moves=[],turns=[],surges=[],ultimates=[]
      while(JSON.parse(r.state_json).phase.type==='playing' && actions.length<50){
        const action=await engine.chooseAi(r.state_json)
        if (action.type==='use_rage_skill') throw Error('Unexpected manual rage in combat')
        actions.push(action)
        const before=JSON.parse(r.state_json).board
        r=await engine.apply(r.state_json,action)
        if(count===1 && action.type==='use_card'){
          const after=JSON.parse(r.state_json)
          ultimates.push({turn:actions.length,actor:action.actor,boardUnchanged:JSON.stringify(before)===JSON.stringify(after.board),
            events:r.events.map(row=>row.event)})
        }
        for(const {event:e} of r.events){
          if(window.motionReview && e.type==='match_cleared'){
            for(const c of e.clusters)window.motionReview.expected.push([e.actor,c.gem,c.cells.length])
          }
          const effect=e.type==='card_cut_in_triggered'?CATALOG_CARDS_BY_ID.get(e.card_id)?.effect
            :e.type==='rage_skill_triggered'?CATALOG_RAGE_SKILLS_BY_ID.get(e.skill_id)?.effect:undefined
          if(effect?.type!=='board_surge')continue
          const cells=before.flat().flatMap((gem,index)=>gem==='elemental'?[index]:[])
          if(JSON.stringify(before)!==JSON.stringify(JSON.parse(r.state_json).board))throw Error('Board drift during surge')
          surges.push({turn:actions.length,actor:action.actor,cells,base:effect.base,perGem:effect.per_elemental})
        }
        if(count===1)turns.push(r.events.map(({event:e})=>e.type==='pet_action_started'?e.action_kind:e.type))
        for(const {event:e} of r.events)if(e.type==='pet_action_started')moves.push(e.actor[0]+'.'+e.action_kind)
      }
      results.push({player,opponent,expectedCards,seed,surges,ultimates,hp:JSON.parse(r.state_json).pets.map(p=>p.hp),hash:r.state_hash,winner:JSON.parse(r.state_json).phase.winner,actions,moves,turns})
    }
    return results
  },[Number(options.seed),Number(options.scan||1),options.player,options.opponent])
  await writeFile(join(dir,'battle.json'),JSON.stringify(battles))
  if(!options.scan){
    const battle=battles[0], actions=battle.actions.filter(a=>a.actor==='player')
    console.log(battle.seed,battle.hash,battle.moves)
    await page.evaluate(({seed,clean})=>{
      document.querySelector('#seed').value=seed
      const fx=document.querySelector('[data-battle-fx]')
      if(clean && fx.checked)fx.click()
      document.querySelector('[data-collection]').click()
      document.querySelector('.collection [data-id]:not([data-slot])')?.click()
    },{seed:options.seed,clean:options.clean})
    await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>{}))))
    const click=selector=>page.evaluate(s=>{
      const btn=document.querySelector(s)
      if(!btn||btn.disabled)throw Error('Unavailable '+s)
      btn.click()
    },selector)
    const cues=[]
    let readyAt=Infinity, end=Infinity, last, f=0
    for(;f<Math.min(limit,end);f++){
      if(f===36)await click('.collection [data-id="'+options.player+'"]')
      if(f===76){
        await click('.collection [data-side="opponent"]')
        await click('.collection [data-id]:not([data-slot])')
      }
      if(f===110)await click('.collection [data-id="'+options.opponent+'"]')
      if(f===156)await click('.collection .confirm')
      if(readyAt===f && actions.length){
        const a=actions.shift()
        console.log(f,a.type)
        if(a.type==='swap')await page.evaluate(({from,to})=>{
          for(const index of [from,to]){
            const b=document.querySelector('[data-cell="'+index+'"]')
            const r=b.getBoundingClientRect()
            for(const type of ['pointerdown','pointerup'])b.dispatchEvent(new window.PointerEvent(type,{isPrimary:true,bubbles:true,clientX:r.x+r.width/2,clientY:r.y+r.height/2}))
          }
        },a)
        else if (a.type === 'use_card') await click('.cards [data-slot="'+a.slot_index+'"]')
        else throw Error('Unexpected manual rage input')
        if (await page.evaluate(n => document.querySelectorAll('.cards .card').length !== n || !!document.querySelector('.rage-skill-btn'), battle.expectedCards)) throw Error('Unexpected card layout')
        readyAt=Infinity
      }
      const s=await frame(f,f%Number(options.every)===0)
      if(s.cue!==last){
        cues.push([f,s.cue]);last=s.cue
        if(s.cue==='damage_impact')console.log('impact',f)
      }
      // Spend time reading the board in the automated review only.
      // Human input stays available as soon as the UI unlocks.
      if(f>160&&s.ready&&readyAt===Infinity){
        const next = battle.actions.indexOf(actions[0])
        const continuation = next>0 && battle.actions[next-1].actor==='player'
        const hold = f<200 ? 108 : actions[0]?.type==='use_card' ? 42 : continuation ? 36 : 54
        readyAt=f+hold
      }
      if(!s.ready)readyAt=Infinity
      if(s.result && end===Infinity){
        console.log('result',s.result,s.hash)
        if(s.hash!==battle.hash)throw Error('Simulation and game differ')
        end=f+96
      }
    }
    await writeFile(join(dir,'timing.json'),JSON.stringify({cues,frames:f,fps,finished:end===f}))
    await writeFile(join(dir,'motion.json'),JSON.stringify(await page.evaluate(()=>window.motionReview)))
    console.log('frames',f,'end',end)
    if(!options.clean && Number(options.every)===1){
      console.log('audio contexts',await page.evaluate(()=>window.audioOut()))
      await writeFile(join(dir,'game.f32'),Buffer.concat(pcm).subarray(0,f*8*48000/fps))
    }
  }
} finally {await browser.close()}
