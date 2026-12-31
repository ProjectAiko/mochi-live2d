# Layer Separation Prompts v2.5

Separate one character illustration into transparent PNG layers for Mochi Live2D Studio.

**How to use:** Download this file and upload it together with your illustration to an AI tool that can read files and generate images. Then send this message:

> Follow the attached file to separate this illustration into layers. Start with the analysis.

## Instructions for the AI

1. Treat the uploaded illustration as the original reference. Run the analysis in section 1 first, show the layer list, and wait for the user to confirm it.
2. After that, follow section 3. If it needs a mouth or eye reference, create the reference first and wait for the user to approve it. Run the face test, then wait for the user to confirm the alignment. Only then generate the remaining confirmed groups with the prompts in section 4, with #15 before #14a and #14b. Create one PNG at a time, always from the original illustration and any approved reference. Never combine several groups in one image.
3. Replace the text in square brackets using the confirmed analysis. Keep the rest of each prompt unchanged, apart from these cases:
   - **Ahoge:** if there is one, add it to #3, or to #28 if it grows from the back hair.
   - **#1, #17 and #27:** if a group has several items, save each one under its own file name, such as `Ornament_Head_2.png`. They are merged into one layer in section 5.
   - **#4 and #5:** state which locks belong to each group.
   - **#7:** use the finished #6 eyebrows as the brow reference.
   - **#21a, #21b and #21c:** attach the finished #21 hands as a second reference. Make #21c once for each sign and side.
4. Make every group marked "Required" in section 2. Skip "If present" groups the character does not have, and every "Not supported" group. Use #22A and #23A for the arms. If the user wants hands that move and make signs, use #22B, #23B and #21 instead, then ask which of #21a to #21c to add. Use #10A for the irises unless the user chooses #10B with #9.
5. If you cannot output a transparent PNG or keep the canvas and position fixed, say so before generating anything.
6. Sections 5 and 6 are for the user. Use them only when asked about assembly or checking.

## 1. Analyze the illustration

```text
Analyze the original character illustration first. Do not generate any images. Reply with a layer separation list in the language I use to write to you.
1. Read the original width W and height H in pixels, with (0,0) at the top left. If you cannot read them, mark them as unknown. Record the direction the face points, the color of each eye, the positions of the eyebrows and eyelid creases, whether the mouth is open or closed, and the positions of the mouth corners and nose dot. Do not assume the character is centered.
2. Inventory animal ears, horns, hair accessories, glasses, the flow of each hair lock, clothing, cuffs, hand poses, waist accessories, and any tail or wings. Note where each part sits in the image and what it overlaps. Left and right always mean the character's own left and right. In a frontal, unmirrored pose, the character's right is on the left side of the image. Trace crossed arms from the shoulder.
3. For each group in the task table, list the file names to use, skip or draw separately. Do not generate accessories that do not exist. Assign every visible part to exactly one layer, and list the hidden areas to reconstruct, the front-to-back order and the masks. Check in particular that the eyebrows, nose, highlights, palms and waistband are not assigned twice. If a hair lock, sleeve or shoe strap passes both in front of and behind another part, list the front and back pieces to separate.
4. Decide whether the eye highlights should be a separate layer. By default, keep them with the irises. Keep the hands with the sleeves unless I ask for hands that move, and separate the facial shadows from the blush. List any closed-eye, closed-mouth or open-mouth states missing from the original and the reference images they need.
5. If the original mouth is closed, mark this step as pending and complete it once the open-mouth reference in section 3 is approved. Using the original open mouth or that reference, mark the mouth corners, the inner edge of the upper lip, the inner edge of the lower lip and the highest point of the tongue. Describe roughly what share of the opening height the teeth and the tongue each take up, and how much of the dark cavity is visible between them. If you cannot tell, mark it as unknown. Do not guess absolute pixel coordinates.
6. If you cannot output transparent PNGs at the original size, keep positions fixed or export separate files, state the limitation first. If only the size is limited, use the same available canvas for the whole batch and record its actual size and any known padding or scaling. Do not substitute a white background, a checkerboard, a collage or small parts enlarged and centered.
```

## 2. Task table

- Each prompt in section 4 also works on its own. To run one by hand, fill in the text in square brackets and attach the original illustration. For #12c and #13a–c, also attach the open-mouth reference if you made one.
- For the irises, pick #10A, or #10B with #9 as the built-in character does. For the arms, pick #22A and #23A, or #22B and #23B with #21 as the built-in character does. With #21 the hands turn at the wrist, and #21c lets them make signs.
- **Extract** prompts keep the visible artwork and reconstruct only what other parts hide. **Alternate expression** prompts may draw a shape missing from the original, such as closed eyes.
- If your image tool supports only fixed sizes, fit every reference into the same canvas and note the scale and padding. Reverse both before assembling the layers.
- If small facial features come out distorted, crop the whole face once and use that same crop for every facial part. Note its position (x, y) and size, then paste the results back at the same position at 100% scale.

The **Needed** column shows what you can skip:

