# Changelog

すべての主要な変更をこのファイルに記録します。 / All notable changes to Mochi Live2D Studio are documented in this file.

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
