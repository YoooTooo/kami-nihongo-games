import '../../../asset/js/shared-result/game-results';
import { StudyLog, bindLanguage, labels, languagePicker, levelHint, playSe, runnerHref, tr } from '../../learning-ui/learning.js';
import './style.css';
import { SeededRandom } from '@kami-nihongo/game-core';
import { QUESTIONS_BY_LEVEL, QuestionDeck, readingBonusMs, type Question } from '@kami-nihongo/quiz-engine';
import { CPU_CONFIG, GAME_CONFIG as C } from './config.js';
import { MatchEngine, resolveBattle, type Answer, type BattleResult, type MatchState, type PlayerId } from './engine.js';
import { drawBeamEffect, drawFighterMotion, prepareDuel, impactMs, type FighterMotion } from './motions.js';
import {
  buildInviteUrl,
  clampGuestElapsedMs,
  cloneMatchState,
  cloneStatsRecord,
  DuelOnlineClient,
  formatRoomCode,
  isValidRoomCode,
  parseInviteRoomCode,
  renderQrSvg,
  resolveSignalingUrl,
  sanitizeRoomCode,
  type DuelRole,
  type DuelWireMessage,
  type Level,
  type StatsSnapshot,
} from './online.js';

const study = new StudyLog();
type Stats = StatsSnapshot;
const emptyStats = (): Stats => ({ correct: 0, wrong: 0, unanswered: 0, times: [], attacks: 0, guards: 0, dodges: 0, specials: 0, counters: 0 });
const root = document.querySelector<HTMLDivElement>('#app')!;
const match = new MatchEngine();

let mode: 'cpu' | 'online' = 'cpu';
let selectedLevel: Level = 'N5';
let rng = new SeededRandom(Date.now());
let deck = new QuestionDeck(QUESTIONS_BY_LEVEL[selectedLevel], rng);
let question: Question | null = null;
let answers: Partial<Record<PlayerId, Answer>> = {};
let phase: 'TITLE' | 'INTRO' | 'WAIT' | 'QUESTION' | 'BATTLE' | 'ROUND_END' | 'RESULT' = 'TITLE';
let questionStarted = 0;
let questionDeadline = 0;
let resolveDeadline = 0;
let roundRemainingMs: number = C.roundTimeMs;
let lastTickAt = 0;
let roundExpired = false;
let suddenDeath = false;
let token = 0;
let timer = 0;
let previewTimer = 0;
let cpuTimer = 0;
let revealTimer = 0;
let guestGraceTimer = 0;
let suddenDeathTimer = 0;
let raf = 0;
let battleRaf = 0;
let battleImpactTimer = 0;
let battleStartedAt = 0;
let battleImpactVisible = false;
let lastBattle: BattleResult | null = null;
let message = '';
let stats: Record<PlayerId, Stats> = { player: emptyStats(), cpu: emptyStats() };
let cpuPlan: { willAnswer: boolean; choiceId: string } | null = null;
let advanceAfterBattle: (() => void) | null = null;
let exitArmed = false;
let exitArmTimer = 0;

// Online 2P duel state
type LobbyView = 'choose' | 'host-wait' | 'join-code' | 'invite-landing' | 'ready';
let onlineClient: DuelOnlineClient | null = null;
let onlineRole: DuelRole | null = null;
let onlineRoomCode = '';
let lobbyOpen = false;
let lobbyView: LobbyView = 'choose';
let lobbyBusy = false;
let lobbyStatus = '';
let lobbyStatusError = false;
let lobbyCopyNote = '';
let lobbyInputCode = '';
let lobbyLocalReady = false;
let lobbyPeerReady = false;
let hostInputLocked = false;
let guestLocalExpired = false;
let remoteFirstCorrectBy: PlayerId | null = null;
let pendingGuestAnswer: { token: number; choiceId: string; elapsedMs: number } | null = null;
let disconnectMessage = '';
let rematchLocalReady = false;
let rematchPeerReady = false;
let peerLeftResult = false;

const fighterNames = {
  get player() { return tr('Amaterasu', 'アマテラス', 'Amaterasu', '天照', '아마테라스'); },
  get cpu() { return tr('Zora', 'ゾラ', 'Zora', '佐拉', '조라'); },
};

function localSlot(): PlayerId {
  return mode === 'online' && onlineRole === 'guest' ? 'cpu' : 'player';
}
function other(id: PlayerId): PlayerId {
  return id === 'player' ? 'cpu' : 'player';
}
function isOnlineHost(): boolean {
  return mode === 'online' && onlineRole === 'host';
}
function isOnlineGuest(): boolean {
  return mode === 'online' && onlineRole === 'guest';
}
function isAuthoritative(): boolean {
  return mode === 'cpu' || onlineRole === 'host';
}
function isLocalInputLocked(): boolean {
  if (phase !== 'QUESTION' || !question) return true;
  if (answers[localSlot()]) return true;
  if (isOnlineHost() && hostInputLocked) return true;
  if (isOnlineGuest() && guestLocalExpired) return true;
  return false;
}

function clearMatchAsync() {
  clearTimeout(timer);
  clearTimeout(cpuTimer);
  clearTimeout(revealTimer);
  clearTimeout(guestGraceTimer);
  clearTimeout(suddenDeathTimer);
  clearTimeout(battleImpactTimer);
  clearTimeout(exitArmTimer);
  cancelAnimationFrame(raf);
  cancelAnimationFrame(battleRaf);
  advanceAfterBattle = null;
  exitArmed = false;
  hostInputLocked = false;
  guestLocalExpired = false;
  pendingGuestAnswer = null;
}

function clearAllAsync() {
  clearMatchAsync();
  clearTimeout(previewTimer);
}

function closeOnlineSession(notifyPeer = false, reason: 'exit' | 'title' = 'title') {
  const client = onlineClient;
  onlineClient = null;
  onlineRole = null;
  onlineRoomCode = '';
  lobbyLocalReady = false;
  lobbyPeerReady = false;
  rematchLocalReady = false;
  rematchPeerReady = false;
  peerLeftResult = false;
  disconnectMessage = '';
  if (client) client.close(notifyPeer, reason);
}

