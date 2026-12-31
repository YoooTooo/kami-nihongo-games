# Quiz Race Render API v2

`quiz-race.html` is a deterministic, Playwright-driven video-rendering entry point for vertical short-form SNS videos (`1080 × 1920`, fixed `30fps` = `1000 / 30` ms step).

v2 upgrades the renderer from a top/bottom split screen to a **single-screen, 2-lane side-by-side race** with seamless phase transitions (`thinking` → `countdown` → `racing` → `finish`), configurable racers (e.g. `["zora", "lux"]`), stage-specific backgrounds (`1`–`8`), and an expanded audio event timeline for `nihongo-content-engine`.

## Entry Point & Canvas

- Entry HTML: [`quiz-race.html`](../quiz-race.html)
- Canvas element selector: `#race` (`width="1080" height="1920"`)
- Renderer script: [`asset/js/quiz-race-page.js`](../asset/js/quiz-race-page.js)
- Simulation package: [`packages/quiz-race/src/index.js`](../packages/quiz-race/src/index.js)
- Example v2 scenario: [`examples/quiz-race-zora-vs-lux.json`](../examples/quiz-race-zora-vs-lux.json)

Start locally from the repository root:

```sh
python3 -m http.server 8000
```

- Manual Playwright capture mode (stops automatic `requestAnimationFrame` loop):
  `http://localhost:8000/quiz-race.html?manual=1`
- Optional preloaded scenario URL:
  `http://localhost:8000/quiz-race.html?manual=1&scenario=/examples/quiz-race-zora-vs-lux.json`

## Vertical Layout & Safe Zones (`1080 × 1920`)

| Vertical Range | Purpose |
|---|---|
| `Y = 0..328` | Reserved top safe zone for `nihongo-content-engine` question & choices header overlay. Rendered as a clean dark gradient with no text or internal pattern labels. |
| `Y = 346..430` | Compact 2-racer progress bar HUD (`1P` / `2P` markers and goal flag). |
| `Y = 430..900` | Stage sky viewport + phase overlays (`READY... 3/2/1`, `GO!`, and non-obstructive `WINNER!` banner during finish hold). |
| `Y = 900..1602` | Shared single-screen 2-lane running track: **Back Lane (`1P` = `racers[0]`)** at ground `Y = 1220` and **Front Lane (`2P` = `racers[1]`)** at ground `Y = 1520`. |
| `Y = 1680..1920` | Bottom `240px` safe zone for Instagram Reels / YouTube Shorts UI. Contains only the dark foreground verge with no important UI or action. |

## Supported Racers & Assets

| Racer ID | Display Label | Accent Color | Running / Jump / Hit Assets | Default Thinking Asset |
|---|---|---|---|---|
| `zora` | `ZORA` | `#5ce1ff` | `asset/charactor/zora/uniform_walk.png` (5f), `uniform_jump.png` (8f), `uniform_damage.png` (5f) | `asset/charactor/zora/motions/thinking.webp` (8f, 126×256) |
| `lux` | `LUX` | `#ff9b4a` | `asset/charactor/amaterasu/lux.png` (14f strip) | `asset/charactor/amaterasu/motions/thinking.webp` (8f, 126×256)* |
| `amaterasu` | `AMATERASU` | `#ffd66b` | `asset/charactor/amaterasu/nomal.png` (14f strip) | `asset/charactor/amaterasu/motions/thinking.webp` (8f, 126×256) |
| `super` | `SUPER` | `#fff37c` | `asset/charactor/amaterasu/super.png` (14f strip) | `asset/charactor/amaterasu/motions/thinking.webp` (8f, 126×256) |

\* There is currently no separate brown-haired Lux thinking sprite in the repository, so `lux` defaults to `asset/charactor/amaterasu/motions/thinking.webp`. You can swap any character's thinking sprite either in `CHARACTER_SPECS` inside [`asset/js/quiz-race-page.js`](../asset/js/quiz-race-page.js) or per scenario using the optional `thinkingSprites` field (supports both single-frame PNG/WebP images and horizontal strips).

Stage backgrounds (`stage: 1..8`) are loaded on demand from `asset/background/`:
`1.webp`, `2.webp`, `3.webp`, `4-01.webp`, `5-00.webp`, `6.webp`, `7.webp`, `8.webp`.

Each stage renders a matching 16-bit pixel-art 2-lane ground surface:
- Stages `1`, `2`, `4`, `6`: shrine stone paving (`石畳`) with sakura petals and granite divider slabs.
- Stage `3`: cedar wooden bridge (`木製桟橋`) over ocean water with iron rivets and center oak beam.
- Stage `5`: warm dusk country road with stone curbs and road markings.
- Stage `7`: ochre Yomi temple flagstones with glowing spirit embers.
- Stage `8`: celestial celadon stone skyway bordered by billowing clouds.

