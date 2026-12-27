import { SeededRandom } from '@kami-nihongo/game-core';
import { HOME_RUN_CONFIG as C } from './config.js';
import type { FlightState } from './engine.js';

export const skyEffects = {
  plane:'speed', balloon:'lift', cloud:'lift', drone:'slow', ufo:'lift',
  lantern:'lift', blossom:'lift', bird:'speed', kite:'lift', crow:'slow',
  ghost:'slow', fox:'speed', tengu:'lift', tanuki:'speed', dragon:'lift',
} as const;
// One entry per animation, in milliseconds per cel.
export const airTiming = {
  plane:400, balloon:600, cloud:500, drone:70, ufo:175,
} as const;

export function airPose(kind:SkyKind, seconds:number, frames:number, fps:number, reduced:boolean) {
  if (reduced) return {index:0,dy:0};
  const custom = Object.hasOwn(airTiming,kind);
  const interval = custom ? airTiming[kind as keyof typeof airTiming] : fps>0 ? 1000/fps : Infinity;
  const index = Math.floor(seconds*1000/interval)%frames;
  // The drone's propellers spin much faster than the hull oscillates.
  const cycle = kind==='drone' ? 1.7 : kind==='plane' ? 2.4 : 3.6;
  const dy = custom ? Math.sin(seconds*2*Math.PI/cycle)*2.5 : 0;
  return {index,dy};
}

export type SkyKind = keyof typeof skyEffects;
type Stage = {at:number; name:string; objects:readonly SkyKind[]};

// Preserve the runner's route, spaced so each stage completes 3 full background loops.
export const stages:readonly Stage[] = [
  {at:0,    name:'神社', objects:['lantern','plane']},
  {at:150,  name:'桜並木', objects:['balloon','blossom']},
  {at:300,  name:'北斎の波', objects:['bird','kite','crow']},
  {at:450,  name:'富士山', objects:['cloud','kite']},
  {at:600,  name:'田舎のホラー', objects:['ufo','crow']},
  {at:750,  name:'京都', objects:['drone','lantern','plane']},
  {at:900,  name:'黄泉の国', objects:['ghost']},
  {at:1050, name:'仙人の里', objects:['fox','tengu','tanuki','dragon']},
];

export const skyHeight = 7;
export function stageAt(meters:number) {
  let stage = 0;
  while (stage+1<stages.length && meters>=stages[stage+1]!.at) stage++;
  return stage;
}

export type SkyTarget = {kind:SkyKind; x:number; y:number};
export const skyRadius = 3.5;

export function skyTarget(x:number, random:SeededRandom):SkyTarget {
  const options = stages[stageAt(x)]!.objects;
  return {kind:options[random.int(0,options.length-1)]!,x,y:random.int(12,26)};
}

// Check the crossing, not just the end of a physics step. Each object
// is consumed as it passes the teacher, including when the teacher misses.
export function passSkyTarget(target:SkyTarget, state:FlightState, oldX:number, oldY:number) {
  const dx = state.x-oldX;
  if (dx <= 0 || oldX > target.x || state.x < target.x || state.finished) return false;
  const y = oldY+(state.y-oldY)*(target.x-oldX)/dx;
  if (y < skyHeight || Math.abs(target.y-y)>skyRadius) return false;
  if (skyEffects[target.kind]==='speed') {
    state.vx=Math.min(C.maxSpeed,state.vx+12);
  } else if (skyEffects[target.kind]==='lift') {
    state.vy=Math.min(C.maxSpeed,Math.max(12,state.vy+10));
    state.grounded=false;
  } else {
    state.vx*=0.88;
  }
  return true;
}
