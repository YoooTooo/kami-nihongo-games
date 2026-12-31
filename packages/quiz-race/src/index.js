/** @typedef {'amaterasu'|'zora'|'lux'|'super'} RacerId */
/** @typedef {'lux'|'amaterasu'|'super'|'sweatsuit'|'uniform'|'scooter'} RacerForm */
/** @typedef {'escape'|'comeback'|'close'} RacePattern */
/** @typedef {'thinking'|'countdown'|'racing'|'finish'} RacePhase */
/** @typedef {'kirikabu'|'kibako'|'oke'|'andon'|'torii'|'sakura'|'take'|'kanban'} ObstacleKind */
/** @typedef {'jump'|'duck'} ObstacleType */
/**
 * @typedef {{
 *   racer: RacerId,
 *   atRatio: number,
 *   toForm: RacerForm,
 * }} PowerUpCue
 */
/**
 * @typedef {{
 *   fromForm: RacerForm,
 *   toForm: RacerForm,
 *   elapsedMs: number,
 *   durationMs: number,
 * }} ActivePowerUp
 */
/**
 * @typedef {{
 *   id: RacerId,
 *   lane: 0|1,
 *   form: RacerForm,
 *   powerUp: ActivePowerUp|null,
 *   powerUpCount: number,
 *   progress: number,
 *   finishCoast: number,
 *   y: number,
 *   vy: number,
 *   airborne: boolean,
 *   landMs: number,
 *   hitMs: number,
 *   slowdown: number,
 *   hits: number,
 *   finished: boolean,
 *   finishMs: number|null,
 * }} RacerState
 */
/**
 * @typedef {{
 *   id: number,
 *   lane: RacerId,
 *   laneIndex: 0|1,
 *   kind: ObstacleKind,
 *   obstacleType: ObstacleType,
 *   progress: number,
 *   width: number,
 *   shouldHit: boolean,
 *   hit: boolean,
 *   hitAtMs: number|null,
 *   cleared: boolean,
 * }} ObstacleState
 */
/**
 * @typedef {{
 *   type: string,
 *   action?: string,
 *   track?: string,
 *   value?: number,
 *   racer?: RacerId,
 *   fromForm?: RacerForm,
 *   toForm?: RacerForm,
 *   atMs: number,
 * }} AudioEvent
 */
/**
 * @typedef {{
 *   version: 1|2,
 *   seed: number|string,
 *   racers: [RacerId, RacerId],
 *   winner: RacerId,
 *   pattern: RacePattern,
 *   thinkingMs: number,
 *   countdownMs: number,
 *   durationMs: number,
 *   finishHoldMs: number,
 *   stage: number,
 *   title: string,
 *   answer: string,
 *   powerUps: boolean|PowerUpCue[],
 *   initialForms?: Partial<Record<RacerId, RacerForm>>,
 *   thinkingSprites?: Partial<Record<RacerId, string>>,
 * }} NormalizedScenario
 */

export const RENDER_API_VERSION = '2.2.0';
export const BASE_SPEED_PX_PER_SEC = 520;
export const POWERUP_DURATION_MS = 760;
export const SUPPORTED_RACERS = Object.freeze(/** @type {const} */ (['amaterasu', 'zora', 'lux', 'super']));
export const SUPPORTED_FORMS = Object.freeze(/** @type {const} */ (['lux', 'amaterasu', 'super', 'sweatsuit', 'uniform', 'scooter']));
/** @type {Record<number, {jump: readonly ObstacleKind[], duck: readonly ObstacleKind[]}>} */
const STAGE_OBSTACLE_POOLS = {
  1: { jump: ['kirikabu', 'andon'], duck: ['torii'] },
  2: { jump: ['kirikabu', 'kibako'], duck: ['torii', 'sakura', 'kanban'] },
  3: { jump: ['kibako', 'oke'], duck: ['torii'] },
  4: { jump: ['kirikabu', 'andon'], duck: ['torii', 'sakura'] },
  5: { jump: ['kibako', 'oke'], duck: ['take', 'kanban', 'torii'] },
  6: { jump: ['oke', 'andon', 'kibako'], duck: ['torii', 'sakura', 'take', 'kanban'] },
  7: { jump: ['kirikabu', 'andon'], duck: ['torii'] },
  8: { jump: ['kibako', 'andon'], duck: ['torii', 'sakura'] },
};
const FIXED_STEP_MS = 1000 / 60;
const EPS = 1e-5;

export const DEFAULT_SCENARIO = Object.freeze({
  version: 2,
  seed: 'quiz-20261230:0',
  racers: /** @type {[RacerId, RacerId]} */ (['zora', 'lux']),
  winner: /** @type {RacerId} */ ('zora'),
  pattern: /** @type {RacePattern} */ ('comeback'),
  thinkingMs: 5000,
  countdownMs: 2000,
  durationMs: 15000,
  finishHoldMs: 1200,
  stage: 2,
  powerUps: true,
  title: '銀行',
  answer: 'ぎんこう  VS  ぎんごう',
});

