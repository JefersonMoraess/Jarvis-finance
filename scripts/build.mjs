import { cp, copyFile, mkdir } from 'node:fs/promises';

await cp('preview', 'dist/preview', { recursive: true });
await mkdir('dist/preview/vendor', { recursive: true });
for (const file of ['pdf.mjs', 'pdf.worker.mjs']) {
  await copyFile('node_modules/pdfjs-dist/build/' + file, 'dist/preview/vendor/' + file);
}

const ocrDirectory = 'dist/preview/vendor/ocr/';
await mkdir(ocrDirectory, { recursive: true });
for (const path of [
  'tesseract.js/dist/tesseract.esm.min.js',
  'tesseract.js/dist/worker.min.js',
  'tesseract.js/dist/tesseract.min.js.LICENSE.txt',
  'tesseract.js/dist/worker.min.js.LICENSE.txt',
  'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract.js-core/LICENSE',
  '@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
]) {
  await copyFile('node_modules/' + path, ocrDirectory + path.split('/').at(-1));
}
