import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import {
  apart, createStage, doc, offFrom, partOf, render, showing, shown, sides, still, textures, withArms,
} from './arm-stage.js';
import { createJoints, readLimbs } from '../src/arm-layers.js';
import { onlyA, readPicture, SAMPLE } from '../src/arm-picture.js';
import { cutAt, findElbow } from '../src/elbow.js';
import { neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import { layerMatrix, point, pointBefore, turnedAbout } from '../src/skeleton.js';

const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);
const degreesOf = ([x, y]) => (Math.atan2(y, x) * 180) / Math.PI;
// How far one direction is from another one.
const between = (from, to) => ((degreesOf(to) - degreesOf(from) + 540) % 360) - 180;

const ids = Object.keys(sides);
const poseOf = (id, arm, elbow) => ({ [id]: arm, ['elbow' + id.at(-1)]: elbow });
// These parts of the stage have room for one arm in any pose.
const stages = { armR: createStage([0, 50, 1150, 1300]), armL: createStage([600, 50, 1150, 1300]) };
const frame = (id, arm, elbow, options, patch, stage = stages[id]) =>
  stage(poseOf(id, arm, elbow), showing([id], { [id]: patch }), options);
// Reading a picture takes most of the time. Where only the bones or the mesh count, nobody has to see it.
const unseen = createStage([0, 0, 8, 8]);
/** Where the upper arm and the forearm are, and where they meet. */
function bonesOf(id, arm, elbow, { draw = render } = {}, patch) {
  const { matrices, meshes } = frame(id, arm, elbow, { draw }, patch, unseen),
    joints = draw.jointsOf(id, showing([id], { [id]: patch })),
    [upper, fore] = [matrices[id], matrices['fore' + id.at(-1)]];
  return { ...joints, upper, fore, mesh: meshes[id], center: point(upper, ...joints.elbow) };
}

// Describes places as seen from the joint of an arm, by how far outwards and how far down they are.
const placeOf = (id, [out, down]) => [doc.pivots[id][0] + sides[id] * out, doc.pivots[id][1] + down];
// The colours of these arms tell which place of the picture they show: red how far down it is, and green how far outwards.
const TALL = 860;
const colorAt = (id, [x, y]) => [(y - 420) * (255 / TALL), (sides[id] * (x - doc.pivots[id][0]) + 110) * (255 / 480)];
const coded = (line, thickness) =>
  withArms(line, (g, [x, y, width, height], id) => {
    const image = g.getImageData(0, 0, width, height),
      { data } = image;
    for (let i = 0; i < data.length; i += 4)
      if (data[i + 3]) data.set(colorAt(id, [x + ((i / 4) % width) + 0.5, y + Math.floor(i / 4 / width) + 0.5]), i);
    g.resetTransform();
    g.putImageData(image, 0, 0);
  }, { thickness, height: TALL });

// A place of a limb that is so far along its line, and so far beside it.
function placeOn(line, far, beside = 0) {
  let i = 0;
  while (i < line.length - 2 && far > apart(line[i], line[i + 1])) far -= apart(line[i], line[++i]);
  const [[x, y], [u, v]] = [line[i], line[i + 1]],
    length = apart(line[i], line[i + 1]),
    [dx, dy] = [(u - x) / length, (v - y) / length];
  return [x + far * dx - beside * dy, y + far * dy + beside * dx];
}
const lengthOf = (line) => line.slice(1).reduce((sum, to, i) => sum + apart(line[i], to), 0);
// Places all over a limb, except around its elbow and its shoulder. isEdge tells where its forearm is not all there.
function placesOn(line, thickness, elbow) {
  const steps = Array.from({ length: Math.floor(lengthOf(line) / 12) }, (_, i) => i * 12),
    corner = steps.reduce((best, far) => (apart(placeOn(line, far), elbow) < apart(placeOn(line, best), elbow) ? far : best), 0),
    wide = thickness / 2 - 6;
  const across = (all) => all.flatMap((far) => [-1, -0.4, 0.3, 1].map((share) => placeOn(line, far, share * wide)));
  return {
    above: across(steps.filter((far) => far > 90 && far < corner - 0.8 * thickness)),
    below: across(steps.filter((far) => far > corner + 0.8 * thickness)),
    isEdge: (place) => Math.abs(offFrom(line, place) - thickness / 2) < 4 || apart(place, elbow) < 0.8 * thickness,
  };
}

