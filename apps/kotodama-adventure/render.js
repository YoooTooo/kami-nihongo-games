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
// Cache the masonry once. Each source pixel covers four world units.
function terrainTile([x,y,w,h]){
  const tile=document.createElement('canvas')
  tile.width=Math.ceil(w/4)
  tile.height=Math.ceil(h/4)
  const brush=tile.getContext('2d')
  function fill(left,top,width,height,color){
    brush.fillStyle=color
    brush.fillRect(left,top,width,height)
  }
  fill(0,0,tile.width,tile.height,'#343045')
  const shades=['#78616a','#896c67','#67596a','#97786b']
  for(let row=0;row*6+4<tile.height;row++){
    const top=4+row*6
    for(let left=1-row%2*6;left<tile.width;left+=12){
      const seed=Math.abs(left*13+row*31+x)
      fill(left,top,11,5,shades[seed%4])
      fill(left+1,top,9,1,'#b39982')
      fill(left,top+4,11,1,'#554453')
      fill(left+2+seed%6,top+2,2,1,'#594b5b')
    }
  }
  fill(0,0,tile.width,3,'#599049')
  fill(0,0,tile.width,1,'#d4ed88')
  for(let i=0;i<tile.width;i+=5){
    fill(i,1,3,1,'#95c653')
    fill(i,3,2,1+(i+x)%3,'#406b49')
  }
  fill(0,3,1,tile.height,'#323044')
  fill(tile.width-1,3,1,tile.height,'#323044')
  return {tile,x,y,w,h}
}
const terrain=stage.terrain.map(terrainTile)

function burst(x,y,t){
  const radius=24+56*(1-(1-t)**3)
  ctx.save()
  ctx.globalAlpha=Math.min(1,(1-t)*3)
  for(let i=0;i<12;i++){
    const angle=i*Math.PI/6
    const distance=radius*(i%2?1:.78)
    const px=Math.round(x+Math.cos(angle)*distance)
    const py=Math.round(y+Math.sin(angle)*distance+18*t*t)
    const color=i%2?'#ffe05b':'#fffbea'
    rect(px-3,py-9,6,18,color)
    rect(px-9,py-3,18,6,color)
  }
  ctx.restore()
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
  for(const {tile,x,y,w,h} of terrain){
    if(x+w>=cam&&x<=cam+width) ctx.drawImage(tile,x,y,w,h)
  }
  for(const [name,x,y,size] of stage.decor) sprite(name,x,y+4,size)
  sprite('torii',stage.goal,436,260,0)
  sprite('torii',stage.goal,436,260,1)
  label('GOAL',stage.goal,160,24)
  for(const b of blocks){
    const t=b.hit===undefined?1:Math.max(0,Math.min(1,(time-b.hit)/320))
    const y=b.y-Math.round(18*Math.sin(Math.PI*Math.min(1,t*1.5)))
    if(t<1) burst(b.x+24,y+24,t)
    rect(b.x,y,48,48,t<.35?'#fff7ab':'#342e58',10)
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