- **Required:** every character needs it. Without the closed eyes or the round mouth, the eyes or mouth disappear during a blink or an O/U sound.
- **If present:** make it only if your character has it. Otherwise skip it, and the editor marks that part as missing on import. Judge the lips, tongue and teeth by the open-mouth reference, not by a closed mouth.
- **Optional:** use #9 with #10B in place of #10A when you want the highlights on their own layer. Use #21 with #22B and #23B in place of #22A and #23A when you want hands that move. #21a, #21b and #21c only work together with #21.

Each group is a general slot, so the artwork does not have to match the built-in character. For example, #16 can hold horns, #20 can hold trousers or shorts, and #27 can hold wings or a cape.

The last column shows the layer IDs each file fills in the editor.

| Group | Part | Needed | File | Layer ID |
| --- | --- | --- | --- | --- |
| #1 | Head accessories, one per file | If present | `Ornament_Head.png` | `flower` |
| #2 | Ahoge | Not supported | `Hair_Ahoge.png` | Not supported |
| #3 | Bangs | If present | `Hair_Bangs.png` | `bangs` |
| #4 | Side hair | If present | `Hair_Side.png` | `sideR`, `sideL` |
| #5 | Front locks over the chest | If present | `Hair_Mid.png` | `midR`, `midL` |
| #6 | Eyebrows | If present | `Eyebrow_LR.png` | `browR`, `browL` |
| #7 | Upper lashes and the eyelid crease | Required | `Eye_Lash_Upper.png` | `upperR`, `upperL` |
| #7b | Closed eyes for blinking | Required | `Eye_Closed_LR.png` | `shutR`, `shutL` |
| #8 | Lower lashes | If present | `Eye_Lash_Lower.png` | `lowerR`, `lowerL` |
| #9 | Eye highlights, only with #10B | Optional | `Eye_Highlight_LR.png` | `glintR`, `glintL` |
| #10A | Irises with highlights merged, default | Required | `Eye_Iris_LR.png` | `irisR`, `irisL` |
| #10B | Irises without highlights, with #9 | Optional | `Eye_Iris_LR.png` | `irisR`, `irisL` |
| #11 | Eye whites, used as the iris mask | Required | `Eye_Sclera_LR.png` | `whiteR`, `whiteL` |
| #12a | Nose | If present | `Nose.png` | `nose` |
| #12b | Closed mouth at rest | Required | `Mouth_Closed.png` | `smile` |
| #12c | Open lip outline, shares its opening with #13a | If present | `Mouth_Lip_Open.png` | `lip` |
| #12d | Round O/U mouth | Required | `Mouth_Pout.png` | `round` |
| #13a | Mouth interior, used as the mask for teeth and tongue | Required | `Mouth_Cavity.png` | `cavity` |
| #13b | Tongue | If present | `Mouth_Tongue.png` | `tongue` |
| #13c | Teeth | If present | `Mouth_Teeth.png` | `teeth` |
| #14a | Blush | If present | `Face_Blush.png` | `blush` |
| #14b | Bangs shadow | If present | `Face_Hair_Shadow.png` | `shadow` |
| #15 | Bare head | Required | `Head_Base.png` | `face` |
| #16 | Animal ears or horns | If present | `Ear_Animal_LR.png` | `earR`, `earL` |
| #17 | Outfit accessories, one per file | If present | `Outfit_Accessory.png` | `belt` |
| #18 | Torso and waistband | Required | `Body_Top.png` | `body` |
| #19 | Neck, separate from the collarbones | Required | `Neck.png` | `neck` |
| #20 | Skirt or lower garment | If present | `Outfit_Skirt.png` | `skirt` |
| #21 | Separate hands, only with #22B and #23B | Optional | `Hand_LR.png` | `handR`, `handL` |
| #21a | Forearms inside wide sleeves, with #21 | Optional | `Forearm_LR.png` | `foreR`, `foreL` |
| #21b | Inside of wide sleeves, with #21 | Optional | `Sleeve_Inside_LR.png` | `cuffR`, `cuffL` |
| #21c | Hand signs, one per file, with #21 | Optional | See #21c | See #21c |
| #22A | Left arm with hand, default | If present | `Arm_L.png` | `armL` |
| #22B | Left arm without hand, with #21 | Optional | `Arm_L.png` | `armL` |
| #23A | Right arm with hand, default | If present | `Arm_R.png` | `armR` |
| #23B | Right arm without hand, with #21 | Optional | `Arm_R.png` | `armR` |
| #24 | Thighs and knees | If present | `Leg_Thigh_LR.png` | `thighR`, `thighL` |
| #25 | Lower legs and feet | If present | `Leg_Calf_Sock_LR.png` | `calfR`, `calfL` |
| #26 | Footwear | If present | `Footwear_LR.png` | `shoeR`, `shoeL` |
| #27 | Tail, wings or cape, one per file | If present | `Tail_Or_Wings.png` | `tail` |
| #28 | Back hair | If present | `Hair_Back.png` | `back` |

## 3. Test the face first