// Checks that an arm shows all of these places of its picture where its bones have put them.
function checkArm(id, at, { upper, fore }, { above, below, isEdge }, text, placed = [1, 0, 0, 1, 0, 0]) {
  const check = (there, places) => {
    const [red, green, , alpha] = at(...there.map(Math.floor)),
      isRight = places.some((place) => {
        const [down, out] = colorAt(id, place);
        return alpha === 255 && Math.abs(red - down) < 2.5 && Math.abs(green - out) < 3;
      });
    assert.ok(isRight, `${text} shows ${[red, green, alpha]} instead of ${places.join(' or ')}`);
  };
  for (const place of below) check(point(fore, ...point(placed, ...place)), [place]);
  for (const place of above) {
    const there = point(upper, ...point(placed, ...place)),
      inFront = pointBefore(placed, ...pointBefore(fore, ...there));
    // Nothing but the forearm may be in front of the upper arm.
    if (!isEdge(inFront)) check(there, [place, inFront]);
  }
}

const straight = [[-6, -8], [20, 300], [30, 620]];
const shapes = {
  'a thin arm': [straight, 34],
  'an arm with a sleeve': [straight, 70],
  'a wide sleeve': [straight, 130],
  'a short arm': [[[-6, -8], [40, 260]], 60],
  'an arm that stands off': [[[-6, -8], [200, 560]], 70],
  'an arm that is stretched out': [[[-20, 5], [330, 5]], 50],
  'an arm on the hip': [[[-6, -8], [120, 200], [10, 380]], 60],
  'an arm that is a little bent': [[[-6, -8], [80, 270], [40, 590]], 50],
  'a forearm that points outwards': [[[-6, -8], [20, 280], [200, 480]], 60],
};
const elbows = [-60, -25, 25, 60, 95, 130];
function* bentArms(names = Object.keys(shapes)) {
  for (const name of names) {
    const [line, thickness] = shapes[name],
      { draw } = coded(line, thickness);
    for (const id of ids) yield { name, id, draw, thickness, line: line.map((place) => placeOf(id, place)) };
  }
}

test('A bent arm has no hole at its elbow, and both of its parts are whole, with the forearm in front', () => {
  for (const { name, id, draw, thickness, line } of bentArms())
    for (const elbow of elbows)
      for (const arm of [0, 50]) {
        const { at } = frame(id, arm, elbow, { draw }),
          { upper, fore, center, elbow: joint } = bonesOf(id, arm, elbow, { draw }),
          places = placesOn(line, thickness, joint),
          text = `${name}, ${id} ${arm} and ${elbow}`,
          look = (place) => at(...place.map(Math.floor));
        for (let far = 0; far <= thickness / 2 - 8; far += 2)
          for (let degree = 0; degree < 360; degree += 10) {
            const angle = (degree * Math.PI) / 180,
              alpha = look([center[0] + far * Math.cos(angle), center[1] + far * Math.sin(angle)])[3];
            assert.ok(alpha > 245, `${text} has a hole ${far} pixels from its elbow, at ${degree} degrees: ${alpha}`);
          }
        // Between the shoulder and the elbow of a short arm, there is nothing that would stay stiff.
        assert.ok(places.below.length > 3 && (places.above.length > 3 || name === 'a short arm'), text);
        checkArm(id, at, { upper, fore }, places, text);
      }
});

test('The outline of a sleeve goes around the outer side of its elbow, about as far away as before', () => {
  for (const thickness of [34, 70, 130])
    for (const id of ids) {
      // a dark line around something light
      const { draw } = withArms(straight, (g) => {
        g.beginPath();
        Object.assign(g, { strokeStyle: '#fee', lineWidth: thickness - 8 });
        for (const place of straight) g.lineTo(...placeOf(id, place));
        g.stroke();
      }, { thickness, height: TALL });
      for (const elbow of elbows) {
        const { at } = frame(id, 10, elbow, { draw }),
          { center, fore, hand } = bonesOf(id, 10, elbow, { draw }),
          // Half of the way around the elbow, from next to the upper arm to next to the forearm.
          end = degreesOf([point(fore, ...hand)[0] - center[0], point(fore, ...hand)[1] - center[1]]),
          way = Math.sign(-sides[id] * elbow),
          half = thickness / 2;
        for (let degree = 50; degree < 130 + Math.abs(elbow); degree += 5) {
          const angle = ((end - way * degree) * Math.PI) / 180,
            seen = (far) => at(Math.floor(center[0] + far * Math.cos(angle)), Math.floor(center[1] + far * Math.sin(angle))),
            text = `${thickness}, ${id} ${elbow} at ${degree}`;
          let far = 0;
          while (seen(far)[3] > 127 && far < 200) far += 0.5;
          assert.ok(far > half - 6 && far < 1.45 * half + 5, `${text}: the edge is ${far} pixels away`);
          assert.ok(Math.min(...[1, 2, 3, 4].map((n) => seen(far - n)[1])) < 150, `${text} has no line`);
        }
      }
    }
});

