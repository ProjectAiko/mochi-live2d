# Mac 和 Windows 程序

[日本語](../DESKTOP.md) · [English](../en/DESKTOP.md) · [Chinese (Traditional)](../zh-TW/DESKTOP.md) · **Chinese (Simplified)**

编辑器也有 Mac 和 Windows 的程序版，不需要浏览器就能打开。Windows 版目前是测试版。用的是 Rust 写的 [Tauri](https://tauri.app)。

界面和功能直接用网页版的 `dist/index.html`，没有另外写一份，所以网页改了以后重新构建，程序就会跟着更新。

> 内置的 Aiko 未经书面许可不得用于直播或转发，程序图标画的也是 Aiko。详见[素材许可](../../LICENSE-ASSETS)。

## 下载

### Mac

到[最新版本的页面](https://github.com/ProjectAiko/mochi-live2d/releases/latest)，下载文件名结尾是 `mac-arm64.zip` 的文件。需要 Apple 芯片（M1 以后）的 Mac 和 macOS 14 以上。

1. 双击 zip 解压，把 `Mochi Live2D.app` 移到“应用程序”文件夹。
2. 打开程序。因为没有经过 Apple 公证，第一次 Mac 会弹出警告、不让它打开。请关掉警告，不要移到废纸篓。
3. 打开“系统设置”→“隐私与安全性”，向下滚动，点击“仍要打开”。警告再次出现时点击“打开”。

同一个版本只要做一次。不想这样做的话，可以用功能相同的[浏览器版](https://projectaiko.github.io/mochi-live2d/)。

要更新时，用新下载的程序替换旧的就好，角色和设置都会留着。Mac 可能会再问一次摄像头和麦克风的权限。

各个库的许可文本放在程序里的 `Contents/Resources/licenses/`（在程序上点右键，选“显示包内容”）。

### Windows（测试版）

到[最新版本的页面](https://github.com/ProjectAiko/mochi-live2d/releases/latest)，下载文件名结尾是 `windows-x64.zip` 的文件。需要 64 位的 Windows 11，不用安装。

1. 在 zip 上点右键，选“全部解压缩”，放到你喜欢的文件夹。
2. 打开 `Mochi Live2D.exe`。
3. 程序没有发布者签名，第一次可能会出现“Windows 已保护你的电脑”。点击“更多信息”→“仍要运行”就能打开。

电脑开着“智能应用控制”时，Windows 不会让它运行，也没办法只放行这一个程序，请改用[浏览器版](https://projectaiko.github.io/mochi-live2d/)。

这一版在 GitHub 的 Windows 主机上自动检查过。Windows 10、真的摄像头和麦克风、有独立显卡的电脑都还没试过，遇到问题请到 [Issues](https://github.com/ProjectAiko/mochi-live2d/issues) 告诉我们。

界面是用 Microsoft Edge WebView2 显示的，Windows 11 已经自带。电脑里没有时，程序会告诉你去哪里下载。

要更新时，用新的文件替换解压出来的旧文件就好，角色和设置都会留着。各个库的许可文本在一起附上的 `licenses` 文件夹。

## 使用电脑上的 AI

在 Mac 程序点击右上角的“AI”，就能请电脑上的 AI 程序调整角色的设置，或重新画图层。不需要 API 密钥，用的是你在那个 AI 的订阅额度。操作方式见[请 AI 修改角色](./README.md#请-ai-修改角色)。

| AI 程序 | 调整设置 | 看角色的图 | 重画图层 |
| --- | --- | --- | --- |
| Claude Code | 可以 | 可以 | 不行 |
| Codex | 可以 | 可以 | 可以 |
| Antigravity | 可以 | 不行 | 不行 |
| OpenCode | 可以 | 不行 | 不行 |

重画图层一定要有 Codex，一张大约一分钟。回答和画图可以分开选，例如由 Claude Code 回答、由 Codex 画图。

打开“使用的 AI”，会看到电脑上有哪些 AI 程序。还没安装的会显示安装方式。需要登录时点“登录”，会打开“终端”，再按它的说明登录。编辑器不会看到你的密码。

AI 程序只负责回答。每次都从一个空的临时文件夹开始，用完就删掉，读取文件、运行命令和上网的功能都会关掉。它收到的是你写的文字、最近的对话、角色的设置和图片，再发送给它的公司处理。

[和角色聊天](./README.md#和角色聊天)不会用到这些程序，仍然需要 API 密钥或 Ollama。Windows 程序目前不能使用电脑上的 AI 程序，请用自己的 API 密钥。

## 和浏览器不同的地方

| 项目 | 程序里的做法 |
| --- | --- |
| 窗口最上面那一行 | 页面最上面那一行就是标题栏，拖动可以移动窗口，双击可以改变大小。Windows 的最小化、最大化、关闭按钮排在最右边 |
| 保存文件 | 弹出系统的保存窗口。写完才换成正式文件名，中途失败不会弄坏旧文件 |
| 重命名、删除前的询问 | 用页面里的对话框 |
| OBS 的网址 | 程序打开时，把网页复制一份到 `~/Library/Application Support/io.github.projectaiko.mochi-live2d/obs/`（Mac）或 `%APPDATA%\io.github.projectaiko.mochi-live2d\obs\`（Windows），OBS 读那一份。程序关掉后，OBS 里的角色仍会动 |
| 窗口被遮住、最小化或隐藏 | 改由 Rust 计时，发送到 OBS 和输出窗口的动作不会变慢 |
| 外部链接 | 用平常的浏览器打开 |
| 请 AI 修改角色 | Mac 用[电脑上的 AI 程序](#使用电脑上的-ai)，不需要 API 密钥。Windows 和浏览器一样，用你自己的密钥 |
| 角色和设置 | 和浏览器里的分开保存。要搬过来，请在浏览器点击“备份角色项目”，再到程序里点击“恢复为新角色” |

镜头追踪的模型仍然从网络加载，没有网络时不能用镜头追踪。

## 构建程序

需要 Rust（装在 `~/.cargo`）和 Node.js 22 以上，Windows 还要装 Visual Studio 的 C++ 生成工具。先在仓库的文件夹构建网页：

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

第一次要几分钟，之后约一分钟。做好的文件会放在 `desktop/`：Mac 是 `Mochi Live2D.app`，Windows 是安装文件和免安装的 zip。编译只用 4 个核心，要改就设置 `CARGO_BUILD_JOBS`。

在 Mac 要连给别人下载的 zip 一起做，请运行 `npm run build -- zip`。

程序没有经过 Apple 公证，也没有发布者签名，在别人的电脑上[第一次打开会弹出警告](#下载)。每次重新构建后，Mac 可能会再问一次摄像头和麦克风的权限。

要在 GitHub 上构建并检查 Windows 版，请手动运行 [desktop-windows.yml](../../.github/workflows/desktop-windows.yml)。

## 检查

在 `desktop/` 运行：

```sh
npm run check                 # 全部，包含 Rust 的单元测试
node check.js page output     # 只检查其中几项
```

| 名称 | 检查什么 |
| --- | --- |
| `page` | 保存、导入、重命名、删除、四种语言的菜单、外部链接、给 OBS 的那一份 |
| `bar` | 作为标题栏的最上面那一行：窗口按钮的位置，以及窗口变窄时不会挡住页面的按钮 |
| `keys` | ⌘Z、⇧⌘Z、⌘A（Windows 是 Ctrl）在页面和文本框里各算一次 |
| `output` | 输出窗口的开关，以及编辑器被遮住、最小化、隐藏时的速度 |
| `camera` | 用一张脸的照片跑真正的追踪模型（要用 `MATERIAL` 指定放 `face.jpg` 的文件夹） |
| `mock` | 摄像头和麦克风的权限流程，用 WebKit 和 WebView2 自己的假设备 |
| `ai` | 请 AI 修改角色：调整、重画、应用和停止，用假的 AI 程序，不会用掉你的额度（只有 Mac） |
| `keep` | 改完马上关掉，下次打开还在 |
| `speed`、`long`、`obs` | 要指定名称才会跑：画面更新速度、隐藏一分钟、连到真的 OBS |

检查会打开真的窗口，但只在屏幕右下角露出一点点，跑完自己关。它用另外的文件夹，不会动到平常的角色和设置，也不会打开真的摄像头。`output`、`speed`、`long` 会测速度，请单独跑。电脑很忙时，`output` 可能没问题也会失败。

## 文件

| 文件 | 用途 |
| --- | --- |
| [main.rs](../../desktop/src-tauri/src/main.rs) | 打开窗口，记住大小和位置 |
| [bridge.js](../../desktop/src-tauri/src/bridge.js) | 补上网页在程序里缺的功能：保存、询问、计时 |
| [title_bar.rs](../../desktop/src-tauri/src/title_bar.rs) | 让页面最上面那一行变成标题栏，Windows 专用的部分在 [title_bar/windows.rs](../../desktop/src-tauri/src/title_bar/windows.rs) |
| [files.rs](../../desktop/src-tauri/src/files.rs) | 写文件，大文件分段写 |
| [output.rs](../../desktop/src-tauri/src/output.rs) | 给 OBS 的那一份、输出窗口、外部链接 |
| [pace.rs](../../desktop/src-tauri/src/pace.rs) | 窗口看不见时的计时 |
| [ai/](../../desktop/src-tauri/src/ai/) | 找出电脑上的 AI 程序，把问题交给它们，再收回答案和图片（只有 Mac） |
| [menu.rs](../../desktop/src-tauri/src/menu.rs) | Mac 屏幕上方的菜单，跟着页面的语言换 |
| [words/](../../desktop/src-tauri/words/) | Mac 询问权限时显示的说明，四种语言 |
| [icon.js](../../desktop/icon/icon.js) | 用 Aiko 画程序图标 |

目前有 Apple 芯片的 Mac 版（macOS 14 以上），和 64 位的 Windows 版（x64，测试版）。