1. If the original mouth is open, use it as the open-mouth reference. If it is closed, create a reference with the prompt below and use it for #12c and #13a–c once you have approved it. If the original eyes are closed, prepare an open-eye reference the same way. Keep these references out of the final artwork.
2. Run #6, #7, #7b, #12a–c and #13a–c, skipping anything your character does not have. Place the results over the original and check the eye corners, brow peaks, nose and mouth corners before running the rest.
3. Stack the mouth from back to front: #13a, #13b, #13c, then #12c. If the whole opening turns white or pink, look at the teeth and tongue layers on their own. Realign them if their shapes are right. Regenerate only the faulty layer if they are not.

**Open-mouth reference, for originals with a closed mouth**

```text
Create a single open-mouth alignment reference from the supplied closed-mouth portrait. Change only the mouth area. Keep the original mouth center, corner spacing, expression, line weight and style. Draw a moderately open speaking mouth with a coherent lip edge, shaded cavity and tongue. Include teeth only if consistent with the approved design. Keep nose, chin, eyes and all other pixels fixed. Use the exact same canvas and scale. This is a guide for extracting separate parts.
```

## 4. Prompts for each part

### #1 Head accessories, one per file · `Ornament_Head.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only [one specified accessory and its position]. Preserve all visible details. Complete hidden attachment edges only. Exclude hair, ears and skin. For glasses, separate temples behind hair from the front frame if needed. Give each additional item a unique filename.
Output one RGBA PNG named Ornament_Head.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #2 Ahoge, if present · `Hair_Ahoge.png`

```text
Perform a strict pixel-accurate layer extraction on the reference image—do NOT redraw, restyle, or shift any visible pixels—extracting ONLY the character's protruding cowlick/ahoge hair strand on top of the head. Keep every visible pixel of the ahoge locked in exact original screen coordinates, curve, line weight, and color while keeping the exact original canvas size, aspect ratio, camera framing, and scale (do NOT zoom in, crop, or re-center the extracted part). Completely erase all other hair, head, ears, ornaments, face, and body. Perform minimal, seamless inpainting ONLY at the hidden base root so it tucks smoothly into the top of the hair when swaying. Zero creative alteration and zero line-art thickening.
Output one RGBA PNG named Hair_Ahoge.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #3 Bangs · `Hair_Bangs.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract the front crown and central bangs between the temples. Follow each actual strand to its tip, including tips crossing the eyebrows or nose bridge. Exclude cheek-framing locks, ear-side tufts, rear hair, accessories and the shadow cast onto skin. Fill only hair hidden by removed accessories. Do not cut across a visible lock at eyebrow height.
Output one RGBA PNG named Hair_Bangs.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #4 Side hair · `Hair_Side.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract the cheek-framing side locks and short outward ear-side tufts. Keep the central forehead empty. Follow each visible lock to its real tip. Use the jaw as a guide only. If a lock continues onto the chest, assign the whole lock here unless a hidden overlap allows a clean split with #5. Extend concealed temple roots under the bangs. Exclude rear hair and all locks assigned to #5. At a split, preserve the overlapping foreground tip that conceals the root of the chest lock. Keep its original taper and direction. Do not cut both layers flush along the jaw.
Output one RGBA PNG named Hair_Side.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #5 Front locks over the chest, if present · `Hair_Mid.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only [specified locks falling in front of the shoulders or chest]. Follow their visible shape, including curls. Extend each hidden upper root underneath its matching side lock, following the same tangent, width and color. Leave enough concealed overlap for movement. Do not draw an outline across the hidden root or copy the foreground tip. Exclude locks already assigned to #4 and all hair behind the shoulders. Never duplicate a visible hair tip.
Output one RGBA PNG named Hair_Mid.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #6 Eyebrows · `Eyebrow_LR.png`

```text
Perform a strict pixel-accurate layer extraction on the reference image—do NOT redraw, restyle, or shift any visible pixels—extracting ONLY the character's left and right eyebrows. Keep every visible eyebrow pixel locked in exact original screen coordinates, thickness, angle, and color while keeping the exact original canvas size, aspect ratio, camera framing, and scale (do NOT zoom in, crop, or re-center the extracted part). Completely erase all hair, face skin, eyes, eyelashes, nose, mouth, head, body, outfit, and all other elements. Perform minimal, seamless inpainting ONLY to bridge any small segments of the eyebrow lines hidden behind the front bangs into smooth continuous curves. Zero creative alteration.
Output one RGBA PNG named Eyebrow_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #7 Upper lashes and the eyelid crease · `Eye_Lash_Upper.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Keep only the upper lash contours, their outer wings and any short eyelid crease immediately above each lash. The separate higher arch is the eyebrow, even if its color matches the crease. Exclude both eyebrows, lower lashes, sclera, iris, highlights and skin. If uncertain, omit the ambiguous crease. Compare with the brow reference: hiding the brow layer must leave no second brow.
Output one RGBA PNG named Eye_Lash_Upper.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #7b Closed eyes for blinking · `Eye_Closed_LR.png`