// How far two pictures are apart. The colour of a pixel that is nearly clear does not matter much.
function differences(picture, other) {
  const seen = (data, i) => (data[i] * (i % 4 === 3 ? 255 : data[i | 3])) / 255;
  let [most, sum, many] = [0, 0, 0];
  for (let i = 0; i < picture.length; i++) {
    const off = Math.abs(seen(picture, i) - seen(other, i));
    most = Math.max(most, off);
    sum += off;
    if (off > 8) many++;
  }
  return { most, sum, many };
}
const sumOf = (data) => data.reduce((all, value) => all + value);

test('The forearm turns as far as it is told, while the upper arm and the shoulder stay', () => {
  for (const id of ids)
    for (const arm of [0, 45, 90])
      for (const patch of [undefined, { x: 6, y: -14, rotation: 4 }]) {
        const usual = bonesOf(id, arm, 0, {}, patch),
          placed = layerMatrix(partOf(id), patch);
        assert.deepEqual(usual.fore, usual.upper);
        for (const elbow of elbows) {
          const { upper, fore, center, elbow: joint, mesh } = bonesOf(id, arm, elbow, {}, patch),
            text = `${id} ${arm} and ${elbow}`;
          assert.deepEqual(upper, usual.upper, text);
          near(between(upper, fore), -sides[id] * elbow, 1e-6, text);
          near(Math.hypot(fore[0], fore[1]), 1, 1e-6, `${text} changes its size`);
          near(apart(point(fore, ...joint), center), 0, 1e-6, `${text} comes apart at the elbow`);
          // the shoulder and most of the way to the elbow
          for (const seen of [[0, 0], [10, 30], [25, 60], [50, 130], [40, 190]]) {
            const place = placeOf(id, seen),
              wanted = seen[1] < 70 ? shown(usual.mesh, ...place) : point(upper, ...point(placed, ...place));
            // The lines of a mesh around the shoulder may lie somewhere else.
            assert.ok(apart(shown(mesh, ...place), wanted) < (seen[1] < 70 ? 0.6 : 1e-6), `${text} moves ${place}`);
          }
        }
      }
});

test('A forearm goes along with the rest of the body', () => {
  // The arms get a little narrower when the body turns.
  for (const [stance, slack] of [[{ lean: 10, breath: 1, shrugR: 1, shrugL: 0.5 }, 1e-6], [{ yaw: 30 }, 12]])
    for (const id of ids) {
      const turned = (elbow) => unseen({ ...stance, ...poseOf(id, 30, elbow) }, showing([id])).matrices,
        { elbow: joint, hand } = render.jointsOf(id, showing([id])),
        [usual, now] = [turned(0), turned(70)],
        fore = 'fore' + id.at(-1),
        lengthIn = (matrix) => apart(point(matrix, ...hand), point(matrix, ...joint));
      assert.deepEqual(now[id], usual[id]);
      assert.deepEqual(usual[fore], usual[id]);
      near(apart(point(now[fore], ...joint), point(usual[id], ...joint)), 0, 1e-9, id);
      near(lengthIn(now[fore]), lengthIn(usual[id]), slack, id);
      near(between(usual[fore], now[fore]), -sides[id] * 70, slack, id);
      // The other arm does not care.
      const other = ids.find((one) => one !== id);
      for (const bone of [other, 'fore' + other.at(-1), 'chest']) assert.deepEqual(now[bone], usual[bone], bone);
    }
});

