<h1 align="center">Mochi Live2D Studio</h1>

<p align="center">
  <a href="../../README.md">日本語</a> · <b>English</b> · <a href="../zh-TW/README.md">Chinese (Traditional)</a> · <a href="../zh-CN/README.md">Chinese (Simplified)</a>
</p>

<p align="center">
  <a href="https://github.com/ProjectAiko/mochi-live2d/actions/workflows/pages.yml"><img src="https://github.com/ProjectAiko/mochi-live2d/actions/workflows/pages.yml/badge.svg" alt="GitHub Pages deployment status"></a>
  <a href="../../LICENSE-CODE"><img src="https://img.shields.io/badge/code-GPL--3.0-blue" alt="Code license: GPL-3.0"></a>
  <a href="../../LICENSE-ASSETS"><img src="https://img.shields.io/badge/artwork-All%20Rights%20Reserved-b03060" alt="Character artwork: All Rights Reserved"></a>
</p>

<p align="center"><b>Turn layered artwork into a moving character, right in your browser.</b></p>

<p align="center">
  <img src="../media/mochi-studio-demo.gif" alt="Mochi Live2D Studio in use: changing the expression, head direction and hand signs of 伏見アイコ, then moving her arm and sleeve with a slider" width="840">
</p>

Mochi Live2D Studio is a 2D character editor that runs in your browser. The built-in character, **伏見アイコ(Aiko)**, has 74 layers, so you can try head turns, expressions and hair physics as soon as the page opens. You can also import your own PSD as a new character. Editing and saving happen in your browser.

## Get started

<p>
  <a href="https://projectaiko.github.io/mochi-live2d/"><img src="https://img.shields.io/badge/Try%20it%20online-Mochi%20Live2D%20Studio-b03060?style=for-the-badge" alt="Try Mochi Live2D Studio online"></a>
</p>

Nothing to install and no account needed. Version v0.11.1 was released on 2026-12-31. See the [changelog](../../CHANGELOG.md).

