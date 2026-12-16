import { readImageColumns } from './column-image.mjs';

const assets = new URL('./vendor/ocr/', import.meta.url);

export async function createImageReader(onProgress) {
  const { default: Tesseract } = await import(new URL('tesseract.esm.min.js', assets).href);
  const worker = await Tesseract.createWorker('por', Tesseract.OEM.LSTM_ONLY, {
    workerPath: new URL('worker.min.js', assets).href,
    corePath: new URL('tesseract-core-lstm.wasm.js', assets).href,
    langPath: assets.href,
    workerBlobURL: false,
    logger: ({ status, progress }) => {
      if (status === 'recognizing text') onProgress(Math.round(progress * 100));
    },
    errorHandler: () => {},
  });
  return {
    async read(source) {
      const { data } = await worker.recognize(source);
      return data.text.trim();
    },
    async readLayout(source, numbers = false) {
      const options = numbers ? { tessedit_char_whitelist: '0123456789/.,-' } : {};
      const { data } = await worker.recognize(source, options, { text: true, blocks: true });
      const lines = (data.blocks ?? []).flatMap(block => block.paragraphs).flatMap(paragraph => paragraph.lines);
      return { text: data.text.trim(), lines };
    },
    async readSingleNumber(source) {
      const options = { tessedit_char_whitelist: '0123456789/.,-', tessedit_pageseg_mode: '7' };
      const { data } = await worker.recognize(source, options);
      return data.text.trim();
    },
    close: () => worker.terminate(),
  };
}

export async function readImageText(file, onProgress) {
  let column;
  let columns;
  const reader = await createImageReader(percent => onProgress(percent, column, columns));
  try {
    const text = await readImageColumns(file, reader, (index, total) => {
      column = index;
      columns = total;
      onProgress(0, column, columns);
    });
    if (text !== null) return text;
    column = undefined;
    columns = undefined;
    return await reader.read(file);
  } finally {
    await reader.close();
  }
}