```text
Create one alternate expression layer. Only this feature may be newly drawn.
Create a relaxed fully closed eyelash line for each eye. Use the original inner and outer corners, eye widths, lash taper and color. Keep each line within its own eye area. No open-eye contour, iris, sclera, eyebrow, skin fill or extra lower lash. Preserve left/right differences. If already closed, extract the existing lines.
Output one RGBA PNG named Eye_Closed_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #8 Lower lashes, if present · `Eye_Lash_Lower.png`

```text
Perform a strict pixel-accurate layer extraction on the reference image—do NOT redraw, restyle, or shift any visible pixels—extracting STRICTLY ONLY the thin, delicate lower eyelash lines directly underneath the left and right eyes. Keep every pixel locked in exact original screen coordinates, thickness, and color while keeping the exact original canvas size, aspect ratio, camera framing, and scale (do NOT zoom in, crop, or re-center the extracted part). STRICT EXCLUSION: Completely erase ALL diagonal or wing-like outer corners belonging to the upper eyelashes, along with the upper eyelashes, eyebrows, eye whites (sclera), colored irises, pupils, highlights, skin, hair, head, body, and all other elements. Zero creative alteration and zero line-art thickening.
Output one RGBA PNG named Eye_Lash_Lower.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #9 Eye highlights, only with #10B · `Eye_Highlight_LR.png`

```text
Perform a strict pixel-accurate layer extraction on the reference image—do NOT redraw, resize, or shift any visible pixels—extracting ONLY the bright white/light specular eye highlights (light reflections) inside the character's left and right eyes. Keep every highlight dot/shape locked in exact original screen coordinates, size, and opacity while keeping the exact original canvas size, aspect ratio, camera framing, and scale (do NOT zoom in, crop, or re-center the extracted part). Completely erase the colored irises, pupils, eye whites (sclera), eyelashes, eyebrows, skin, hair, head, body, and all other elements. Zero creative alteration.
Output one RGBA PNG named Eye_Highlight_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #10A Irises with highlights merged, default · `Eye_Iris_LR.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract both colored iris discs with pupils. Preserve the exact color of EACH eye, original pupil centers, diameter and gradients. Complete any occluded top, bottom and side arcs to form full discs for gaze motion. Exclude sclera, lashes, outlines belonging to eyelids and skin. Do not crop discs to the visible eye opening. Keep the existing reflection dots inside each iris. Do not generate #9.
Output one RGBA PNG named Eye_Iris_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #10B Irises without highlights, with #9 · `Eye_Iris_LR.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract both colored iris discs with pupils. Preserve the exact color of EACH eye, original pupil centers, diameter and gradients. Complete any occluded top, bottom and side arcs to form full discs for gaze motion. Exclude sclera, lashes, outlines belonging to eyelids and skin. Do not crop discs to the visible eye opening. Remove only the reflection dots assigned to #9 and restore matching iris color beneath them. Supply #9 separately.
Output one RGBA PNG named Eye_Iris_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #11 Eye whites, used as the iris mask · `Eye_Sclera_LR.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract both sclera shapes. Keep the eye-opening boundaries, original tint and shading under the upper lids. Fill the area behind the irises with matching opaque sclera. No iris, pupil, highlights, lashes, brows, holes or skin. Preserve antialiased outer edges.
Output one RGBA PNG named Eye_Sclera_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #12a Nose, if drawn · `Nose.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only the original nose dot, short nose line or local nose shadow. Exclude mouth, lips, nostrils not present in the reference, skin base, blush and eyes. Do not add a nose to a design without one.
Output one RGBA PNG named Nose.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #12b Closed mouth at rest · `Mouth_Closed.png`

```text
Create one alternate expression layer. Only this feature may be newly drawn.
Use the original mouth center and corner spacing as anchors. Extract the existing closed lip line or draw a relaxed closed smile matching the original line weight and expression. Keep just the meeting line and necessary lip accents. Preserve the reference line weight and corner positions. Avoid a skin-colored patch or accidental fading across the center. Preserve deliberate gaps in stylized line art. No opening, fill, teeth, tongue, nose or skin patch.
Output one RGBA PNG named Mouth_Closed.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #12c Open lip outline, shares its opening with #13a · `Mouth_Lip_Open.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Keep only the open lip contour, mouth corners and local lip accents. Leave the entire opening transparent, with no tooth edge, cavity, tongue, nose dot or face patch. Use the approved open-mouth reference. For a line-free design skip this layer if no separate lip contour exists.
Output one RGBA PNG named Mouth_Lip_Open.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #12d Round O/U mouth · `Mouth_Pout.png`

