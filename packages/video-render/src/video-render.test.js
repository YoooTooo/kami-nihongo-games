import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OneQuestionOneKillSimulation,
  DEFAULT_SCENARIO as OQOK_DEFAULT,
} from './one-question-one-kill.js';
import {
  KanaDropSimulation,
  DEFAULT_SCENARIO as KANA_DEFAULT,
} from './kana-drop.js';
import {
  CursedHomeRunSimulation,
  DEFAULT_SCENARIO as HOMERUN_DEFAULT,
} from './cursed-home-run.js';
import {
  GrammarBattleSimulation,
  DEFAULT_SCENARIO as GRAMMAR_DEFAULT,
} from './grammar-battle.js';
import {
  NihongoMaouSimulation,
  DEFAULT_SCENARIO as MAOU_DEFAULT,
} from './nihongo-maou.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const DT_30FPS = 1000 / 30;

function runFullSimulation(SimClass, scenario, maxFrames = 30 * 90) {
  const sim = new SimClass(scenario);
  const events = [...sim.drainAudioEvents()];
  const phases = [sim.getState().phase];
  let frames = 0;

  while (!sim.finished && frames < maxFrames) {
    const state = sim.step(DT_30FPS);
    frames += 1;
    if (phases[phases.length - 1] !== state.phase) {
      phases.push(state.phase);
    }
    events.push(...sim.drainAudioEvents());
  }

  return {
    frames,
    finalState: sim.getState(),
    phases,
    events,
  };
}

