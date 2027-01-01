import { problemOf } from './chat-completions.js';
import { ChatError } from './chat-problem.js';

const dataUrl = (picture) => 'data:image/png;base64,' + picture;
const SHAPES = { '1024x1024': '1:1', '1536x1024': '3:2', '1024x1536': '2:3' };

/**
 * The services that give back a picture with a transparent background, each with its own way to ask and to answer. Claude does not
 * draw. Google would keep what it gets for weeks if it was not told otherwise.
 */
export const PAINTERS = {
  openai: {
    model: 'gpt-image-2.6-sunburst',
    url: 'https://api.openai.com/v1/images/edits',
    headersFor: (key) => ({ authorization: 'Bearer ' + key }),
    bodyFor: ({ model, text, pictures, size }) => ({
      model, prompt: text, images: pictures.map((picture) => ({ image_url: dataUrl(picture) })), size,
      background: 'transparent', output_format: 'png',
    }),
    read: ({ data }) => ({ picture: data?.[0]?.b64_json }),
  },
  gemini: {
    model: 'gemini-nano-banana-3',
    url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
    headersFor: (key) => ({ 'x-goog-api-key': key }),
    bodyFor: ({ model, text, pictures, size }) => ({
      model, store: false,
      input: [...pictures.map((data) => ({ type: 'image', mime_type: 'image/png', data })), { type: 'text', text }],
      response_format: { type: 'image', background: 'transparent', mime_type: 'image/png', aspect_ratio: SHAPES[size], image_size: '2K' },
    }),
    read: ({ steps, errors }) => ({
      picture: (Array.isArray(steps) ? steps : []).filter(({ type }) => type === 'model_output')
        .flatMap(({ content }) => content ?? []).findLast(({ type }) => type === 'image')?.data,
      detail: errors?.[0]?.message,
    }),
  },
};

const BASE64 = /^[A-Za-z\d+/]+={0,2}$/;

/**
 * Has a service draw one picture.
 * @param {{ service: keyof typeof PAINTERS, key: string, fetch: typeof globalThis.fetch, signal: AbortSignal,
 *   order: { text: string, pictures: string[], size: string } }} how the pictures are PNG files in Base64
 * @returns {Promise<string>} a PNG file in Base64
 */
export async function drawWith({ service, key, fetch, signal, order }) {
  const { model, url, headersFor, bodyFor, read } = PAINTERS[service];
  let response, body;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headersFor(key) },
      body: JSON.stringify(bodyFor({ ...order, model })),
      signal,
      // The key is for this address alone.
      redirect: 'error',
      credentials: 'omit',
    });
    body = await response.json().catch((error) => (signal.aborted ? Promise.reject(error) : null));
  } catch (error) {
    throw signal.aborted ? error : new ChatError('offline');
  }
  if (!response.ok) throw problemOf(response.status, body, key);
  const { picture, detail = '' } = read(body ?? {});
  if (typeof picture !== 'string' || !BASE64.test(picture)) throw Object.assign(Error('no-picture'), { kind: 'no-picture', detail: String(detail).replaceAll(key, '…') });
  return picture;
}
