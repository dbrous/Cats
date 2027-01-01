// Runs a small open language model on the visitor's device.
// No server or API key: the library and model files are public downloads the browser caches.
const LIBRARY = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const MODEL = 'HuggingFaceTB/SmolLM2-360M-Instruct';
const SYSTEM = 'You are a helpful assistant. Answer briefly and clearly.';

let lib, generate;
const files = {};

function onProgress(p) {
  if (p.status !== 'progress' || !p.total) return;
  files[p.file] = p;
  const all = Object.values(files);
  const sum = key => all.reduce((n, f) => n + f[key], 0);
  postMessage({ type: 'progress', loaded: sum('loaded'), total: sum('total') });
}

async function load() {
  lib = await import(LIBRARY);
  const options = { dtype: 'q4', progress_callback: onProgress };
  const gpu = await navigator.gpu?.requestAdapter().catch(() => null);
  generate = await lib.pipeline('text-generation', MODEL, { ...options, device: gpu ? 'webgpu' : 'wasm' });
  postMessage({ type: 'ready' });
}

async function ask(messages) {
  const streamer = new lib.TextStreamer(generate.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: text => postMessage({ type: 'token', text }),
  });
  await generate([{ role: 'system', content: SYSTEM }, ...messages], {
    max_new_tokens: 320, do_sample: true, temperature: 0.3, top_p: 0.9, repetition_penalty: 1.1, streamer,
  });
  postMessage({ type: 'done' });
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') await load();
    else await ask(data.messages);
  } catch (e) {
    postMessage({ type: 'error', message: String(e?.message || e) });
  }
};
