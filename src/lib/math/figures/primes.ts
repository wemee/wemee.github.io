/** 質數那十一件的小圖：夜路畫在方格紙上，還有路邊的十扇門 */
import { clamp } from '@/lib/kit';
import { isPrime } from '../primes/numbers';
import { lcg } from './maths';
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

/* ---------------- 17：五盞都亮，第六盞不亮 ---------------- */

const FERMAT = ['3', '5', '17', '257', '65537', '?'];
const fermat: Figure = {
  view: { x: [-7.2, 7.2], y: [-4.5, 4.7] },
  seconds: 6,
  draw(p, k) {
    p.grid('square');
    p.line([-7, -2.4], [7, -2.4], { seed: 1 });
    const lit = Math.min(5, 1 + Math.floor(k * 6));
    FERMAT.forEach((name, i) => {
      const x = -5.75 + i * 2.3, top = 1.9 + (i % 2) * 0.5, on = i < lit;
      if (on) p.poly([[x - 0.3, top], [x + 0.3, top], [x + 1.05, -2.4], [x - 1.05, -2.4]], { fill: YELLOW, stroke: false, seed: i + 2 });
      p.line([x, -2.4], [x, top], { seed: 10 + i, width: 3 });
      p.circle([x, top + 0.45], 0.62, { pen: i < 5 ? 'ink' : 'red', fill: on ? YELLOW : i < 5 ? undefined : 'ink', seed: 20 + i });
      if (on) p.dot([x, top + 0.45], { color: YELLOW, r: 0.5 * p.ux, seed: i });
      p.text(name, [x, -3.3], { pen: i < 5 ? 'ink' : 'red', size: Math.min((i < 5 ? 0.8 : 1.5) * p.ux, i < 5 ? 19 : 34), align: 'center' });
    });
  },
};

/* ---------------- 127：號碼機吐一張棋盤，最後一列全暗就中了 ---------------- */

const SQUARES = 8;
const ticket: Figure = {
  view: { x: [-7.2, 7.2], y: [-4.5, 4.7] },
  seconds: 6,
  loop: 'again',
  draw(p, k) {
    p.grid('dots');
    const rows = Math.min(SQUARES, 4 + Math.floor(k * 8)), won = k > 0.55;
    const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y - h], [x, y - h]];
    // 紅色號碼機和吐出來的那張票
    p.poly(box(-6.6, 2.2, 3.8, 5.4), { pen: 'red', fill: 'red', seed: 2, width: 3 });
    p.poly(box(-5.9, 0.2, 2.4, 2.2), { fill: '#ffffff', seed: 3 });
    p.text('127', [-4.7, -0.9], { size: 1.1 * p.ux, align: 'center' });
    p.circle([-4.7, 3.2], 0.85, { pen: won ? 'red' : 'pencil', fill: won ? YELLOW : undefined, seed: 4 });
    if (won) {
      p.dot([-4.7, 3.2], { color: YELLOW, r: 0.7 * p.ux, seed: 5 });
      for (let i = 0; i < 7; i++) {
        const a = (i / 6) * Math.PI, c = Math.cos(a), s = Math.sin(a);
        p.line([-4.7 + c * 1.2, 3.2 + s * 1.1], [-4.7 + c * 1.8, 3.2 + s * 1.6], { pen: 'red', seed: 30 + i });
      }
    }
    const random = lcg(127), cell = 0.95;
    for (let row = 0; row < SQUARES; row++) {
      for (let col = 0; col < SQUARES; col++) {
        const bright = random() < 0.5 && row < SQUARES - 1;
        if (row >= rows) continue;
        const x = -1.4 + col * cell, y = 4 - row * cell;
        p.poly(box(x, y, cell, cell), { fill: bright ? YELLOW : 'ink', stroke: false, seed: row * 8 + col });
        p.dot([x + cell / 2, y - cell / 2], { pen: 'ink', color: bright ? YELLOW : undefined, r: 0.36 * p.ux, seed: row + col });
      }
    }
    if (won) p.poly(box(-1.5, 4 - (SQUARES - 1) * cell + 0.05, SQUARES * cell + 0.2, cell + 0.1), { pen: 'red', seed: 40, width: 3 });
  },
};

/* ---------------- 181：8 和 1 拼出一個人，改一格就是質數 ---------------- */

