# Amaterasu Learning Runner — Development Guide

## Overview

Amaterasu Learning Runner is a mobile-first, endless-runner-style Japanese kana learning game. The player listens to a kana sound, compares it with the displayed character, and reserves a jump when the two match.

The project is currently a static single-page application. There is no bundler or package manager: the game markup, styles, state, audio control, rendering, and gameplay logic live in `index.html`.

- Production: <https://yoootooo.github.io/kami-nihongo-games/>
- Deployment: GitHub Pages from `main`
- Main entry point: `index.html`
- Rendering: Canvas 2D plus HTML controls and overlays
- Supported UI languages: English, Japanese, Spanish, Chinese, Korean

## Local development

Serve the repository through a local HTTP server rather than opening `index.html` directly. Browser audio behavior and asset loading are more reliable over HTTP.

Example:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000/`.

Basic validation after JavaScript changes:

```sh
node --check <(sed -n '/<script>/,/<\/script>/p' index.html | sed '1d;$d')
git diff --check
```

## Repository structure

```text
index.html                     Main game
docs/DEVELOPMENT.md            Developer documentation
AGENTS.md                      Context and rules for AI coding agents
asset/
  audio/
    BGM/                       Title and stage music
      stage5/                  Horror ambience and doll cues
    SE/                        UI, jump, landing, damage, timer, correct sounds
    kana/                      Kana pronunciation assets and source manifest
      amaterasu/               Active Hiragana MP3s (Basic and Extended)
  background/                  Original PNGs and runtime-optimized WebPs
  charactor/                   Character sprite strips (legacy spelling retained)
    amaterasu/
    zora/
  correct/                     Power-up and milestone sounds
  fonts/                       Japanese typeface
  object/
    optimized/                 Runtime obstacle WebPs
```

Do not rename the existing `charactor` directory even though the spelling is nonstandard; all runtime references and asset conventions currently use it.

## Character motion assets

Attack, stance, and effect sprites are under `asset/charactor/amaterasu/motions/` and `asset/charactor/zora/motions/`. The shared catalog at `asset/charactor/motions.json` maps character and motion IDs to transparent WebP atlases and their ordered frames. Each entry includes the Japanese motion name and the original PNG filename.

Resolve `image` relative to the catalog URL and load it when the motion is needed. For Canvas, read each frame's source rectangle and draw it at the character or effect position using its pixel origin. Playback speed and looping are set by the game.

```js
const { x, y, w, h, originX, originY } = motion.frames[frameIndex];
ctx.drawImage(atlas, x, y, w, h,
  actorX - originX * scale, actorY - originY * scale, w * scale, h * scale);
