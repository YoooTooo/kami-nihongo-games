import { describe, expect, it } from 'vitest';
import { createInMemoryTransportPair, type RoomCredentials } from '@kami-nihongo/multiplayer';
import { GAME_CONFIG as C } from './config.js';
import { MatchEngine, resolveBattle } from './engine.js';
import {
  buildInviteUrl,
  clampGuestElapsedMs,
  cloneMatchState,
  DEFAULT_SIGNALING_URL,
  DuelOnlineClient,
  isValidRoomCode,
  parseDuelWireMessage,
  parseInviteRoomCode,
  resolveSignalingUrl,
  sanitizeRoomCode,
} from './online.js';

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

  it('fairly clamps guest reaction time against RTT and prevents backdating', () => {
    // Honest guest answer arriving 40ms after tap with 60ms RTT
    expect(clampGuestElapsedMs(1380, 1420, 60, 10_000)).toBe(1380);
    // High-latency 4G network (240ms RTT)
    expect(clampGuestElapsedMs(1300, 1500, 240, 10_000)).toBe(1300);
    // Attempted backdate beyond RTT tolerance is clamped
    expect(clampGuestElapsedMs(100, 2500, 60, 10_000)).toBe(2360);
    // Invalid / negative input falls back to host elapsed
    expect(clampGuestElapsedMs(-50, 1200, 60, 10_000)).toBe(1200);
    expect(clampGuestElapsedMs(Number.NaN, 1200, 60, 10_000)).toBe(1200);
  });

  it('rejects invalid wire payloads', () => {
    expect(parseDuelWireMessage('not json')).toBeNull();
    expect(parseDuelWireMessage(JSON.stringify({ type: 'unknown', payload: {} }))).toBeNull();
    expect(parseDuelWireMessage(JSON.stringify({ type: 'rematch-ready', payload: { ready: true } }))).toEqual({
      type: 'rematch-ready',
      payload: { ready: true },
    });
  });
});

describe('DuelOnlineClient with in-memory transport', () => {
  it('exchanges duel messages and measures RTT via ping/pong', async () => {
    const [hostTransport, guestTransport] = createInMemoryTransportPair({ latencyMs: 12 });
    const host = new DuelOnlineClient('http://localhost:8787');
    const guest = new DuelOnlineClient('http://localhost:8787');

    const baseCreds: Omit<RoomCredentials, 'role' | 'participantId'> = {
      roomCode: 'ABCD2345',
      token: 'test-token',
      expiresAt: Date.now() + 60_000,
    };

    const [hostDetails, guestDetails] = await Promise.all([
      host.attachTransportForTest({ ...baseCreds, role: 'host', participantId: 'p1' }, hostTransport),
      guest.attachTransportForTest({ ...baseCreds, role: 'guest', participantId: 'p2' }, guestTransport),
    ]);

    expect(hostDetails).toEqual({ roomCode: 'ABCD2345', role: 'host', localSlot: 'player' });
    expect(guestDetails).toEqual({ roomCode: 'ABCD2345', role: 'guest', localSlot: 'cpu' });

    const receivedOnGuest: string[] = [];
    const receivedOnHost: string[] = [];
    guest.onMessage((msg) => receivedOnGuest.push(msg.type));
    host.onMessage((msg) => receivedOnHost.push(msg.type));

    host.send({ type: 'rematch-ready', payload: { ready: true } });
    guest.send({ type: 'answer', payload: { token: 1, choiceId: 'g01-0', elapsedMs: 950 } });

    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(receivedOnGuest).toEqual(['rematch-ready']);
    expect(receivedOnHost).toEqual(['answer']);
    expect(host.roundTripMs).toBeGreaterThanOrEqual(0);

    let guestClosedReason = '';
    guest.onClose((reason) => {
      guestClosedReason = reason;
    });
    host.close(true, 'title');
    await new Promise((resolve) => setTimeout(resolve, 90));
    expect(receivedOnGuest).toContain('leave');
    expect(guestClosedReason).not.toBe('');
    guest.close(false);
  });

  it('keeps guest reaction time fair when guest answers slightly faster than host across latency', () => {
    const engine = new MatchEngine();
    const questionStarted = 10_000;
    const rankGrace = 600;
    // Host answers at 1400ms; Guest actually tapped at 1370ms, packet arrives at host at 1420ms with 60ms RTT
    const fairGuestElapsed = clampGuestElapsedMs(1370, 1420, 60, C.firstAnswerMs + 1200);
    const result = resolveBattle(
      engine.state.fighters,
      {
        player: { playerId: 'player', atMs: questionStarted + 1400, correct: true },
        cpu: { playerId: 'cpu', atMs: questionStarted + fairGuestElapsed, correct: true },
      },
      questionStarted + rankGrace,
    );
    expect(result.attackerId).toBe('cpu');
    expect(result.defenderId).toBe('player');
    expect(result.defenseRank).toBe('DODGE'); // 30ms delta < 200ms
    expect(result.finalDamage).toBe(0);
    expect(result.shieldAfter.player).toBe(1);

    // Clone produces an independent MatchState snapshot for wire sync
    const before = cloneMatchState(engine.state);
    engine.apply(result);
    expect(before.fighters.player.shield).toBe(0);
    expect(engine.state.fighters.player.shield).toBe(1);
  });
});