```text
Create one alternate expression layer. Only this feature may be newly drawn.
Draw one compact rounded O/U mouth centered on the original mouth. Include its own outline and shaded interior as a complete replacement. Match the artwork. Exclude the original wide opening, closed line, nose and skin patch.
Output one RGBA PNG named Mouth_Pout.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #13a Mouth interior, used as the mask for teeth and tongue · `Mouth_Cavity.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Use the approved open-mouth reference. Extract only the dark cavity inside the lips. Restore continuous interior shading behind teeth and tongue. Fill the full opening without holes, meeting the inner lip edge without extending outside the mouth. No lip stroke, teeth, tongue, nose or skin.
Output one RGBA PNG named Mouth_Cavity.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #13b Tongue, if visible or animated · `Mouth_Tongue.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Use the approved open-mouth reference. Extract only the tongue, preserving its shading and visible silhouette. Use the inside edges of the lips as the opening. For a typical open smile with an indistinct tongue boundary, draw a rounded pink dome rising from the bottom, reaching roughly halfway up the opening. The top of the dome curves upward in the center. Leave the space above it transparent on this layer so the dark cavity can show between tongue and teeth. Follow the reference if its proportions differ.
Extend only the hidden bottom edge slightly under the lower lip for clipping. Do not fill the whole mouth pink or trace the full mouth opening. Exclude the dark cavity, teeth, lip strokes, nose and skin.
Output one RGBA PNG named Mouth_Tongue.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #13c Teeth, if present · `Mouth_Teeth.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Use the approved open-mouth reference. Extract only the visible tooth enamel. In a smile with a narrow upper tooth strip, keep a thin, gently curved band just below the upper lip. If its lower boundary is unclear, use roughly 10–20% of the opening height as a starting point for this smile. Follow the actual reference when clearly visible. Preserve the original width, tint and shading.
Leave the rest of the opening transparent on this layer. Extend hidden roots only slightly behind the lip. Never paint the entire opening white. Do not invent lower teeth. Exclude tongue, cavity, lip contour, nose and skin.
Output one RGBA PNG named Mouth_Teeth.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #14a Blush · `Face_Blush.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Isolate only the two cheek blush marks and their local hatching as a translucent overlay. Exclude skin base, hair shadow, nose, eyes and mouth. For a flattened reference, approximate opacity by comparing the overlay on the clean head base. Preserve the soft edges.
Output one RGBA PNG named Face_Blush.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #14b Bangs shadow · `Face_Hair_Shadow.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Isolate only the translucent shadow cast by the bangs on the forehead. Exclude actual hair, skin base, blush and facial features. Match the appearance over the clean head base. Preserve the soft falloff.
Output one RGBA PNG named Face_Hair_Shadow.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #15 Bare head · `Head_Base.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Keep the original jaw, chin, face contour, skin gradients and intrinsic volume shading. Remove all facial features, blush and hair-cast shadow assigned to separate layers, all hair, animal ears, accessories and neck. Restore blank skin beneath removed details and complete the forehead, temples and skull under the hair. Preserve natural human ears if they have no separate layer.
Output one RGBA PNG named Head_Base.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #16 Animal ears or horns · `Ear_Animal_LR.png`

```text
Perform a strict pixel-accurate layer extraction on the reference image—do NOT redraw, restyle, or shift any visible pixels—extracting ONLY the character's pair of animal ears or horns as shown in the reference image. Keep all visible ear contours, inner fluff, gradients, and line art locked in exact original screen coordinates while keeping the exact original canvas size, aspect ratio, camera framing, and scale (do NOT zoom in, crop, or re-center the extracted part). Completely erase all hair, hair ornaments, head, face, neck, torso, outfit, arms, legs, and tail. Perform minimal, seamless inpainting ONLY at the lower inner bases with a slight smooth inward extension so they connect naturally when rotating or twitching, with zero notches from the hair. Zero creative alteration.
Output one RGBA PNG named Ear_Animal_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #17 Outfit accessories, one per file · `Outfit_Accessory.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only [specific hanging bow, knot, tassel or ornament and location]. Preserve all details and extend the hidden attachment under its anchor. Exclude the structural waistband, main fabric, hair and limbs. Give each additional item a unique filename.
Output one RGBA PNG named Outfit_Accessory.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #18 Torso and waistband · `Body_Top.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Keep the sleeveless torso, collarbones, chest skin, neckline, main upper garment and structural waistband. Follow the real torso silhouette at the armholes, retaining any flared garment edges belonging to the torso. Complete fabric and skin hidden by hair, arms and detachable ornaments. Extend beneath the neck and shoulder joints. Exclude neck column, arms, sleeves, removable decorations and lower garment. Do not cut a transparent seam through a visible shoulder.
Output one RGBA PNG named Body_Top.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #19 Neck, separate from the collarbones · `Neck.png`

```text
Perform a strict pixel-accurate layer extraction on the reference image—do NOT alter the visible neck width, shading, or skin tone—extracting STRICTLY ONLY the cylindrical neck column itself (STRICTLY SEPARATED from the collarbones and chest). Keep the visible neck lines and under-chin shadow locked in exact original screen coordinates while keeping the exact original canvas size, aspect ratio, camera framing, and scale (do NOT zoom in, crop, or re-center the extracted part). STRICT EXCLUSION: Completely erase the collarbones, chest skin, cleavage, head, chin, face, all hair, outfit collar, torso, shoulders, arms, and all other elements. Perform minimal, seamless inpainting ONLY to extend the top of the neck smoothly upward into a rounded top slightly higher than the original chin line, and close the bottom of the neck smoothly into a clean rounded bottom curve right at the base of the neck so it tucks cleanly behind the collarbones/torso. Zero creative alteration.
Output one RGBA PNG named Neck.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #20 Skirt or lower garment · `Outfit_Skirt.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only the skirt or lower garment below the structural waistband. Restore folds and patterns behind sleeves and ornaments. Extend the top beneath the belt. Exclude the belt itself, upper garment, legs, arms, ornaments and tail. For trousers assign each visible fabric section either here or to the matching leg segment, never both.
Output one RGBA PNG named Outfit_Skirt.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #21 Separate hands, only with #22B and #23B · `Hand_LR.png`