**There are programs for Mac and Windows as well.** The Mac program needs Apple silicon and macOS 14 or later. The one for Windows is a test version for 64-bit Windows 11, with nothing to install. Download them from the [releases](https://github.com/ProjectAiko/mochi-live2d/releases/latest). The first time, you have to allow the computer to open them. See [Use the editor as a Mac program](./DESKTOP.md#download).

**To build it yourself**, you need Node.js 22 or newer:

```sh
git clone https://github.com/ProjectAiko/mochi-live2d.git
cd mochi-live2d
npm ci
npm run build
```

Then open `dist/index.html` in your browser. The artwork and code are all in that one file, so you can edit offline.

The camera and microphone need HTTPS or localhost. The online version works as is. For your own build, run `npx serve dist` and open the URL printed in the terminal.

## Features

- **Layer editing.** Drag parts on the canvas and adjust position, scale, rotation, opacity and stacking order, or lock a layer to protect it. The original PNGs never change. See [Adjust layers](#adjust-layers).
- **Your own characters.** Import a layered PSD as a new character. Its layers do not need special names. The built-in Aiko stays untouched. See [Make a model from one illustration](#make-a-model-from-one-illustration) and [Import other PSDs](#import-other-psds).
- **Head turns and shapes.** Put points on a part and drag them to change its shape. Each of the nine directions also has its own 3×3 warp grid. See [Change the shape of a part](#change-the-shape-of-a-part).
- **Physics.** Set gain, stiffness, damping and wind separately for the hair, ears, tail, skirt, sleeves and other parts.
- **Expressions and idle motions.** Use the 12 built-in expressions or make your own, and give them hotkeys. Left alone, the character moves by itself in one of five ways. See [Make the character move](#make-the-character-move).
- **Speech.** Type a line, and the character says it out loud while its mouth and head move along. See [Let the character speak](#let-the-character-speak).
- **AI chat.** Connect Claude, OpenAI, Gemini or an AI on your own computer, and talk with the character. It answers with a voice, faces and gestures. See [Chat with the character](#chat-with-the-character).
- **Changes by an AI.** Say in a sentence what should be different, and an AI adjusts settings, makes expressions or redraws layers. You see the result before you apply it. See [Let an AI change the character](#let-an-ai-change-the-character).
- **Hand signs.** Switch each hand between 11 signs, such as a peace sign, thumbs up, OK, a fox and a finger heart, or fold a forearm in front of the body. See [Make a hand sign](#make-a-hand-sign).
- **24-second demo.** Press Breath, Wind or another button, and the demo plays from that movement on.
- **Keyframe timeline.** Record the camera or the mouse, or add keys on 35 tracks, to make a 10-second looping motion. Adjust the pace with curves. Export it to use on another character. See [Make a motion](#make-a-motion).
- **Camera and microphone.** Track your face and body with a webcam, and drive the mouth with your voice. Arm tracking is experimental. See [Make the character move](#make-the-character-move).
- **Streaming with OBS.** Show the character in OBS with a transparent background, and change expressions with hotkeys or from other programs. See [Stream with OBS](./OBS.md).
- **Four interface languages.** Japanese, English, Traditional Chinese and Simplified Chinese. The editor follows your system language by default, or uses English if yours is not supported.

## Four modes

The four buttons at the top each bring the tabs and controls for one kind of work. On a phone they are at the bottom of the screen.

| Mode | What it is for | Tabs on the right |
| --- | --- | --- |
| **Control** | Pose the character, change the expression and make it speak | Pose, Expression, Voice |
| **Edit** | Adjust layers, shapes, the rig and physics, with a list of all layers on the left | Layer, Shape, Rig, Phys |
| **Animate** | Make and record motions on the timeline. The tracks are below the stage, and values and curves on the right | None |
| **Live** | Connect to OBS, and change expressions and motions with the buttons below the stage | Connect, Hotkeys, Other outputs |

The camera and OBS go on when you change the mode. **AI** and the undo and redo buttons at the top right are there in every mode. Press **AI** again to go back to the tab that you came from.

## Inspect physics

1. Under **Edit**, open the **Phys** tab and choose one of the eleven groups. Try **Soft**, **Springy** or **Firm**. A preset changes only the selected group. How far the sleeves hang down is up to **Sleeve Hang** in the **Rig** tab.
2. Use **Wind settings** to adjust direction, strength, gusts and turbulence. Choose **Follow motion** to use the original pose or clip wind.
3. At 0.25× or 0.5× speed, enable **Physics bones** and **Collisions**. Yellow highlights the selected bones. Pink shows the fixed collision zone for Aiko’s side locks along the cheeks, shoulders and torso. Orange dots mark contact. These guides stay out of exported PNGs.

## Make a model from one illustration

You can start from a single flat illustration. An AI tool separates the layers; you check them and put them together.

**Steps for the AI:**

1. Download the [layer separation prompts](../../prompts/layer-separation.md) and upload the file with your illustration to an AI tool that can read files and generate transparent PNGs. The first message to send is at the top of the file.
2. Have it list the layers first, then try only the eyes, eyebrows and mouth.
3. Once those line up with the original, have it save each remaining part as its own PNG.

**Steps for you:**

1. Check the layer list. Skip parts your character does not have, such as a tail or animal ears.
2. Create a 1750 × 2336 px PSD in Photoshop, Clip Studio Paint, GIMP or a similar editor and stack all the PNGs. Name each layer after its PNG file, such as `Hair_Back`.
3. Open **Characters & Files** and select **Choose PSD to Import**. Skipped parts are not shown and are marked **Missing** in **Layers & Parts**.
4. If the import message names missing parts needed for movement, such as the eyes or mouth, add them to the PSD and select **Update PSD** on the character.
5. Adjust positions with **Align layers**, test head turns and expressions, then save a copy with **Back up project**.

Sections 5 and 6 of the prompt file cover PSD assembly and the full checklist.

## Import other PSDs

A PSD without the fixed IDs can be imported as it is.

1. Open **Characters & Files**, select **Choose PSD to Import**, and pick the PSD.
2. **Match Layers to Parts** opens. It shows which part each layer was taken for, judging by the names of layers and folders (Japanese, English or Chinese), their order and their position.
3. Check the layers under **To check**. Point at one to see where it is in the picture on the left. If it is wrong, choose the part and the side again, or **Do not use**.
4. Select **Import Like This**. Your choices are saved and used again by **Update PSD**.

Backgrounds, weapons, effects and hidden layers are only used if you choose them. If a part has several layers, they become one picture.

The import finds the face, the eyes, the shoulders and the waist in the pictures, and fits the bones, the warp grids and the camera views to them. Hair, tails and skirts swing to suit their length, which you can change in the **Phys** tab under **Edit**. If there is no picture of closed eyes, the upper lashes close the eye.

> A character moves best if it faces you, and if both eyes, the mouth, the face, the neck, the body and each arm are on layers of their own.

## Adjust layers

<p align="center">
  <img src="../media/mochi-layer-align.jpg" alt="Align layers mode: the parts list on the left, the back hair outlined with center guides on the canvas, and offset controls on the right" width="840">
</p>

1. Under **Edit**, open **Align layers** in the **Layer** tab. The character stops facing forward. Click a part on the canvas or pick it from the list on the left. The eye in the list hides a part, and the padlock keeps it from being moved. Parts that come as a left and right pair change together.
2. Drag the part or type a value. The solid teal lines mark the canvas center. The dashed pink lines mark the center of the layer bounds.
3. Check **Original** to compare with the unedited artwork, then switch to **Live preview** to check head turns and physics.

When you select an arm, an orange dot shows where it bends. When you select a hand, the dot shows where it turns. If that is not at the elbow or the wrist, drag the dot there. **Find Elbow Automatically** and **Find Wrist Automatically** put it back.

| To do this | Use |
| --- | --- |
| Nudge by 1 px / 10 px | Click the canvas, then arrow keys / Shift + arrow keys |
| Lock the drag direction | Hold Shift while dragging |
| Turn snapping off for a moment | Hold Alt while dragging |
| Cancel the drag | Esc |
| Undo / redo | The arrows at the top right, or ⌘/Ctrl + Z / add Shift |

| Setting | Range |
| --- | --- |
| Horizontal and vertical offset | ±150 px each |
| Scale | 25%–250% |
| Rotation | -180°–180° |
| Pivot and opacity | 0%–100% |

Undo keeps up to 100 steps, and one drag counts as one step. Switching characters or reloading the page clears the history.

Aiko's back hair already has an 8 px correction to the left in its base position. Leave the horizontal offset at 0.

## Change the shape of a part

In the **Shape** tab under **Edit**, you can put points on the hair, the eyes, the mouth, the clothes and other parts, and drag them to change the shape. The points connect into triangles by themselves, and the picture between them follows smoothly.

1. Choose a part. The view moves closer to it. To get even closer, use **Zoom** or the mouse wheel.
2. Choose **Place Points for Me** to cover the whole part. To place them yourself, choose **Add Points** and click the part.
3. Choose **Shape** and drag a point. With a higher **Pull Nearby Points**, the points around it come along.
4. To change how the points are connected, choose **Connect** and click two of them, one after the other.

The new shape follows the physics and the movements of the body.

**When to Use This Shape** works like the parameters of Live2D:

- Choose a slider, such as **R-Elbow Bend**, move it all the way to one end, and drag the points. Each end can have a shape of its own, and everything in between follows smoothly. Nearly all sliders of the **Pose** and **Expression** tabs are there, for every part.
- Choose **Head Turn (9 Directions)** for a shape in each of the nine directions.
- Choose **Always** for a shape that never goes away.

The shapes of several sliders add up. Below the slider is a list of those that have a shape already. Click one to go back to it.

> A raised arm shows the palm, which is another picture. To change its shape, choose **Open Palm** under **Part**. The fist, the peace sign and the other hand signs work the same way. Both hands share these pictures, so the shape changes on both.

⌘/Ctrl + Z takes a change back, and Delete removes the selected point. The arrow keys move it by 1 px, or by 10 px with Shift, and Page Up and Page Down select another one. A part can have up to 300 points.

## Let an AI change the character

Press **AI** at the top right and say in a sentence what should be different, such as “Let the bangs swing more softly”, “Make an expression with a cheeky grin” or “Turn the skirt into navy tartan”.

1. Open **AI in use** and choose who answers and who draws.
2. Write what should be different and press Enter. To talk about one layer, go to **Edit** first and click it in the list on the left.
3. The character takes on the new look, and a list shows what has changed. Press **Apply** to keep it or **Discard** to drop it. You can also go on talking, for example “A little lighter”.

| What an AI can change | Details |
| --- | --- |
| Settings | Position, size, rotation, opacity and visibility of layers, the rig, physics, wind and custom expressions. **Undo** takes them back after you apply them. |
| The pictures of layers | Up to 3 drawings at a time. To get the old picture back, press **Back to the first picture** in the **Layer** tab under **Edit**. For characters that you imported, the first pictures stay in this browser only and are not part of project backups. |

Locked layers are left alone. The built-in Aiko never changes: redrawing her layers saves a new character. An AI cannot change the points of a shape or the timeline yet.

Which AIs you can use depends on where you use the editor:

- **In a browser and in the Windows program.** You need your own API key, the same one as for [chatting with the character](#chat-with-the-character). Claude, OpenAI and Gemini can all adjust settings. Redrawing layers needs OpenAI or Gemini. The service bills you for what you use, and drawings cost more than text. OpenAI may ask you to verify who you are first, and Gemini only draws for projects with billing.
- **In the Mac program.** It uses AI programs on your computer, such as Claude Code and Codex, without a key. See [Use the AI programs on your Mac](./DESKTOP.md#use-the-ai-programs-on-your-mac).

A key is only kept on your computer and only goes to the service that it belongs to. Unless you turn on **Keep the key in this browser**, it is gone once you close or reload the page. Before you turn it on, read the notes under [Chat with the character](#chat-with-the-character). Conversations with an AI are not saved.

## Make the character move

- **Idle.** Left alone, the character breathes, blinks and sways a little. The menu next to the modes makes it calm, lively, curious or sleepy, or plays the motion from your timeline. Each character remembers its own choice.
- **Demo, Mouse and Manual.** Play the 24-second demo, have the character follow your cursor, or pose it with the sliders and XY pad.
- **Camera.** Face forward with your eyes open and mouth closed, and the character starts to follow you. The editor tracks 468 points on your face with MediaPipe and falls back to simpler offline tracking if MediaPipe cannot load. Before you use it for the first time, [let the camera remember your face](#let-the-camera-remember-your-face).
- **Microphone.** Choose **Cam**, then press 🎤 on the camera panel. The editor hears which vowel you say, A, I, U, E or O, and gives the mouth its shape. While you are silent, the mouth follows the camera. This has been tested with voices in Japanese, Mandarin and English. It works best in a quiet room, and music may move the mouth as well. The line on the button shows how loud the sound is.

### Let the camera remember your face

Eyes, eyebrows and mouths look different on everybody, even at rest. Calibrate once, and the character moves by how far you are from your usual face.

1. Relax your face, close your mouth and look at the screen.
2. Select **Zero** in the camera window and hold still for about two seconds, until it says that your usual face is saved.

The calibration is kept in your current browser and used the next time you turn on the camera. Calibrate again when somebody else uses it, when you put on glasses, or when the character no longer matches your face. To delete it, open **Opts** in the camera window and select **Forget it**. Offline tracking does not save a calibration.

Each eye is tracked on its own, so the character winks when you do. If you do not want that, turn off **Winks** under **Opts**. When you talk, the mouth takes one of five shapes, one for each Japanese vowel (A, I, U, E, O). The camera window shows which one it is.

### Move the body and arms too

1. Open **Opts** in the camera window and tick **Body**. The first time downloads about 9 MB.
2. Move back until both of your shoulders are in the picture.
3. Sit comfortably with your arms down. The character takes this as its resting pose. If you change how you sit, select **Zero** again.
4. To use your arms, tick **Arms** below it as well, and keep your hands in the picture.
5. To use your wrists and hands too, tick **Hands**. The first time downloads about 8 MB.

The character leans and shrugs with you. With **Arms** on, it also raises its arms and bends its elbows. It works like a mirror: raise your left hand, and the arm on the left of the screen goes up. Hold your hand out to the side of your shoulder or next to your head. While your elbow is down and your hand is in front of your chest or your face, the character keeps that arm down. The character shows its palm or the back of its hand to suit the arm.

With **Hands** on, a raised hand also bends its wrist and shows the same side as yours. The camera recognizes an open palm, a fist, a pointing finger, a peace sign, thumbs up, OK, three fingers, four fingers and the fox sign, and the character makes the same sign. It does not move single fingers. The camera cannot recognize a finger heart or a cat paw, so [use their buttons](#make-a-hand-sign) instead. If you pick a hand sign yourself, it stays until you go back to **Auto**.

**Arms** and **Hands** are experimental. The arms are not steady yet: an arm may suddenly drop while your hand is up, or go up while your hand is down. In a dark room, or when you sit too close to the camera, the arms are harder to raise.

Blue lines in the camera window show the shoulders and arms that it follows. When a hand leaves the picture, the character lowers that arm. If the character trembles, raise **Smoothing**. Lower it for a faster reaction. If your computer slows down, turn **Body** off. Your face is still tracked.

### Let the character speak

In **Control** or **Live**, type a line into **Say** below the stage and press Enter. The character says it out loud, and its mouth and head move along. You can type the next line while it is still speaking, and it will take its turn. **Stop** ends everything, including the lines that wait.

Choose a voice in the **Voice** tab under **Control**, where you can also set the speed, pitch, volume and mouth size. Until you choose one, the editor picks a voice for the language of your system that only works on your own computer. If there is none, it takes an English one, and without that the Japanese voice Mio. An interface language that you have chosen in the settings comes first.

- **Voices of your browser and system.** There are voices for English, Japanese, Chinese and many other languages. Which ones you have depends on your computer and browser. The mouth is estimated from the text and from the words as they are read. If you choose a voice marked **(online)**, what it says is sent to the company that provides it, usually the maker of your browser.
- **Mio and Yamato.** These speak Japanese only. Your computer makes the sound itself, so the mouth fits every single sound. The first time downloads about 10 MB from Hugging Face. You cannot change their pitch.

The head moves naturally while the character speaks. This works in the **Idle** and **Mouse** modes, and you can turn it off in the **Voice** tab. In the other modes only the mouth moves.

The face and the gestures follow what the character says. It laughs and hops at "We did it!", shakes its head at "No, you can't", bows when it says thank you, and tilts its head at "I don't know". This works for English, Japanese and Chinese. Smileys and emoji count as well, but they are not read out. Your own computer decides this by the words, so the face stays as it is when a line has no clear feeling, and now and then it does not fit.

To decide yourself, put tags into the text:

```text
[Happy] Let's play a new game! [Shock] Oh, [Tilt head] what is this?
```

Press a tag in the **Voice** tab to put it into the text, or type it. A face stays until the tag of the next one, and `[Neutral]` takes it away. A gesture is made once. For a face that you made yourself, use its name as the tag. Common names such as `[joy]` or `[surprise]` work too. Tags are not read out.

Faces and gestures also only appear in the **Idle** and **Mouse** modes, and a face that you press yourself comes first. If the words should not decide anything, turn **Match faces and gestures to the text** off in the **Voice** tab. Tags still work.

On a stream, the voices of Mio and Yamato go straight into OBS. The other voices only play on your computer, so OBS has to capture its sound. See [Let viewers hear the character](./OBS.md#let-viewers-hear-the-character).

### Chat with the character

Switch the row below the stage to **Chat**. An AI answers what you type, and the character says the answer with a voice, faces and gestures. It starts with the first sentence instead of waiting for the whole answer. **Stop** ends it.

First choose a service under **Chat with an AI**, in the **Voice** tab under **Control**:

- **Claude, OpenAI and Gemini.** You need your own API key. The link below the key field leads to the page where you can get one. The service bills you for what you use, so a separate key with a spending limit is a good idea.
- **An AI on your own computer.** Choose **Another one (such as Ollama)**. It usually needs no key. The address is already right for Ollama. For LM Studio, change it to `http://localhost:1234/v1`. Other services that are compatible with the OpenAI API work too, with their address and key.

The character answers in the language of its voice, which is Japanese for Mio and Yamato. To chat in another language, choose another voice.

Under **Personality**, describe the character, its favorite phrases and what it should call you. This is saved with each character. Conversations are not saved. They start over when you reload the page, change the character or press **Clear the conversation**.

A key is gone once you close or reload the page. To keep it, turn on **Keep the key in this browser**. A key that is kept is not encrypted, and other pages on the same website as the editor can read it, so please do not keep it on a shared computer. If you open `dist/index.html` directly, it cannot be kept.

To use Ollama from the online version, set the environment variable `OLLAMA_ORIGINS` to `https://projectaiko.github.io` and start Ollama again. Your own build on `localhost` does not need this.

- **Mac.** Run `launchctl setenv OLLAMA_ORIGINS "https://projectaiko.github.io"` in the terminal. Run it again after you restart the Mac.
- **Windows.** Search for "environment variables" in the Windows settings and add it to those of your account.
- **Linux.** Run `systemctl edit ollama.service`, add `Environment="OLLAMA_ORIGINS=https://projectaiko.github.io"` under `[Service]`, and restart the service.

In LM Studio, turn on CORS in the server settings. If your browser asks whether the page may connect to your computer, allow it. Safari cannot reach an AI on your computer from the online version, so use Chrome or Firefox. Ollama does not accept a page that was opened from a file.

### Make a hand sign

In the **Pose** tab under **Control**, **Hand Signs** has 11 signs for each hand: an open palm, a fist, a pointing finger, a peace sign, thumbs up, OK, three fingers, four fingers, a fox, a finger heart and a cat paw. The buttons also work while the camera or the mouse moves the character, which keeps following.

- **Auto.** The hand depends on where the arm points. You see the palm when the arm is out to the side, the back of the hand when it is in front of the body, and the hand of the original illustration when the arm is down.
- **Wrists.** Turn a hand with its **Wrist Bend** slider. A hand that gives a thumbs up leans by itself, so that the thumb points up.
- **A hand in front of the body.** Move an **Elbow Bend** slider to the left, and the forearm folds in front of the body.

To switch with a hotkey, [save the sign as an expression](#make-your-own-expressions).

A character you imported needs layers for its hands and for the signs. Their names are in the [layer separation prompts](../../prompts/layer-separation.md). Without these layers, a hand moves together with its arm. The button of a sign without a layer is off. If the camera sees OK, three fingers, four fingers or the fox and the character has no layer for it, the hand makes the closest sign instead.

### Make your own expressions

1. Set **Motion** to **Manual** and shape the expression with the sliders in the **Expression** tab under **Control**. The head angle, the arms and the hand signs are in the **Pose** tab.
2. Select **＋ Add** in the **Expression** tab to save it, then type a name.
3. Press the button of an expression to show it. In the Idle, Mouse and Cam modes it goes on top of the movement, and pressing it again takes it off.

With the camera on there is a quicker way: make a face at the camera and select **＋ Add**. The camera keeps running. Hand signs and wrist angles that you chose are saved, while the signs that the camera sees, your head angle, gaze, body and arms are left out.

To change an expression, choose it and select **Adjust**, move the sliders, then select **Update**.

Each character can have 50 expressions. They are saved with the character and included in settings JSON files and project backups. An expression made with the sliders includes the head angle and can include the arms and hand signs. Eyebrows, mouth, gaze and arms that you did not touch keep following the camera.

### Set hotkeys

Under **Live**, open the **Hotkeys** tab, click a box and press a letter or a digit. Expressions, motions and the view of the output can all have a key. For custom expressions you can also set it in the **Expression** tab under **Control**.

The keys are stored in this browser and only work while you use the editor. To switch while you use other programs, set up the [hotkeys in OBS](./OBS.md#hotkeys).

## Make a motion

Use the timeline in the **Animate** mode to make a 10-second looping motion. You can record it with the camera or the mouse, or add keyframes by hand. The 35 tracks include head turns, gaze, eyes, mouth, eyebrows, lean, arms, hand signs, blush, breathing and the position of the body.

### Record with the camera or the mouse

1. Choose **Cam** or **Mouse**, then select **Record**. With the camera, face forward with your eyes open and mouth closed until the calibration is done.
2. Recording starts after a 3-second countdown and ends by itself after 10 seconds. To stop earlier and keep the take, press Space or click the character. Press Esc to discard it. On a touch screen, **Mouse** follows your finger, so select **Stop** instead.
3. Select **▶ Play** to check the motion. The take is already made of keys, so you can edit it like any other motion. Undo removes the whole take in one step.

The camera replaces the keys on every track that it records. It records the 3 tracks for the lean and the shoulders if **Body** is on, and the 8 tracks for the arms, the elbows, the wrists and the hand signs if **Arms** is on too. Both of your shoulders have to show during the take. It always records the other tracks. A track that it does not record keeps its keys. The mouse records only head turns, gaze and breathing, and the keys on the other tracks stay. You can record your face with the camera first, then redo just the head with the mouse. If the Blink track has no keys, a take with the mouse also gets natural blinks.

Hand signs you chose before the take and expressions you select during it are recorded too. The motion returns to its first pose at the end, so it does not jump when it loops.

### Add keys by hand

1. Click a track to choose what moves and when.
2. Drag the value slider and watch the character change. Select **◆ Add** to save the value as a key. If that time already has a key, the button reads **◆ Update**.
3. Add another key at a different time. The editor fills in the movement between them. A hand sign changes when the next key is reached.
4. Move to a time between the two keys and choose the pace of that segment under **Interpolation**. You can also drag the handles or type values.
5. Select **▶ Play** to check the motion. It keeps looping, and the hair, tail and clothes move with it. For a smooth loop, give the first and last keys on each track the same value.

| To do this | Use |
| --- | --- |
| Move a key | Drag its ◆ left or right |
| Copy a key along the same track | Click its ◆ and select **Copy**, then move to a time without a key and select **Paste** |
| Delete every key on a track | Choose the track and select **Clear** |
| Go to the previous / next key | ◀ / ▶ on either side of the time slider |
| Undo / redo | The arrows at the top right, or ⌘/Ctrl + Z / add Shift |

If you have changed a value without saving it as a key, undo drops that change first. Keys are saved with the character and included in settings JSON files and project backups.

To use a motion on another character, select **Export motion** to save it as `Mochi.motion.json`, switch characters, then select **Import motion** and choose the file. It replaces all of that character's keys but leaves the layers, physics and face shape alone. You can undo it.

Wind is not on the timeline. Set it under **Wind settings**, in the **Phys** tab under **Edit**. Exporting video is not available yet.

## Save and export

Your edits are saved automatically in the browser you are using. They will not appear in another browser or at another URL, and clearing site data deletes them. Back up any character you want to keep.

| Goal | In **Characters & Files** |
| --- | --- |
| Continue on another computer | **Back up project** exports a `.mochi.json` with all 74 images, your keyframes and every adjustment. Load it with **Restore as new**. |
| Try other settings on the same artwork | **Save Settings JSON** saves the settings, expressions and keyframes without the images. |
| Redraw a part | **Export Layered PSD**, edit it, then load it with **Update PSD**. Position and opacity are written to the PSD layers. Scale and rotation stay in the project only. |
| Get a still image | **Export PNG** saves a full-size image with a transparent background. |

**Session only** means the browser could not save your work. Back up the project before you close or reload the page.

## What leaves your browser

| Data | Where it goes |
| --- | --- |
| Imported artwork and edits | Stay in your browser's IndexedDB and localStorage |
| Camera video | Analyzed in your browser. The editor does not upload it |
| Camera calibration | Proportions of your face, as numbers. They stay in localStorage and are not part of character files, settings JSON or backups |
| Microphone audio | Your browser listens for vowels. The editor neither records nor uploads it |
| What the character says | Turned into sound on your computer and not kept. It only goes to the company that provides a voice, usually the maker of your browser, if you choose one marked **(online)** |
| Conversations with an AI | What you type, the recent conversation, the name and personality of the character, and the names of the faces that you made go straight to the AI service you choose. The conversation is not saved. If you choose an online voice, the answers also go to the company that provides it. With an AI on your own computer nothing leaves it, except with the cloud models of Ollama |
| What an AI needs to change the character | What you write, the recent conversation, the names and settings of layers and custom expressions, and pictures of the character go straight to the AI service you choose. In the Mac program, the AI program on your computer sends them to its maker. The conversation is not saved |
| API keys for AI services | Only sent to that service. They are kept in localStorage, without encryption, only if you turn that on. They are not part of character files, settings JSON or backups, and do not go to OBS |
| Artwork, settings, movement and the voices of Mio and Yamato while connected to OBS | Sent to the OBS address you enter, which is your own computer by default |

When you turn on the camera, the editor downloads MediaPipe from `cdn.jsdelivr.net` and the face model from `storage.googleapis.com`. **Body** also downloads a body model of about 9 MB from there, and **Hands** a hand model of about 8 MB. If you never turn the camera on, it contacts neither.

The first time you use the voice of Mio or Yamato, the editor downloads the speech models from Hugging Face (`huggingface.co`), about 10 MB in all, and keeps them in your browser. What the character says is not sent there.

Anthropic keeps conversations with Claude Opus 5.6 for 30 days. If Claude declines to answer, another Claude model may answer instead. On the free tier of Gemini, Google uses what you send to improve its products, but not for projects with billing. The terms of the other services say what they do with your conversations.

Separating layers with AI happens outside the editor. Your illustration is uploaded to the AI service you choose, so check its terms first.

## PSD layer names

Exported layers are named `fixed English ID · display name`. The same back hair layer is `back · Back Hair` in English and `back · 後ろ髪` in Japanese.

When you rename a layer, **keep the ID and separator at the start**. Import matches the ID first, so a PSD exported in another language still works. Layers without an ID are recognized by their name and position (see [Import other PSDs](#import-other-psds)). Legacy Chinese names are also accepted. The PSD made by `npm run build` always uses Japanese names.

## FAQ

**Can I open Live2D Cubism models?** No. The editor reads layered PSDs and its own `.mochi.json` files. It cannot import or export `.moc3`.

**Do I need all 74 layers?** No. Skip the parts your character does not have, but include the ones needed for movement, such as the eyes and mouth.

**Why does it say "This PSD has no layer that can be used"?** No layer with a picture was found. Keep the layers separate and rasterize them before you save.

**Can I import a GIMP `.xcf`?** No. Export it as a `.psd` in GIMP first.

**Why won't the camera open?** Check that the address is HTTPS or localhost and that the browser is allowed to use the camera. If you opened `dist/index.html` directly, use `npx serve dist` instead.

**Can I stream with OBS?** Yes. The **Live** mode shows the character in OBS with a transparent background. See [Stream with OBS](./OBS.md).

**Can I use Aiko as my VTuber avatar?** No. Her artwork is only for building, testing and trying this project. Characters you make with your own artwork do not have this limit.

## Development

```sh
npm run build      # create dist/index.html, mochi.model.json and Mochi.psd
npm test           # run the tests
```

| Folder | Contents |
| --- | --- |
| `src/` | Editor |
| `assets/mochi/` | Aiko's artwork and rig settings |
| `prompts/` | Layer separation prompts |
| `tools/` | Scripts for building, previews and controlling OBS |
| `test/` | Tests |
| `desktop/` | Turns the editor into a [program for Mac and Windows](./DESKTOP.md) |

To deploy your own version, set **Settings → Pages → Source** to **GitHub Actions** in your repository. Every push to `main` then runs the tests and deploys through `.github/workflows/pages.yml`. The built files contain Aiko's artwork, so read the [license](#license) before you publish one.

## Roadmap

v1.0 is planned to make arm tracking steadier, and to track single fingers. See the [full roadmap](./ROADMAP.md).

## License

The code and the character artwork have different licenses. See [LICENSE](../../LICENSE) for details.

| What | License |
| --- | --- |
| Code and layer separation prompts (`src/`, `tools/`, `test/`, `.github/`, `prompts/`, `desktop/`) | [GNU GPL v3.0](../../LICENSE-CODE) |
| Other programs in the built files (ag-psd, base64-js, pako, chibi-runtime, @anthropic-ai/sdk, @opentelemetry/api) | Their own licenses (MIT, Zlib, Apache-2.0), included in the built page |
| 伏見アイコ(Aiko)'s artwork and media (`assets/mochi/`, `docs/media/`, the icon in `desktop/`, and built files containing them) | [All Rights Reserved](../../LICENSE-ASSETS) |
| Models and exports you make with your own artwork | Yours |

Aiko's artwork may only be used to build, test and try this project. Using it in other projects or streams, redistributing it, commercial use and AI training all require written permission.