test('Nothing jumps when an elbow begins to bend', () => {
  for (const id of ids) {
    const at = (arm, elbow) => frame(id, arm, elbow).data.slice();
    for (const bend of [-0.0005, 0.0005]) {
      // Both pieces have the soft edge of the outline where they overlap, so a few of its pixels are a little denser.
      const { most, many } = differences(at(0, bend), at(0, 0));
      assert.ok(most <= 72 && many < 160, `${id} ${bend} differs by ${most}, and ${many} times by more than 8`);
      // The mesh shows more of the arm then, which makes the picture a little softer when it is turned.
      const usual = at(45, 0),
        { sum } = differences(at(45, bend), usual);
      assert.ok(sum < 0.01 * sumOf(usual), `${id} ${bend} differs by ${sum}`);
    }
  }
});

test('An arm tells in which direction its forearm is painted, wherever the layer of its hand is', () => {
  for (const id of ids) {
    const FURTHER = 60,
      [{ painted: rest, elbow, wrist }, { painted: moved }] = [{}, { x: sides[id] * FURTHER, y: 0 }].map(
        (patch) => render.jointsOf(id, { ['hand' + id.at(-1)]: patch }));
    near(rest, 35, 3, id);
    // The forearm points from the elbow to the wrist, and the wrist has moved along with the layer.
    const wanted = Math.atan2(sides[id] * (wrist[0] - elbow[0]) + FURTHER, wrist[1] - elbow[1]) * 180 / Math.PI;
    near(moved, wanted, 0.5, `${id} from ${rest}`);
    assert.ok(moved > rest + 5, `${id} from ${rest} to ${moved}`);
  }
});

test('An arm that is see-through is as dense at its elbow as everywhere else', () => {
  const imported = withArms(straight, () => {}, { height: TALL, thickness: 70 }).draw;
  for (const [name, draw] of [['an imported arm', imported], ['Aiko', render]])
    for (const id of ids)
      for (const opacity of [0.5, 0.9])
        // Not on the way to the front, where the soft edge of the outline is there twice.
        for (const elbow of [-40, 0.01, 30, 110]) {
          const { data } = frame(id, 30, elbow, { draw }, { opacity }),
            [clear, solid] = [data.slice(), frame(id, 30, elbow, { draw }).data],
            text = `${name}, ${id} ${elbow}, ${opacity}`;
          let most = 0;
          for (let i = 3; i < solid.length; i += 4) most = Math.max(most, Math.abs(clear[i] - opacity * solid[i]));
          assert.ok(most <= 6, `${text} is off by ${most}`);
        }
});

test('An arm that is see-through is as sharp as any other one, however close the camera is', () => {
  // The camera looks at the elbow and may cut off some of the arm.
  const shoot = (id, pose, patch, { zoom, turn = 0, size = 700 }) => {
    const c = createCanvas(size, size).getContext('2d'),
      [x, y] = render.jointsOf(id, showing([id])).elbow;
    c.translate(size / 2, size / 2);
    c.rotate(turn);
    c.scale(zoom, zoom);
    c.translate(-x, -y);
    render(c, { ...neutral, ...pose }, still, showing([id], { [id]: patch }));
    return c.getImageData(0, 0, size, size).data;
  };
  for (const id of ids)
    for (const camera of [{ zoom: 3 }, { zoom: 0.4 }, { zoom: 1.7, turn: 0.3 }, { zoom: 1, size: 90 }])
      for (const elbow of [-40, 70]) {
        const pose = poseOf(id, 20, elbow),
          [clear, solid] = [{ opacity: 0.6 }, undefined].map((patch) => shoot(id, pose, patch, camera)),
          text = `${id} ${elbow} ${JSON.stringify(camera)}`;
        let most = 0;
        for (let i = 3; i < solid.length; i += 4) most = Math.max(most, Math.abs(clear[i] - 0.6 * solid[i]));
        assert.ok(solid.some(Boolean) && most <= 2, `${text} is off by ${most}`);
      }
});

