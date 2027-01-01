# Cursed Home Run — Video Render API v2

`cursed-home-run-render.html` is a deterministic, Playwright-driven video-rendering entry point (`1080 × 1920`, fixed `30fps` = `1000 / 30` ms step) for 3-question speed-charge & sky-cannon launch videos.

## Entry Point & Canvas

- **Entry HTML**: [`cursed-home-run-render.html`](../cursed-home-run-render.html) (`?manual=1`)
- **Canvas Selector**: `#stage` (`width="1080" height="1920"`)
- **Renderer Script**: [`asset/js/video-render/cursed-home-run-page.js`](../asset/js/video-render/cursed-home-run-page.js)
- **Simulation Module**: [`packages/video-render/src/cursed-home-run.js`](../packages/video-render/src/cursed-home-run.js)
- **Sample Scenario**: [`examples/cursed-home-run-sample.json`](../examples/cursed-home-run-sample.json)
- **Global API**: `window.KamiGameVideoRender` (also aliased as `window.KamiQuizRaceRender`)

## Safe Zones (`1080 × 1920`)

- `Y = 0..328`: Clean dark gradient header reserve (no text/debug overlays) for `nihongo-content-engine`.
- `Y = 346..448`: Charge Power + Launch Speed HUD (`charge` phase) transitioning seamlessly into Distance + Altitude odometer HUD (`launch` / `flight` / `finishHold`).
- `Y = 448..1680`: Shrine cannon charge deck + 3-question choice box (`charge`) → Cannon fire & multi-sky altitude flight (`sunset` → `starry-clouds` → `blue-planets` → `immortal-sky`) with animated sky objects & ground bounces (`launch` / `flight`) → Distance record celebration (`finishHold`).
- `Y = 1680..1920`: Bottom `240px` Reels/Shorts safe zone.

## Scenario JSON

```json
{
  "version": 2,
  "seed": "homerun-20270101:0",
  "questions": [
    {
      "prompt": "電車",
      "target": "でんしゃ",
      "choices": [
        { "id": "a", "text": "でんしゃ" },
        { "id": "b", "text": "てんしゃ" },
        { "id": "c", "text": "でんちゃ" }
      ],
      "correctId": "a",
      "thinkMs": 3500
    }
  ],
  "targetDistanceMeters": 640,
  "flightMs": 8600,
  "finishHoldMs": 1500
}
```

| Field | Type | Default | Notes |
|---|---|---|---|
| `questions` | `Array<{ prompt, target, choices, correctId, thinkMs }>` | 3 N5 kanji readings | 1–5 charge questions; each hit raises charge gauge & launch speed. |
| `targetDistanceMeters` | `number` | `640` | Exact final landing distance (`120`–`1800` m). |
| `hitHoldMs` | `number` | `1100` | Celebration surge between charge questions. |
| `launchMs` | `number` | `800` | Cannon explosion & liftoff duration. |
| `flightMs` | `number` | `8600` | Sky flight + 3 bounce/skid touches before landing. |
| `finishHoldMs` | `number` | `1500` | Distance record banner hold before `finished: true`. |

## Audio Event Timeline & Suggested Repository Assets

| Event `type` | Payload Fields | Suggested Repository Asset |
|---|---|---|
| `bgm` (`start`/`stop`) | `action`, `track` (`stage1`) | `asset/audio/BGM/stage1.mp3` |
| `question_start` | `index`, `prompt`, `target`, `atMs` | `asset/audio/SE/click.mp3` |
| `charge_hit` | `index`, `power`, `speedMs`, `atMs` | `asset/audio/SE/correct_answer.mp3` or `asset/correct/levelUpLv2.mp3` |
| `cannon_fire` | `power`, `speedMs`, `atMs` | `asset/audio/SE/jump.mp3` |
| `bounce` | `bounceIndex`, `distanceMeters`, `atMs` | `asset/audio/SE/landing.mp3` |
| `finish` | `distanceMeters`, `atMs` | `asset/correct/levelUpLv4.mp3` |
