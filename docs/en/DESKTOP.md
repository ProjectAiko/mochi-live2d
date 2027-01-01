# Use the editor as a Mac or Windows program

[日本語](../DESKTOP.md) · **English** · [Chinese (Traditional)](../zh-TW/DESKTOP.md) · [Chinese (Simplified)](../zh-CN/DESKTOP.md)

The editor is also there as a program for Mac and Windows, which opens without a browser. The one for Windows is a test version. Both are made with [Tauri](https://tauri.app), which is written in Rust.

They show the same `dist/index.html` as the browser. There is no second version of the editor, so building the programs again is all it takes after a change.

> The built-in Aiko cannot be used on streams or passed on without written permission. The icon shows her as well. See the [artwork license](../../LICENSE-ASSETS).

## Download

### Mac

Get the file whose name ends in `mac-arm64.zip` from the [latest release](https://github.com/ProjectAiko/mochi-live2d/releases/latest). You need a Mac with Apple silicon (M1 or later) and macOS 14 or later.

1. Double-click the zip file, and move `Mochi Live2D.app` to your Applications folder.
2. Open the program. It is not notarized by Apple, so the Mac shows a warning the first time and does not open it. Close the warning, without moving the program to the Trash.
3. Open **System Settings** → **Privacy & Security**, scroll down, and click **Open Anyway**. When the warning comes back, click **Open**.

You only do this once for each version. If you would rather not, use the [version for browsers](https://projectaiko.github.io/mochi-live2d/), which has the same features.

To update, replace the program with the new one. Your characters and settings stay. The Mac may ask for the camera and the microphone again.

The licenses of the libraries are inside the program, in `Contents/Resources/licenses/` (right-click it and choose **Show Package Contents**).

### Windows (test version)

Get the file whose name ends in `windows-x64.zip` from the [latest release](https://github.com/ProjectAiko/mochi-live2d/releases/latest). You need 64-bit Windows 11. There is nothing to install.

1. Right-click the zip file, choose **Extract All**, and pick any folder.
2. Open `Mochi Live2D.exe`.
3. The program is not signed, so Windows may say "Windows protected your PC" the first time. Click **More info** → **Run anyway**.

If Smart App Control is on, Windows does not open the program, and there is no way to allow a single one. Use the [version for browsers](https://projectaiko.github.io/mochi-live2d/) instead.

It is checked automatically on a Windows computer of GitHub. Nobody has tried it yet on Windows 10, with a real camera or microphone, or on a computer with a graphics card. If something does not work, please [open an issue](https://github.com/ProjectAiko/mochi-live2d/issues).

The program draws its window with Microsoft Edge WebView2, which is a part of Windows 11. If it is missing, the program tells you where to get it.

To update, replace the extracted files with the new ones. Your characters and settings stay. The licenses of the libraries are in the `licenses` folder that comes with it.

## Use the AI programs on your Mac

Press **AI** at the top right of the Mac program, and an AI program on your computer adjusts the settings of the character or redraws its layers. This needs no API key and uses the plan that you have for that AI. See [Let an AI change the character](./README.md#let-an-ai-change-the-character) for how it works.

| AI program | Adjusts settings | Sees the character | Redraws layers |
| --- | --- | --- | --- |
| Claude Code | Yes | Yes | No |
| Codex | Yes | Yes | Yes |
| Antigravity | Yes | No | No |
| OpenCode | Yes | No | No |

Redrawing layers needs Codex and takes about a minute for each drawing. You choose separately who answers and who draws, for example Claude Code for the answers and Codex for the drawings.

Open **AI in use** to see which AI programs there are on your computer, and how to install the others. If you have to sign in, the button opens Terminal, where the AI program tells you what to do. The editor never sees your password.

An AI program can only answer. Each time it starts in an empty folder that is deleted afterwards, with its tools for reading files, running commands and going online turned off. It gets what you write, the recent conversation, and the settings and pictures of the character, and sends them to its maker.

[Chatting with the character](./README.md#chat-with-the-character) does not use these programs and still needs an API key or Ollama. The Windows program cannot use the AI programs on a computer yet, so it needs your own API key.

## What differs from a browser

| What | In the program |
| --- | --- |
| The top of the window | The top row of the page is the title bar. Drag it to move the window, and double-click it to change its size. On Windows, minimize, maximize and close are at its right end |
| Saving files | The system asks where a file goes. It gets its name only once it is whole, so a failure does not damage the file that was there |
| Questions before renaming and deleting | Asked in the page |
| The address for OBS | The program puts a copy of the page into `~/Library/Application Support/io.github.projectaiko.mochi-live2d/obs/` on a Mac, or `%APPDATA%\io.github.projectaiko.mochi-live2d\obs\` on Windows, and OBS opens that one. The character goes on in OBS after the program is closed |
| A window that is covered, minimized or hidden | Rust keeps the time, so what goes to OBS and to the output window does not slow down |
| Links to other sites | Open in your browser |
| Changes by an AI | On a Mac, by the [AI programs on your computer](#use-the-ai-programs-on-your-mac), without an API key. On Windows, with your own key, as in a browser |
| Characters and settings | Kept apart from those in your browser. To move them, press **Back up project** in the browser and **Restore as new** in the program |

The tracking by the camera still loads its models from the internet, and does not work without it.

## Build the program

You need Rust (in `~/.cargo`) and Node.js 22 or later, and on Windows the C++ build tools of Visual Studio as well. Build the page in the folder of the repository first:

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

The first time takes a few minutes, later ones about one. On a Mac, `Mochi Live2D.app` ends up in `desktop/`. On Windows, an installer does, and a zip file that needs no installing. Compiling uses four cores. Set `CARGO_BUILD_JOBS` for another number.

To make the zip file for others on a Mac as well, run `npm run build -- zip`.

The program is neither notarized by Apple nor signed, so other computers [show a warning the first time](#download). A Mac may ask for the camera and the microphone again each time you build it.

To make and check the Windows program on GitHub, run [desktop-windows.yml](../../.github/workflows/desktop-windows.yml) by hand.

## Check it

Run these in `desktop/`:

```sh
npm run check                 # everything, with the unit tests in Rust
node check.js page output     # only some of it
```

| Name | What it checks |
| --- | --- |
| `page` | Saving, importing, renaming, deleting, the menus in four languages, links, and the copy for OBS |
| `bar` | The top row as the title bar: where the buttons of the window are, and that they hide none of the page in a narrow window |
| `keys` | That ⌘Z, ⇧⌘Z and ⌘A (Ctrl on Windows) count once, in the page and in a field |
| `output` | The output window, and its speed while the editor is covered, minimized or hidden |
| `camera` | The real tracking with a picture of a face. `MATERIAL` names a folder with `face.jpg` |
| `mock` | The way to the camera and the microphone, with those that WebKit and WebView2 have for tests |
| `ai` | Changes by an AI: adjusting, redrawing, applying and stopping. It uses made-up AI programs and nothing of your plan (Mac only) |
| `keep` | That a change made just before the end is there again |
| `speed`, `long`, `obs` | Only when you name them: the speed of the preview, a minute in the background, and a real OBS |

The check opens real windows, of which only a corner shows at the lower right of the screen, and closes them again. It uses folders of its own, so your characters and settings stay as they are, and it never turns on your camera. Run `output`, `speed` and `long` by themselves, because they measure time. On a busy computer `output` can fail although nothing is wrong.

## Files

| File | What it does |
| --- | --- |
| [main.rs](../../desktop/src-tauri/src/main.rs) | Opens the window and remembers its place |
| [bridge.js](../../desktop/src-tauri/src/bridge.js) | Gives the page what a browser has and a program lacks: saving, questions, a clock |
| [title_bar.rs](../../desktop/src-tauri/src/title_bar.rs) | Makes the top row of the page the title bar. What only Windows needs is in [title_bar/windows.rs](../../desktop/src-tauri/src/title_bar/windows.rs) |
| [files.rs](../../desktop/src-tauri/src/files.rs) | Writes files, large ones piece by piece |
| [output.rs](../../desktop/src-tauri/src/output.rs) | The copy for OBS, the output window, and links |
| [pace.rs](../../desktop/src-tauri/src/pace.rs) | The clock for windows that nobody sees |
| [ai/](../../desktop/src-tauri/src/ai/) | Finds the AI programs on the computer, asks them, and brings back answers and pictures (Mac only) |
| [menu.rs](../../desktop/src-tauri/src/menu.rs) | The menus of the Mac, in the language of the page |
| [words/](../../desktop/src-tauri/words/) | What the Mac shows when it asks for the camera and the microphone |
| [icon.js](../../desktop/icon/icon.js) | Paints the icon |

So far there is a version for Macs with Apple silicon (macOS 14 or later), and a test version for 64-bit Windows (x64).