test('An arm that is see-through needs no more room than the canvas has, or none at all outside of it', () => {
  const sizes = [],
    makeCanvas = (width, height) => {
      sizes.push([width, height]);
      return createCanvas(width, height);
    },
    draw = createRenderer(doc, textures, makeCanvas),
    huge = { x: 0, y: 0, scale: 2.5, opacity: 0.5 };
  const shoot = ([width, height], zoom, [left, top], pose) => {
    const c = createCanvas(width, height).getContext('2d');
    c.scale(zoom, zoom);
    c.translate(-left, -top);
    draw(c, { ...neutral, ...pose }, still, showing(ids, { armR: huge, armL: huge }));
    return c.getImageData(0, 0, width, height).data;
  };
  const pose = { ...poseOf('armR', 30, 60), ...poseOf('armL', 30, 60) };
  // Whatever the pictures and the meshes of the arms take is there from the first frame on. No canvas can be empty.
  assert.ok(!shoot([400, 300], 1, [9000, 9000], pose).some(Boolean));
  assert.ok(sizes.every(([width, height]) => width > 0 && height > 0), JSON.stringify(sizes));
  shoot([400, 300], 4, [600, 700], pose);
  sizes.length = 0;
  assert.ok(shoot([500, 200], 4, [600, 700], pose).some(Boolean));
  assert.ok(sizes.length && sizes.every(([width, height]) => width <= 500 && height <= 300), JSON.stringify(sizes));
  sizes.length = 0;
  assert.ok(!shoot([500, 200], 1, [9000, 9000], pose).some(Boolean));
  assert.deepEqual(sizes, []);
});

test('The settings of its layer move an arm before its elbow bends', () => {
  const moves = [
    { x: -12, y: 9 }, { x: 0, y: 60 }, { rotation: 8 }, { rotation: -8, x: 10 }, { scale: 1.15, y: 60 }, { scale: 0.85, y: -50 },
  ];
  const [line, thickness] = shapes['an arm with a sleeve'],
    { draw, part } = coded(line, thickness);
  for (const id of ids)
    for (const move of moves)
      for (const elbow of [-50, 50, 110]) {
        const patch = { x: 0, y: 0, ...move },
          placed = layerMatrix(part, patch),
          { upper, fore, elbow: joint } = bonesOf(id, 20, elbow, { draw }, patch),
          { at } = frame(id, 20, elbow, { draw }, patch),
          places = placesOn(line.map((place) => placeOf(id, place)), thickness, pointBefore(placed, ...joint)),
          text = `${id} ${JSON.stringify(move)} ${elbow}`;
        near(between(upper, fore), -sides[id] * elbow, 1e-6, text);
        checkArm(id, at, { upper, fore }, places, text, placed);
      }
});

test('An arm that is painted somewhere else bends like any other one once its layer has put it in its place', () => {
  // Every sixth pixel of a picture is looked at, so the arm has to be moved by as many.
  for (const [out, down] of [[90, 60], [-120, -48], [0, 114]])
    for (const name of ['an arm with a sleeve', 'an arm on the hip']) {
      const [line, thickness] = shapes[name],
        moved = line.map(([x, y]) => [x + out, y + down]),
        [usual, elsewhere] = [line, moved].map((places) => withArms(places, () => {}, { thickness, height: 1000 }).draw);
      for (const id of ids) {
        const patch = { x: -sides[id] * out, y: -down },
          text = `${name}, ${id} painted ${out}, ${down} away`,
          [wanted, joints] = [usual.jointsOf(id, showing([id])), elsewhere.jointsOf(id, showing([id], { [id]: patch }))];
        for (const joint of ['elbow', 'hand']) near(apart(joints[joint], wanted[joint]), 0, 1e-9, `${text}: the ${joint}`);
        assert.equal(joints.isWhole, false, text);
        // The lines of the mesh around the shoulder may lie somewhere else.
        const picture = frame(id, 20, 70, { draw: usual }).data.slice(),
          { sum } = differences(frame(id, 20, 70, { draw: elsewhere }, patch).data, picture);
        assert.ok(sum < 0.001 * sumOf(picture), `${text} differs by ${sum}`);
      }
    }
});

test('An elbow that somebody has chosen stays in its place of the picture, and one that is found hardly moves in it', () => {
  const steps = [
    (i) => ({ x: i, y: 0 }),
    (i) => ({ x: 0, y: i }),
    (i) => ({ x: 0, y: 0, rotation: i / 4 }),
  ];
  const arms = Object.entries(shapes).map(([name, [line, thickness]]) => {
    const { draw, part } = withArms(line, () => {}, { thickness, height: TALL });
    return [name, draw, () => part];
  });
  for (const [name, draw, part] of [['Aiko', render, partOf], ...arms])
    for (const id of ids) {
      // Where the joints are in the picture.
      const joints = (patch) => {
        const { elbow, isWhole } = draw.jointsOf(id, showing([id], { [id]: patch }));
        return { elbow: pointBefore(layerMatrix(part(id), patch), ...elbow), isWhole };
      };
      const chosen = joints(steps[0](0)).elbow.map((value) => Math.round(value) + 7);
      for (const step of [...steps, (i) => ({ x: 0, y: 0, scale: 1 + i / 50 })])
        for (const i of [-20, 9, 20])
          near(apart(joints({ ...step(i), elbow: chosen }).elbow, chosen), 0, 1e-9, `${name}, ${id} ${JSON.stringify(step(i))}`);
      for (const step of steps) {
        let last = joints(step(-20));
        for (let i = -19; i <= 20; i++) {
          const text = `${name}, ${id} ${JSON.stringify(step(i))}`,
            now = joints(step(i));
          near(apart(now.elbow, last.elbow), 0, 6, text);
          assert.equal(now.isWhole, false, text);
          last = now;
        }
      }
    }
});