/** @param {number} value @param {number} min @param {number} max */
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** @param {unknown} value @returns {value is RacerId} */
export const isSupportedRacer = (value) =>
  typeof value === 'string' && SUPPORTED_RACERS.includes(/** @type {RacerId} */ (value));

/** @param {unknown} value @returns {value is RacerForm} */
export const isSupportedForm = (value) =>
  typeof value === 'string' && SUPPORTED_FORMS.includes(/** @type {RacerForm} */ (value));

/** @param {RacerId} id @returns {RacerForm} */
export function defaultFormForRacer(id) {
  if (id === 'zora') return 'uniform';
  if (id === 'lux') return 'lux';
  if (id === 'super') return 'super';
  return 'amaterasu';
}

/** @param {RacerForm} form @returns {RacerForm|null} */
function nextEvolutionForm(form) {
  if (form === 'sweatsuit') return 'uniform';
  if (form === 'uniform') return 'scooter';
  if (form === 'lux') return 'amaterasu';
  if (form === 'amaterasu') return 'super';
  return null;
}

/** @param {number|string} value */
const hashSeed = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0 || 1;
  let h = 2166136261;
  for (const c of String(value)) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
};

export class RaceRandom {
  /** @param {number|string} seed */
  constructor(seed) {
    this.state = hashSeed(seed);
  }
  next() {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state / 0x100000000;
  }
  /** @param {number} min @param {number} max */
  range(min, max) {
    return min + (max - min) * this.next();
  }
}

/**
 * Normalize and validate v1 or v2 scenario objects while keeping v1 backward compatibility.
 * @param {unknown} raw
 * @returns {NormalizedScenario}
 */
