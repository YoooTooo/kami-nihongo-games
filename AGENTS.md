# AI Agent Context — Amaterasu Learning Runner

Read this file before modifying the project. For human-facing technical details, also read `docs/DEVELOPMENT.md`.

## Project facts

- This is a static mobile-first browser game deployed from `main` to GitHub Pages.
- Production URL: <https://yoootooo.github.io/kami-nihongo-games/>
- The active production runner is `index.html`. It contains HTML, CSS, and all runner JavaScript.
- The runner itself remains build-free, while the repository uses npm workspaces for shared TypeScript packages, multiplayer, and prototype games under `apps/`.
- Do not move the root runner or change its production URL while extracting shared code.
- Canvas renders the world and sprites; HTML renders controls, menus, tutorial, and results.
- Keep the existing directory spelling `asset/charactor/`.

## Required working practices

- Preserve unrelated changes and untracked files. Never stage the entire repository indiscriminately.
- In particular, do not delete or casually commit `amaterasu-learning-runner-core-v01.html` or `asset/charactor/amaterasu/lux-original.png` unless the user explicitly requests it.
- Newly added user assets may be untracked. Inspect them before deciding whether they belong to the current change.
- Use optimized runtime assets where available; keep original PNGs as source material.
- Do not reintroduce eager loading of all BGM, backgrounds, correct sounds, characters, or obstacle images.
- The upper-right speaker control mutes BGM only. Speech and sound effects must continue.
- After JavaScript changes run:

```sh
node --check <(sed -n '/<script>/,/<\/script>/p' index.html | sed '1d;$d')
git diff --check
```

- Commit only files in scope. Push to `main` when the user asks for implementation; verify the GitHub Pages run when possible.

## Current confirmed behavior

- UI languages: EN, JA, ES, ZH, KO. English is the default.
- Current learning script: 46 basic hiragana.
- Sounds are drawn from a shuffled 46-character deck with no repeats until the deck is exhausted.
- Displayed mismatch characters prioritize the least-used characters.
- Hiragana and Katakana questions share the fixed `amaterasu.pth` MP3 set (Female 2 and recorded sources), repeated twice; Web Speech is only a load-error fallback.
- Result cards speak once.
- The fixed kana set contains 46 Basic and 58 Extended sounds under `asset/audio/kana/amaterasu/`; both scripts reuse the same pronunciation files.
- BGM stays at absolute 1% during speech rather than stopping.
- Tutorial and `3, 2, 1, GO!` freeze the world.
- Lux uses standing frame 1 during the start countdown and walks only after it ends.
- Stage-transition order is strict: stop question/speech/input → finish airborne physics → landing sound/frame → float frame 12 → dash frame 13 → new stage → next question.
- Current-stage BGM continues during the transition and switches only when the new stage begins.
- No question may start within `STAGE_QUESTION_GUARD_DISTANCE` of the next stage.
- Stage-transition frames come from the current Amaterasu form (`lux`, `normal`, or `super`).
- `2 PLAYERS` is a two-device WebRTC mode: host=P1 Amaterasu, guest=P2 Zora. Both devices render both lanes, each device has one local JUMP button, and the host is authoritative for questions and game state.
- Multiplayer code is separated into `packages/multiplayer/`, `packages/runner-adapter/`, and `workers/signaling/`. The static game loads the generated `asset/js/kami-multiplayer.js` bundle.
- Production signaling is deployed at `https://kami-nihongo-signaling.kamixnihongo.workers.dev` on the Cloudflare Free plan. Local multiplayer uses the Worker on port 8787 and the game on port 5173.

## Audio paths and policy

- BGM root: `asset/audio/BGM/` (not `asset/BGM/`).
- SE root: `asset/audio/SE/`.
- BGM is lazy-loaded by current/next stage.
- Title/stages 1–6 are 30-second, 48 kbps loop files; stage 7 is 40 seconds; stage 8 remains approximately 60 seconds.
- Normal BGM volume is 5%; stage 5 wind chime is 40%; title is 12.5%.
- Button clicks use `click.mp3`; jump and landing use their corresponding SE files.

## Character conventions

Amaterasu strips are 14 × 256 px frames in a 3584 × 256 px image:

```text
1 stand
2–5 walk
6 jump
7 land
8 hit
9 fall
10 power-up
11 power-end
12 float
13 float-dash
14 defeated
```

Amaterasu forms:

- combo 0–2: `lux.png`
- combo 3–19: `nomal.png`
- combo 20+: `super.png`

## Hiragana/Katakana and Zora modes

The title screen has two independent selections: learning script and learning set.

### Product behavior

- Hiragana mode keeps Amaterasu and the current 46 hiragana.
- Katakana mode uses Zora and the corresponding 46 basic katakana.
- Basic contains 46 standard kana; Extended contains 58 voiced, semi-voiced, and contracted sounds.
- The selected mode must affect questions, replay speech, tutorial wording where needed, results, retry, and character rendering.
- Keep UI language selection separate from learning-script selection.
- Preserve the balanced-deck behavior in both modes.
- Zora should progress by power/combo: sweatsuit → uniform → scooter.

### Available Zora files

All are 256 px-high horizontal strips under `asset/charactor/zora/`:

```text
sweatsuit_walk.png          8 frames
sweatsuit_jump.png          8 frames
sweatsuit_damage.png        5 frames
sweatsuit_motor.png         2 frames
sweatsuit_to_uniform.png    8 frames
uniform_walk.png            8 frames
uniform_jump.png            8 frames
uniform_damage.png          5 frames
uniform_motor.png           2 frames
uniform_to_scooter.png      8 frames
scooter_damage.png          7 frames
scooter_dash_jump.png      12 frames
```

Zora does not follow the Amaterasu 14-frame single-strip contract. Implement a separate animation descriptor/renderer instead of forcing these files into `CHARACTER_FRAMES`.

Zora images load lazily through a dedicated animation map. Do not force them into the Amaterasu 14-frame contract. The title runner displays normal Amaterasu in Hiragana mode and uniform Zora in Katakana mode.

## Brand and sharing

- Website URL: <https://kamixnihongo.com/>.
- Share controls use the Web Share API with clipboard fallback.
- Result praise uses the correct-answer thresholds in `asset/js/runner-achievements.js`, with overrides for final evolution and flawless runs. Result images are generated on demand.
- The result banner uses the ToyoLinks shrine preview and a dedicated two-frame chest-up portrait at `asset/banner/amaterasu-home-portrait.webp`. Keep its loop in frame order 3 → 4 and show only frame 3 when reduced motion is requested.
- The user wants the supplied logo displayed, but the original image still needs to be placed in the repository (suggested path: `asset/brand/kamixnihongo.png`). Do not synthesize or redraw the brand logo.

Do not guess individual Zora frame semantics beyond the file-level names if a visual decision affects gameplay. Inspect the strips and, when necessary, ask the user which frames should represent standing, landing, defeated, and stage movement.