function clearInviteQueryParam() {
  try {
    const url = new URL(location.href);
    if (!url.searchParams.has('room')) return;
    url.searchParams.delete('room');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch {
    // Ignore history restrictions
  }
}

function sendOnline(msg: DuelWireMessage) {
  if (mode !== 'online' || !onlineClient?.connected) return;
  onlineClient.trySend(msg);
}

function previewAppliedState(state: MatchState, result: BattleResult): MatchState {
  const temp = new MatchEngine();
  temp.state = cloneMatchState(state);
  temp.apply(result);
  return cloneMatchState(temp.state);
}

function roundLabel(round: number) {
  if (round === 3) return tr('Final round', '最終戦', 'Ronda final', '决胜局', '결승전');
  return tr(`Round ${round}`, `第${round}回戦`, `Ronda ${round}`, `第${round}回合`, `라운드 ${round}`);
}

function startCpuMatch() {
  playSe('click');
  closeOnlineSession(false);
  mode = 'cpu';
  lobbyOpen = false;
  study.reset();
  clearAllAsync();
  prepareDuel();
  match.reset();
  stats = { player: emptyStats(), cpu: emptyStats() };
  rng = new SeededRandom(Date.now());
  deck = new QuestionDeck(QUESTIONS_BY_LEVEL[selectedLevel], rng);
  lastBattle = null;
  suddenDeath = false;
  remoteFirstCorrectBy = null;
  startRound();
}

function startOnlineMatch() {
  if (!isOnlineHost()) return;
  study.reset();
  clearAllAsync();
  prepareDuel();
  match.reset();
  stats = { player: emptyStats(), cpu: emptyStats() };
  rng = new SeededRandom(Date.now());
  deck = new QuestionDeck(QUESTIONS_BY_LEVEL[selectedLevel], rng);
  lastBattle = null;
  suddenDeath = false;
  remoteFirstCorrectBy = null;
  disconnectMessage = '';
  rematchLocalReady = false;
  rematchPeerReady = false;
  peerLeftResult = false;
  lobbyOpen = false;
  lobbyBusy = false;
  sendOnline({
    type: 'match-start',
    payload: {
      level: selectedLevel,
      matchState: cloneMatchState(match.state),
      stats: cloneStatsRecord(stats),
    },
  });
  startRound();
}

function startRound() {
  if (!isAuthoritative()) return;
  phase = 'INTRO';
  roundRemainingMs = C.roundTimeMs;
  roundExpired = false;
  suddenDeath = false;
  remoteFirstCorrectBy = null;
  message = roundLabel(match.state.round);
  if (isOnlineHost()) {
    sendOnline({
      type: 'round-intro',
      payload: {
        round: match.state.round,
        matchState: cloneMatchState(match.state),
        roundRemainingMs,
        suddenDeath: false,
        reason: 'round',
      },
    });
  }
  render();
  timer = window.setTimeout(() => { queueQuestion(); }, C.animationMs.betweenRounds);
}

function queueQuestion() {
  if (!isAuthoritative()) return;
  if (match.state.finished) return showResult();
  if (roundExpired) return finishRoundByTime();
  phase = 'WAIT';
  question = null;
  answers = {};
  cpuPlan = null;
  advanceAfterBattle = null;
  remoteFirstCorrectBy = null;
  hostInputLocked = false;
  pendingGuestAnswer = null;
  message = tr('Ready…', '見合い…', 'Prepárate…', '准备…', '준비…');
  if (isOnlineHost()) {
    sendOnline({
      type: 'wait',
      payload: {
        matchState: cloneMatchState(match.state),
        roundRemainingMs,
        suddenDeath,
      },
    });
  }
  render();
  const wait = C.preQuestionMinMs + rng.next() * (C.preQuestionMaxMs - C.preQuestionMinMs);
  timer = window.setTimeout(beginQuestion, wait);
}

function beginQuestion() {
  if (!isAuthoritative()) return;
  if (!suddenDeath && roundRemainingMs <= 0) {
    roundExpired = true;
    finishRoundByTime();
    return;
  }
  token++;
  const currentToken = token;
  const nextQuestion = deck.next();
  const bonus = readingBonusMs(nextQuestion);
  const rankGrace = Math.min(900, Math.round(bonus * 0.45));

  const revealLocalQuestion = () => {
    if (token !== currentToken || (mode === 'online' && disconnectMessage)) return;
    phase = 'QUESTION';
    question = nextQuestion;
    answers = {};
    cpuPlan = null;
    hostInputLocked = false;
    remoteFirstCorrectBy = null;
    message = suddenDeath
      ? tr('First correct wins!', '先に正解で★', '¡Gana el primero en acertar!', '先答对者获胜！', '먼저 맞히면 승리!')
      : tr('Answer first to attack!', '先に正解して攻撃！', '¡Acierta primero para atacar!', '先答对，先攻击！', '먼저 맞혀 공격하세요!');
    questionStarted = performance.now();
    lastTickAt = questionStarted;
    questionDeadline = questionStarted + C.firstAnswerMs + bonus;
    resolveDeadline = questionDeadline;
    if (mode === 'cpu') planCpu(currentToken);
    render();
    tick();
    // Flush any guest answer that arrived during the tiny half-RTT sync window
    if (pendingGuestAnswer && pendingGuestAnswer.token === currentToken) {
      const buffered = pendingGuestAnswer;
      pendingGuestAnswer = null;
      handleGuestAnswer(buffered);
    }
  };

  if (isOnlineHost()) {
    sendOnline({
      type: 'question',
      payload: {
        token: currentToken,
        question: nextQuestion,
        roundRemainingMs,
        suddenDeath,
        firstAnswerMs: C.firstAnswerMs,
        readingBonusMs: bonus,
        rankGraceMs: rankGrace,
      },
    });
    const halfRtt = Math.min(200, Math.round((onlineClient?.roundTripMs ?? 0) / 2));
    if (halfRtt >= 10) {
      revealTimer = window.setTimeout(revealLocalQuestion, halfRtt);
      return;
    }
  }
  revealLocalQuestion();
}

function planCpu(currentToken: number) {
  const roll = rng.next();
  if (roll < CPU_CONFIG.noAnswerRate) {
    cpuPlan = { willAnswer: false, choiceId: '' };
    return;
  }
  const correct = roll < CPU_CONFIG.noAnswerRate + CPU_CONFIG.accuracy;
  const delay = CPU_CONFIG.minAnswerMs + rng.next() * (CPU_CONFIG.maxAnswerMs - CPU_CONFIG.minAnswerMs) + readingBonusMs(question!) * 0.5;
  const id = correct ? question!.correctChoiceId : question!.choices.find((c) => c.id !== question!.correctChoiceId)!.id;
  cpuPlan = { willAnswer: true, choiceId: id };
  cpuTimer = window.setTimeout(() => currentToken === token && submitAnswer('cpu', id), delay);
}

function submitLocalChoice(choiceId: string) {
  if (isLocalInputLocked() || !question) return;
  const slot = localSlot();
  if (isOnlineGuest()) {
    const now = performance.now();
    const elapsedMs = Math.max(0, Math.round(now - questionStarted));
    const correct = choiceId === question.correctChoiceId;
    study.add(question, choiceId);
    playSe(correct ? 'correct' : 'hit');
    answers[slot] = { playerId: slot, atMs: now, correct, choiceId };
    sendOnline({
      type: 'answer',
      payload: { token, choiceId, elapsedMs },
    });
    render();
    return;
  }
  submitAnswer(slot, choiceId);
}

function handleGuestAnswer(payload: { token: number; choiceId: string; elapsedMs: number }) {
  if (!isOnlineHost() || payload.token !== token) return;
  if (phase === 'WAIT') {
    pendingGuestAnswer = payload;
    return;
  }
  if (phase !== 'QUESTION' || !question || answers.cpu) return;
  const now = performance.now();
  const hostElapsed = Math.max(0, now - questionStarted);
  const maxWindow = Math.max(0, resolveDeadline - questionStarted);
  const fairElapsed = clampGuestElapsedMs(payload.elapsedMs, hostElapsed, onlineClient?.roundTripMs ?? 0, maxWindow);
  const atMs = questionStarted + fairElapsed;
  // Reject answers that are outside the allowed window even after latency compensation
  if (atMs > resolveDeadline + 50) return;
  submitAnswer('cpu', payload.choiceId, atMs);
}

function resolveOnlineSuddenDeath(currentToken: number) {
  if (phase !== 'QUESTION' || token !== currentToken || !suddenDeath) return;
  const p = answers.player;
  const c = answers.cpu;
  const pOk = Boolean(p?.correct);
  const cOk = Boolean(c?.correct);
  if (!pOk && !cOk) {
    finishQuestion();
    return;
  }
  if (pOk && cOk && Math.abs(p!.atMs - c!.atMs) <= C.exactTieMs) {
    finishQuestion();
    return;
  }
  const winner: PlayerId = pOk && (!cOk || p!.atMs < c!.atMs) ? 'player' : 'cpu';
  completeSuddenDeathWin(winner);
}

function completeSuddenDeathWin(winner: PlayerId) {
  clearMatchAsync();
  playSe('land');
  match.winSuddenDeath(winner);
  message = `${fighterNames[winner]} ★`;
  phase = 'ROUND_END';
  if (isOnlineHost()) {
    sendOnline({
      type: 'round-end',
      payload: {
        winner,
        reason: 'sudden-death',
        matchState: cloneMatchState(match.state),
        stats: cloneStatsRecord(stats),
      },
    });
  }
  render();
  timer = window.setTimeout(() => (match.state.finished ? showResult() : startRound()), C.animationMs.betweenRounds);
}

function submitAnswer(playerId: PlayerId, choiceId: string, overrideAtMs?: number) {
  if (phase !== 'QUESTION' || !question || answers[playerId]) return;
  const now = performance.now();
  const atMs = overrideAtMs ?? now;
  if (overrideAtMs === undefined && now > resolveDeadline) return;
  const correct = choiceId === question.correctChoiceId;
  if (playerId === localSlot()) {
    study.add(question, choiceId);
    playSe(correct ? 'correct' : 'hit');
  }
  answers[playerId] = { playerId, atMs, correct, choiceId };
  const s = stats[playerId];
  if (correct) {
    s.correct++;
    s.times.push(Math.max(0, atMs - questionStarted));
  } else {
    s.wrong++;
  }

  if (suddenDeath && correct) {
    if (mode === 'cpu') {
      completeSuddenDeathWin(playerId);
      return;
    }
    // Online sudden death: give a brief RTT grace window if Host answered first so a faster in-flight Guest answer still wins fairly.
    if (answers.player && answers.cpu) {
      resolveOnlineSuddenDeath(token);
      return;
    }
    if (playerId === 'cpu') {
      completeSuddenDeathWin('cpu');
      return;
    }
    const currentToken = token;
    const graceMs = Math.min(250, Math.max(80, Math.round(onlineClient?.roundTripMs ?? 0) + 50));
    hostInputLocked = true;
    cancelAnimationFrame(raf);
    clearTimeout(guestGraceTimer);
    clearTimeout(suddenDeathTimer);
    suddenDeathTimer = window.setTimeout(() => resolveOnlineSuddenDeath(currentToken), graceMs);
    render();
    return;
  }

  const rivalAnswer = answers[other(playerId)];
  const willFinishNow = Boolean((answers.player && answers.cpu) || (correct && rivalAnswer && !rivalAnswer.correct));

  const openedDefense = correct && resolveDeadline === questionDeadline;
  if (openedDefense) {
    resolveDeadline = atMs + C.defenseWindowMs;
    remoteFirstCorrectBy = playerId;
    if (isOnlineHost() && !willFinishNow) {
      sendOnline({
        type: 'rival-status',
        payload: {
          token,
          firstCorrectBy: playerId,
          defenseRemainingMs: Math.max(0, Math.round(resolveDeadline - performance.now())),
          roundRemainingMs,
        },
      });
    }
  }

  if (mode === 'cpu' && playerId === 'player' && !correct && !answers.cpu) {
    clearTimeout(cpuTimer);
    if (cpuPlan?.willAnswer) {
      const currentToken = token;
      const id = cpuPlan.choiceId;
      cpuTimer = window.setTimeout(() => currentToken === token && submitAnswer('cpu', id), 550);
    } else {
      resolveDeadline = Math.min(resolveDeadline, now + 550);
    }
  }

  if (willFinishNow) {
    clearTimeout(guestGraceTimer);
    finishQuestion();
  } else {
    render();
  }
}

function tick() {
  if (phase !== 'QUESTION') return;
  const now = performance.now();
  if (!suddenDeath) {
    roundRemainingMs = Math.max(0, roundRemainingMs - Math.min(100, Math.max(0, now - lastTickAt)));
    if (roundRemainingMs <= 0 && isAuthoritative()) roundExpired = true;
  }
  lastTickAt = now;
  if (now >= resolveDeadline) {
    renderTimer(resolveDeadline);
    if (isOnlineGuest()) {
      if (!guestLocalExpired) {
        guestLocalExpired = true;
        render();
      }
      return;
    }
    if (isOnlineHost() && !answers.cpu) {
      if (!hostInputLocked) {
        hostInputLocked = true;
        render();
        const currentToken = token;
        const networkGraceMs = Math.min(250, Math.round((onlineClient?.roundTripMs ?? 0) / 2) + 80);
        guestGraceTimer = window.setTimeout(() => {
          if (phase === 'QUESTION' && token === currentToken) finishQuestion();
        }, networkGraceMs);
      }
      return;
    }
    finishQuestion();
    return;
  }
  renderTimer(now);
  raf = requestAnimationFrame(tick);
}

function finishQuestion() {
  if (!isAuthoritative() || phase !== 'QUESTION' || !question) return;
  if (!answers[localSlot()]) study.add(question);
  clearTimeout(cpuTimer);
  clearTimeout(guestGraceTimer);
  clearTimeout(suddenDeathTimer);
  cancelAnimationFrame(raf);
  for (const id of ['player', 'cpu'] as const) {
    if (!answers[id]) stats[id].unanswered++;
  }

  if (suddenDeath) {
    lastBattle = null;
    message = tr('Try again!', '仕切り直し！', '¡Otra vez!', '再来一次！', '다시 도전!');
    phase = 'BATTLE';
    if (isOnlineHost()) {
      sendOnline({
        type: 'sudden-death-miss',
        payload: { token, answers: { ...answers }, stats: cloneStatsRecord(stats) },
      });
    }
    render();
    timer = window.setTimeout(queueQuestion, C.animationMs.questionResult);
    return;
  }

  const rankGrace = Math.min(900, Math.round(readingBonusMs(question) * 0.45));
  const result = resolveBattle(match.state.fighters, answers, questionStarted + rankGrace);
  const matchStateBefore = cloneMatchState(match.state);
  const matchStateAfter = previewAppliedState(match.state, result);
  lastBattle = result;
  recordBattle(result);
  phase = 'BATTLE';
  battleStartedAt = performance.now();
  battleImpactVisible = false;
  message = result.attackerId ? `${fighterNames[result.attackerId]} · ⚔` : battleMessage(result);

  if (isOnlineHost()) {
    sendOnline({
      type: 'battle',
      payload: {
        token,
        result,
        answers: { ...answers },
        matchStateBefore,
        matchStateAfter,
        roundRemainingMs,
        suddenDeath,
        stats: cloneStatsRecord(stats),
      },
    });
  }

  if (!result.attackerId) {
    match.apply(result);
    battleImpactVisible = true;
  }
  render();

  if (result.attackerId) {
    battleImpactTimer = window.setTimeout(() => {
      if (phase !== 'BATTLE' || lastBattle !== result) return;
      match.apply(result);
      battleImpactVisible = true;
      message = battleMessage(result);
      playImpactSe(result);
      render();
    }, impactMs);
  }

  const delay = result.isKnockout ? C.animationMs.ko : C.animationMs.battle + C.animationMs.questionResult;
  const reviewTime = mode === 'online'
    ? ((!answers.player?.correct || !answers.cpu?.correct) ? 2600 : 0)
    : (answers.player?.correct ? 0 : 2500 + readingBonusMs(question) / 2);

  const proceed = () => {
    if (phase !== 'BATTLE' || lastBattle !== result) return;
    clearTimeout(timer);
    advanceAfterBattle = null;
    if (result.isKnockout) {
      const winner: PlayerId = result.hpAfter.player === 0 ? 'cpu' : 'player';
      phase = 'ROUND_END';
      message = `${fighterNames[winner]} ★`;
      if (isOnlineHost()) {
        sendOnline({
          type: 'round-end',
          payload: {
            winner,
            reason: 'ko',
            matchState: cloneMatchState(match.state),
            stats: cloneStatsRecord(stats),
          },
        });
      }
      render();
      timer = window.setTimeout(() => (match.state.finished ? showResult() : startRound()), C.animationMs.betweenRounds);
    } else {
      queueQuestion();
    }
  };
  advanceAfterBattle = mode === 'cpu' ? proceed : null;
  timer = window.setTimeout(proceed, Math.max(delay, reviewTime));
}

function playImpactSe(result: BattleResult) {
  if (result.isKnockout) playSe('land');
  else if (result.isSpecialCounter || result.defenseRank === 'DODGE' || result.defenseRank === 'JUST' || result.defenseRank === 'STRONG' || result.defenseRank === 'NORMAL') playSe('jump');
  else if (result.finalDamage > 0) playSe('hit');
}

function recordBattle(r: BattleResult) {
  if (!r.attackerId || !r.defenderId) return;
  stats[r.attackerId].attacks++;
  if (r.defenseRank && ['DODGE', 'JUST', 'STRONG', 'NORMAL'].includes(r.defenseRank)) stats[r.defenderId].guards++;
  if (r.defenseRank === 'DODGE') stats[r.defenderId].dodges++;
  if (r.isSpecialAttack) stats[r.attackerId].specials++;
  if (r.isSpecialCounter) stats[r.defenderId].counters++;
}

function battleMessage(r: BattleResult) {
  if (r.tie) return tr('Draw', '引き分け', 'Empate', '平局', '무승부');
  if (!r.attackerId) return tr('No hit', '仕切り直し', 'Sin ataque', '无人命中', '공격 없음');
  if (r.isSpecialCounter) return fighterNames[r.defenderId!] + ' · ' + tr('Counter', '必殺カウンター', 'Contraataque', '反击', '반격') + ' −' + r.counterDamage;
  const attack = r.isSpecialAttack ? tr('Special', '必殺技', 'Especial', '必杀技', '필살기') : r.attackRank + ' ⚔';
  return [fighterNames[r.attackerId], attack, r.defenseRank ? defenseLabel(r.defenseRank) : '', '−' + r.finalDamage].filter(Boolean).join(' · ');
}

function defenseLabel(rank: string) {
  const names: Record<string, string> = {
    JUST: tr('Perfect guard', 'ジャストガード', 'Bloqueo perfecto', '完美防御', '저스트 가드'),
    STRONG: tr('Strong guard', '強ガード', 'Bloqueo fuerte', '强防御', '강한 방어'),
    NORMAL: tr('Guard', '通常ガード', 'Bloqueo', '防御', '일반 방어'),
    DODGE: tr('Dodge', '完全回避', 'Esquiva', '闪避', '회피'),
    FAILED: tr('Missed guard', 'ガード失敗', 'Sin defensa', '防御失败', '방어 실패'),
    BREAK: tr('Guard break', 'ガードブレイク', 'Guardia rota', '破防', '가드 브레이크'),
  };
  return names[rank] ?? rank;
}

function finishRoundByTime() {
  if (!isAuthoritative()) return;
  const winner = match.timeUp();
  if (!winner) {
    suddenDeath = true;
    roundExpired = false;
    message = tr('Sudden death', 'サドンデス', 'Desempate', '加赛', '연장전');
    phase = 'INTRO';
    if (isOnlineHost()) {
      sendOnline({
        type: 'round-intro',
        payload: {
          round: match.state.round,
          matchState: cloneMatchState(match.state),
          roundRemainingMs: 0,
          suddenDeath: true,
          reason: 'sudden-death',
        },
      });
    }
    render();
    timer = window.setTimeout(queueQuestion, C.animationMs.betweenRounds);
    return;
  }
  message = `${labels.timeUp()} · ${fighterNames[winner]} ★`;
  phase = 'ROUND_END';
  if (isOnlineHost()) {
    sendOnline({
      type: 'round-end',
      payload: {
        winner,
        reason: 'time-up',
        matchState: cloneMatchState(match.state),
        stats: cloneStatsRecord(stats),
      },
    });
  }
  render();
  timer = window.setTimeout(() => (match.state.finished ? showResult() : startRound()), C.animationMs.betweenRounds);
}

function showResult() {
  clearMatchAsync();
  phase = 'RESULT';
  rematchLocalReady = false;
  rematchPeerReady = false;
  if (isOnlineHost()) {
    sendOnline({
      type: 'match-end',
      payload: {
        matchState: cloneMatchState(match.state),
        stats: cloneStatsRecord(stats),
      },
    });
  }
  render();
}

// Guest & peer message handler
function handleOnlineMessage(msg: DuelWireMessage) {
  if (mode !== 'online') return;
  if (msg.type === 'leave') {
    handlePeerDisconnected(true);
    return;
  }
  if (msg.type === 'lobby-ready') {
    if (msg.payload.level && isOnlineGuest()) {
      selectedLevel = msg.payload.level;
    }
    lobbyPeerReady = Boolean(msg.payload.ready);
    if (phase === 'TITLE' && lobbyOpen && lobbyView === 'ready') {
      if (lobbyLocalReady && lobbyPeerReady && isOnlineHost()) {
        startOnlineMatch();
        return;
      }
      render();
    }
    return;
  }
  if (msg.type === 'rematch-ready') {
    rematchPeerReady = Boolean(msg.payload.ready);
    if (phase === 'RESULT') {
      if (rematchLocalReady && rematchPeerReady && isOnlineHost()) {
        startOnlineMatch();
        return;
      }
      renderResult();
    }
    return;
  }
  if (msg.type === 'answer' && isOnlineHost()) {
    handleGuestAnswer(msg.payload);
    return;
  }
  if (!isOnlineGuest()) return;

  switch (msg.type) {
    case 'match-start': {
      clearAllAsync();
      prepareDuel();
      study.reset();
      selectedLevel = msg.payload.level;
      match.state = cloneMatchState(msg.payload.matchState);
      stats = cloneStatsRecord(msg.payload.stats);
      lastBattle = null;
      suddenDeath = false;
      remoteFirstCorrectBy = null;
      disconnectMessage = '';
      rematchLocalReady = false;
      rematchPeerReady = false;
      peerLeftResult = false;
      lobbyOpen = false;
      lobbyBusy = false;
      phase = 'INTRO';
      message = roundLabel(match.state.round);
      render();
      break;
    }
    case 'round-intro': {
      clearMatchAsync();
      match.state = cloneMatchState(msg.payload.matchState);
      roundRemainingMs = msg.payload.roundRemainingMs;
      suddenDeath = msg.payload.suddenDeath;
      remoteFirstCorrectBy = null;
      phase = 'INTRO';
      message = msg.payload.reason === 'sudden-death'
        ? tr('Sudden death', 'サドンデス', 'Desempate', '加赛', '연장전')
        : roundLabel(msg.payload.round);
      render();
      break;
    }
    case 'wait': {
      clearMatchAsync();
      match.state = cloneMatchState(msg.payload.matchState);
      roundRemainingMs = msg.payload.roundRemainingMs;
      suddenDeath = msg.payload.suddenDeath;
      question = null;
      answers = {};
      remoteFirstCorrectBy = null;
      phase = 'WAIT';
      message = tr('Ready…', '見合い…', 'Prepárate…', '准备…', '준비…');
      render();
      break;
    }
    case 'question': {
      clearMatchAsync();
      token = msg.payload.token;
      question = msg.payload.question;
      answers = {};
      remoteFirstCorrectBy = null;
      roundRemainingMs = msg.payload.roundRemainingMs;
      suddenDeath = msg.payload.suddenDeath;
      guestLocalExpired = false;
      phase = 'QUESTION';
      message = suddenDeath
        ? tr('First correct wins!', '先に正解で★', '¡Gana el primero en acertar!', '先答对者获胜！', '먼저 맞히면 승리!')
        : tr('Answer first to attack!', '先に正解して攻撃！', '¡Acierta primero para atacar!', '先答对，先攻击！', '먼저 맞혀 공격하세요!');
      questionStarted = performance.now();
      lastTickAt = questionStarted;
      questionDeadline = questionStarted + msg.payload.firstAnswerMs + msg.payload.readingBonusMs;
      resolveDeadline = questionDeadline;
      render();
      tick();
      break;
    }
    case 'rival-status': {
      if (phase !== 'QUESTION' || msg.payload.token !== token) return;
      remoteFirstCorrectBy = msg.payload.firstCorrectBy;
      roundRemainingMs = msg.payload.roundRemainingMs;
      const halfRtt = Math.min(200, Math.round((onlineClient?.roundTripMs ?? 0) / 2));
      resolveDeadline = performance.now() + Math.max(0, msg.payload.defenseRemainingMs - halfRtt);
      render();
      break;
    }
    case 'sudden-death-miss': {
      if (question && !answers.cpu) study.add(question);
      clearMatchAsync();
      answers = { ...msg.payload.answers };
      stats = cloneStatsRecord(msg.payload.stats);
      lastBattle = null;
      message = tr('Try again!', '仕切り直し！', '¡Otra vez!', '再来一次！', '다시 도전!');
      phase = 'BATTLE';
      render();
      break;
    }
    case 'battle': {
      if (question && !answers.cpu) study.add(question);
      clearMatchAsync();
      const result = msg.payload.result;
      answers = { ...msg.payload.answers };
      stats = cloneStatsRecord(msg.payload.stats);
      roundRemainingMs = msg.payload.roundRemainingMs;
      suddenDeath = msg.payload.suddenDeath;
      match.state = cloneMatchState(msg.payload.matchStateBefore);
      lastBattle = result;
      phase = 'BATTLE';
      battleStartedAt = performance.now();
      battleImpactVisible = false;
      message = result.attackerId ? `${fighterNames[result.attackerId]} · ⚔` : battleMessage(result);
      if (!result.attackerId) {
        match.state = cloneMatchState(msg.payload.matchStateAfter);
        battleImpactVisible = true;
      }
      render();
      if (result.attackerId) {
        const stateAfter = cloneMatchState(msg.payload.matchStateAfter);
        battleImpactTimer = window.setTimeout(() => {
          if (phase !== 'BATTLE' || lastBattle !== result) return;
          match.state = stateAfter;
          battleImpactVisible = true;
          message = battleMessage(result);
          playImpactSe(result);
          render();
        }, impactMs);
      }
      break;
    }
    case 'round-end': {
      clearMatchAsync();
      match.state = cloneMatchState(msg.payload.matchState);
      stats = cloneStatsRecord(msg.payload.stats);
      phase = 'ROUND_END';
      if (msg.payload.reason === 'sudden-death') playSe('land');
      message = msg.payload.reason === 'time-up'
        ? `${labels.timeUp()} · ${fighterNames[msg.payload.winner]} ★`
        : `${fighterNames[msg.payload.winner]} ★`;
      render();
      break;
    }
    case 'match-end': {
      clearMatchAsync();
      match.state = cloneMatchState(msg.payload.matchState);
      stats = cloneStatsRecord(msg.payload.stats);
      phase = 'RESULT';
      rematchLocalReady = false;
      rematchPeerReady = false;
      render();
      break;
    }
  }
}

function handlePeerDisconnected(gracefulLeave: boolean) {
  if (mode !== 'online') return;
  if (phase === 'RESULT') {
    peerLeftResult = true;
    rematchPeerReady = false;
    rematchLocalReady = false;
    onlineClient?.close(false);
    onlineClient = null;
    renderResult();
    return;
  }
  if (phase === 'TITLE') {
    if (lobbyOpen && (lobbyBusy || lobbyView === 'ready')) {
      lobbyBusy = false;
      lobbyLocalReady = false;
      lobbyPeerReady = false;
      lobbyView = 'choose';
      lobbyStatusError = true;
      lobbyStatus = gracefulLeave
        ? tr('Your friend left the room.', '友達が部屋を閉じました。', 'Tu amigo cerró la sala.', '朋友关闭了房间。', '친구가 방을 나갔습니다.')
        : tr('Connection lost. Please try again.', '接続が切れました。もう一度お試しください。', 'Se perdió la conexión. Inténtalo de nuevo.', '连接已断开，请重试。', '연결이 끊겼습니다. 다시 시도해 주세요.');
      onlineClient?.close(false);
      onlineClient = null;
      onlineRole = null;
      onlineRoomCode = '';
      render();
    }
    return;
  }
  clearMatchAsync();
  onlineClient?.close(false);
  onlineClient = null;
  disconnectMessage = gracefulLeave
    ? tr('Your rival left the match.', '相手が対戦を終了しました。', 'Tu rival abandonó el duelo.', '对手退出了对战。', '상대가 대전을 종료했습니다.')
    : tr('Connection to your rival was lost.', '相手との通信が切断されました。', 'Se perdió la conexión con tu rival.', '与对手的连接已断开。', '상대와의 연결이 끊겼습니다.');
  render();
}

function openOnlineLobby(prefillCode = '') {
  playSe('click');
  closeOnlineSession(false);
  mode = 'online';
  lobbyOpen = true;
  lobbyBusy = false;
  lobbyStatusError = false;
  lobbyCopyNote = '';
  lobbyStatus = '';
  if (prefillCode) {
    lobbyInputCode = sanitizeRoomCode(prefillCode);
    lobbyView = 'invite-landing';
  } else {
    lobbyInputCode = '';
    lobbyView = 'choose';
  }
  render();
}

function closeOnlineLobby() {
  playSe('click');
  const shouldNotify = Boolean(onlineClient?.connected);
  closeOnlineSession(shouldNotify, 'title');
  clearInviteQueryParam();
  mode = 'cpu';
  lobbyOpen = false;
  lobbyView = 'choose';
  lobbyBusy = false;
  lobbyStatus = '';
  lobbyStatusError = false;
  lobbyCopyNote = '';
  render();
}

function setupOnlineClient(): DuelOnlineClient {
  closeOnlineSession(false);
  const client = new DuelOnlineClient(resolveSignalingUrl());
  onlineClient = client;
  client.onMessage(handleOnlineMessage);
  client.onClose(() => {
    if (onlineClient === client) {
      handlePeerDisconnected(false);
    }
  });
  return client;
}

function localizeOnlineError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/cancelled/i.test(raw)) return '';
  if (/invalid room code/i.test(raw)) {
    return tr('Enter the room number from your friend.', '友達からもらった番号を入力してください。', 'Introduce el código de tu amigo.', '请输入朋友发来的房间号。', '친구에게 받은 방 번호를 입력하세요.');
  }
  if (/404|not found|expired/i.test(raw)) {
    return tr('Room not found or expired. Ask for a new invite.', '部屋が見つからないか期限切れです。もう一度招待してもらってください。', 'Sala no encontrada o expirada. Pide una nueva invitación.', '房间不存在或已过期，请让朋友重新邀请。', '방을 찾을 수 없거나 만료되었습니다. 다시 초대받아 주세요.');
  }
  if (/full|409/i.test(raw)) {
    return tr('This room is already full.', 'この部屋はすでに満員です。', 'Esta sala ya está llena.', '该房间已满。', '이 방은 이미 가득 찼습니다.');
  }
  if (/timed out/i.test(raw)) {
    return tr('Connection timed out. Please try again.', '接続がタイムアウトしました。もう一度お試しください。', 'Tiempo de espera agotado. Inténtalo otra vez.', '连接超时，请重试。', '연결 시간이 초과되었습니다. 다시 시도해 주세요.');
  }
  return tr(
    'Could not connect. Please try again.',
    '接続できませんでした。もう一度お試しください。',
    'No se pudo conectar. Inténtalo de nuevo.',
    '无法连接，请重试。',
    '연결할 수 없습니다. 다시 시도해 주세요.',
  );
}

