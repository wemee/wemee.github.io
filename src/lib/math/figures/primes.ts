/** 質數那四件的小圖：夜路畫在方格紙上，還有路邊的三扇門 */
import { clamp } from '@/lib/kit';
import { isPrime } from '../primes/numbers';
import { PENS, YELLOW, type Pt } from '../paper/pen';
import type { Plot } from '../paper/plot';
import type { Figure } from './types';

/* ---------------- 質數路 ---------------- */

/** 腳底在 (x, 0) 的小人，紅帽子 */
function walker(p: Plot, x: number, stride: number) {
  const swing = Math.sin(stride * Math.PI) * 0.34;
  p.line([x, 0.75], [x + swing, 0], { seed: 1, width: 3 });
  p.line([x, 0.75], [x - swing, 0], { seed: 2, width: 3 });
  p.line([x, 0.8], [x, 1.45], { pen: 'red', seed: 3, width: 0.26 * p.ux, taper: 0 });
  p.circle([x, 1.86], 0.3, { seed: 4, width: 2 });
  p.line([x - 0.3, 2.06], [x + 0.56, 2.06], { pen: 'red', seed: 5, width: 5, taper: 0 });
}

const road: Figure = {
  view: { x: [-5, 5], y: [-1.1, 4.3] },
  seconds: 12,
  draw(p, k) {
    const at = 11 + 26 * k; // 從 11 開始，身後才有燈
    p.grid('square');
    const { x: [left, right] } = p.box;
    p.line([left, 0], [right, 0], { seed: 7 });
    for (let n = Math.max(1, Math.ceil(at + left - 1)); n <= at + right + 1; n++) {
      const x = n - at, prime = isPrime(n), up = prime ? clamp((at - n) * 3 + 1, 0, 1) : 0;
      p.line([x, 0], [x, -0.14], { pen: 'pencil', seed: n });
      p.text(String(n), [x, -0.6], { pen: up ? 'red' : 'pencil', size: Math.min(0.5 * p.ux, 22), align: 'center' });
      if (!up) continue;
      const top = 3.3 * up;
      p.poly([[x - 0.12, top], [x + 0.12, top], [x + 0.85, 0], [x - 0.85, 0]], { fill: YELLOW, stroke: false, seed: n });
      p.poly([[x - 0.32, 0], [x - 0.32, top + 0.18], [x, top + 0.18]], { close: false, seed: n * 3 });
      p.dot([x, top], { color: YELLOW, r: 0.2 * p.ux, seed: n });
    }
    walker(p, 0, at);
  },
};

/* ---------------- 91：排成幾個一排 ---------------- */

const stones: Figure = {
  view: { x: [-7.2, 7.2], y: [-4.5, 4.7] },
  seconds: 7,
  draw(p, k) {
    p.grid('dots');
    // 頭尾剛好是排得滿的兩種：7 個一排、13 個一排
    const wide = Math.round(7 + 6 * k), rows = Math.ceil(91 / wide), left = 91 % wide;
    const cell = Math.min(12.4 / wide, 7.2 / rows), x0 = (-wide * cell) / 2, y0 = 3.2;
    if (!left) p.poly([[x0, y0], [-x0, y0], [-x0, y0 - rows * cell], [x0, y0 - rows * cell]], { pen: 'red', fill: YELLOW, seed: 3 });
    for (let i = 0; i < 91; i++) {
      const row = Math.floor(i / wide), over = left && row === rows - 1;
      p.dot([x0 + ((i % wide) + 0.5) * cell, y0 - (row + 0.5) * cell], { pen: over ? 'red' : 'ink', r: cell * p.ux * 0.32, seed: i });
    }
    p.text(left ? `91 ÷ ${wide} 餘 ${left}` : `91 = ${wide} × ${rows}`, [0, 3.95], { pen: left ? 'pencil' : 'red', size: Math.min(0.95 * p.ux, 26), align: 'center' });
  },
};

/* ---------------- 65537：兩個質數湊到一起，鎖就開 ---------------- */

const lock: Figure = {
  view: { x: [-7.2, 7.2], y: [-4.5, 4.7] },
  seconds: 5,
  draw(p, k) {
    p.grid('square');
    const shut = clamp(k / 0.7, 0, 1), open = clamp((k - 0.76) / 0.24, 0, 1);
    const y = 0.9 + open * 1.1;
    // 鎖環。開了以後右腳離開鎖身
    const hoop: Pt[] = [[-1.5, 0.4], [-1.5, y]];
    for (let i = 1; i < 12; i++) hoop.push([-1.5 * Math.cos((i / 12) * Math.PI), y + 1.6 * Math.sin((i / 12) * Math.PI)]);
    hoop.push([1.5, y], [1.5, 0.4 + open * 1.1]);
    p.curve(hoop, { width: 9, seed: 2, color: PENS.pencil.color });
    p.poly([[-2.6, 0.4], [2.6, 0.4], [2.6, -3.4], [-2.6, -3.4]], { fill: YELLOW, seed: 3, width: 3 });
    p.text('221', [0, -1.5], { size: 1.7 * p.ux, align: 'center', halo: false });
    for (const [side, n] of [[-1, '13'], [1, '17']] as const) {
      const near = side * (2.7 + 1.9 * (1 - shut)), far = near + side * 2.3;
      p.poly([[near, -0.4], [far, -0.4], [far, -2.6], [near, -2.6]], { pen: 'red', fill: open ? 'red' : undefined, seed: 9 + side });
      p.text(n, [(near + far) / 2, -1.5], { pen: 'red', size: 1.25 * p.ux, align: 'center', halo: false });
    }
  },
};

/* ---------------- 懸案：每個偶數拆成兩個質數，有幾種拆法 ---------------- */

const FAR = 420;
/** WAYS[i]：偶數 2i 拆成兩個質數相加，有幾種 */
export const WAYS = Array.from({ length: FAR / 2 + 1 }, (_, i) => {
  let ways = 0;
  for (let a = 2; a <= i; a++) if (isPrime(a) && isPrime(2 * i - a)) ways++;
  return ways;
});
const board: Figure = {
  view: { x: [-14, FAR + 14], y: [-2.5, Math.max(...WAYS) + 3], free: true },
  seconds: 7,
  draw(p, k) {
    p.grid('square');
    p.line([p.box.x[0], 0], [p.box.x[1], 0], { pen: 'pencil', seed: 1 });
    const to = Math.round(20 + (FAR / 2 - 20) * k);
    for (let i = 2; i <= to; i++) p.dot([2 * i, WAYS[i]!], { pen: i % 3 ? 'ink' : 'red', r: 2.6, seed: i });
    p.line([2 * to, 0], [2 * to, WAYS[to]!], { pen: 'pencil', seed: 5, dash: [4, 4] });
    p.dot([2 * to, WAYS[to]!], { color: YELLOW, r: 7, seed: 6 });
    p.text(`${2 * to} 有 ${WAYS[to]} 種拆法`, [0, p.box.y[1]], { size: 19, dy: 24 });
  },
};

export const primes: Record<string, Figure> = { primes: road, 'primes-91': stones, 'primes-65537': lock, 'primes-unsolved': board };