const FACE = [
  '....8888....',
  '...888888...',
  '...888888...',
  '....8888....',
  '.....88.....',
  '..88888888..',
  '.8..8888..8.',
  '8...8888...8',
  '....8888....',
  '...88..88...',
  '..88....88..',
];
const portrait: Figure = {
  view: { x: [-7.2, 7.2], y: [-4.5, 4.7] },
  seconds: 5,
  draw(p, k) {
    p.grid('square');
    const cell = 0.78, x0 = -6 * cell, y0 = 4.4, changed = k > 0.6;
    FACE.forEach((line, row) => [...line].forEach((c, col) => {
      const x = x0 + (col + 0.5) * cell, y = y0 - (row + 0.5) * cell;
      const hit = changed && row === 7 && col === 11;
      const on = c === '8';
      if (on) p.dot([x, y], { color: YELLOW, r: 0.46 * cell * p.ux, seed: row * 12 + col });
      p.text(hit ? '9' : on ? '8' : '1', [x, y], { pen: hit ? 'red' : on ? 'ink' : 'pencil', size: cell * p.ux * 1.05, align: 'center', baseline: 'middle', halo: false });
      if (hit) p.circle([x, y], 0.6, { pen: 'red', seed: 7, width: 3 });
    }));
  },
};

/* ---------------- 561：大衣和面具底下，是 3、11、17 ---------------- */

const court: Figure = {
  view: { x: [-7.2, 7.2], y: [-4.5, 4.7] },
  seconds: 5,
  draw(p, k) {
    p.grid('square');
    const open = clamp((k - 0.55) / 0.35, 0, 1);
    // 大衣
    p.poly([[-1.3, 1.6], [1.3, 1.6], [2.7, -3.9], [-2.7, -3.9]], { fill: 'ink', seed: 2, width: 3.5 });
    // 敞開以後看得到裡面疊著三個
    if (open) {
      const gap = 1.5 * open;
      p.poly([[0, 1.3], [gap, -3.9], [-gap, -3.9]], { fill: '#ffffff', seed: 3 });
      p.poly([[0, 1.3], [gap, -3.9], [-gap, -3.9]], { pen: 'pencil', seed: 4 });
      ['3', '11', '17'].forEach((n, i) => {
        if (open > 0.4) p.text(n, [0, -0.7 - i * 1.15], { pen: 'red', size: (0.7 + i * 0.12) * p.ux, align: 'center', baseline: 'middle' });
      });
    } else p.line([0, 1.3], [0, -3.9], { pen: 'pencil', seed: 5 });
    // 白面具和帽子
    p.circle([0, 2.75], [1.05, 1.2], { fill: '#ffffff', seed: 6 });
    p.dot([-0.4, 3], { r: 0.17 * p.ux, seed: 7 });
    p.dot([0.4, 3], { r: 0.17 * p.ux, seed: 8 });
    p.line([-0.4, 2.2], [0.4, 2.2], { seed: 9 });
    p.line([-1.7, 3.75], [1.7, 3.75], { seed: 10, width: 6 });
    p.poly([[-0.9, 3.8], [-0.7, 4.55], [0.7, 4.55], [0.9, 3.8]], { fill: 'ink', close: false, seed: 11 });
    // 舉著的牌子
    p.line([1.2, 0.4], [3.6, 0], { seed: 12, width: 6 });
    p.line([4.4, -1.4], [4.4, 0.9], { seed: 13, width: 3 });
    p.poly([[2.6, 3.1], [6.6, 3.1], [6.6, 0.7], [2.6, 0.7]], { fill: YELLOW, seed: 14, width: 3 });
    p.text('561', [4.6, 1.9], { pen: 'red', size: 1.7 * p.ux, align: 'center', baseline: 'middle', halo: false });
  },
};

/* ---------------- 11：改錯一碼，轉盤就停不回 0 ---------------- */