```

Amaterasu's cutter, wave, guard, and dash use one row each from their shared source sheet. The full-width beam is one frame. Zora's combo sheet has a shared attack sequence. The combo uses source frames 1–8 and the book-strike uppercut uses frames 3–12, including the landing.

Rinne has separate left- and right-facing stand and walk clips. Her attack sheets face right and are flipped for left-facing attacks. Use `loadRinneMotion(motion, facing)` from `asset/js/rinne-motion.mjs` to prepare a Canvas clip, then call its `draw(ctx, { frameIndex, x, y, scale, attackStart })`. Pass the original ground coordinates as `attackStart: { x, y }` throughout the attack so the bag stays where Rinne put it. The bag is drawn in front when she faces right and behind when she faces left. Stand, walk, and bag hammer already show the held bag in their sprites.

Rinne's transformed form, Jelrinne, is registered as `jelrinne` in the catalog. Call `loadRinneMotion(motion, facing, "jelrinne")` for her stand, walk, dark impact, dark hammer, taunt, and dark mist animations. The dark hammer uses the held bag in the sprite. Other attacks and taunt reuse Rinne's grounded bag with the same facing-dependent draw order.

Jelrinne's taunt has an optional laugh loop on frames 5 and 6. The catalog stores the inclusive zero-based range in `loop.startFrame` and `loop.endFrame`. Pass `{ loopRepeats: 3 }` as the fourth argument to `loadRinneMotion("taunt", facing, "jelrinne", { loopRepeats: 3 })` to repeat those two frames three additional times before frames 7 and 8. Use the returned `frameCount` for playback. The default is one pass through all eight frames.

Yuri (`yuri`) and Momoka (`momoka`) each have independent left- and right-facing stand and walk clips and six bag attack frames. The shared attack and effect clips are under `yuri-momoka`. Load `loadDoubleBagAttack()` from `asset/js/yuri-momoka-motion.mjs` for their synchronized double bag attack. Call `draw(ctx, { frameIndex, enemyX, groundY, scale, separation })` to position Yuri on the left facing right and Momoka on the right facing left. The optional separation controls each character's distance from the target.

For Cursed Home Run, use `cannon-standby` while the pair waits, `cannon-loaded` during the bonus question, `cannon-teacher-launch` after a correct answer, and `cannon-teacher-misfire` after an incorrect answer. The misfire atlas includes extra vertical space for the teacher's upward motion. Draw all four using the same scale and each frame's ground origin.

Kaisei's normal, ninja, and god clips are registered as `kaisei`, `kaisei-ninja`, and `kaisei-god`. Load a clip with `loadKaiseiMotion(motion, facing, form)` from `asset/js/kaisei-motion.mjs`, then call `draw(ctx, { frameIndex, x, y, scale, cloneX, targetX })`. The form values are `normal`, `ninja`, and `god`.

The ninja and god forms use `teleport` to disappear and `teleport-return` to reappear. Both clips share the same atlas with the return frames in reverse order. `shadow-return-claw` plays the supplied shadow return pose sequence and then draws the shared claw effect at `targetX` while keeping Kaisei visible. `shadow-clone` plays the hand signs and then uses the teleport return frames at `cloneX`, with Kaisei remaining at `x`. Keep drawing the final frame while the clone should stay visible. Gameplay controls the clone's lifetime and collision.

## Current game flow

1. The title screen displays language and handedness options.
2. The first run in a browser session opens the guided tutorial.
3. A `3 → 2 → 1 → GO!` countdown freezes the runner and background.
4. During the countdown, Lux remains on frame 1 (standing).
5. After `GO!`, normal walking animation begins.
6. Each question plays the target kana twice and shows either the same or a different kana.
7. The player presses JUMP when sound and text match, or waits when they differ.
8. The result screen lists both correct and incorrect cards. Tapping a result card speaks it once.

The question match sequence uses a balanced shuffled deck. The kana sound deck contains all 46 basic hiragana and does not repeat a sound until the deck has been exhausted. Displayed mismatch characters favor the least-used characters to reduce visual bias.

## Kana and speech

The active mode currently uses these 46 basic hiragana:

```text
あいうえお かきくけこ さしすせそ たちつてと
なにぬねの はひふへほ まみむめも やゆよ
らりるれろ わをん
```

Hiragana and Katakana share fixed MP3 files under `asset/audio/kana/amaterasu/`. The sources include VOICEPEAK `Japanese Female 2` and the December 13, 2026 recordings for 12 Basic and 27 Extended sounds. Both sources were converted through Applio `amaterasu.pth`, split on the silent gaps, and normalized. Basic contains 46 files and Extended contains 58; the two scripts reuse the same pronunciations without duplicating audio.

- Game questions and replay button: play the fixed file twice with a short pause.
- Result cards: speak once.
- Files load on demand; the game does not preload all 104 files at startup.
- `ん` and `へ` come from the December 13 recordings. `は` and `を` were generated from `ハ` and `ヲ` to prevent particle readings.
- While speaking, BGM continues at an absolute volume of 1% and returns to its configured level afterward.
- Web Speech is the fallback if a fixed kana MP3 cannot be played.

The older Wikimedia files elsewhere under `asset/audio/kana/` are retained for reference but are not the active Hiragana source.

## Characters and animation

### Amaterasu

Files:

- `asset/charactor/amaterasu/lux.png`
- `asset/charactor/amaterasu/nomal.png`
- `asset/charactor/amaterasu/super.png`

Each file is a 14-frame horizontal strip, 3584 × 256 px. Each frame is 256 × 256 px.

| Frame | Use |
|---:|---|
| 1 | Standing |
| 2–5 | Walking |
| 6 | Jump |
| 7 | Landing |
| 8 | Obstacle hit |
| 9 | Falling into a hole |
| 10 | Power-up |
| 11 | Power-up end |
| 12 | Floating |
| 13 | Floating dash / stage movement |
| 14 | Defeated |

Form selection is combo-based:

- Combo 0–2: Lux
- Combo 3–19: normal Amaterasu
- Combo 20+: super Amaterasu

Stage transitions use frames 12 and 13 from the current form, not always Lux.

The source strips may contain a solid pale background. On image load, the game removes pale pixels connected to the outside edge using an offscreen canvas. Assets that already contain alpha bypass this pass.

### Zora and Katakana mode

Zora assets under `asset/charactor/zora/` drive Katakana mode. They load lazily as each animation is needed. The cyan source background is removed on load by the connected-background canvas pass.

Zora uses a dedicated motion map rather than Amaterasu's fixed 14-frame indexing. Ground, ascent, apex, descent, and landing frames are selected explicitly; in particular, scooter takeoff frames must not be included in its ground loop.

Available strips:

| Asset group | Frames |
|---|---:|
| Sweatsuit walk | 8 |
| Sweatsuit jump | 8 |
| Sweatsuit damage | 5 |
| Sweatsuit motor | 2 |
| Sweatsuit → uniform | 8 |
| Uniform walk | 8 |
| Uniform jump | 8 |
| Uniform damage | 5 |
| Uniform motor | 2 |
| Uniform → scooter | 8 |
| Scooter damage | 7 |
| Scooter dash/jump | 12 |

The title screen provides Hiragana/Katakana and Basic/Extended selectors:

- Hiragana mode uses Amaterasu and the existing hiragana deck.
- Katakana mode uses Zora and the equivalent 46-character katakana deck.
- Zora progresses from sweatsuit to uniform to scooter according to combo/power state.
- Results, tutorial wording, replay, balancing, and speech must follow the selected script mode.

Basic contains the 46 standard kana. Extended contains 58 voiced, semi-voiced, and contracted sounds. The title runner uses normal Amaterasu for Hiragana and uniform Zora for Katakana.

## Sharing and brand links

- The title screen shares the game URL. The result screen places sharing below the scores and above kana review. The main action shares a 1080 × 1920 PNG when the image is ready and the browser supports file sharing. It otherwise uses text and the game URL, with clipboard fallback when Web Share is unavailable.
- Result sharing includes Instagram, X, WhatsApp, Facebook, and LINE, plus separate Save my achievement and Copy Link actions. The PNG is generated on demand when saving. Instagram starts a download and copies the link for use in a post. When clipboard access fails, the status message provides selectable share content.
- Result praise uses the correct-answer thresholds in `asset/js/runner-achievements.js`. The final evolution milestone takes priority, followed by a flawless run with at least one answer.
- The result banner links directly to the shrine home at <https://kamixnihongo.com/> and includes a query parameter that identifies the runner. Its ToyoLinks map preview uses `asset/banner/toylinks-preview.webp`. The speech bubble promotes other games and daily omikuji. The localized link label reads “Visit my website: Kami × Nihongo!” in English.
- The banner’s chest-up Amaterasu portraits come from the supplied `3.png` and `4.png`, combined left to right in `asset/banner/amaterasu-home-portrait.webp`. The result screen alternates frames 3 and 4 every 600 ms. When reduced motion is requested, it shows frame 3 only.
- A compact `KAMIXNIHONGO.COM` wordmark is used until the supplied logo is added as a repository asset.

## Stage structure

| Stage | Start distance | Theme | Background |
|---:|---:|---|---|
| 1 | 0 | Shrine | `1.webp` |
| 2 | 700 | Cherry road | `2.webp` |
| 3 | 1600 | Hokusai wave / bridge | `3.webp` |
| 4 | 2800 | Mt. Fuji | `4-01.webp`, `4-02.webp` |
| 5 | 4300 | Rural horror | `5-00.webp`–`5-14.webp` |
| 6 | 6200 | Kyoto | `6.webp` |
| 7 | 8500 | Yomi | `7.webp` |
| 8 | 11300 | Sage village / endless | `8.webp` |

Stage 3 draws a CSS/canvas-style bridge surface. Stage 8 draws a thin cloud path so the lower background remains visible.

### Stage transitions

Stage transitions deliberately stop the question system before changing scenes:

1. When the stage boundary is near, no new question may start (`STAGE_QUESTION_GUARD_DISTANCE`).
2. At transition preparation, the question timer, speech, answer input, and obstacle are cancelled.
3. If the character is airborne, only the jump physics continues.
4. The landing sound and landing frame complete.
5. Frame 12 floats, then frame 13 dashes off-screen.
6. During this animation the next background, obstacle set, and BGM are loaded.
7. Current BGM continues through the movement animation.
8. The new BGM and next question start after the transition completes.

## Obstacles

Runtime obstacle images are WebP files under `asset/object/optimized/`. Only the current stage obstacle set is loaded initially; the next stage is loaded during the transition.

Depth objects contain two horizontal frames. The back half is drawn before the player and the front half after the player so Amaterasu appears to pass through structures such as torii gates and signs.

Placeholder vector rocks and gates are only fallback rendering for an image decode/load failure; normal stage lists use assigned assets.

## Audio

### BGM

All BGM is under `asset/audio/BGM/`.

- Title and stages 1–6: 30-second loop-friendly files.
- Stage 7: 40 seconds.
- Stage 8: approximately 60 seconds and unchanged.
- Loop files use a 2-second end-to-start crossfade.
- Encoding: 48 kbps MP3.
- Normal stage volume: 5%.
- Stage 5 wind chime base: 40%.
- Title volume: 12.5%.
- The speaker button toggles BGM only; it does not mute speech or sound effects.

Stage 5 uses `stage5/fuurin.mp3` as the base and adds:

- `bird.mp3`: occasional random bird cry.
- `ningyo_apprear.mp3`: doll first appears.
- `ningyo_comming.mp3`: doll approaches.
- `ningyo_up.mp3`: doll close-up.

### Sound effects

Important files under `asset/audio/SE/`:

- `click.mp3`: any enabled HTML button.
- `jump.mp3`: actual jump start.
- `landing.mp3`: actual landing.
- `correct_answer.mp3`: normal correct answer.
- `kurai.mp3`: damage.
- `timer.mp3`: start/question countdown.

The button click sound is independent from the BGM toggle.

## Performance strategy

The repository retains original assets, but the browser should load optimized runtime assets only.

- Backgrounds use 1200 px-wide, quality-55 WebP files.
- Runtime backgrounds total roughly 3.0 MB rather than loading roughly 62 MB of PNGs.
- BGM loads lazily: title or current stage only.
- Next stage music/background/obstacles load during the transition.
- Correct sounds load only when first needed.
- Obstacles load per stage rather than all at startup.

When adding assets, avoid `preload='auto'` for entire collections. Create or assign the media source only when the current or next state needs it.

## Input and pause behavior

- Jump: round on-screen button, Space, or Arrow Up.
- Left-handed mode swaps the question and jump sides.
- Pause menu supports resume, tutorial, handedness switch, title, and give up.
- Tutorial and start countdown freeze movement.
- The pause button is disabled during start and stage-transition animations.

## Network co-op

`2 PLAYERS` is a two-device WebRTC co-op mode. The host controls Amaterasu (P1), and the guest controls Zora (P2). Both devices render both lanes, but each device shows only one JUMP button for its local character. The host authoritatively controls questions, obstacles, HP, combo, score, and distance; the guest sends input and renders host snapshots.

The reusable TypeScript SDK is under `packages/multiplayer/`, the runner-specific adapter is under `packages/runner-adapter/`, and the signaling Worker is under `workers/signaling/`. The browser bundle used by the static game is `asset/js/kami-multiplayer.js`.

Local multiplayer requires the signaling Worker and a local web server:

```sh
npm run dev:signaling
npx vite --host 0.0.0.0 --port 5173
```

Production multiplayer uses `https://kami-nihongo-signaling.kamixnihongo.workers.dev`, assigned to `window.KAMI_SIGNALING_URL` before the game initializes. The Worker runs on Cloudflare's Free plan; `workers/signaling/wrangler.jsonc` allows the GitHub Pages origin and the two local development origins.

## Publishing

Changes pushed to `main` trigger the GitHub Pages deployment workflow. The deployment can be checked with:

```sh
gh run list --limit 1
gh run watch RUN_ID --exit-status
```

Only stage files relevant to a change. Preserve unrelated local and untracked files.

