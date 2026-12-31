import { describe, expect, it } from 'vitest';
import { createInMemoryTransportPair, type RoomCredentials } from '@kami-nihongo/multiplayer';
import { SeededRandom } from '@kami-nihongo/game-core';
import { GAME_CONFIG as C } from './config.js';
import { MatchEngine, resolveCombat } from './engine.js';
import {
  buildInviteUrl,
  cloneMatchState,
  computeArrivalGraceMs,
  DEFAULT_SIGNALING_URL,
  DuelOnlineClient,
  isValidRoomCode,
  parseDuelWireMessage,
  parseInviteRoomCode,
  resolveSignalingUrl,
  sanitizeRoomCode,
  validateSubmittedAnswer,
  type AnswerSubmission,
  type AnswerValidationContext,
} from './online.js';
import { buildClientQuestionPayload, N5_VOCAB_ENTRIES, VocabDeck } from './vocab.js';

function baseContext(overrides?: Partial<AnswerValidationContext>): AnswerValidationContext {
  return {
    matchId: 'm_test',
    roundId: 1,
    questionInstanceId: 'm_test_q1',
    phase: 'QUESTION_OPEN',
    validChoiceIds: ['c1', 'c2', 'c3', 'c4'],
    correctChoiceId: 'c2',
    alreadyAnswered: false,
    scheduledOpenHostMs: 100_000,
    serverReceivedHostMs: 100_850,
    answerLimitMs: C.answerLimitMs,
    arrivalGraceMs: 200,
    rttMs: 80,
    ...overrides,
  };
}

function baseSubmission(overrides?: Partial<AnswerSubmission>): AnswerSubmission {
  return {
    matchId: 'm_test',
    roundId: 1,
    questionInstanceId: 'm_test_q1',
    choiceId: 'c2',
    responseTimeMs: 780,
    diagnostics: { openDriftMs: 12, hiddenDuringQuestion: false, inputType: 'pointer' },
    ...overrides,
  };
}

describe('online helpers', () => {
  it('sanitizes and validates 6-digit numeric and legacy 8-character room codes', () => {
    expect(sanitizeRoomCode('482 910')).toBe('482910');
    expect(sanitizeRoomCode('ab-cd23 4599')).toBe('ABCD2345');
    expect(isValidRoomCode('482910')).toBe(true);
    expect(isValidRoomCode('ABCD2345')).toBe(true);
    expect(isValidRoomCode('ABCD234')).toBe(false);
    expect(isValidRoomCode('ABCD0123')).toBe(false);
  });

  it('resolves signaling URL with query override and default fallback', () => {
    expect(resolveSignalingUrl({ search: '' })).toBe(DEFAULT_SIGNALING_URL);
    expect(resolveSignalingUrl({ search: '?signaling=http://localhost:8787/' })).toBe('http://localhost:8787');
    expect(resolveSignalingUrl({ search: '?signaling=javascript:alert(1)' })).toBe(DEFAULT_SIGNALING_URL);
    expect(resolveSignalingUrl({ search: '', configuredUrl: 'https://example.workers.dev/' })).toBe('https://example.workers.dev');
  });

  it('builds and parses invite room links', () => {
    const invite = buildInviteUrl('abcd2345', 'https://yoootooo.github.io/kami-nihongo-games/apps/one-question-one-kill/dist/index.html#foo');
    expect(invite).toBe('https://yoootooo.github.io/kami-nihongo-games/apps/one-question-one-kill/dist/index.html?room=ABCD2345');
    expect(parseInviteRoomCode('?room=abcd2345')).toBe('ABCD2345');
    expect(parseInviteRoomCode('?room=bad')).toBe('');
  });

  it('computes bounded arrival grace from RTT', () => {
    expect(computeArrivalGraceMs(0)).toBe(C.online.minArrivalGraceMs);
    expect(computeArrivalGraceMs(200)).toBe(230);
    expect(computeArrivalGraceMs(2_000)).toBe(C.online.maxArrivalGraceMs);
  });

  it('rejects invalid wire payloads and accepts v0.2 events', () => {
    expect(parseDuelWireMessage('not json')).toBeNull();
    expect(parseDuelWireMessage(JSON.stringify({ type: 'unknown', payload: {} }))).toBeNull();
    expect(parseDuelWireMessage(JSON.stringify({ type: 'question_ready', payload: { matchId: 'm1', roundId: 1, questionInstanceId: 'q1', ready: true } }))).toMatchObject({
      type: 'question_ready',
    });
  });
});

