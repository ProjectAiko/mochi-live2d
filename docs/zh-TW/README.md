<h1 align="center">Mochi Live2D Studio</h1>

<p align="center">
  <a href="../../README.md">日本語</a> · <a href="../en/README.md">English</a> · <b>Chinese (Traditional)</b> · <a href="../zh-CN/README.md">Chinese (Simplified)</a>
</p>

<p align="center">
  <a href="https://github.com/ProjectAiko/mochi-live2d/actions/workflows/pages.yml"><img src="https://github.com/ProjectAiko/mochi-live2d/actions/workflows/pages.yml/badge.svg" alt="GitHub Pages 部署狀態"></a>
  <a href="../../LICENSE-CODE"><img src="https://img.shields.io/badge/code-GPL--3.0-blue" alt="程式碼授權：GPL-3.0"></a>
  <a href="../../LICENSE-ASSETS"><img src="https://img.shields.io/badge/artwork-All%20Rights%20Reserved-b03060" alt="角色素材：保留所有權利"></a>
</p>

<p align="center"><b>在瀏覽器裡，把分層立繪調成會動的角色。</b></p>

<p align="center">
  <img src="../media/mochi-studio-demo.gif" alt="Mochi Live2D Studio 操作示範：在編輯器裡調整伏見アイコ的圖層並播放動作" width="840">
</p>

Mochi Live2D Studio 是在瀏覽器裡執行的 2D 角色編輯器。內建角色**伏見アイコ(Aiko)** 有 46 個圖層，打開就能轉頭、換表情、看頭髮擺動，也可以匯入自己的 PSD 做成新角色。編輯和存檔都在你的瀏覽器裡完成。

## 開始使用

<p>
  <a href="https://projectaiko.github.io/mochi-live2d/"><img src="https://img.shields.io/badge/%E7%B7%9A%E4%B8%8A%E8%A9%A6%E7%94%A8-Mochi%20Live2D%20Studio-b03060?style=for-the-badge" alt="線上試用 Mochi Live2D Studio"></a>
</p>

不用安裝，也不用註冊。公開版為 v0.4.1，這份原始碼是待發布的 v0.5.0。更新內容見 [CHANGELOG](../../CHANGELOG.md)。

**在自己的電腦建置**，需要 Node.js 22 以上：

```sh
git clone https://github.com/ProjectAiko/mochi-live2d.git
cd mochi-live2d
npm ci
npm run build
```

完成後用瀏覽器打開 `dist/index.html`。圖像和程式都包在這一個檔案裡，離線也能編輯。

要用攝影機或麥克風時，頁面必須透過 HTTPS 或 localhost 開啟。線上版可以直接用；自己建置的版本請執行 `npx serve dist`，再打開終端機顯示的網址。

## 功能