const CODE = '0306406152'; // 這串是對的
const TYPO = 4;
const isbn: Figure = {
  view: { x: [-7.2, 7.2], y: [-4.5, 4.7] },
  seconds: 6,
  draw(p, k) {
    p.grid('square');
    [...CODE].forEach((c, i) => {
      const x = -6.5 + i * 1.3, wrong = i === TYPO, digit = wrong ? 9 : Number(c);
      p.poly([[x, 4.3], [x + 1.15, 4.3], [x + 1.15, 2.3], [x, 2.3]], { pen: wrong ? 'red' : 'ink', fill: wrong ? YELLOW : '#ffffff', seed: i + 1, width: wrong ? 3.5 : 2 });
      p.text(String(digit), [x + 0.58, 3.3], { pen: wrong ? 'red' : 'ink', size: 1.25 * p.ux, align: 'center', baseline: 'middle', halo: false });
    });
    // 十一格的轉盤，指針停回最上面那格才放行
    const cy = -1.2, at = (n: number, r: number): Pt => {
      const a = Math.PI / 2 - (n / 11) * Math.PI * 2;
      return [r * Math.cos(a), cy + r * Math.sin(a)];
    };
    p.circle([0, cy], 3, { fill: '#ffffff', seed: 20, width: 3 });
    for (let n = 0; n < 11; n++) p.dot(at(n, 2.45), { color: n ? undefined : YELLOW, r: (n ? 0.16 : 0.42) * p.ux, seed: n });
    // 改錯以後總和除 11 餘 8，指針往那裡轉，不經過 0
    p.line([0, cy], at(4 + 4 * clamp(k / 0.6, 0, 1), 2.2), { pen: 'red', seed: 21, width: 5 });
    p.dot([0, cy], { r: 0.3 * p.ux, seed: 22 });
    if (k > 0.3) p.text('✗', [5, cy], { pen: 'red', size: 2.6 * p.ux, align: 'center', baseline: 'middle' });
  },
};

/* ---------------- 53：兩疊牌一張一張交錯下來 ---------------- */

const CARDS = ['#d9402b', '#e8802a', '#f2c230', '#8ab536', '#2f9e6e', '#2b93b5', '#3566c0', '#6a4fb5', '#a8428f', '#d63f6a'];
const shuffle: Figure = {
  view: { x: [-7.2, 7.2], y: [-4.5, 4.7] },
  seconds: 5,
  draw(p, k) {
    p.grid('dots');
    // 只演中間那一段，兩邊永遠還各剩幾張
    const fallen = 2 + 5 * k, half = CARDS.length / 2;
    // 由下往上：右、左、右、左……
    const order = Array.from({ length: CARDS.length }, (_, i) => (i % 2 ? (i - 1) / 2 : half + i / 2));
    order.forEach((card, i) => {
      const left = card < half, t = clamp(fallen - i, 0, 1);
      const from: Pt = [left ? -4.6 : 4.6, 3.9 - (card % half) * 0.85], to: Pt = [left ? -0.45 : 0.45, -4 + i * 0.68];
      const x = from[0] + (to[0] - from[0]) * t, y = from[1] + (to[1] - from[1]) * t;
      p.line([x - 1.9, y], [x + 1.9, y], { color: CARDS[card]!, seed: card + 1, width: 0.6 * p.uy, taper: 0 });
    });
  },
};

/* ---------------- 7393：蛇盤在燈柱上，整條讀起來是質數 ---------------- */

const snake: Figure = {
  view: { x: [-7.2, 7.2], y: [-4.5, 4.7] },
  seconds: 5,
  draw(p, k) {
    p.grid('square');
    p.line([-6.5, -4], [6.5, -4], { seed: 1 });
    p.line([0, -4], [0, 3.4], { seed: 2, width: 7 });
    p.circle([0, 3.9], 0.6, { fill: YELLOW, seed: 3 });
    p.dot([0, 3.9], { color: YELLOW, r: 0.5 * p.ux, seed: 4 });
    // 頭在上面，從上往下讀
    const sway = Math.sin(k * Math.PI * 2) * 0.25;
    const body: Pt[] = [[-2.4 + sway, 2.1], [1.5, 0.7], [-1.5, -0.9], [1.5 - sway, -2.5]];
    p.curve([...body, [-0.2, -3.5], [-2.6, -3.4]], { width: 0.7 * p.ux, seed: 5, color: PENS.pencil.color });
    body.forEach(([x, y], i) => {
      p.circle([x, y], 0.95, { fill: YELLOW, seed: 10 + i, width: 3 });
      p.text('7393'[i]!, [x, y], { size: 1.3 * p.ux, align: 'center', baseline: 'middle', halo: false });
    });
    const [hx, hy] = body[0]!;
    p.dot([hx - 0.45, hy + 1.05], { r: 0.16 * p.ux, seed: 20 });
    p.dot([hx + 0.25, hy + 1.15], { r: 0.16 * p.ux, seed: 21 });
    p.line([hx - 0.9, hy], [hx - 2, hy - 0.2], { pen: 'red', seed: 22, width: 3 });
  },
};

export const primes: Record<string, Figure> = {
  primes: road, 'primes-91': stones, 'primes-65537': lock, 'primes-unsolved': board,
  'primes-17': fermat, 'primes-127': ticket, 'primes-181': portrait, 'primes-561': court,
  'primes-11': isbn, 'primes-53': shuffle, 'primes-7393': snake,
};
