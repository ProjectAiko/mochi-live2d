# 做成 Mac 程序

[日本語](../DESKTOP.md) · [English](../en/DESKTOP.md) · [Chinese (Traditional)](../zh-TW/DESKTOP.md) · **Chinese (Simplified)**

可以把编辑器做成 Mac 程序，双击 `Mochi Live2D.app` 就能打开，不需要浏览器。用的是 Rust 写的 [Tauri](https://tauri.app)。

界面和功能直接用网页版的 `dist/index.html`，没有另外写一份，所以网页改了以后重新构建，程序就会跟着更新。

> 内置的 Aiko 未经书面许可不得用于直播或转发，程序图标画的也是 Aiko。详见[素材许可](../../LICENSE-ASSETS)。

## 和浏览器不同的地方

| 项目 | 程序里的做法 |
| --- | --- |
| 保存文件 | 弹出 Mac 的保存窗口。写完才换成正式文件名，中途失败不会弄坏旧文件 |
| 重命名、删除前的询问 | 用页面里的对话框 |
| OBS 的网址 | 程序打开时，把网页复制一份到 `~/Library/Application Support/io.github.projectaiko.mochi-live2d/obs/`，OBS 读那一份。程序关掉后，OBS 里的角色仍会动 |
| 窗口被遮住、最小化或隐藏 | 改由 Rust 计时，发送到 OBS 和输出窗口的动作不会变慢 |
| 外部链接 | 用平常的浏览器打开 |
| 角色和设置 | 和浏览器里的分开保存。要搬过来，请在浏览器点击“备份角色项目”，再到程序里点击“恢复为新角色” |

镜头追踪的模型仍然从网络加载，没有网络时不能用镜头追踪。

## 构建程序

需要 Rust（装在 `~/.cargo`）和 Node.js 22 以上。先在仓库的文件夹构建网页：

```sh
npm install
npm run build
```

再到 `desktop/` 构建程序：

```sh
cd desktop
npm install
npm run build
```

第一次要几分钟，之后约一分钟。做好的 `Mochi Live2D.app` 会放在 `desktop/`。编译只用 4 个核心，要改就设置 `CARGO_BUILD_JOBS`。

目前还不适合直接发给别人：程序只有给自己电脑用的签名，没有经过 Apple 公证，也还没附上里面各个 Rust 库的许可文本。每次重新构建后，Mac 可能会再问一次摄像头和麦克风的权限。

## 检查

在 `desktop/` 运行：

```sh
npm run check                 # 全部，包含 Rust 的单元测试
node check.js page output     # 只检查其中几项
```

| 名称 | 检查什么 |
| --- | --- |
| `page` | 保存、导入、重命名、删除、四种语言的菜单、外部链接、给 OBS 的那一份 |
| `keys` | ⌘Z、⇧⌘Z、⌘A 在页面和文本框里各算一次 |
| `output` | 输出窗口的开关，以及编辑器被遮住、最小化、隐藏时的速度 |
| `camera` | 用一张脸的照片跑真正的追踪模型（要用 `MATERIAL` 指定放 `face.jpg` 的文件夹） |
| `mock` | 摄像头和麦克风的权限流程，用 WebKit 自己的假设备 |
| `keep` | 改完马上关掉，下次打开还在 |
| `speed`、`long`、`obs` | 要指定名称才会跑：画面更新速度、隐藏一分钟、连到真的 OBS |

检查会打开真的窗口，但只在屏幕右下角露出一点点，跑完自己关。它用另外的文件夹，不会动到平常的角色和设置，也不会打开真的摄像头。`output`、`speed`、`long` 会测速度，请单独跑。电脑很忙时，`output` 可能没问题也会失败。

## 文件

| 文件 | 用途 |
| --- | --- |
| [main.rs](../../desktop/src-tauri/src/main.rs) | 打开窗口，记住大小和位置 |
| [bridge.js](../../desktop/src-tauri/src/bridge.js) | 补上网页在程序里缺的功能：保存、询问、计时 |
| [files.rs](../../desktop/src-tauri/src/files.rs) | 写文件，大文件分段写 |
| [output.rs](../../desktop/src-tauri/src/output.rs) | 给 OBS 的那一份、输出窗口、外部链接 |
| [pace.rs](../../desktop/src-tauri/src/pace.rs) | 窗口看不见时的计时 |
| [menu.rs](../../desktop/src-tauri/src/menu.rs) | 屏幕上方的菜单，跟着页面的语言换 |
| [words/](../../desktop/src-tauri/words/) | Mac 询问权限时显示的说明，四种语言 |
| [icon.js](../../desktop/icon/icon.js) | 用 Aiko 画程序图标 |

目前只有 Mac 版（macOS 14 以上）。代码有留 Windows 的写法，但没有在 Windows 上编译或测试过。