export function normalizeScenario(raw) {
  if (!raw || typeof raw !== 'object') throw new TypeError('Scenario must be an object');
  const value = /** @type {Record<string, unknown>} */ (raw);

  const rawVersion = value.version === undefined ? 2 : Number(value.version);
  if (rawVersion !== 1 && rawVersion !== 2) {
    throw new TypeError('version must be 1 or 2');
  }
  /** @type {1|2} */
  const version = rawVersion === 1 ? 1 : 2;

  /** @type {[RacerId, RacerId]} */
  let racers = ['amaterasu', 'zora'];
  if (value.racers !== undefined) {
    if (!Array.isArray(value.racers) || value.racers.length !== 2) {
      throw new TypeError('racers must be an array of 2 racer IDs');
    }
    const [r0, r1] = value.racers;
    if (!isSupportedRacer(r0) || !isSupportedRacer(r1)) {
      throw new TypeError(`racers must contain supported IDs: ${SUPPORTED_RACERS.join(', ')}`);
    }
    if (r0 === r1) {
      throw new TypeError('racers must contain 2 distinct racer IDs');
    }
    racers = [r0, r1];
  }

  const winner = value.winner;
  if (!isSupportedRacer(winner) || !racers.includes(winner)) {
    throw new TypeError(`winner must be one of the configured racers (${racers.join(', ')})`);
  }

  const pattern = value.pattern;
  if (pattern !== 'escape' && pattern !== 'comeback' && pattern !== 'close') {
    throw new TypeError('pattern must be escape, comeback, or close');
  }

  const durationMs = Number(value.durationMs);
  if (!Number.isFinite(durationMs) || durationMs < 3000 || durationMs > 120000) {
    throw new RangeError('durationMs must be between 3000 and 120000');
  }

  const defaultThinking = version === 1 ? 0 : 5000;
  const defaultCountdown = version === 1 ? 0 : 2000;
  const defaultFinishHold = version === 1 ? 0 : 1200;

  const thinkingMs = value.thinkingMs === undefined ? defaultThinking : Number(value.thinkingMs);
  if (!Number.isFinite(thinkingMs) || thinkingMs < 0 || thinkingMs > 30000) {
    throw new RangeError('thinkingMs must be between 0 and 30000');
  }

  const countdownMs = value.countdownMs === undefined ? defaultCountdown : Number(value.countdownMs);
  if (!Number.isFinite(countdownMs) || countdownMs < 0 || countdownMs > 10000) {
    throw new RangeError('countdownMs must be between 0 and 10000');
  }

  const finishHoldMs = value.finishHoldMs === undefined ? defaultFinishHold : Number(value.finishHoldMs);
  if (!Number.isFinite(finishHoldMs) || finishHoldMs < 0 || finishHoldMs > 10000) {
    throw new RangeError('finishHoldMs must be between 0 and 10000');
  }

  const stage = clamp(Math.trunc(Number(value.stage) || 1), 1, 8);

  /** @type {boolean|PowerUpCue[]} */
  let powerUps = version === 1 ? false : true;
  if (value.powerUps !== undefined) {
    if (typeof value.powerUps === 'boolean') {
      powerUps = value.powerUps;
    } else if (Array.isArray(value.powerUps)) {
      /** @type {PowerUpCue[]} */
      const cues = [];
      for (const item of value.powerUps) {
        if (!item || typeof item !== 'object') throw new TypeError('powerUps entries must be objects');
        const obj = /** @type {Record<string, unknown>} */ (item);
        const racer = obj.racer;
        const toForm = obj.toForm;
        const atRatio = Number(obj.atRatio);
        if (!isSupportedRacer(racer) || !racers.includes(racer)) {
          throw new TypeError(`powerUp.racer must be one of ${racers.join(', ')}`);
        }
        if (!isSupportedForm(toForm)) {
          throw new TypeError(`powerUp.toForm must be one of ${SUPPORTED_FORMS.join(', ')}`);
        }
        if (!Number.isFinite(atRatio) || atRatio < 0.05 || atRatio > 0.92) {
          throw new RangeError('powerUp.atRatio must be between 0.05 and 0.92');
        }
        cues.push({ racer, atRatio, toForm });
      }
      cues.sort((a, b) => a.atRatio - b.atRatio);
      powerUps = cues;
    } else {
      throw new TypeError('powerUps must be a boolean or an array of cues');
    }
  }

  /** @type {Partial<Record<RacerId, RacerForm>>|undefined} */
  let initialForms;
  if (value.initialForms && typeof value.initialForms === 'object' && !Array.isArray(value.initialForms)) {
    const map = /** @type {Record<string, unknown>} */ (value.initialForms);
    /** @type {Partial<Record<RacerId, RacerForm>>} */
    const cleaned = {};
    for (const key of Object.keys(map)) {
      if (isSupportedRacer(key) && isSupportedForm(map[key])) {
        cleaned[key] = map[key];
      }
    }
    if (Object.keys(cleaned).length > 0) initialForms = cleaned;
  }

  /** @type {Partial<Record<RacerId, string>>|undefined} */
  let thinkingSprites;
  if (value.thinkingSprites && typeof value.thinkingSprites === 'object' && !Array.isArray(value.thinkingSprites)) {
    const map = /** @type {Record<string, unknown>} */ (value.thinkingSprites);
    /** @type {Partial<Record<RacerId, string>>} */
    const cleaned = {};
    for (const key of Object.keys(map)) {
      if (isSupportedRacer(key) && typeof map[key] === 'string' && map[key].trim()) {
        cleaned[key] = map[key].trim();
      }
    }
    if (Object.keys(cleaned).length > 0) thinkingSprites = cleaned;
  }

  /** @type {NormalizedScenario} */
  const normalized = {
    version,
    seed: /** @type {number|string} */ (value.seed ?? 1),
    racers,
    winner,
    pattern,
    thinkingMs,
    countdownMs,
    durationMs,
    finishHoldMs,
    stage,
    powerUps,
    title: String(value.title ?? ''),
    answer: String(value.answer ?? ''),
  };
  if (initialForms) normalized.initialForms = initialForms;
  if (thinkingSprites) normalized.thinkingSprites = thinkingSprites;
  return normalized;
}

/**
 * Signed half-lead in world pixels for the configured winner at normalized race progress t in [0, 1].
 * Total screen separation between the two racers is 2 * leadHalfPx(pattern, t).
 * @param {RacePattern} pattern
 * @param {number} t
 */
function leadHalfPx(pattern, t) {
  if (pattern === 'escape') {
    return 112 * (1 - Math.exp(-5.5 * t)) + 16 * Math.sin(4 * Math.PI * t) * t * (1 - t);
  }
  if (pattern === 'comeback') {
    const deficit = -132 * Math.sin(Math.PI * Math.min(1, t / 0.86)) * (1 - Math.pow(t, 3));
    const surge = 96 * Math.pow(t, 3.6);
    return deficit + surge;
  }
  // close
  return 42 * Math.sin(4 * Math.PI * t) * (1 - 0.35 * t) + 48 * Math.pow(t, 5);
}

/**
 * Target progress in [0, 1] for winner or loser so winner crosses 1.0 at t=1
 * and both racers remain framed together on the 1080px screen across any durationMs.
 * @param {RacePattern} pattern
 * @param {boolean} isWinner
 * @param {number} t
 * @param {number} trackLengthPx
 */
