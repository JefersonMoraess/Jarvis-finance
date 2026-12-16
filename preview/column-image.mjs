import { addGlyphCandidates, amountGlyphs } from './amount-glyphs.mjs';
import { confirmUniqueRead, printedCardTotal } from './reconcile-amounts.mjs';

export function columnRanges({ data, width, height }) {
  if (width < 600 || width < height * .9) return [];
  const upper = Math.floor(height * .03);
  const lower = Math.ceil(height * .7);
  const limit = (lower - upper) * .008;
  const margin = width * .14;
  const minimumGap = Math.max(4, Math.ceil(width * .0035));
  const cuts = [0];
  let gap = -1;

  for (let x = Math.ceil(margin); x < width - margin; x++) {
    let ink = 0;
    for (let y = upper; y < lower && ink <= limit; y++) {
      const pixel = (y * width + x) * 4;
      if (data[pixel + 3] > 125 && Math.max(data[pixel], data[pixel + 1], data[pixel + 2]) < 210) ink++;
    }
    if (ink <= limit) {
      if (gap === -1) gap = x;
    } else if (gap !== -1) {
      if (x - gap >= minimumGap) cuts.push(Math.floor((x + gap) / 2));
      gap = -1;
    }
  }

  if (cuts.length < 2 || cuts.length > 6) return [];
  cuts.push(width);
  const ranges = cuts.slice(0, -1).map((left, index) => ({ left, width: cuts[index + 1] - left }));
  const sizes = ranges.map(range => range.width);
  return Math.min(...sizes) >= width * .13 && Math.max(...sizes) / Math.min(...sizes) <= 1.6 ? ranges : [];
}

function looksLikeStatement(text) {
  const simple = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return /(?:compras\s+e\s+saques|data\s+estabelecimento|estabelecimento\s+valor)/.test(simple);
}

