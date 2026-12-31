// A hand that moves by itself has layers of its own. A character may have all of them, some, or none.

// The signs that a hand can make, in the order of the numbers that a pose picks them with. 0 leaves the choice to the arm, and a
// number below 0 is the same sign, always seen from the back of the hand. New signs go to the end, so that old numbers keep their
// meaning. Each one is painted as the palm of the right hand and as the back of it, and the left hand shows them mirrored.
export const SIGNS = [
  'palm', 'fist', 'point', 'peace', 'thumb', 'ok', 'three', 'four', 'foxSign', 'fingerHeart', 'catPaw',
];
/** The first signs that the later ones look like. They take their place where nothing better is known. */
export const SIMILAR = { ok: 'palm', three: 'palm', four: 'palm', foxSign: 'point', fingerHeart: 'fist', catPaw: 'fist' };
/** Which sign a number stands for: its name, or undefined for 0, and whether it has to be the back. */
export const readSign = (sign) => ({ name: SIGNS[Math.abs(sign) - 1], isBack: sign < 0 });
const SIDES = ['R', 'L'];
// What an arm has besides its sleeve, from the back to the front.
export const LIMBS = ['cuff', 'fore', 'hand'];

const signLayers = new Set(SIGNS.flatMap((sign) => [sign, sign + 'Back']));
const limbLayers = new Set(LIMBS.flatMap((limb) => SIDES.map((side) => limb + side)));

/** Whether a layer is one of the signs that a hand can make. */
export const isSign = (id) => signLayers.has(id);
/** Which hand a sign is painted for. The right one is on the left side of the stage. */
export const sideOfSign = ({ x, width }, stageWidth) => (x + width / 2 < stageWidth / 2 ? 'R' : 'L');
// An arm that is bent like this shows its palm next to the body. A straight one would hold it out of the picture.
const [RAISED, BENT] = [10, 80];
/** What an arm does to show a sign: its palm on a raised hand, and its back on one that hangs down. */
export function poseOfSign(id, side) {
  const isBack = id.endsWith('Back'), name = isBack ? id.slice(0, -'Back'.length) : id;
  return { ['sign' + side]: SIGNS.indexOf(name) + 1, ...(isBack ? {} : { ['arm' + side]: RAISED, ['elbow' + side]: BENT }) };
}
/** Whether a character is complete without this layer. */
export const isOptional = (id) => signLayers.has(id) || limbLayers.has(id);
