// Runs a small open-source model inside the browser with transformers.js.
//
// No API key and no server call: the text never leaves the page. The model is
// fetched from a CDN the first time someone asks for a local summary and then
// cached by the browser, so it costs nothing until it is used.
//
// Model: Xenova/flan-t5-small (Apache-2.0, about 80 MB quantised).

const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2';
const MODEL_ID = 'Xenova/flan-t5-small';

type ProgressFn = (message: string) => void;

let generatorPromise: Promise<any> | null = null;

async function loadGenerator(onProgress?: ProgressFn): Promise<any> {
  const mod: any = await import(/* @vite-ignore */ TRANSFORMERS_CDN);
  mod.env.allowLocalModels = false;
  mod.env.useBrowserCache = true;

  return mod.pipeline('text2text-generation', MODEL_ID, {
    quantized: true,
    progress_callback: (event: any) => {
      if (!onProgress || !event) return;
      if (event.status === 'progress' && typeof event.progress === 'number') {
        onProgress(`Downloading the open model: ${Math.round(event.progress)}%`);
      } else if (event.status === 'ready') {
        onProgress('Open model ready.');
      }
    },
  });
}

function getGenerator(onProgress?: ProgressFn): Promise<any> {
  if (!generatorPromise) {
    generatorPromise = loadGenerator(onProgress).catch((error) => {
      // Let the next click retry a download that failed.
      generatorPromise = null;
      throw error;
    });
  }
  return generatorPromise;
}

export function localModelName(): string {
  return MODEL_ID.replace('Xenova/', '');
}

// Turns the results on screen into a short plain-language summary.
export async function summariseLocally(
  question: string,
  results: unknown,
  onProgress?: ProgressFn,
): Promise<string> {
  const text = typeof results === 'string' ? results : JSON.stringify(results);
  const trimmed = text.slice(0, 4000);

  const generator = await getGenerator(onProgress);
  onProgress?.('Writing the summary on your device...');

  const prompt =
    'Summarise the following research results in three short factual sentences. ' +
    'Use only the facts given and do not invent any numbers.\n\n' +
    `Question: ${question}\n\nResults: ${trimmed}`;

  const output = await generator(prompt, { max_new_tokens: 180 });
  const summary = Array.isArray(output) && output[0] ? String(output[0].generated_text || '') : '';
  if (!summary.trim()) {
    throw new Error('The open model returned an empty summary.');
  }
  return summary.trim();
}
