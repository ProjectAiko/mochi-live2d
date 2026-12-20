<h1 align="center">Mochi Live2D Studio</h1>

<p align="center">
  <a href="../../README.md">日本語</a> · <a href="../en/README.md">English</a> · <a href="../zh-TW/README.md">Chinese (Traditional)</a> · <b>Chinese (Simplified)</b>
</p>

<p align="center">
  <a href="https://github.com/ProjectAiko/mochi-live2d/actions/workflows/pages.yml"><img src="https://github.com/ProjectAiko/mochi-live2d/actions/workflows/pages.yml/badge.svg" alt="GitHub Pages 部署状态"></a>
  <a href="../../LICENSE-CODE"><img src="https://img.shields.io/badge/code-GPL--3.0-blue" alt="代码许可：GPL-3.0"></a>
  <a href="../../LICENSE-ASSETS"><img src="https://img.shields.io/badge/artwork-All%20Rights%20Reserved-b03060" alt="角色素材：保留所有权利"></a>
</p>

<p align="center"><b>在浏览器里，把分层立绘调成会动的角色。</b></p>

<p align="center">
  <img src="../media/mochi-studio-demo.gif" alt="Mochi Live2D Studio 操作演示：在编辑器里调整伏見アイコ的图层并播放动作" width="840">
</p>

Mochi Live2D Studio 是在浏览器里运行的 2D 角色编辑器。内置角色**伏見アイコ(Aiko)** 有 46 个图层，打开就能转头、换表情、看头发摆动，也可以导入自己的 PSD 做成新角色。编辑和保存都在你的浏览器里完成。

## 开始使用

<p>
  <a href="https://projectaiko.github.io/mochi-live2d/"><img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E8%AF%95%E7%94%A8-Mochi%20Live2D%20Studio-b03060?style=for-the-badge" alt="在线试用 Mochi Live2D Studio"></a>
</p>

不用安装，也不用注册。公开版为 v0.4.1，这份源码是待发布的 v0.5.0。更新内容见 [CHANGELOG](../../CHANGELOG.md)。

**在自己的电脑上构建**，需要 Node.js 22 以上：

```sh
git clone https://github.com/ProjectAiko/mochi-live2d.git
cd mochi-live2d
npm ci
npm run build
```

完成后用浏览器打开 `dist/index.html`。图像和程序都在这一个文件里，离线也能编辑。

要用摄像头或麦克风时，页面必须通过 HTTPS 或 localhost 打开。在线版可以直接用；自己构建的版本请执行 `npx serve dist`，再打开终端显示的网址。

## 功能

