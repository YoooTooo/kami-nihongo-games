# Grammar Battle — Video Render API v2

`grammar-battle-render.html` is a deterministic, Playwright-driven video-rendering entry point (`1080 × 1920`, fixed `30fps` = `1000 / 30` ms step) for fill-in-the-blank particle/conjugation streak KO videos.

## Entry Point & Canvas

- **Entry HTML**: [`grammar-battle-render.html`](../grammar-battle-render.html) (`?manual=1`)
- **Canvas Selector**: `#stage` (`width="1080" height="1920"`)
- **Renderer Script**: [`asset/js/video-render/grammar-battle-page.js`](../asset/js/video-render/grammar-battle-page.js)
- **Simulation Module**: [`packages/video-render/src/grammar-battle.js`](../packages/video-render/src/grammar-battle.js)
- **Sample Scenario**: [`examples/grammar-battle-sample.json`](../examples/grammar-battle-sample.json)
- **Global API**: `window.KamiGameVideoRender` (also aliased as `window.KamiQuizRaceRender`)

## Safe Zones (`1080 × 1920`)

- `Y = 0..328`: Clean dark gradient header reserve (no text/debug overlays) for `nihongo-content-engine`.
- `Y = 346..454`: Dual-fighter HP bars, Round badge (`R 1/3`), and STREAK counter.
- `Y = 454..1205`: Shrine battle stage (`amaterasu` vs `zora`) with melee attacks (`-20`) and final-round STREAK BONUS beam (`-30` → KO).
- `Y = 1210..1650`: Fill-in-the-blank sentence display + 2×2 RPG choice grid with animated thinking cursor (`cursor_move`).
- `Y = 1680..1920`: Bottom `240px` Reels/Shorts safe zone.

## Scenario JSON

```json
{
  "version": 2,
  "seed": "grammar-20270101:0",
  "fighters": ["amaterasu", "zora"],
  "stage": 2,
  "rounds": [
    {
      "sentenceWithBlank": "電車（　）学校へ行きます。",
      "choices": [
        { "id": "a", "text": "で" },
        { "id": "b", "text": "に" },
        { "id": "c", "text": "を" },
        { "id": "d", "text": "が" }
      ],
      "correctId": "a",
      "thinkMs": 4500
    }
  ],
  "attackMs": 1750,
  "finishHoldMs": 1200
}
```

| Field | Type | Default | Notes |
|---|---|---|---|
| `fighters` | `[FighterId, FighterId]` | `["amaterasu", "zora"]` | Attacker (`fighters[0]`) vs Opponent (`fighters[1]`). |
| `rounds` | `Array<{ sentenceWithBlank, choices, correctId, thinkMs }>` | 3 N5 particle rounds | 1–5 rounds. Earlier rounds deal `20` damage; the final round deals `30` (`STREAK BONUS`) to knock enemy HP to `0`. |
| `attackMs` | `number` | `1750` | Attack & damage animation duration per round. |
| `finishHoldMs` | `number` | `1200` | Victory hold before `finished: true`. |
| `stage` | `1..8` | `2` | Background & BGM stage selector. |

## Audio Event Timeline & Suggested Repository Assets

| Event `type` | Payload Fields | Suggested Repository Asset |
|---|---|---|
| `bgm` (`start`/`stop`) | `action`, `track` | `asset/audio/BGM/stage2.mp3` (matches `stage`) |
| `round_start` | `index`, `round`, `sentenceWithBlank`, `atMs` | `asset/audio/SE/timer.mp3` (short cue) |
| `cursor_move` | `index`, `choiceId`, `atMs` | `asset/audio/SE/click.mp3` |
| `select_correct` | `index`, `choiceId`, `atMs` | `asset/audio/SE/correct_answer.mp3` |
| `attack` | `index`, `damage`, `streak`, `atMs` | `asset/audio/SE/kurai.mp3` |
| `streak_ko` | `index`, `damage`, `streak`, `atMs` | `asset/correct/levelUpLv3.mp3` + `asset/audio/SE/kurai.mp3` |
| `finish` | `winner`, `streak`, `atMs` | `asset/correct/levelUpLv4.mp3` |