function enterReadyScreen(details: { role: DuelRole; roomCode: string }) {
  onlineRole = details.role;
  onlineRoomCode = details.roomCode;
  lobbyBusy = false;
  lobbyView = 'ready';
  lobbyLocalReady = false;
  lobbyPeerReady = false;
  lobbyStatus = '';
  lobbyStatusError = false;
  clearInviteQueryParam();
  if (details.role === 'host') {
    sendOnline({ type: 'lobby-ready', payload: { ready: false, level: selectedLevel } });
  }
  render();
}

function toggleLobbyReady() {
  if (mode !== 'online' || !onlineClient?.connected || lobbyView !== 'ready') return;
  playSe('click');
  lobbyLocalReady = !lobbyLocalReady;
  sendOnline({
    type: 'lobby-ready',
    payload: {
      ready: lobbyLocalReady,
      ...(isOnlineHost() ? { level: selectedLevel } : {}),
    },
  });
  if (lobbyLocalReady && lobbyPeerReady && isOnlineHost()) {
    startOnlineMatch();
    return;
  }
  render();
}

async function createOnlineRoom() {
  if (lobbyBusy) return;
  playSe('click');
  const client = setupOnlineClient();
  mode = 'online';
  onlineRole = 'host';
  lobbyView = 'host-wait';
  lobbyBusy = true;
  lobbyStatusError = false;
  lobbyCopyNote = '';
  lobbyStatus = tr('Creating room…', '部屋を用意しています…', 'Creando sala…', '正在准备房间…', '방 만드는 중…');
  render();
  try {
    const details = await client.createRoom((credentials) => {
      if (onlineClient !== client) return;
      onlineRoomCode = credentials.roomCode;
      lobbyStatus = tr(
        'Waiting for your friend to join…',
        '友達の参加を待っています…',
        'Esperando a tu amigo…',
        '正在等待朋友加入…',
        '친구의 참가를 기다리는 중…',
      );
      render();
    });
    if (onlineClient !== client) return;
    enterReadyScreen(details);
  } catch (error) {
    if (onlineClient !== client) return;
    const text = localizeOnlineError(error);
    closeOnlineSession(false);
    mode = 'online';
    lobbyBusy = false;
    lobbyView = 'choose';
    if (text) {
      lobbyStatusError = true;
      lobbyStatus = text;
    }
    render();
  }
}

