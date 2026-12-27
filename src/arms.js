import { createBlend, makeSolid } from './arm-blend.js';
import { createJoints, readLimbs } from './arm-layers.js';
import { onlyA, PAD, toImage } from './arm-picture.js';
import { createArmpit } from './armpit.js';
import { cutAt } from './elbow.js';
import { createForearm, stamp } from './forearm.js';
import { createHands } from './hand-pictures.js';
import { leanOf } from './hand-pose.js';
import { LIMBS } from './hands.js';
import { createPainter } from './mesh.js';
import { ramp } from './motion.js';
import { remember } from './remember.js';
import { bendSkin, holdOf, layOutArm, layOutUpperArm, turnOf } from './shoulder.js';
import { layerMatrix, rad, turnedAbout } from './skeleton.js';
import { hangOf, lineOf } from './sleeve.js';

// Draws the arms. An arm that is straight only bends at its shoulder. One that also bends at its elbow, or whose sleeve hangs, is
// drawn in two pieces, and the one below the elbow can lie in front of the body.

// The sine of the angle at which a raised arm begins to uncover the armpit, and of the one at which it has done so.
const UNCOVERED = [0.03, 0.08];
// An arm that is raised by so many degrees points up. Turned any further, it would go over the head.
const MOST_RAISED = 90;
// A forearm comes in front of the body while its elbow bends by these degrees: whenever it bends inwards, and if it bends
// outwards while it begins to point up. It touches nothing there that is in front of the body, so nobody can see the change, and
// a hand next to the head is not lost in the hair. The upper arm stays behind.
const IN_FRONT = [14, 22];
const POINTS_UP = [100, 120];

