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
    close: () => worker.terminate(),
  };
}

export async function readImageText(file, onProgress) {
  const reader = await createImageReader(onProgress);
  try {
    return await reader.read(file);
  } finally {
    await reader.close();
  }
}