function canvasAt(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function eraseHorizontalRules(context, width, height) {
  const raster = context.getImageData(0, 0, width, height);
  const rules = [];
  for (let y = 0; y < height; y++) {
    const start = y * width * 4;
    let dark = 0;
    for (let x = 0; x < width; x++) {
      const offset = start + x * 4;
      if (Math.max(raster.data[offset], raster.data[offset + 1], raster.data[offset + 2]) < 190) dark++;
    }
    if (dark >= width * .73) {
      raster.data.fill(255, start, start + width * 4);
      const lastRule = rules.at(-1);
      if (lastRule && lastRule.bottom === y) lastRule.bottom++;
      else rules.push({ top: y, bottom: y + 1 });
    }
  }
  context.putImageData(raster, 0, 0);
  return rules;
}

function tableBands(rules, width, height) {
  const gaps = rules.slice(0, -1).map((rule, index) => ({ top: rule.bottom, span: rules[index + 1].top - rule.bottom }));
  const lengths = gaps.map(gap => gap.span).filter(span => span >= width * .065 && span <= width * .13).sort((a, b) => a - b);
  if (lengths.length < 5) return [];
  const typical = lengths[Math.floor(lengths.length / 2)];
  const bands = gaps.flatMap(gap => {
    const count = Math.round(gap.span / typical);
    if (count < 1 || count > 4 || Math.abs(gap.span / count - typical) > typical * .25) return [];
    return Array.from({ length: count }, (_, index) => {
      const start = Math.round(gap.span * index / count);
      const end = Math.round(gap.span * (index + 1) / count);
      return { top: gap.top + start, span: end - start };
    });
  });
  const top = rules.at(-1).bottom;
  const span = Math.min(height - top, typical);
  if (span >= width * .05) bands.push({ top, span });
  return bands;
}

function wordsIn(words, top, bottom, left, right) {
  return words.filter(word => {
    const y = (word.bbox.y0 + word.bbox.y1) / 2;
    const x = (word.bbox.x0 + word.bbox.x1) / 2;
    return y >= top && y < bottom && x >= left && x < right;
  }).sort((a, b) => a.bbox.x0 - b.bbox.x0).map(word => word.text).join(' ').trim();
}

function standardDate(value) {
  const compact = value.replace(/\s/g, '');
  const digits = compact.match(/^(\d{2})\/?(\d{2})$/);
  if (!digits || +digits[1] < 1 || +digits[1] > 31 || +digits[2] < 1 || +digits[2] > 12) return null;
  return digits[1] + '/' + digits[2];
}

function standardAmount(value) {
  const compact = value.replace(/\s/g, '');
  return /^(?:\d{1,3}(?:\.\d{3})+|\d+)[,.]\d{2}-?$/.test(compact) ? compact : null;
}

async function readNumberCell(source, reader, left, right, top, bottom, binary = true, format = 'number', mode = '7') {
  const x = source.left + Math.floor(left / source.scaleX);
  const y = Math.ceil(top / source.scaleY);
  const width = Math.ceil(right / source.scaleX) - Math.floor(left / source.scaleX);
  const height = Math.min(source.bitmap.height, Math.floor(bottom / source.scaleY)) - y;
  if (height < 1) return '';
  const zoom = 5;
  const border = 18;
  const field = canvasAt(width * zoom + 2 * border, height * zoom + 2 * border);
  try {
    const context = field.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, field.width, field.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(source.bitmap, x, y, width, height, border, border, width * zoom, height * zoom);
    if (binary) {
      const raster = context.getImageData(0, 0, field.width, field.height);
      for (let offset = 0; offset < raster.data.length; offset += 4) {
        const value = Math.max(raster.data[offset], raster.data[offset + 1], raster.data[offset + 2]) < 185 ? 0 : 255;
        raster.data.fill(value, offset, offset + 3);
      }
      context.putImageData(raster, 0, 0);
    }
    return await reader.readSingleNumber(field, format, mode);
  } finally {
    field.width = 0;
  }
}

async function readRuledColumn(canvas, rules, original, reader, source, alternate) {
  const bands = tableBands(rules, canvas.width, canvas.height);
  if (!bands.length || !original.lines.length) return { text: original.text };
  const dateWidth = Math.round(canvas.width * .15);
  const amountStart = Math.round(canvas.width * .80);
  const merchantEnd = Math.round(canvas.width * .845);
  const amountTarget = dateWidth * 2;
  const numbers = canvasAt(amountTarget + canvas.width - amountStart, canvas.height);
  const numericContext = numbers.getContext('2d');
  numericContext.fillStyle = '#fff';
  numericContext.fillRect(0, 0, numbers.width, numbers.height);
  for (const { top, span } of bands) {
    const half = Math.ceil(span * .61);
    numericContext.drawImage(canvas, 0, top, dateWidth, half, 0, top, dateWidth, half);
    numericContext.drawImage(canvas, amountStart, top, canvas.width - amountStart, half,
      amountTarget, top, canvas.width - amountStart, half);
  }
  let digits;
  try {
    const layout = await reader.readLayout(numbers, true);
    digits = layout.lines.flatMap(line => line.words);
  } finally {
    numbers.width = 0;
  }

  const words = original.lines.flatMap(line => line.words);
  const recognized = [];
  const native = canvasAt(Math.round(canvas.width / source.scaleX), source.bitmap.height);
  const nativeContext = native.getContext('2d', { willReadFrequently: true });
  nativeContext.drawImage(source.bitmap, source.left, 0, native.width, native.height, 0, 0, native.width, native.height);
  for (const { top, span } of bands) {
    const middle = top + span * .6;
    const description = wordsIn(words, top, middle, dateWidth, merchantEnd);
    if (!/\p{L}/u.test(description) || /lancamentos no cartao/i.test(description.normalize('NFD').replace(/\p{M}/gu, ''))) continue;
    const dateText = wordsIn(digits, top, middle, 0, dateWidth);
    const rawAmount = wordsIn(digits, top, middle, amountTarget, Infinity);
    const bottom = top + span * .79;
    let date = standardDate(dateText) ?? standardDate(wordsIn(words, top, middle, 0, dateWidth));
    if (!date) date = standardDate(await readNumberCell(source, reader, 0, dateWidth, top, bottom, true, 'date'));
    if (!date) date = standardDate(await readNumberCell(source, reader, 0, dateWidth, top, bottom, false, 'date'));
    if (!date) date = standardDate(await readNumberCell(source, await alternate(), 0, dateWidth, top, bottom, false, 'date'));
    if (!date) date = standardDate(await readNumberCell(source, await alternate(), 0, dateWidth, top, middle, true, 'date', '13'));
    const laneAmount = standardAmount(rawAmount);
    const bodyAmount = standardAmount(wordsIn(words, top, middle, merchantEnd, Infinity));
    const cell = standardAmount(await readNumberCell(source, reader, amountStart, canvas.width, top, bottom));
    const observations = [laneAmount, bodyAmount, cell].filter(Boolean);
    let amount = cell && (cell === laneAmount || cell === bodyAmount) ? cell : null;
    if (!amount) {
      const second = standardAmount(await readNumberCell(source, reader, amountStart, canvas.width, top, bottom, false));
      const independent = standardAmount(await readNumberCell(source, await alternate(), amountStart, canvas.width, top, bottom, false));
      const confirmed = independent && [cell, second, laneAmount, bodyAmount].includes(independent);
      const trusted = confirmed ? independent : second && observations.includes(second) ? second : laneAmount === bodyAmount ? laneAmount : null;
      if (trusted && ![cell, second, independent].some(value => value && value !== trusted && value.endsWith(trusted))) amount = trusted;
      observations.push(...[second, independent].filter(Boolean));
    }
    if (!date && !amount && !dateText && !rawAmount && !observations.length) continue;
    const detail = wordsIn(words, middle, top + span, dateWidth, merchantEnd);
    const glyphLeft = Math.round(native.width * .82);
    const glyphTop = Math.round(top / source.scaleY);
    const glyphHeight = Math.min(native.height - glyphTop, Math.max(1, Math.round(span * .65 / source.scaleY)));
    const glyphs = amountGlyphs(nativeContext.getImageData(glyphLeft, glyphTop, native.width - glyphLeft, glyphHeight));
    recognized.push({ date, description, amount, observed: observations, detail, glyphs });
  }
  native.width = 0;
  if (recognized.length < bands.length * .7) return { text: original.text };
  const firstRule = rules[0].bottom;
  const heading = original.lines.filter(line => line.bbox.y0 < firstRule).map(line => line.text).join('\n');
  const totals = original.text.split('\n').filter(line =>
    /lancamentos\s+no\s+cartao|total (?:da|desta) fatura/i.test(line.normalize('NFD').replace(/\p{M}/gu, '')));
  return { heading, rows: recognized, totals };
}

function columnText(column) {
  return column.text ?? [column.heading, ...column.rows.map(row =>
    [row.date ?? '--/--', row.description, row.amount ?? ''].filter(Boolean).join(' ') +
      (row.detail ? '\n' + row.detail : '')), ...column.totals].join('\n');
}

export async function readImageColumns(file, reader, report, alternate) {
  if (typeof createImageBitmap !== 'function') return null;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    if (bitmap.width < 600 || bitmap.width < bitmap.height * .9) return null;
    const scale = Math.min(1, 1400 / bitmap.width);
    const snapshot = canvasAt(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    const context = snapshot.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0, snapshot.width, snapshot.height);
    const ranges = columnRanges(context.getImageData(0, 0, snapshot.width, snapshot.height));
    snapshot.width = 0;
    if (!ranges.length) return null;

    const texts = [];
    for (const [index, range] of ranges.entries()) {
      const left = Math.round(range.left / scale);
      const right = Math.min(bitmap.width, Math.round((range.left + range.width) / scale));
      const width = right - left;
      const zoom = Math.min(3, 850 / width, 3000 / bitmap.height);
      const canvas = canvasAt(Math.round(width * zoom), Math.round(bitmap.height * zoom));
      try {
        const crop = canvas.getContext('2d');
        crop.imageSmoothingQuality = 'high';
        crop.drawImage(bitmap, left, 0, width, bitmap.height, 0, 0, canvas.width, canvas.height);
        const rules = eraseHorizontalRules(crop, canvas.width, canvas.height);
        report(index + 1, ranges.length);
        const original = await reader.readLayout(canvas);
        try {
          texts.push(await readRuledColumn(canvas, rules, original, reader, {
            bitmap, left, scaleX: canvas.width / width, scaleY: canvas.height / bitmap.height,
          }, alternate));
        } catch {
          texts.push({ text: original.text });
        }
      } finally {
        canvas.width = 0;
      }
    }
    const rendered = texts.map(columnText);
    const headers = rendered.filter(looksLikeStatement).length;
    if (headers < Math.max(2, Math.ceil(ranges.length / 2)) ||
        !rendered.every(text => /\d{1,2}\s*\/\s*\d{1,2}/.test(text))) return null;
    const total = printedCardTotal(rendered.join('\n'));
    if (total !== null && texts.every(column => column.rows)) {
      const rows = texts.flatMap(column => column.rows);
      let reconciled = confirmUniqueRead(rows, total);
      if (!reconciled) {
        addGlyphCandidates(rows);
        reconciled = confirmUniqueRead(rows, total);
      }
      if (reconciled) for (const [index, row] of rows.entries()) row.amount = (reconciled[index] / 100).toFixed(2).replace('.', ',');
    }
    return texts.map(columnText).join('\n\n');
  } finally {
    bitmap.close();
  }
}
