import {stage,config as c} from './stage.js'
import {draw} from './render.js'
import {sfx} from './audio.js'

const el = id => document.getElementById(id)
const held = new Map()
const canvas = document.querySelector('canvas')
function resize(){
  const cw=canvas.clientWidth, ch=canvas.clientHeight
  if(!cw||!ch) return
  const ratio=cw/ch
  if(c.height*ratio<c.minViewWidth){
    canvas.width=c.minViewWidth
    canvas.height=Math.round(c.minViewWidth/ratio)
  }else{
    canvas.width=Math.round(c.height*ratio)
    canvas.height=c.height
  }
  held.clear()
}
new ResizeObserver(resize).observe(canvas)
resize()
const questions = new Map()
const ground = stage.terrain.map(([x,y,w,h])=>({x,y,w,h}))
let mode, player, blocks, solids, camera, active, coins, count, checkpoint
let coyote=0, jumpBuffer=0, impactTimer=0, resumeTimer=0, checkpointToast=0, respawnFlash=0

function clearTimers(){
  clearTimeout(impactTimer)
  clearTimeout(resumeTimer)
  impactTimer=resumeTimer=0
}
function screen(state){
  mode=state
  held.clear()
  for(const id of ['title','quiz','clear']) el(id).hidden=id!==state
  const pad=el('pad')
  pad.style.visibility=state==='playing'?'visible':'hidden'
  pad.style.pointerEvents=state==='playing'?'':'none'
}
function reset(state){
  clearTimers()
  player={x:stage.start,y:444-c.bodyHeight,w:c.bodyWidth,h:c.bodyHeight,vy:0,right:true,standing:true,walk:false,landUntil:0}
  blocks=stage.blocks.map(data=>({...data,w:c.tile,h:c.tile,state:'available',misses:0}))
  solids=[...ground,...blocks]
  camera=coins=count=coyote=jumpBuffer=checkpointToast=respawnFlash=0
  checkpoint=stage.start
  screen(state)
}
reset('title')
el('play').onclick=el('retry').onclick=()=>{sfx.click();reset('playing')}
el('back').onclick=()=>{sfx.click();reset('title')}
el('mute').onclick=()=>{
  const muted=sfx.toggleMute()
  el('mute').textContent=muted?'🔇':'🔊'
  el('mute').setAttribute('aria-pressed',String(muted))
  el('mute').blur()
}
if(matchMedia('(any-pointer:coarse)').matches) el('help').textContent='Hold ◀ or ▶ to move. Tap JUMP with your other thumb.'
fetch('questions.json').then(response=>response.json()).then(data=>{
  for(const q of data) questions.set(q.id,q)
  if(stage.blocks.some(b=>!questions.has(b.questionId))) throw Error('Missing question')
  el('play').disabled=false
}).catch(()=>el('help').textContent='Could not load questions. Reload to retry.')

function ask(block){
  clearTimers()
  active=block
  block.state='answering'
  block.hit=performance.now()
  sfx.bump()
  screen('impact')
  impactTimer=setTimeout(()=>screen('quiz'),260)
  const q=questions.get(block.questionId)
  el('prompt').textContent=q.prompt
  el('feedback').textContent=''
  el('feedback').className=''
  el('next').hidden=true
  el('choices').replaceChildren(...q.choices.map((choice,i)=>{
    const button=document.createElement('button')
    button.textContent=(i+1)+' · '+choice.text
    button.onclick=()=>answer(choice.id,button)
    return button
  }))
}
function answer(id,clickedButton){
  if(mode!=='quiz'||active.state!=='answering'||clickedButton.disabled) return
  const q=questions.get(active.questionId)
  const correct=q.choices.find(choice=>choice.id===q.correctChoiceId)
  if(id===correct.id){
    active.state='solved'
    for(const button of el('choices').children) button.disabled=true
    clickedButton.classList.add('correct')
    const reward=active.misses?5:10
    count++
    coins+=reward
    sfx.correct()
    sfx.speak(q.speech||correct.text)
    el('feedback').className='ok'
    el('feedback').textContent=`Correct! ${q.explanation} · +1 Kotodama · +${reward} coins`
    el('next').hidden=false
    resumeTimer=setTimeout(resume,1800)
  }else{
    active.misses++
    clickedButton.disabled=true
    clickedButton.classList.add('wrong')
    sfx.wrong()
    el('feedback').className='ng'
    el('feedback').textContent='Not quite — try another choice!'
  }
}
function resume(){
  clearTimers()
  if(active&&active.state==='answering') active.state='available'
  screen('playing')
}
el('next').onclick=()=>{sfx.click();resume()}