test('An arm whose hand is back at its shoulder turns to where that hand would be instead', () => {
  const others = {
    'a waving arm': [[-10, 5], [85, 175], [135, 40], [125, -120]],
    'a hand in front of the chest': [[-6, -8], [60, 300], [-90, 180]],
    'a hand in front of the belly': [[-6, -8], [60, 300], [-90, 250]],
    'a hand at the shoulder': [[-6, -8], [60, 300], [140, 100]],
  };
  for (const [name, line] of Object.entries(others)) {
    const { draw } = withArms(line, () => {}, { height: TALL });
    for (const id of ids)
      for (const [arm, elbow, whole] of [[30, -40, 10], [60, 130, 90], [90, 40, 90]]) {
        const text = `${name}, ${id} ${arm} and ${elbow}`,
          { upper, fore, isWhole } = bonesOf(id, arm, elbow, { draw });
        assert.equal(isWhole, true, text);
        assert.deepEqual(upper, fore, text);
        near(between(bonesOf(id, 0, 0, { draw }).upper, upper), -sides[id] * whole, 0.01, text);
        const wanted = frame(id, whole, 0, { draw }).data.slice(),
          { sum } = differences(frame(id, arm, elbow, { draw }).data, wanted);
        assert.ok(sum < 0.01 * sumOf(wanted), `${text} differs by ${sum}`);
      }
  }
});

test('A forearm turns about its elbow, even if the rest of the arm is not in its picture', () => {
  // The upper arm may be under a cape that belongs to the torso.
  const { draw } = withArms([[25, 350], [30, 620]], () => {}, { height: TALL });
  for (const id of ids)
    for (const elbow of [-50, 60]) {
      const { fore, elbow: joint, mesh } = bonesOf(id, 20, elbow, { draw }),
        { at } = frame(id, 20, elbow, { draw });
      assert.equal(mesh, undefined);
      // It has its elbow where a whole arm of this length has it.
      near(apart(joint, placeOf(id, [18, 0.405 * 640])), 0, 12, `${id} ${elbow}`);
      for (const down of [360, 480, 600])
        assert.equal(at(...point(fore, ...placeOf(id, [27, down])).map(Math.floor))[3], 255, `${id} ${elbow} at ${down}`);
    }
});

test('An arm bends where somebody has put its elbow, and the next arm where it was found', () => {
  const folded = [[-6, -8], [60, 300], [-90, 180]];
  const arms = [['a straight arm', straight, [24, 420]], ['a hand in front of the chest', folded, [60, 300]]];
  for (const [name, line, chosen] of arms) {
    const { draw, part } = withArms(line, () => {}, { height: TALL });
    for (const id of ids)
      for (const patch of [{ x: 0, y: 0 }, { x: 20, y: -10, scale: 1.1, rotation: -5 }]) {
        const elbow = placeOf(id, chosen).map(Math.round),
          other = ids.find((one) => one !== id),
          layers = showing(ids, { [id]: { ...patch, elbow } }),
          { matrices } = unseen({ [id]: 20, elbowR: 60, elbowL: 60 }, layers, { draw }),
          joints = draw.jointsOf(id, layers),
          wanted = turnedAbout(matrices[id], point(layerMatrix(part, patch), ...elbow), -sides[id] * 60);
        assert.equal(joints.isWhole, false, name);
        near(apart(joints.elbow, point(layerMatrix(part, patch), ...elbow)), 0, 1e-9, name);
        matrices['fore' + id.at(-1)].forEach((value, n) => near(value, wanted[n], 1e-6, name));
        assert.deepEqual(draw.jointsOf(other, layers), draw.jointsOf(other, showing(ids)), name);
      }
  }
});