- **圖層編輯。** 直接在畫布上拖曳部件，調整位置、縮放、旋轉、透明度和前後順序，也能鎖定不想動到的圖層。原始 PNG 不會被改動。見[調整圖層](#調整圖層)。
- **匯入自己的角色。** 讀取分層 PSD，另存成新角色，內建的 Aiko 不受影響。見[用一張立繪製作模型](#用一張立繪製作模型)。
- **轉頭與臉型。** 九個方向各有 3×3 變形網格，拖曳控制點就能修臉型。
- **物理擺動。** 頭髮、耳朵、尾巴和裙子等部位可以分別調整幅度、剛性、阻尼和受風。
- **12 種表情和 24 秒展演。** 時間軸可以拖到任一動作，停下來檢查。
- **攝影機與麥克風。** 用攝影機追蹤臉部，用麥克風帶動嘴型。見[讓角色動起來](#讓角色動起來)。
- **四種介面語言。** 日文、英文、繁體中文和簡體中文，預設依照系統語言，不支援的語言會顯示日文。

## 檢查物理擺動

1. 在「物理」分頁選擇要調整的部件。共 10 組，可以套用「柔軟」「彈性」或「硬挺」，只會改變選中的部件。
2. 在「風力設定」調整風向、強度、陣風和隨機擾動。選「跟隨動作」就會回到姿勢或片段原有的風力。
3. 用 0.25× 或 0.5× 播放，勾選「物理骨骼」和「碰撞範圍」。黃色標出選中的骨骼，粉紅色是 Aiko 側髮在臉頰、肩膀和胸前的碰撞範圍，橘點標出接觸位置。範圍目前只能檢視，匯出 PNG 時不會包含輔助線。

## 用一張立繪製作模型

只有一張完整立繪也可以開始。AI 負責拆圖，你負責確認和組裝。

**交給 AI：**

1. 下載[拆圖提示詞](../../prompts/layer-separation.md)（英文），和立繪一起上傳給能讀取檔案並產生透明 PNG 的 AI。要傳的第一句話寫在檔案開頭。
2. 請它先列出圖層清單，再試做眼睛、眉毛和嘴巴。
3. 位置和原圖對得上之後，其餘部件逐一存成 PNG。

**你來做：**

1. 確認圖層清單。尾巴、獸耳等角色沒有的部件可以跳過。
2. 用 Photoshop、Clip Studio Paint 或 GIMP 建立 1750 × 2336 px 的 PSD，放入所有 PNG。圖層名稱和 PNG 檔名相同，例如 `Hair_Back`。
3. 到「角色與檔案」按「選擇 PSD 檔案匯入」，並勾選「隱藏 PSD 裡沒有的部件」。跳過的部件不會顯示，在「圖層部件」清單標示為「缺少」。
4. 如果匯入後列出缺少的眼睛、嘴巴等必要部件，把它們補進 PSD，再按該角色的「更新 PSD」。
5. 用「正面對位」調整位置，測試轉頭和表情，最後按「備份角色專案」存檔。

PSD 的組裝方式和完整檢查項目，請看提示詞檔案的第 5、6 節。

## 調整圖層

<p align="center">
  <img src="../media/mochi-layer-align.jpg" alt="正面對位模式：左側是部件清單，中間畫布框出後髮並顯示中心線，右側是位移設定" width="840">
</p>

1. 在「圖層」分頁打開「正面對位」，角色會停在正面。點畫布上的部件，或從左側清單選取。
2. 拖曳部件，或輸入數值。青色實線是畫布中心，粉紅虛線是圖層外框中心。
3. 勾選「原圖」對照調整前的樣子，再切到「動態預覽」檢查轉頭和擺動。

| 操作 | 方式 |
| --- | --- |
| 微調 1 px／10 px | 點選畫布後按方向鍵／Shift + 方向鍵 |
| 鎖定拖曳方向 | 拖曳時按住 Shift |
| 暫時關閉吸附 | 拖曳時按住 Alt |
| 取消這次拖曳 | Esc |
| 復原／重做 | ⌘/Ctrl + Z／加按 Shift |

| 項目 | 範圍 |
| --- | --- |
| 水平、垂直位移 | 各 ±150 px |
| 縮放 | 25%–250% |
| 旋轉 | -180°–180° |
| 旋轉中心、不透明度 | 0%–100% |

復原最多 100 步，一次拖曳算一步。切換角色或重新整理頁面後，復原紀錄會清空。

Aiko 的後髮已經在基準位置向左校正 8 px，水平位移維持 0 就好。

## 讓角色動起來

- **展演、滑鼠、手動。** 播放 24 秒展演、讓角色看向滑鼠，或用姿勢滑桿和 XY 面板自己擺。
- **鏡頭。** 面向正前方，睜眼、閉嘴約一秒，就會完成校正；之後也可以按「校正」重設。編輯器用 MediaPipe 追蹤臉上 468 個點，載入失敗時改用較簡易的離線追蹤。
- **麥克風。** 從鏡頭面板開啟，嘴型會跟著聲音開合。

## 儲存與匯出

編輯會自動存在目前的瀏覽器裡。換瀏覽器、換網址或清除網站資料後就看不到了，重要的角色請另外備份。

| 想做的事 | 在「角色與檔案」使用 |
| --- | --- |
| 換電腦繼續編輯 | **備份角色專案**：匯出 `.mochi.json`，包含 46 層圖像和所有調整。用「還原為新角色」載回。 |
| 同一組圖試不同設定 | **儲存設定 JSON**：只存設定，不含圖像。 |
| 重新畫部件 | **匯出分層 PSD**：改完後按「更新 PSD」載回。位置和透明度會寫進 PSD 圖層，縮放和旋轉只留在專案裡。 |
| 取得靜態圖 | **匯出 PNG**：原尺寸、透明背景。畫面右上角也有按鈕。 |

看到「僅本次暫存」或「只在本頁暫存」時，表示這次編輯沒有存進瀏覽器。關閉或重新整理前，請先備份角色專案。

## 哪些資料會離開瀏覽器

| 資料 | 去向 |
| --- | --- |
| 匯入的圖像和編輯設定 | 留在瀏覽器的 IndexedDB 和 localStorage |
| 攝影機影像 | 在瀏覽器裡分析，編輯器不會上傳 |
| 麥克風聲音 | 在瀏覽器裡分析音量和頻率，編輯器不會上傳 |

開啟攝影機時，編輯器會從 `cdn.jsdelivr.net` 下載 MediaPipe，並從 `storage.googleapis.com` 下載臉部模型。不開攝影機就不會連到這兩個網站。

用 AI 拆圖是在編輯器外進行的。立繪會上傳到你選的 AI 服務，請先確認該服務的使用條款。

## PSD 圖層名稱

匯出的圖層名稱是「固定英文 ID · 顯示名稱」。同一個後髮圖層，日文是 `back · 後ろ髪`，繁中是 `back · 後髮`。

重新命名時，請**保留開頭的 ID 和分隔符號**。匯入時會先比對 ID，所以用別的語言匯出的 PSD 也讀得到，舊版的中文圖層名稱同樣支援。`npm run build` 產生的 PSD 一律使用日文名稱。

## 常見問題

**可以開啟 Live2D Cubism 的模型嗎？** 不行。編輯器讀取的是分層 PSD 和自己的 `.mochi.json`，不支援匯入或匯出 `.moc3`。

**一定要畫滿 46 個圖層嗎？** 不用。角色沒有的部件可以跳過，但眼睛、嘴巴等動作需要的部件要有。

**匯入 PSD 後顯示「未找到對應部件」？** 圖層名稱對不上。請改成 `Hair_Back` 這類 PNG 檔名，或保留匯出時開頭的 ID。

**GIMP 的 `.xcf` 可以直接匯入嗎？** 不行，請先在 GIMP 匯出成 `.psd`。

**為什麼攝影機打不開？** 先確認網址是 HTTPS 或 localhost，並允許瀏覽器使用攝影機。直接打開 `dist/index.html` 時請改用 `npx serve dist`。

**可以接 OBS 直播嗎？** 還沒有專用輸出，規劃在 v0.8。

**可以用 Aiko 當我的 VTuber 形象嗎？** 不行，她的素材只供建置、測試和試用本專案。用自己的圖做的角色沒有這個限制。

## 開發

```sh
npm run build      # 產生 dist/index.html、mochi.model.json 和 Mochi.psd
npm test           # 執行測試
```

| 資料夾 | 內容 |
| --- | --- |
| `src/` | 編輯器 |
| `assets/mochi/` | Aiko 的圖像和骨架設定 |
| `prompts/` | 拆圖提示詞 |
| `tools/` | 建置和預覽工具 |
| `test/` | 測試 |

要部署自己的版本，在儲存庫的 **Settings → Pages → Source** 選擇 **GitHub Actions**。之後每次推送到 `main`，`.github/workflows/pages.yml` 都會測試並發佈。建置檔案含有 Aiko 的圖像，公開自己的版本前請先看[授權](#授權)。

## 開發路線圖

下一版 v0.6 將加入動作與表情編輯器。完整規劃見[開發路線圖](./ROADMAP.md)。

## 授權

程式碼和角色素材的授權不同，詳見 [LICENSE](../../LICENSE)。

| 範圍 | 授權 |
| --- | --- |
| 程式碼和拆圖提示詞（`src/`、`tools/`、`test/`、`.github/`、`prompts/`） | [GNU GPL v3.0](../../LICENSE-CODE) |
| 伏見アイコ(Aiko) 的立繪和素材（`assets/mochi/`、`docs/media/`，以及含有這些圖像的建置檔案） | [保留所有權利](../../LICENSE-ASSETS) |
| 你用自己的圖製作的模型和匯出檔案 | 屬於你 |

Aiko 的素材只能用來建置、測試和試用本專案。未經書面許可，不得用於其他專案或直播、重新散佈、商業使用或訓練 AI。
