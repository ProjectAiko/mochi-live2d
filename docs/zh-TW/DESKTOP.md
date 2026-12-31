# 做成 Mac 程式

[日本語](../DESKTOP.md) · [English](../en/DESKTOP.md) · **Chinese (Traditional)** · [Chinese (Simplified)](../zh-CN/DESKTOP.md)

可以把編輯器做成 Mac 程式，點兩下 `Mochi Live2D.app` 就會開，不需要瀏覽器。用的是 Rust 寫的 [Tauri](https://tauri.app)。

畫面和功能直接用網頁版的 `dist/index.html`，沒有另外寫一份，所以網頁改了以後重新製作，程式就會跟著更新。

> 內建的 Aiko 未經書面許可不得用於直播或轉發，程式圖示畫的也是 Aiko。詳見[素材授權](../../LICENSE-ASSETS)。

## 和瀏覽器不同的地方

| 項目 | 程式裡的做法 |
| --- | --- |
| 存檔 | 跳出 Mac 的存檔視窗。寫完才換成正式檔名，中途失敗不會弄壞舊檔 |
| 改名、刪除前的詢問 | 用頁面裡的對話框 |
| OBS 的網址 | 程式打開時，把網頁複製一份到 `~/Library/Application Support/io.github.projectaiko.mochi-live2d/obs/`，OBS 讀那一份。程式關掉後，OBS 裡的角色仍會動 |
| 視窗被蓋住、縮小或隱藏 | 改由 Rust 計時，送到 OBS 和輸出視窗的動作不會變慢 |
| 外部連結 | 用平常的瀏覽器開 |
| 角色和設定 | 和瀏覽器裡的分開存。要搬過來，請在瀏覽器按「備份角色專案」，再到程式裡按「還原為新角色」 |

鏡頭追蹤的模型仍然從網路載入，沒有網路時不能用鏡頭追蹤。

## 製作程式

需要 Rust（裝在 `~/.cargo`）和 Node.js 22 以上。先在儲存庫的資料夾做好網頁：

```sh
npm install
npm run build
```

再到 `desktop/` 製作程式：

```sh
cd desktop
npm install
npm run build
```

第一次要幾分鐘，之後約一分鐘。做好的 `Mochi Live2D.app` 會放在 `desktop/`。編譯只用 4 個核心，要改就設 `CARGO_BUILD_JOBS`。

目前還不適合直接發給別人：程式只有給自己電腦用的簽章，沒有經過 Apple 公證，也還沒附上裡面各個 Rust 函式庫的授權文字。每次重新製作後，Mac 可能會再問一次鏡頭和麥克風的權限。

## 檢查

在 `desktop/` 執行：

```sh
npm run check                 # 全部，包含 Rust 的單元測試
node check.js page output     # 只檢查其中幾項
```

| 名稱 | 檢查什麼 |
| --- | --- |
| `page` | 存檔、匯入、改名、刪除、四種語言的選單、外部連結、給 OBS 的那一份 |
| `keys` | ⌘Z、⇧⌘Z、⌘A 在頁面和文字欄位裡各算一次 |
| `output` | 輸出視窗的開關，以及編輯器被蓋住、縮小、隱藏時的速度 |
| `camera` | 用一張臉的照片跑真正的追蹤模型（要用 `MATERIAL` 指定放 `face.jpg` 的資料夾） |
| `mock` | 鏡頭和麥克風的權限流程，用 WebKit 自己的假裝置 |
| `keep` | 改完馬上關掉，下次打開還在 |
| `speed`、`long`、`obs` | 要指定名稱才會跑：畫面更新速度、隱藏一分鐘、連到真的 OBS |

檢查會開真的視窗，但只在螢幕右下角露出一點點，跑完自己關。它用另外的資料夾，不會動到平常的角色和設定，也不會開真的鏡頭。`output`、`speed`、`long` 會量速度，請單獨跑。電腦很忙時，`output` 可能沒問題也會失敗。

## 檔案

| 檔案 | 用途 |
| --- | --- |
| [main.rs](../../desktop/src-tauri/src/main.rs) | 開視窗，記住大小和位置 |
| [bridge.js](../../desktop/src-tauri/src/bridge.js) | 補上網頁在程式裡缺的功能：存檔、詢問、計時 |
| [files.rs](../../desktop/src-tauri/src/files.rs) | 寫檔案，大檔分段寫 |
| [output.rs](../../desktop/src-tauri/src/output.rs) | 給 OBS 的那一份、輸出視窗、外部連結 |
| [pace.rs](../../desktop/src-tauri/src/pace.rs) | 視窗看不見時的計時 |
| [menu.rs](../../desktop/src-tauri/src/menu.rs) | 螢幕上方的選單，跟著頁面的語言換 |
| [words/](../../desktop/src-tauri/words/) | Mac 詢問權限時顯示的說明，四種語言 |
| [icon.js](../../desktop/icon/icon.js) | 用 Aiko 畫程式圖示 |

目前只有 Mac 版（macOS 14 以上）。程式碼有留 Windows 的寫法，但沒有在 Windows 上編譯或測試過。
