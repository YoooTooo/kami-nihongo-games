import {stage} from './stage.js'
const ctx=document.querySelector('canvas').getContext('2d')
const hero=new Image()
hero.src='../../asset/charactor/amaterasu/nomal.png'
const sky=ctx.createLinearGradient(0,0,0,540)
sky.addColorStop(0,'#74cbd2')
sky.addColorStop(.68,'#ffedbf')
sky.addColorStop(1,'#84ced0')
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
function gate(x,y){
  for(const dx of [-65,50]){
    rect(x+dx,y-185,16,185,'#bb4933')
    rect(x+dx,y-25,16,25,'#273c45')
  }
  rect(x-90,y-157,180,12,'#ba4934')
  rect(x-100,y-190,200,19,'#dc6042')
  rect(x-110,y-198,220,11,'#233948',4)
  rect(x-17,y-184,34,46,'#243d47',3)
  label('神',x,y-154,22)
}
export function draw(p,blocks,cam,count,coins,time){
  rect(0,0,960,540,sky)
  disc(757,122,65,'#fff5ca')
  for(let layer=1;layer<=2;layer++){
    const offset=cam*layer*.17%320
    for(let x=-320;x<1300;x+=320){
      const top=105+layer*70+45*Math.sin((x+cam*layer*.17-offset)/120)
      ctx.fillStyle=layer===1?'#8fc5bb':'#559e97'
      ctx.beginPath()
      ctx.moveTo(x-offset-230,480)
      ctx.quadraticCurveTo(x-offset,top-130,x-offset+230,480)
      ctx.fill()
    }
  }
  ctx.save()
  ctx.translate(-Math.round(cam),0)
  for(const [x,y,w,h] of stage.terrain){
    for(let i=x+48;i<x+w-25;i+=184){
      rect(i,y-100,13,100,'#436457')
      for(let j=0;j<3;j++) disc(i+6,y-85-j*28,55-j*9,['#25766b','#338974','#52a677'][j])
    }
    rect(x,y,w,h,'#304650',6)
    rect(x,y+9,w,h-14,'#785c53',5)
    rect(x,y,w,14,'#b4d674',5)
    rect(x,y+12,w,6,'#609952')
  }
  gate(stage.goal,424)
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
  rect(20,18,326,48,'#123446ee',24)
  label('✦ Kotodama '+count+' / '+stage.required,119,49,20)
  disc(238,42,12,'#ffd075')
  label(String(coins),283,49,21)
  if(p.x+p.w>=stage.goal&&count<stage.required){
    rect(290,97,390,54,'#123446',14)
    label(`Need ${stage.required} Kotodama · You have ${count}`,485,132,22)
  }
}
