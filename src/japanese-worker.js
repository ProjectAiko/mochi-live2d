// The program of the worker that makes Japanese speech. The page keeps it as a text until somebody needs it, so tools/build.js
// makes a script of its own out of it.
import startTts, * as tts from '../node_modules/chibi-runtime/dist/tts/web/simd/chibi_tts.js';
import ttsProgram from '../node_modules/chibi-runtime/dist/tts/web/simd/chibi_tts_bg.wasm';
import startYomi, * as yomi from '../node_modules/chibi-runtime/dist/yomi/web/simd/chibi_yomi.js';
import yomiProgram from '../node_modules/chibi-runtime/dist/yomi/web/simd/chibi_yomi_bg.wasm';
// The package looks for its programs next to itself. A page that is a single file has nothing there, so this puts it together.
import { fetchModel, resolve } from '../node_modules/chibi-runtime/js/fetch.mjs';
import { place } from '../node_modules/chibi-runtime/js/load.mjs';
import { Speaker } from 'chibi-runtime/tts';
import { createJapaneseWork } from './japanese-work.js';

async function open([model, words, voices]) {
  await startYomi({ module_or_path: yomiProgram });
  place(yomi, model);
  const reader = yomi.Reader.from_reserved();
  reader.set_dictionary(new TextDecoder().decode(words));
  await startTts({ module_or_path: ttsProgram });
  place(tts, voices);
  return new Speaker(tts.Synthesizer.from_reserved(), reader);
}

const sizeOf = (name) => resolve(name).file.size;
const work = createJapaneseWork({ sizeOf, fetchModel, open }, (message, moved = []) => postMessage(message, moved));
globalThis.onmessage = ({ data }) => work.make(data);
work.load();
