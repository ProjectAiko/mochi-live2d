# Mac・Windows アプリとして使う

**日本語** · [English](./en/DESKTOP.md) · [Chinese (Traditional)](./zh-TW/DESKTOP.md) · [Chinese (Simplified)](./zh-CN/DESKTOP.md)

エディターを、ブラウザなしで開ける Mac アプリと Windows アプリとしても配布しています。Windows 版はテスト版です。Rust 製の [Tauri](https://tauri.app) を使っています。

画面も機能もブラウザ版と同じ `dist/index.html` をそのまま使うので、アプリ用のエディターが別にあるわけではありません。エディターを変更したら、アプリをビルドし直すだけで反映されます。

> 内蔵の Aiko は、書面による許諾なしに配信や再配布で使用できません。アイコンも Aiko の絵です。詳しくは[素材のライセンス](../LICENSE-ASSETS)をご覧ください。

## ダウンロード

### Mac

[最新のリリース](https://github.com/ProjectAiko/mochi-live2d/releases/latest)から、名前が `mac-arm64.zip` で終わるファイルをダウンロードします。Apple シリコン（M1 以降）の Mac と、macOS 14 以降が必要です。

1. zip をダブルクリックして開き、`Mochi Live2D.app` を「アプリケーション」フォルダーに移します。
2. アプリを開きます。Apple の公証を受けていないため、初回は Mac が警告を出して開きません。ゴミ箱には入れずに、警告を閉じてください。
3. 「システム設定」→「プライバシーとセキュリティ」を開き、下にスクロールして「このまま開く」を押します。もう一度警告が出たら「開く」を押します。

この操作は、同じアプリでは 1 回だけです。避けたいときは、同じ機能の[ブラウザ版](https://projectaiko.github.io/mochi-live2d/)を使ってください。

新しいバージョンにするときは、ダウンロードしたアプリで置き換えます。キャラクターと設定はそのまま残ります。カメラとマイクの許可は、もう一度求められることがあります。

使っているライブラリのライセンス文は、アプリの中の `Contents/Resources/licenses/` にあります（アプリを右クリックして「パッケージの内容を表示」）。

### Windows（テスト版）

[最新のリリース](https://github.com/ProjectAiko/mochi-live2d/releases/latest)から、名前が `windows-x64.zip` で終わるファイルをダウンロードします。64 ビットの Windows 11 が必要です。インストールはいりません。

1. zip を右クリックして「すべて展開」を選び、好きなフォルダーに展開します。
2. `Mochi Live2D.exe` を開きます。
3. 発行元の署名がないため、初回は「Windows によって PC が保護されました」と表示されることがあります。「詳細情報」→「実行」を押すと開きます。

「スマート アプリ コントロール」がオンの PC では開けません。このアプリだけを許可する方法はないので、[ブラウザ版](https://projectaiko.github.io/mochi-live2d/)を使ってください。

確認は GitHub の Windows で自動で行っています。Windows 10、実際のカメラとマイク、グラフィックボードのある PC では、まだ試していません。うまく動かないときは [Issue](https://github.com/ProjectAiko/mochi-live2d/issues) で教えてください。

画面の表示には Microsoft Edge WebView2 を使います。Windows 11 には最初から入っています。見つからないときは、入手先が表示されます。

新しいバージョンにするときは、展開したファイルを置き換えます。キャラクターと設定はそのまま残ります。ライブラリのライセンス文は、いっしょに入っている `licenses` フォルダーにあります。

## ブラウザ版との違い

| 項目 | アプリでの動き |
| --- | --- |
| ウインドウの上の行 | ページのいちばん上の行がタイトルバーになります。ドラッグでウインドウが動き、ダブルクリックで大きさが変わります。Windows では、最小化、最大化、閉じるのボタンが右端に並びます |
| ファイルの保存 | システムの保存画面で場所を選びます。書き込みが終わってから正式な名前になるので、途中で失敗しても元のファイルは壊れません |
| 名前の変更や削除の確認 | ページの中に表示されます |
| OBS の URL | ページのコピーを Mac では `~/Library/Application Support/io.github.projectaiko.mochi-live2d/obs/`、Windows では `%APPDATA%\io.github.projectaiko.mochi-live2d\obs\` に置き、OBS はそれを読み込みます。アプリを終了しても、OBS のキャラクターは動き続けます |
| ウインドウが隠れているとき | Rust が時間を計るので、ほかのウインドウに隠れても、最小化しても、OBS と出力ウインドウへ送る動きは遅くなりません |
| 外部サイトへのリンク | いつものブラウザで開きます |
| キャラクターと設定 | ブラウザとは別に保存されます。移すときは、ブラウザで「プロジェクト保存」を押し、アプリで「新規キャラに復元」を押してください |

カメラの追跡に使うモデルはインターネットから読み込みます。オフラインでは追跡を使えません。

## ビルドする

Rust（`~/.cargo` にインストールしたもの）と Node.js 22 以上が必要です。Windows では Visual Studio の C++ ビルドツールも必要です。先に、リポジトリのフォルダーでページをビルドします。

```sh
npm install
npm run build
```

続けて、`desktop/` でアプリをビルドします。

```sh
cd desktop
npm install
npm run build
```

初回は数分、2 回目からは 1 分ほどで終わり、`desktop/` に、Mac では `Mochi Live2D.app`、Windows ではインストーラーと、インストールのいらない zip ができます。コンパイルには CPU を 4 コア使います。変えるときは `CARGO_BUILD_JOBS` で指定してください。

Mac で配布用の zip も作るときは、`npm run build -- zip` を実行します。

できたアプリは Apple の公証も発行元の署名もないので、ほかのパソコンでは[初回に警告が出ます](#ダウンロード)。Mac でビルドし直すと、カメラとマイクの許可をもう一度求められることがあります。

GitHub で Windows 版を作って確認するときは、[desktop-windows.yml](../.github/workflows/desktop-windows.yml) を手動で実行します。

## 動作を確認する

`desktop/` で実行します。

```sh
npm run check                 # すべて（Rust の単体テストを含む）
node check.js page output     # 一部だけ
```

| 名前 | 確認する内容 |
| --- | --- |
| `page` | 保存、読み込み、名前の変更、削除、4 言語のメニュー、リンク、OBS 用のコピー |
| `bar` | タイトルバーになった上の行。ウインドウのボタンの位置と、狭いウインドウでもページのボタンが隠れないこと |
| `keys` | ⌘Z、⇧⌘Z、⌘A（Windows では Ctrl）が、ページでも入力欄でも 1 回だけ働くこと |
| `output` | 出力ウインドウと、エディターが隠れているときや最小化したときの速さ |
| `camera` | 顔の写真を使った実際の追跡。`MATERIAL` で `face.jpg` のあるフォルダーを指定します |
| `mock` | カメラとマイクの許可の流れ（WebKit と WebView2 のテスト用の機器を使います） |
| `keep` | 終了する直前の変更が、次に開いたときに残っていること |
| `speed`、`long`、`obs` | 名前を指定したときだけ実行します。プレビューの速さ、隠れたままの 1 分間、実際の OBS |

確認中は実際のウインドウが開きます。画面の右下に端だけが見え、終わると閉じます。専用のフォルダーを使うので、いつものキャラクターと設定は変わりません。カメラもオンになりません。`output`、`speed`、`long` は時間を測るので、1 つずつ実行してください。パソコンが忙しいと、問題がなくても `output` が失敗することがあります。

## ファイル

| ファイル | 役割 |
| --- | --- |
| [main.rs](../desktop/src-tauri/src/main.rs) | ウインドウを開き、位置と大きさを覚えます |
| [bridge.js](../desktop/src-tauri/src/bridge.js) | ブラウザにあってアプリにない機能（保存、確認、時計）を補います |
| [title_bar.rs](../desktop/src-tauri/src/title_bar.rs) | ページの上の行をタイトルバーにします。Windows の分は [title_bar/windows.rs](../desktop/src-tauri/src/title_bar/windows.rs) にあります |
| [files.rs](../desktop/src-tauri/src/files.rs) | ファイルを書き込みます。大きいファイルは分けて書きます |
| [output.rs](../desktop/src-tauri/src/output.rs) | OBS 用のコピー、出力ウインドウ、リンク |
| [pace.rs](../desktop/src-tauri/src/pace.rs) | 見えないウインドウのための時計 |
| [menu.rs](../desktop/src-tauri/src/menu.rs) | Mac のメニュー。ページの言語に合わせて変わります |
| [words/](../desktop/src-tauri/words/) | カメラとマイクの許可を求めるときに Mac が表示する文 |
| [icon.js](../desktop/icon/icon.js) | アイコンを描きます |

今あるのは、Apple シリコンの Mac 版（macOS 14 以降）と、64 ビットの Windows 版（x64、テスト版）です。
