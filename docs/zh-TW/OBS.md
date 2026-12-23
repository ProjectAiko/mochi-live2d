# 用 OBS 直播

[日本語](../OBS.md) · [English](../en/OBS.md) · **Chinese (Traditional)** · [Chinese (Simplified)](../zh-CN/OBS.md)

角色可以直接顯示在 OBS 裡，背景透明。打開鏡頭後，OBS 裡的角色會跟著你動。

需要 OBS 28 以上，編輯器請用 Chrome 或 Firefox 開啟。

> 內建的 Aiko 未經書面許可不得用於直播。請先[匯入自己的角色](./README.md#用一張立繪製作模型)。

## 第一次設定

1. 在 OBS 開啟「工具」→「WebSocket 伺服器設定」，勾選「啟用 WebSocket 伺服器」，再按「顯示連線資訊」複製密碼。
2. 在編輯器的「直播」分頁貼上密碼，按「連線到 OBS」。瀏覽器詢問能不能「存取這部裝置上的其他應用程式和服務」時，選擇允許。
3. 按「加到目前場景」。OBS 會多一個叫「Mochi Live2D」的瀏覽器來源，角色出現在畫面下方中央，位置和大小可以在 OBS 裡調整。Mac 版 OBS 如果原本沒有任何瀏覽器來源，這時要結束 OBS 再重新開啟，角色才會出現。
4. 把「擺動方式」切到「鏡頭」，面向正前方完成校正。

<p align="center">
  <img src="../media/mochi-live-obs.jpg" alt="已連線到 OBS 的「直播」分頁，右側顯示 OBS 裡的縮圖、表情和動作按鈕" width="840">
</p>

看到縮圖和「OBS 正在顯示角色」就完成了。下次打開編輯器，再連線一次就好。編輯器不會儲存密碼，可以讓瀏覽器幫你記住。

## 直播中

- **編輯器可以放在後面。** 被其他視窗蓋住，或切到別的分頁，角色都會繼續跟著你動。關掉編輯器後，角色會做你選的待機動作；OBS 重開後，也會顯示最後一次的角色。
- **疊加表情與動作。** 在「直播」分頁按表情或動作，會疊在待機、鏡頭或滑鼠的動作上。按「清除」全部取消。也可以[做自己的表情](./README.md#做自己的表情)。
- **換構圖。** 在「輸出畫面」選全身、半身或臉部。
- **邊播邊改。** 切換角色、調整圖層或物理，OBS 會跟著更新。拖動姿勢滑桿、九軸控制點，或操作「動作」分頁的時間軸時，鏡頭會關閉，OBS 裡的角色改成跟著編輯器的姿勢動。再按一次「鏡頭」就恢復。
- **低負載模式。** 輸出降為 30 FPS，編輯器裡的預覽約 10 FPS，適合邊玩遊戲邊直播。

## 快捷鍵

快捷鍵由 OBS 處理，操作其他程式時也有效。

1. 在「直播」分頁展開「快捷鍵」，按「儲存 OBS 腳本」，把 `mochi-hotkeys.lua` 放在固定的資料夾。
2. 在 OBS 開啟「工具」→「腳本」，按「+」加入這個檔案。
3. 到「設定」→「快捷鍵」搜尋「Mochi」，指定按鍵。可以設定 12 種表情、自訂表情、8 個動作、3 種構圖和「清除」。

表情按一次會顯示，再按一次取消。想要按住時才顯示，就在「腳本」視窗選取 `mochi-hotkeys.lua`，勾選「按住時才顯示表情」。

新增自訂表情後，再按一次「儲存 OBS 腳本」，用新檔案換掉原本的 `mochi-hotkeys.lua`。接著在「腳本」視窗選取它，按「重新載入腳本」。已經設好的按鍵會保留。腳本只包含目前角色的自訂表情，換角色後也要重新儲存。

在 macOS 上，如果只有 OBS 在最前面時才有反應，請到「系統設定」→「隱私權與安全性」→「輔助使用」允許 OBS。

按鍵會直接傳給 OBS 裡的角色，關掉編輯器也能用，但編輯器的預覽和按鈕不會跟著變。

## 多個場景與固定構圖

要在其他場景顯示同一個角色，先在 OBS 切到那個場景，再按一次「加到目前場景」。兩個場景共用同一個來源，不會增加負擔。

想讓某個來源固定拍臉部特寫，就在 OBS 新增「瀏覽器」來源，貼上「手動加入來源」裡的網址，最後加上 `&view=face`：

```text
https://projectaiko.github.io/mochi-live2d/?mochi-output&view=face
```

`view` 可以填 `full`（全身）、`bust`（半身）或 `face`（臉部）。這個來源不會跟著「輸出畫面」切換。

## 其他直播軟體

軟體沒有瀏覽器來源時，可以擷取獨立視窗：

1. 在「直播」分頁展開「輸出到獨立視窗」，選一個角色身上沒有的背景色，按「開啟視窗」。
2. 在直播軟體擷取「Mochi Live2D Output」視窗。
3. 加上色度鍵濾鏡，去掉背景色。

瀏覽器視窗沒辦法透明，頭髮邊緣也可能留下一點背景色。軟體有瀏覽器來源時，請優先使用。視窗縮到最小或被完全蓋住時，畫面會停住。

## OBS 在另一台電腦

用 Chrome 開啟網頁版，位址填那台電腦的 IP，例如 `192.168.0.20:4455`。Firefox 和 Safari 不允許網頁版連到其他電腦。

這個連線沒有加密，請只在自己信任的網路使用。

## 從其他程式控制

聊天機器人、控制面板或自己寫的程式，都能透過 OBS 的 WebSocket（obs-websocket 5）切換表情、動作和構圖。訊息會直接傳給 OBS 裡的角色，編輯器不用開著。

送出 `CallVendorRequest`，把訊息放在 `event_data`：

```json
{
  "vendorName": "obs-browser",
  "requestType": "emit_event",
  "requestData": {
    "event_name": "mochi",
    "event_data": { "type": "expression", "name": "smile" }
  }
}
```

| 訊息 | 效果 |
| --- | --- |
| `{ "type": "expression", "name": "smile" }` | 顯示表情。加上 `"seconds": 3` 會在 3 秒後取消；加上 `"toggle": true`，再送一次就取消 |
| `{ "type": "expression", "name": "none" }` | 取消表情 |
| `{ "type": "action", "name": "wind" }` | 播放一次動作。加上 `"loop": true` 會一直重複 |
| `{ "type": "view", "name": "face" }` | 切換構圖 |
| `{ "type": "params", "values": { "yaw": 20, "open": 0.5 }, "seconds": 2 }` | 直接指定數值，2 秒後恢復。沒有寫 `seconds` 時是 1 秒 |
| `{ "type": "stop" }` | 取消所有表情、動作和數值 |

| 種類 | `name` |
| --- | --- |
| 表情 | `smile` 微笑、`happy` 開心、`closed` 閉眼、`wink` 眨眼、`shy` 害羞、`surprised` 驚訝、`genki` 元氣、`laugh` 大笑、`angry` 生氣、`sad` 委屈、`tsun` 傲嬌、`sleepy` 愛睏 |
| 自訂表情 | 你取的名稱，例如 `哭哭`。只對有這個表情的角色有效 |
| 動作 | `breath` 呼吸、`sway` 擺頭、`shy` 害羞、`wind` 風吹、`talk` 說話、`happy` 開心、`demo` 24 秒展演、`timeline` 自己做的關鍵影格動作 |
| 構圖 | `full` 全身、`bust` 半身、`face` 臉部 |

`params` 可以使用這些數值，超出範圍時會取最接近的值。左右眼、左右眉以角色自己的左右為準。

| 數值 | 範圍 | 效果 |
| --- | --- | --- |
| `yaw`、`pitch` | -30 到 30 | 轉頭，正值朝畫面右邊、往上 |
| `roll` | -12 到 12 | 歪頭，正值倒向畫面右邊 |
| `gaze`、`gazeY` | -1 到 1 | 視線，正值看畫面右邊、往上 |
| `blink`、`wink`、`winkL` | 0 到 1 | 閉雙眼、閉右眼、閉左眼 |
| `happyEye`、`eyeWide` | 0 到 1 | 笑眼、睜大眼睛 |
| `open`、`round`、`cheekPuff` | 0 到 1 | 張嘴、圓嘴、鼓臉 |
| `mouthForm`、`mouthW`、`mouthX` | -1 到 1 | 嘴角上揚或下垂、嘴巴寬窄、左右偏移 |
| `brow`、`browR`、`browL` | -1 到 1 | 眉毛的情緒、右眉高低、左眉高低 |
| `blush`、`breath` | 0 到 1 | 臉紅、吸氣 |
| `bodyX`、`bodyY`、`bodyZ` | -1 到 1 | 整個人移動，正值朝畫面右邊、往上、靠近鏡頭 |

### 讓編輯器一起變

想讓編輯器的預覽、OBS 和獨立視窗同時切換，改送 `BroadcastCustomEvent`。這時編輯器要開著，並且已連線到 OBS：

```json
{ "eventData": { "mochi": { "type": "expression", "name": "smile" } } }
```

這個方式多一種訊息 `{ "type": "calibrate" }`，可以校正鏡頭。效果和編輯器的「校正」相同，會把當下的表情記成你平常的表情。

### 命令列範例

[`tools/obs-send.js`](../../tools/obs-send.js) 示範怎麼從程式送出訊息，需要 Node.js 22 以上：

```sh
read -rs OBS_PASSWORD && export OBS_PASSWORD   # 輸入密碼，畫面上不會顯示
node tools/obs-send.js expression happy 3
node tools/obs-send.js action wind loop
node tools/obs-send.js params yaw=20 open=0.5 seconds=2
node tools/obs-send.js stop
```

OBS 的位址不是 `127.0.0.1:4455` 時，再設定 `OBS_ADDRESS`。

## 遇到問題時

| 狀況 | 做法 |
| --- | --- |
| 連不上 OBS | 確認 OBS 已開啟，WebSocket 伺服器也已啟用。改過伺服器連線埠時，位址要一起改 |
| 瀏覽器不讓網頁連到 OBS | 按網址左邊的圖示，允許「裝置上的應用程式」，再連線一次 |
| Safari 停在「等待允許」 | Safari 不讓網頁版連到 OBS，請改用 Chrome 或 Firefox |
| OBS 打不開這一頁 | OBS 會開啟和編輯器相同的網址。網頁版需要網路；自己建置的版本，直播時要讓 `npx serve dist` 一直執行 |
| Mac 版 OBS 加入來源後，角色一直沒出現 | 這是 OBS 的問題。OBS 開啟時如果沒有任何瀏覽器來源，從編輯器加入的第一個不會顯示。請結束 OBS，再重新開啟。之後 OBS 開啟時已經有這個來源，就不會再發生 |
| Mac 版 OBS 30 以前，角色不見後一直沒回來 | 這是 OBS 的問題，改過來源的設定後偶爾會發生，31 版已修正。請更新 OBS，或刪除這個來源，再按「加到目前場景」 |
| OBS 裡的角色只做待機動作，不跟著你動 | 編輯器要開著並連線。右上角「直播」的燈號變成綠色，才表示已連線 |
| 更新編輯器後，OBS 還是舊版 | 在「直播」分頁按「重新載入」 |

## 哪些資料會送到 OBS

連線後，角色圖、設定和動作會送到你填的 OBS 位址，預設就是這台電腦。鏡頭影像不會送過去。OBS 會把最後一次的角色存在自己的瀏覽器資料裡，重開後才能直接顯示。

OBS 會把收到的資料傳給裡面所有的瀏覽器來源，請只加入信任的網頁。