- **图层编辑。** 直接在画布上拖动部件，调整位置、缩放、旋转、不透明度和前后顺序，也能锁定不想动到的图层。原始 PNG 不会被改动。见[调整图层](#调整图层)。
- **导入自己的角色。** 读取分层 PSD，另存为新角色，内置的 Aiko 不受影响。见[用一张立绘制作模型](#用一张立绘制作模型)。
- **转头与脸型。** 九个方向各有 3×3 变形网格，拖动控制点就能修脸型。
- **物理摆动。** 头发、耳朵、尾巴和裙子等部位可以分别调整幅度、刚性、阻尼和受风。
- **12 种表情和 24 秒展演。** 时间轴可以拖到任一动作，停下来检查。
- **摄像头与麦克风。** 用摄像头追踪脸部，用麦克风带动嘴型。见[让角色动起来](#让角色动起来)。
- **四种界面语言。** 日文、英文、繁体中文和简体中文，默认跟随系统语言，不支持的语言会显示日文。

## 检查物理摆动

1. 在“物理”选项卡选择要调整的部件。共 10 组，可以应用“柔软”“弹性”或“硬挺”，只会改变选中的部件。
2. 在“风力设置”调整风向、强度、阵风和随机扰动。选择“跟随动作”可恢复姿势或片段原有的风力。
3. 用 0.25× 或 0.5× 播放，勾选“物理骨骼”和“碰撞范围”。黄色标出选中的骨骼，粉红色是 Aiko 侧发在脸颊、肩膀和胸前的碰撞范围，橙点标出接触位置。范围目前只供查看，导出 PNG 时不会包含辅助线。

## 用一张立绘制作模型

只有一张完整立绘也可以开始。AI 负责拆图，你负责确认和组装。

**交给 AI：**

1. 下载[拆图提示词](../../prompts/layer-separation.md)（英文），和立绘一起上传给能读取文件并生成透明 PNG 的 AI。要发送的第一句话写在文件开头。
2. 请它先列出图层清单，再试做眼睛、眉毛和嘴巴。
3. 位置和原图对得上之后，其余部件逐一保存为 PNG。

**你来做：**

1. 确认图层清单。尾巴、兽耳等角色没有的部件可以跳过。
2. 用 Photoshop、Clip Studio Paint 或 GIMP 新建 1750 × 2336 px 的 PSD，放入所有 PNG。图层名称和 PNG 文件名相同，例如 `Hair_Back`。
3. 到「角色与文件」点击「选择 PSD 文件导入」，并勾选「隐藏 PSD 里没有的部件」。跳过的部件不会显示，在「图层部件」列表标示为「缺少」。
4. 如果导入后列出缺少的眼睛、嘴巴等必要部件，把它们补进 PSD，再点击该角色的「更新 PSD」。
5. 用「正面对齐」调整位置，测试转头和表情，最后点击「备份角色项目」保存。

PSD 的组装方式和完整检查项目，请看提示词文件的第 5、6 节。

## 调整图层

<p align="center">
  <img src="../media/mochi-layer-align.jpg" alt="正面对齐模式：左侧是部件列表，中间画布框出后发并显示中心线，右侧是位移设置" width="840">
</p>

1. 在「图层」标签页打开「正面对齐」，角色会停在正面。点击画布上的部件，或从左侧列表选择。
2. 拖动部件，或输入数值。青色实线是画布中心，粉红虚线是图层外框中心。
3. 勾选「原图」对照调整前的样子，再切到「动态预览」检查转头和摆动。

| 操作 | 方式 |
| --- | --- |
| 微调 1 px／10 px | 点击画布后按方向键／Shift + 方向键 |
| 锁定拖动方向 | 拖动时按住 Shift |
| 暂时关闭吸附 | 拖动时按住 Alt |
| 取消这次拖动 | Esc |
| 撤销／重做 | ⌘/Ctrl + Z／加按 Shift |

| 项目 | 范围 |
| --- | --- |
| 水平、垂直位移 | 各 ±150 px |
| 缩放 | 25%–250% |
| 旋转 | -180°–180° |
| 旋转中心、不透明度 | 0%–100% |

撤销最多 100 步，一次拖动算一步。切换角色或刷新页面后，撤销记录会清空。

Aiko 的后发已经在基准位置向左校正 8 px，水平位移保持 0 就好。

## 让角色动起来

- **展演、鼠标、手动。** 播放 24 秒展演、让角色看向鼠标，或用姿势滑杆和 XY 面板自己摆。
- **镜头。** 面向正前方，睁眼、闭嘴约一秒，就会完成校正；之后也可以点击「校正」重设。编辑器用 MediaPipe 追踪脸上 468 个点，加载失败时改用较简易的离线追踪。
- **麦克风。** 从镜头面板开启，嘴型会跟着声音开合。

## 保存与导出

编辑会自动保存在当前的浏览器里。换浏览器、换网址或清除网站数据后就看不到了，重要的角色请另外备份。

| 想做的事 | 在「角色与文件」使用 |
| --- | --- |
| 换电脑继续编辑 | **备份角色项目**：导出 `.mochi.json`，包含 46 层图像和所有调整。用「恢复为新角色」载回。 |
| 同一组图试不同设置 | **保存设置 JSON**：只保存设置，不含图像。 |
| 重新画部件 | **导出分层 PSD**：改完后点击「更新 PSD」载回。位置和不透明度会写进 PSD 图层，缩放和旋转只留在项目里。 |
| 取得静态图 | **导出 PNG**：原尺寸、透明背景。画面右上角也有按钮。 |

看到「仅本次暂存」或「仅在本页暂存」时，表示这次编辑没有存进浏览器。关闭或刷新前，请先备份角色项目。

## 哪些数据会离开浏览器

| 数据 | 去向 |
| --- | --- |
| 导入的图像和编辑设置 | 留在浏览器的 IndexedDB 和 localStorage |
| 摄像头影像 | 在浏览器里分析，编辑器不会上传 |
| 麦克风声音 | 在浏览器里分析音量和频率，编辑器不会上传 |

开启摄像头时，编辑器会从 `cdn.jsdelivr.net` 下载 MediaPipe，并从 `storage.googleapis.com` 下载脸部模型。不开摄像头就不会连到这两个网站。

用 AI 拆图是在编辑器外进行的。立绘会上传到你选的 AI 服务，请先确认该服务的使用条款。

## PSD 图层名称

导出的图层名称是「固定英文 ID · 显示名称」。同一个后发图层，日文是 `back · 後ろ髪`，简中是 `back · 后发`。

重命名时，请**保留开头的 ID 和分隔符**。导入时会先匹配 ID，所以用别的语言导出的 PSD 也读得到，旧版的中文图层名称同样支持。`npm run build` 生成的 PSD 一律使用日文名称。

## 常见问题

**可以打开 Live2D Cubism 的模型吗？** 不行。编辑器读取的是分层 PSD 和自己的 `.mochi.json`，不支持导入或导出 `.moc3`。

**一定要画满 46 个图层吗？** 不用。角色没有的部件可以跳过，但眼睛、嘴巴等动作需要的部件要有。

**导入 PSD 后显示「未找到对应部件」？** 图层名称对不上。请改成 `Hair_Back` 这类 PNG 文件名，或保留导出时开头的 ID。

**GIMP 的 `.xcf` 可以直接导入吗？** 不行，请先在 GIMP 导出为 `.psd`。

**为什么摄像头打不开？** 先确认网址是 HTTPS 或 localhost，并允许浏览器使用摄像头。直接打开 `dist/index.html` 时请改用 `npx serve dist`。

**可以接 OBS 直播吗？** 还没有专用输出，计划在 v0.8 支持。

**可以用 Aiko 当我的 VTuber 形象吗？** 不行，她的素材只供构建、测试和试用本项目。用自己的图做的角色没有这个限制。

## 开发

```sh
npm run build      # 生成 dist/index.html、mochi.model.json 和 Mochi.psd
npm test           # 运行测试
```

| 文件夹 | 内容 |
| --- | --- |
| `src/` | 编辑器 |
| `assets/mochi/` | Aiko 的图像和骨架设置 |
| `prompts/` | 拆图提示词 |
| `tools/` | 构建和预览工具 |
| `test/` | 测试 |

要部署自己的版本，在仓库的 **Settings → Pages → Source** 选择 **GitHub Actions**。之后每次推送到 `main`，`.github/workflows/pages.yml` 都会测试并发布。构建文件含有 Aiko 的图像，公开自己的版本前请先看[许可](#许可)。

## 开发路线图

下一版 v0.6 将加入动作与表情编辑器。完整计划见[开发路线图](./ROADMAP.md)。

## 许可

代码和角色素材的许可不同，详见 [LICENSE](../../LICENSE)。

| 范围 | 许可 |
| --- | --- |
| 代码和拆图提示词（`src/`、`tools/`、`test/`、`.github/`、`prompts/`） | [GNU GPL v3.0](../../LICENSE-CODE) |
| 伏見アイコ(Aiko) 的立绘和素材（`assets/mochi/`、`docs/media/`，以及含有这些图像的构建文件） | [保留所有权利](../../LICENSE-ASSETS) |
| 你用自己的图制作的模型和导出文件 | 属于你 |

Aiko 的素材只能用来构建、测试和试用本项目。未经书面许可，不得用于其他项目或直播、再分发、商业使用或训练 AI。
