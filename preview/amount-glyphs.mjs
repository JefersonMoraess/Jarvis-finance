const thresholds = [110, 135, 155, 175, 195];
const sampleWidth = 10;
const sampleHeight = 14;

export function amountGlyphs({ data, width, height }) {
  return thresholds.flatMap(threshold => {
    const ink = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      let count = 0;
      const start = y * width;
      for (let x = 0; x < width; x++) {
        const offset = (start + x) * 4;
        ink[start + x] = data[offset + 3] > 125 &&
          Math.max(data[offset], data[offset + 1], data[offset + 2]) < threshold;
        count += ink[start + x];
      }
      if (count > width * .75) ink.fill(0, start, start + width);
    }
    const spans = [];
    for (let x = 0; x < width; x++) {
      let occupied = false;
      for (let y = 0; y < height && !occupied; y++) occupied = ink[y * width + x] === 1;
      if (!occupied) continue;
      const previous = spans.at(-1);
      if (previous?.right === x) previous.right++;
      else spans.push({ left: x, right: x + 1 });
    }
    const end = spans.length;
    let start = end - 1;
    while (start > 0 && spans[start].left - spans[start - 1].right < Math.max(4, height * .3)) start--;
    const selected = spans.slice(start);
    if (selected.length < 3 || selected.length > 8) return [];
    let top = height;
    let bottom = 0;
    for (let y = 0; y < height; y++) {
      for (let x = selected[0].left; x < selected.at(-1).right; x++) {
        if (!ink[y * width + x]) continue;
        top = Math.min(top, y);
        bottom = y + 1;
        break;
      }
    }
    const glyphHeight = bottom - top;
    if (glyphHeight < 3) return [];
    return [selected.map(({ left, right }) => {
      const glyphWidth = right - left;
      const pixels = new Uint8Array(sampleWidth * sampleHeight);
      for (let y = 0; y < sampleHeight; y++) {
        const sourceY = top + Math.floor((y + .5) * glyphHeight / sampleHeight);
        for (let x = 0; x < sampleWidth; x++) {
          const sourceX = left + Math.floor((x + .5) * glyphWidth / sampleWidth);
          pixels[y * sampleWidth + x] = ink[sourceY * width + sourceX];
        }
      }
      return { pixels, aspect: glyphWidth / glyphHeight };
    })];
  });
}

function distance(a, b) {
  let difference = 0;
  for (let i = 0; i < a.pixels.length; i++) difference += a.pixels[i] !== b.pixels[i];
  return difference / a.pixels.length + Math.abs(a.aspect - b.aspect) * .2;
}

export function addGlyphCandidates(rows) {
  const references = new Map();
  for (const { amount, glyphs } of rows) {
    if (!amount) continue;
    for (const group of glyphs) {
      if (group.length !== amount.length) continue;
      for (const [index, character] of [...amount].entries()) {
        if (!references.has(character)) references.set(character, []);
        references.get(character).push(group[index]);
      }
    }
  }
  if (references.size < 10 || rows.filter(row => !row.amount).length > 10) return;
  for (const row of rows) {
    if (row.amount) continue;
    const candidates = new Map();
    for (const group of row.glyphs) {
      for (const mergedSeparator of [false, true]) {
        let reads = [{ text: '', score: 0 }];
        for (const [index, glyph] of group.entries()) {
          const separator = !mergedSeparator && index === group.length - 3;
          const ranked = [...references].filter(([character]) => separator ? character === ',' : /^\d$/.test(character))
            .map(([character, samples]) => ({ text: character, score: Math.min(...samples.map(sample => distance(glyph, sample))) }))
            .filter(item => item.score <= .43).sort((a, b) => a.score - b.score).slice(0, 3);
          reads = reads.flatMap(read => ranked.map(item => ({ text: read.text + item.text, score: read.score + item.score })))
            .sort((a, b) => a.score - b.score).slice(0, 12);
        }
        for (const read of reads) {
          const value = mergedSeparator ? read.text.slice(0, -2) + ',' + read.text.slice(-2) : read.text;
          if (!/^[1-9]\d*,\d{2}$/.test(value)) continue;
          const score = read.score / group.length + (mergedSeparator ? .06 : 0);
          candidates.set(value, Math.min(score, candidates.get(value) ?? Infinity));
        }
      }
    }
    row.observed.push(...[...candidates].sort((a, b) => a[1] - b[1]).slice(0, 16).map(([value]) => value));
  }
}