test('An arm looks the same, however it was bent before', () => {
  const fresh = () => withArms(straight, () => {}, { height: TALL }).draw,
    moved = placeOf('armR', [22, 380]).map(Math.round),
    { draw } = { draw: fresh() };
  // how the elbow bends, and where somebody has put it
  const looks = [[0], [70], [-50], [70, moved], [0, moved], [70], [-50, moved], [-50]];
  for (const [i, [elbow, at]] of looks.entries()) {
    const patch = { x: 0, y: 0, ...(at && { elbow: at }) },
      wanted = frame('armR', 25, elbow, { draw: fresh() }, patch).data.slice();
    assert.equal(differences(frame('armR', 25, elbow, { draw }, patch).data, wanted).most, 0, `${elbow} as number ${i}`);
  }
});

test('Both arms bend in the same way', () => {
  const [line, thickness] = shapes['a wide sleeve'],
    { draw } = withArms(line, () => {}, { thickness, height: TALL }),
    middle = doc.pivots.armR[0] + doc.pivots.armL[0];
  for (const elbow of elbows) {
    const [a, b] = ids.map((id) => bonesOf(id, 35, elbow, { draw }));
    for (const seen of [[15, 250], [25, 350], [30, 600]]) {
      const [x, y] = point(a.fore, ...placeOf('armR', seen));
      assert.ok(apart([middle - x, y], point(b.fore, ...placeOf('armL', seen))) < 5, `${elbow} at ${seen}`);
    }
  }
});

test('A hidden arm stays hidden when it bends', () => {
  for (const id of ids)
    for (const patch of [{ visible: false }, { opacity: 0 }])
      assert.ok(!frame(id, 40, 80, {}, patch).data.some((value) => value), `${id} ${JSON.stringify(patch)}`);
});

// Draws something else in the picture of an arm. Seen from its joint, it is so far outwards and so far down.
const withLimb = (line, thickness, more, height = TALL) =>
  withArms(line, (g, _, id) => {
    for (const [part, width] of more) {
      g.beginPath();
      g.lineWidth = width;
      for (const place of part) g.lineTo(...placeOf(id, place));
      g.stroke();
    }
  }, { thickness, height }).draw;

test('Some dirt at the shoulder does not change how an arm bends', () => {
  const line = [[6, 42], [20, 300], [30, 620]],
    clean = withLimb(line, 46, []);
  for (const [name, dirt] of Object.entries({
    'a speck on it': [[[0, 0], [0.1, 0]], 7],
    'a speck above it': [[[-12, -30], [-9, -30]], 8],
    'a loose piece of a sleeve': [[[-30, -8], [-24, -40]], 24],
  }))
    for (const id of ids)
      for (const elbow of [-40, 60, 120]) {
        const [bent, wanted] = [withLimb(line, 46, [dirt]), clean].map((draw) => bonesOf(id, 30, elbow, { draw }).fore),
          off = apart(point(bent, ...placeOf(id, [30, 610])), point(wanted, ...placeOf(id, [30, 610])));
        assert.ok(off < 12, `${name}, ${id} ${elbow} moves the hand by ${off}`);
      }
});

test('What a hand holds up does not break when the elbow bends, and nothing else keeps it from bending', () => {
  const stage = createStage([0, 0, 1750, 1600]);
  for (const [name, [thing, isHeldUp]] of Object.entries({
    'a wand that points up': [[[30, 590], [230, 250]], true],
    'a staff that points both ways': [[[140, 130], [-20, 800]], true],
    'a sword that points down': [[[30, 590], [60, 830]], false],
  })) {
    const draw = withLimb(straight, 50, [[thing, 14]], 1100);
    for (const id of ids)
      for (const elbow of [-40, 90]) {
        const { upper, fore, isWhole } = bonesOf(id, 20, elbow, { draw }),
          { at } = frame(id, 20, elbow, { draw }, undefined, stage),
          text = `${name}, ${id} ${elbow}`;
        assert.equal(isWhole, isHeldUp, text);
        near(between(upper, fore), isHeldUp ? 0 : -sides[id] * elbow, 0.01, text);
        // All of it goes with the hand.
        for (const share of [0.02, 0.35, 0.68, 0.98]) {
          const place = placeOf(id, [0, 1].map((n) => thing[0][n] + share * (thing[1][n] - thing[0][n])));
          assert.equal(at(...point(fore, ...place).map(Math.floor))[3], 255, `${text} at ${place}`);
        }
      }
  }
});

