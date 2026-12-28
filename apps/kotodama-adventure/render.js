import {stage} from './stage.js'
const ctx=document.querySelector('canvas').getContext('2d')
const hero=new Image()
hero.src='../../asset/charactor/amaterasu/nomal.png'
function load(path){
  const image=new Image()
  image.src='../../asset/'+path
  return image
}
const shrine=load('background/1.webp')
const objects=Object.fromEntries(['depth/torii','stable/andon','stable/jizou','stable/kirikabu','stable/kibako'].map(path=>[
  path.split('/')[1],load('object/optimized/'+path+'.webp')
]))
function sprite(name,x,y,size,frame=0){
  const image=objects[name]
  if(image.naturalWidth) ctx.drawImage(image,384*frame,0,384,384,x-size/2,y-size,size,size)
}
function rect(x,y,w,h,color,r=0){
  ctx.fillStyle=color
  ctx.beginPath()
  ctx.roundRect(x,y,w,h,r)
  ctx.fill()
}
function label(str,x,y,size,color='#fff6da'){
  ctx.fillStyle=color
  ctx.font='bold '+size+'px system-ui'
  ctx.textAlign='center'
  ctx.fillText(str,x,y)
}
function disc(x,y,r,color){
  ctx.fillStyle=color
  ctx.beginPath()
  ctx.arc(x,y,r,0,Math.PI*2)
  ctx.fill()
}
export function draw(p,blocks,cam,count,coins,time){
  const width=ctx.canvas.width
  ctx.imageSmoothingEnabled=false
  rect(0,0,width,540,'#80bfc8')
  const repeat=Math.ceil(540*1200/628)
  if(shrine.naturalWidth){
    for(let x=-Math.round(cam*.45)%repeat;x<width;x+=repeat)
      ctx.drawImage(shrine,x,0,repeat,540)
  }
  ctx.save()
  ctx.translate(-Math.round(cam),0)
  for(const [x,y,w,h] of stage.terrain){
    rect(x,y,w,h,'#304650',6)
    rect(x,y+9,w,h-14,'#785c53',5)
    rect(x,y,w,14,'#b4d674',5)
    rect(x,y+12,w,6,'#609952')
  }
  for(const [name,x,y,size] of stage.decor) sprite(name,x,y+4,size)
  sprite('torii',stage.goal,436,260,0)
  sprite('torii',stage.goal,436,260,1)
  label('GOAL',stage.goal,160,24)
  for(const b of blocks){
    const y=b.y-Math.max(0,1-(time-b.hit)/200||0)*8
    rect(b.x,y,48,48,'#342e58',10)
    rect(b.x+2,y+2,44,40,b.state==='solved'?'#43867e':'#7954bf',8)
    label(b.state==='solved'?'✓':'?',b.x+24,y+33,30)
  }
  ctx.translate(p.x+p.w/2,p.y+p.h)
  ctx.scale(p.right?1:-1,1)
  const frame=!p.standing?5:p.walk?1+Math.floor(time/95)%4:0
  if(hero.naturalWidth) ctx.drawImage(hero,frame*256,0,256,256,-36,-67,72,72)
  else rect(-15,-40,30,40,'#ff9841',8)
  ctx.restore()
  ctx.save()
  const scale=Math.min(1,width/370)
  ctx.scale(scale,scale)
  rect(20,18,326,48,'#123446ee',24)
  label('✦ Kotodama '+count+' / '+stage.required,119,49,20)
  disc(238,42,12,'#ffd075')
  label(String(coins),283,49,21)
  ctx.restore()
  if(p.x+p.w>=stage.goal&&count<stage.required){
    ctx.save()
    ctx.translate(width/2,0)
    ctx.scale(scale,scale)
    rect(-195,97,390,54,'#123446',14)
    label(`Need ${stage.required} Kotodama · You have ${count}`,0,132,22)
    ctx.restore()
  }
}
