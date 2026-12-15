const assets = new URL('./vendor/ocr/', import.meta.url);

export async function readImageText(file, onProgress) {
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
  try {
    const { data } = await worker.recognize(file);
    return data.text.trim();
  } finally {
    await worker.terminate();
  }
}