describe('Render API v2 multi-game simulations', () => {
  it('one-question-one-kill: deterministic across instant, clash, and counter patterns', () => {
    for (const pattern of ['instant', 'clash', 'counter']) {
      for (const winner of ['amaterasu', 'zora']) {
        const scenario = { ...OQOK_DEFAULT, pattern, winner };
        const a = runFullSimulation(OneQuestionOneKillSimulation, scenario);
        const b = runFullSimulation(OneQuestionOneKillSimulation, scenario);

        expect(a.finalState.finished).toBe(true);
        expect(a.finalState.winner).toBe(winner);
        expect(a.phases).toEqual(['standoff', 'clash', 'strike', 'finishHold']);
        expect(a.finalState).toEqual(b.finalState);
        expect(a.events).toEqual(b.events);

        const types = a.events.map((e) => e.type);
        expect(types).toContain('thinking_start');
        expect(types).toContain('countdown');
        expect(types).toContain('clash_start');
        expect(types).toContain('guard');
        expect(types).toContain('strike');
        expect(types).toContain('finish');
      }
    }
  });

  it('kana-drop: deterministic multi-question combo & fever progression', () => {
    const a = runFullSimulation(KanaDropSimulation, KANA_DEFAULT);
    const b = runFullSimulation(KanaDropSimulation, KANA_DEFAULT);

    expect(a.finalState.finished).toBe(true);
    expect(a.phases).toEqual(['dropping', 'finishHold']);
    expect(a.finalState.combo).toBe(KANA_DEFAULT.questions.length);
    expect(a.finalState.fever).toBe(true);
    expect(a.finalState.score).toBeGreaterThan(0);
    expect(a.finalState).toEqual(b.finalState);
    expect(a.events).toEqual(b.events);

    const types = a.events.map((e) => e.type);
    expect(types.filter((t) => t === 'question_start')).toHaveLength(KANA_DEFAULT.questions.length);
    expect(types.filter((t) => t === 'catch_correct')).toHaveLength(KANA_DEFAULT.questions.length);
    expect(types).toContain('move');
    expect(types).toContain('fever');
    expect(types).toContain('finish');
  });

  it('cursed-home-run: deterministic 3-question charge, cannon fire, bounces, and target distance', () => {
    const a = runFullSimulation(CursedHomeRunSimulation, HOMERUN_DEFAULT);
    const b = runFullSimulation(CursedHomeRunSimulation, HOMERUN_DEFAULT);

    expect(a.finalState.finished).toBe(true);
    expect(a.phases).toEqual(['charge', 'launch', 'flight', 'finishHold']);
    expect(a.finalState.distanceMeters).toBe(HOMERUN_DEFAULT.targetDistanceMeters);
    expect(a.finalState.powerRatio).toBe(1);
    expect(a.finalState).toEqual(b.finalState);
    expect(a.events).toEqual(b.events);

    const types = a.events.map((e) => e.type);
    expect(types.filter((t) => t === 'question_start')).toHaveLength(3);
    expect(types.filter((t) => t === 'charge_hit')).toHaveLength(3);
    expect(types).toContain('cannon_fire');
    expect(types).toContain('bounce');
    expect(types).toContain('finish');
  });

  it('grammar-battle: deterministic multi-round fill-in-the-blank ending in streak KO', () => {
    const a = runFullSimulation(GrammarBattleSimulation, GRAMMAR_DEFAULT);
    const b = runFullSimulation(GrammarBattleSimulation, GRAMMAR_DEFAULT);

    expect(a.finalState.finished).toBe(true);
    expect(a.finalState.hp.p2).toBe(0);
    expect(a.finalState.winner).toBe('amaterasu');
    expect(a.finalState.streak).toBe(GRAMMAR_DEFAULT.rounds.length);
    expect(a.finalState).toEqual(b.finalState);
    expect(a.events).toEqual(b.events);

    const types = a.events.map((e) => e.type);
    expect(types.filter((t) => t === 'round_start')).toHaveLength(GRAMMAR_DEFAULT.rounds.length);
    expect(types).toContain('cursor_move');
    expect(types.filter((t) => t === 'select_correct')).toHaveLength(GRAMMAR_DEFAULT.rounds.length);
    expect(types).toContain('attack');
    expect(types).toContain('streak_ko');
    expect(types).toContain('finish');
  });

  it('nihongo-maou: deterministic boss intent, thinking, awakening skill cast, and defeat', () => {
    const a = runFullSimulation(NihongoMaouSimulation, MAOU_DEFAULT);
    const b = runFullSimulation(NihongoMaouSimulation, MAOU_DEFAULT);

    expect(a.finalState.finished).toBe(true);
    expect(a.phases).toEqual(['enemy_intent', 'thinking', 'skill_cast', 'finishHold']);
    expect(a.finalState.bossHp).toBe(0);
    expect(a.finalState.bossDefeated).toBe(true);
    expect(a.finalState.winner).toBe('party');
    expect(a.finalState).toEqual(b.finalState);
    expect(a.events).toEqual(b.events);

    const types = a.events.map((e) => e.type);
    expect(types).toContain('enemy_intent');
    expect(types).toContain('thinking_start');
    expect(types).toContain('skill_select');
    expect(types).toContain('awaken');
    expect(types).toContain('skill_hit');
    expect(types).toContain('boss_defeat');
    expect(types).toContain('finish');
  });

  it('all referenced asset paths in page renderers exist on disk', () => {
    const pageScripts = [
      'asset/js/video-render/common-page.js',
      'asset/js/video-render/one-question-one-kill-page.js',
      'asset/js/video-render/kana-drop-page.js',
      'asset/js/video-render/cursed-home-run-page.js',
      'asset/js/video-render/grammar-battle-page.js',
      'asset/js/video-render/nihongo-maou-page.js',
    ];

    const assetPattern = /['"](\.\.\/\.\.\/(?:background|charactor|enemy|object)\/[^'"]+)['"]/g;
    for (const relScript of pageScripts) {
      const fullScript = resolve(ROOT, relScript);
      const src = readFileSync(fullScript, 'utf8');
      const scriptDir = dirname(fullScript);
      let match;
      while ((match = assetPattern.exec(src)) !== null) {
        const assetPath = resolve(scriptDir, match[1]);
        expect(existsSync(assetPath), `Missing asset ${match[1]} referenced by ${relScript}`).toBe(true);
      }
    }
  });

  it('all referenced motions.json clips exist with valid frames', () => {
    const motions = JSON.parse(readFileSync(resolve(ROOT, 'asset/charactor/motions.json'), 'utf8')).characters;
    const required = [
      ['amaterasu', 'battle-ready'], ['amaterasu', 'thinking'], ['amaterasu', 'uppercut'],
      ['amaterasu', 'guard'], ['amaterasu', 'god-speed'], ['amaterasu', 'beam-cast'],
      ['amaterasu', 'beam-effect'], ['amaterasu', 'holy-ray'],
      ['zora', 'battle-ready'], ['zora', 'thinking'], ['zora', 'paper-fan-slap-large'],
      ['zora', 'fighting-pose'], ['zora', 'paper-fan-dash'], ['zora', 'water-gun-sniper'], ['zora', 'water-shot-large'],
      ['yuri-momoka', 'cannon-standby'], ['yuri-momoka', 'cannon-loaded'], ['yuri-momoka', 'cannon-teacher-launch'],
      ['toyo-sensei', 'standby'], ['toyo-sensei', 'cursed-flight-large'], ['toyo-sensei', 'cursed-flight-medium'],
      ['toyo-sensei', 'cursed-flight-small'], ['toyo-sensei', 'flight'], ['toyo-sensei', 'roll-and-land'],
      ['toyo-sensei', 'ground-roll-1'], ['toyo-sensei', 'seated'],
      ['kaisei-god', 'battle-ready'], ['kaisei-god', 'hand-signs'],
    ];
    for (const [charKey, clipKey] of required) {
      const frames = motions[charKey]?.[clipKey]?.frames;
      expect(Array.isArray(frames) && frames.length > 0, `Missing clip ${charKey}/${clipKey}`).toBe(true);
    }
  });
});