describe('authoritative answer validation & fairness', () => {
  it('rejects stale, future, duplicate, invalid-choice, false-start, and invalid reaction times', () => {
    expect(validateSubmittedAnswer('cpu', baseSubmission({ matchId: 'other' }), baseContext())).toEqual({ ok: false, reason: 'wrong_match' });
    expect(validateSubmittedAnswer('cpu', baseSubmission({ roundId: 2 }), baseContext())).toEqual({ ok: false, reason: 'wrong_round' });
    expect(validateSubmittedAnswer('cpu', baseSubmission({ questionInstanceId: 'm_test_q0' }), baseContext())).toEqual({ ok: false, reason: 'wrong_question' });
    expect(validateSubmittedAnswer('cpu', baseSubmission({ questionInstanceId: 'm_test_q2' }), baseContext())).toEqual({ ok: false, reason: 'wrong_question' });
    expect(validateSubmittedAnswer('cpu', baseSubmission(), baseContext({ phase: 'FACE_OFF' }))).toEqual({ ok: false, reason: 'not_open' });
    expect(validateSubmittedAnswer('cpu', baseSubmission(), baseContext({ alreadyAnswered: true }))).toEqual({ ok: false, reason: 'duplicate' });
    expect(validateSubmittedAnswer('cpu', baseSubmission({ choiceId: 'c9' }), baseContext())).toEqual({ ok: false, reason: 'invalid_choice' });
    expect(validateSubmittedAnswer('cpu', baseSubmission({ responseTimeMs: -10 }), baseContext())).toEqual({ ok: false, reason: 'invalid_time' });
    expect(validateSubmittedAnswer('cpu', baseSubmission({ responseTimeMs: Number.NaN }), baseContext())).toEqual({ ok: false, reason: 'invalid_time' });
    expect(validateSubmittedAnswer('cpu', baseSubmission({ responseTimeMs: Number.POSITIVE_INFINITY }), baseContext())).toEqual({ ok: false, reason: 'invalid_time' });
    expect(validateSubmittedAnswer('cpu', baseSubmission({ responseTimeMs: C.answerLimitMs + 1 }), baseContext())).toEqual({ ok: false, reason: 'invalid_time' });
    expect(validateSubmittedAnswer('cpu', baseSubmission(), baseContext({ serverReceivedHostMs: 99_500 }))).toEqual({ ok: false, reason: 'false_start' });
    expect(validateSubmittedAnswer('cpu', baseSubmission(), baseContext({ serverReceivedHostMs: 100_000 + C.answerLimitMs + 400 }))).toEqual({ ok: false, reason: 'past_deadline' });
  });

  it('wins by verified reaction time even when network arrival order is inverted', () => {
    // Host answered at 820ms (arrived at host immediately at 100_820).
    // Guest actually answered faster at 680ms, but packet arrived at host at 100_920 (240ms RTT).
    const hostVal = validateSubmittedAnswer(
      'player',
      baseSubmission({ responseTimeMs: 820 }),
      baseContext({ serverReceivedHostMs: 100_820, rttMs: 0 }),
    );
    const guestVal = validateSubmittedAnswer(
      'cpu',
      baseSubmission({ responseTimeMs: 680 }),
      baseContext({ serverReceivedHostMs: 100_920, rttMs: 240, arrivalGraceMs: computeArrivalGraceMs(240) }),
    );
    expect(hostVal.ok).toBe(true);
    expect(guestVal.ok).toBe(true);
    if (!hostVal.ok || !guestVal.ok) return;

    expect(guestVal.verified.responseTimeMs).toBe(680);
    const engine = new MatchEngine();
    const result = resolveCombat(engine.state.fighters, {
      player: hostVal.verified,
      cpu: guestVal.verified,
    });
    // Guest is 140ms faster -> GUARD (100 < 140 <= 300)
    expect(result.attackerId).toBe('cpu');
    expect(result.defenderId).toBe('player');
    expect(result.outcome).toBe('GUARD');
    expect(result.deltaMs).toBe(140);
  });

  it('clamps impossible backdated timestamps and flags anomalies without banning single fast answers', () => {
    const backdated = validateSubmittedAnswer(
      'cpu',
      baseSubmission({ responseTimeMs: 50 }),
      baseContext({ serverReceivedHostMs: 102_000, rttMs: 60 }),
    );
    expect(backdated.ok).toBe(true);
    if (backdated.ok) {
      expect(backdated.anomalies).toContain('backdated');
      expect(backdated.verified.responseTimeMs).toBeGreaterThan(1_700);
    }

    const fastLegit = validateSubmittedAnswer(
      'cpu',
      baseSubmission({ responseTimeMs: 110 }),
      baseContext({ serverReceivedHostMs: 100_160, rttMs: 80 }),
    );
    expect(fastLegit.ok).toBe(true);
    if (fastLegit.ok) {
      expect(fastLegit.anomalies).toContain('suspicious_fast');
      expect(fastLegit.shouldInvalidateQuestion).toBe(false);
    }

    const hidden = validateSubmittedAnswer(
      'cpu',
      baseSubmission({ diagnostics: { openDriftMs: 10, hiddenDuringQuestion: true, inputType: 'pointer' } }),
      baseContext(),
    );
    expect(hidden.ok).toBe(true);
    if (hidden.ok) {
      expect(hidden.anomalies).toContain('tab_hidden');
      expect(hidden.shouldInvalidateQuestion).toBe(true);
    }
  });
});

