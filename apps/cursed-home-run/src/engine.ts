import { passSkyTarget, skyTarget, type SkyTarget } from './sky.js';
import {clamp,SeededRandom} from '@kami-nihongo/game-core';import {HOME_RUN_CONFIG as C} from './config.js';
const targetOrder = ['cannon', 'zora', 'jelrinne'] as const;
export type FinishReason='stopped'|'flight-limit'|'active-limit';
export type FlightState={x:number;y:number;vx:number;vy:number;grounded:boolean;distance:number;curse:number;boosts:number;flightTime:number;activeTime:number;encounters:number;finished:boolean;fullyPurified:boolean;finishReason:FinishReason|null};
export class HomeRunEngine{
 readonly state:FlightState={x:0,y:0,vx:0,vy:0,grounded:true,distance:0,curse:C.curseStart,boosts:0,flightTime:0,activeTime:0,encounters:0,finished:false,fullyPurified:false,finishReason:null};private stopTime=0;private targets:number[]=[];private targetIndex=0;
 private readonly skyRandom:SeededRandom;
 private airborne:SkyTarget;
 lastAirHit:{kind:SkyTarget['kind'];time:number}|null=null;

 nextAirTarget(){return this.airborne}

 private checkSky(oldX:number,oldY:number) {
   const target=this.airborne;
   if(this.state.x<target.x)return;
   if(passSkyTarget(target,this.state,oldX,oldY)){
     this.lastAirHit={kind:target.kind,time:this.state.flightTime};
   }
   this.airborne=skyTarget(target.x+this.skyRandom.int(135,185),this.skyRandom);
 }

 constructor(seed=1){this.skyRandom=new SeededRandom(seed+31);
   // Vary the first stretch so the cherry avenue isn't always skipped
   // by the minimum 135 m gap. Keep the first shrine shot within reach.
   const start=seed>>>0;
   this.airborne=start%3===0 ? {x:36,y:16,kind:'lantern'}
     : start%3===1 ? {x:36,y:16,kind:'plane'}
     : skyTarget(95,this.skyRandom);
   const random=new SeededRandom(seed);let x:number=C.firstCannon;while(this.targets.length<C.maxEncounters){this.targets.push(x);x+=random.int(130,190)}}
 static launchSpeed(correct:number){if(correct<=0)return 12;if(correct<=14)return Math.min(95,C.baseSpeed+C.speedPerAnswer*correct);return Math.min(C.maxSpeed,95+(correct-14)*1.5)}
 launch(correct:number,angleDeg:number=C.angleDeg){const speed=HomeRunEngine.launchSpeed(correct),angle=clamp(angleDeg,C.minAngleDeg,C.maxAngleDeg)*Math.PI/180;Object.assign(this.state,{vx:speed*Math.cos(angle),vy:speed*Math.sin(angle),grounded:false})}
 nextTarget() {
   return this.state.fullyPurified || this.state.finished ? Infinity : this.targets[this.targetIndex] ?? Infinity;
 }

 nextTargetKind() {
   return Number.isFinite(this.nextTarget()) ? targetOrder[this.targetIndex % targetOrder.length]! : null;
 }

 static previewFirstTarget(correct: number, angleDeg: number, seed = 1) {
   const preview = new HomeRunEngine(seed);
   preview.launch(correct, angleDeg);
   while (!preview.state.finished && preview.targetIndex === 0) {
     if (preview.step()) return 'hit';
   }
   return preview.targetIndex === 0 ? 'short' : 'over';
 }

 private checkContact(oldX: number, oldY: number) {
   const target = this.nextTarget();
   const s = this.state;
   const start = target - C.targetHalfWidth;
   const end = target + C.targetHalfWidth;
   if (s.x < start) return false;

   // Test the swept part of the flight that overlaps the character's width.
   const dx = s.x - oldX;
   if (oldX <= end && dx > 0) {
     const dy = s.y - oldY;
     const enterY = oldY + dy * Math.max(0, (start - oldX) / dx);
     const leaveY = oldY + dy * Math.min(1, (end - oldX) / dx);
     if (Math.min(enterY, leaveY) <= C.targetHeight) {
       this.targetIndex++;
       s.encounters++;
       return true;
     }
   }
   if (s.x >= end) this.targetIndex++;
   return false;
 }

 step(dt=C.fixedStep):boolean{const s=this.state;if(s.finished)return false;dt=clamp(dt,0,.05);const oldX=s.x,oldY=s.y;s.flightTime+=dt;s.activeTime+=dt;if(s.flightTime>=C.maxFlightSeconds){this.end('flight-limit');return false}if(s.activeTime>=C.maxActiveSeconds){this.end('active-limit');return false}if(!s.grounded){s.vy-=C.gravity*dt;s.vx*=Math.exp(-C.airDrag*dt);s.x+=s.vx*dt;s.y+=s.vy*dt;if(s.y<=0){s.y=0;if(Math.abs(s.vy)*C.bounce<1){s.vy=0;s.grounded=true}else{s.vy=-s.vy*C.bounce;s.vx*=C.groundVelocity}}}else{s.vx=Math.max(0,s.vx-C.friction*dt);s.x+=s.vx*dt;if(s.vx<C.stopSpeed)this.stopTime+=dt;else this.stopTime=0;if(this.stopTime>=C.stopHold)this.end('stopped')}s.distance=Math.max(s.distance,s.x);this.checkSky(oldX,oldY);return this.checkContact(oldX,oldY)}
 boost(fromCannon=false){const s=this.state;if(s.finished||s.fullyPurified||s.curse<=0)return false;if(fromCannon){s.y=0;s.vy=0;this.stopTime=0}const before=s.curse;s.curse=Math.max(0,s.curse-C.curseCost);s.vx=Math.min(C.maxSpeed,s.vx+24*before/100);s.vy=Math.min(C.maxSpeed,Math.max(s.vy,0)+15*before/100);s.grounded=false;s.boosts++;if(s.curse===0)s.fullyPurified=true;return true}
 misfire(){const s=this.state;if(s.finished)return false;this.stopTime=0;s.y=0;s.vx=Math.max(Math.min(4,s.vx),s.vx*.92);s.vy=8;s.grounded=false;return true}
 private end(reason:FinishReason){this.state.vx=0;this.state.vy=0;this.state.y=0;this.state.grounded=true;this.state.finished=true;this.state.finishReason=reason}
}
