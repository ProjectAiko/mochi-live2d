import { createArmpit } from './armpit.js';
import { onlyA, PAD, readPicture, SAMPLE, toCanvas, toImage } from './arm-picture.js';
import { cutAt, findElbow } from './elbow.js';
import { drawPicture } from './layer-picture.js';
import { createPainter } from './mesh.js';
import { ramp } from './motion.js';
import { bendSkin, holdOf, layOutArm, layOutUpperArm, turnOf } from './shoulder.js';
import { layerMatrix, point, pointBefore, rad, turnedAbout } from './skeleton.js';

// Draws the arms. An arm that is straight only bends at its shoulder. One that also bends at its elbow is drawn in two pieces.

// The sine of the angle at which a raised arm begins to uncover the armpit, and of the one at which it has done so.
const UNCOVERED = [0.03, 0.08];
// An arm that is raised by so many degrees points up. Turned any further, it would go over the head.
const MOST_RAISED = 90;

// Keeps what came of the last settings, as they mostly stay the same from one frame to the next.
function remember(work) {
  let known = null;
  return (...settings) => {
    const key = JSON.stringify(settings);
    if (known?.key !== key) known = { key, result: work(...settings) };
    return known.result;
  };
}

// An arm that is straight: the skin around its shoulder, if it has one, and a picture of all that is stiff.
function createStraightArm({ side, part, joint, texture, picture, holdOn, makeCanvas }) {
  const stiff = makeCanvas(part.width, part.height);
  return remember((placed, opacity) => {
    const skin = layOutArm(picture, holdOn(placed), placed, joint, side, opacity);
    if (!skin) return { stiff: texture };
    const g = stiff.getContext('2d');
    g.clearRect(0, 0, part.width, part.height);
    g.drawImage(texture, 0, 0);
    // Leaves out what the mesh shows.
    g.clearRect(0, 0, part.width, skin.seam - PAD);
    g.putImageData(toImage(skin.lower, g), -PAD, skin.seam - PAD);
    return { stiff, skin };
  });
}

// The two pieces of an arm that bends at its elbow in one direction.
function createBentArm({ side, joint, picture, holdOn, makeCanvas }, way) {
  const cut = remember((elbow) => {
    const { upperAt, foreAt, shareAt } = cutAt(elbow, way);
    return { upper: onlyA(picture, upperAt), fore: toCanvas(onlyA(picture, foreAt).source, makeCanvas), shareAt };
  });
  return remember((elbow, placed) => {
    const { upper, fore, shareAt } = cut(elbow);
    return { upper, fore, skin: layOutUpperArm(upper, holdOn(placed), placed, joint, side, shareAt) };
  });
}

// Puts together what can be seen through, or it would look denser wherever its pieces overlap. The places tell how far it
// reaches. It is as sharp as the canvas and ends where that does, as the settings of a layer can make an arm huge.
function createBlend(makeCanvas) {
  let sheet = null;
  return (c, opacity, places, draw) => {
    const { a, b, c: skew, d, e, f } = c.getTransform(),
      seen = places.map((place) => point([a, b, skew, d, e, f], ...place)),
      [[left, width], [top, height]] = [c.canvas.width, c.canvas.height].map((size, n) => {
        const all = seen.map((place) => place[n]),
          first = Math.floor(Math.max(0, Math.min(...all)));
        return [first, Math.ceil(Math.min(size, Math.max(...all))) - first];
      });
    if (!(width > 0 && height > 0)) return;
    if (!sheet || sheet.width < width || sheet.height < height)
      sheet = makeCanvas(Math.max(width, sheet?.width ?? 0), Math.max(height, sheet?.height ?? 0));
    const g = sheet.getContext('2d');
    g.clearRect(0, 0, sheet.width, sheet.height);
    g.save();
    g.setTransform(a, b, skew, d, e - left, f - top);
    draw(g);
    g.restore();
    c.save();
    c.resetTransform();
    c.globalAlpha *= opacity;
    c.drawImage(sheet, left, top);
    c.restore();
  };
}