Obstacle sprites are loaded on demand from:
- Ground (`jump`) obstacles (`asset/object/optimized/stable/`): `kirikabu.webp`, `kibako.webp`, `oke.webp`, `andon.webp`.
- Depth overhead (`duck`) obstacles (`asset/object/optimized/depth/`, 2-layer back/front sandwich): `torii.webp`, `sakura.webp`, `take.webp`, `kanban.webp` (racers run cleanly underneath, or bonk into the crossbar on a mistimed jump).

## Power-Up / Evolution Choreography (v2.1+)

When `powerUps` is `true` (default in v2) or an array of explicit cues, racers evolve mid-race using their full transformation sheets:
- `zora`: `sweatsuit` → `uniform` (`sweatsuit_to_uniform.png`) → `scooter` (`uniform_to_scooter.png`, then rides `scooter_dash_jump.png` with cyan speed streaks).
- `lux` / `amaterasu`: `lux` (`lux.png`) → `amaterasu` (`nomal.png`) → `super` (`super.png` with golden aura & speed streaks).

See [`examples/quiz-race-stage3-powerup.json`](../examples/quiz-race-stage3-powerup.json).

## Scenario JSON Schema (v2, Backward-Compatible with v1)

```json
{
  "version": 2,
  "seed": "quiz-20261230:0",
  "racers": ["zora", "lux"],
  "winner": "zora",
  "pattern": "comeback",
  "thinkingMs": 5000,
  "countdownMs": 2000,
  "durationMs": 15000,
  "finishHoldMs": 1200,
  "stage": 2,
  "title": "銀行",
  "answer": "ぎんこう  VS  ぎんごう"
}
```

| Field | Type | Required | Default | Notes |
|---|---|---:|---|---|
| `version` | `1 \| 2` | no | `2` | `version: 1` keeps v1 defaults (`racers: ["amaterasu", "zora"]`, `thinkingMs: 0`, `countdownMs: 0`, `finishHoldMs: 0`). |
| `seed` | `string \| uint32` | yes | `1` | Deterministic PRNG seed for obstacles and hits. |
| `racers` | `[RacerId, RacerId]` | no | `["amaterasu", "zora"]` | Two distinct IDs from `zora`, `lux`, `amaterasu`, `super`. `racers[0]` runs in Back Lane (1P); `racers[1]` runs in Front Lane (2P). |
| `winner` | `RacerId` | yes | — | Must be one of `racers`. Guaranteed to cross the finish line first. |
| `pattern` | `'escape' \| 'comeback' \| 'close'` | yes | — | Race narrative curve and obstacle hit choreography. |
| `thinkingMs` | `number` | no | `5000` (v2) / `0` (v1) | `0`–`30000` ms. Set `0` to skip the thinking phase. |
| `countdownMs` | `number` | no | `2000` (v2) / `0` (v1) | `0`–`10000` ms. Divided evenly into `3` → `2` → `1` beats before `GO!`. |
| `durationMs` | `number` | yes | — | `3000`–`120000` ms. Active racing duration from `GO!` to finish tape; obstacle density and lead separation scale automatically. |
| `finishHoldMs` | `number` | no | `1200` (v2) / `0` (v1) | `0`–`10000` ms. Post-finish celebration hold before `finished` becomes `true`. |
| `stage` | `integer` | no | `1` | Clamped to `1`–`8`. Selects stage background, pixel-art ground theme, and BGM track metadata. |
| `powerUps` | `boolean \| PowerUpCue[]` | no | `true` (v2) / `false` (v1) | Auto-choreographs mid-race evolutions (`true`), disables them (`false`), or schedules explicit `{ racer, atRatio, toForm }` cues. |
| `initialForms` | `Record<RacerId, RacerForm>` | no | — | Optional starting form override (`lux`, `amaterasu`, `super`, `sweatsuit`, `uniform`, `scooter`). |
| `title` | `string` | no | `""` | Preserved in state metadata for compatibility (not drawn over `Y = 0..328`). |
| `answer` | `string` | no | `""` | Preserved in state metadata for compatibility (not drawn over `Y = 0..328`). |
| `thinkingSprites` | `Record<RacerId, string>` | no | — | Optional per-racer override URL/path for custom thinking images. |

## Browser API (`window.KamiQuizRaceRender`)

```js
await page.goto('http://localhost:8000/quiz-race.html?manual=1');

await page.evaluate(async (scenario) => {
  const api = window.KamiQuizRaceRender;
  await api.loadScenario(scenario);
  await api.whenAssetsReady();
  await api.initialize();
}, scenario);

const audioEvents = await page.evaluate(() => window.KamiQuizRaceRender.drainAudioEvents());
const dt = 1000 / 30;
const canvas = page.locator('#race');

for (let frame = 0; frame < 30 * 60; frame++) {
  await canvas.screenshot({ path: `frames/frame-${String(frame).padStart(5, '0')}.png` });
  const { state, events } = await page.evaluate((delta) => ({
    state: window.KamiQuizRaceRender.step(delta),
    events: window.KamiQuizRaceRender.drainAudioEvents(),
  }), dt);
  audioEvents.push(...events);
  if (state.finished) break;
}
```

