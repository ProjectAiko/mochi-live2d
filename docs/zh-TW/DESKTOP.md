# Mac 和 Windows 程式

[日本語](../DESKTOP.md) · [English](../en/DESKTOP.md) · **Chinese (Traditional)** · [Chinese (Simplified)](../zh-CN/DESKTOP.md)

編輯器也有 Mac 和 Windows 的程式版，不需要瀏覽器就能開。Windows 版目前是測試版。用的是 Rust 寫的 [Tauri](https://tauri.app)。

畫面和功能直接用網頁版的 `dist/index.html`，沒有另外寫一份，所以網頁改了以後重新製作，程式就會跟著更新。

> 內建的 Aiko 未經書面許可不得用於直播或轉發，程式圖示畫的也是 Aiko。詳見[素材授權](../../LICENSE-ASSETS)。

## 下載

### Mac

到[最新版本的頁面](https://github.com/ProjectAiko/mochi-live2d/releases/latest)，下載檔名結尾是 `mac-arm64.zip` 的檔案。需要 Apple 晶片（M1 以後）的 Mac 和 macOS 14 以上。

1. 點兩下 zip 解壓縮，把 `Mochi Live2D.app` 移到「應用程式」檔案夾。
2. 打開程式。因為沒有經過 Apple 公證，第一次 Mac 會跳出警告、不讓它開。請關掉警告，不要丟到垃圾桶。
3. 打開「系統設定」→「隱私權與安全性」，向下捲動，按「強制打開」。警告再次出現時按「打開」。

同一個版本只要做一次。不想這樣做的話，可以用功能相同的[瀏覽器版](https://projectaiko.github.io/mochi-live2d/)。

要更新時，用新下載的程式取代舊的就好，角色和設定都會留著。Mac 可能會再問一次鏡頭和麥克風的權限。

各個函式庫的授權文字放在程式裡的 `Contents/Resources/licenses/`（在程式上按右鍵，選「顯示套件內容」）。

### Windows（測試版）

到[最新版本的頁面](https://github.com/ProjectAiko/mochi-live2d/releases/latest)，下載檔名結尾是 `windows-x64.zip` 的檔案。需要 64 位元的 Windows 11，不用安裝。

1. 在 zip 上按右鍵，選「解壓縮全部」，放到你喜歡的資料夾。
2. 打開 `Mochi Live2D.exe`。
3. 程式沒有發行者簽章，第一次可能會出現「Windows 已保護您的電腦」。按「其他資訊」→「仍要執行」就能打開。

電腦開著「智慧應用程式控制」時，Windows 不會讓它執行，也沒辦法只放行這一個程式，請改用[瀏覽器版](https://projectaiko.github.io/mochi-live2d/)。

這一版在 GitHub 的 Windows 主機上自動檢查過。Windows 10、真的鏡頭和麥克風、有獨立顯示卡的電腦都還沒試過，遇到問題請到 [Issues](https://github.com/ProjectAiko/mochi-live2d/issues) 告訴我們。

畫面是用 Microsoft Edge WebView2 顯示的，Windows 11 已經內建。電腦裡沒有時，程式會告訴你去哪裡下載。

要更新時，用新的檔案取代解壓縮出來的舊檔就好，角色和設定都會留著。各個函式庫的授權文字在一起附上的 `licenses` 資料夾。

## 使用電腦上的 AI

在 Mac 程式按右上角的「AI」，就能請電腦上的 AI 程式調整角色的設定，或重新畫圖層。不需要 API 金鑰，用的是你在那個 AI 的訂閱額度。操作方式見[請 AI 修改角色](./README.md#請-ai-修改角色)。

| AI 程式 | 調整設定 | 看角色的圖 | 重畫圖層 |
| --- | --- | --- | --- |
| Claude Code | 可以 | 可以 | 不行 |
| Codex | 可以 | 可以 | 可以 |
| Antigravity | 可以 | 不行 | 不行 |
| OpenCode | 可以 | 不行 | 不行 |

重畫圖層一定要有 Codex，一張大約一分鐘。回答和畫圖可以分開選，例如由 Claude Code 回答、由 Codex 畫圖。

打開「使用的 AI」，會看到電腦上有哪些 AI 程式。還沒安裝的會顯示安裝方式。需要登入時按「登入」，會打開「終端機」，再照它的說明登入。編輯器不會看到你的密碼。

AI 程式只負責回答。每次都從一個空的暫存資料夾開始，用完就刪掉，讀取檔案、執行指令和上網的功能都會關掉。它收到的是你寫的文字、最近的對話、角色的設定和圖片，再傳給它的公司處理。

[和角色聊天](./README.md#和角色聊天)不會用到這些程式，仍然需要 API 金鑰或 Ollama。Windows 程式目前不能使用電腦上的 AI 程式，請用自己的 API 金鑰。

## 和瀏覽器不同的地方

| 項目 | 程式裡的做法 |
| --- | --- |
| 視窗最上面那一列 | 頁面最上面那一列就是標題列，拖曳可以移動視窗，點兩下可以改變大小。Windows 的縮小、放大、關閉按鈕排在最右邊 |
| 存檔 | 跳出系統的存檔視窗。寫完才換成正式檔名，中途失敗不會弄壞舊檔 |
| 改名、刪除前的詢問 | 用頁面裡的對話框 |
| OBS 的網址 | 程式打開時，把網頁複製一份到 `~/Library/Application Support/io.github.projectaiko.mochi-live2d/obs/`（Mac）或 `%APPDATA%\io.github.projectaiko.mochi-live2d\obs\`（Windows），OBS 讀那一份。程式關掉後，OBS 裡的角色仍會動 |
| 視窗被蓋住、縮小或隱藏 | 改由 Rust 計時，送到 OBS 和輸出視窗的動作不會變慢 |
| 外部連結 | 用平常的瀏覽器開 |
| 請 AI 修改角色 | Mac 用[電腦上的 AI 程式](#使用電腦上的-ai)，不需要 API 金鑰。Windows 和瀏覽器一樣，用你自己的金鑰 |
| 角色和設定 | 和瀏覽器裡的分開存。要搬過來，請在瀏覽器按「備份角色專案」，再到程式裡按「還原為新角色」 |

鏡頭追蹤的模型仍然從網路載入，沒有網路時不能用鏡頭追蹤。

## 製作程式

需要 Rust（裝在 `~/.cargo`）和 Node.js 22 以上，Windows 還要裝 Visual Studio 的 C++ 建置工具。先在儲存庫的資料夾做好網頁：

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

第一次要幾分鐘，之後約一分鐘。做好的檔案會放在 `desktop/`：Mac 是 `Mochi Live2D.app`，Windows 是安裝檔和免安裝的 zip。編譯只用 4 個核心，要改就設 `CARGO_BUILD_JOBS`。

在 Mac 要連給別人下載的 zip 一起做，請執行 `npm run build -- zip`。

程式沒有經過 Apple 公證，也沒有發行者簽章，在別人的電腦上[第一次開會跳出警告](#下載)。每次重新製作後，Mac 可能會再問一次鏡頭和麥克風的權限。

要在 GitHub 上製作並檢查 Windows 版，請手動執行 [desktop-windows.yml](../../.github/workflows/desktop-windows.yml)。

## 檢查

在 `desktop/` 執行：

```sh
npm run check                 # 全部，包含 Rust 的單元測試
node check.js page output     # 只檢查其中幾項
```

| 名稱 | 檢查什麼 |
| --- | --- |
| `page` | 存檔、匯入、改名、刪除、四種語言的選單、外部連結、給 OBS 的那一份 |
| `bar` | 當成標題列的最上面那一列：視窗按鈕的位置，以及視窗變窄時不會蓋住頁面的按鈕 |
| `keys` | ⌘Z、⇧⌘Z、⌘A（Windows 是 Ctrl）在頁面和文字欄位裡各算一次 |
| `output` | 輸出視窗的開關，以及編輯器被蓋住、縮小、隱藏時的速度 |
| `camera` | 用一張臉的照片跑真正的追蹤模型（要用 `MATERIAL` 指定放 `face.jpg` 的資料夾） |
| `mock` | 鏡頭和麥克風的權限流程，用 WebKit 和 WebView2 自己的假裝置 |
| `ai` | 請 AI 修改角色：調整、重畫、套用和停止，用假的 AI 程式，不會用掉你的額度（只有 Mac） |
| `keep` | 改完馬上關掉，下次打開還在 |
| `speed`、`long`、`obs` | 要指定名稱才會跑：畫面更新速度、隱藏一分鐘、連到真的 OBS |

檢查會開真的視窗，但只在螢幕右下角露出一點點，跑完自己關。它用另外的資料夾，不會動到平常的角色和設定，也不會開真的鏡頭。`output`、`speed`、`long` 會量速度，請單獨跑。電腦很忙時，`output` 可能沒問題也會失敗。

## 檔案

| 檔案 | 用途 |
| --- | --- |
| [main.rs](../../desktop/src-tauri/src/main.rs) | 開視窗，記住大小和位置 |
| [bridge.js](../../desktop/src-tauri/src/bridge.js) | 補上網頁在程式裡缺的功能：存檔、詢問、計時 |
| [title_bar.rs](../../desktop/src-tauri/src/title_bar.rs) | 讓頁面最上面那一列變成標題列，Windows 專用的部分在 [title_bar/windows.rs](../../desktop/src-tauri/src/title_bar/windows.rs) |
| [files.rs](../../desktop/src-tauri/src/files.rs) | 寫檔案，大檔分段寫 |
| [output.rs](../../desktop/src-tauri/src/output.rs) | 給 OBS 的那一份、輸出視窗、外部連結 |
| [pace.rs](../../desktop/src-tauri/src/pace.rs) | 視窗看不見時的計時 |
| [ai/](../../desktop/src-tauri/src/ai/) | 找出電腦上的 AI 程式，把問題交給它們，再收回答案和圖片（只有 Mac） |
| [menu.rs](../../desktop/src-tauri/src/menu.rs) | Mac 螢幕上方的選單，跟著頁面的語言換 |
| [words/](../../desktop/src-tauri/words/) | Mac 詢問權限時顯示的說明，四種語言 |
| [icon.js](../../desktop/icon/icon.js) | 用 Aiko 畫程式圖示 |

目前有 Apple 晶片的 Mac 版（macOS 14 以上），和 64 位元的 Windows 版（x64，測試版）。