function progressCurve(pattern, isWinner, t, trackLengthPx) {
  const halfLead = leadHalfPx(pattern, t);
  const finalHalfLead = leadHalfPx(pattern, 1);
  const signedOffset = (isWinner ? halfLead : -halfLead) - finalHalfLead * t;
  const maxOffset = Math.min(0.16, Math.abs(signedOffset) / trackLengthPx) * Math.sign(signedOffset);
  const maxAllowed = isWinner ? 1 : Math.min(0.985, 1 - Math.min(0.12, (2 * finalHalfLead) / trackLengthPx));
  return clamp(t + maxOffset, 0, maxAllowed);
}

export class QuizRaceSimulation {
  /** @param {NormalizedScenario|typeof DEFAULT_SCENARIO|Record<string, unknown>} scenario */
  constructor(scenario) {
    this.scenario = normalizeScenario(scenario);
    this.trackLengthPx = (this.scenario.durationMs / 1000) * BASE_SPEED_PX_PER_SEC;
    this.thinkingEndMs = this.scenario.thinkingMs;
    this.countdownEndMs = this.thinkingEndMs + this.scenario.countdownMs;
    this.racePlannedEndMs = this.countdownEndMs + this.scenario.durationMs;
    this.raceEndMs = this.racePlannedEndMs;
    this.totalDurationMs = this.racePlannedEndMs + this.scenario.finishHoldMs;

    this.timeMs = 0;
    this.phaseTimeMs = 0;
    this.raceTimeMs = 0;
    this.finishElapsedMs = 0;
    this.frame = 0;
    this.finished = false;
    /** @type {string|null} */
    this.finishReason = null;

    /** @type {AudioEvent[]} */
    this.audioEvents = [];
    /** @type {{type:string,racer:RacerId,atMs:number,obstacleId?:number,fromForm?:RacerForm,toForm?:RacerForm}[]} */
    this.eventLog = [];
    this.random = new RaceRandom(this.scenario.seed);

    /** @type {Record<string, RacerState>} */
    this.racers = {};
    this.scenario.racers.forEach((id, index) => {
      const initForm = this.scenario.initialForms?.[id] ?? defaultFormForRacer(id);
      this.racers[id] = this.makeRacer(id, /** @type {0|1} */ (index), initForm);
    });
    this.obstacles = this.makeObstacles();
    this.powerUpSchedule = this.buildPowerUpSchedule();

    this.emittedThinkingStart = false;
    this.lastCountdownEmitted = 0;
    this.emittedGo = false;
    this.emittedLegacyStart = false;
    this.emittedFinish = false;

    /** @type {RacePhase} */
    this.phase = 'racing';
    /** @type {number|null} */
    this.countdownValue = null;

    this.audioEvents.push({
      type: 'bgm',
      action: 'start',
      track: `stage${this.scenario.stage}`,
      atMs: 0,
    });

    this.enterInitialPhase();
  }

  enterInitialPhase() {
    if (this.scenario.thinkingMs > 0) {
      this.phase = 'thinking';
      this.countdownValue = null;
      this.emittedThinkingStart = true;
      this.audioEvents.push({ type: 'thinking_start', atMs: 0 });
    } else if (this.scenario.countdownMs > 0) {
      this.phase = 'countdown';
      this.countdownValue = 3;
      this.lastCountdownEmitted = 3;
      this.audioEvents.push({ type: 'countdown', value: 3, atMs: 0 });
    } else {
      this.phase = 'racing';
      this.countdownValue = null;
      this.emittedGo = true;
      this.audioEvents.push({ type: 'go', atMs: 0 });
    }
  }

  /** @param {RacerId} id @returns {RacerState} */
  getRacer(id) {
    const racer = this.racers[id];
    if (!racer) throw new Error(`Missing racer state for ${id}`);
    return racer;
  }

  /** @param {RacerId} id @param {0|1} lane @param {RacerForm} form */
  makeRacer(id, lane, form) {
    return /** @type {RacerState} */ ({
      id,
      lane,
      form,
      powerUp: null,
      powerUpCount: 0,
      progress: 0,
      finishCoast: 0,
      y: 0,
      vy: 0,
      airborne: false,
      landMs: 0,
      hitMs: 0,
      slowdown: 0,
      hits: 0,
      finished: false,
      finishMs: null,
    });
  }

