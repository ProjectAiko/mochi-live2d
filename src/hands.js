// A hand that moves by itself has layers of its own. A character may have all of them, some, or none.

// The signs that a hand can make, in the order of the numbers that a pose picks them with. 0 leaves the choice to the arm. Each
// one is painted as the palm of the right hand and as the back of it, and the left hand shows them mirrored.
export const SIGNS = ['palm', 'fist', 'point', 'peace', 'thumb'];
const SIDES = ['R', 'L'];
// What an arm has besides its sleeve, from the back to the front.
export const LIMBS = ['cuff', 'fore', 'hand'];

const signLayers = new Set(SIGNS.flatMap((sign) => [sign, sign + 'Back']));
const limbLayers = new Set(LIMBS.flatMap((limb) => SIDES.map((side) => limb + side)));

/** Whether a layer is one of the signs that a hand can make. */
export const isSign = (id) => signLayers.has(id);
/** Which hand a sign is painted for. The right one is on the left side of the stage. */
export const sideOfSign = ({ x, width }, stageWidth) => (x + width / 2 < stageWidth / 2 ? 'R' : 'L');
/** Whether a character is complete without this layer. */
export const isOptional = (id) => signLayers.has(id) || limbLayers.has(id);