// An arm that is straight: the skin around its shoulder, if it has one, and a picture of all that is stiff.
function createStraightArm({ side, limb: { part, texture, picture }, joint, holdOn, makeCanvas }) {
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

// The upper arm of an arm that bends at its elbow in one direction.
function createUpperArm({ side, limb: { picture }, joint, holdOn }, way) {
  const cut = remember((elbow) => {
    const { upperAt, shareAt } = cutAt(elbow, way);
    return { upper: onlyA(picture, upperAt), shareAt };
  });
  return remember((elbow, placed) => {
    const { upper, shareAt } = cut(elbow);
    return { upper, skin: layOutUpperArm(upper, holdOn(placed), placed, joint, side, shareAt) };
  });
}

function createArm({ letter, side, limbs, joint, jointsOf, hands, armpit, makeCanvas }) {
  const { id, part, picture } = limbs.arm,
    holdOn = remember((placed) => holdOf(picture, placed, joint, side)),
    parts = { side, limb: limbs.arm, joint, holdOn, makeCanvas },
    straight = createStraightArm(parts),
    upperArm = { 1: createUpperArm(parts, 1), [-1]: createUpperArm(parts, -1) },
    forearm = createForearm({ side, limbs, makeCanvas }, (state) => hands.lay(letter, state)),
    paint = createPainter(makeCanvas),
    [blendArm, blendFront, blendCover, blendAll] = Array.from({ length: 4 }, () => createBlend(makeCanvas)),
    // The outer side of the sleeve lies over the rest, unless somebody has changed that.
    usual = [...LIMBS, 'arm'].filter((name) => limbs[name]);

  // Draws a layer as its settings tell. Everything that belongs to an arm may be hidden without the rest.
  function show(c, name, layers, draw) {
    const patch = layers[limbs[name].id],
      opacity = patch?.opacity ?? 1;
    if (patch?.visible === false || opacity <= 0) return;
    c.save();
    c.globalAlpha *= opacity;
    draw(c);
    c.restore();
  }

  function drawStraight(c, { arm, joints, hand, shown }, { layers, order, placed, bend, soft }) {
    const { stiff, skin } = straight(placed, layers[id]?.opacity ?? 1),
      mesh = skin ? bend(skin) : null;
    const drawings = {
      arm(g) {
        stamp(g, stiff, arm, part, layers[id], { soft, isChanging: !!skin });
        if (mesh) paint(g, mesh, skin.upper, picture.left, picture.top);
      },
      hand: (g) => hands.lay(letter, { joints, hand, shown, layers, soft }).draw(g),
    };
    for (const name of order) {
      const limb = limbs[name];
      show(c, name, layers, drawings[name] ?? ((g) => stamp(g, limb.texture, arm, limb.part, layers[limb.id], { soft })));
    }
    return { mesh };
  }

  // An arm that is not solid would show through itself where its forearm lies in front. So it is one picture that is cut there.
  function cutSheer(c, drawUpper, mesh, fore) {
    const cover = blendCover(c, fore.reaches, (g) => {
      fore.draw(g);
      makeSolid(g);
    });
    const cut = (blend, places, mode, draw) => blend(c, places, (g) => {
      draw(g);
      g.globalCompositeOperation = mode;
      cover?.(g, 1);
    });
    const [behind, front] = [
      cut(blendArm, mesh?.vertices ?? [], 'destination-out', drawUpper),
      cut(blendFront, fore.reaches, 'destination-in', (g) => {
        drawUpper(g);
        fore.draw(g);
      }),
    ];
    return { drawBehind: (g) => behind?.(g, 1), drawFore: (g) => front?.(g, 1) };
  }

  function drawBent(c, pose, { layers, order, placed, bend, soft }) {
    const { degrees, joints, front } = pose,
      way = Math.sign(degrees) || 1,
      { upper, skin } = upperArm[way](joints.elbow, placed),
      mesh = skin ? bend(skin, { at: joints.at, degrees }) : null,
      pieces = forearm.lay({ ...pose, way, layers, soft }),
      opacity = layers[id]?.opacity ?? 1;
    const drawUpper = (g) => mesh && paint(g, mesh, upper.source, upper.left, upper.top),
      drawAll = (g, names, drawFore = pieces.arm.draw) =>
        names.forEach((name) => show(g, name, layers, name === 'arm' ? drawFore : pieces[name].draw)),
      result = { mesh, sleeve: pieces.arm.mesh };
    // A raised forearm is in front of the rest.
    if (front) {
      const { drawBehind, drawFore } =
        opacity === 1 ? { drawBehind: drawUpper } : cutSheer(c, drawUpper, mesh, pieces.arm);
      show(c, 'arm', layers, drawBehind);
      if (front === 1) return { ...result, drawFront: (g) => drawAll(g, order, drawFore) };
      // On the way there it is in both places, and as dense as before.
      const all = blendAll(c, order.flatMap((name) => pieces[name].reaches), (g) => drawAll(g, order, drawFore));
      all?.(c, (1 - front) / (1 - front * opacity));
      return { ...result, drawFront: (g) => all?.(g, front) };
    }
    if (opacity === 1) {
      show(c, 'arm', layers, drawUpper);
      drawAll(c, order);
      return result;
    }
    const at = order.indexOf('arm');
    drawAll(c, order.slice(0, at));
    show(c, 'arm', layers, (g) => blendArm(g, [...pieces.arm.reaches, ...(mesh?.vertices ?? [])], (sheet) => {
      drawUpper(sheet);
      pieces.arm.draw(sheet);
    })?.(g, 1));
    drawAll(c, order.slice(at + 1));
    return result;
  }

  return {
    signsOf: (layers) => hands.signsOf(letter, layers),
    /**
     * Where the joints of an arm are on the stage as long as it rests, in which direction its forearm is `painted`, and whether
     * it can only turn as a whole.
     */
    jointsOf(layers) {
      const { at, wrist, tip, painted, isWhole } = jointsOf(layers);
      return { shoulder: joint, elbow: at, wrist, hand: tip, painted, isWhole };
    },
    /**
     * Bends the elbow and the wrist by so many degrees, and tells where all bones of the arm are then.
     * @param {{ bend: number, wrist: number, sign: number }} pose
     * @param {{ swing: number, sleeve: number }} motion how far the sleeve is ahead of the forearm, and how much it hangs
     */
    pose(bones, { bend, wrist, sign }, layers, { swing, sleeve }) {
      // Nobody has to look for the joints of a straight arm that is only one picture.
      if (!bend && !limbs.hand) return { arm: bones[id], fore: bones[id], hand: bones[id], degrees: 0, front: 0 };
      const joints = jointsOf(layers),
        { at, isWhole, painted } = joints,
        raised = (-side * turnOf(bones[id], bones.chest, side).turn) / rad,
        // An arm that does not bend turns to where its hand would be, but no further than an arm can be raised.
        bent = isWhole ? Math.min(bend / 2, Math.max(0, MOST_RAISED - raised)) : bend,
        arm = isWhole && bend ? turnedAbout(bones[id], joint, -side * bent) : bones[id],
        fore = isWhole || !bend ? arm : turnedAbout(bones[id], at, -side * bend),
        turned = raised + bent,
        up = painted + turned,
        shown = hands.shownBy(sign, turned, up, layers),
        cloth = sleeve ? forearm.sleeve(joints) : null,
        hang = cloth && hangOf({ up, painted, swing }, cloth, sleeve);
      return {
        arm,
        fore,
        joints,
        degrees: isWhole ? 0 : -side * bend,
        hand: joints.wrist ? turnedAbout(fore, joints.wrist, -side * (wrist + leanOf(shown, up))) : fore,
        shown,
        front: isWhole ? 0 : ramp(Math.abs(bend), ...IN_FRONT) * (bend < 0 ? 1 : ramp(up, ...POINTS_UP)),
        hang,
        sleeveLine: () => cloth && lineOf(cloth, hang, fore),
      };
    },
    /**
     * Draws the arm in its pose. onTorso and onBody tell where a place of the torso is, without and with the settings of its
     * layer, and rankOf how far up a layer lies. soft draws the parts with points that change their shape.
     * @returns the meshes of the upper arm and of the sleeve, if there are any, and how to draw what is in front of the body
     */
    draw(c, pose, { chest, layers, rankOf, onTorso, onBody, soft }) {
      const { arm, degrees, front, hang } = pose,
        patch = layers[id],
        placed = layerMatrix(part, patch),
        opacity = patch?.visible === false ? 0 : patch?.opacity ?? 1,
        turn = turnOf(arm, chest, side),
        bend = (skin, elbow) => {
          const mesh = bendSkin(skin, joint, arm, turn, onTorso, elbow);
          return soft?.shape(id, mesh) ?? mesh;
        },
        order = [...usual].sort((a, b) => rankOf(limbs[a].id) - rankOf(limbs[b].id)),
        scene = { layers, order, placed, bend, soft };
      if (opacity > 0 && holdOn(placed)) armpit?.(c, layers.body, opacity * ramp(turn.raised, ...UNCOVERED), onBody);
      return degrees || hang || front ? drawBent(c, pose, scene) : drawStraight(c, pose, scene);
    },
  };
}

/**
 * @param {object} doc
 * @param {Record<string, CanvasImageSource>} textures
 * @param {(width: number, height: number) => HTMLCanvasElement} makeCanvas
 * @param {{ width: number, height: number, data: Uint8ClampedArray }} torso the picture of the torso
 */
export function createArms(doc, textures, makeCanvas, torso) {
  const { parts, pivots, armpits } = doc,
    sides = { R: -1, L: 1 },
    partOf = (id) => parts.find((part) => part.id === id),
    forBoth = (create) => Object.fromEntries(Object.entries(sides).map(([letter, side]) => [letter, create(letter, side)])),
    limbs = forBoth((letter) => readLimbs(letter, partOf, textures, makeCanvas)),
    jointsOf = forBoth((letter, side) => createJoints(limbs[letter], pivots['arm' + letter], side)),
    hands = createHands(doc, textures, limbs, jointsOf);
  const arms = forBoth((letter, side) =>
    createArm({
      letter,
      side,
      limbs: limbs[letter],
      joint: pivots['arm' + letter],
      jointsOf: jointsOf[letter],
      hands,
      armpit: createArmpit(armpits['arm' + letter], side, partOf('body'), torso, makeCanvas),
      makeCanvas,
    }));
  return { armR: arms.R, armL: arms.L };
}