```text
Perform a strict pixel-accurate layer extraction on the reference image—do NOT redraw, repose, or alter any finger positions or proportions—extracting ONLY the character's left and right hands and wrists extending out from the sleeves. Keep every visible finger contour, knuckle/nail line, skin tone, and shading locked in exact original screen coordinates while keeping the exact original canvas size, aspect ratio, camera framing, and scale (do NOT zoom in, crop, or re-center the extracted part). Completely erase the sleeves, forearms, shoulders, torso, lower garment, legs, hair, and all other elements. Perform minimal, seamless inpainting ONLY to extend both wrists slightly inward with a smooth rounded joint cap so they tuck cleanly inside the sleeve openings when rotating. Zero finger distortion.
Output one RGBA PNG named Hand_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #21a Forearms inside wide sleeves, with #21 · `Forearm_LR.png`

For sleeves that are wider than the arm. They slide down a raised arm, and the forearm comes out.

```text
Draw one hidden layer in the exact style, line weight, skin tone and shading of the reference image.
Draw only the character's two bare forearms as they lie inside the sleeves, from the elbow down to the wrist. Each one runs in a straight line toward its hand, is centered on the wrist and exactly as wide as the wrist there, and gets slightly wider toward the elbow. Give both long sides the same outline as the hands, and round off both ends. Exclude the hands, sleeves, torso and everything else.
Output one RGBA PNG named Forearm_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #21b Inside of wide sleeves, with #21 · `Sleeve_Inside_LR.png`

For the same sleeves. This is what shows inside each opening, behind the hand.

```text
Draw one hidden layer in the exact style, line weight and shading of the reference image.
Draw only the far inner side of the two sleeve openings: the lining that shows behind each hand, from one corner of the cuff to the other, darker than the outside of the sleeve and with an outline along its lower edge. Continue its upper part a little way up, where the front of the sleeve covers it. Exclude the outside of the sleeves, the hands, the forearms and everything else.
Output one RGBA PNG named Sleeve_Inside_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #21c Hand signs, one per file, with #21

Draw the signs for the character's right hand only. The editor mirrors them for the left one, and leans the hand with the thumb out so that the thumb points up. One side of a sign is enough, and signs you leave out cannot be picked in the editor. If one of the last six is missing and the camera sees it, the hand makes the closest one of the first five.

Attach a large picture of the character's own hand as well, so that the lines, the colors and the shading of the signs match it.

| Sign | File, palm side | File, back of the hand | Layer ID |
| --- | --- | --- | --- |
| A relaxed open hand with the fingers close together | `Hand_Palm.png` | `Hand_Palm_Back.png` | `palm`, `palmBack` |
| A closed fist with the thumb across the fingers | `Hand_Fist.png` | `Hand_Fist_Back.png` | `fist`, `fistBack` |
| The index finger stretched out, the others curled | `Hand_Point.png` | `Hand_Point_Back.png` | `point`, `pointBack` |
| The index and the middle finger stretched out as a V | `Hand_Peace.png` | `Hand_Peace_Back.png` | `peace`, `peaceBack` |
| A fist with the thumb stretched out sideways, at a right angle to the forearm | `Hand_Thumb.png` | `Hand_Thumb_Back.png` | `thumb`, `thumbBack` |
| OK: the tips of the thumb and the index finger touch and make a ring, the other three fingers stretched out | `Hand_OK.png` | `Hand_OK_Back.png` | `ok`, `okBack` |
| Three: the index, middle and ring finger stretched out, the thumb across the little finger | `Hand_Three.png` | `Hand_Three_Back.png` | `three`, `threeBack` |
| Four: all fingers but the thumb stretched out, the thumb folded across the palm | `Hand_Four.png` | `Hand_Four_Back.png` | `four`, `fourBack` |
| A fox: the index and the little finger stretched out as its ears, the tips of the thumb, the middle and the ring finger together as its nose | `Hand_Fox.png` | `Hand_Fox_Back.png` | `foxSign`, `foxSignBack` |
| A finger heart: the tips of the thumb and the index finger crossed, the others curled | `Hand_Heart.png` | `Hand_Heart_Back.png` | `fingerHeart`, `fingerHeartBack` |
| The paw of a cat: all fingers bent at their middle joints, the thumb next to them | `Hand_Paw.png` | `Hand_Paw_Back.png` | `catPaw`, `catPawBack` |

```text
Draw one new hand in the exact style, line weight, skin tone and shading of the reference image.
Draw only the character's anatomical RIGHT hand making this sign: [sign from the table]. Show it from [the palm side / the back of the hand]. It takes the place of the right hand in the original: keep the center and the width of the wrist, the direction of the forearm and the size of the hand, and let stretched fingers point away from the forearm. From the palm side the thumb is on the outer side, away from the body. From the back of the hand it is on the side of the body. Make sure that the hand has exactly five fingers. End the wrist with a smooth rounded cap that fits inside the sleeve. Exclude the original hand, the sleeve, the forearm and everything else.
Output one RGBA PNG named [file from the table]. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #22A Left arm with hand, default · `Arm_L.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only the character's anatomical LEFT arm, shoulder and sleeve. In a frontal unmirrored pose the shoulder is on the viewer's right. Follow that shoulder through any crossed pose. Include the entire attached hand and fingers. Do not make a separate hand layer. Restore the inner sleeve behind torso and skirt, continuing folds, trim and patterns. For detached sleeves finish the upper cuff as a closed ring. Retain a rounded shoulder overlap behind the torso. Finish the inner side of the upper arm with skin and its own outline up to the armpit, also where the torso covers it, because the arm will be raised to the side. Exclude torso, opposite arm and other garments.
Output one RGBA PNG named Arm_L.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #22B Left arm without hand, with #21 · `Arm_L.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only the character's anatomical LEFT arm, shoulder and sleeve. In a frontal unmirrored pose the shoulder is on the viewer's right. Follow that shoulder through any crossed pose. Exclude the visible hand and wrist assigned to #21. Complete the cuff and hidden forearm end for overlapping the separate wrist. Restore the inner sleeve behind torso and skirt, continuing folds, trim and patterns. For detached sleeves finish the upper cuff as a closed ring. Retain a rounded shoulder overlap behind the torso. Finish the inner side of the upper arm with skin and its own outline up to the armpit, also where the torso covers it, because the arm will be raised to the side. Exclude torso, opposite arm and other garments.
Output one RGBA PNG named Arm_L.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #23A Right arm with hand, default · `Arm_R.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only the character's anatomical RIGHT arm, shoulder and sleeve. In a frontal unmirrored pose the shoulder is on the viewer's left. Follow that shoulder through any crossed pose. Include the entire attached hand and fingers. Do not make a separate hand layer. Restore the inner sleeve behind torso and skirt, continuing folds, trim and patterns. For detached sleeves finish the upper cuff as a closed ring. Retain a rounded shoulder overlap behind the torso. Finish the inner side of the upper arm with skin and its own outline up to the armpit, also where the torso covers it, because the arm will be raised to the side. Exclude torso, opposite arm and other garments.
Output one RGBA PNG named Arm_R.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #23B Right arm without hand, with #21 · `Arm_R.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only the character's anatomical RIGHT arm, shoulder and sleeve. In a frontal unmirrored pose the shoulder is on the viewer's left. Follow that shoulder through any crossed pose. Exclude the visible hand and wrist assigned to #21. Complete the cuff and hidden forearm end for overlapping the separate wrist. Restore the inner sleeve behind torso and skirt, continuing folds, trim and patterns. For detached sleeves finish the upper cuff as a closed ring. Retain a rounded shoulder overlap behind the torso. Finish the inner side of the upper arm with skin and its own outline up to the armpit, also where the torso covers it, because the arm will be raised to the side. Exclude torso, opposite arm and other garments.
Output one RGBA PNG named Arm_R.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #24 Thighs and knees · `Leg_Thigh_LR.png`

