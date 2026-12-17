# Mochi Live2D Studio

[日本語](../../README.md) · **English** · [Chinese (Traditional)](../../docs/zh-TW/README.md) · [Chinese (Simplified)](../../docs/zh-CN/README.md)

Edit a layered 2D character in your browser. The included 伏見アイコ(Aiko) model has 46 layers. Adjust their placement, shape facial expressions and tune motion locally.

**v0.4.0** · [Roadmap](./ROADMAP.md)

![Mochi Live2D Studio editor walkthrough](../media/mochi-studio-demo.gif)

## Getting started

Open a built `dist/index.html` directly for offline editing. It contains the artwork and code. A Git checkout excludes `dist/`. To build it, run the following commands from the project root with Node.js 22 or newer.

```sh
npm ci
npm run build
npm test
```

The build produces `dist/index.html`, `dist/mochi.model.json` and a layered `dist/Mochi.psd`. For camera and microphone access, use HTTPS or localhost. Run `npx serve dist` and open the local URL printed in your terminal. To host it on GitHub Pages, set **Settings → Pages → Source** to **GitHub Actions**; pushing to `main` automatically builds and deploys via `.github/workflows/pages.yml`.

## Language and PSD compatibility

The editor starts in **Auto · Follow System**, selecting the first supported browser language with Japanese as the fallback. Open **Settings → Language** to switch between Auto, Japanese, English, Traditional Chinese, or Simplified Chinese.

PSD names start with a stable English ID followed by the current display name. The same layer exports as `back · Back Hair` in English and `back · 後ろ髪` in Japanese. **Keep the ID and separator** when renaming layers. Import matches the ID first, even across languages, and accepts legacy Chinese names. The build always creates a Japanese PSD.

## Aligning the back hair

1. Open the Layers tab and choose **Align layers**. Click an exposed lock on the still canvas or select Back Hair from the list. The teal guides mark the canvas center. Pink dashed guides mark the center of the layer bounds.
2. Drag or enter offsets within ±150 px on each axis. Hold Shift to constrain movement, hold Alt to bypass snapping, or press Esc to cancel. Click the canvas and use the arrow keys for 1 px steps or Shift + arrows for 10 px steps.
3. Aiko's base position already includes an 8 px correction to the left. Leave the horizontal offset at zero to keep it. Compare with **Original**, then use **Live preview** to check head turns and physics. Moving a layer preserves the PNG, warp mesh and physics settings.
4. Press ⌘/Ctrl + Z to undo. Add Shift to redo. Each drag counts as one of up to 100 steps. Switching characters or reloading clears history.

![Layer alignment editor interface](../media/mochi-layer-align.jpg)

## Saving your work

Imported artwork stays in IndexedDB and per-character edits in localStorage. Reopen the same URL in the same browser. If you see **Session only**, back up before reloading or closing the page.

- **Back up project** exports a `.mochi.json` with all 46 images, base positions, offsets, visibility, rig, warps and physics. **Restore as new** creates an independent character.
- Settings JSON contains only the edits for use with the same artwork.
- Layered PSD preserves the adjusted coordinates. Updating a character resets offsets only for replaced layers so they are applied once. PNG exports a full-size transparent still.

## Motion and tracking

- Scrub the 24-second demo, follow the mouse, use the pose sliders or XY pad, and try 12 expression presets.
- For camera tracking, face forward with eyes open and mouth closed for about one second or use calibration. If MediaPipe's 468-point tracking is unavailable, the editor switches to basic tracking. An optional microphone drives lip sync.
- Adjust nine head poses and 3×3 warp grids. Tune amplitude, stiffness, damping and wind for the hair, ears, tail, skirt and other parts.

Artwork lives in `assets/mochi/`, editor code in `src/`, build and preview scripts in `tools/`, and tests in `test/`.

## License

This project uses a split license separating source code from character artwork. See [LICENSE](../../LICENSE) for details.

- **Source code** (`src/`, `tools/`, `test/`, `.github/`, etc.): [GNU GPL v3.0](../../LICENSE-CODE)
- **Character artwork & media** (`assets/mochi/`, `docs/media/`, and generated files containing 伏見アイコ(Aiko)'s artwork): **All Rights Reserved** ([LICENSE-ASSETS](../../LICENSE-ASSETS)). Permitted solely for building, testing, and trying Mochi Live2D Studio; redistribution, streaming/VTuber use, commercial use, and AI training are prohibited without permission.
- Models, PSDs, and exports created with your own artwork remain entirely yours.