### Methods

- `version`: `'2.0.0'`
- `loadScenario(objectOrUrl)`: validates and stores the normalized scenario and begins preloading only the assets needed for `scenario.racers` and `scenario.stage`.
- `whenAssetsReady()`: resolves once all required sprites, obstacles, and background images for the active scenario are loaded and decoded.
- `initialize()`: creates a fresh seeded `QuizRaceSimulation`, renders frame `0`, and returns the initial state snapshot.
- `step(deltaMs)`: advances deterministically by `deltaMs` (`0`–`1000` ms) using fixed `1000 / 60` ms internal substeps, redraws `#race`, and returns the updated state snapshot.
- `render()`: redraws `#race` without advancing simulation time.
- `getState()`: returns a detached JSON snapshot:
  - `version`: `'2.0.0'`
  - `phase`: `'thinking' | 'countdown' | 'racing' | 'finish'`
  - `countdownValue`: `3 | 2 | 1 | null`
  - `winner`: `RacerId | null` (`null` until `phase === 'finish'`)
  - `finished`: `boolean` (`false` during `finishHoldMs`, `true` after `finishHoldMs` completes)
  - `timeMs`: total elapsed ms since `initialize()`
  - `phaseTimeMs`: elapsed ms within the current phase
  - `raceTimeMs`: elapsed ms within the `racing` phase
  - `totalDurationMs`: total planned ms (`thinkingMs + countdownMs + durationMs + finishHoldMs`)
  - `racersOrder`: `[lane0Id, lane1Id]`
  - `racers`: map of per-racer state (`progress`, `y`, `vy`, `airborne`, `hitMs`, `hits`, `finished`, `finishMs`, etc.)
  - `obstacles`: array of placed obstacles (`lane`, `kind`, `progress`, `hit`, `cleared`, etc.)
  - `eventLog`: deterministic collision log
- `isFinished()`: returns `boolean`.
- `drainAudioEvents()`: returns and clears accumulated audio timeline events.

## Audio Event Timeline (`drainAudioEvents()`)

All timestamps (`atMs`) are integer milliseconds elapsed since `initialize()`.

| Event | Example Payload | Emitted When |
|---|---|---|
| `thinking_start` | `{ "type": "thinking_start", "atMs": 0 }` | At `initialize()` when `thinkingMs > 0`. |
| `countdown` | `{ "type": "countdown", "value": 3, "atMs": 5000 }` | At each beat `3`, `2`, `1` during `countdown`. |
| `go` | `{ "type": "go", "atMs": 7000 }` | Exact transition into `racing`. |
| `jump` | `{ "type": "jump", "racer": "zora", "atMs": 8883 }` | Racer leaps to clear an obstacle. |
| `land` | `{ "type": "land", "racer": "zora", "atMs": 9633 }` | Racer touches back down on the lane. |
| `hit` | `{ "type": "hit", "racer": "lux", "atMs": 17483 }` | Racer collides with an obstacle. |
| `powerup` | `{ "type": "powerup", "racer": "zora", "fromForm": "uniform", "toForm": "scooter", "atMs": 11500 }` | Racer triggers a mid-race evolution / power-up. |
| `finish` | `{ "type": "finish", "racer": "zora", "atMs": 22000 }` | Winner crosses the finish tape (start of `finish` hold). |
| `bgm` | `{ "type": "bgm", "action": "start", "track": "stage2", "atMs": 0 }` / `{ "type": "bgm", "action": "stop", "atMs": 23200 }` | Simulation start and completion (end of `finishHoldMs`). |

### Existing Repository Audio Assets for `nihongo-content-engine` Mixing

No new audio files were added in v2; `nihongo-content-engine` can map the emitted events to the existing repository files:

- **BGM (`stage1`–`stage8`)**: `asset/audio/BGM/stage1.mp3` … `asset/audio/BGM/stage8.mp3` (note: stage 5 uses `asset/audio/BGM/stage5/fuurin.mp3` etc.)
- **Countdown beat (`countdown`)**: `asset/audio/SE/timer.mp3` or `asset/audio/SE/click.mp3`
- **Go / Start (`go`)**: `asset/audio/SE/correct_answer.mp3` (or engine-supplied whistle/start SE)
- **Jump (`jump`)**: `asset/audio/SE/jump.mp3`
- **Land (`land`)**: `asset/audio/SE/landing.mp3`
- **Hit (`hit`)**: `asset/audio/SE/kurai.mp3`
- **Finish (`finish`)**: `asset/audio/SE/correct_answer.mp3` or `asset/correct/levelUpLv3.mp3`
