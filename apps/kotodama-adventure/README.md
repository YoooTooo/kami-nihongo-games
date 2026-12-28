# Kotodama Adventure

An independent browser-playable side-scrolling action game MVP. It uses Canvas 2D and local HTML, CSS, and JavaScript without adding a build step or external dependencies.

## Run locally

From the repository root, start a local static server:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000/apps/kotodama-adventure/` in a browser.

## Controls

- Move left and right with **A / D** or the **← / →** keys.
- Jump with **Space**, **W**, or **↑** (tap for a short hop, hold for a full jump; includes coyote time and jump buffering).
- On touch devices, hold the on-screen direction buttons and tap or hold jump. Direction and jump can be used together.
- Choose a quiz answer with **1–4** or by selecting an answer button. Press **Enter** or **Space** to start, continue, or retry (and **Esc** on the clear screen to return to title).
- Toggle sound effects and Japanese speech with the top-right **🔊 / 🔇** button.

Portrait mode places the controls below the stage. Landscape mode overlays them at the sides. Changing tabs or rotating the screen releases held controls.

## Editing content

`questions.json` contains the five sample questions. Each question has a stable `id`, four choices with unique IDs, a `correctChoiceId`, and an explanation. Stage question blocks refer to those IDs in the stage data.

`stage.js` defines ground segments, floating platforms, checkpoints, question blocks, and the goal. Keep question block IDs aligned with `questions.json`. The game uses a 960 × 540 logical canvas and scales it to fit the browser viewport.

## MVP scope

The MVP includes title, movement and jumping, scrolling camera, platforms and gaps, question blocks, retryable quizzes, in-run kotodama and coin rewards, checkpoints, a three-kotodama goal, clear screen, and retry/title actions. The player uses the existing Amaterasu strip. Scenery uses placeholder geometry. Enemies, persistent save data, backend services, and shared currency are outside this MVP.
