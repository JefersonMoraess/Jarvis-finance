import { createImageReader } from './ocr.mjs';

export function pageLines(content) {
  const lines = [];
  for (const item of content.items) {
    if (typeof item.str !== 'string' || !item.str.trim() || !item.transform) continue;
    const x = item.transform[4];
    const y = item.transform[5];
    let row = lines.find(line => Math.abs(line.y - y) <= 2);
    if (!row) {
      row = { y, parts: [] };
      lines.push(row);
    }
    row.parts.push({ x, text: item.str.trim() });
  }
  return lines.sort((a, b) => b.y - a.y)
    .map(line => line.parts.sort((a, b) => a.x - b.x).map(part => part.text).join(' ')).join('\n');
}

export async function readStatementPdf(file, progress) {
  const pdf = await import('/preview/vendor/pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc = '/preview/vendor/pdf.worker.mjs';
  const doc = await pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    enableXfa: false,
    useWasm: false,
    disableFontFace: true,
  }).promise;
  let reader;
  let ocrPosition;
  try {
    if (doc.numPages > 30) throw new Error('O PDF deve ter no máximo 30 páginas.');
    const pages = [];
    for (let number = 1; number <= doc.numPages; number++) {
      progress('Lendo página ' + number + ' de ' + doc.numPages + '…');
      const page = await doc.getPage(number);
      const selectable = pageLines(await page.getTextContent());
      if (selectable.replace(/\s/g, '').length >= 30) {
        pages.push(selectable);
        continue;
      }

      ocrPosition = number;
      progress('Reconhecendo a página digitalizada ' + number + '…');
      reader ??= await createImageReader(percent => progress('Página ' + ocrPosition + ' · OCR ' + percent + '%'));
      const original = page.getViewport({ scale: 1 });
      const scale = Math.min(3, 2200 / Math.max(original.width, original.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
        pages.push(await reader.read(canvas) || selectable);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
    const text = pages.join('\n\n').trim();
    if (!text) throw new Error('Nenhum texto ficou legível no PDF.');
    return text;
  } finally {
    try {
      if (reader) await reader.close();
    } finally {
      await doc.destroy();
    }
  }
}
