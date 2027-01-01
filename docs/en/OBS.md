# Stream with OBS

[日本語](../OBS.md) · **English** · [Chinese (Traditional)](../zh-TW/OBS.md) · [Chinese (Simplified)](../zh-CN/OBS.md)

Your character can appear in OBS with a transparent background. Turn on your camera, and the character in OBS follows you.

You need OBS 28 or newer. Open the editor in Chrome or Firefox.

> The built-in Aiko may not be used for streaming without written permission. [Import your own character](./README.md#make-a-model-from-one-illustration) first.

## First setup

1. In OBS, open **Tools → WebSocket Server Settings** and turn on **Enable WebSocket server**. Press **Show Connect Info** and copy the password.
2. In the editor, press **Live** at the top. In the **Connect** tab, paste the password and press **Connect to OBS**. If your browser asks whether the page may “access other apps and services on this device”, choose Allow.
3. Press **Add to current scene**. OBS gets a browser source named “Mochi Live2D”, with the character at the bottom center. Move and resize it in OBS as you like. On a Mac, if OBS had no browser source before, quit OBS and open it again to see the character.
4. Set **Motion** to **Cam** and face forward to calibrate.

<p align="center">
  <img src="../media/mochi-live-obs.jpg" alt="The Live mode connected to OBS, with a small picture from OBS on the right and buttons for expressions and motions below the stage" width="840">
</p>

You are done when you see the small picture and “The character is showing in OBS.” Next time you open the editor, you only need to connect again. The editor does not store the password, but your browser can remember it for you.

## While you are live

- **Leave the editor in the background.** The character keeps following you when other windows cover the editor or you switch to another tab. If you close the editor, the character goes on with the idle motion you chose. After OBS restarts, it shows the last character again.
- **Add expressions and motions.** The buttons are below the stage in the **Live** mode. They go on top of the idle motion, the camera or the mouse. **Clear** removes them all. You can also [make your own expressions](./README.md#make-your-own-expressions).
- **Change the view.** Under **Live**, choose Full, Bust or Face next to **Output picture** below the stage. The editor shows the same view.
- **Raise your arms.** Turn on [**Body** and **Arms**](./README.md#move-the-body-and-arms-too) in the camera options, and the character in OBS raises its arms too. Arm tracking is experimental. A source that was added with v0.7 is square and cuts them off. Open its **Properties** in OBS and make it wider, for example 1920 for a height of 1080. On a portrait canvas, choose Full under **Output picture** to keep the hands in the picture.
- **Edit while you stream.** OBS follows when you switch characters or adjust layers and physics. The camera goes on when you only change the mode. Moving a pose or expression slider or a point in the **Shape** tab, or using the timeline under **Animate**, turns it off, and the character in OBS takes its pose from the editor. Press **Cam** again to go back.
- **Low load.** The output runs at 30 FPS and the preview in the editor at about 10 FPS. Use it when you stream a game from the same computer.

## Let viewers hear the character

The voices of Mio and Yamato go straight into OBS, where they also fit the mouth best. Set their volume in the **Audio Mixer** of OBS. You hear them through its audio monitoring. Choose the device for that in **Settings → Audio**, at **Monitoring Device** under **Advanced**. Wear headphones, or your microphone may pick up the voice again.

- **Sources from v0.8 or earlier.** Turn on **Play the voice through OBS** in the **Connect** tab.
- **The character is not in the scene on air.** The voice plays in the editor instead.
- **Two Mochi sources in one scene.** Both of them speak. Mute one in the mixer.
- **OBS 31 or earlier that also captures the sound of the computer.** Viewers hear the voice that way already, so it plays in the editor instead of coming twice. To have it go straight into OBS, update OBS to version 32 or later.

The other voices belong to your system or browser and only play on this computer. For viewers to hear them, OBS has to capture the sound of the computer, and everything else it plays goes on air too.

- **Windows and Linux.** This is usually set up already. If viewers hear nothing, open **Settings → Audio** and set **Desktop Audio** to the device that you listen with.
- **macOS 13 or later.** Add a **macOS Audio Capture** source and set its **Method** to **Desktop Audio Capture**.

## Hotkeys

OBS handles the hotkeys, so they work while you use other programs.

1. Under **Live**, open the **Hotkeys** tab and press **Save script for OBS**. Keep `mochi-hotkeys.lua` in a folder where it can stay.
2. In OBS, open **Tools → Scripts**, press **+** and add the file.
3. Open **Settings → Hotkeys**, search for “Mochi” and assign your keys. There are 12 expressions, your custom expressions, 8 motions, 3 views and Clear.

Press an expression key once to show it and again to remove it. To show it only while you hold the key, select `mochi-hotkeys.lua` in the **Scripts** window and turn on **Show expressions only while the key is held**.

After you add a custom expression, press **Save script for OBS** again and replace the old `mochi-hotkeys.lua` with the new file. Then select it in the **Scripts** window and press **Reload Scripts**. The keys you have assigned stay. The script only knows the custom expressions of the current character, so save it again when you switch characters too.

If the keys only work on macOS while OBS is in front, allow OBS under **System Settings → Privacy & Security → Accessibility**.

The keys go straight to the character in OBS. They work even when the editor is closed, but the preview and buttons in the editor do not change with them.

## More scenes and fixed views

To show the same character in another scene, switch to that scene in OBS and press **Add to current scene** again. Both scenes share one source, so this adds no load.

To keep one source on a close-up of the face, add a **Browser** source in OBS. Enter the URL from **Add the source by hand** with `&view=face` at the end:

```text
https://projectaiko.github.io/mochi-live2d/?mochi-output&view=face
```

`view` can be `full`, `bust` or `face`. This source keeps its view when you change the **Output picture**.

## Other streaming programs

If your program has no browser source, capture a separate window:

1. Under **Live**, open the **Other outputs** tab. At **Separate output window**, choose a background color that your character does not use, and press **Open window**.
2. Capture the window “Mochi Live2D Output” in your streaming program.
3. Add a chroma key filter to remove the background color.

A browser window cannot be transparent, and a little of the background color may remain around the hair. Use a browser source whenever your program has one. The picture stops while the window is minimized or completely covered.

## OBS on another computer

Open the web version in Chrome and enter the IP address of the other computer, such as `192.168.0.20:4455`. Firefox and Safari do not let the web version connect to another computer.

This connection is not encrypted. Use it only on a network you trust.

## Control from other programs

Chat bots, control panels and your own programs can change the expression, motion and view through the WebSocket server of OBS (obs-websocket 5). The messages go straight to the character in OBS, so the editor does not have to be open.

Send `CallVendorRequest` with the message in `event_data`:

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

| Message | What it does |
| --- | --- |
| `{ "type": "expression", "name": "smile" }` | Shows an expression. Add `"seconds": 3` to remove it after 3 seconds, or `"toggle": true` to remove it when the message is sent again |
| `{ "type": "expression", "name": "none" }` | Removes the expression |
| `{ "type": "action", "name": "wind" }` | Plays a motion once. Add `"loop": true` to repeat it |
| `{ "type": "view", "name": "face" }` | Changes the view |
| `{ "type": "params", "values": { "yaw": 20, "open": 0.5 }, "seconds": 2 }` | Sets values directly and lets go after 2 seconds, or after 1 second without `seconds` |
| `{ "type": "stop" }` | Removes all expressions, motions and values |

| Kind | `name` |
| --- | --- |
| Expression | `smile`, `happy`, `closed`, `wink`, `shy`, `surprised`, `genki` (Cheer), `laugh`, `angry`, `sad`, `tsun`, `sleepy` |
| Custom expression | The name you gave it, such as `Weeping`. It only works on the character that has it |
| Motion | `breath`, `sway` (Turn), `shy`, `wind`, `talk`, `happy`, `demo` (the 24-second demo), `timeline` (the motion you made with keyframes) |
| View | `full`, `bust`, `face` |

`params` accepts the values below. A value outside its range becomes the nearest one inside it. Left and right eyes and eyebrows are those of the character.

| Value | Range | Effect |
| --- | --- | --- |
| `yaw`, `pitch` | -30 to 30 | Head turn. Positive is toward the right of the picture, and up |
| `roll` | -12 to 12 | Head tilt. Positive is toward the right of the picture |
| `gaze`, `gazeY` | -1 to 1 | Eye direction. Positive is toward the right of the picture, and up |
| `blink`, `wink`, `winkL` | 0 to 1 | Closes both eyes, the right eye, the left eye |
| `happyEye`, `eyeWide` | 0 to 1 | Smiling eyes, wide eyes |
| `open`, `round`, `cheekPuff` | 0 to 1 | Opens the mouth, rounds it, puffs the cheeks |
| `mouthForm`, `mouthW`, `mouthX` | -1 to 1 | Corners of the mouth up or down, mouth width, mouth to the side |
| `brow`, `browR`, `browL` | -1 to 1 | Mood of the eyebrows, height of the right one, height of the left one |
| `lean` | -10 to 10 | Leans the upper body. Positive is toward the right of the picture |
| `armR`, `armL` | -10 to 90 | Raises the right and the left arm to the side, in degrees. 0 is down and about 70 is level |
| `elbowR`, `elbowL` | -140 to 130 | Bends the right and the left elbow, in degrees. 0 is straight, positive raises the hand to the side, and negative brings the forearm in front of the body |
| `wristR`, `wristL` | -45 to 45 | Bends the right and the left wrist, in degrees. Positive is away from the body, negative toward it. Only for characters whose hands are layers of their own |
| `signR`, `signL` | -11 to 11, whole numbers | The sign of the right and the left hand: 0 automatic, 1 open palm, 2 fist, 3 pointing finger, 4 peace sign, 5 thumbs up, 6 OK, 7 three fingers, 8 four fingers, 9 fox, 10 finger heart, 11 cat paw. A number below 0 is the same sign, always seen from the back of the hand. Only for characters that have layers for hand signs |
| `shrugR`, `shrugL` | 0 to 1 | Shrugs the right and the left shoulder |
| `blush`, `breath` | 0 to 1 | Blush, breathing in |
| `bodyX`, `bodyY`, `bodyZ` | -1 to 1 | Moves the whole character. Positive is toward the right of the picture, up, and closer |

### Change the editor as well

To change the preview in the editor, OBS and the separate window together, send `BroadcastCustomEvent` instead. The editor must be open and connected to OBS:

```json
{ "eventData": { "mochi": { "type": "expression", "name": "smile" } } }
```

This way also accepts `{ "type": "calibrate" }`, which calibrates the camera. Like **Zero** in the editor, it saves the face you make at that moment as your usual one. With **Body** on, the way you sit at that moment becomes the resting pose.

### Command line example

[`tools/obs-send.js`](../../tools/obs-send.js) shows how a program sends these messages. It needs Node.js 22 or newer:

```sh
read -rs OBS_PASSWORD && export OBS_PASSWORD   # type the password, it is not shown
node tools/obs-send.js expression happy 3
node tools/obs-send.js action wind loop
node tools/obs-send.js params yaw=20 open=0.5 seconds=2
node tools/obs-send.js stop
```

Set `OBS_ADDRESS` as well if OBS is not at `127.0.0.1:4455`.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| OBS does not answer | Check that OBS is running and its WebSocket server is on. If you changed the server port, change the address too |
| The browser does not let the page reach OBS | Click the icon to the left of the address, allow “Apps on device”, then connect again |
| Safari stays at “Waiting for permission” | Safari does not let the web version connect to OBS. Use Chrome or Firefox |
| OBS cannot open this page | OBS opens the same address as your editor. The web version needs an internet connection. For your own build, keep `npx serve dist` running while you stream |
| On a Mac, the character does not appear after you add it | This is a fault in OBS. When OBS starts without any browser source, the first one added from the editor stays empty. Quit OBS and open it again. From then on OBS starts with this source in place, so it does not happen again |
| The character is gone for good in OBS 30 or earlier on a Mac | This is a fault in OBS that can follow a change to the settings of the source. It is fixed in version 31. Update OBS, or delete the source and press **Add to current scene** |
| The character in OBS only shows its idle motion and does not follow you | Keep the editor open and connected. The light on **Live** at the top right is green when it is |
| Viewers hear the character, but you do not | Check that the **Monitoring Device** of OBS is the headphones that you wear. Then open **Advanced Audio Properties** and set **Audio Monitoring** of “Mochi Live2D” to **Monitor and Output**, which newer versions call **Monitoring Enabled** |
| The voice echoes or comes twice | With speakers, your microphone picks up the voice again. Use headphones instead. If a scene has two Mochi sources, mute one of them |
| OBS still shows the old version after an update | Press **Reload** in the **Connect** tab under **Live** |

## What is sent to OBS

Once connected, the editor sends the character's artwork, settings and movement to the OBS address you entered, together with what Mio and Yamato say, as sound and as its pronunciation. By default this address is your own computer. Camera video is not sent. OBS keeps the last character in its own browser data, so that it can show it right after a restart.

OBS passes what it receives on to all of its browser sources, so add only pages you trust.
