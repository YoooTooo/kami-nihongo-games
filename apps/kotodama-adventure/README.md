# Kotodama Adventure (v0.2)

An exploration, awakening, and collection side-scrolling action game built with Canvas 2D and build-free native ES modules.

> **Concept:** 90% Play, 10% Learning — explore multi-route shrine stages, solve contemplative Japanese puzzles to unlock relics and secrets, awaken through three forms, and collect hidden Japanese cultural treasures.

## Run locally

From the repository root, start a local static server:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000/apps/kotodama-adventure/` in a browser.

## Controls

| Action | Desktop (Keyboard) | Touch (Mobile / Tablet) |
|---|---|---|
| Move Left / Right | `A` / `D` or `←` / `→` | Slide the left Virtual Stick left / right |
| Drop through Platform | Hold `↓` or `S` on wood/cloud platforms | Hold straight down on the Virtual Stick (strict downward cone + short hold to prevent accidental diagonal drops) |
| Jump (variable height) | `Space` | Tap / hold `JUMP` |
| Fly (mid-air toggle) | Tap `Space` in mid-air to toggle flight ON/OFF; steer freely with `↑↓←→` / `WASD` | Tap `JUMP` in mid-air to toggle flight ON/OFF (no need to keep holding); steer freely in 2D with the Virtual Stick |
| Normal / Dash Attack | Tap `J` or `Z`. Hold left or right and tap repeatedly to chain dashes. | Tap `ATK`. Tilt stick left/right and tap `ATK` repeatedly to chain dashes. |
| Hover shot | Tap `J` or `Z` while flying. | While flying, tap `ATK` to fire hover shots toward enemies ahead. |
| Uppercut | Hold `↑` or `W` + `J` / `Z` (ground, jump, or flight). | Hold `↑` on the Virtual Stick + `ATK` (ground, jump, or flight). |
| Power / Special Attack | After awakening, charge `J` for 0.467 s and release, or press `K` / `X` | After awakening, hold `ATK` for 0.467 s and release |
| Read hint / Clear at Goal | Jump into 💬 from below. Use `E` (or `↑` at the torii). | Hit 💬 from below. Tap `ACT` at the torii. |
| Quiz Answers | `1–4`, `Backspace` (Sentence), `Enter` / `Space` (Continue), `Esc` (Back to Explore) | Tap choices / tiles |
| Mute Sound & Speech | Top-right `🔊 / 🔇` button | Top-right `🔊 / 🔇` button |

- Changing tabs, losing focus, rotating the screen, or opening a puzzle releases all held inputs cleanly.
- **Landscape-first on smartphones:** Touch devices in landscape use full-bleed `100vw × 100dvh` framing with safe-area-aware staggered thumb controls (`◀ ▶` on the left, `ATK` + `JUMP` + perched contextual `ACT` on the right) and an optional fullscreen toggle (`⛶`, shown where supported). Opening in portrait on a touch device displays a dismissible rotate-to-landscape guide (auto-pausing physics until rotated or dismissed for the session).

## Architecture & Editing Data

| File | Responsibility |
|---|---|
| `index.html` | Responsive layout, modals (Title/Stage Select, Contemplative Puzzle, Signboard Hint, Clear/PERFECT Result, 72-item Collection), and multi-touch pad |
| `data.js` | Master definitions: `FORMS`, `MOTIONS`, `ENEMY_TYPES` (10 enemies), `SPECIAL_ITEMS`, `COLLECTIBLE_CATALOG` (72 Japanese items), `FLYING_OBJECTS` |
| `stage.js` | Stage definitions (`STAGES`) with terrain, decor, signboards, stage riddles, breakables, `?` blocks, collectibles, enemies, checkpoints, and `validateStage()` |
| `questions.json` | Contemplative N5 question bank supporting `choice`, `amidakuji`, `sentence`, and `item-order` |
| `puzzles.js` | Puzzle modal renderers + deterministic `traceAmidakuji()` shared between visual SVG and validation |
| `save.js` | Isolated versioned `localStorage` persistence (`kotodama-adventure:save:v1`), separate from game state |
| `render.js` | Horizontal + vertical camera Canvas 2D renderer, sprite/motion mapping, pixel-art fallback glyphs, HUD |
| `game.js` | Fixed-timestep (`1/120s`) physics, flight gauge, combat hitboxes & projectiles, enemy AI, riddles, pickups |
| `audio.js` | Lazy-loaded repo SE (`asset/audio/SE/`) + Web Audio synth effects + `ja-JP` speech synthesis |

## Form, Skill & Existing Motion Mapping

| Form | Base Strip (`asset/charactor/amaterasu/`) | Flight Capacity | Break Power | Skill ID | Input | Motion Asset (`asset/charactor/amaterasu/motions/`) | Damage | Cooldown |
|---|---|---:|---:|---|---|---|---:|---:|
| **Lux** (`lux`) | `lux.png` (14×256, flight frames 11–12) | 2.0s | 1 (Wood) | `lux-slash` | Tap Attack | `lux.png` + crescent slash overlay | 1 | 0.28s |
| **Lux** (`lux`) | `lux.png` | 2.0s | 1 (Wood) | `lux-dash` | Move + Attack | `lux.png` + dash impulse | 1 | 0.36s |
| **Amaterasu** (`amaterasu`) | `nomal.png` (14×256, flight frames 11–12) | 4.0s | 2 (Rock) | `ama-cutter` | Tap Attack | `cutter.webp` (5×256) | 2 | 0.25s |
| **Amaterasu** (`amaterasu`) | `nomal.png` | 4.0s | 2 (Rock) | `ama-god-speed` | Move + Attack | `god-speed.webp` (5×265) | 2 | 0.34s |
| **Amaterasu** (`amaterasu`) | `nomal.png` | 4.0s | 2 (Rock) | `ama-wave` | Hold Attack / `K` | `wave.webp` (5×256) + Sun Orb projectile | 2 | 0.48s |
| **Goddess Amaterasu** (`goddess`) | `super.png` (14×256, flight frames 11–12) | 8.0s | 3 (Seal) | `god-cutter` | Tap Attack | `cutter.webp` (5×256) | 3 | 0.22s |
| **Goddess Amaterasu** (`goddess`) | `super.png` | 8.0s | 3 (Seal) | `god-speed-burst` | Move + Attack | `god-speed.webp` (5×265) | 3 | 0.30s |
| **Goddess Amaterasu** (`goddess`) | `super.png` | 8.0s | 3 (Seal) | `god-holy-ray` | Hold Attack / `K` | `holy-ray.webp` (5×256) + wide AoE + piercing orb | 4 | 0.55s |

## Enemy Catalog & AI Mapping (All 10 Types with Real Sprites)

All 10 enemy sprite strips are stored under `asset/enemy/optimized/<id>.webp` as `8 × 128×128 px` transparent lossless WebP strips (**frames 0–3**: movement, **frame 4**: damage recoil, **frames 5–7**: golden purification dissolve):

| Enemy ID | Name | Family | AI Behavior | Stompable | Harmful | HP | Sprite Strip (`asset/enemy/optimized/`) |
|---|---|---|---|---|---|---:|---|
| `oni` | 小鬼 (Ko-Oni) | Yokai | `patrol` | Yes | Yes | 2 | `oni.webp` (4 move + 1 hit + 3 purify) |
| `karakasa` | からかさ小僧 (Karakasa) | Yokai | `hop` | No | Yes | 2 | `karakasa.webp` (4 hop + 1 hit + 3 purify) |
| `hitodama` | 人魂 (Hitodama) | Yokai | `float` | No | Yes | 1 | `hitodama.webp` (4 float + 1 hit + 3 purify) |
| `kegare-flame` | ちび穢・炎 | Chibi-Kegare | `patrol` | Yes | Yes | 1 | `kegare-flame.webp` (4 move + 1 hit + 3 purify) |
| `kegare-smoke` | ちび穢・煙 | Chibi-Kegare | `float` | No | Yes | 1 | `kegare-smoke.webp` (4 float + 1 hit + 3 purify) |
| `kegare-horn` | ちび穢・一本角 | Chibi-Kegare | `charge` (with `!` windup) | No | Yes | 2 | `kegare-horn.webp` (4 move + 1 hit + 3 purify) |
| `kegare-mark` | ちび穢・紋章 | Chibi-Kegare | `patrol` (slow) | Yes | Yes | 2 | `kegare-mark.webp` (4 move + 1 hit + 3 purify) |
| `kegare-tail` | ちび穢・しっぽ | Chibi-Kegare | `hop` | Yes | Yes | 1 | `kegare-tail.webp` (4 hop + 1 hit + 3 purify) |
| `kegare-ears` | ちび穢・耳付き | Chibi-Kegare | `patrol` (fast) | Yes | Yes | 1 | `kegare-ears.webp` (4 move + 1 hit + 3 purify) |
| `kegare-pink` | ちび穢・ピンク | Chibi-Kegare | `hop` (squash/stretch) | No | No (harmless) | 1 | `kegare-pink.webp` (4 hop + 1 hit + 3 purify) |

## Stage 1 Items, Collectibles & Routes

The Collection catalog (`COLLECTIBLE_CATALOG`) registers all **72 Japanese cultural items** across 9 categories. Stage 1 places 5 collectibles plus 2 relics, 1 key, and healing dango:

| Category | ID | Name | Placement / Source | Requirement |
|---|---|---|---|---|
| Collectible (1/5) | `omamori` | お守り (Omamori Charm) | Entrance wood ledge (`x=275, y=318`) | Lux |
| Collectible (2/5) | `daruma` | だるま (Daruma Doll) | Behind Lv1 Wooden Crate (`x=655, y=300`) | Lux Attack (`breakPower >= 1`) |
| Collectible (3/5) | `onigiri` | おにぎり (Onigiri) | Underground Cellar behind Lv2 Rock (`x=2410, y=624`) | Amaterasu (`breakPower >= 2`) |
| Collectible (4/5) | `kitsune-mask` | 狐のお面 (Kitsune Mask) | Awakening High Ledge behind Lv2 Rock (`x=2405, y=224`) | Amaterasu (`breakPower >= 2`) |
| Collectible (5/5) | `maneki-neko` | 招き猫 (Maneki-Neko) | Sky Sanctuary behind Lv3 Seal (`x=3785, y=-136`) | Goddess Amaterasu (`breakPower >= 3` + 8s flight) |
| Awakening Relic 1 | `relic-mirror` | 八咫鏡 (Sacred Mirror) | Sakura 3-jump stage riddle (`x=1320`) OR `?` Block #3 (`n5-order-01`) | Lux |
| Key | `key-shrine` | 神社の鍵 (Shrine Key) | Granted directly by the gold Underground Cellar `?` Block #4 (`n5-items-01`) | Lux |
| Awakening Relic 2 | `relic-magatama` | 八尺瓊勾玉 (Sun Magatama) | High Ledge Locked `?` Block #7 (`n5-amida-02`, consumes Shrine Key on solve) | Amaterasu + Shrine Key |
| Consumable | `heal-dango` | 回復だんご (Healing Dango) | Reward from non-key `?` blocks (distinct green `+♥` badge) | Any |

### Verified Routes (Zero Softlocks)

- **Normal CLEAR Route:** Start as **Lux** (`x=100`) → run/jump across `y=444`/`396` terrain → skip all `?` blocks & collectibles → reach Goal Torii (`x=4100`) → press `E` / `↑` / `ACT` to **CLEAR** with 0 answers and 0 collectibles.
- **PERFECT Route:** Collect `omamori` & collect `daruma` on the wooden platform (Lux) → solve Sakura 3-jump riddle or `?` Block #3 for **Sacred Mirror (Amaterasu)** → enter Underground Cellar (`x=1800..1900`), solve `?` Block #4 for **Shrine Key**, break cellar rock for `onigiri` → fly to High Ledge (`y=260`), break rock for `kitsune-mask` → unlock `?` Block #7 with Shrine Key for **Sun Magatama (Goddess Amaterasu)** → fly up Sky Sanctuary cloud platforms, break Lv3 Seal for `maneki-neko` → interact with Goal Torii for **★ PERFECT CLEAR ★**.

## Placeholder Assets & Future Scope

- **Real repo assets used:** `lux.png`, `nomal.png`, `super.png`, `cutter.webp`, `wave.webp`, `god-speed.webp`, `holy-ray.webp`, all 10 enemy strips under `asset/enemy/optimized/*.webp`, `background/1.webp`, `torii.webp`, `kanban.webp`, `sakura.webp`, `take.webp`, `andon.webp`, `jizou.webp`, `kirikabu.webp`, `kibako.webp`, `kasa-cloud.webp`, `balloon.webp`, and `asset/audio/SE/*.mp3`.
- **Procedural pixel placeholders (ready for sprite drop-in):** 72 miniature cultural item glyphs, Lv2 cracked rock & Lv3 shrine seal.
- **Out of scope for v0.2:** Additional stages beyond Stage 1, bosses, companion pets/gacha, shared currency, online multiplayer, cloud save sync.