  /** @returns {{racer:RacerId, atRatio:number, toForm:RacerForm, triggered:boolean}[]} */
  buildPowerUpSchedule() {
    if (this.scenario.powerUps === false) return [];
    if (Array.isArray(this.scenario.powerUps)) {
      return this.scenario.powerUps.map((cue) => ({ ...cue, triggered: false }));
    }

    const [r0, r1] = this.scenario.racers;
    const winnerId = this.scenario.winner;
    const loserId = winnerId === r0 ? r1 : r0;
    const winnerForm = this.getRacer(winnerId).form;
    const loserForm = this.getRacer(loserId).form;

    /** @type {{racer:RacerId, atRatio:number, toForm:RacerForm, triggered:boolean}[]} */
    const schedule = [];

    /** @param {RacerId} id @param {RacerForm} cur @param {boolean} finalJump */
    const pickTarget = (id, cur, finalJump) => {
      if (id === 'lux' && cur === 'lux' && finalJump) return 'super';
      return nextEvolutionForm(cur);
    };

    if (this.scenario.pattern === 'comeback') {
      // Early leader transforms first (~30%), then trailing winner triggers dramatic comeback power-up (~60%)!
      const loserNext = nextEvolutionForm(loserForm);
      if (loserNext) schedule.push({ racer: loserId, atRatio: 0.30, toForm: loserNext, triggered: false });

      if (winnerForm === 'lux' && this.scenario.durationMs >= 13000) {
        schedule.push({ racer: winnerId, atRatio: 0.48, toForm: 'amaterasu', triggered: false });
        schedule.push({ racer: winnerId, atRatio: 0.72, toForm: 'super', triggered: false });
      } else {
        const winnerNext = pickTarget(winnerId, winnerForm, true);
        if (winnerNext) schedule.push({ racer: winnerId, atRatio: 0.58, toForm: winnerNext, triggered: false });
      }
    } else if (this.scenario.pattern === 'escape') {
      const winnerNext = pickTarget(winnerId, winnerForm, true);
      if (winnerNext) schedule.push({ racer: winnerId, atRatio: 0.34, toForm: winnerNext, triggered: false });
      const loserNext = nextEvolutionForm(loserForm);
      if (loserNext && this.scenario.durationMs >= 10000) {
        schedule.push({ racer: loserId, atRatio: 0.58, toForm: loserNext, triggered: false });
      }
    } else {
      // Close race: both power up mid-race for an intense photo-finish sprint!
      const loserNext = nextEvolutionForm(loserForm);
      if (loserNext) schedule.push({ racer: loserId, atRatio: 0.36, toForm: loserNext, triggered: false });
      const winnerNext = pickTarget(winnerId, winnerForm, true);
      if (winnerNext) schedule.push({ racer: winnerId, atRatio: 0.52, toForm: winnerNext, triggered: false });
    }

    schedule.sort((a, b) => a.atRatio - b.atRatio);
    return schedule;
  }

  /** @returns {ObstacleState[]} */
  makeObstacles() {
    const perLane = clamp(Math.round(this.scenario.durationMs / 2900), 2, 10);
    const startP = 0.14;
    const endP = 0.85;
    const span = endP - startP;
    const stepP = perLane > 1 ? span / (perLane - 0.5) : 0;
    const [r0, r1] = this.scenario.racers;
    const winnerId = this.scenario.winner;
    const loserId = winnerId === r0 ? r1 : r0;
    const pool = STAGE_OBSTACLE_POOLS[this.scenario.stage] ?? STAGE_OBSTACLE_POOLS[1];
    const jumpPool = pool?.jump ?? ['kirikabu', 'andon'];
    const duckPool = pool?.duck ?? ['torii'];
    /** @type {ObstacleState[]} */
    const list = [];
    let id = 0;

    for (let i = 0; i < perLane; i++) {
      for (let laneIndex = 0; laneIndex < 2; laneIndex++) {
        const lane = laneIndex === 0 ? r0 : r1;
        const stagger = laneIndex === 1 ? stepP * 0.45 : 0;
        const jitter = this.random.range(-0.014, 0.014);
        const progress = clamp(startP + i * stepP + stagger + jitter, 0.12, 0.86);
        // Mix ground (jump) and overhead depth (duck: torii/sakura/take/kanban) obstacles cleanly;
        // guarantee at least one duck gate (e.g. torii) per lane when perLane >= 3.
        const isDuck = i % 3 === 1 || (perLane >= 4 && i === perLane - 1 && laneIndex === 0);
        /** @type {ObstacleType} */
        const obstacleType = isDuck ? 'duck' : 'jump';
        const kindPool = isDuck ? duckPool : jumpPool;
        const kind = isDuck && i === 1 && duckPool.includes('torii')
          ? 'torii'
          : (kindPool[Math.floor(this.random.next() * kindPool.length)] ?? (isDuck ? 'torii' : 'kirikabu'));
        list.push({
          id: id++,
          lane,
          laneIndex: /** @type {0|1} */ (laneIndex),
          kind,
          obstacleType,
          progress,
          width: clamp(72 / this.trackLengthPx, 0.008, 0.024),
          shouldHit: false,
          hit: false,
          hitAtMs: null,
          cleared: false,
        });
      }
    }

    list.sort((a, b) => a.progress - b.progress);
    list.forEach((o, idx) => {
      o.id = idx;
    });

    const winnerObs = list.filter((o) => o.lane === winnerId && o.progress <= 0.78);
    const loserObs = list.filter((o) => o.lane === loserId && o.progress <= 0.8);

    if (this.scenario.pattern === 'comeback') {
      const earlyWinner = winnerObs.find((o) => o.progress >= 0.2 && o.progress <= 0.46) ?? winnerObs[0];
      if (earlyWinner) earlyWinner.shouldHit = true;
      const lateLoser =
        [...loserObs].reverse().find((o) => o.progress >= 0.56 && o.progress <= 0.79) ??
        loserObs[loserObs.length - 1];
      if (lateLoser) lateLoser.shouldHit = true;
    } else if (this.scenario.pattern === 'escape') {
      const firstLoser = loserObs.find((o) => o.progress >= 0.2 && o.progress <= 0.5) ?? loserObs[0];
      if (firstLoser) firstLoser.shouldHit = true;
      if (loserObs.length >= 4) {
        const secondLoser = loserObs.find((o) => o.progress >= 0.58 && o.progress <= 0.78);
        if (secondLoser && this.random.next() < 0.75) secondLoser.shouldHit = true;
      }
    } else {
      if (winnerObs.length >= 3) {
        const wHit = winnerObs.find((o) => o.progress >= 0.22 && o.progress <= 0.48);
        if (wHit) wHit.shouldHit = true;
      }
      if (loserObs.length >= 3) {
        const lHit = loserObs.find((o) => o.progress >= 0.42 && o.progress <= 0.74);
        if (lHit) lHit.shouldHit = true;
      }
    }

    return list;
  }

