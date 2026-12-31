# Use the editor as a Mac program

[日本語](../DESKTOP.md) · **English** · [Chinese (Traditional)](../zh-TW/DESKTOP.md) · [Chinese (Simplified)](../zh-CN/DESKTOP.md)

You can build the editor as a Mac program. Double-click `Mochi Live2D.app` and it opens, without a browser. It is made with [Tauri](https://tauri.app), which is written in Rust.

It shows the same `dist/index.html` as the browser. There is no second version of the editor, so building the program again is all it takes after a change.

> The built-in Aiko cannot be used on streams or passed on without written permission. The icon shows her as well. See the [artwork license](../../LICENSE-ASSETS).

## What differs from a browser

| What | In the program |
| --- | --- |
| Saving files | The Mac asks where a file goes. It gets its name only once it is whole, so a failure does not damage the file that was there |
| Questions before renaming and deleting | Asked in the page |
| The address for OBS | The program puts a copy of the page into `~/Library/Application Support/io.github.projectaiko.mochi-live2d/obs/`, and OBS opens that one. The character goes on in OBS after the program is closed |
| A window that is covered, minimized or hidden | Rust keeps the time, so what goes to OBS and to the output window does not slow down |
| Links to other sites | Open in your browser |
| Characters and settings | Kept apart from those in your browser. To move them, press **Back up project** in the browser and **Restore as new** in the program |

The tracking by the camera still loads its models from the internet, and does not work without it.

## Build the program

You need Rust (in `~/.cargo`) and Node.js 22 or later. Build the page in the folder of the repository first:

```sh
npm install
npm run build
```

Then build the program in `desktop/`:

```sh
cd desktop
npm install
npm run build
```

The first time takes a few minutes, later ones about one. `Mochi Live2D.app` ends up in `desktop/`. Compiling uses four cores. Set `CARGO_BUILD_JOBS` for another number.

The program is not ready to be handed out. It is signed for your own computer only and not notarized by Apple, and it does not yet contain the licenses of the Rust libraries in it. The Mac may ask for the camera and the microphone again each time you build it.

## Check it

Run these in `desktop/`:

```sh
npm run check                 # everything, with the unit tests in Rust
node check.js page output     # only some of it
```

| Name | What it checks |
| --- | --- |
| `page` | Saving, importing, renaming, deleting, the menus in four languages, links, and the copy for OBS |
| `keys` | That ⌘Z, ⇧⌘Z and ⌘A count once, in the page and in a field |
| `output` | The output window, and its speed while the editor is covered, minimized or hidden |
| `camera` | The real tracking with a picture of a face. `MATERIAL` names a folder with `face.jpg` |
| `mock` | The way to the camera and the microphone, with those that WebKit has for tests |
| `keep` | That a change made just before the end is there again |
| `speed`, `long`, `obs` | Only when you name them: the speed of the preview, a minute in the background, and a real OBS |

The check opens real windows, of which only a corner shows at the lower right of the screen, and closes them again. It uses folders of its own, so your characters and settings stay as they are, and it never turns on your camera. Run `output`, `speed` and `long` by themselves, because they measure time. On a busy computer `output` can fail although nothing is wrong.

## Files

| File | What it does |
| --- | --- |
| [main.rs](../../desktop/src-tauri/src/main.rs) | Opens the window and remembers its place |
| [bridge.js](../../desktop/src-tauri/src/bridge.js) | Gives the page what a browser has and a program lacks: saving, questions, a clock |
| [files.rs](../../desktop/src-tauri/src/files.rs) | Writes files, large ones piece by piece |
| [output.rs](../../desktop/src-tauri/src/output.rs) | The copy for OBS, the output window, and links |
| [pace.rs](../../desktop/src-tauri/src/pace.rs) | The clock for windows that nobody sees |
| [menu.rs](../../desktop/src-tauri/src/menu.rs) | The menus, in the language of the page |
| [words/](../../desktop/src-tauri/words/) | What the Mac shows when it asks for the camera and the microphone |
| [icon.js](../../desktop/icon/icon.js) | Paints the icon |

There is only a version for the Mac so far (macOS 14 or later). Parts of the code allow for Windows, but nobody has compiled or tried it there.
