import assert from 'node:assert/strict';
import { test } from 'node:test';
import { columnRanges } from '../preview/column-image.mjs';

test('identifica quatro painéis delimitados por corredores claros', () => {
  const width = 800;
  const height = 600;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const gutters = new Set([197,198,199,200,201,202,397,398,399,400,401,402,597,598,599,600,601,602]);
  for (let y = 30; y < 500; y += 21) {
    for (let x = 5; x < width - 7; x++) {
      if (gutters.has(x)) continue;
      const offset = (y * width + x) * 4;
      data.fill(0, offset, offset + 3);
    }
  }
  assert.deepEqual(columnRanges({ data, width, height }).map(range => range.width), [200,200,200,200]);
  assert.deepEqual(columnRanges({ data, width: 400, height }), []);
});
