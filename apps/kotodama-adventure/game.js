import {stage,config as c} from './stage.js'
import {draw} from './render.js'

const el = id => document.getElementById(id)
const held = new Map()
const canvas = document.querySelector('canvas')
function resize(){
  canvas.width=Math.round(c.height*canvas.clientWidth/canvas.clientHeight)
  canvas.height=c.height
  held.clear()
}
new ResizeObserver(resize).observe(canvas)
resize()
const questions = new Map()
const ground = stage.terrain.map(([x,y,w,h])=>({x,y,w,h}))
let mode, player, blocks, solids, camera, active, coins, count, checkpoint

function screen(state){
  mode=state
  held.clear()
  for(const id of ['title','quiz','clear']) el(id).hidden=id!==state
  el('pad').hidden=state==='title'||state==='clear'
  el('pad').style.visibility=(state==='quiz'||state==='impact')?'hidden':'visible'
}
function reset(state){
  player={x:stage.start,y:444-c.bodyHeight,w:c.bodyWidth,h:c.bodyHeight,vy:0,right:true,standing:true}
  blocks=stage.blocks.map(data=>({...data,w:c.tile,h:c.tile,state:'available'}))
  solids=[...ground,...blocks]
  camera=coins=count=0
  checkpoint=stage.start
  screen(state)
}
reset('title')
el('play').onclick=el('retry').onclick=()=>reset('playing')
el('back').onclick=()=>reset('title')
if(matchMedia('(any-pointer:coarse)').matches) el('help').textContent='Hold ◀ or ▶ to move. Tap JUMP with your other thumb.'
fetch('questions.json').then(response=>response.json()).then(data=>{
  for(const q of data) questions.set(q.id,q)
  if(stage.blocks.some(b=>!questions.has(b.questionId))) throw Error('Missing question')
  el('play').disabled=false
}).catch(()=>el('help').textContent='Could not load questions. Reload to retry.')

function ask(block){
  active=block
  block.state='answering'
  block.hit=performance.now()
  screen('impact')
  setTimeout(()=>screen('quiz'),260)
  const q=questions.get(block.questionId)
  el('prompt').textContent=q.prompt
  el('feedback').textContent=''
  el('next').hidden=true
  el('choices').replaceChildren(...q.choices.map((choice,i)=>{
    const button=document.createElement('button')
    button.textContent=(i+1)+' · '+choice.text
    button.onclick=()=>answer(choice.id)
    return button
  }))
}
function answer(id){
  if(mode!=='quiz'||!el('next').hidden||active.state!=='answering') return
  const q=questions.get(active.questionId)
  for(const button of el('choices').children) button.disabled=true
  const correct=q.choices.find(choice=>choice.id===q.correctChoiceId)
  if(id===correct.id){
    active.state='solved'
    count++
    coins+=10
    el('feedback').textContent='Correct! '+correct.text+'　+1 Kotodama　+10 coins'
    setTimeout(resume,700)
  }else{
    el('feedback').textContent='Try again! '+q.explanation
    el('next').hidden=false
  }
}
function resume(){
  if(active.state==='answering') active.state='available'
  screen('playing')
}
el('next').onclick=resume

function press(key,action){
  if(mode!=='playing') return
  held.set(key,action)
  if(action==='jump'&&player.standing){
    player.vy=-c.jump
    player.standing=false
  }
}
const keys={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'jump',KeyW:'jump',ArrowUp:'jump'}
onkeydown=e=>{
  if(mode==='quiz'&&/^[1-4]$/.test(e.key)&&!e.repeat) el('choices').children[e.key-1].click()
  if(!keys[e.code]||mode!=='playing') return
  e.preventDefault()
  if(!e.repeat) press(e.code,keys[e.code])
}
onkeyup=e=>held.delete(e.code)
for(const button of el('pad').children){
  button.onpointerdown=e=>{
    button.setPointerCapture(e.pointerId)
    press(e.pointerId,button.dataset.action)
  }
  button.onlostpointercapture=button.onpointerup=e=>held.delete(e.pointerId)
}
for(const event of ['blur','orientationchange','resize','pointercancel','visibilitychange'])
  addEventListener(event,()=>held.clear())

const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y
function step(dt){
  const p=player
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
  if(p.standing){
    for(const x of stage.checkpoints) if(Math.abs(p.x-x)<4&&p.y+p.h===444) checkpoint=x
  }
  if(p.y>c.height) Object.assign(p,{x:checkpoint,y:404,vy:0,standing:true})
  camera=Math.max(0,Math.min(stage.length-canvas.width,p.x-canvas.width*.41))
  if(p.x+p.w>=stage.goal&&count>=stage.required){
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
    if(mode==='playing') step(c.step)
    remaining-=c.step
  }
  const actions=[...held.values()]
  for(const button of el('pad').children) button.classList.toggle('pressed',actions.includes(button.dataset.action))
  draw(player,blocks,camera,count,coins,now)
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
