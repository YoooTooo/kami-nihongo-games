import {airPose,airTiming} from './sky.js';
import {stageAt, stages, passSkyTarget} from './sky.js';
import {describe,expect,it} from 'vitest';import {HomeRunEngine} from './engine.js';
describe('home run physics',()=>{it('makes a short, visible flight even with zero power',()=>{
  for(const angle of [15,35,65]) {
    const game=new HomeRunEngine();
    game.launch(0,angle);
    expect(game.state.grounded).toBe(false);
    let highest=0;
    for(let i=0;i<400&&!game.state.finished;i++) {
      game.step();
      highest=Math.max(highest,game.state.y);
    }
    expect(highest).toBeGreaterThan(0);
    expect(game.state.distance).toBeGreaterThan(2);
    expect(game.state.distance).toBeLessThan(20);
    expect(game.state.finishReason).toBe('stopped');
  }
});it('uses a player-selected angle and keeps the default launch angle',()=>{const normal=new HomeRunEngine(),high=new HomeRunEngine();normal.launch(8);high.launch(8,60);expect(normal.state.vy).toBeCloseTo(67*Math.sin(35*Math.PI/180));expect(high.state.vy).toBeGreaterThan(normal.state.vy);const clamped=new HomeRunEngine();clamped.launch(8,100);expect(clamped.state.vy).toBeCloseTo(67*Math.sin(65*Math.PI/180))});it('gives non-decreasing launch speed',()=>{const a=new HomeRunEngine(),b=new HomeRunEngine();a.launch(1);b.launch(10);expect(b.state.vx).toBeGreaterThan(a.state.vx)});it('is deterministic across render frame rates',()=>{const run=(renderDt:number)=>{const e=new HomeRunEngine(9);e.launch(8);let accumulator=0;for(let t=0;t<89&&!e.state.finished;t+=renderDt){accumulator+=renderDt;while(accumulator>=1/60){e.step(1/60);accumulator-=1/60}}return e.state.distance};expect(Math.abs(run(1/30)-run(1/120))).toBeLessThan(.1)});it('purifies after ten finite boosts',()=>{const e=new HomeRunEngine();e.launch(5);for(let i=0;i<10;i++)expect(e.boost()).toBe(true);expect(e.state.curse).toBe(0);expect(e.state.fullyPurified).toBe(true);expect(e.boost()).toBe(false)});it('applies an upward cannon misfire without purifying',()=>{const e=new HomeRunEngine();e.launch(20);e.state.x=12;e.state.y=4;e.state.vy=-3;const curse=e.state.curse;expect(e.misfire()).toBe(true);expect(e.state.x).toBe(12);expect(e.state.y).toBe(0);expect(e.state.vx).toBeGreaterThanOrEqual(2);expect(e.state.vx).toBeGreaterThan(4);expect(e.state.vy).toBe(8);expect(e.state.grounded).toBe(false);expect(e.state.curse).toBe(curse);expect(e.state.boosts).toBe(0)});it('launches from the cannon at ground height',()=>{const e=new HomeRunEngine();e.launch(10);e.state.y=12;e.state.vy=-5;expect(e.boost(true)).toBe(true);expect(e.state.y).toBe(0);expect(e.state.vy).toBe(15);expect(e.state.curse).toBe(90)});it('always reaches a safety end',()=>{const e=new HomeRunEngine();e.launch(30);for(let i=0;i<60*100&&!e.state.finished;i++)e.step();expect(e.state.finished).toBe(true)})});

describe('ground encounters and launch preview', () => {
  it('distinguishes a low shot, a high pass and a short flight', () => {
    expect(HomeRunEngine.previewFirstTarget(5, 15)).toBe('hit');
    expect(HomeRunEngine.previewFirstTarget(5, 65)).toBe('over');
    expect(HomeRunEngine.previewFirstTarget(1, 65)).toBe('short');
    expect(HomeRunEngine.previewFirstTarget(0, 35)).toBe('short');
  });

  it('matches actual flight outcome for the same seed across all starting sky layouts', () => {
    for (const seed of [3, 4, 5, 12, 13, 14]) {
      for (const correct of [2, 5, 8]) {
        for (const angle of [15, 25, 35, 50]) {
          const preview = HomeRunEngine.previewFirstTarget(correct, angle, seed);
          const actual = new HomeRunEngine(seed);
          actual.launch(correct, angle);
          let hit = false;
          while (!actual.state.finished && actual.state.encounters === 0 && actual.nextTarget() === 60) {
            if (actual.step()) { hit = true; break; }
          }
          const outcome = hit ? 'hit' : actual.nextTarget() === 60 ? 'short' : 'over';
          expect(outcome).toBe(preview);
        }
      }
    }
  });

  it('advances past a missed cannon without consuming a quiz or a boost', () => {
    const engine = new HomeRunEngine(1);
    engine.launch(7, 35);
    expect(engine.nextTargetKind()).toBe('cannon');
    while (engine.nextTarget() === 60) expect(engine.step()).toBe(false);
    expect(engine.state.encounters).toBe(0);
    expect(engine.state.curse).toBe(100);
    expect(engine.nextTargetKind()).toBe('zora');
    while (!engine.state.finished && !engine.step()) { /* fly to the next target */ }
    expect(engine.state.encounters).toBe(1);
    expect(engine.nextTargetKind()).toBe('jelrinne');
    expect(engine.step()).toBe(false);
  });

  it('checks height during the overlap, including a descent close to the far edge', () => {
    const engine = new HomeRunEngine();
    engine.launch(5);
    Object.assign(engine.state, { x: 61, y: 2.8, vx: 100, vy: -35 });
    expect(engine.step(0.05)).toBe(true);
    expect(engine.state.x).toBeGreaterThan(61);
    expect(engine.state.encounters).toBe(1);
    const high = new HomeRunEngine();
    high.launch(5);
    Object.assign(high.state, { x: 61, y: 4, vx: 100, vy: -35 });
    expect(high.step(0.05)).toBe(false);
    expect(high.nextTargetKind()).toBe('zora');
  });

  it('hides remaining targets after purification and after stopping', () => {
    const engine = new HomeRunEngine();
    engine.launch(5);
    for (let i = 0; i < 10; i++) engine.boost();
    expect(engine.nextTarget()).toBe(Infinity);
    expect(engine.nextTargetKind()).toBeNull();
    const empty = new HomeRunEngine();
    empty.launch(0);
    for(let i=0;i<400&&!empty.state.finished;i++) empty.step();
    expect(empty.nextTargetKind()).toBeNull();
  });
});

