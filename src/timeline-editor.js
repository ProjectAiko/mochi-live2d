import { createCurveEditor } from './curve-editor.js';
import {
  editPoint,
  hasKeys,
  motionFile,
  picked,
  readMotion,
  ticks,
  tracks,
} from './keyframes.js';

// More keys than this overlap in a lane, so all of them get smaller.
const ROOMY = 12;

const $ = (id) => document.getElementById(id);
const percent = (time) => (time / ticks) * 100 + '%';

export function createTimelineEditor({
  tr,
  nameOfSign,
  read,
  save,
  seek,
  audition,
  undo,
  download,
  report,
}) {
  let configured,
    key = 'yaw',
    time = 0,
    clipboard = null,
    rendered;
  const value = $('keyValue'),
    select = $('keyTrack');
  const rows = new Map();
  let selectedDot, selectedRow;
  const points = () => read()?.[key] || [];
  const current = () => points().find(([at]) => at === time);
  const go = (at) => seek(at / 100);
  // The number of a sign says nothing.
  const textOf = (name, v, digits) =>
    picked.includes(name) ? nameOfSign(v) : digits === undefined ? String(v) : v.toFixed(digits);
  function showNumber(v) {
    const text = textOf(key, v, 2);
    $('keyNumber').textContent = text;
    // Without this, a slider would read out the number of a sign.
    if (picked.includes(key)) value.setAttribute('aria-valuetext', text);
    else value.removeAttribute('aria-valuetext');
  }
  const curveEditor = createCurveEditor({
    pause: () => go(time),
    apply([at, v], curve) {
      save(editPoint(read(), key, at, v, at, curve));
      go(time);
    },
  });
  function change(at, v, from = at, curve) {
    const data = read() || {};
    const next = editPoint(data, key, at, v, from, curve);
    if (next !== data) save(next);
    go(next === data ? from : at);
  }
  function timeAt(lane, event) {
    const rect = lane.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(
        ticks,
        Math.round(((event.clientX - rect.left) * ticks) / rect.width),
      ),
    );
  }
  function marker(lane, name, at, v) {
    const dot = document.createElement('button');
    dot.className = 'key-dot';
    dot.style.left = percent(at);
    dot.textContent = '◆';
    dot.title = tr('ctrl.' + name) + ' · ' + (at / 100).toFixed(2) + 's · ' + textOf(name, v);
    dot.setAttribute('aria-label', dot.title);
    dot.onclick = (event) => {
      event.stopPropagation();
      if (event.detail === 0) {
        key = name;
        go(at);
      }
    };
    let start;
    dot.onpointerdown = (e) => {
      if (e.button !== 0) return;
      dot.setPointerCapture(e.pointerId);
      start = e.clientX;
      key = name;
      go(at);
    };
    const target = (e) =>
      Math.abs(e.clientX - start) < 3 ? at : timeAt(lane, e);
    dot.onpointermove = (e) => {
      if (start === undefined) return;
      dot.style.left = percent(target(e));
      $('keyClock').textContent = (target(e) / 100).toFixed(2) + 's';
    };
    dot.onpointerup = (e) => {
      if (start === undefined) return;
      const to = target(e);
      start = undefined;
      dot.style.left = percent(at);
      if (to !== at) change(to, v, at);
      else go(at);
    };
    dot.onlostpointercapture = () => {
      if (start === undefined) return;
      start = undefined;
      dot.style.left = percent(at);
      go(at);
    };
    lane.append(dot);
    return dot;
  }
  for (const [name] of tracks) {
    const row = document.createElement('div'),
      label = document.createElement('button');
    const lane = document.createElement('div'),
      option = new Option('', name);
    select.add(option);
    row.className = 'key-row';
    lane.className = 'key-lane';
    label.onclick = () => {
      key = name;
      go(time);
    };
    lane.onclick = (e) => {
      key = name;
      go(timeAt(lane, e));
    };
    row.append(label, lane);
    $('keyRows').append(row);
    rows.set(name, { row, label, lane, option });
  }
  select.onchange = () => {
    key = select.value;
    go(time);
  };
  $('keySeek').oninput = (e) => go(+e.target.value);
  $('keyPrev').onclick = () =>
    go(points().findLast(([at]) => at < time)?.[0] ?? 0);
  $('keyNext').onclick = () =>
    go(points().find(([at]) => at > time)?.[0] ?? ticks);
  value.oninput = () => {
    const v = +value.value;
    audition(key, v, time / 100);
    value.value = v;
    showNumber(v);
  };
  $('keySet').onclick = () => change(time, +value.value);
  $('keyRemove').onclick = () => change(time, null);
  $('keyCopy').onclick = () => {
    clipboard = [key, ...current().slice(1)];
    go(time);
  };
  $('keyPaste').onclick = () => change(time, clipboard[1], time, clipboard[2]);
  $('keyClear').onclick = () => {
    const { [key]: _, ...others } = read();
    save(others);
    go(time);
  };
  $('keyUndo').onclick = () => undo(-1);
  $('keyRedo').onclick = () => undo(1);
  $('keyExport').onclick = () =>
    download(
      new Blob([JSON.stringify(motionFile(read()), null, 2)], {
        type: 'application/json',
      }),
      'Mochi.motion.json',
    );
  $('keyImport').onclick = () => $('keyFile').click();
  $('keyFile').onchange = async ({ target }) => {
    const [file] = target.files;
    if (!file) return;
    try {
      save(readMotion(await file.text()));
      go(0);
      report('kf.imported');
    } catch (err) {
      report('status.loadFail', err);
    }
    target.value = '';
  };
  function refresh() {
    rendered = read();
    $('keyExport').disabled = !hasKeys(rendered);
    $('keyLanes').classList.toggle(
      'is-dense',
      Object.values(rendered || {}).some((keys) => keys.length > ROOMY),
    );
    for (const [name, item] of rows) {
      item.label.textContent = item.option.textContent = tr('ctrl.' + name);
      item.lane.textContent = '';
      item.dots = new Map(
        (rendered?.[name] || []).map(([at, v]) => [
          at,
          marker(item.lane, name, at, v),
        ]),
      );
    }
  }
  function sync(seconds, pose) {
    if (rendered !== read() || !rows.get(key).dots) refresh();
    time = Math.round(seconds * 100);
    $('keySeek').value = time;
    $('keyClock').textContent = (time / 100).toFixed(2) + 's';
    $('keyPlayhead').style.transform = `translateX(${percent(time)})`;
    const [, min, max] = tracks.find(([name]) => name === key);
    if (configured !== key) {
      configured = key;
      select.value = key;
      const isPicked = picked.includes(key);
      Object.assign(value, { min, max, step: isPicked ? 1 : 0.01 });
      // A sign lasts until the next key, so there is nothing to bend.
      $('curvePanel').hidden = isPicked;
      // There are more rows than there is room for.
      rows.get(key).row.scrollIntoView?.({ block: 'nearest' });
    }
    value.value = pose[key];
    showNumber(pose[key]);
    curveEditor.sync(points(), time);
    const here = current();
    $('keySet').textContent = tr(here ? 'kf.update' : 'kf.add');
    $('keyRemove').disabled = $('keyCopy').disabled = !here;
    $('keyPaste').disabled = clipboard?.[0] !== key || !!here;
    $('keyClear').disabled = !points().length;
    selectedRow?.classList.toggle('on', false);
    selectedDot?.classList.toggle('on', false);
    selectedRow = rows.get(key).row;
    selectedDot = rows.get(key).dots.get(time);
    selectedRow.classList.toggle('on', true);
    selectedDot?.classList.toggle('on', true);
  }
  return {
    sync,
    refresh,
    reset() {
      clipboard = null;
    },
  };
}