  /**
   * Advance simulation using caller-owned time. Fixed substeps and exact phase boundary
   * clamping keep results deterministic across caller step sizes (e.g. 30fps / 60fps / 100ms).
   * @param {number} deltaMs
   */
  step(deltaMs) {
    if (this.finished) return this.getState();
    if (!Number.isFinite(deltaMs) || deltaMs < 0 || deltaMs > 1000) {
      throw new RangeError('deltaMs must be between 0 and 1000');
    }
    let remaining = deltaMs;
    while (remaining > EPS && !this.finished) {
      const dt = Math.min(remaining, FIXED_STEP_MS);
      this.tick(dt);
      remaining -= dt;
    }
    return this.getState();
  }

  /** @param {number} dt */
  tick(dt) {
    const previousTime = this.timeMs;
    let nextTime = this.timeMs + dt;

    const boundaries = [this.thinkingEndMs, this.countdownEndMs, this.raceEndMs, this.totalDurationMs];
    for (const boundary of boundaries) {
      if (Math.abs(nextTime - boundary) <= 1e-4) {
        nextTime = boundary;
        break;
      }
    }

    this.timeMs = Math.min(this.totalDurationMs, nextTime);
    this.frame++;

    // 1. Thinking phase
    if (this.timeMs < this.thinkingEndMs - EPS) {
      this.phase = 'thinking';
      this.phaseTimeMs = this.timeMs;
      this.raceTimeMs = 0;
      this.countdownValue = null;
      return;
    }

    // 2. Countdown phase
    if (this.scenario.countdownMs > 0 && this.timeMs < this.countdownEndMs - EPS) {
      this.phase = 'countdown';
      this.phaseTimeMs = this.timeMs - this.thinkingEndMs;
      this.raceTimeMs = 0;
      const beatMs = this.scenario.countdownMs / 3;
      const beatIndex = Math.min(2, Math.floor((this.phaseTimeMs + EPS) / beatMs));
      const countVal = 3 - beatIndex;
      this.countdownValue = countVal;
      if (this.lastCountdownEmitted === 0 || countVal < this.lastCountdownEmitted) {
        const startEmit = this.lastCountdownEmitted === 0 ? 3 : this.lastCountdownEmitted - 1;
        for (let v = startEmit; v >= countVal; v--) {
          const beatAt = this.thinkingEndMs + (3 - v) * beatMs;
          this.audioEvents.push({ type: 'countdown', value: v, atMs: Math.round(beatAt) });
        }
        this.lastCountdownEmitted = countVal;
      }
      return;
    }

    if (this.scenario.countdownMs > 0 && this.lastCountdownEmitted !== 1) {
      const beatMs = this.scenario.countdownMs / 3;
      const startEmit = this.lastCountdownEmitted === 0 ? 3 : this.lastCountdownEmitted - 1;
      for (let v = startEmit; v >= 1; v--) {
        const beatAt = this.thinkingEndMs + (3 - v) * beatMs;
        this.audioEvents.push({ type: 'countdown', value: v, atMs: Math.round(beatAt) });
      }
      this.lastCountdownEmitted = 1;
    }

    if (!this.emittedGo) {
      this.emittedGo = true;
      this.countdownValue = null;
      this.audioEvents.push({ type: 'go', atMs: Math.round(this.countdownEndMs) });
    }

    // 3. Finish hold phase
    if (this.emittedFinish) {
      this.phase = 'finish';
      this.finishElapsedMs = Math.max(0, this.timeMs - this.raceEndMs);
      this.phaseTimeMs = this.finishElapsedMs;
      this.updateFinishHold(dt);
      if (this.finishElapsedMs >= this.scenario.finishHoldMs - EPS) {
        this.completeSimulation();
      }
      return;
    }

    // 4. Racing phase
    this.phase = 'racing';
    this.countdownValue = null;
    const prevRaceTime = Math.max(0, previousTime - this.countdownEndMs);
    this.raceTimeMs = clamp(this.timeMs - this.countdownEndMs, 0, this.scenario.durationMs);
    this.phaseTimeMs = this.raceTimeMs;
    const raceDt = Math.max(0, this.raceTimeMs - prevRaceTime);
    const t = this.raceTimeMs / this.scenario.durationMs;

    // Trigger scheduled power-ups cleanly when racer is grounded and not stunned
    for (const cue of this.powerUpSchedule) {
      if (cue.triggered || t < cue.atRatio) continue;
      const racer = this.getRacer(cue.racer);
      if (racer.form === cue.toForm) {
        cue.triggered = true;
        continue;
      }
      // Wait briefly if mid-hit so hit & power-up animations don't collide, but trigger by atRatio + 0.08
      if (racer.hitMs > 0 && t < cue.atRatio + 0.08) continue;
      cue.triggered = true;
      const fromForm = racer.form;
      racer.powerUp = {
        fromForm,
        toForm: cue.toForm,
        elapsedMs: 0,
        durationMs: POWERUP_DURATION_MS,
      };
      racer.powerUpCount++;
      this.audioEvents.push({
        type: 'powerup',
        racer: cue.racer,
        fromForm,
        toForm: cue.toForm,
        atMs: Math.round(this.timeMs),
      });
      this.eventLog.push({
        type: 'powerup',
        racer: cue.racer,
        fromForm,
        toForm: cue.toForm,
        atMs: Math.round(this.timeMs),
      });
    }

    const jumpLeadProgress = clamp(180 / this.trackLengthPx, 0.015, 0.08);
    const slowdownDecay = (34 / this.trackLengthPx) / 1000;
    const hitSlowdownAmount = clamp(92 / this.trackLengthPx, 0.008, 0.032);

    for (const id of this.scenario.racers) {
      const racer = this.getRacer(id);
      const before = racer.progress;
      const isWinner = id === this.scenario.winner;

      if (racer.powerUp) {
        racer.powerUp.elapsedMs += raceDt;
        if (racer.powerUp.elapsedMs >= racer.powerUp.durationMs * 0.55) {
          racer.form = racer.powerUp.toForm;
        }
        if (racer.powerUp.elapsedMs >= racer.powerUp.durationMs) {
          racer.form = racer.powerUp.toForm;
          racer.powerUp = null;
        }
      }

      racer.slowdown = Math.max(0, racer.slowdown - raceDt * slowdownDecay);
      const targetProgress = progressCurve(this.scenario.pattern, isWinner, t, this.trackLengthPx);
      const slowdownWeight = t > 0.82 ? clamp((1 - t) / 0.18, 0, 1) : 1;
      racer.progress = Math.max(before, clamp(targetProgress - racer.slowdown * slowdownWeight, 0, isWinner ? 1 : 0.985));

      if (racer.hitMs > 0) racer.hitMs = Math.max(0, racer.hitMs - raceDt);
      if (racer.landMs > 0) racer.landMs = Math.max(0, racer.landMs - raceDt);

      if (racer.airborne) {
        racer.vy += 0.000028 * raceDt;
        racer.y += racer.vy * raceDt;
        if (racer.y >= 0) {
          racer.y = 0;
          racer.vy = 0;
          racer.airborne = false;
          racer.landMs = 130;
          this.emitAudio('land', id);
        }
      }

      for (const obstacle of this.obstacles) {
        if (obstacle.lane !== id || obstacle.cleared) continue;
        if (racer.progress >= obstacle.progress - jumpLeadProgress) {
          // For 'jump' (ground) obstacles: jump to clear, stay grounded to hit.
          // For 'duck' (torii/overhead) obstacles: stay grounded to pass under cleanly, jump mistakenly to bonk!
          const wantJump = obstacle.obstacleType === 'duck' ? obstacle.shouldHit : !obstacle.shouldHit;
          if (!racer.airborne && wantJump) {
            racer.airborne = true;
            racer.vy = -0.0105;
            this.emitAudio('jump', id);
          }
          if (racer.progress >= obstacle.progress) {
            obstacle.cleared = true;
            const collided = obstacle.obstacleType === 'duck'
              ? (obstacle.shouldHit && racer.airborne)
              : (obstacle.shouldHit && !racer.airborne);
            if (collided) {
              obstacle.hit = true;
              obstacle.hitAtMs = Math.round(this.timeMs);
              racer.hits++;
              racer.hitMs = 460;
              racer.slowdown += hitSlowdownAmount;
              if (obstacle.obstacleType === 'duck' && racer.vy < 0) {
                // Bonked head on Torii crossbar: arrest upward lift cleanly
                racer.vy = 0.0025;
              }
              this.emitAudio('hit', id);
              this.eventLog.push({
                type: 'collision',
                racer: id,
                atMs: Math.round(this.timeMs),
                obstacleId: obstacle.id,
              });
            }
          }
        }
      }

      if (before < 1 && racer.progress >= 1) {
        racer.finished = true;
        racer.finishMs = Math.round(this.timeMs);
      }
    }

    if (this.scenario.version === 1 && !this.emittedLegacyStart && prevRaceTime < 1000 && this.raceTimeMs >= 1000) {
      this.emittedLegacyStart = true;
      this.emitAudio('start', this.scenario.winner);
    }

    const winnerId = this.scenario.winner;
    if (this.raceTimeMs >= this.scenario.durationMs - EPS || this.getRacer(winnerId).finished) {
      const loserId = this.scenario.racers[0] === winnerId ? this.scenario.racers[1] : this.scenario.racers[0];
      const winner = this.getRacer(winnerId);
      const loser = this.getRacer(loserId);
      winner.progress = 1;
      winner.finished = true;
      winner.finishMs ??= Math.round(this.timeMs);
      loser.progress = Math.min(loser.progress, 0.985);

      this.raceEndMs = this.timeMs;
      this.totalDurationMs = this.raceEndMs + this.scenario.finishHoldMs;
      this.emittedFinish = true;
      this.phase = 'finish';
      this.finishElapsedMs = 0;
      this.phaseTimeMs = 0;
      this.emitAudio('finish', winnerId);

      if (this.scenario.finishHoldMs <= 0) {
        this.completeSimulation();
      }
    }
  }