it('rewards the initial quiz even without bonus boosts', () => {
  function distance(correct:number) {
    const game=new HomeRunEngine();
    game.launch(correct);
    for(let i=0;i<5400 && !game.state.finished;i++) game.step();
    expect(game.state.boosts).toBe(0);
    return game.state.distance;
  }
  expect(distance(1)).toBeGreaterThan(40);
  expect(distance(5)).toBeGreaterThan(100);
  expect(distance(10)).toBeGreaterThan(distance(5));
});

import {readingQuestions} from './readings.js';
it('offers four distinct readings and one answer for every home run prompt', () => {
  for (const level of ['N5','N4','N3'] as const) {
    const items = readingQuestions(level);
    expect(new Set(items.map(item => item.prompt)).size).toBe(30);
    for (const item of items) {
      expect(new Set(item.choices.map(c => c.text)).size).toBe(4);
      expect(item.choices.filter(c => c.id === item.correctChoiceId)).toHaveLength(1);
    }
  }
});

describe('distance stages and aerial encounters', () => {
  it('changes scenery at the boundary and reserves the cloud riders for the final stage', () => {
    for (const [index,stage] of stages.entries()) {
      expect(stageAt(stage.at)).toBe(index);
      if(index) expect(stageAt(stage.at-.01)).toBe(index-1);
      if(index<7) expect(stage.objects).not.toContain('fox');
      if(index<7) expect(stage.objects).not.toContain('tengu');
    }
    expect(stageAt(5000)).toBe(7);
    expect(stages[7]!.objects).toEqual(['fox','tengu','tanuki','dragon']);
  });

  it('uses each stage pool and keeps encounters sparse independently of bonuses', () => {
    const game=new HomeRunEngine(15);
    game.launch(5,35);
    while(game.state.x<37) game.step();
    expect(game.lastAirHit?.kind).toBe('lantern');
    expect(game.state.boosts).toBe(0);
    expect(game.state.encounters).toBe(0);
    for(let i=0;i<9;i++) {
      const target=game.nextAirTarget();
      expect(stages[stageAt(target.x)]!.objects).toContain(target.kind);
      Object.assign(game.state,{x:target.x-.1,y:target.y,vx:35,vy:-2});
      game.step();
      expect(game.nextAirTarget().x-target.x).toBeGreaterThanOrEqual(135);
    }
  });

  it('applies speed, updraft and slowdown only in the sky',()=>{
    const game=new HomeRunEngine();
    game.launch(5,35);
    const state=game.state;
    Object.assign(state,{x:10,y:12,vx:40,vy:-5});
    passSkyTarget({x:9,y:12,kind:'fox'},state,8,12);
    expect(state.vx).toBe(52);
    passSkyTarget({x:9,y:12,kind:'tengu'},state,8,12);
    expect(state.vy).toBeGreaterThan(0);
    passSkyTarget({x:9,y:12,kind:'crow'},state,8,12);
    expect(state.vx).toBeCloseTo(52*.88);
    state.y=6;
    expect(passSkyTarget({x:9,y:8,kind:'fox'},state,8,6)).toBe(false);
    expect(state.vx).toBeCloseTo(52*.88);
  });
});

describe('runner sky art',()=>{
  it('loops each two-cel strip at the requested cadence',()=>{
    for(const kind of Object.keys(airTiming) as (keyof typeof airTiming)[]){
      const ms=airTiming[kind];
      expect(airPose(kind,(ms-1)/1000,2,0,false).index).toBe(0);
      expect(airPose(kind,(ms+1)/1000,2,0,false).index).toBe(1);
      expect(airPose(kind,(2*ms+1)/1000,2,0,false).index).toBe(0);
      expect(airPose(kind,1.23,2,0,true)).toEqual({index:0,dy:0});
    }
    expect(airPose('drone',.425,2,0,false).dy).toBeCloseTo(2.5);
  });
  it('can reach the new objects without crowding the first two fields',()=>{
    const kinds=new Set<string>();
    for(let seed=1;seed<=300;seed++){
      const game=new HomeRunEngine(seed);
      game.launch(5);
      for(let i=0;i<5;i++){
        const target=game.nextAirTarget();
        kinds.add(target.kind);
        Object.assign(game.state,{x:target.x-.1,y:target.y,vx:40,vy:3});
        game.step();
        expect(game.nextAirTarget().x-target.x).toBeGreaterThanOrEqual(135);
      }
    }
    for(const kind of Object.keys(airTiming)) expect(kinds.has(kind)).toBe(true);
  });
});
