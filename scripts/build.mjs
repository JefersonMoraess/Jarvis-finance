import { cp, copyFile, mkdir } from 'node:fs/promises';

await cp('preview', 'dist/preview', { recursive: true });
await mkdir('dist/preview/vendor', { recursive: true });
for (const file of ['pdf.mjs', 'pdf.worker.mjs']) {
  await copyFile('node_modules/pdfjs-dist/build/' + file, 'dist/preview/vendor/' + file);
}
