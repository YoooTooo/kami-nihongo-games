import { SeededRandom } from '@kami-nihongo/game-core';
import { HOME_RUN_CONFIG as C } from './config.js';
import type { FlightState } from './engine.js';

export const skyEffects = {
  lantern:'lift', blossom:'lift', bird:'speed', kite:'lift', crow:'slow',
  ghost:'slow', fox:'speed', tengu:'lift', tanuki:'speed', dragon:'lift',
} as const;
export type SkyKind = keyof typeof skyEffects;
type Stage = {at:number; name:string; objects:readonly SkyKind[]};

// Preserve the runner's route, compressed to home-run distances.
export const stages:readonly Stage[] = [
  {at:0,   name:'神社', objects:['lantern']},
  {at:60,  name:'桜並木', objects:['blossom']},
  {at:130, name:'北斎の波', objects:['bird','kite','crow']},
  {at:210, name:'富士山', objects:['kite']},
  {at:310, name:'田舎のホラー', objects:['crow']},
  {at:420, name:'京都', objects:['lantern','kite','blossom']},
  {at:545, name:'黄泉の国', objects:['ghost']},
  {at:685, name:'仙人の里', objects:['fox','tengu','tanuki','dragon']},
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