  /** @param {number} dt */
  updateFinishHold(dt) {
    const holdRatio = this.scenario.finishHoldMs > 0
      ? clamp(this.finishElapsedMs / this.scenario.finishHoldMs, 0, 1)
      : 1;
    const easeOut = 1 - Math.pow(1 - holdRatio, 3);
    const winnerId = this.scenario.winner;

    for (const id of this.scenario.racers) {
      const racer = this.getRacer(id);
      if (racer.powerUp) {
        racer.powerUp.elapsedMs += dt;
        if (racer.powerUp.elapsedMs >= racer.powerUp.durationMs) {
          racer.form = racer.powerUp.toForm;
          racer.powerUp = null;
        }
      }
      if (racer.hitMs > 0) racer.hitMs = Math.max(0, racer.hitMs - dt);
      if (racer.landMs > 0) racer.landMs = Math.max(0, racer.landMs - dt);
      if (racer.airborne) {
        racer.vy += 0.000028 * dt;
        racer.y += racer.vy * dt;
        if (racer.y >= 0) {
          racer.y = 0;
          racer.vy = 0;
          racer.airborne = false;
          racer.landMs = 120;
        }
      }
      if (id === winnerId) {
        racer.finishCoast = easeOut;
      } else {
        racer.finishCoast = easeOut * 0.25;
      }
    }
  }