function createArm({ id, side, part, joint, texture, armpit, makeCanvas }) {
  const picture = readPicture(part, texture, makeCanvas),
    holdOn = remember((placed) => holdOf(picture, placed, joint, side)),
    parts = { side, part, joint, texture, picture, holdOn, makeCanvas },
    straight = createStraightArm(parts),
    bent = { 1: createBentArm(parts, 1), [-1]: createBentArm(parts, -1) },
    paint = createPainter(makeCanvas),
    blend = createBlend(makeCanvas),
    // The shoulder is wherever the settings of the layer have put the picture, which may have been painted somewhere else.
    elbowAt = remember((chosen, placed) => findElbow(picture.samples, SAMPLE, pointBefore(placed, ...joint), chosen)),
    elbowOf = (patch) => elbowAt(patch?.elbow ?? null, layerMatrix(part, patch));
  // Draws a picture that is moved by nothing but the settings of its layer and a bone.
  const stamp = (c, sheet, bone, patch, left, top) => {
    c.save();
    c.transform(...bone);
    drawPicture(c, sheet, part, patch, left, top);
    c.restore();
  };

  function drawStraight(c, { arm, patch, placed, opacity, bend }) {
    const { stiff, skin } = straight(placed, opacity),
      mesh = skin ? bend(skin) : null;
    c.save();
    c.globalAlpha *= opacity;
    stamp(c, stiff, arm, patch);
    if (mesh) paint(c, mesh, skin.upper, picture.left, picture.top);
    c.restore();
    return mesh;
  }

  function drawBent(c, { fore, degrees, patch, placed, opacity, bend, elbow }) {
    const { upper, fore: sheet, skin } = bent[Math.sign(degrees)](elbow, placed),
      mesh = skin ? bend(skin, { at: point(placed, ...elbow.at), degrees }) : null;
    // A raised forearm is in front of the rest.
    const draw = (g) => {
      if (mesh) paint(g, mesh, upper.source, upper.left, upper.top);
      stamp(g, sheet, fore, patch, picture.left, picture.top);
    };
    if (opacity === 1) draw(c);
    else {
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([s, t]) =>
        point(fore, ...point(placed, picture.left + s * sheet.width, picture.top + t * sheet.height)));
      blend(c, opacity, [...corners, ...(mesh?.vertices ?? [])], draw);
    }
    return mesh;
  }

  return {
    /** Where the joints of the picture are on the stage as long as the arm rests, and whether it can only turn as a whole. */
    jointsOf(patch) {
      const { at, hand, isWhole } = elbowOf(patch),
        placed = layerMatrix(part, patch);
      return { shoulder: joint, elbow: point(placed, ...at), hand: point(placed, ...hand), isWhole };
    },
    /** Bends the elbow by so many degrees, and tells where both bones of the arm are then. */
    pose(bones, bend, patch) {
      const arm = bones[id];
      if (!bend) return { arm, fore: arm, degrees: 0 };
      const { at, isWhole } = elbowOf(patch),
        degrees = -side * bend;
      if (!isWhole) return { arm, fore: turnedAbout(arm, point(layerMatrix(part, patch), ...at), degrees), degrees };
      // An arm that does not bend turns to where its hand would be, but no further than an arm can be raised.
      const raised = (-side * turnOf(arm, bones.chest, side).turn) / rad,
        whole = turnedAbout(arm, joint, -side * Math.min(bend / 2, Math.max(0, MOST_RAISED - raised)));
      return { arm: whole, fore: whole, degrees: 0 };
    },
    /**
     * Draws the arm in its pose. onTorso and onBody tell where a place of the torso is, without and with the settings of its
     * layer.
     * @returns the mesh of the part that bends, if there is one
     */
    draw(c, { arm, fore, degrees }, { chest, layers, onTorso, onBody }) {
      const patch = layers[id],
        opacity = patch?.opacity ?? 1;
      if (patch?.visible === false || opacity <= 0) return null;
      const placed = layerMatrix(part, patch),
        turn = turnOf(arm, chest, side),
        bend = (skin, elbow) => bendSkin(skin, joint, arm, turn, onTorso, elbow);
      if (holdOn(placed)) armpit?.(c, layers.body, opacity * ramp(turn.raised, ...UNCOVERED), onBody);
      return degrees
        ? drawBent(c, { fore, degrees, patch, placed, opacity, bend, elbow: elbowOf(patch) })
        : drawStraight(c, { arm, patch, placed, opacity, bend });
    },
  };
}

/**
 * @param {object} doc
 * @param {Record<string, CanvasImageSource>} textures
 * @param {(width: number, height: number) => HTMLCanvasElement} makeCanvas
 * @param {{ width: number, height: number, data: Uint8ClampedArray }} torso the picture of the torso
 */
export function createArms({ parts, pivots, armpits }, textures, makeCanvas, torso) {
  const partOf = (id) => parts.find((part) => part.id === id);
  const create = (id, side) =>
    createArm({
      id,
      side,
      part: partOf(id),
      joint: pivots[id],
      texture: textures[id],
      armpit: createArmpit(armpits[id], side, partOf('body'), torso, makeCanvas),
      makeCanvas,
    });
  return { armR: create('armR', -1), armL: create('armL', 1) };
}
