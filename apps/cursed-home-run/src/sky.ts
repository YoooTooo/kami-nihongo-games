import { SeededRandom } from '@kami-nihongo/game-core';
import { HOME_RUN_CONFIG as C } from './config.js';
import type { FlightState } from './engine.js';

export type SkyKind = 'fox' | 'tengu' | 'crow';
export type SkyTarget = {kind:SkyKind; x:number; y:number};
export const skyRadius = 3.5;

export function skyTarget(x:number, kind:SkyKind, random:SeededRandom):SkyTarget {
  return {kind,x,y:random.int(9,26)};
}

// Check the crossing, not just the end of a physics step. Each object
// is consumed as it passes the teacher, including when the teacher misses.
export function passSkyTarget(target:SkyTarget, state:FlightState, oldX:number, oldY:number) {
  const dx = state.x-oldX;
  if (dx <= 0 || oldX > target.x || state.x < target.x || state.finished) return false;
  const y = oldY+(state.y-oldY)*(target.x-oldX)/dx;
  if (Math.abs(target.y-y)>skyRadius) return false;
  if (target.kind==='fox') {
    state.vx=Math.min(C.maxSpeed,state.vx+12);
  } else if (target.kind==='tengu') {
    state.vy=Math.min(C.maxSpeed,Math.max(12,state.vy+10));
    state.grounded=false;
  } else {
    state.vx*=0.88;
  }
  return true;
}
