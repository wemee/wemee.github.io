/**
 * 把每件東西的剪影變成麥克筆描的一圈，寫進 outlines.ts。
 *
 *   node src/components/tools/wall/outline.mjs
 *
 * 改了 things.ts 的 `sil` 就要重跑（tools.test.ts 會提醒）。不在瀏覽器裡用 SVG 濾鏡即時算，
 * 是因為十張亂流濾鏡開場要將近一秒，每次亮燈又要再算一次；輪廓明明從頭到尾不會動。
 */
import { writeFileSync } from 'node:fs';
import sharp from 'sharp'; // 跟著 astro 裝進來的
import { SHEET, silKey, THINGS } from './things.ts';

const BOX = { x: -120, y: -40, w: 240, h: 280 };
const SCALE = 4;
const TOLERANCE = 0.16; // 單位跟圖一樣；一格洞距是 40

/** 平滑的雜訊，-1～1 */
const spot = (x, y, seed) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
function noise(x, y, seed) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
  const row = (k) => spot(i, k, seed) * (1 - u) + spot(i + 1, k, seed) * u;
  return row(j) * (1 - v) + row(j + 1) * v;
}
/** 手會抖：大的彎讓線歪一點，小的讓粗細不均。每件從不同的地方取雜訊，才不會歪得一模一樣 */
const shake = (seed) => ([x, y]) => [
  x + 2.6 * noise(x / 46, y / 46, seed) + 0.75 * noise(x / 9, y / 9, seed + 1),
  y + 2.6 * noise(x / 46, y / 46, seed + 2) + 0.75 * noise(x / 9, y / 9, seed + 3),
];

/** 剪影往外 7.75 的地方描一圈，線寬 3.25 */
const ring = (sil) => `<mask id="m" maskUnits="userSpaceOnUse" x="-120" y="-40" width="240" height="280">
    <g fill="#fff" stroke="#fff" stroke-width="22" stroke-linejoin="round">${sil}</g>
    <g fill="#000" stroke="#000" stroke-width="15.5" stroke-linejoin="round">${sil}</g>
  </mask><rect x="-120" y="-40" width="240" height="280" mask="url(#m)"/>`;
const dashes = (sil) => `<g fill="none" stroke="#000" stroke-width="3.6" stroke-dasharray="12 9" stroke-linecap="round">${sil}</g>`;

async function alphaOf(body) {
  const { x, y, w, h } = BOX;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * SCALE}" height="${h * SCALE}" viewBox="${x} ${y} ${w} ${h}">${body}</svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  return { at: (i, j) => (i < 0 || j < 0 || i >= info.width || j >= info.height ? 0 : data[j * info.width + i]), w: info.width, h: info.height };
}

/** marching squares：沿著透明度 128 的等高線走，實心永遠在同一側，所以外圈和內圈的面積正負相反 */
function contours({ at, w, h }) {
  const next = new Map();
  const cut = (a, b) => (128 - a) / (b - a);
  for (let j = -1; j < h; j++) {
    for (let i = -1; i < w; i++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const code = (a >= 128) | ((b >= 128) << 1) | ((c >= 128) << 2) | ((d >= 128) << 3);
      if (code === 0 || code === 15) continue;
      const side = {
        t: () => [`h${i},${j}`, i + cut(a, b), j],
        r: () => [`v${i + 1},${j}`, i + 1, j + cut(b, c)],
        b: () => [`h${i},${j + 1}`, i + cut(d, c), j + 1],
        l: () => [`v${i},${j}`, i, j + cut(a, d)],
      };
      const walks = { 1: ['lt'], 2: ['tr'], 3: ['lr'], 4: ['rb'], 5: ['lt', 'rb'], 6: ['tb'], 7: ['lb'], 8: ['bl'], 9: ['bt'], 10: ['tr', 'bl'], 11: ['br'], 12: ['rl'], 13: ['rt'], 14: ['tl'] }[code];
      for (const [from, to] of walks) {
        const [key, x, y] = side[from]();
        next.set(key, { x, y, to: side[to]()[0] });
      }
    }
  }
  const loops = [];
  while (next.size) {
    let [key] = next.keys();
    const loop = [];
    while (next.has(key)) {
      const p = next.get(key);
      next.delete(key);
      loop.push([(p.x + 0.5) / SCALE + BOX.x, (p.y + 0.5) / SCALE + BOX.y]);
      key = p.to;
    }
    loops.push(loop);
  }
  return loops;
}

const area = (p) => p.reduce((sum, [x, y], i) => sum + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0) / 2;

/** Ramer–Douglas–Peucker：拿掉看不出差別的點 */
function simplify(p) {
  const [a, b] = [p[0], p.at(-1)];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
  let far = 0;
  let at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / len;
    if (d > far) [far, at] = [d, i];
  }
  return far < TOLERANCE ? [a, b] : [...simplify(p.slice(0, at + 1)).slice(0, -1), ...simplify(p.slice(at))];
}

const n = (v) => String(+v.toFixed(1)).replace(/^(-?)0\./, '$1.');
function path(loop) {
  const half = loop.length >> 1; // 封閉曲線的頭尾是同一點，先切兩半再化簡
  const points = [...simplify(loop.slice(0, half + 1)).slice(0, -1), ...simplify([...loop.slice(half), loop[0]]).slice(0, -1)];
  let [px, py] = [0, 0];
  return `${points.map(([x, y], i) => {
    const [rx, ry] = [+x.toFixed(1), +y.toFixed(1)];
    const step = i ? `${n(rx - px)} ${n(ry - py)}` : `M${n(rx)} ${n(ry)}l`;
    [px, py] = [rx, ry];
    return step;
  }).join(' ').replace(/ -/g, '-').replace(/l /, 'l')}z`;
}

const out = {};
let seed = 0;
for (const [id, sil] of [...Object.entries(THINGS).map(([id, t]) => [id, t.sil]), ['yours', SHEET]]) {
  seed += 10;
  const loops = contours(await alphaOf(id === 'yours' ? dashes(sil) : ring(sil))).filter((l) => Math.abs(area(l)) > 1.5).map((l) => l.map(shake(seed)));
  const outer = Math.sign(area(loops.reduce((a, b) => (Math.abs(area(a)) > Math.abs(area(b)) ? a : b))));
  out[id] = {
    key: silKey(sil),
    line: loops.map(path).join(''),
    fill: id === 'yours' ? '' : loops.filter((l) => Math.sign(area(l)) !== outer).map(path).join(''),
  };
  console.log(id.padEnd(18), `${loops.length} 圈`, `${out[id].line.length} 字元`);
}
writeFileSync(
  new URL('./outlines.ts', import.meta.url),
  `/** outline.mjs 產生的，不要手改。line 是麥克筆那一圈，fill 是圈起來的範圍，key 用來發現剪影改過了 */\nexport const OUTLINES: Record<string, { key: string; line: string; fill: string }> = ${JSON.stringify(out, null, 2)};\n`,
);