describe('DuelOnlineClient with in-memory transport (EN host vs AR guest)', () => {
  it('syncs clocks, exchanges localized question_prepare without leaking answers, and resolves', async () => {
    const [hostTransport, guestTransport] = createInMemoryTransportPair({ latencyMs: 15 });
    const host = new DuelOnlineClient('http://localhost:8787');
    const guest = new DuelOnlineClient('http://localhost:8787');

    const baseCreds: Omit<RoomCredentials, 'role' | 'participantId'> = {
      roomCode: '482910',
      token: 'test-token',
      expiresAt: Date.now() + 60_000,
    };

    const [hostDetails, guestDetails] = await Promise.all([
      host.attachTransportForTest({ ...baseCreds, role: 'host', participantId: 'p1' }, hostTransport),
      guest.attachTransportForTest({ ...baseCreds, role: 'guest', participantId: 'p2' }, guestTransport),
    ]);

    expect(hostDetails).toEqual({ roomCode: '482910', role: 'host', localSlot: 'player' });
    expect(guestDetails).toEqual({ roomCode: '482910', role: 'guest', localSlot: 'cpu' });

    const sync = await guest.ensureClockSync(2, 800);
    expect(sync.samples).toBeGreaterThanOrEqual(2);
    expect(guest.roundTripMs).toBeGreaterThanOrEqual(0);

    const deck = new VocabDeck(N5_VOCAB_ENTRIES, ['en', 'ar'], new SeededRandom(11), {
      allowImages: false,
      matchId: 'm_sync',
    });
    const inst = deck.next({ forceFormat: 'localized_text' });
    const guestPayload = buildClientQuestionPayload(inst, 'ar');

    const receivedOnGuest: string[] = [];
    const receivedOnHost: string[] = [];
    let guestSawQuestionChoices: string[] = [];
    let guestSawAnswerLeak = false;

    guest.onMessage((msg) => {
      receivedOnGuest.push(msg.type);
      if (msg.type === 'question_prepare') {
        guestSawQuestionChoices = msg.payload.question.choices.map((c) => c.ja);
        guestSawAnswerLeak = 'correctChoiceId' in msg.payload.question;
        guest.send({
          type: 'question_ready',
          payload: {
            matchId: msg.payload.matchId,
            roundId: msg.payload.roundId,
            questionInstanceId: msg.payload.questionInstanceId,
            ready: true,
          },
        });
      }
    });
    host.onMessage((msg) => receivedOnHost.push(msg.type));

    host.send({
      type: 'question_prepare',
      payload: {
        matchId: 'm_sync',
        roundId: 1,
        questionInstanceId: inst.questionInstanceId,
        question: guestPayload,
        scheduledOpenHostMs: Date.now() + 500,
        answerLimitMs: C.answerLimitMs,
        roundRemainingMs: C.roundTimeMs,
        suddenDeath: false,
        afterClash: false,
        rescheduleCount: 0,
      },
    });

    await new Promise((resolve) => setTimeout(resolve, 90));

    expect(receivedOnGuest).toContain('question_prepare');
    expect(receivedOnHost).toContain('question_ready');
    expect(guestSawQuestionChoices).toEqual(inst.choices.map((c) => c.ja));
    expect(guestSawAnswerLeak).toBe(false);

    // Clone produces independent MatchState snapshot
    const engine = new MatchEngine();
    const before = cloneMatchState(engine.state);
    const res = resolveCombat(engine.state.fighters, {
      player: { playerId: 'player', choiceId: inst.correctChoiceId, correct: true, responseTimeMs: 900 },
      cpu: { playerId: 'cpu', choiceId: inst.correctChoiceId, correct: true, responseTimeMs: 1400 },
    }, { resultId: 'res_sync_1' });
    engine.apply(res);
    expect(before.fighters.cpu.hp).toBe(100);
    expect(engine.state.fighters.cpu.hp).toBe(75);

    host.close(true, 'title');
    await new Promise((resolve) => setTimeout(resolve, 90));
    expect(receivedOnGuest).toContain('leave');
    guest.close(false);
  });
});
