# Nihongo Maou — Video Render API v2

`nihongo-maou-render.html` is a deterministic, Playwright-driven video-rendering entry point (`1080 × 1920`, fixed `30fps` = `1000 / 30` ms step) for boss-intent comeback kanji RPG videos.

## Entry Point & Canvas

- **Entry HTML**: [`nihongo-maou-render.html`](../nihongo-maou-render.html) (`?manual=1`)
- **Canvas Selector**: `#stage` (`width="1080" height="1920"`)
- **Renderer Script**: [`asset/js/video-render/nihongo-maou-page.js`](../asset/js/video-render/nihongo-maou-page.js)
- **Simulation Module**: [`packages/video-render/src/nihongo-maou.js`](../packages/video-render/src/nihongo-maou.js)
- **Sample Scenario**: [`examples/nihongo-maou-sample.json`](../examples/nihongo-maou-sample.json)
- **Global API**: `window.KamiGameVideoRender` (also aliased as `window.KamiQuizRaceRender`)

## Safe Zones (`1080 × 1920`)

- `Y = 0..328`: Clean dark gradient header reserve (no text/debug overlays) for `nihongo-content-engine`.
- `Y = 346..464`: Boss HP bar + pulsing danger intent warning tag (`⚠ 予告`).
- `Y = 464..1275`: Yomi boss arena (`roppi_genma` / `o_oni` vs 3-character party: Amaterasu + Zora + Kaisei-God), featuring `enemy_intent` danger alert → `thinking` → Amaterasu awakening & `holy-ray` golden beam boss defeat!
- `Y = 1280..1650`: Sealed kanji reading RPG command box (2–3 choices) → awakened skill banner.
- `Y = 1680..1920`: Bottom `240px` Reels/Shorts safe zone.

## Scenario JSON

```json
{
  "version": 2,
  "seed": "maou-20270101:0",
  "boss": "roppi_genma",
  "bossName": "六臂言魔",
  "enemyIntentLabel": "言霊大崩壊 (999 DMG!)",
  "skillName": "天照・言霊浄化光",
  "prompt": "準備",
  "choices": [
    { "id": "a", "text": "じゅんび" },
    { "id": "b", "text": "じゅんぴ" },
    { "id": "c", "text": "しゅんび" }
  ],
  "correctId": "a",
  "enemyIntentMs": 1500,
  "thinkingMs": 4500,
  "skillCastMs": 3500,
  "finishHoldMs": 1500,
  "stage": 7
}
```

| Field | Type | Default | Notes |
|---|---|---|---|
| `boss` | `'roppi_genma' \| 'o_oni'` | `'roppi_genma'` | `roppi_genma` (`many-armed-storyteller.png`, un-mirrored kanji plaques) or `o_oni` (`kishin.png`). |
| `bossName` | `string` | `'六臂言魔'` | Displayed in Boss HUD & defeat banner. |
| `enemyIntentLabel` | `string` | `'言霊大崩壊 (999 DMG!)'` | Shown in warning banner & Boss HUD. |
| `skillName` | `string` | `'天照・言霊浄化光'` | Awakened ultimate skill callout. |
| `prompt` | `string` | `'準備'` | Target kanji shown in RPG command frame. |
| `choices` | `Array<{ id, text }>` | 3 reading choices | 2–3 reading choices for the RPG command menu. |
| `correctId` | `string` | `'a'` | Locked in at end of `thinking`. |
| `enemyIntentMs` | `number` | `1500` | Boss threat warning phase. |
| `thinkingMs` | `number` | `4500` | Player reading thinking window. |
| `skillCastMs` | `number` | `3500` | Lock-in → Awaken → Beam hit (`9999`) → Boss shatter. |
| `finishHoldMs` | `number` | `1500` | Victory hold before `finished: true`. |
| `stage` | `1..8` | `7` | Background & BGM stage selector. |

## Audio Event Timeline & Suggested Repository Assets

| Event `type` | Payload Fields | Suggested Repository Asset |
|---|---|---|
| `bgm` (`start`/`stop`) | `action`, `track` | `asset/audio/BGM/stage7.mp3` (matches `stage`) |
| `enemy_intent` | `boss`, `label`, `atMs` | `asset/audio/SE/timer.mp3` |
| `thinking_start` | `atMs` | `asset/audio/SE/click.mp3` |
| `skill_select` | `choiceId`, `skillName`, `atMs` | `asset/audio/SE/correct_answer.mp3` |
| `awaken` | `character`, `atMs` | `asset/correct/levelUpLv3.mp3` |
| `skill_hit` | `damage`, `skillName`, `atMs` | `asset/audio/SE/jump.mp3` + `asset/audio/SE/kurai.mp3` |
| `boss_defeat` | `boss`, `atMs` | `asset/correct/levelUpLv4.mp3` |
| `finish` | `winner`, `atMs` | `asset/correct/levelUpLv5.mp3` |