  completeSimulation() {
    if (this.finished) return;
    this.finished = true;
    this.finishReason = 'goal';
    this.audioEvents.push({
      type: 'bgm',
      action: 'stop',
      atMs: Math.round(this.timeMs),
    });
  }

  /** @param {string} type @param {RacerId} racer */
  emitAudio(type, racer) {
    this.audioEvents.push({ type, racer, atMs: Math.round(this.timeMs) });
  }

  drainAudioEvents() {
    const result = this.audioEvents.map((e) => ({ ...e }));
    this.audioEvents.length = 0;
    return result;
  }

  getState() {
    return JSON.parse(
      JSON.stringify({
        version: RENDER_API_VERSION,
        scenario: this.scenario,
        phase: this.phase,
        countdownValue: this.countdownValue,
        timeMs: Math.round(this.timeMs),
        phaseTimeMs: Math.round(this.phaseTimeMs),
        raceTimeMs: Math.round(this.raceTimeMs),
        totalDurationMs: Math.round(this.totalDurationMs),
        trackLengthPx: Math.round(this.trackLengthPx),
        frame: this.frame,
        finished: this.finished,
        finishReason: this.finishReason,
        winner: this.phase === 'finish' || this.finished ? this.scenario.winner : null,
        racersOrder: [...this.scenario.racers],
        racers: this.racers,
        obstacles: this.obstacles,
        eventLog: this.eventLog,
      })
    );
  }
}