async function joinOnlineRoom() {
  if (lobbyBusy) return;
  const code = sanitizeRoomCode(lobbyInputCode);
  lobbyInputCode = code;
  if (!isValidRoomCode(code)) {
    playSe('hit');
    lobbyStatusError = true;
    lobbyStatus = tr('Enter the room number from your friend.', '友達からもらった番号を入力してください。', 'Introduce el código de tu amigo.', '请输入朋友发来的房间号。', '친구에게 받은 방 번호를 입력하세요.');
    render();
    return;
  }
  playSe('click');
  const returnView: LobbyView = lobbyView === 'invite-landing' ? 'invite-landing' : 'join-code';
  const client = setupOnlineClient();
  mode = 'online';
  onlineRole = 'guest';
  lobbyBusy = true;
  lobbyStatusError = false;
  lobbyCopyNote = '';
  lobbyStatus = tr('Connecting to your friend…', '友達の部屋に接続しています…', 'Conectando con tu amigo…', '正在连接朋友的房间…', '친구의 방에 연결하는 중…');
  render();
  try {
    const details = await client.joinRoom(code, () => {
      if (onlineClient !== client) return;
      lobbyStatus = tr('Room found! Waiting for your friend…', '部屋が見つかりました！友達を待っています…', '¡Sala encontrada! Esperando a tu amigo…', '已找到房间！正在等待朋友…', '방을 찾았습니다! 친구를 기다리는 중…');
      render();
    });
    if (onlineClient !== client) return;
    enterReadyScreen(details);
  } catch (error) {
    if (onlineClient !== client) return;
    const text = localizeOnlineError(error);
    closeOnlineSession(false);
    mode = 'online';
    lobbyBusy = false;
    lobbyView = returnView;
    if (text) {
      lobbyStatusError = true;
      lobbyStatus = text;
    }
    render();
  }
}

