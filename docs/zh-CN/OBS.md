# 用 OBS 直播

[日本語](../OBS.md) · [English](../en/OBS.md) · [Chinese (Traditional)](../zh-TW/OBS.md) · **Chinese (Simplified)**

角色可以直接显示在 OBS 里，背景透明。打开摄像头后，OBS 里的角色会跟着你动。

需要 OBS 28 以上，编辑器请用 Chrome 或 Firefox 打开。

> 内置的 Aiko 未经书面许可不得用于直播。请先[导入自己的角色](./README.md#用一张立绘制作模型)。

## 第一次设置

1. 在 OBS 打开“工具”→“WebSocket 服务器设置”，勾选“开启 WebSocket 服务器”，再点“显示连接信息”复制密码。
2. 在编辑器的“直播”标签页粘贴密码，点“连接 OBS”。浏览器询问是否允许“访问此设备上的其他应用和服务”时，选择允许。
3. 点“添加到当前场景”。OBS 会多一个叫“Mochi Live2D”的浏览器来源，角色出现在画面下方中央，位置和大小可以在 OBS 里调整。Mac 版 OBS 如果原本没有任何浏览器来源，这时要退出 OBS 再重新打开，角色才会出现。
4. 把“摆动方式”切换到“镜头”，面向正前方完成校正。

<p align="center">
  <img src="../media/mochi-live-obs.jpg" alt="已连接 OBS 的“直播”标签页，右侧显示 OBS 里的缩略图、表情和动作按钮" width="840">
</p>

看到缩略图和“OBS 正在显示角色”就完成了。下次打开编辑器，再连接一次就好。编辑器不会保存密码，可以让浏览器帮你记住。

## 直播中

- **编辑器可以放在后面。** 被其他窗口挡住，或切换到别的标签页，角色都会继续跟着你动。关掉编辑器后，角色会做你选的待机动作；OBS 重启后，也会显示最后一次的角色。
- **叠加表情与动作。** 在“直播”标签页点表情或动作，会叠加在待机、镜头或鼠标的动作上。点“清除”全部取消。也可以[做自己的表情](./README.md#做自己的表情)。
- **换构图。** 在“输出画面”选择全身、半身或脸部。
- **边播边改。** 切换角色、调整图层或物理，OBS 会跟着更新。拖动姿势滑块、九轴控制点，或操作“动作”标签页的时间轴时，镜头会关闭，OBS 里的角色改为跟着编辑器的姿势动。再点一次“镜头”就恢复。
- **低负载模式。** 输出降为 30 FPS，编辑器里的预览约 10 FPS，适合边玩游戏边直播。

## 快捷键

快捷键由 OBS 处理，操作其他程序时也有效。

1. 在“直播”标签页展开“快捷键”，点“保存 OBS 脚本”，把 `mochi-hotkeys.lua` 放在固定的文件夹。
2. 在 OBS 打开“工具”→“脚本”，点“+”添加这个文件。
3. 到“设置”→“快捷键”搜索“Mochi”，指定按键。可以设置 12 种表情、自定义表情、8 个动作、3 种构图和“清除”。

表情按一次会显示，再按一次取消。想要按住时才显示，就在“脚本”窗口选中 `mochi-hotkeys.lua`，勾选“按住时才显示表情”。

新增自定义表情后，再点一次“保存 OBS 脚本”，用新文件替换原来的 `mochi-hotkeys.lua`。接着在“脚本”窗口选中它，点“重新载入脚本”。已经设好的按键会保留。脚本只包含当前角色的自定义表情，换角色后也要重新保存。

在 macOS 上，如果只有 OBS 在最前面时才有反应，请到“系统设置”→“隐私与安全性”→“辅助功能”允许 OBS。

按键会直接传给 OBS 里的角色，关掉编辑器也能用，但编辑器的预览和按钮不会跟着变。

## 多个场景与固定构图

要在其他场景显示同一个角色，先在 OBS 切换到那个场景，再点一次“添加到当前场景”。两个场景共用同一个来源，不会增加负担。

想让某个来源固定显示脸部特写，就在 OBS 新建“浏览器”来源，填入“手动添加来源”里的网址，最后加上 `&view=face`：

```text
https://projectaiko.github.io/mochi-live2d/?mochi-output&view=face
```

`view` 可以填 `full`（全身）、`bust`（半身）或 `face`（脸部）。这个来源不会跟着“输出画面”切换。

## 其他直播软件

软件没有浏览器来源时，可以采集独立窗口：

1. 在“直播”标签页展开“输出到独立窗口”，选一个角色身上没有的背景色，点“打开窗口”。
2. 在直播软件采集“Mochi Live2D Output”窗口。
3. 加上色度键滤镜，去掉背景色。

浏览器窗口无法透明，头发边缘也可能留下一点背景色。软件有浏览器来源时，请优先使用。窗口最小化或被完全挡住时，画面会停住。

## OBS 在另一台电脑

用 Chrome 打开网页版，地址填那台电脑的 IP，例如 `192.168.0.20:4455`。Firefox 和 Safari 不允许网页版连接其他电脑。

这个连接没有加密，请只在自己信任的网络使用。

## 从其他程序控制

聊天机器人、控制面板或自己写的程序，都能通过 OBS 的 WebSocket（obs-websocket 5）切换表情、动作和构图。消息会直接传给 OBS 里的角色，编辑器不用开着。

发送 `CallVendorRequest`，把消息放在 `event_data`：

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

| 消息 | 效果 |
| --- | --- |
| `{ "type": "expression", "name": "smile" }` | 显示表情。加上 `"seconds": 3` 会在 3 秒后取消；加上 `"toggle": true`，再发送一次就取消 |
| `{ "type": "expression", "name": "none" }` | 取消表情 |
| `{ "type": "action", "name": "wind" }` | 播放一次动作。加上 `"loop": true` 会一直重复 |
| `{ "type": "view", "name": "face" }` | 切换构图 |
| `{ "type": "params", "values": { "yaw": 20, "open": 0.5 }, "seconds": 2 }` | 直接指定数值，2 秒后恢复。没有写 `seconds` 时是 1 秒 |
| `{ "type": "stop" }` | 取消所有表情、动作和数值 |

| 种类 | `name` |
| --- | --- |
| 表情 | `smile` 微笑、`happy` 开心、`closed` 闭眼、`wink` 眨眼、`shy` 害羞、`surprised` 惊讶、`genki` 元气、`laugh` 大笑、`angry` 生气、`sad` 委屈、`tsun` 傲娇、`sleepy` 犯困 |
| 自定义表情 | 你取的名称，例如 `哭哭`。只对有这个表情的角色有效 |
| 动作 | `breath` 呼吸、`sway` 摆头、`shy` 害羞、`wind` 风吹、`talk` 说话、`happy` 开心、`demo` 24 秒展演、`timeline` 自己做的关键帧动作 |
| 构图 | `full` 全身、`bust` 半身、`face` 脸部 |

`params` 可以使用这些数值，超出范围时会取最接近的值。左右眼、左右眉以角色自己的左右为准。

| 数值 | 范围 | 效果 |
| --- | --- | --- |
| `yaw`、`pitch` | -30 到 30 | 转头，正值朝画面右边、往上 |
| `roll` | -12 到 12 | 歪头，正值倒向画面右边 |
| `gaze`、`gazeY` | -1 到 1 | 视线，正值看画面右边、往上 |
| `blink`、`wink`、`winkL` | 0 到 1 | 闭双眼、闭右眼、闭左眼 |
| `happyEye`、`eyeWide` | 0 到 1 | 笑眼、睁大眼睛 |
| `open`、`round`、`cheekPuff` | 0 到 1 | 张嘴、圆嘴、鼓脸 |
| `mouthForm`、`mouthW`、`mouthX` | -1 到 1 | 嘴角上扬或下垂、嘴巴宽窄、左右偏移 |
| `brow`、`browR`、`browL` | -1 到 1 | 眉毛的情绪、右眉高低、左眉高低 |
| `blush`、`breath` | 0 到 1 | 脸红、吸气 |
| `bodyX`、`bodyY`、`bodyZ` | -1 到 1 | 整个人移动，正值朝画面右边、往上、靠近镜头 |

### 让编辑器一起变

想让编辑器的预览、OBS 和独立窗口同时切换，改为发送 `BroadcastCustomEvent`。这时编辑器要开着，并且已连接 OBS：

```json
{ "eventData": { "mochi": { "type": "expression", "name": "smile" } } }
```

这个方式多一种消息 `{ "type": "calibrate" }`，可以校正摄像头。

### 命令行示例

[`tools/obs-send.js`](../../tools/obs-send.js) 示范怎么从程序发送消息，需要 Node.js 22 以上：

```sh
read -rs OBS_PASSWORD && export OBS_PASSWORD   # 输入密码，屏幕上不会显示
node tools/obs-send.js expression happy 3
node tools/obs-send.js action wind loop
node tools/obs-send.js params yaw=20 open=0.5 seconds=2
node tools/obs-send.js stop
```

OBS 的地址不是 `127.0.0.1:4455` 时，再设置 `OBS_ADDRESS`。

## 遇到问题时

| 情况 | 做法 |
| --- | --- |
| 连不上 OBS | 确认 OBS 已打开，WebSocket 服务器也已开启。改过服务器端口时，地址要一起改 |
| 浏览器不让网页连接 OBS | 点网址左侧的图标，允许“设备上的应用”，再连接一次 |
| Safari 停在“等待允许” | Safari 不让网页版连接 OBS，请改用 Chrome 或 Firefox |
| OBS 打不开这个页面 | OBS 会打开和编辑器相同的网址。网页版需要网络；自己构建的版本，直播时要让 `npx serve dist` 一直运行 |
| Mac 版 OBS 添加来源后，角色一直没出现 | 这是 OBS 的问题。OBS 启动时如果没有任何浏览器来源，从编辑器添加的第一个不会显示。请退出 OBS，再重新打开。之后 OBS 启动时已经有这个来源，就不会再发生 |
| Mac 版 OBS 30 及更早版本，角色消失后一直没回来 | 这是 OBS 的问题，改过来源的设置后偶尔会发生，31 版已修正。请更新 OBS，或删除这个来源，再点“添加到当前场景” |
| OBS 里的角色只做待机动作，不跟着你动 | 编辑器要开着并连接。右上角“直播”的指示灯变成绿色，才表示已连接 |
| 更新编辑器后，OBS 还是旧版 | 在“直播”标签页点“重新加载” |

## 哪些数据会发送到 OBS

连接后，角色图像、设置和动作会发送到你填的 OBS 地址，默认就是这台电脑。摄像头影像不会发送过去。OBS 会把最后一次的角色保存在自己的浏览器数据里，重启后才能直接显示。

OBS 会把收到的数据传给里面所有的浏览器来源，请只添加信任的网页。
