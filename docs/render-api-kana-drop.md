# Kana Drop — Video Render API v2

`kana-drop-render.html` is a deterministic, Playwright-driven video-rendering entry point (`1080 × 1920`, fixed `30fps` = `1000 / 30` ms step) for vertical confusable-kana/word listening videos.

## Entry Point & Canvas

- **Entry HTML**: [`kana-drop-render.html`](../kana-drop-render.html) (`?manual=1`)
- **Canvas Selector**: `#stage` (`width="1080" height="1920"`)
- **Renderer Script**: [`asset/js/video-render/kana-drop-page.js`](../asset/js/video-render/kana-drop-page.js)
- **Simulation Module**: [`packages/video-render/src/kana-drop.js`](../packages/video-render/src/kana-drop.js)
- **Sample Scenario**: [`examples/kana-drop-sample.json`](../examples/kana-drop-sample.json)
- **Global API**: `window.KamiGameVideoRender` (also aliased as `window.KamiQuizRaceRender`)

## Safe Zones (`1080 × 1920`)

- `Y = 0..328`: Clean dark gradient header reserve (no text/debug overlays) for `nihongo-content-engine`.
- `Y = 346..438`: Compact Question progress pips, Combo/FEVER indicator, and Score HUD.
- `Y = 438..1680`: 4-lane falling 16-bit pixel shrine cards (`木札`) + player character weaving around confusables to catch the spoken target, evolving to Super Amaterasu / Scooter Zora at `3 COMBO! FEVER!!`.
- `Y = 1680..1920`: Bottom `240px` Reels/Shorts safe zone.

## Scenario JSON

```json
{
  "version": 2,
  "seed": "kanadrop-20270101:0",
  "mode": "katakana",
  "character": "amaterasu",
  "questions": [
    { "targetText": "シ", "decoys": ["ツ", "ン", "ソ"], "fallMs": 5000, "catchMs": 4000 },
    { "targetText": "ぬ", "decoys": ["め", "ね", "れ"], "fallMs": 5000, "catchMs": 4000 },
    { "targetText": "ソ", "decoys": ["ン", "シ", "ツ"], "fallMs": 5000, "catchMs": 4000 },
    { "targetText": "あ", "decoys": ["お", "め", "ぬ"], "fallMs": 5000, "catchMs": 4000 }
  ],
  "finishHoldMs": 1200
}
```

| Field | Type | Default | Notes |
|---|---|---|---|
| `mode` | `'hiragana' \| 'katakana' \| 'words' \| 'kanji'` | `'katakana'` | Sets default stage background (`1`, `2`, `6`, `8`). |
| `character` | `'amaterasu' \| 'zora'` | `'amaterasu'` | Evolves to Super / Scooter at `combo >= 3` (`FEVER`). |
| `stage` | `1..8` | derived from `mode` | Optional explicit background/BGM stage override. |
| `questions` | `Array<{ targetText, decoys, fallMs, catchMs }>` | 4 confusables | 1–8 sequential listening rounds. `question_start` fires at each round start so the content engine can play pronunciation 2×. |
| `finishHoldMs` | `number` | `1200` | Final combo summary celebration hold before `finished: true`. |

## Audio Event Timeline & Suggested Repository Assets

| Event `type` | Payload Fields | Suggested Repository Asset |
|---|---|---|
| `bgm` (`start`/`stop`) | `action`, `track` | `asset/audio/BGM/stage2.mp3` (matches `stage`) |
| `question_start` | `index`, `targetText`, `atMs` | `asset/audio/kana/amaterasu/*.mp3` (pronunciation 2×) |
| `move` | `index`, `kind` (`scan \| commit`), `atMs` | `asset/audio/SE/click.mp3` |
| `catch_correct` | `index`, `combo`, `targetText`, `score`, `atMs` | `asset/audio/SE/correct_answer.mp3` |
| `fever` | `combo`, `atMs` | `asset/correct/levelUpLv3.mp3` |
| `finish` | `score`, `combo`, `atMs` | `asset/correct/levelUpLv4.mp3` |