```text
Perform a strict pixel-accurate layer extraction on the reference image—do NOT redraw, slim, or alter the leg contours, skin tone, or fabric details—extracting ONLY the character's left and right upper legs from the top of the thighs down to the rounded knees. Keep all visible thigh and knee pixels locked in exact original screen coordinates while keeping the exact original canvas size, aspect ratio, camera framing, and scale (do NOT zoom in, crop, or re-center the extracted part). Completely erase the skirt/lower garment, lower calves, footwear, torso, arms, tail, and all other elements. Perform minimal, seamless inpainting ONLY to extend the tops of both thighs smoothly upward by a short overlap margin with soft shadow (to tuck under the skirt or lower garment), and close the bottom of each knee into a smooth rounded joint curve. Zero creative alteration.
Output one RGBA PNG named Leg_Thigh_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #25 Lower legs and feet · `Leg_Calf_Sock_LR.png`

```text
Perform a strict pixel-accurate layer extraction on the reference image—do NOT redraw or alter the calf/ankle contours, skin, or fabric gradients—extracting ONLY the character's left and right lower legs from the knee down to the ankles/feet—including bare calves, socks, stockings, or lower pant legs (matching the reference, EXCLUDING the shoes/sandals and upper thighs)—as a standalone 2D Live2D asset. Keep all visible lower-leg pixels locked in exact original screen coordinates while keeping the exact original canvas size, aspect ratio, camera framing, and scale (do NOT zoom in, crop, or re-center the extracted part). Completely erase the upper thighs, skirt/upper garment, shoes/sandals, tail, and all other elements. Perform minimal, seamless inpainting ONLY to round off the upper knee edge smoothly for overlapping with the thigh joint, and cleanly close the lower ankles/toes where they tuck into the footwear. Zero creative alteration.
Output one RGBA PNG named Leg_Calf_Sock_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #26 Footwear · `Footwear_LR.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only the footwear, including straps, soles and trim. Remove legs, toes, skin and socks. Restore only concealed shoe surfaces needed behind the foot. For sandals with visible toes, keep the straps, footbed and sole together in this one layer and leave the area covered by the foot transparent.
Output one RGBA PNG named Footwear_LR.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #27 Tail, wings or cape, one per file · `Tail_Or_Wings.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only [one specified tail, wing pair or cape with its position]. Include attached ornaments unless assigned separately. Restore the hidden root and interrupted sections behind limbs and torso. Follow original fur direction, feathers or fabric. Keep intentional gaps between distinct shapes. Exclude all other back objects, body and hair. Use a unique filename per object.
Output one RGBA PNG named Tail_Or_Wings.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