test('An arm is still there, however far its layer is away and however small it is', () => {
  const { draw } = withArms(straight, () => {}, { height: TALL });
  for (const id of ids)
    for (const patch of [{ y: 330, scale: 0.25 }, { y: 420, scale: 0.4 }, { y: -30, scale: 0.05 }, { y: -300 }])
      for (const elbow of [-50, 70]) {
        const { data, meshes } = frame(id, 0, elbow, { draw }, { x: 0, ...patch }, createStage([0, 0, 1750, 1600])),
          text = `${id} ${JSON.stringify(patch)} ${elbow}`;
        assert.ok(data.some((value) => value), text);
        assert.ok((meshes[id]?.vertices ?? []).flat().every(Number.isFinite), text);
      }
});

test('The bones that the editor shows meet at the elbow of the picture, and an arm without a picture has some as well', () => {
  const stage = createStage([0, 50, 1750, 1500]),
    empty = withArms([], () => {}, { height: 40 }).draw,
    ink = [0x8e, 0x1c, 0x56];
  const shownBones = (draw, pose, layers) => stage(pose, layers, { draw: (...all) => draw(...all, { bones: true }) });
  for (const id of ids)
    for (const [elbow, patch] of [[0, {}], [70, {}], [70, { elbow: placeOf(id, [40, 380]) }]]) {
      const layers = showing(ids, { [id]: patch }),
        { at, matrices } = shownBones(render, poseOf(id, 20, elbow), layers),
        joints = render.jointsOf(id, layers);
      for (const place of [point(matrices[id], ...joints.elbow), point(matrices['fore' + id.at(-1)], ...joints.elbow)]) {
        const color = at(...place.map(Math.round));
        ink.forEach((value, n) => near(color[n], value, 40, `${id} ${elbow} ${JSON.stringify(patch)}`));
      }
      assert.ok(shownBones(empty, poseOf(id, 20, elbow), layers).data.some((value) => value), 'no arms at all');
    }
});

test('The mesh of a bent arm is quick to draw without a graphics card, as it has neither empty cells nor long slivers', () => {
  for (const id of ids) {
    const { x, y, width, height } = partOf(id),
      g = createCanvas(width, height).getContext('2d');
    g.drawImage(textures[id], 0, 0);
    const { data } = g.getImageData(0, 0, width, height),
      columns = Array.from({ length: width }, (_, column) => column),
      // the first and the last column of each row that has something in it
      spans = Array.from({ length: height }, (_, row) => {
        const inked = columns.filter((column) => data[(row * width + column) * 4 + 3]);
        return inked.length ? [inked[0], inked.at(-1)] : [Infinity, -Infinity];
      }),
      { uv, triangles } = bonesOf(id, 45, 60).mesh;
    for (const corners of triangles) {
      const [[left, right], [top, bottom]] = [x, y].map((start, n) => {
          const all = corners.map((i) => uv[i][n] - start);
          return [Math.min(...all), Math.max(...all)];
        }),
        rows = spans.slice(Math.max(0, Math.floor(top) - 2), Math.ceil(bottom) + 2);
      assert.ok(rows.some(([first, last]) => first < right + 2 && last > left - 2), `${id} is empty at ${left}, ${top}`);
      assert.ok(bottom - top < 3 * (right - left), `${id} has a cell of ${right - left} x ${bottom - top}`);
    }
  }
});

test('The mesh of a bent arm has room for all of its upper arm', () => {
  for (const id of ids) {
    const limbs = readLimbs(id.at(-1), partOf, textures, createCanvas),
      { picture } = limbs.arm,
      { elbow } = createJoints(limbs, doc.pivots[id], sides[id])({});
    for (const bend of [-50, 60]) {
      const { upperAt } = cutAt(elbow, Math.sign(-sides[id] * bend)),
        { left, top, source: { width, data } } = onlyA(picture, upperAt),
        { mesh } = bonesOf(id, 45, bend);
      for (let i = 3; i < data.length; i += 4) {
        const pixel = (i - 3) / 4;
        if (data[i]) shown(mesh, left + (pixel % width) + 0.5, top + Math.floor(pixel / width) + 0.5);
      }
    }
  }
});
