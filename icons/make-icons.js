// Draws the logo on a 16 x 16 grid and saves it as PNG and SVG. Run: node icons/make-icons.js
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const COLOURS = { y: '#ffc247', k: '#2c1a4d', p: '#a77bf3', h: '#d9c4ff', w: '#ffffff', c: '#ff8fbd' };
// Mr Octi: purple (p) with a shine (h), dark lines and eyes (k), and pink cheeks (c).
const GRID = [
  'yyyyyyyyyyyyyyyy',
  'yyyyykkkkkkyyyyy',
  'yyykkppppppkkyyy',
  'yykphhpppppppkyy',
  'ykphhpppppppppky',
  'ykppkkppppkkppky',
  'ykppwkppppwkppky',
  'ykppkkppppkkppky',
  'ykpccpkppkpccpky',
  'yykppppkkppppkyy',
  'yykppppppppppkyy',
  'ykppkppppppkppky',
  'kppkykpkkpkykppk',
  'kpkyykpkkpkyykpk',
  'ykyyyykyykyyyyky',
  'yyyyyyyyyyyyyyyy',
];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function png(size) {
  const scale = size / 16;
  const rows = [];
  for (let y = 0; y < size; y++) {
    rows.push(0); // no filter
    for (let x = 0; x < size; x++) rows.push(...rgb(COLOURS[GRID[Math.floor(y / scale)][Math.floor(x / scale)]]));
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]);
}

for (const size of [16, 32, 48, 128, 512]) writeFileSync(new URL(`icon-${size}.png`, import.meta.url), png(size));
const squares = GRID.flatMap((row, y) => [...row].map((c, x) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${COLOURS[c]}"/>`));
writeFileSync(new URL('logo.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${squares.join('')}</svg>\n`);
