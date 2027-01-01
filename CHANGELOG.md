# Changelog

すべての主要な変更をこのファイルに記録します。 / All notable changes to Mochi Live2D Studio are documented in this file.

## [0.12.0] - 2027-01-01

### 日本語
- 画面の上に「操作」「編集」「アニメ」「配信」の 4 つのモードを追加しました。右側に 8 つ並んでいたタブを分けたので、そのとき使うものだけが表示されます。モードを切り替えても、カメラの追跡と OBS への出力は続きます。
- 画面の上の「キャラ・ファイル」は「キャラ」になり、続けてキャラクターの名前が出ます。モデルのバージョンは、キャラクター一覧のカードで確認できます。読み込んだキャラクターは V1 から始まり、「PSD更新」のたびに 1 つ上がります。
- Aiko の瞳を、まぶたに隠れていた上と下まで描き足しました。上や下を見ても、目を見開いても、途中で切れません。目を見開いて上を見たときに、まぶたとの間に白いすき間ができる問題も修正しました。
- 表情のスライダーとカスタム表情は、「操作」の「表情」タブに移りました。タイムラインは「アニメ」で画面の下に広く表示されます。「配信」では、表情と動作のボタンが画面の下に大きく並び、ホットキーとその他の出力は別のタブになりました。
- 同じ働きのボタンを 1 つにまとめました。「元に戻す」と「やり直す」は画面の右上に、「リセット」はデモ動作の右端に移りました。PNG 出力は「キャラ」にあります。レイヤーの表示とロックは左の一覧で、OBS に映す構図は「配信」の画面の下で切り替えます。
- デモの再生バー、「骨格」タブの左右と上向きの確認、顎補正の切り替えはなくしました。デモは「呼吸」や「風」などのボタンで、好きな動きから再生できます。頭の向きは 8 方向ツアーと 9 つの方向ボタンで確認できます。
- 「AI」を追加しました。変えたいことを文で伝えると、AI が設定を調整したり、表情を作ったり、レイヤーを描き直したりします。会話しながら何度でも頼め、「適用」を押すまでキャラクターは変わりません。
- 描き直したレイヤーは、「最初の絵に戻す」で元の絵に戻せます。内蔵の Aiko は変わらず、描き直すと新しいキャラクターとして保存されます。
- Mac アプリでは、パソコンに入っている Claude Code、Codex、Antigravity、OpenCode を API キーなしで使えます。レイヤーの描き直しには Codex が必要です。→ [パソコンの AI を使う](docs/DESKTOP.md#パソコンの-ai-を使う)
- ブラウザと Windows アプリでは、自分の API キーを使います。設定の調整は Claude、OpenAI、Gemini、レイヤーの描き直しは OpenAI か Gemini でできます。キーは自分のパソコンにだけ残り、そのサービス以外には送りません。実際のキーではまだ試していません。
- Mac アプリと Windows アプリ（テスト版）は、もう一度ダウンロードして入れ替えてください。ブラウザで使う場合は、ページを再読み込みするだけです。

### English
- There are four modes at the top: Control, Edit, Animate and Live. They share out the eight tabs that used to be on the right, so you only see what you need for the work at hand. The camera and OBS go on when you change the mode.
- Characters & Files at the top is now just Character, followed by the name of the character. The model version is on the cards of the character page. Characters that you import start at V1, and each Update PSD makes the next version.
- Aiko's irises are now complete above and below, where the eyelids used to cut them off. They stay whole when she looks up or down, or opens her eyes wide. There is also no white gap below the upper lid any longer when wide eyes look up.
- The expression sliders and custom expressions are now in the Expression tab under Control. The timeline has the whole width below the stage under Animate. Live has large buttons for expressions and motions below the stage, and tabs of their own for hotkeys and other outputs.
- Buttons that did the same thing are now one. Undo and redo are at the top right, and Reset is at the end of the demo clips. Export PNG is under Character. Hide and lock layers in the list on the left, and choose what OBS shows below the stage under Live.
- The seek bar of the demo is gone, and so are the side-to-side and upward checks and the jaw switch in the Rig tab. Press Breath, Wind or another button to play the demo from that movement on. The 8-Way Tour and the nine direction buttons show every turn of the head.
- AI is new. Say in a sentence what should be different, and an AI adjusts settings, makes expressions or redraws layers. You can go on talking until it fits, and the character stays as it is until you press Apply.
- Back to the first picture undoes what was drawn on a layer. The built-in Aiko never changes: redrawing her layers saves a new character.
- The Mac program uses Claude Code, Codex, Antigravity or OpenCode on your computer, without an API key. Redrawing layers needs Codex. See [Use the AI programs on your Mac](docs/en/DESKTOP.md#use-the-ai-programs-on-your-mac).
- Browsers and the Windows program use your own API key: Claude, OpenAI or Gemini for settings, and OpenAI or Gemini for redrawing layers. Keys stay on your computer and only go to the service that they belong to. Nobody has tried this with a real key yet.
- If you use the Mac program or the test version for Windows, please download it again and replace the old one. In a browser, reloading the page is enough.

### 繁體中文
- 畫面上方新增「操控」「編輯」「動畫」「直播」四種模式。原本擠在右側的八個分頁分到各個模式裡，只會看到當下用得到的。換模式時，鏡頭追蹤和 OBS 都會繼續。
- 畫面上方的「角色與檔案」改成「角色」，後面接角色的名稱。模型版本寫在角色選擇的卡片上。匯入的角色從 V1 開始，每按一次「更新 PSD」就加一版。
- Aiko 的虹膜補上了被眼皮遮住的上緣和下緣。往上看、往下看或睜大眼，都不會再看到切邊。睜大眼往上看時，和上眼皮之間的白縫也修好了。
- 表情的滑桿和自訂表情移到「操控」的「表情」分頁。時間軸移到「動畫」，在畫面下方用整排的寬度顯示。「直播」的表情和動作按鈕放大並移到畫面下方，快捷鍵和其他輸出有自己的分頁。
- 功能重複的按鈕只留一個。「復原」「重做」移到右上角，「回正」移到示範動作的最右邊，「匯出 PNG」在「角色」。圖層的顯示和鎖定在左側清單切換，OBS 的構圖在「直播」畫面下方選。
- 拿掉展演的播放進度、「骨架」分頁的左右試轉和仰頭試轉，還有下顎修正的開關。按「呼吸」「風吹」等按鈕，就能從那個動作開始播放展演；轉頭的樣子可以用「八方向巡覽」和九個方向的按鈕檢查。
- 新增「AI」。用一句話說想改什麼，AI 就會調整設定、做表情或重畫圖層。可以一直接著說，按「套用」之前角色都不會變。
- 重畫過的圖層可以用「換回最初的圖」恢復。內建的 Aiko 不會被改動，重畫時會另存成新角色。
- Mac 程式可以使用電腦上的 Claude Code、Codex、Antigravity 和 OpenCode，不需要 API 金鑰。重畫圖層要有 Codex。見[使用電腦上的 AI](docs/zh-TW/DESKTOP.md#使用電腦上的-ai)。
- 瀏覽器和 Windows 程式使用你自己的 API 金鑰。Claude、OpenAI 和 Gemini 都能調整設定，重畫圖層要用 OpenAI 或 Gemini。金鑰只會留在你的電腦，也只會傳給那個服務。目前還沒有用真的金鑰試過。
- 使用 Mac 程式或 Windows 測試版的話，請重新下載並換掉舊的。用瀏覽器的話，重新整理網頁就好。

### 简体中文
- 画面上方新增“操控”“编辑”“动画”“直播”四种模式。原本挤在右侧的八个标签页分到各个模式里，只会看到当下用得到的。换模式时，镜头追踪和 OBS 都会继续。
- 画面上方的“角色与文件”改成“角色”，后面接角色的名称。模型版本写在角色选择的卡片上。导入的角色从 V1 开始，每点一次“更新 PSD”就加一版。
- Aiko 的虹膜补上了被眼皮遮住的上缘和下缘。往上看、往下看或睁大眼，都不会再看到切边。睁大眼往上看时，和上眼皮之间的白缝也修好了。
- 表情的滑块和自定义表情移到“操控”的“表情”标签页。时间轴移到“动画”，在画面下方用整排的宽度显示。“直播”的表情和动作按钮放大并移到画面下方，快捷键和其他输出有自己的标签页。
- 功能重复的按钮只留一个。“撤销”“重做”移到右上角，“回正”移到示范动作的最右边，“导出 PNG”在“角色”。图层的显示和锁定在左侧列表切换，OBS 的构图在“直播”画面下方选择。
- 去掉展演的播放进度、“骨架”标签页的左右试转和仰头试转，还有下颌修正的开关。点击“呼吸”“风吹”等按钮，就能从那个动作开始播放展演；转头的样子可以用“八方向巡览”和九个方向的按钮检查。
- 新增“AI”。用一句话说想改什么，AI 就会调整设置、做表情或重画图层。可以一直接着说，点“应用”之前角色都不会变。
- 重画过的图层可以用“换回最初的图”恢复。内置的 Aiko 不会被改动，重画时会另存为新角色。
- Mac 程序可以使用电脑上的 Claude Code、Codex、Antigravity 和 OpenCode，不需要 API 密钥。重画图层要有 Codex。见[使用电脑上的 AI](docs/zh-CN/DESKTOP.md#使用电脑上的-ai)。
- 浏览器和 Windows 程序使用你自己的 API 密钥。Claude、OpenAI 和 Gemini 都能调整设置，重画图层要用 OpenAI 或 Gemini。密钥只会留在你的电脑，也只会发送给那个服务。目前还没有用真的密钥试过。
- 使用 Mac 程序或 Windows 测试版的话，请重新下载并替换旧的。用浏览器的话，刷新网页就好。

## [0.11.1] - 2026-12-31

### 日本語
- カメラをオンにすると、キャラクターがしばらく止まってしまう問題を修正しました。Mac アプリと Safari でとくに目立ち、「体」「腕」「手」もオンにすると 10 秒以上止まることがありました。
- カメラを使っている間も、キャラクターが前よりなめらかに動きます。顔、体、手の検出は、グラフィックスの代わりに CPU で行うようになりました。
- Mac アプリと Windows アプリ（テスト版）は、もう一度ダウンロードして入れ替えてください。ブラウザで使う場合は、ページを再読み込みするだけです。

### English
- Turning on the camera no longer makes the character stand still for a while. This was most noticeable in the Mac program and in Safari, where it could take more than ten seconds with Body, Arms and Hands on as well.
- The character also moves more smoothly while the camera is on. Your face, body and hands are now found by the processor instead of the graphics card.
- If you use the Mac program or the test version for Windows, please download it again and replace the old one. In a browser, reloading the page is enough.

### 繁體中文
- 修正開啟鏡頭時角色會停住的問題。Mac 程式和 Safari 最明顯，如果「身體」「手臂」「手」也打開，可能停十秒以上。
- 開著鏡頭時，角色也動得比以前順。臉、身體和手的辨識改由處理器計算，不再使用顯示卡。
- 使用 Mac 程式或 Windows 測試版的話，請重新下載並換掉舊的。用瀏覽器的話，重新整理網頁就好。

### 简体中文
- 修正开启镜头时角色会停住的问题。Mac 程序和 Safari 最明显，如果“身体”“手臂”“手”也打开，可能停十秒以上。
- 开着镜头时，角色也动得比以前流畅。脸、身体和手的识别改由处理器计算，不再使用显卡。
- 使用 Mac 程序或 Windows 测试版的话，请重新下载并替换旧的。用浏览器的话，刷新网页就好。

## [0.11.0] - 2026-12-31

### 日本語
- カメラの設定に「手」を追加しました（実験的機能）。「腕」といっしょにオンにすると、上げた手の手首の曲げ、手のひらと手の甲、手のサイン（手のひら、握りこぶし、指さし、ピース、サムズアップ、OK、3 本指、4 本指、きつね）がキャラクターにも伝わります。初回は約 8 MB を読み込みます。
- 手のサインに、OK、3 本指、4 本指、きつね、指ハート、猫の手が増えました。これまでのサインの絵も、イラストの手に合わせて描き直しました。Aiko のレイヤーは 62 枚から 74 枚になりました。
- 「手のサイン」で自分で選んだサインは、カメラより優先されます。「自動」に戻すと、またカメラに合わせて変わります。
- カメラでモーションを記録すると、手首と手のサインもいっしょに記録されます。
- `signR` と `signL` では、6～11 が新しいサインです。-1～-11 のようにマイナスを付けると、同じサインを手の甲側から見せます。
- Aiko の首から下の幅を 10% 広げ、肌の色を顔に合わせました。下ろした手は、体の横で手の甲を外に向けて自然に垂れます。
- Aiko の上腕を内側に広げ、体に隠れて細く見えないようにしました。
- Aiko の腕をまっすぐ上げると、袖が下に垂れるようになりました。この形は「変形」タブの点で作ってあるので、直したり消したりできます。
- カメラで動かすとき、「右腕 上げ」「左腕 上げ」は 45 度までになりました。それより高く上げた分は、ひじを曲げて表します。
- 「変形」タブの「形を変えるとき」で、ポーズタブのほとんどのスライダーを選べるようになりました。左端と右端に別々の形を付けると、途中の形は自動でなめらかにつながります。どのパーツでも使えます。
- 形を変えてあるスライダーや顔の向きは一覧に並び、押すとその姿勢に戻れます。
- 新しく選べるようになったスライダーの形は、v0.10 以前では使えません。v0.10 以前で開いて保存し直すと、その形は失われます。
- Mac アプリをダウンロードできるようになりました（Apple シリコン、macOS 14 以降）。ブラウザなしで開き、ウインドウが隠れていても OBS への動きは遅くなりません。Apple の公証を受けていないため、初回だけ「システム設定」での操作が必要です。手順は [Mac・Windows アプリとして使う](docs/DESKTOP.md)をご覧ください。
- Windows アプリのテスト版も公開しました（64 ビットの Windows 11）。zip を展開するだけで、インストールはいりません。署名がないため、初回に Windows の警告が出ることがあります。Windows 10、実際のカメラとマイクではまだ試していません。
- アプリでは、ページのいちばん上の行がタイトルバーになります。
- 声を選ぶ前は、システムの言語に合う声を使います。合う声がないときは英語の声です。
- システムの言語が日本語、英語、中国語のどれでもないとき、画面は英語で表示されます。これまでは日本語でした。
- v0.11.0 は、公開した日（2026-12-31）のうちに差し替えました。Windows 版、タイトルバー、声と画面の言語は、このときに加えたものです。先に Mac アプリをダウンロードしていた場合は、もう一度ダウンロードしてください。
- このバージョンで書き出したバックアップは、v0.10 以前では読み込めません。新しいサインや手の甲側のサインを使ったモーションと設定、レイヤーの順番を変えた設定も同じです。更新したあとは、「配信」タブの「再読み込み」で OBS も新しくしてください。

### English
- The camera window has a new option, Hands (experimental). Turn it on together with Arms, and a raised hand bends its wrist, shows its palm or its back, and makes signs like yours: an open palm, a fist, a pointing finger, a peace sign, thumbs up, OK, three or four fingers, or a fox. The first time loads about 8 MB.
- There are six new hand signs: OK, three fingers, four fingers, a fox, a finger heart and a cat paw. The other signs have been painted again to match the hands of the illustration. Aiko now has 74 layers instead of 62.
- A sign that you choose under Hand Signs comes before what the camera sees. Go back to Auto to let the camera decide again.
- Recording a motion with the camera now also records the wrists and the hand signs that it sees.
- For `signR` and `signL`, 6 to 11 are the new signs. A number below 0, down to -11, is the same sign seen from the back of the hand.
- Aiko is 10% wider from the neck down, and her skin has the same color as her face. Lowered hands hang naturally beside her body, with their backs outwards.
- Aiko's upper arms reach further inwards, so they no longer look thin where the body covers them.
- Aiko's sleeves hang down when she raises a straight arm. They do so with points in the Shape tab, which you can change or delete.
- With the camera, R-Arm Up and L-Arm Up now stop at 45 degrees. The elbow bends for whatever is above that.
- In the Shape tab, When to Use This Shape now offers nearly all sliders of the Pose tab. Give each end of a slider a shape of its own, and everything in between follows smoothly. This works for every part.
- A list shows the sliders and the directions of the head that have a shape already. Click one to go back to that pose.
- v0.10 and earlier do not know the shapes of the sliders that are new here. Opening and saving them there loses these shapes.
- There is a Mac program to download now, for Apple silicon and macOS 14 or later. It opens without a browser, and what it sends to OBS does not slow down while its window is hidden. It is not notarized by Apple, so you have to allow it in System Settings the first time. See [Use the editor as a Mac or Windows program](docs/en/DESKTOP.md).
- There is a test version for Windows, too (64-bit Windows 11). Extract the zip file and open the program, without installing it. It is not signed, so Windows may show a warning the first time. Nobody has tried it yet on Windows 10, or with a real camera or microphone.
- In the programs, the top row of the page is the title bar of the window.
- Until you choose a voice, the character uses one for the language of your system, or an English one if there is none.
- If your system is not in Japanese, English or Chinese, the page now starts in English. It used to be Japanese.
- v0.11.0 was replaced on the day of its release, 2026-12-31. The Windows program, the title bar, and the changes to the languages of the voice and the page came with that. If you downloaded the Mac program before, please download it again.
- Backups made with this version cannot be opened in v0.10 or earlier. Neither can motions and settings that use the new signs or the back of a hand, or settings with a changed layer order. After you update, press Reload in the Live tab so that OBS uses the new version too.

### 繁體中文
- 鏡頭設定新增「手」（實驗功能）。和「手臂」一起勾選後，舉起手時，手腕、手心手背和手勢都會跟著你。認得的手勢有手掌、握拳、食指、比 YA、比讚、OK、比三、比四和狐狸。第一次要載入約 8 MB。
- 新增六種手勢：OK、比三、比四、狐狸、手指愛心和貓爪。原本的手勢也照立繪的手重新畫過。Aiko 從 62 個圖層增加到 74 個。
- 你在「手勢」自己選的手勢優先，按「自動」才會再跟著鏡頭。
- 用鏡頭錄製動作時，手腕和手勢也會一起錄進去。
- `signR` 和 `signL` 的 6 到 11 是新手勢；加上負號（-1 到 -11）就是同一個手勢的手背。
- Aiko 脖子以下加寬 10%，膚色也和臉一致了。放下的手會自然垂在身體兩側，手背朝外。
- Aiko 的上臂往內側加寬，被身體遮住後不會再顯得太細。
- Aiko 把手臂伸直舉起時，袖子會往下垂。這個形狀是用「變形」分頁的點做的，可以自己調整或刪掉。
- 用鏡頭帶動時，「右手抬高」「左手抬高」最多到 45 度，再高的部分改用彎手肘來表現。
- 「變形」分頁的「套用時機」現在可以選姿勢分頁的幾乎每個滑桿。最左和最右各調一個形狀，中間會自動平順地過渡，每個部位都能用。
- 已經調過形狀的滑桿和轉頭方向會列出來，按一下就能回到那個姿勢。
- 這次新增的滑桿形狀，v0.10 和更早的版本用不了；用那些版本開啟再存檔，這些形狀會消失。
- 可以下載 Mac 程式了（Apple 晶片、macOS 14 以上）。不用瀏覽器就能開，視窗被蓋住或隱藏時，送到 OBS 的動作也不會變慢。程式沒有經過 Apple 公證，第一次要到「系統設定」允許，做法見 [Mac 和 Windows 程式](docs/zh-TW/DESKTOP.md)。
- 也有 Windows 程式的測試版（64 位元的 Windows 11）。解壓縮就能開，不用安裝。程式沒有簽章，第一次 Windows 可能會跳出警告。Windows 10、真的鏡頭和麥克風都還沒試過。
- 在程式裡，頁面最上面那一列就是視窗的標題列。
- 還沒選聲音時，會用符合系統語言的聲音；沒有符合的就用英文。
- 系統語言不是日文、英文或中文時，介面改用英文顯示，以前是日文。
- v0.11.0 在發布當天（2026-12-31）換過一次檔案。Windows 版、標題列、聲音和介面的語言都是那時加進來的。先前已經下載 Mac 程式的話，請重新下載。
- 這一版存的備份檔，v0.10 和更早的版本讀不到。用到新手勢或手背的動作和設定檔、改過圖層順序的設定檔也一樣。更新後，請在「直播」分頁按「重新載入」，讓 OBS 也換成新版。

### 简体中文
- 镜头设置新增“手”（实验功能）。和“手臂”一起勾选后，举起手时，手腕、手心手背和手势都会跟着你。认得的手势有手掌、握拳、食指、比耶、点赞、OK、比三、比四和狐狸。第一次要加载约 8 MB。
- 新增六种手势：OK、比三、比四、狐狸、手指爱心和猫爪。原本的手势也照立绘的手重新画过。Aiko 从 62 个图层增加到 74 个。
- 你在“手势”自己选的手势优先，点击“自动”才会再跟着镜头。
- 用镜头录制动作时，手腕和手势也会一起录进去。
- `signR` 和 `signL` 的 6 到 11 是新手势；加上负号（-1 到 -11）就是同一个手势的手背。
- Aiko 脖子以下加宽 10%，肤色也和脸一致了。放下的手会自然垂在身体两侧，手背朝外。
- Aiko 的上臂往内侧加宽，被身体遮住后不会再显得太细。
- Aiko 把手臂伸直举起时，袖子会往下垂。这个形状是用“变形”标签页的点做的，可以自己调整或删掉。
- 用镜头带动时，“右手抬高”“左手抬高”最多到 45 度，再高的部分改用弯手肘来表现。
- “变形”标签页的“应用时机”现在可以选姿势标签页的几乎每个滑块。最左和最右各调一个形状，中间会自动平滑过渡，每个部位都能用。
- 已经调过形状的滑块和转头方向会列出来，点一下就能回到那个姿势。
- 这次新增的滑块形状，v0.10 和更早的版本用不了；用那些版本打开再保存，这些形状会消失。
- 可以下载 Mac 程序了（Apple 芯片、macOS 14 以上）。不用浏览器就能打开，窗口被遮住或隐藏时，发送到 OBS 的动作也不会变慢。程序没有经过 Apple 公证，第一次要到“系统设置”允许，做法见 [Mac 和 Windows 程序](docs/zh-CN/DESKTOP.md)。
- 也有 Windows 程序的测试版（64 位的 Windows 11）。解压就能打开，不用安装。程序没有签名，第一次 Windows 可能会弹出警告。Windows 10、真的摄像头和麦克风都还没试过。
- 在程序里，页面最上面那一行就是窗口的标题栏。
- 还没选声音时，会用符合系统语言的声音；没有符合的就用英语。
- 系统语言不是日语、英语或中文时，界面改用英语显示，以前是日语。
- v0.11.0 在发布当天（2026-12-31）换过一次文件。Windows 版、标题栏、声音和界面的语言都是那时加进来的。之前已经下载 Mac 程序的话，请重新下载。
- 这一版保存的备份文件，v0.10 和更早的版本读不到。用到新手势或手背的动作和设置文件、改过图层顺序的设置文件也一样。更新后，请在“直播”标签页点击“重新加载”，让 OBS 也换成新版。

## [0.10.1] - 2026-12-28

### 日本語
- 髪の幅が顔とほぼ同じキャラクターが横を向いたとき、こめかみの肌が帯のように見える問題を修正しました。
- 「変形」で点を置いた顔、目、口のレイヤーを動かすと、点もいっしょに動くようになりました。顔は回転と拡大・縮小にも付いてきます。
- 手のひら、握りこぶし、ピースなど、手のサインの絵にも点を置けるようになりました。「変形」の「パーツ」で選ぶと、キャラクターがその手を見せます。

### English
- Characters whose hair is hardly wider than their face no longer show a strip of bare skin at the temple when they turn their head.
- When you move the layer of a face, an eye or a mouth, the points that you put on it under Shape now go along. Those of a face also turn and scale with it.
- You can now put points on the pictures of the hand signs, such as the open palm, the fist and the peace sign. Choose one under Part in the Shape tab, and the character shows that hand.

### 繁體中文
- 頭髮只比臉寬一點的角色，轉頭時太陽穴不會再露出一條皮膚。
- 在「變形」放過點的臉、眼睛和嘴巴，搬動圖層時點會跟著走。臉的圖層旋轉和縮放時也會跟著。
- 手掌、握拳、比 YA 等手勢的圖也可以放點了。在「變形」的「部位」選手勢，角色就會擺出那隻手。

### 简体中文
- 头发只比脸宽一点的角色，转头时太阳穴不会再露出一条皮肤。
- 在“变形”放过点的脸、眼睛和嘴巴，移动图层时点会跟着走。脸的图层旋转和缩放时也会跟着。
- 手掌、握拳、比耶等手势的图也可以放点了。在“变形”的“部位”选择手势，角色就会摆出那只手。

## [0.10.0] - 2026-12-27

### 日本語
- ほかの人が作った PSD も読み込めるようになりました。レイヤー名を固定の ID に直す必要はありません。日本語、英語、中国語のレイヤー名とフォルダー名、重なり方と位置から、どのパーツかを見分けます。
- 読み込む前に「レイヤーとパーツの対応」が開きます。自信のないレイヤーには印が付くので、そこだけ確かめて、違っていれば選び直してください。選んだ内容はキャラクターと一緒に保存され、「PSD更新」のときに引き継がれます。このエディターで書き出した PSD では開きません。
- 1 つのパーツが何枚ものレイヤーに分かれていても、元の順番で 1 枚にまとめます。両目を 1 枚に描いたレイヤーは左右に分けます。レイヤーマスク、クリッピング、不透明度、主な描画モードも反映します。
- 開いた口か閉じた口の片方しかない PSD では、足りない口の形にもう一方の絵を使います。
- 顔、首、体が Aiko より大きいキャラクターでも、絵が途中で切れなくなりました。
- 体型が Aiko と違うキャラクターも、自然に動くようになりました。読み込むときに顔、目、肩、腰の位置を絵から見つけて、骨格とワープ格子を合わせます。以前に読み込んだキャラクターは、「PSD更新」で同じ PSD をもう一度読み込むと合わせられます。
- 髪、しっぽ、スカートなどの揺れ方の初期値が、長さに合わせて変わります。短いものは速く、長いものはゆっくり揺れます。
- 「バスト」「顔」「頭頂」の表示範囲と OBS の画面が、キャラクターの頭と肩の位置に合うようになりました。
- 閉じた目の絵がないキャラクターも、上まつげを使ってまばたきします。
- 絵の大きいキャラクターを表示しても、動きが遅くならないようにしました。
- パーツに点を置き、ドラッグして形を変えられるようになりました。点は自動で三角形につながり、つなぎ方を自分で決めることもできます。髪、目、口、服、手足に使え、揺れや体の動きにも付いてきます。
- 点で変える形は、動きに合わせて切り替えられます。顔の向き、目を閉じる、口を開ける、体を傾ける、腕を上げる動きごとに形を作れます。途中の動きでは、形も少しずつ変わります。
- 「9軸」タブの名前を「変形」に変えました。これまでの 3×3 のワープ格子も、同じタブで使えます。
- 点で変えた形は設定 JSON、バックアップ、OBS にも反映されます。v0.9 以前で開いて保存し直すと、点は失われます。

### English
- You can now import PSD files that other people made, without renaming their layers. The editor works out which part each layer is from its Japanese, English or Chinese name, its folders, and where it lies.
- Before the import, Match Layers to Parts shows what was found. It marks the layers that it is not sure about, so you only have to check those and choose again where it is wrong. Your choices are saved with the character and used again when you update its PSD. The page does not appear for a PSD that this editor has exported.
- A part that consists of many layers becomes one picture, in the order of the file. A layer that shows both eyes is split. Layer masks, clipping, opacity and the common blend modes count as well.
- If a PSD only has an open or a closed mouth, that picture also serves for the mouth shapes that are missing.
- Characters whose face, neck or body is larger than Aiko's are no longer cut off.
- Characters whose build is different from Aiko's now move naturally. The import finds the face, the eyes, the shoulders and the waist in the pictures, and fits the bones and the warp grids to them. For a character that you imported earlier, choose Update PSD and pick the same file again.
- How hair, tails and skirts swing at first now depends on how long they are. Short ones swing quickly, long ones slowly.
- The Bust, Face and Crown views, and the picture in OBS, follow the head and the shoulders of the character.
- Characters without a picture of closed eyes blink with their upper lashes.
- Characters with large pictures no longer slow the editor down.
- You can put points on a part and drag them to change its shape. The points connect into triangles by themselves, and you can also decide which ones are connected. This works for the hair, the eyes, the mouth, the clothes and the limbs, and the shape follows the physics and the movements of the body.
- These shapes can depend on what the character does. Make one for a direction of the head, closed eyes, an open mouth, a leaning body or a raised arm, and it comes in little by little on the way there.
- The Warp tab is now called Shape. The 3×3 warp grids are still there.
- The settings JSON, backups and OBS include these shapes. Opening and saving them in v0.9 or earlier loses the points.

### 繁體中文
- 可以匯入別人做的 PSD 了，不用先把圖層改成固定的 ID。編輯器會看日文、英文或中文的圖層名稱、資料夾名稱、上下順序和位置，認出每個圖層是哪個部位。
- 匯入前會先開「圖層對應部位」。沒把握的圖層會有標記，只要檢查那幾個，不對就重選。選過的對應會跟著角色存起來，「更新 PSD」時沿用。這個編輯器自己匯出的 PSD 不會出現這一頁。
- 一個部位分成很多圖層時，會照原本的順序合成一張。兩隻眼睛畫在同一層時會自動分成左右。圖層遮罩、剪裁、不透明度和常見的混合模式也會算進去。
- PSD 只有張開或閉上的其中一種嘴巴時，缺少的嘴形會先用另一張圖代替。
- 臉、脖子或身體比 Aiko 大的角色，圖不會再被切掉。
- 體型和 Aiko 不同的角色也能自然地動了。匯入時會從圖裡找出臉、眼睛、肩膀和腰的位置，讓骨架和變形網格配合這個角色。之前匯入的角色，按「更新 PSD」再選一次同一個檔案就會套用。
- 頭髮、尾巴和裙子的擺動預設值會依長度調整，短的擺得快，長的擺得慢。
- 「半身」「臉部」「頭頂」的畫面範圍，以及 OBS 裡的畫面，都會對準角色的頭和肩膀。
- 沒有閉眼圖的角色，會用上睫毛來眨眼。
- 圖比較大的角色不會再讓畫面變慢。
- 可以在部位上放點，拖曳點來改變形狀。點和點會自動連成三角形，也可以自己決定怎麼連。頭髮、眼睛、嘴巴、衣服和手腳都能用，變形後會跟著物理擺動和身體動作走。
- 用點調的形狀可以跟著動作變。轉頭、閉眼、張嘴、身體傾斜、舉手都能各調一種形狀，動作做到一半時，形狀也會變一半。
- 「九軸」分頁改名為「變形」，原本的 3×3 變形網格也在這裡。
- 設定 JSON、備份和 OBS 都會帶著這些形狀。用 v0.9 以前的版本開啟再存檔，點會消失。

### 简体中文
- 可以导入别人做的 PSD 了，不用先把图层改成固定的 ID。编辑器会看日文、英文或中文的图层名称、文件夹名称、上下顺序和位置，认出每个图层是哪个部位。
- 导入前会先打开“图层对应部位”。没把握的图层会有标记，只要检查那几个，不对就重选。选过的对应会跟着角色保存，“更新 PSD”时沿用。这个编辑器自己导出的 PSD 不会出现这一页。
- 一个部位分成很多图层时，会照原本的顺序合成一张。两只眼睛画在同一层时会自动分成左右。图层蒙版、剪贴、不透明度和常见的混合模式也会算进去。
- PSD 只有张开或闭上的其中一种嘴巴时，缺少的嘴形会先用另一张图代替。
- 脸、脖子或身体比 Aiko 大的角色，图不会再被切掉。
- 体型和 Aiko 不同的角色也能自然地动了。导入时会从图里找出脸、眼睛、肩膀和腰的位置，让骨骼和变形网格配合这个角色。之前导入的角色，点击“更新 PSD”再选一次同一个文件就会应用。
- 头发、尾巴和裙子的摆动默认值会按长度调整，短的摆得快，长的摆得慢。
- “半身”“脸部”“头顶”的画面范围，以及 OBS 里的画面，都会对准角色的头和肩膀。
- 没有闭眼图的角色，会用上睫毛来眨眼。
- 图比较大的角色不会再让画面变慢。
- 可以在部位上放点，拖动点来改变形状。点和点会自动连成三角形，也可以自己决定怎么连。头发、眼睛、嘴巴、衣服和手脚都能用，变形后会跟着物理摆动和身体动作走。
- 用点调的形状可以跟着动作变。转头、闭眼、张嘴、身体倾斜、举手都能各调一种形状，动作做到一半时，形状也会变一半。
- “九轴”标签页改名为“变形”，原本的 3×3 变形网格也在这里。
- 设置 JSON、备份和 OBS 都会带着这些形状。用 v0.9 以前的版本打开再保存，点会消失。

## [0.9.0] - 2026-12-26

### 日本語
- キャラクターが話せるようになりました。画面の下の「セリフ」に文を入力して Enter を押すと、声に出して話し、口と頭も一緒に動きます。話している間に入力した文は、順番に続けて話します。
- 声は新しい「ボイス」タブで選びます。ブラウザやシステムに入っている声のほか、このパソコンの中で作る日本語の声（Mio と Yamato）が使えます。この 2 つの声では、口の形が一音ずつ合います。初めて使うときに、Hugging Face から約 10 MB をダウンロードします。
- 話す速さ、声の高さ、音量、口の開きを調整できます。待機モードとマウスモードでは、話すときに頭も自然に動きます。この動きはオフにできます。
- 話す文の気持ちに合わせて、表情と動作が変わるようになりました。「やったー！」では笑ってぴょんと跳ね、「だめだよ」では首を振り、お礼やあいさつではおじぎをします。日本語、英語、中国語に対応し、顔文字と絵文字も手がかりにします（声には出しません）。`[嬉しい]` のようなタグを文に入れると、自分で決められます。「ボイス」タブでオフにできます。
- オンラインの声には、名前に「（オンライン）」と付けました。話す文章が声の提供元（多くはブラウザの提供元）に送られるので、自分で選んだときだけ使います。
- AI と会話できるようになりました。画面の下の「セリフ」を「会話」に切り替えると、入力した文に AI が答え、キャラクターが声、表情、動作で話します。返事がすべて届くのを待たず、できた文から話し始めます。途中で止めることもできます。
- 会話には Claude、OpenAI、Gemini のほか、自分のパソコンで動く AI（Ollama や LM Studio など）を使えます。Claude、OpenAI、Gemini には自分の API キーが必要で、料金はそのサービスから請求されます。キーは、保存を選ばないかぎりページを閉じると消え、バックアップにも OBS にも入りません。
- キャラクターごとに性格と話し方を書けるようになりました。設定 JSON とバックアップにも入りますが、v0.8 以前で開いて保存し直すと失われます。会話そのものは保存しません。
- Mio と Yamato の声が OBS に直接入るようになりました。音量は OBS の音声ミキサーで調整でき、口の動きとも正確に合います。「現在のシーンに追加」で追加したソースには、自動で設定します。v0.8 以前に追加したソースでは、「配信」タブで「声を OBS から流す」をオンにしてください。システムやブラウザの声はこのパソコンからしか流れないので、OBS でパソコンの音を取り込む必要があります。
- マイクの声から「あいうえお」を聞き分けて、口の形を変えるようになりました。これまでは音量と音の高低から推測していました。大きなファンの音やキーボードの音では、口がほとんど動かなくなりました。話している間は声に、黙っている間はカメラの映像に口を合わせます。
- マイクが外れたときや起動しなかったときは、画面に表示します。マイクボタンの下の線は、口の開き方ではなく、音の大きさを表すようになりました。
- 組み込んでいるほかのプログラムのライセンスを、ビルドしたページに入れました。

### English
- The character can now speak. Type a line into Say below the stage and press Enter, and the character says it out loud while its mouth and head move along. Lines that you type while it speaks take their turn.
- Choose a voice in the new Voice tab. Besides the voices of your browser and system, there are two Japanese ones, Mio and Yamato, that your own computer makes. With these the mouth fits every single sound. The first time downloads about 10 MB from Hugging Face.
- You can adjust the speed, the pitch, the volume and the size of the mouth. In the Idle and Mouse modes the head moves naturally while the character speaks, unless you turn that off.
- The face and the gestures follow what the character says. It laughs and hops at "We did it!", shakes its head at "No, you can't", and bows when it says thank you. This works for Japanese, English and Chinese, and smileys and emoji count as well, although they are not read out. To decide yourself, put tags such as `[Happy]` into the text. You can turn this off in the Voice tab.
- Online voices are marked as such. They send what they say to the company that provides them, usually the maker of your browser, so the editor only uses one if you choose it.
- You can now chat with an AI. Switch Say below the stage to Chat, and an AI answers what you type, while the character says it with a voice, faces and gestures. It starts with the first sentence instead of waiting for the whole answer, and you can stop it at any time.
- The chat works with Claude, OpenAI and Gemini, and with an AI on your own computer, such as Ollama or LM Studio. The first three need your own API key, and they bill you for what you use. A key is gone once you close the page, unless you choose to keep it, and it never goes into a backup or to OBS.
- You can describe the personality of each character. It is part of settings JSON files and backups, and is lost if you open and save them in v0.8 or earlier. Conversations are not saved.
- The voices of Mio and Yamato go straight into OBS. You set their volume in its mixer, and they stay in time with the mouth. Add to current scene sets this up for you. For a source from v0.8 or earlier, turn on Play the voice through OBS in the Live tab. The voices of your system and browser only play on your computer, so OBS has to capture its sound.
- The microphone now hears which vowel you say, A, I, U, E or O, and the mouth takes its shape. Before, it guessed from the volume and the tone. A loud fan or a keyboard hardly moves the mouth any more. The mouth follows your voice while you speak and the camera while you are silent.
- The editor tells you when the microphone was disconnected or did not start. The line on its button now shows how loud the sound is, not how far the mouth is open.
- The built page now includes the licenses of the other programs in it.

### 繁體中文
- 角色可以說話了。在畫面下方的「說話」輸入一句話，按 Enter，角色就會說出來，嘴巴和頭部會跟著動。角色還在說話時輸入的句子，會排在後面依序說完。
- 聲音在新的「說話」分頁選擇。除了瀏覽器和系統內建的聲音，還有兩個在這台電腦裡產生的日文聲音 Mio 和 Yamato，嘴形會對上每一個音。第一次使用要從 Hugging Face 下載約 10 MB。
- 可以調整語速、音高、音量和張嘴幅度。在待機和滑鼠模式，說話時頭也會自然擺動，不想要時可以關掉。
- 角色會依句子的心情換表情和動作。說「太好了！」會笑著跳一下，說「不行」會搖頭，道謝和打招呼會鞠躬。中文、日文和英文都看得懂，也會參考顏文字和表情符號，但不會念出來。想自己決定時，在句子裡加上 `[開心]` 這樣的標記。可以在「說話」分頁關掉。
- 線上語音的名稱後面會標「（線上）」。這種聲音會把要說的文字傳給提供聲音的公司，通常是瀏覽器的廠商，所以只有你自己選了才會使用。
- 可以和角色聊天了。把畫面下方的「說話」切到「聊天」，你打的字會由 AI 回答，再由角色用聲音、表情和動作說出來。不用等整段寫完，寫好一句就會先說一句，也可以隨時停止。
- 聊天可以用 Claude、OpenAI、Gemini，也可以用自己電腦上的 AI，例如 Ollama 和 LM Studio。前三個需要你自己的金鑰，費用由那個服務收取。沒有選擇記住時，關掉頁面金鑰就會消失，也不會放進備份或傳給 OBS。
- 每個角色都可以寫個性和說話方式，設定 JSON 和備份也會包含。用 v0.8 以前的版本打開再存檔，這一欄會消失。對話不會存檔。
- Mio 和 Yamato 的聲音可以直接進到 OBS，音量在 OBS 的混音器調整，和嘴形也對得準。用「加到目前場景」加入的來源會自動設好；v0.8 以前加入的，請在「直播」分頁勾選「從 OBS 播放聲音」。系統和瀏覽器的聲音只能從這台電腦播放，要在 OBS 另外擷取。
- 麥克風會聽出你說的是 A、I、U、E、O 哪一個母音，嘴形跟著變。以前只是從音量和音色推測。大聲的風扇和打字聲也不太會再讓嘴巴動。說話的時候嘴巴跟著聲音，安靜時跟著鏡頭。
- 麥克風斷線或沒有啟動時，畫面會告訴你。麥克風按鈕底部的線改成顯示音量，不再是嘴巴張多大。
- 建置出來的網頁附上內含的其他程式的授權。

### 简体中文
- 角色可以说话了。在画面下方的“说话”输入一句话，按 Enter，角色就会说出来，嘴巴和头部会跟着动。角色还在说话时输入的句子，会排在后面依次说完。
- 声音在新的“说话”标签页选择。除了浏览器和系统自带的声音，还有两个在这台电脑里生成的日语声音 Mio 和 Yamato，嘴形会对上每一个音。第一次使用要从 Hugging Face 下载约 10 MB。
- 可以调整语速、音高、音量和张嘴幅度。在待机和鼠标模式，说话时头也会自然摆动，不想要时可以关掉。
- 角色会根据句子的心情换表情和动作。说“太好了！”会笑着跳一下，说“不行”会摇头，道谢和打招呼会鞠躬。中文、日语和英文都看得懂，也会参考颜文字和表情符号，但不会念出来。想自己决定时，在句子里加上 `[开心]` 这样的标记。可以在“说话”标签页关掉。
- 在线语音的名称后面会标“（在线）”。这种声音会把要说的文字发送给提供声音的公司，通常是浏览器的厂商，所以只有你自己选了才会使用。
- 可以和角色聊天了。把画面下方的“说话”切到“聊天”，你输入的文字会由 AI 回答，再由角色用声音、表情和动作说出来。不用等整段写完，写好一句就会先说一句，也可以随时停止。
- 聊天可以用 Claude、OpenAI、Gemini，也可以用自己电脑上的 AI，例如 Ollama 和 LM Studio。前三个需要你自己的密钥，费用由那个服务收取。没有选择记住时，关闭页面密钥就会消失，也不会放进备份或发送给 OBS。
- 每个角色都可以写性格和说话方式，设置 JSON 和备份也会包含。用 v0.8 以前的版本打开再保存，这一栏会消失。对话不会保存。
- Mio 和 Yamato 的声音可以直接进到 OBS，音量在 OBS 的混音器调整，和嘴形也对得准。用“添加到当前场景”添加的来源会自动设好；v0.8 以前添加的，请在“直播”标签页勾选“从 OBS 播放声音”。系统和浏览器的声音只能从这台电脑播放，要在 OBS 另外采集。
- 麦克风会听出你说的是 A、I、U、E、O 哪一个元音，嘴形跟着变。以前只是从音量和音色推测。大声的风扇和打字声也不太会再让嘴巴动。说话的时候嘴巴跟着声音，安静时跟着摄像头。
- 麦克风断开或没有启动时，画面会告诉你。麦克风按钮底部的线改成显示音量，不再是嘴巴张多大。
- 构建出来的网页附上内含的其他程序的许可。

## [0.8.0] - 2026-12-25

### 日本語
- 「動作」タブで、カメラやマウスの動きを記録できるようになりました。「記録」を押すと 3 秒のカウントダウンのあとに始まり、最長 10 秒間の動きがキーフレームになります。そのまま編集でき、元に戻すと記録全体を 1 回で取り消せます。
- カメラはほとんどのトラックを記録します。上体の傾きと肩は「体」がオンのとき、腕、ひじ、手首、手のサインは「腕」もオンのときに記録します。マウスは顔の向き、視線、呼吸だけを記録し、ほかのトラックのキーは残します。「両目閉じ」のトラックにキーがないときは、自然なまばたきも加わります。記録の前に選んだ手のサインと、記録中に押した表情も一緒に記録されます。
- 表情を自分で作れるようになりました。スライダーで作るか、カメラに向かって表情を作り、「＋」を押すと保存されます。あとから名前の変更、更新、削除ができます。1 キャラクターにつき 50 個まで保存でき、「配信」タブと OBS のホットキーにも表示されます。
- 待機中の動きに「落ち着き」「元気」「きょろきょろ」「眠そう」を追加しました。タイムラインのモーションも再生できます。OBS のキャラクターも同じように動きます。
- エディターでもホットキーを使えるようになりました。英字か数字のキーで、表情、動作、出力画面を切り替えられます。
- カメラが、いつもの表情を覚えるようになりました。「校正」を押し、表情をゆるめて口を閉じたまま約 2 秒待つと、次からはそのまま使えます。保存先はこのブラウザだけで、いつでも消せます。
- カメラで体も動かせるようになりました。カメラの設定で「体」をオンにすると、キャラクターがあなたに合わせて上体を傾け、肩をすくめます。離れて座っていても顔を追跡できます。初回は約 9 MB をダウンロードします。
- 実験的機能として、カメラで腕も動かせます。「腕」もオンにすると、キャラクターがあなたに合わせて腕を上げ下げし、ひじを曲げます。手を振ると、頭の横で手を振ります。まだ安定していないため、急に腕が下がったり上がったりすることがあります。手首と指は追跡しません。
- 腕を上げると肩とわきが、手を上げるとひじが曲がり、腕は体につながったまま動きます。体に隠れていた腕の部分も描き足し、書き出す PSD に入れました。以前の PSD から作ったキャラクターも同じように曲がりますが、腕の下側に輪郭線は付きません。ひじを曲げて描いた腕は、絵の中のひじの位置で曲がります。手が胸の前にある腕と、長い物を上向きに持った腕は、全体が一緒に回ります。
- 腕が曲がる位置は自動で決まります。ずれているときは、「レイヤー」タブの「正面で配置」でオレンジの点をドラッグして直せます。
- 手のサインを出せるようになりました。「姿勢」タブの「手のサイン」で、左右の手をそれぞれ手のひら、握りこぶし、指さし、ピース、サムズアップに切り替えられます。「自動」では、腕の向きに合わせて手のひらと手の甲が入れ替わります。カメラやマウスで動かしている間も押せて、カスタム表情に保存するとホットキーでも出せます。
- 手首を曲げられるようになりました。「ひじ 曲げ」のスライダーを左に動かすと、前腕が体の前に来ます。
- 袖が腕から垂れ、腕の動きに少し遅れて揺れるようになりました。垂れ具合は「骨格」タブの「袖の垂れ」、揺れ方は「物理」タブの「袖」で調整できます。
- Aiko のレイヤーが 46 枚から 62 枚に増えました。手、前腕、袖の内側、手のサインが独立したレイヤーです。手の回る位置がずれているときも、「正面で配置」でオレンジの点をドラッグして直せます。
- 左右の目を別々に追跡します。まばたきでは両目が一緒に閉じ、ウインクでは片目だけがしっかり閉じます。ウインクはカメラの設定でオフにできます。
- 話しているときの口が、あ・い・う・え・お の 5 つの形になりました。
- 目、眉、口は、いつもの表情との違いで動くようになりました。目が細めの人でも、目が半分閉じたまま、眉が下がったままにはなりません。横を向いたときに、左右の眉の高さがずれることもなくなりました。
- 話しているときの口と、まばたきへの反応が速くなりました。
- マウスモードでも自然にまばたきします。まばたきの間隔も一定ではなくなりました。
- 待機中に表情を押しても手動に切り替わらず、待機中の動きに重なるようになりました。
- 待機から手動に切り替えると、正面を向いた落ち着いた表情から始まるようになりました。顔を横に向けたまま、目を半分閉じたままで止まることはありません。
- 「姿勢」タブに、上体の傾き、左右の腕、左右のひじ、左右の手首、左右の肩のスライダーを追加しました。表情を作るときにも使えます。
- カメラの「スムージング」を「なめらかさ」のスライダーに変えました。揺れにくさと反応の速さを調整できます。
- キャンバスが横長のとき、「配信」タブから OBS に追加するソースも横長になりました。腕を上げても途中で切れません。v0.7 で追加したソースは、OBS の「プロパティ」で幅を広げてください。高さが 1080 なら、幅は 1920 が目安です。
- タイムラインに 14 本のトラックを追加し、全部で 35 本になりました。体の左右、上下、前後、上体の傾き、左右の腕、左右のひじ、左右の手首、左右の手のサイン、左右の肩です。手のサインは、次のキーの時間に切り替わります。これらを使ったモーション、設定、バックアップのファイルは、v0.7 以前では読み込めません。
- 新しいレイヤーがあるプロジェクトのバックアップは、v0.7 以前では復元できません。Aiko のバックアップも同じです。以前のバックアップは v0.8 で開けます。
- カスタム表情と待機中の動きの設定は、v0.7 以前で開いて保存し直すと失われます。
- 選択中のトラックのキーをまとめて消す「全削除」ボタンを追加しました。
- キーが多いモーションも滑らかに再生します。
- 「口すぼめ」のときに「口幅」を狭くすると、口全体が小さくなるようになりました。
- 「動作」タブを開いても、カメラやマウスの追従は止まらなくなりました。タイムラインを操作すると止まります。
- まばたきやデモ、カメラの追跡の途中でマウスモードに切り替えると、目が半分閉じたまま、またはそのときの表情のまま戻らない問題を修正しました。
- タッチ画面では、指でドラッグした方向をキャラクターが向くようになりました。
- 「正面で配置」を開いたまま PNG を書き出すと、選択中のレイヤーの枠が一緒に写る問題を修正しました。
- 少しだけカメラから外れて戻ると、「顔を検出中」の表示が消えない問題を修正しました。
- スマートフォンや高さの低いウィンドウでカメラの設定を開くと、閉じるボタンが画面の外に出ていた問題を修正しました。

### English
- You can now record a motion with the camera or the mouse in the Keys tab. Recording starts after a 3-second countdown and turns up to 10 seconds of movement into keyframes. Edit them like any other keys, or undo the whole take in one step.
- The camera records most tracks. The lean and the shoulders are part of it while Body is on, and the arms, the elbows, the wrists and the hand signs while Arms is on too. The mouse records only head turns, gaze and breathing, and leaves the keys on the other tracks alone. If the Blink track has no keys, it adds natural blinks. Hand signs you chose before the take and expressions you select during it are recorded too.
- You can now make your own expressions. Shape one with the sliders, or make a face at the camera, and press ＋ to save it. You can rename, update or delete it later. Each character can have 50, and they also appear in the Live tab and among the hotkeys for OBS.
- Added four idle motions: Calm, Lively, Curious and Sleepy. The character can also play the motion from your timeline while idle. The character in OBS moves the same way.
- The editor now has hotkeys of its own. Switch expressions, motions and the output picture with a letter or a digit.
- The camera now remembers your usual face. Select Zero, relax your face and keep your mouth closed for about two seconds, and it is ready for your next visit. It stays in your browser, and you can delete it at any time.
- The camera can now move the body as well. Turn on Body in the camera options, and the character leans and shrugs with you. It also finds your face when you sit further away. The first time downloads about 9 MB.
- The camera can also move the arms, as an experimental feature. Turn on Arms as well, and the character raises its arms and bends its elbows with you. Wave, and it waves next to its head. This is not steady yet, so an arm may suddenly drop or go up. It does not track wrists and fingers.
- Arms bend at the shoulder and at the elbow, and stay attached to the body. The parts of the arms that the body covered are painted in, and exported PSDs include them. Characters made from an older PSD bend too, but the underside of their arms has no outline. An arm that is painted bent keeps its elbow where it is in the picture. An arm turns in one piece if its hand is in front of the chest or holds something long that points up.
- The editor finds the elbow of each arm by itself. If an arm bends in the wrong place, open Align layers in the Layer tab and drag the orange dot to its elbow.
- Characters can now make hand signs. Under Hand Signs in the Pose tab, each hand can show an open palm, a fist, a pointing finger, a peace sign or thumbs up. Auto shows the palm or the back of the hand, depending on where the arm points. The buttons also work while the camera or the mouse moves the character, and a sign that you save as a custom expression can have a hotkey.
- Wrists can now bend. Move an Elbow Bend slider to the left, and the forearm folds in front of the body.
- Sleeves now hang down from the arms and swing a little behind them. Adjust how far they hang with Sleeve Hang in the Rig tab, and how they swing with Sleeves in the Phys tab.
- Aiko now has 62 layers instead of 46. The hands, the forearms, the inside of the sleeves and the hand signs are layers of their own. If a hand turns in the wrong place, drag its orange dot in Align layers as well.
- Each eye is now tracked on its own. A blink closes both eyes together, and a wink closes one eye all the way. You can turn winks off in the camera options.
- The mouth now takes five shapes while you talk, one for each Japanese vowel.
- Eyes, eyebrows and mouth now move by how far they are from your usual face. If your eyes are narrow, the character no longer looks half asleep, and its eyebrows no longer droop. Turning your head no longer leaves one eyebrow higher than the other.
- The mouth follows your speech more closely, and blinks are quicker.
- The character now blinks naturally in mouse mode, and blinks no longer come at fixed intervals.
- Pressing an expression in idle mode now puts it on top of the idle motion instead of switching to manual.
- Switching from idle to manual now starts from a relaxed face that looks ahead, instead of stopping in the middle of a turn or a blink.
- The Pose tab has new sliders for the lean, each arm, each elbow, each wrist and each shoulder. Expressions can use them too.
- Smoothing in the camera options is now a slider. Choose between a calmer character and a faster one.
- On a landscape canvas, sources that the Live tab adds to OBS are now wide too, so raised arms are no longer cut off. For a source from v0.7, open its Properties in OBS and make it wider, for example 1920 for a height of 1080.
- The timeline has 14 new tracks, which makes 35: the body sideways, up and down, and closer, the lean, each arm, each elbow, each wrist, each hand sign and each shoulder. A hand sign changes when the next key is reached. Motion, settings and backup files that use them cannot be opened in v0.7 or older.
- Project backups with the new layers, which includes every new backup of Aiko, cannot be restored in v0.7 or older. Older backups open in v0.8.
- Custom expressions and the choice of idle motion are lost when a file is opened and saved again in v0.7 or older.
- Added a Clear button that deletes every key on the selected track.
- Motions with many keys now play smoothly.
- A narrow Mouth Width now makes a round mouth smaller as a whole.
- Opening the Keys tab no longer ends camera or mouse tracking. It ends when you use the timeline.
- Fixed the eyes staying half closed, or the last face staying on, after switching to Mouse from a blink, a demo or the camera.
- On a touch screen, the character now follows your finger in mouse mode.
- Fixed the frame of the selected layer showing up in a PNG that is exported while Align layers is open.
- Fixed “Looking for face…” staying on after you left the picture for a moment.
- Fixed the camera options pushing the Close button off the screen on phones and in low windows.

### 繁體中文
- 「動作」分頁可以用鏡頭或滑鼠錄製動作了。按「錄製」後倒數 3 秒，最多錄 10 秒，動作會變成關鍵影格，可以接著修改，也可以一次復原整段錄製。
- 鏡頭會錄下大部分軌道。上身傾斜和肩膀要勾選「身體」才會錄，手臂、手肘、手腕和手勢還要再勾選「手臂」。滑鼠只錄轉頭、視線和呼吸，其他軌道的影格會保留；「雙眼閉眼」軌道沒有影格時，會加上自然的眨眼。錄製前選好的手勢，和錄製時按下的表情，都會一起錄進去。
- 可以自己做表情了。用滑桿調好，或對著鏡頭做出表情，再按「＋」就會存起來，之後可以改名、更新或刪除。每個角色最多 50 個，也會出現在「直播」分頁和 OBS 的快捷鍵裡。
- 新增沉穩、活潑、東張西望、愛睏 4 種待機動作，也可以播放時間軸上的動作。OBS 裡的角色會做同樣的動作。
- 編輯器裡也能用快捷鍵了。用英文字母或數字鍵切換表情、動作和輸出畫面。
- 鏡頭會記住你平常的表情了。按「校正」，放鬆表情、閉上嘴巴約兩秒，下次開鏡頭就能直接使用。校正只存在這個瀏覽器，隨時可以刪除。
- 鏡頭也能帶動身體了。在鏡頭設定勾選「身體」，角色會跟著你傾斜、聳肩，坐遠一點也追得到臉。第一次要下載約 9 MB。
- 鏡頭也能帶動手臂，這是實驗功能。再勾選「手臂」，角色會跟著你抬手、彎手肘。你揮手，角色也會在頭旁邊揮手。目前還不太穩定，手有時會突然放下或舉起。鏡頭不會追蹤手腕和手指。
- 抬手時，肩膀和腋下會跟著彎曲，舉起手時手肘也會彎，手臂和身體連在一起。手臂被身體遮住的部分也補畫了，匯出的 PSD 會包含進去。用舊版 PSD 做的角色也會這樣彎曲，只是手臂下緣沒有描線。原圖手臂有彎的，會在圖上手肘的位置彎；手擺在胸前，或是拿著朝上的長東西，整隻手會一起轉。
- 手肘的位置會自動找。手臂彎的地方不對時，在「圖層」分頁打開「正面對位」，把橘色圓點拖到手肘上就好。
- 可以換手勢了。在「姿勢」分頁的「手勢」，左右手可以分別選手掌、握拳、食指、比 YA 或比讚。選「自動」時，會依手臂的方向換成手心或手背。用鏡頭或滑鼠操控時也能按，存成自訂表情後還能設定快捷鍵。
- 手腕可以彎了。把「手肘彎曲」的滑桿往左拉，前臂會彎到身體前面。
- 袖子會從手臂垂下來，手臂動的時候晚一點跟著擺動。要垂多少，在「骨架」分頁調整「袖子下垂」；擺動的方式，在「物理」分頁的「袖子」調整。
- Aiko 從 46 個圖層增加到 62 個，手、前臂、袖子內側和手勢都是獨立的圖層。手轉的位置不對時，也可以在「正面對位」拖曳橘色圓點。
- 左右眼分開追蹤。眨眼時兩眼一起閉，眨單眼時只有那一隻會完全閉上；也可以在鏡頭設定關掉眨單眼。
- 說話時的嘴形有 A、I、U、E、O 五種（日文的あいうえお）。
- 眼睛、眉毛和嘴巴改成跟你平常的表情比較。眼睛比較小的人，角色不會再一直半閉著眼，眉毛也不會一直垂著。轉頭時，兩邊眉毛也不會再一高一低。
- 說話和眨眼時，角色的反應更快。
- 滑鼠模式也會自然眨眼，眨眼的間隔不再固定。
- 待機時按表情，會疊在待機動作上，不再切到手動。
- 從待機切到手動時，角色會從正面的放鬆表情開始，不再停在轉頭或眨眼到一半的樣子。
- 「姿勢」分頁新增上身傾斜、左右手抬高、左右手肘彎曲、左右手腕彎曲和左右肩聳起的滑桿，做表情時也可以用。
- 鏡頭的「平滑濾波」改成「平滑程度」滑桿，可以選擇要平穩一點，還是反應快一點。
- 畫布是橫式時，從「直播」分頁加到 OBS 的來源也改成橫式，抬手時不會再被切掉。用 v0.7 加入的來源，請在 OBS 的「屬性」把寬度改大，例如高度 1080 時改成 1920。
- 時間軸新增 14 條軌道，共 35 條：身體左右、上下、前後，上身傾斜，左右手抬高、左右手肘彎曲、左右手腕彎曲、左右手手勢和左右肩聳起。手勢會等到下一個影格的時間才換。用到這些軌道的動作、設定和備份檔，v0.7 和更早的版本無法讀取。
- 有這些新圖層的專案備份，v0.7 和更早的版本無法還原，Aiko 的新備份也是。舊版的備份可以在 v0.8 打開。
- 用 v0.7 或更早的版本打開檔案再存檔，自訂表情和待機動作的設定會消失。
- 新增「清空」按鈕，一次刪除所選軌道的所有影格。
- 影格很多的動作，現在也能順暢播放。
- 「圓嘴」搭配收窄的「嘴寬」時，整個嘴巴會跟著縮小。
- 打開「動作」分頁時，不會再中斷鏡頭或滑鼠追蹤；操作時間軸後才會停止。
- 修正眨眼、展演或鏡頭追蹤到一半時切到滑鼠模式，眼睛停在半閉、臉停在當時表情的問題。
- 在觸控螢幕使用滑鼠模式時，角色會看向手指拖曳的位置。
- 修正開著「正面對位」匯出 PNG 時，選取框也出現在圖上的問題。
- 修正短暫離開鏡頭再回來後，一直顯示「尋找人臉中」的問題。
- 修正在手機或較矮的視窗打開鏡頭設定時，關閉鈕跑到畫面外的問題。

### 简体中文
- “动作”标签页可以用镜头或鼠标录制动作了。点击“录制”后倒数 3 秒，最多录 10 秒，动作会变成关键帧，可以接着修改，也可以一次撤销整段录制。
- 镜头会录下大部分轨道。上身倾斜和肩膀要勾选“身体”才会录，手臂、手肘、手腕和手势还要再勾选“手臂”。鼠标只录转头、视线和呼吸，其他轨道的关键帧会保留；“双眼闭眼”轨道没有关键帧时，会加上自然的眨眼。录制前选好的手势，和录制时点击的表情，都会一起录进去。
- 可以自己做表情了。用滑杆调好，或对着镜头做出表情，再点击“＋”就会保存，之后可以改名、更新或删除。每个角色最多 50 个，也会出现在“直播”标签页和 OBS 的快捷键里。
- 新增沉稳、活泼、东张西望、犯困 4 种待机动作，也可以播放时间轴上的动作。OBS 里的角色会做同样的动作。
- 编辑器里也能用快捷键了。用英文字母或数字键切换表情、动作和输出画面。
- 镜头会记住你平常的表情了。点击“校正”，放松表情、闭上嘴巴约两秒，下次开镜头就能直接使用。校正只存在这个浏览器，随时可以删除。
- 镜头也能带动身体了。在镜头设置勾选“身体”，角色会跟着你倾斜、耸肩，坐远一点也追得到脸。第一次要下载约 9 MB。
- 镜头也能带动手臂，这是实验功能。再勾选“手臂”，角色会跟着你抬手、弯手肘。你挥手，角色也会在头旁边挥手。目前还不太稳定，手有时会突然放下或举起。镜头不会追踪手腕和手指。
- 抬手时，肩膀和腋下会跟着弯曲，举起手时手肘也会弯，手臂和身体连在一起。手臂被身体遮住的部分也补画了，导出的 PSD 会包含进去。用旧版 PSD 做的角色也会这样弯曲，只是手臂下缘没有描线。原图手臂有弯的，会在图上手肘的位置弯；手摆在胸前，或是拿着朝上的长东西，整只手会一起转。
- 手肘的位置会自动查找。手臂弯的地方不对时，在“图层”标签页打开“正面对齐”，把橙色圆点拖到手肘上就好。
- 可以换手势了。在“姿势”标签页的“手势”，左右手可以分别选手掌、握拳、食指、比耶或点赞。选“自动”时，会根据手臂的方向换成手心或手背。用镜头或鼠标操控时也能点，保存为自定义表情后还能设置快捷键。
- 手腕可以弯了。把“手肘弯曲”的滑杆往左拉，前臂会弯到身体前面。
- 袖子会从手臂垂下来，手臂动的时候晚一点跟着摆动。要垂多少，在“骨架”标签页调整“袖子下垂”；摆动的方式，在“物理”标签页的“袖子”调整。
- Aiko 从 46 个图层增加到 62 个，手、前臂、袖子内侧和手势都是独立的图层。手转的位置不对时，也可以在“正面对齐”拖动橙色圆点。
- 左右眼分开追踪。眨眼时两眼一起闭，眨单眼时只有那一只会完全闭上；也可以在镜头设置关掉眨单眼。
- 说话时的嘴形有 A、I、U、E、O 五种（日文的あいうえお）。
- 眼睛、眉毛和嘴巴改成跟你平常的表情比较。眼睛比较小的人，角色不会再一直半闭着眼，眉毛也不会一直垂着。转头时，两边眉毛也不会再一高一低。
- 说话和眨眼时，角色的反应更快。
- 鼠标模式也会自然眨眼，眨眼的间隔不再固定。
- 待机时点击表情，会叠加在待机动作上，不再切换到手动。
- 从待机切换到手动时，角色会从正面的放松表情开始，不再停在转头或眨眼到一半的样子。
- “姿势”标签页新增上身倾斜、左右手抬高、左右手肘弯曲、左右手腕弯曲和左右肩耸起的滑杆，做表情时也可以用。
- 镜头的“平滑滤波”改成“平滑程度”滑杆，可以选择要平稳一点，还是反应快一点。
- 画布是横式时，从“直播”标签页加到 OBS 的来源也改成横式，抬手时不会再被切掉。用 v0.7 加入的来源，请在 OBS 的“属性”把宽度改大，例如高度 1080 时改成 1920。
- 时间轴新增 14 条轨道，共 35 条：身体左右、上下、前后，上身倾斜，左右手抬高、左右手肘弯曲、左右手腕弯曲、左右手手势和左右肩耸起。手势会等到下一个关键帧的时间才换。用到这些轨道的动作、设置和备份文件，v0.7 和更早的版本无法读取。
- 有这些新图层的项目备份，v0.7 和更早的版本无法恢复，Aiko 的新备份也是。旧版的备份可以在 v0.8 打开。
- 用 v0.7 或更早的版本打开文件再保存，自定义表情和待机动作的设置会消失。
- 新增“清空”按钮，一次删除所选轨道的所有关键帧。
- 关键帧很多的动作，现在也能流畅播放。
- “圆嘴”搭配收窄的“嘴宽”时，整个嘴巴会跟着缩小。
- 打开“动作”标签页时，不会再中断镜头或鼠标追踪；操作时间轴后才会停止。
- 修正眨眼、展演或镜头追踪到一半时切换到鼠标模式，眼睛停在半闭、脸停在当时表情的问题。
- 在触控屏幕使用鼠标模式时，角色会看向手指拖动的位置。
- 修正开着“正面对齐”导出 PNG 时，选中框也出现在图上的问题。
- 修正短暂离开镜头再回来后，一直显示“寻找人脸中”的问题。
- 修正在手机或较矮的窗口打开镜头设置时，关闭按钮跑到画面外的问题。

## [0.7.1] - 2026-12-23

### 日本語
- v0.7.0 で、ブラウザが Cookie とサイトデータをブロックしていると、エディターが開かない問題を修正しました。この設定では、追加したキャラクターや編集した内容は、ページを閉じるか再読み込みすると消えます。残すには「プロジェクト保存」を使ってください。

### English
- Fixed the editor not opening in v0.7.0 when the browser blocks cookies and site data. With that setting, characters you add and edits you make are lost when the page is closed or reloaded. Use Back up project to keep them.

### 繁體中文
- 修正 v0.7.0 在瀏覽器封鎖 Cookie 和網站資料時，編輯器打不開的問題。這樣設定時，加入的角色和修改的內容在關閉或重新整理頁面後會消失，要保留請用「備份角色專案」。

### 简体中文
- 修正 v0.7.0 在浏览器阻止 Cookie 和网站数据时，编辑器打不开的问题。这样设置时，添加的角色和修改的内容在关闭或刷新页面后会丢失，要保留请用“备份角色项目”。

## [0.7.0] - 2026-12-23

### 日本語
- 「配信」タブを追加しました。OBS の WebSocket のパスワードを入力して「現在のシーンに追加」を押すと、キャラクターが背景を透明にしたまま OBS に表示され、カメラやマウス、モーションに合わせて動きます。OBS 28 以降が必要です。Mac の OBS にブラウザソースが 1 つもない場合は、最初に追加したあと、OBS を開き直してください。使い方は [OBS で配信する](docs/OBS.md)をご覧ください。
- エディターがほかのウィンドウに隠れても、別のタブに切り替えても、OBS のキャラクターは動き続けます。エディターを閉じると自然に呼吸し、OBS の再起動後も最後のキャラクターを表示します。
- カメラとマウスのモードで表情や動作を押すと、追跡を止めずに重ねるようになりました。
- OBS 用のホットキーのスクリプトを追加しました。ほかのソフトの操作中も、表情、動作、構図を切り替えられます。キーを押している間だけ表情を出すこともできます。
- 低負荷モードでは、出力を 30 FPS、エディターのプレビューを約 10 FPS に抑えます。
- ブラウザソースのないソフトでは、別ウィンドウに出力して、背景をクロマキーで抜けます。
- ほかのプログラムから、OBS の WebSocket を通して表情、動作、構図を操作できます。
- カメラの追跡で、左右が逆になる問題を修正しました。片目だけを閉じても、キャラクターの両目が閉じることはなくなりました。片方の眉だけを上げたりひそめたりする動きや、口を片側に寄せる動きも、鏡と同じ側に出ます。顔を大きく横に向けている間は、両目が一緒に動きます。

### English
- Added the Live tab. Enter the WebSocket password of OBS and press Add to current scene. The character appears in OBS with a transparent background and follows the camera, the mouse or your motion. This needs OBS 28 or newer. On a Mac, if OBS has no browser source yet, restart OBS after adding the first one. See [Stream with OBS](docs/en/OBS.md).
- The character in OBS keeps moving when other windows cover the editor or you switch to another tab. It breathes on its own when the editor is closed, and OBS shows the last character again after a restart.
- In camera and mouse mode, expressions and motions now go on top of the tracking instead of ending it.
- Added a hotkey script for OBS. It changes expressions, motions and views while you use other programs, and can show an expression only while its key is held.
- Low load runs the output at 30 FPS and the preview in the editor at about 10 FPS.
- For programs without a browser source, a separate window shows the character on a color for the chroma key.
- Other programs can change the expression, motion and view through the WebSocket server of OBS.
- Fixed left and right in camera tracking. Closing one eye no longer closes both eyes of the character, and raising or lowering one eyebrow or pulling the mouth to one side now shows on the same side as in a mirror. While your head is turned far to one side, both eyes move together.

### 繁體中文
- 新增「直播」分頁。輸入 OBS 的 WebSocket 密碼，按「加到目前場景」，角色就會以透明背景顯示在 OBS，並跟著鏡頭、滑鼠或動作一起動。需要 OBS 28 以上。Mac 版 OBS 如果原本沒有瀏覽器來源，第一次加入後要重新開啟 OBS。做法見[用 OBS 直播](docs/zh-TW/OBS.md)。
- 編輯器被其他視窗蓋住，或切到別的分頁時，OBS 裡的角色會繼續動。關掉編輯器後，角色會自己呼吸；OBS 重開後，也會顯示最後一次的角色。
- 在鏡頭和滑鼠模式按表情或動作，現在會疊加在追蹤上，不會中斷追蹤。
- 新增 OBS 快捷鍵腳本，操作其他程式時也能切換表情、動作和構圖，也可以設成按住時才顯示表情。
- 低負載模式會把輸出降為 30 FPS，編輯器裡的預覽約 10 FPS。
- 軟體沒有瀏覽器來源時，可以輸出到獨立視窗，再用色度鍵去掉背景。
- 其他程式可以透過 OBS 的 WebSocket 切換表情、動作和構圖。
- 修正鏡頭追蹤左右相反的問題。只閉一隻眼時，角色不會再兩眼都閉；單邊挑眉、皺眉和歪嘴，也會出現在和鏡子裡相同的一側。頭轉得比較開時，兩眼會一起動。

### 简体中文
- 新增“直播”标签页。输入 OBS 的 WebSocket 密码，点“添加到当前场景”，角色就会以透明背景显示在 OBS，并跟着摄像头、鼠标或动作一起动。需要 OBS 28 以上。Mac 版 OBS 如果原本没有浏览器来源，第一次添加后要重新打开 OBS。做法见[用 OBS 直播](docs/zh-CN/OBS.md)。
- 编辑器被其他窗口挡住，或切换到别的标签页时，OBS 里的角色会继续动。关掉编辑器后，角色会自己呼吸；OBS 重启后，也会显示最后一次的角色。
- 在镜头和鼠标模式点表情或动作，现在会叠加在追踪上，不会中断追踪。
- 新增 OBS 快捷键脚本，操作其他程序时也能切换表情、动作和构图，也可以设成按住时才显示表情。
- 低负载模式会把输出降为 30 FPS，编辑器里的预览约 10 FPS。
- 软件没有浏览器来源时，可以输出到独立窗口，再用色度键去掉背景。
- 其他程序可以通过 OBS 的 WebSocket 切换表情、动作和构图。
- 修正摄像头追踪左右相反的问题。只闭一只眼时，角色不会再两眼都闭；单边挑眉、皱眉和歪嘴，也会出现在和镜子里相同的一侧。头转得比较开时，两眼会一起动。

## [0.6.0] - 2026-12-22

### 日本語
- 「動作」タブを追加しました。タイムラインにキーフレームを追加して、10 秒のループモーションを作れます。トラックは顔の向き、視線、目、口、眉、赤面、呼吸など 21 本です。キーはドラッグで別の時間へ移動でき、同じトラック内でコピーと貼り付けもできます。
- キーの間の緩急は、線形、イーズイン、イーズアウト、イーズイン・アウトから選べます。制御点をドラッグして、自分で調整することもできます。
- 再生すると、髪、しっぽ、衣装も一緒に揺れます。ループして先頭に戻っても、揺れは途切れません。
- キーフレームはキャラクターと一緒に自動で保存され、設定 JSON とプロジェクトのバックアップにも入ります。風は、これまでどおり「物理」タブの「風の設定」で調整します。
- モーションだけをファイルに保存できます。「動作を書き出し」で `Mochi.motion.json` に保存し、「動作を読込」で好きなキャラクターに読み込みます。置き換わるのはキーフレームだけで、レイヤー、物理、輪郭の設定は変わりません。元に戻すこともできます。
- Firefox でスライダーの線が表示されない問題と、Safari でドラッグ中に画面の文字が選択されてしまう問題を修正しました。ダークテーマでは、数値欄の矢印と空のチェックボックスも暗い色で表示します。

### English
- Added the Keys tab, a timeline for building 10-second looping motions from keyframes. Its 21 tracks include head turns, gaze, eyes, mouth, eyebrows, blush and breathing. Drag a key to another time, or copy and paste it along the same track.
- Set the pace between two keys with Linear, Ease in, Ease out or Ease in-out, or drag the handles to shape your own curve.
- Hair, tail and clothes move with the motion and keep swinging when it loops back to the start.
- Keyframes are saved with the character and included in settings JSON files and project backups. Wind is still set under Wind settings in the Phys tab.
- A motion can be saved on its own. Export motion writes it to `Mochi.motion.json`, and Import motion loads it into any character. Only the keyframes are replaced, so layers, physics and face shape stay as they are, and you can undo it.
- Sliders now show their track in Firefox, and dragging in Safari no longer selects interface text. In the dark theme, number arrows and empty check boxes are dark as well.

### 繁體中文
- 新增「動作」分頁，可以在時間軸上放關鍵影格，做出 10 秒的循環動作。共 21 條軌道，包含轉頭、視線、眼睛、嘴巴、眉毛、臉紅和呼吸。影格可以拖到其他時間，也能在同一條軌道上複製貼上。
- 兩個影格之間的快慢可以選線性、緩入、緩出或緩入緩出，也能拖曳控制點自己調整。
- 播放時，頭髮、尾巴和衣服會跟著擺動，循環回到開頭也不會中斷。
- 影格會隨角色自動儲存，也包含在設定 JSON 和專案備份裡。風力仍在「物理」分頁的「風力設定」調整。
- 動作可以單獨存成檔案。按「匯出動作」存成 `Mochi.motion.json`，再用「匯入動作」載入到任何角色。載入時只換關鍵影格，圖層、物理和臉型不變，也可以復原。
- 修正 Firefox 的滑桿沒有軌道線，以及在 Safari 拖曳時會反白介面文字的問題。深色主題的數字欄箭頭和未勾選的方格，也改成深色。

### 简体中文
- 新增「动作」标签页，可以在时间轴上添加关键帧，做出 10 秒的循环动作。共 21 条轨道，包含转头、视线、眼睛、嘴巴、眉毛、脸红和呼吸。关键帧可以拖到其他时间，也能在同一条轨道上复制粘贴。
- 两个关键帧之间的快慢可以选线性、缓入、缓出或缓入缓出，也能拖动控制点自己调整。
- 播放时，头发、尾巴和衣服会跟着摆动，循环回到开头也不会中断。
- 关键帧会随角色自动保存，也包含在设置 JSON 和项目备份里。风力仍在「物理」标签页的「风力设置」调整。
- 动作可以单独保存为文件。点击「导出动作」保存为 `Mochi.motion.json`，再用「导入动作」载入到任何角色。载入时只替换关键帧，图层、物理和脸型不变，也可以撤销。
- 修复 Firefox 的滑块没有轨道线，以及在 Safari 中拖动时会选中界面文字的问题。深色主题的数字框箭头和未勾选的方框，也改为深色。

## [0.5.1] - 2026-12-22

### 日本語
- 縦横比の異なる PSD を読み込むと、キャラクターが伸び縮みする問題を修正しました。高さに合わせて中央に配置し、左右にはみ出した部分は切り取ります。該当する場合は、読み込み後のメッセージでお知らせします。以前の版で読み込んで形が崩れたキャラクターは、PSD をもう一度読み込むと直ります。
- スライダーやメニューを操作した直後に ⌘/Ctrl + Z が効かない問題を修正しました。文字入力欄では、これまでどおり入力内容だけを元に戻します。
- マウス追従中にポインターがウィンドウの外へ出ると、キャラクターが正面に戻るようにしました。

### English
- PSDs with a different aspect ratio no longer stretch the character. The artwork is scaled by height and centered, anything beyond the sides is cropped, and the import message says so. To repair a character distorted by an earlier version, import its PSD again.
- ⌘/Ctrl + Z now works right after using a slider or a menu. Text fields keep their own undo.
- In Mouse Follow mode, the character faces front again when the pointer leaves the window.

### 繁體中文
- 匯入畫布比例不同的 PSD 時，角色不再變形。圖稿會依高度等比例置中，左右超出的部分會裁掉，匯入後也會顯示提示。舊版匯入後已經變形的角色，重新匯入 PSD 就能修正。
- 操作滑桿或選單後，可以直接按 ⌘/Ctrl + Z 復原。文字欄位仍使用自己的復原。
- 在滑鼠跟隨模式下，游標離開視窗後，角色會轉回正面。

### 简体中文
- 导入画布比例不同的 PSD 时，角色不再变形。图稿会按高度等比例居中，左右超出的部分会裁掉，导入后也会显示提示。旧版导入后已经变形的角色，重新导入 PSD 就能修复。
- 操作滑块或菜单后，可以直接按 ⌘/Ctrl + Z 撤销。文本框仍使用自己的撤销。
- 在鼠标跟随模式下，光标离开窗口后，角色会转回正面。

## [0.5.0] - 2026-12-20

### 日本語
- 自作キャラクターの不足パーツを透明にし、クリッピング元のない PSD レイヤーは非表示でクリッピングを解除します。レイヤー調整後の横髪の衝突判定と低フレームレート時の FPS 表示も修正しました。
- 物理演算を毎秒 180 回の固定ステップに変更。髪の遅れ、耳の弾み、しっぽの連動、スカートの広がりを調整し、腰飾りの房と髪飾りを個別に設定できるようにしました。
- 横髪が頬、肩、胸元へ入り込む動きを抑えます。物理ボーン、衝突範囲、接触点を表示し、0.25× と 0.5× で再生できます。
- 10 グループのプリセットと、キャラクター別の風向き、強さ、突風、乱れを追加。以前のプロジェクトでは元の風力が使われます。
- 顎下を顔の色に合わせて描画し、PSD の不足部品の表示と多言語のレイヤー名を改善。パーツ分け用プロンプトも追加しました。
- 狭い画面でパーツ一覧が操作パネルを押し出す問題と、再生速度の表示が切れる問題を修正しました。

### English
- Missing custom parts stay transparent. PSD layers without a clipping base are exported hidden and unclipped. Side-lock collisions follow layer edits, and the FPS counter uses actual frame intervals.
- Physics now runs at 180 fixed steps per second. Hair tips lag behind the roots, ears flex, the tail swings in stages and the skirt flares. The waist tassel and hair ornament have independent controls.
- Side locks now respond to contact along the cheeks, shoulders and torso. Inspect bones, the collision zone and contact points at 0.25× or 0.5× speed.
- Added presets for ten groups and per-character wind direction, strength, gusts and turbulence. Older projects retain their original motion-driven wind.
- Added a skin-matched jaw underside, missing-part indicators for PSD imports, localized layer names and a layer separation prompt.
- Fixed the collapsed layer list displacing controls on phones and the playback speed being cut off.

### 繁體中文
- 自訂角色缺件時保持透明，匯出 PSD 時會隱藏缺少底層的剪裁圖層並解除剪裁。側髮碰撞會跟隨圖層調整，FPS 改用實際幀間隔計算。
- 物理運算固定為每秒 180 次。調整髮尾延遲、耳尖回彈、尾巴分段擺動和裙襬展開，腰飾流蘇與頭飾可獨立設定。
- 側髮會避開臉頰、肩膀與胸前的碰撞區。可用 0.25× 或 0.5× 檢視物理骨骼、碰撞範圍與接觸點。
- 10 組部件均可套用參數預設。風向、強度、陣風和隨機擾動會隨角色儲存，舊專案沿用動作原有的風力。
- 下顎底面會配合膚色。改善 PSD 缺件提示和多語圖層名稱，新增拆圖提示詞。
- 修正手機版圖層清單收合後仍占用高度，以及播放倍率顯示不完整的問題。

### 简体中文
- 自定义角色缺件时保持透明，导出 PSD 时会隐藏缺少底层的剪贴图层并解除剪贴。侧发碰撞会跟随图层调整，FPS 改用实际帧间隔计算。
- 物理运算固定为每秒 180 次。调整发梢延迟、耳尖回弹、尾巴分段摆动和裙摆展开，腰饰流苏与头饰可独立设置。
- 侧发会避开脸颊、肩膀与胸前的碰撞区。可用 0.25× 或 0.5× 查看物理骨骼、碰撞范围与接触点。
- 10 组部件均可应用参数预设。风向、强度、阵风和随机扰动随角色保存，旧项目沿用动作原有的风力。
- 下颌底面会匹配肤色。改进 PSD 缺件提示和多语言图层名称，新增拆图提示词。
- 修复手机版图层列表收起后仍占用高度，以及播放倍率显示不完整的问题。

## [0.4.1] - 2026-12-17

### 日本語
- **WebGL2 メッシュレンダラーとレイヤーバッチ処理**：アトラスタイリング対応の共有 WebGL2 メッシュラスタライザーと遅延レイヤーバッチを導入し、CPU 側の `getImageData` 読み戻しを廃止して描画性能を向上。
- **肩関節のスキニング整合と素材更新**：`poseBones` で腕の肩関節を胴体の皮膚変形に連動させ、`Body_Top.png` ソーステクスチャを更新。
- **初期表示言語の自動判定**：UI 言語の初期値を「Auto（システム言語に従う）」に変更し、中国語（繁体字／簡体字）の言語選択表記をローカライズ。
- **テスト拡充**：WebGL2 メッシュ描画およびレイヤーバッチ処理のユニットテストを追加。

### English
- **WebGL2 Mesh Renderer & Layer Batching**: Added a shared WebGL2 mesh rasterizer with atlas tiling and deferred layer batching, passing offscreen canvases directly to mesh surfaces instead of CPU `getImageData` readbacks.
- **Shoulder Skin Alignment & Artwork Update**: Aligned arm shoulder joints with torso skin deformation in `poseBones` and updated the `Body_Top.png` source texture.
- **Auto Default UI Language**: Switched default UI language to `auto` (follow browser/system language with Japanese fallback) and localized Chinese language selector labels.
- **Tests**: Added unit tests covering WebGL2 mesh rendering and layer batching.

## [0.4.0] - 2026-12-17

### 日本語

#### キャラクターエディターとレイヤー制御
- **正面で配置モード**：基準位置・手動調整・動的変形を分離し、キャンバス上でのクリック選択、ドラッグ移動、中心線・スナップ、数値入力、矢印キーによる 1 px / 10 px 微調整、原画比較に対応。
- **拡大・縮小、回転、回転中心**：各レイヤーのスケール（25%–250%）、回転（-180°–180°）、回転中心（0%–100%）を非破壊で調整可能。正面キャンバスに回転済み枠と回転中心マーカーを表示し、ヒットテストにも反映。
- **不透明度・ロック・重ね順**：レイヤーごとの不透明度（0%–100%）、編集ロック（キャンバス選択・ドラッグ・キー微調の保護）、前面／背面への重ね順変更（クリッピングマスクを親レイヤーに自動追従）とリセットを追加。
- **操作履歴とプロジェクト保存**：最大 100 ステップの元に戻す／やり直し（ドラッグ 1 回＝1 操作）、キャラクター単位の自動保存、`.mochi.json` による完全バックアップ・新規キャラ復元を追加。

#### キャラクターライブラリ・PSD・多言語対応
- **IndexedDB キャラクターライブラリ**：内蔵キャラクター「伏見アイコ(Aiko)」（46 レイヤー）を変更せず、カスタム PSD キャラクターの追加・切替・更新・削除に対応。
- **PSD 入出力**：46 レイヤーの名称・座標・クリッピングマスク・差分表情・重ね順・不透明度を保持して書き出し／再読み込み（再読み込み時に移動量を二重適用しない）。
- **4 言語 UI とテーマ設定**：日本語を初期表示とし、英語・繁体字中国語・簡体字中国語・システム言語追従に対応。外観テーマとアクセントカラーの設定モーダル、左右ペアのパーツ一覧を追加。

#### 顔・体トラッキングとモーション（初期開発〜v0.4.0 累計）
- **9 軸リグと物理演算**：3×3 ワープデフォーマー、頭部 9 方向ターン、顎・首パッチ補正、髪・耳・しっぽ・スカート・胸などの揺れ物物理と 24 秒デモ／12 種類の表情プリセットを実装。
- **Web カメラ・マイク連動**：MediaPipe FaceLandmarker による顔・体トラッキング、独立した眉制御、頬膨らみ・驚き・自動赤面、One-Euro フィルター、各種感度スライダー、プライバシー保護表示、顔ロスト時の自動待機復帰、マイク音声リップシンクを実装。

#### 公開・配布整備
- **分離ライセンス**：ソースコードは GNU GPL v3.0（`LICENSE-CODE`）、内蔵キャラクター「伏見アイコ(Aiko)」の美術素材は All Rights Reserved（`LICENSE-ASSETS`）に分離。
- **GitHub Pages 自動デプロイ**：`main` ブランチへのプッシュ時にビルド・83 項目のテストを実行し公開する `.github/workflows/pages.yml` を追加。

---

### English

#### Character Editor & Layer Controls
- **Layer Alignment Mode**: Separates base artwork coordinates, user adjustments, and dynamic deformations; adds canvas picking, dragging, center guides, snapping, numeric inputs, 1 px / 10 px arrow-key nudging, and original-artwork comparison.
- **Scale, Rotation & Custom Pivot**: Non-destructive per-layer scale (25%–250%), rotation (-180°–180°), and custom pivot (0%–100%) with transformed bounding box, pivot reticle, and inverse-transformed alpha hit-testing.
- **Opacity, Locking & Stacking Order**: Per-layer opacity (0%–100%), layer locking (blocks edits and lets canvas picking fall through to layers behind), and forward/backward stacking order that keeps clipping masks attached to their parent layers.
- **History & Project Backups**: Up to 100-step undo/redo (one drag = one entry), per-character autosave, and full `.mochi.json` project backup/restore.

#### Character Library, PSD & Localization
- **IndexedDB Character Library**: Keeps built-in character `伏見アイコ(Aiko)` (46 layers) immutable while managing custom imported PSD characters.
- **Layered PSD Round-Trip**: Preserves all 46 layer IDs, coordinates, clipping masks, expression variants, custom stacking order, and per-layer opacity without double-applying offsets on reimport.
- **4-Language UI & Settings**: Defaults to Japanese with English, Traditional Chinese, Simplified Chinese, and system-language detection; adds theme/accent settings modal and paired left/right parts list.

#### Rigging, Physics & Tracking (Cumulative through v0.4.0)
- **9-Axis Rig & Physics**: 3×3 Bezier warp deformers, 9-direction head turns, chin/neck corrections, hair/ear/tail/skirt/bust dynamics, 24-second demo timeline, and 12 expression presets.
- **Webcam & Mic Tracking**: Face and body tracking with independent brows, cheek puff, eye wide, auto-blush, One-Euro smoothing, sensitivity sliders, privacy overlay, default idle mode with face-loss fallback, and microphone lip-sync.

#### Packaging & Release
- **Split License**: Source code under GNU GPL v3.0 (`LICENSE-CODE`); `伏見アイコ(Aiko)` character artwork and media under All Rights Reserved (`LICENSE-ASSETS`).
- **GitHub Pages CI**: Added `.github/workflows/pages.yml` to build, run all 83 tests, and deploy on pushes to `main`.
