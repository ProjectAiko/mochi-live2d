import { curves, progress } from './keyframes.js';

const $ = (id) => document.getElementById(id);
const x = (u) => 16 + 224 * u;
const y = (v) => 124 - 112 * v;
function place(dot, u, v) {
  dot.setAttribute('cx', x(u));
  dot.setAttribute('cy', y(v));
}

export function createCurveEditor({ pause, apply }) {
  const preset = $('curvePreset');
  const fields = ['curveX1', 'curveY1', 'curveX2', 'curveY2'].map($);
  const handles = [$('curveFirst'), $('curveSecond')];
  let start, end, fraction, drag;
  const current = () => start[2] || curves.linear;
  function draw(c) {
    preset.value =
      Object.keys(curves).find((k) => curves[k].every((n, i) => n === c[i])) ||
      'custom';
    fields.forEach((field, i) => {
      field.value = c[i];
    });
    const [a, b, d, e] = c;
    place(handles[0], a, b);
    place(handles[1], d, e);
    $('curveArms').setAttribute(
      'd',
      'M16 124L' + x(a) + ' ' + y(b) + ' M240 12L' + x(d) + ' ' + y(e),
    );
    $('curvePath').setAttribute(
      'd',
      'M16 124C' + [x(a), y(b), x(d), y(e), 240, 12].join(' '),
    );
    place($('curvePlayhead'), fraction, progress(fraction, c));
  }
  function commit(c) {
    if (c.every((v, i) => v === current()[i])) return draw(current());
    apply(start, c.every((v, i) => v === curves.linear[i]) ? null : c);
  }
  // Freeze the target segment while the native menu is open.
  preset.onpointerdown = pause;
  preset.onkeydown = (event) => {
    if (event.key !== 'Tab') pause();
  };
  preset.onchange = () => commit(curves[preset.value]);
  fields.forEach((field, i) => {
    field.onfocus = pause;
    field.onchange = () => {
      const v = Number(field.value);
      if (field.value === '' || !Number.isFinite(v) || v < 0 || v > 1)
        return draw(current());
      const next = [...current()];
      next[i] = Math.round(v * 100) / 100;
      commit(next);
    };
    field.onkeydown = (e) => {
      if (e.key === 'Enter') field.blur();
    };
  });
  handles.forEach((handle, i) => {
    handle.onpointerdown = (e) => {
      if (e.button !== 0 || drag) return;
      pause();
      handle.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, curve: [...current()] };
    };
    handle.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(
        $('curveGraph').getScreenCTM().inverse(),
      );
      const unit = (n) => Math.max(0, Math.min(1, Math.round(n * 100) / 100));
      drag.curve[2 * i] = unit((pt.x - 16) / 224);
      drag.curve[2 * i + 1] = unit((124 - pt.y) / 112);
      draw(drag.curve);
    };
    handle.onpointerup = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const c = drag.curve;
      drag = null;
      commit(c);
    };
    handle.onlostpointercapture = (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      draw(current());
    };
  });

  function sync(points, time) {
    const hasSegment = points.length >= 2;
    $('curveBody').hidden = !hasSegment;
    $('curveEmpty').hidden = hasSegment;
    if (!hasSegment) {
      start = end = drag = null;
      $('curveTimes').textContent = '';
      return;
    }
    const index = Math.max(
      0,
      Math.min(
        points.length - 2,
        points.findLastIndex(([at]) => at <= time),
      ),
    );
    const changed = start !== points[index] || end !== points[index + 1];
    start = points[index];
    end = points[index + 1];
    fraction = Math.max(
      0,
      Math.min(1, (time - start[0]) / (end[0] - start[0])),
    );
    if (changed) {
      drag = null;
      $('curveTimes').textContent =
        (start[0] / 100).toFixed(2) + ' → ' + (end[0] / 100).toFixed(2) + 's';
      draw(current());
    } else if (!drag)
      place($('curvePlayhead'), fraction, progress(fraction, current()));
  }
  return { sync };
}