function press(key,action){
  if(mode!=='playing') return
  held.set(key,action)
  if(action==='jump') jumpBuffer=c.jumpBuffer
}
function releaseJump(){
  if(mode==='playing'&&player.vy<-c.jump*0.45) player.vy*=0.55
}
const keys={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'jump',KeyW:'jump',ArrowUp:'jump'}
onkeydown=e=>{
  if(e.repeat) return
  if(mode==='title'&&(e.code==='Enter'||e.code==='Space')){
    if(!el('play').disabled){e.preventDefault();el('play').click()}
    return
  }
  if(mode==='clear'){
    if(e.code==='Enter'||e.code==='Space'){e.preventDefault();el('retry').click()}
    else if(e.code==='Escape'){e.preventDefault();el('back').click()}
    return
  }
  if(mode==='quiz'){
    if(/^[1-4]$/.test(e.key)){
      const btn=el('choices').children[e.key-1]
      if(btn&&!btn.disabled) btn.click()
    }else if((e.code==='Enter'||e.code==='Space')&&!el('next').hidden){
      e.preventDefault()
      el('next').click()
    }
    return
  }
  if(!keys[e.code]||mode!=='playing') return
  e.preventDefault()
  press(e.code,keys[e.code])
}
onkeyup=e=>{
  if(keys[e.code]==='jump'&&held.get(e.code)==='jump') releaseJump()
  held.delete(e.code)
}
for(const button of el('pad').children){
  button.onpointerdown=e=>{
    button.setPointerCapture(e.pointerId)
    press(e.pointerId,button.dataset.action)
  }
  button.onlostpointercapture=button.onpointerup=e=>{
    if(button.dataset.action==='jump'&&held.get(e.pointerId)==='jump') releaseJump()
    held.delete(e.pointerId)
  }
}
for(const event of ['blur','orientationchange','resize','pointercancel','visibilitychange'])
  addEventListener(event,()=>held.clear())

const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y
function step(dt,now){
  const p=player
  const wasStanding=p.standing
  coyote=p.standing?c.coyoteTime:Math.max(0,coyote-dt)
  jumpBuffer=Math.max(0,jumpBuffer-dt)
  if(jumpBuffer>0&&coyote>0){
    p.vy=-c.jump
    p.standing=false
    coyote=0
    jumpBuffer=0
    sfx.jump()
  }
  const actions=[...held.values()]
  const dir=Number(actions.includes('right'))-Number(actions.includes('left'))
  p.walk=dir!==0
  if(dir) p.right=dir>0
  p.x=Math.max(0,Math.min(stage.length-p.w,p.x+dir*c.speed*dt))
  for(const s of solids) if(overlap(p,s)) p.x=dir>0?s.x-p.w:s.x+s.w
  p.vy+=c.gravity*dt
  p.y+=p.vy*dt
  p.standing=false
  for(const s of solids){
    if(!overlap(p,s)) continue
    const rising=p.vy<0
    p.y=rising?s.y+s.h:s.y-p.h
    p.vy=0
    p.standing=!rising
    if(rising&&s.state==='available') return ask(s)
    break
  }
  if(!wasStanding&&p.standing){
    p.landUntil=now+95
    sfx.land()
  }
  for(const x of stage.checkpoints){
    if(p.x>=x&&x>checkpoint){
      checkpoint=x
      checkpointToast=now
      sfx.checkpoint()
    }
  }
  if(p.y>c.height){
    sfx.fall()
    Object.assign(p,{x:checkpoint,y:444-c.bodyHeight,vy:0,standing:true,walk:false,landUntil:0})
    coyote=jumpBuffer=0
    respawnFlash=now
  }
  const anchor=canvas.width<640?.30:.41
  camera=Math.max(0,Math.min(stage.length-canvas.width,p.x-canvas.width*anchor))
  if(p.x+p.w>=stage.goal&&count>=stage.required){
    sfx.clear()
    const result={gameId:'kotodama-adventure',stageId:stage.id,cleared:true,
      correctCount:count,totalQuestionBlocks:blocks.length,earnedCoins:coins}
    el('score').textContent=`Blocks ${result.correctCount} / ${result.totalQuestionBlocks} · Kotodama ${count} · Coins ${result.earnedCoins}`
    screen('clear')
  }
}
let previous=performance.now(), remaining=0
function loop(now){
  remaining+=Math.min(.08,(now-previous)/1000)
  previous=now
  while(remaining>=c.step){
    if(mode==='playing') step(c.step,now)
    remaining-=c.step
  }
  const actions=[...held.values()]
  for(const button of el('pad').children) button.classList.toggle('pressed',actions.includes(button.dataset.action))
  draw(player,blocks,camera,count,coins,now,{checkpoint,checkpointToast,respawnFlash})
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