async function copyTextWithFeedback(text: string, successLabel: string) {
  playSe('click');
  try {
    await navigator.clipboard.writeText(text);
    lobbyCopyNote = successLabel;
  } catch {
    lobbyCopyNote = text;
  }
  const note = document.querySelector<HTMLElement>('#lobby-copy-note');
  if (note) note.textContent = lobbyCopyNote;
}

async function shareInviteLink() {
  const url = buildInviteUrl(onlineRoomCode);
  if (!url) return;
  const formatted = formatRoomCode(onlineRoomCode);
  const shareText = tr(
    `Let's duel in One Question, One Kill! (${selectedLevel}) Room: ${formatted}`,
    `「一問一殺」で対戦しよう！（${selectedLevel}）番号：${formatted}`,
    `¡Duelo de japonés conmigo! (${selectedLevel}) Código: ${formatted}`,
    `来玩《一问一杀》双人对战！（${selectedLevel}）房间号：${formatted}`,
    `일문일살 2인 대전 같이 해요! (${selectedLevel}) 방 번호: ${formatted}`,
  );
  if (navigator.share) {
    playSe('click');
    try {
      await navigator.share({ title: document.title, text: shareText, url });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  await copyTextWithFeedback(url, tr('Invite link copied! Send it to your friend.', '招待リンクをコピーしました！友達に送ってください。', '¡Enlace copiado! Envíalo a tu amigo.', '邀请链接已复制！发给朋友吧。', '초대 링크가 복사되었습니다! 친구에게 보내세요.'));
}

function toggleRematchReady() {
  if (mode !== 'online' || peerLeftResult || !onlineClient?.connected) return;
  playSe('click');
  rematchLocalReady = !rematchLocalReady;
  sendOnline({ type: 'rematch-ready', payload: { ready: rematchLocalReady } });
  if (rematchLocalReady && rematchPeerReady && isOnlineHost()) {
    startOnlineMatch();
    return;
  }
  renderResult();
}

function shields(id: PlayerId) {
  const count = match.state.fighters[id].shield;
  const full = count >= C.maxShield;
  return `<div class="shields ${full ? 'full' : ''}" aria-label="盾 ${count}/${C.maxShield}">${Array.from({ length: C.maxShield }, (_, i) => `<i class="${i < count ? 'on' : ''}">◆</i>`).join('')}${full ? `<em class="shield-ready">${tr('MAX!', '必殺!', '¡MAX!', '满!', 'MAX!')}</em>` : ''}</div>`;
}

function firstCorrectSlot(): PlayerId | null {
  if (remoteFirstCorrectBy) return remoteFirstCorrectBy;
  const first = Object.values(answers)
    .filter((answer): answer is Answer => Boolean(answer?.correct))
    .sort((a, b) => a.atMs - b.atMs)[0];
  return first?.playerId ?? null;
}

function questionMessage() {
  if (isOnlineGuest() && guestLocalExpired) {
    return tr('Resolving…', '判定中…', 'Resolviendo…', '判定中…', '판정 중…');
  }
  const first = firstCorrectSlot();
  if (!first) return message;
  return first === localSlot()
    ? tr('First hit! Waiting for guard…', '先制！ 相手の防御待ち', '¡Atacas! Espera la defensa…', '先攻！等待防御…', '선제공격! 방어 대기 중')
    : tr('Answer now to block!', '今すぐ正解してガード！', '¡Responde para bloquear!', '马上答对来防御！', '지금 맞혀서 방어하세요!');
}

function fighterMotion(id: PlayerId): FighterMotion {
  if (phase !== 'BATTLE' || !lastBattle?.attackerId) return 'battle-ready';
  const result = lastBattle;
  if (result.isSpecialCounter) return id === result.defenderId ? 'special' : 'battle-ready';
  if (id === result.attackerId) return result.isSpecialAttack ? 'special' : 'attack';
  if (result.defenseRank === 'DODGE') return 'dodge';
  if (result.defenseRank && result.defenseRank !== 'FAILED' && result.defenseRank !== 'BREAK') return 'guard';
  return 'battle-ready';
}

function impactFeedback(id: PlayerId) {
  if (phase !== 'BATTLE' || !battleImpactVisible || !lastBattle) return '';
  const r = lastBattle;
  if (r.isSpecialCounter) return id === r.attackerId ? '−' + r.counterDamage : tr('Counter!', '必殺カウンター！', '¡Contraataque!', '反击！', '반격!');
  if (id !== r.defenderId) return '';
  const guard = r.defenseRank ? defenseLabel(r.defenseRank) : '';
  return [guard, r.finalDamage ? '−' + r.finalDamage : ''].filter(Boolean).join(' · ');
}

function guardEffect(id: PlayerId) {
  if (phase !== 'BATTLE' || !battleImpactVisible || lastBattle?.defenderId !== id) return '';
  const rank = lastBattle.defenseRank;
  if (!rank || rank === 'FAILED' || rank === 'DODGE') return '';
  return rank === 'BREAK' ? 'shield-break' : 'shield-block';
}

function fighterDisplayName(id: PlayerId) {
  if (mode !== 'online') return fighterNames[id];
  const tag = id === 'player' ? 'P1' : 'P2';
  const you = id === localSlot() ? `<em class="you-badge">${tr('YOU', 'あなた', 'TÚ', '你', '나')}</em>` : '';
  return `${tag} ${fighterNames[id]}${you}`;
}

function fighter(id: PlayerId) {
  const f = match.state.fighters[id];
  const hpTone = f.hp <= 25 ? 'danger' : f.hp <= 50 ? 'tired' : '';
  const knockedOut = f.hp <= 0;
  const counterHit = phase === 'BATTLE' && battleImpactVisible && lastBattle?.isSpecialCounter && lastBattle.attackerId === id;
  const normalHit = phase === 'BATTLE' && battleImpactVisible && lastBattle?.defenderId === id && !lastBattle?.isSpecialCounter && lastBattle.finalDamage > 0;
  const initiating = phase === 'QUESTION' && firstCorrectSlot() === id;
  const localClass = mode === 'online' && id === localSlot() ? 'is-local' : '';
  return `<section class="fighter ${id} ${localClass} ${guardEffect(id)} ${['attack', 'special'].includes(fighterMotion(id)) ? 'striking' : ''} ${hpTone} ${knockedOut ? 'ko' : ''} ${counterHit || normalHit ? 'hit' : ''} ${initiating ? 'initiating' : ''}"><div class="name"><b>${fighterDisplayName(id)}</b><span>${'●'.repeat(f.roundWins)}${'○'.repeat(C.roundsToWin - f.roundWins)}</span></div><div class="hp"><i style="width:${f.hp}%"></i><span>${f.hp}</span></div>${shields(id)}<canvas class="sprite" width="448" height="448" data-character="${id === 'player' ? 'amaterasu' : 'zora'}" data-motion="${fighterMotion(id)}" aria-label="${fighterNames[id]}"></canvas>${impactFeedback(id) ? `<b class="impact-feedback" aria-live="polite">${impactFeedback(id)}</b>` : ''}</section>`;
}

function specialSource() {
  return (['player', 'cpu'] as const).find((id) => fighterMotion(id) === 'special');
}

function difficultySelector(disabled = false) {
  return `<div class="difficulty-select" role="group" aria-label="${labels.level()}">${(['N5', 'N4', 'N3'] as const).map((level) => `<button type="button" class="difficulty-option ${selectedLevel === level ? 'active' : ''}" data-level="${level}" aria-pressed="${selectedLevel === level}" ${disabled ? 'disabled' : ''}>${level}</button>`).join('')}</div>`;
}

function bindDifficulty() {
  root.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((button) => {
    button.onclick = () => {
      if (button.disabled) return;
      playSe('click');
      selectedLevel = button.dataset.level as Level;
      render();
    };
  });
}

function returnToTitle(notifyPeer = true) {
  clearAllAsync();
  closeOnlineSession(notifyPeer, 'title');
  mode = 'cpu';
  lobbyOpen = false;
  phase = 'TITLE';
  render();
}

function handleExitClick() {
  if (exitArmed) {
    playSe('click');
    returnToTitle(true);
    return;
  }
  playSe('click');
  exitArmed = true;
  const btn = document.querySelector<HTMLButtonElement>('#home');
  if (btn) {
    btn.classList.add('armed');
    btn.textContent = labels.confirmExit();
  }
  clearTimeout(exitArmTimer);
  exitArmTimer = window.setTimeout(() => {
    exitArmed = false;
    const b = document.querySelector<HTMLButtonElement>('#home');
    if (b) {
      b.classList.remove('armed');
      b.textContent = '×';
    }
  }, 2800);
}

function onlineLobbyMarkup() {
  if (!lobbyOpen) return '';

  if (lobbyView === 'invite-landing') {
    const formatted = formatRoomCode(lobbyInputCode);
    return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
      <section class="lobby-card">
        <p class="eyebrow">${tr('FRIEND INVITE', '友達からの招待', 'INVITACIÓN', '好友邀请', '친구 초대')}</p>
        <h2 id="lobby-title">${tr('Join the duel?', '対戦に参加しますか？', '¿Unirte al duelo?', '加入好友对战？', '대전에 참가할까요?')}</h2>
        <div class="invite-pill"><span>${tr('Room', '部屋番号', 'Sala', '房间号', '방 번호')}</span><strong>${formatted}</strong></div>
        <button type="button" class="primary" id="join-room" ${lobbyBusy ? 'disabled' : ''}>${lobbyBusy ? tr('Connecting…', '接続中…', 'Conectando…', '连接中…', '연결 중…') : tr('Join duel', '対戦に参加する', 'Unirse al duelo', '加入对战', '대전 참가하기')}</button>
        ${lobbyStatus ? `<p class="lobby-status ${lobbyStatusError ? 'error' : ''}" role="status" aria-live="polite">${lobbyStatus}</p>` : ''}
        <button type="button" class="lobby-back" id="close-lobby">${tr('Back to title', 'タイトルへ', 'Volver al menú', '返回主菜单', '타이틀로')}</button>
      </section>
    </div>`;
  }

  if (lobbyView === 'host-wait') {
    const inviteUrl = onlineRoomCode ? buildInviteUrl(onlineRoomCode) : '';
    const qrSvg = inviteUrl ? renderQrSvg(inviteUrl, { label: tr('Invite QR code', '招待QRコード', 'Código QR de invitación', '邀请二维码', '초대 QR 코드') }) : '';
    return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
      <section class="lobby-card">
        <p class="eyebrow">${tr('INVITE A FRIEND', '友達を誘う', 'INVITAR A UN AMIGO', '邀请好友', '친구 초대')} · ${selectedLevel}</p>
        <h2 id="lobby-title">${tr('Send this invite', '友達に招待を送ろう', 'Envía esta invitación', '发送邀请给朋友', '친구에게 초대 보내기')}</h2>
        ${onlineRoomCode ? `
          <button type="button" class="primary share-primary" id="share-room-link">↗ ${tr('Send invite link', '招待リンクを送る', 'Enviar enlace', '发送邀请链接', '초대 링크 보내기')}</button>
          <p class="lobby-copy-note" id="lobby-copy-note" role="status">${lobbyCopyNote}</p>
          <div class="qr-box">
            <div class="qr-frame">${qrSvg}</div>
            <p class="qr-caption">${tr('Or scan with camera', '隣にいる友達はカメラで読み取り', 'O escanea con la cámara', '面对面可直接扫码加入', '옆에 있는 친구는 카메라로 스캔')}</p>
          </div>
          <div class="code-strip">
            <span>${tr('Room #', '番号', 'Código', '房间号', '번호')}</span>
            <strong class="room-code-inline">${formatRoomCode(onlineRoomCode)}</strong>
            <button type="button" class="lobby-mini-btn" id="copy-room-code">${labels.copy()}</button>
          </div>
        ` : ''}
        <p class="lobby-status ${lobbyStatusError ? 'error' : ''}" role="status" aria-live="polite">${lobbyStatus}</p>
        <button type="button" class="lobby-back" id="close-lobby">${tr('Cancel', 'キャンセル', 'Cancelar', '取消', '취소')}</button>
      </section>
    </div>`;
  }

  if (lobbyView === 'join-code') {
    return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
      <section class="lobby-card">
        <p class="eyebrow">${tr('JOIN WITH CODE', 'コードで参加', 'UNIRSE CON CÓDIGO', '输入房间号加入', '코드로 참가')}</p>
        <h2 id="lobby-title">${tr('Enter room number', '部屋番号を入力', 'Introduce el código', '输入房间号', '방 번호 입력')}</h2>
        <p class="lobby-hint">${tr('Type the code or paste the invite link.', '友達の画面の番号を入力（招待リンク貼り付けもOK）', 'Escribe el código o pega el enlace.', '输入朋友屏幕上的号码（也可粘贴邀请链接）', '친구의 방 번호를 입력하세요 (초대 링크 붙여넣기 가능)')}</p>
        <input id="room-code-input" class="code-big-input" type="text" maxlength="120" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="482 910" value="${lobbyInputCode}" ${lobbyBusy ? 'disabled' : ''}>
        <button type="button" class="primary" id="join-room" ${lobbyBusy ? 'disabled' : ''}>${lobbyBusy ? tr('Connecting…', '接続中…', 'Conectando…', '连接中…', '연결 중…') : tr('Join', '参加する', 'Unirse', '加入', '참가하기')}</button>
        ${lobbyStatus ? `<p class="lobby-status ${lobbyStatusError ? 'error' : ''}" role="status" aria-live="polite">${lobbyStatus}</p>` : ''}
        <button type="button" class="lobby-back" id="lobby-to-choose" ${lobbyBusy ? 'disabled' : ''}>${tr('Back', 'もどる', 'Volver', '返回', '뒤로')}</button>
      </section>
    </div>`;
  }

  if (lobbyView === 'ready') {
    const me = localSlot();
    const p1Ready = me === 'player' ? lobbyLocalReady : lobbyPeerReady;
    const p2Ready = me === 'cpu' ? lobbyLocalReady : lobbyPeerReady;
    const readyText = (ok: boolean) => ok
      ? tr('Ready ✓', '準備OK ✓', 'Listo ✓', '已准备 ✓', '준비 완료 ✓')
      : tr('Waiting…', '待機中…', 'Esperando…', '等待中…', '대기 중…');
    return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
      <section class="lobby-card">
        <p class="eyebrow">${tr('CONNECTED!', 'つながりました！', '¡CONECTADO!', '已连接！', '연결 완료!')} · ${selectedLevel}</p>
        <h2 id="lobby-title">${tr('Ready to duel?', '準備ができたらスタート！', '¿Listos para el duelo?', '准备好开始了吗？', '대전 준비 되셨나요?')}</h2>
        <div class="ready-roster">
          <div class="ready-slot ${me === 'player' ? 'me' : ''} ${p1Ready ? 'is-ready' : ''}">
            <strong>${fighterNames.player}${me === 'player' ? `<em class="you-badge">${tr('YOU', 'あなた', 'TÚ', '你', '나')}</em>` : ''}</strong>
            <span>${readyText(p1Ready)}</span>
          </div>
          <div class="ready-slot ${me === 'cpu' ? 'me' : ''} ${p2Ready ? 'is-ready' : ''}">
            <strong>${fighterNames.cpu}${me === 'cpu' ? `<em class="you-badge">${tr('YOU', 'あなた', 'TÚ', '你', '나')}</em>` : ''}</strong>
            <span>${readyText(p2Ready)}</span>
          </div>
        </div>
        <button type="button" class="primary ${lobbyLocalReady ? 'ready-armed' : ''}" id="lobby-ready-btn">${lobbyLocalReady ? tr('Waiting for friend… (Cancel)', '相手を待っています…（取消）', 'Esperando… (Cancelar)', '等待朋友…（取消）', '친구를 기다리는 중… (취소)') : tr('Ready!', '準備OK！', '¡Listo!', '准备好了！', '준비 완료!')}</button>
        <button type="button" class="lobby-back" id="close-lobby">${tr('Leave room', '部屋を出る', 'Salir de la sala', '离开房间', '방 나가기')}</button>
      </section>
    </div>`;
  }

  return `<div class="lobby-overlay" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
    <section class="lobby-card">
      <p class="eyebrow">${tr('PLAY WITH A FRIEND', '友達と2人対戦', 'JUGAR CON UN AMIGO', '好友双人对战', '친구와 2인 대전')}</p>
      <h2 id="lobby-title">${tr('How do you want to play?', 'どうやって遊びますか？', '¿Cómo quieres jugar?', '选择加入方式', '어떻게 시작할까요?')}</h2>
      <div class="lobby-choice-stack">
        <button type="button" class="lobby-choice primary-choice" id="create-room">
          <strong>${tr('Invite a friend', '友達を誘う', 'Invitar a un amigo', '邀请朋友', '친구 초대하기')}</strong>
          <span>${tr(`Create room (${selectedLevel}) · link or QR`, `部屋を作る（${selectedLevel}）・リンクやQRで共有`, `Crear sala (${selectedLevel}) · enlace o QR`, `创建房间（${selectedLevel}）· 链接或二维码`, `방 만들기 (${selectedLevel}) · 링크/QR 공유`)}</span>
        </button>
        <button type="button" class="lobby-choice" id="open-join-code">
          <strong>${tr('Join with code', 'コードで参加する', 'Unirse con código', '输入房间号加入', '코드로 참가하기')}</strong>
          <span>${tr('Enter the number from your friend', '友達からもらった番号を入力', 'Introduce el número de tu amigo', '输入朋友给的房间号', '친구에게 받은 방 번호 입력')}</span>
        </button>
      </div>
      ${lobbyStatus ? `<p class="lobby-status ${lobbyStatusError ? 'error' : ''}" role="status" aria-live="polite">${lobbyStatus}</p>` : ''}
      <button type="button" class="lobby-back" id="close-lobby">${tr('Back', 'もどる', 'Volver', '返回', '뒤로')}</button>
    </section>
  </div>`;
}

function bindLobby() {
  if (!lobbyOpen) return;
  const createBtn = document.querySelector<HTMLButtonElement>('#create-room');
  if (createBtn) createBtn.onclick = () => { void createOnlineRoom(); };
  const openJoinBtn = document.querySelector<HTMLButtonElement>('#open-join-code');
  if (openJoinBtn) {
    openJoinBtn.onclick = () => {
      playSe('click');
      lobbyView = 'join-code';
      lobbyStatus = '';
      lobbyStatusError = false;
      render();
      document.querySelector<HTMLInputElement>('#room-code-input')?.focus();
    };
  }
  const backToChooseBtn = document.querySelector<HTMLButtonElement>('#lobby-to-choose');
  if (backToChooseBtn) {
    backToChooseBtn.onclick = () => {
      playSe('click');
      lobbyView = 'choose';
      lobbyStatus = '';
      lobbyStatusError = false;
      render();
    };
  }
  const joinBtn = document.querySelector<HTMLButtonElement>('#join-room');
  if (joinBtn) joinBtn.onclick = () => { void joinOnlineRoom(); };
  const readyBtn = document.querySelector<HTMLButtonElement>('#lobby-ready-btn');
  if (readyBtn) readyBtn.onclick = toggleLobbyReady;
  const input = document.querySelector<HTMLInputElement>('#room-code-input');
  if (input) {
    input.oninput = () => {
      const cleaned = sanitizeRoomCode(input.value);
      input.value = cleaned;
      lobbyInputCode = cleaned;
    };
    input.onkeydown = (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void joinOnlineRoom();
      }
    };
  }
  const copyCodeBtn = document.querySelector<HTMLButtonElement>('#copy-room-code');
  if (copyCodeBtn) {
    copyCodeBtn.onclick = () => {
      void copyTextWithFeedback(
        onlineRoomCode,
        tr('Room number copied!', '番号をコピーしました！', '¡Código copiado!', '房间号已复制！', '방 번호를 복사했습니다!'),
      );
    };
  }
  const shareLinkBtn = document.querySelector<HTMLButtonElement>('#share-room-link');
  if (shareLinkBtn) shareLinkBtn.onclick = () => { void shareInviteLink(); };
  const closeBtn = document.querySelector<HTMLButtonElement>('#close-lobby');
  if (closeBtn) closeBtn.onclick = closeOnlineLobby;
}

function render() {
  if (phase === 'TITLE') {
    clearMatchAsync();
    root.innerHTML = `<main class="screen title-screen"><div class="title-sun" aria-hidden="true"></div><section class="title-card">${languagePicker()}<p class="eyebrow">KAMI × NIHONGO · ${selectedLevel}</p><h1>${tr('Quiz Duel', '一問一殺', 'Duelo de japonés', '一问一杀', '일문일살')}</h1><p class="title-rule">${tr('Answer first to strike. Win two rounds.', '先に正解して攻撃。二本先取で勝利！', 'Acierta primero para atacar. Gana dos rondas.', '先答对就能进攻。先赢两局获胜！', '먼저 맞히면 공격! 두 판을 이기세요.')}</p>${difficultySelector()}<p class="level-hint">${levelHint(selectedLevel)}</p><div class="title-roster"><figure><canvas class="title-sprite" width="256" height="256" data-character="amaterasu" data-motion="battle-ready" aria-hidden="true"></canvas><figcaption>${fighterNames.player}</figcaption></figure><b class="title-vs">VS</b><figure><canvas class="title-sprite" width="256" height="256" data-character="zora" data-motion="battle-ready" aria-hidden="true"></canvas><figcaption>${fighterNames.cpu}</figcaption></figure></div><div class="title-actions"><button class="primary" id="start">${tr('Play vs CPU', '1人で対戦（CPU）', '1J vs CPU', '单人对战 CPU', '혼자 하기 (CPU)')}</button><button class="secondary-action online-btn" id="open-online">${tr('Play with a friend (2P)', '友達と対戦（2人）', 'Jugar con amigo (2J)', '好友双人对战', '친구와 대전 (2인)')}</button></div><details><summary>${tr('How to play', '遊び方', 'Cómo jugar', '玩法', '게임 방법')}</summary><p>${tr('Faster answers deal higher damage (S–D). Answer within 2s after your rival to guard and earn a shield (carried across rounds). At 4 shields, your next hit or guard unleashes a Special or Counter!', '早く正解するほど高威力（S〜D）。相手の正解から2秒以内に正解するとガード＆盾＋1（盾は次ラウンドへ引き継ぎ）。盾4つで次の正解が必殺技・必殺カウンターに！', 'Responder más rápido hace más daño (S–D). Acierta en 2 s tras tu rival para bloquear y ganar escudo (se conserva entre rondas). Con 4 escudos activas Especial o Contraataque.', '答得越快伤害越高（S–D）。对手答对后2秒内答对可防御并获得护盾（跨回合保留）。集满4盾下次答对可发动必杀技或反击！', '빠르게 맞힐수록 피해가 커집니다(S–D). 상대 정답 후 2초 안에 맞히면 방어하고 방패를 얻습니다(라운드 유지). 방패 4개면 다음 정답에 필살기나 반격이 발동합니다.')}</p></details><a class="runner-link" href="${runnerHref()}">${labels.runner()}</a></section>${onlineLobbyMarkup()}</main>`;
    bindLanguage(render);
    bindDifficulty();
    document.querySelector<HTMLButtonElement>('#start')!.onclick = startCpuMatch;
    document.querySelector<HTMLButtonElement>('#open-online')!.onclick = () => openOnlineLobby();
    bindLobby();
    animatePreview();
    return;
  }
  if (phase === 'RESULT') {
    renderResult();
    return;
  }
  const firstSlot = phase === 'QUESTION' ? firstCorrectSlot() : null;
  const isDefensePrompt = Boolean(firstSlot && firstSlot !== localSlot());
  const modeBadge = mode === 'online'
    ? `<span class="hud-mode-badge">2P · ${localSlot() === 'player' ? 'P1' : 'P2'}</span>`
    : '';
  root.innerHTML = `<main class="screen battle-screen"><section class="battle-panel"><header class="battle-hud"><span class="hud-chip"><small>${tr('Round', 'ラウンド', 'Ronda', '回合', '라운드')}</small><b>${match.state.round} / ${C.roundsToWin + 1}</b>${modeBadge}</span><strong class="hud-clock">${suddenDeath ? tr('Sudden death', '延長', 'Desempate', '加赛', '연장전') : formatTime()}</strong><button class="sound ${exitArmed ? 'armed' : ''}" id="home" aria-label="${labels.menu()}">${exitArmed ? labels.confirmExit() : '×'}</button></header><div class="arena">${fighter('player')}<div class="versus">VS</div>${fighter('cpu')}${specialSource() ? `<canvas class="beam-effect" data-source="${specialSource()}" aria-hidden="true"></canvas>` : ''}</div><div class="announcement ${firstSlot ? 'initiative-status' : ''} ${isDefensePrompt ? 'defense-prompt' : ''}" aria-live="polite">${phase === 'QUESTION' ? questionMessage() : message}</div>${questionPanel()}</section>${disconnectMessage ? `<div class="disconnect-overlay" role="alertdialog" aria-modal="true"><section class="disconnect-card"><h2>${tr('Duel ended', '対戦終了', 'Duelo terminado', '对战结束', '대전 종료')}</h2><p>${disconnectMessage}</p><button type="button" class="primary" id="disconnect-title">${labels.menu()}</button></section></div>` : ''}</main>`;
  document.querySelector<HTMLButtonElement>('#home')!.onclick = handleExitClick;
  const disconnectBtn = document.querySelector<HTMLButtonElement>('#disconnect-title');
  if (disconnectBtn) disconnectBtn.onclick = () => { playSe('click'); returnToTitle(false); };
  bindChoices();
  cancelAnimationFrame(battleRaf);
  animateBattle();
}

function updateFighterSprites(now: number) {
  const elapsed = phase === 'BATTLE' ? now - battleStartedAt : now;
  for (const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas[data-character]')) {
    const character = canvas.dataset.character as 'amaterasu' | 'zora';
    const motion = canvas.dataset.motion as FighterMotion;
    void drawFighterMotion(canvas, character, motion, elapsed);
  }
  const beam = root.querySelector<HTMLCanvasElement>('.beam-effect');
  if (beam) void drawBeamEffect(beam, elapsed);
}

function animatePreview() {
  clearTimeout(previewTimer);
  if (phase !== 'TITLE' && phase !== 'RESULT') return;
  updateFighterSprites(performance.now());
  previewTimer = window.setTimeout(animatePreview, 150);
}

function animateBattle() {
  if (phase === 'TITLE' || phase === 'RESULT') return;
  updateFighterSprites(performance.now());
  battleRaf = requestAnimationFrame(animateBattle);
}

function answerReview() {
  if (phase !== 'BATTLE' || !question) return '';
  const current = question;
  const selected = answers[localSlot()];
  const selectedChoice = selected ? current.choices.find((choice) => choice.id === selected.choiceId) : null;
  const correctChoice = current.choices.find((choice) => choice.id === current.correctChoiceId)!;
  return `<aside class="answer-review ${selected?.correct ? 'success' : selected ? 'error' : ''}" aria-live="polite"><b class="review-title">${tr('Review', '答え合わせ', 'Repaso', '核对答案', '정답 확인')}</b><p><span>${labels.picked()}</span><strong>${selectedChoice?.text ?? labels.skipped()}</strong></p><p><span>${labels.correct()}</span><strong>${correctChoice.text}</strong></p>${current.explanation ? `<p class="explanation"><span>${labels.tip()}</span>${current.explanation}</p>` : ''}${mode === 'cpu' && battleImpactVisible && advanceAfterBattle ? `<button type="button" class="review-next" id="review-next">${tr('Next', '次へ', 'Siguiente', '下一题', '다음')}</button>` : ''}</aside>`;
}

function questionPanel() {
  if (phase === 'INTRO' || phase === 'ROUND_END') return `<section class="round-banner"><b>${message}</b></section>`;
  if (phase === 'WAIT') return `<section class="question-card waiting"><div class="cross">⚔</div><b>${tr('Ready', '構え', 'Listos', '准备', '준비')}</b></section>`;
  if (!question) return '';
  const me = localSlot();
  const myAnswer = answers[me];
  const locked = isLocalInputLocked();
  const first = phase === 'QUESTION' ? firstCorrectSlot() : null;
  const reviewing = phase === 'BATTLE' && !myAnswer?.correct;
  const waitingForRival = phase === 'QUESTION' && Boolean(myAnswer) && !first;
  return `<section class="question-card ${reviewing ? 'review-mode' : ''}"><div class="timer ${first ? 'defense-window' : ''}"><i id="question-timer"></i></div><p class="category">${({ grammar: tr('Grammar', '文法', 'Gramática', '语法', '문법'), kanji: tr('Kanji', '漢字', 'Kanji', '汉字', '한자'), vocabulary: tr('Words', '語彙', 'Vocabulario', '词汇', '어휘'), kana: tr('Kana', 'かな', 'Kana', '假名', '가나') })[question.category]} · ${question.level}</p><h2 lang="ja">${question.prompt}</h2>${reviewing ? answerReview() : `<div class="choices">${question.choices.map((choice, i) => {
    const picked = myAnswer?.choiceId === choice.id;
    const isCorrectChoice = choice.id === question!.correctChoiceId;
    const showCorrect = (phase === 'BATTLE' || myAnswer?.correct) && isCorrectChoice;
    const showIncorrect = picked && myAnswer && !myAnswer.correct;
    const cls = [picked ? 'selected' : '', showCorrect ? 'correct' : '', showIncorrect ? 'incorrect' : ''].filter(Boolean).join(' ');
    return `<button lang="ja" data-choice="${choice.id}" ${locked ? 'disabled' : ''} class="${cls}"><span>${i + 1}</span>${choice.text}</button>`;
  }).join('')}</div>`}${waitingForRival ? `<p class="locked">${tr('Waiting for your rival…', '相手の回答を待っています', 'Esperando al rival…', '等待对手…', '상대 답변 대기 중')}</p>` : ''}</section>`;
}

function bindChoices() {
  document.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((button) => {
    button.onclick = () => submitLocalChoice(button.dataset.choice!);
  });
  const nextBtn = document.querySelector<HTMLButtonElement>('#review-next');
  if (nextBtn) {
    nextBtn.onclick = () => {
      playSe('click');
      advanceAfterBattle?.();
    };
  }
}

function renderTimer(now = performance.now()) {
  const bar = document.querySelector<HTMLElement>('#question-timer');
  const first = phase === 'QUESTION' ? firstCorrectSlot() : null;
  const duration = first ? C.defenseWindowMs : Math.max(1, resolveDeadline - questionStarted);
  if (bar) bar.style.width = `${Math.max(0, Math.min(100, (resolveDeadline - now) / duration * 100))}%`;
  const clock = document.querySelector<HTMLElement>('header strong');
  if (clock) clock.textContent = formatTime();
}

function formatTime() {
  if (suddenDeath) return '∞';
  return String(Math.max(0, Math.ceil(roundRemainingMs / 1000))).padStart(2, '0');
}

function metric(label: string, value: string | number) {
  return `<div><span>${label}</span><b>${value}</b></div>`;
}

function rematchStatusBanner() {
  if (mode !== 'online') return '';
  if (peerLeftResult || !onlineClient?.connected) {
    return `<p class="rematch-banner ended">${tr('Your rival left the room.', '相手がルームを退出しました。', 'Tu rival salió de la sala.', '对手已离开房间。', '상대가 방을 나갔습니다.')}</p>`;
  }
  if (rematchPeerReady && !rematchLocalReady) {
    return `<p class="rematch-banner ready">${tr('Your rival wants a rematch!', '相手が再戦を希望しています！', '¡Tu rival quiere revancha!', '对手请求再战！', '상대가 재대결을 원합니다!')}</p>`;
  }
  if (rematchLocalReady && !rematchPeerReady) {
    return `<p class="rematch-banner waiting">${tr('Waiting for your rival to accept…', '相手の再戦待ち…', 'Esperando confirmación…', '等待对手同意再战…', '상대의 재대결 수락 대기 중…')}</p>`;
  }
  return '';
}

function renderResult() {
  clearMatchAsync();
  const me = localSlot();
  const rival = other(me);
  const s = stats[me];
  const rs = stats[rival];
  const total = s.correct + s.wrong + s.unanswered;
  const accuracy = total ? Math.round(s.correct / total * 100) : 0;
  const average = s.times.length ? (s.times.reduce((a, b) => a + b, 0) / s.times.length / 1000).toFixed(2) + 's' : '—';
  const fastest = s.times.length ? (Math.min(...s.times) / 1000).toFixed(2) + 's' : '—';
  const rivalTotal = rs.correct + rs.wrong + rs.unanswered;
  const rivalAccuracy = rivalTotal ? Math.round(rs.correct / rivalTotal * 100) : 0;
  const rivalFastest = rs.times.length ? (Math.min(...rs.times) / 1000).toFixed(2) + 's' : '—';
  const won = match.state.winner === me;

  const retryLabel = mode === 'online'
    ? (rematchLocalReady
      ? tr('Waiting… (Cancel)', '待機中…（取消）', 'Esperando… (Cancelar)', '等待中…（取消）', '대기 중… (취소)')
      : rematchPeerReady
        ? tr('Accept rematch!', '再戦を受ける！', '¡Aceptar revancha!', '接受再战！', '재대결 수락!')
        : tr('Rematch', '再戦する', 'Revancha', '再来一局', '재대결'))
    : labels.again();

  const retryDisabled = mode === 'online' && (peerLeftResult || !onlineClient?.connected);
  const modeEyebrow = mode === 'online'
    ? `KAMI × NIHONGO · 2P ONLINE · ${selectedLevel}`
    : `KAMI × NIHONGO · ${selectedLevel}`;

  const rivalSummary = mode === 'online'
    ? `<div class="rival-summary"><span>${tr('Rival', '相手', 'Rival', '对手', '상대')} (${fighterNames[rival]})</span><b>${labels.accuracy()} ${rivalAccuracy}% · ${tr('Fastest', '最速', 'Más rápido', '最快', '최단')} ${rivalFastest}</b></div>`
    : '';

  root.innerHTML = `<main class="screen result-screen"><section class="result-card">${languagePicker()}<div class="result-top"><div><p class="eyebrow">${modeEyebrow}</p><h1 class="${won ? 'win' : 'lose'}">${won ? tr('Victory!', '勝利！', '¡Victoria!', '胜利！', '승리!') : tr('Try again', '次は勝とう', 'Otra oportunidad', '再接再厉', '다시 도전')}</h1><p class="result-sub">${mode === 'online' ? `${fighterNames[me]} (${me === 'player' ? 'P1' : 'P2'}) · ` : ''}${labels.accuracy()} · ${accuracy}%</p><p class="result-score">${match.state.fighters.player.roundWins}<span> — </span>${match.state.fighters.cpu.roundWins}</p></div><div class="result-roster"><canvas class="result-sprite" width="256" height="256" data-character="amaterasu" data-motion="battle-ready" aria-label="${fighterNames.player}"></canvas><canvas class="result-sprite" width="256" height="256" data-character="zora" data-motion="battle-ready" aria-label="${fighterNames.cpu}"></canvas></div></div>${rivalSummary}${rematchStatusBanner()}<h2 class="learning-heading">${tr('Match stats', '対戦と学習の記録', 'Estadísticas', '对战记录', '대전 기록')}</h2><div class="metrics">${metric(tr('Correct', '正解', 'Aciertos', '正确', '정답'), s.correct)}${metric(tr('Answered', '回答数', 'Respuestas', '已答', '응답'), total - s.unanswered)}${metric(tr('Accuracy', '正答率', 'Precisión', '正确率', '정답률'), accuracy + '%')}${metric(tr('Avg. time', '平均正解時間', 'Promedio', '平均用时', '평균 시간'), average)}${metric(tr('Fastest', '最速正解時間', 'Más rápido', '最快', '최단 시간'), fastest)}${metric(tr('Blocks', '防御成功', 'Bloqueos', '防御成功', '방어'), s.guards)}${metric(tr('Dodges', '完全回避', 'Esquivas', '闪避', '회피'), s.dodges)}${metric(tr('Specials', '必殺技', 'Especiales', '必杀技', '필살기'), s.specials)}${metric(tr('Counters', '必殺カウンター', 'Contras', '反击', '반격'), s.counters)}</div>${study.resultTools()}<div class="study-actions"><button id="retry" class="${rematchPeerReady && !rematchLocalReady ? 'rematch-highlight' : ''}" ${retryDisabled ? 'disabled' : ''}>${retryLabel}</button><button id="title">${labels.menu()}</button></div></section></main>`;

  animatePreview();
  document.querySelector<HTMLButtonElement>('#retry')!.onclick = mode === 'online' ? toggleRematchReady : startCpuMatch;
  document.querySelector<HTMLButtonElement>('#title')!.onclick = () => {
    playSe('click');
    returnToTitle(true);
  };
  bindLanguage(renderResult);
  study.bindResult(`${tr('Quiz Duel', '一問一殺', 'Duelo de japonés', '一问一杀', '일문일살')}${mode === 'online' ? ' (2P)' : ''} · ${selectedLevel}\n${match.state.fighters.player.roundWins} – ${match.state.fighters.cpu.roundWins} · ${labels.accuracy()} ${accuracy}% · ${fastest}`);
  root.querySelector('#share')?.remove();
  root.querySelector('.share-links')?.remove();
  root.querySelector('#share-status')?.remove();
  window.KamiGameResults?.mount(root.querySelector<HTMLElement>('.result-screen')!, {
    gameName: tr('Quiz Duel', '一問一殺', 'Duelo de japonés', '一问一杀', '일문일살'),
    language: document.documentElement.lang,
    backgroundAsset: new URL('../../../asset/background/3.webp', import.meta.url).href,
    characterAsset: [
      { src: new URL('../../../asset/charactor/amaterasu/motions/battle-ready.webp', import.meta.url).href, frameWidth: 201, frameHeight: 256, stripWhiteBg: false },
    ],
    primaryMetric: { label: labels.correct(), value: s.correct },
    secondaryMetrics: [
      { label: labels.accuracy(), value: accuracy + '%' },
      { label: tr('Fastest', '最速', 'Más rápido', '最快', '최단'), value: fastest },
      { label: tr('Level', 'レベル', 'Nivel', '等级', '레벨'), value: selectedLevel },
    ],
    achievementMessage: won
      ? tr('Victory!', '勝利！', '¡Victoria!', '胜利！', '승리!')
      : tr('Try again', '次は勝とう', 'Otra oportunidad', '再接再厉', '다시 도전'),
    retryButton: root.querySelector<HTMLButtonElement>('#retry')!,
    titleButton: root.querySelector<HTMLButtonElement>('#title')!,
    onLanguageChange: (language: string) => {
      root.querySelector<HTMLButtonElement>(`[data-locale="${language}"]`)?.click();
    },
  });
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

  if (event.key === 'Escape' && phase === 'TITLE' && lobbyOpen && !lobbyBusy) {
    closeOnlineLobby();
    return;
  }
  if (phase === 'QUESTION' && !isLocalInputLocked() && question) {
    const index = ['1', '2', '3', '4'].indexOf(event.key);
    if (index >= 0 && question.choices[index]) submitLocalChoice(question.choices[index]!.id);
    return;
  }
  if ((event.key === 'Enter' || event.key === ' ') && mode === 'cpu' && phase === 'BATTLE' && battleImpactVisible && advanceAfterBattle && !answers.player?.correct) {
    event.preventDefault();
    playSe('click');
    advanceAfterBattle();
    return;
  }
  if ((event.key === 'Enter' || event.key === ' ') && document.activeElement === document.body) {
    if (phase === 'TITLE' && !lobbyOpen) {
      event.preventDefault();
      startCpuMatch();
    } else if (phase === 'RESULT') {
      event.preventDefault();
      if (mode === 'online') toggleRematchReady();
      else startCpuMatch();
    }
  }
});

window.addEventListener('pagehide', () => {
  if (onlineClient?.connected) {
    onlineClient.close(true, 'exit');
  }
});

const initialInviteCode = parseInviteRoomCode();
if (initialInviteCode) {
  mode = 'online';
  lobbyOpen = true;
  lobbyView = 'invite-landing';
  lobbyInputCode = initialInviteCode;
}
render();
