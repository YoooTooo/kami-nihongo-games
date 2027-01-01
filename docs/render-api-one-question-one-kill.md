# One Question One Kill — Video Render API v2

`one-question-one-kill-render.html` is a deterministic, Playwright-driven video-rendering entry point (`1080 × 1920`, fixed `30fps` = `1000 / 30` ms step) for vertical SNS duel videos.

## Entry Point & Canvas

- **Entry HTML**: [`one-question-one-kill-render.html`](../one-question-one-kill-render.html) (`?manual=1`)
- **Canvas Selector**: `#stage` (`width="1080" height="1920"`)
- **Renderer Script**: [`asset/js/video-render/one-question-one-kill-page.js`](../asset/js/video-render/one-question-one-kill-page.js)
- **Simulation Module**: [`packages/video-render/src/one-question-one-kill.js`](../packages/video-render/src/one-question-one-kill.js)
- **Sample Scenario**: [`examples/one-question-one-kill-sample.json`](../examples/one-question-one-kill-sample.json)
- **Global API**: `window.KamiGameVideoRender` (also aliased as `window.KamiQuizRaceRender`)

## Safe Zones (`1080 × 1920`)

- `Y = 0..328`: Clean dark gradient header reserve (no text/debug overlays) for `nihongo-content-engine`.
- `Y = 350..464`: Dual-fighter HP & 4-Shield crystal HUD.
- `Y = 464..1680`: Shrine dojo duel arena (`standoff` → `clash` → `strike` → `finishHold`).
- `Y = 1680..1920`: Bottom `240px` Reels/Shorts safe zone (no critical UI or sprites).

## Scenario JSON

```json
{
  "version": 2,
  "seed": "oqok-20270101:0",
  "fighters": ["amaterasu", "zora"],
  "winner": "amaterasu",
  "pattern": "clash",
  "attackRank": "S",
  "thinkingMs": 4500,
  "clashMs": 2800,
  "strikeMs": 1500,
  "finishHoldMs": 1200,
  "stage": 6
}
```

| Field | Type | Default | Notes |
|---|---|---|---|
| `fighters` | `[FighterId, FighterId]` | `["amaterasu", "zora"]` | Supported: `amaterasu`, `zora`, `lux`. |
| `winner` | `FighterId` | `fighters[0]` | Guaranteed winner of the duel. |
| `pattern` | `'instant' \| 'clash' \| 'counter'` | `'clash'` | `instant` (S-rank god-speed burst), `clash` (blade/fan tug-of-war reversal), `counter` (`JUST GUARD!` counterattack). |
| `attackRank` | `'S' \| 'A' \| 'B'` | `'S'` | Displayed on decisive strike callout. |
| `thinkingMs` | `number` | `4500` | Standoff thinking window (`countdown` `3→2→1` fires in final 1.8s). |
| `clashMs` | `number` | `2800` | Rush / clash / guard-counter sequence duration. |
| `strikeMs` | `number` | `1500` | Decisive finishing slash, hitstop, and KO animation. |
| `finishHoldMs` | `number` | `1200` | Winner celebration hold before `finished: true`. |
| `stage` | `1..8` | `6` | Selects stage background & BGM track metadata. |

## Audio Event Timeline & Suggested Repository Assets

| Event `type` | Payload Fields | Suggested Repository Asset |
|---|---|---|
| `bgm` (`start`/`stop`) | `action`, `track` (`stage1`–`stage8`) | `asset/audio/BGM/stage6.mp3` (matches `stage`) |
| `thinking_start` | `atMs` | *(optional tension cue / voiceover trigger)* |
| `countdown` | `value` (`3 \| 2 \| 1`), `atMs` | `asset/audio/SE/timer.mp3` or `asset/audio/SE/click.mp3` |
| `clash_start` | `pattern`, `atMs` | `asset/audio/SE/jump.mp3` |
| `guard` | `defender`, `justGuard`, `atMs` | `asset/audio/SE/landing.mp3` |
| `strike` | `winner`, `attackRank`, `pattern`, `atMs` | `asset/audio/SE/kurai.mp3` |
| `finish` | `winner`, `atMs` | `asset/correct/levelUpLv3.mp3` or `asset/audio/SE/correct_answer.mp3` |
