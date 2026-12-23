import { NO_EXPRESSION } from './expressions.js';
import { ACTIONS, EXPRESSION_NAMES, LIVE_EVENT, OUTPUT_MARK, VIEWS } from './live-protocol.js';

const ACTION_LABELS = { demo: 'preview.demo', timeline: 'kf.title' };
const VIEW_LABELS = { full: 'view.0', bust: 'view.1', face: 'view.2' };

export const idOfExpression = (name) => 'expression.' + name;

// A press sends `press`. With the option to hold the key, an expression sends
// `hold` instead and goes away with the key.
const expressionKey = (name, label) => ({
  id: idOfExpression(name),
  label,
  press: { type: 'expression', name, toggle: true },
  hold: { type: 'expression', name },
});

// `own` are the faces that belong to the character.
export function hotkeys(tr, own = []) {
  return [
    ...EXPRESSION_NAMES.map((name) => expressionKey(name, tr('expr.' + name))),
    ...own.map(({ id, name }) => expressionKey(id, name)),
    ...ACTIONS.map((name) => ({
      id: 'action.' + name,
      label: tr(ACTION_LABELS[name] ?? 'clip.' + name),
      press: { type: 'action', name },
    })),
    ...VIEWS.map((name) => ({
      id: 'view.' + name,
      label: tr(VIEW_LABELS[name]),
      press: { type: 'view', name },
    })),
    { id: 'stop', label: tr('live.clear'), press: { type: 'stop' } },
  ];
}

// The escapes of JSON for quotes and backslashes are those of Lua as well.
function quote(text) {
  if (/[\u0000-\u001f]/.test(text)) throw new Error('A text for the script has a line break: ' + text);
  return JSON.stringify(text);
}

function entry({ id, label, press, hold }) {
  const fields = [`id = ${quote(id)}`, `label = ${quote(label)}`, `press = ${quote(JSON.stringify(press))}`];
  if (hold) fields.push(`hold = ${quote(JSON.stringify(hold))}`);
  return `  { ${fields.join(', ')} },`;
}

// A script for OBS, which has hotkeys that work in every program. The names of
// the hotkeys stay the same in every language, so that a new script keeps the
// keys of the old one.
export const hotkeyScript = (tr, own) => `-- Mochi Live2D: ${tr('live.keys')}
obs = obslua

local items = {
${hotkeys(tr, own).map(entry).join('\n')}
}
local release = ${quote(JSON.stringify({ type: 'expression', name: NO_EXPRESSION }))}
local hold = false
local held = nil
local keys = {}

local function send(message)
  local sources = obs.obs_enum_sources()
  if sources == nil then return end
  for _, source in ipairs(sources) do
    if obs.obs_source_get_unversioned_id(source) == "browser_source" then
      local settings = obs.obs_source_get_settings(source)
      local url = obs.obs_data_get_string(settings, "url")
      obs.obs_data_release(settings)
      if url:find("[?&]${OUTPUT_MARK.replace('-', '%-')}") then
        local data = obs.calldata_create()
        obs.calldata_set_string(data, "eventName", "${LIVE_EVENT}")
        obs.calldata_set_string(data, "jsonString", message)
        obs.proc_handler_call(obs.obs_source_get_proc_handler(source), "javascript_event", data)
        obs.calldata_destroy(data)
      end
    end
  end
  obs.source_list_release(sources)
end

local function press(item, pressed)
  if pressed then
    if hold and item.hold then
      held = item.id
      send(item.hold)
    else
      send(item.press)
    end
  elseif held == item.id then
    held = nil
    send(release)
  end
end

function script_description()
  return ${quote(tr('live.keysScript'))}
end

function script_properties()
  local properties = obs.obs_properties_create()
  obs.obs_properties_add_bool(properties, "hold", ${quote(tr('live.keysHold'))})
  return properties
end

function script_update(settings)
  hold = obs.obs_data_get_bool(settings, "hold")
end

function script_load(settings)
  for _, item in ipairs(items) do
    local name = "mochi." .. item.id
    local key = obs.obs_hotkey_register_frontend(name, "Mochi: " .. item.label, function(pressed)
      press(item, pressed)
    end)
    local saved = obs.obs_data_get_array(settings, name)
    obs.obs_hotkey_load(key, saved)
    obs.obs_data_array_release(saved)
    keys[name] = key
  end
end

function script_save(settings)
  for name, key in pairs(keys) do
    local saved = obs.obs_hotkey_save(key)
    obs.obs_data_set_array(settings, name, saved)
    obs.obs_data_array_release(saved)
  end
end
`;