### #28 Back hair · `Hair_Back.png`

```text
Extract one layer. Preserve visible lines, colors, texture and local shading. Reconstruct only the specified hidden areas.
Extract only rear hair behind the head, torso and arms, including wide curls behind sleeves. Preserve all outer silhouettes. Restore the hair mass hidden by the head and body with matching strand direction, inner shading and gradients. Keep intentional gaps between separated locks or ponytails. No head-shaped holes. Exclude bangs, cheek locks, forward chest locks, clothing, ears and accessories.
Output one RGBA PNG named Hair_Back.png. Keep the input canvas dimensions, scale and coordinates. No crop, zoom, recentering, mirroring or extra objects. Preserve edge antialiasing. Outside the requested artwork use alpha 0, with no stray pixels, added drop shadow, matte, border or checkerboard.
```

## 5. Assemble and import the PSD

The editor replaces artwork on the built-in 62-layer rig. Joints, warps and physics stay tuned for that character, so results are best with a similar front-facing pose and proportions. Use artwork you have the right to edit.

1. Compare every PNG with the original. If your image tool added padding around the canvas, crop the same padding from every PNG. Do not trim each part to its own edges, or it will lose its position. Undo any scaling using at least two matching points, such as the eye corners. Do not stretch parts to make them fit.
2. Build the PSD at **1750 × 2336 px** in an editor that saves layered PSD files, such as Photoshop, Clip Studio Paint, Photopea or GIMP. Other sizes are scaled to this canvas. A different aspect ratio is scaled by height and centered without stretching, and anything beyond the sides is cropped. Scale and move the whole set together so the character's midline sits near x = 875 and the face and joints match the built-in layout. A PSD exported from the built-in character works as a positioning guide. Delete its layers before you import yours. Arms that hang down bend at the shoulder when they are raised and stay attached to the torso. Arms that are raised or stretched out in your artwork do not bend there. The editor finds the elbows and wrists by itself. If an arm or a hand bends in the wrong place, open **Align layers** in the **Layer** tab and drag its orange dot.
3. Name each layer after its file, such as `Hair_Back` or `Hair_Back.png`, or after a layer ID, such as `back`. To add your own label, put `·`, `:` or `|` after the ID, as in `back · Back Hair`. Names like `back_hair` or `Ornament_Head_2` are skipped. Use each name once, and merge several items from #1, #17 or #27 into one layer per group. Layer order and folders do not matter, because the editor uses its own order.
4. `R` and `L` mean the character's own right and left. Files that fill both sides are split at x = 875. If a part crosses that line, separate it yourself and name the layers by ID, such as `irisR` and `irisL`.
5. Apply layer opacity, layer masks and effects to the pixels, and keep every layer in Normal blend mode. The importer reads the pixels of each layer and ignores its opacity and blend mode, so a Multiply shadow would look different. Hidden layers are imported too, so delete any you do not want. Clipping is automatic: the eye whites mask the irises and highlights, and the mouth interior masks the teeth and tongue.
6. Import the PSD as a new character. Parts you skipped, including the separate highlights when you use #10A, are not shown and are marked **Missing** in the **Layers & Parts** list. Layers of #21 to #21c that you skipped are not listed at all. If a required part is missing, the import message names it. Add it to the PSD and use **Update PSD** on the character.

`Hair_Ahoge` has no matching layer and is skipped. Merge the ahoge into `Hair_Bangs` or `Hair_Back`. Leave out `Hand_LR` if your arms come from #22A and #23A, or the character has every hand twice.

## 6. Check the result

- [ ] Every PNG has the same canvas size and lines up with the original at the eye corners, mouth corners, hair tips, fingertips and soles.
- [ ] No white fringes, stray pixels or ghosting appear on black and white backgrounds. Soft edges, blush and small highlights are intact.
- [ ] Hiding the eyebrows leaves no second pair. A closed eye shows no leftover eye white, iris, open lashes or highlight.
- [ ] The nose stays visible when every mouth layer is hidden. The mouth interior has no holes when the teeth and tongue are hidden.
- [ ] Moving slowly from closed to open to round mouth shows no double lines or missing frames.
- [ ] Head turns at 0°, ±15° and ±30° show no gaps between the side hair and front locks, at the ear bases or under the chin.
- [ ] Raising each arm to 90° and moving the tail reveals no open seams, duplicated fingers or holes in the clothing. The underside of the raised arm has an outline. The legs do not move, so check their overlaps in the still pose.
- [ ] With separate hands, turning each wrist to ±45° shows no gap at the sleeve. Every sign sits on the wrist, has five fingers and is as large as the other hands.

## License

This guide and its prompts are licensed under the GNU GPL v3.0, the same as the Mochi Live2D Studio source code. Artwork you create with them remains yours.
