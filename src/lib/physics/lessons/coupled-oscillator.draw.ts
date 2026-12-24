/**
 * 雙筆記錄器的畫面：一整面往下走的紙，兩個擺掛在紙前面，墨水從球底下流出來。
 * 純函式，給狀態就畫一張，不記東西。光從左上來、影子是硬邊的，和這一區的零件同一套。
 */
import { turned, type Pair } from './coupled-oscillator';
import type { Bench } from './coupled-oscillator.bench';

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

export const RED = '#c02b18';
export const BLUE = '#1f4f8c';
/** 一起走、對著走兩種推法的墨水，也是銅牌上的顏色 */
export const TOGETHER = '#1c6a4c';
export const APART = '#a85a0a';
const INK = '#26251f';

export interface Stage {
  w: number;
  h: number;
  small: boolean;
  /** 紙的左右邊 */
  paper: [number, number];
  /** 兩個擺的支點，也是紙上兩條線的中心 */
  pivot: Pair;
  top: number;
  rod: number;
  /** 拉到底是幾 px */
  reach: number;
  bob: number;
  /** 筆架那根橫桿，以及筆尖 */
  rail: number;
  nib: number;
  /** 紙一秒走幾 px */
  speed: number;
  /** 桌面：從這裡開始紙垂到桌子前面 */
  desk: number;
}

export function stageOf(w: number, h: number): Stage {
  const small = w < 480;
  const edge = small ? 15 : 38;
  const left = edge;
  const right = w - edge;
  const span = right - left;
  const top = small ? 34 : 54;
  const rod = small ? 172 : 268;
  const rail = top + rod + (small ? 34 : 52);
  return {
    w, h, small,
    paper: [left, right],
    pivot: [left + span * 0.27, right - span * 0.27],
    top, rod,
    reach: span * (small ? 0.158 : 0.166),
    bob: small ? 17 : 27,
    rail,
    nib: rail + (small ? 15 : 21),
    speed: small ? 20 : 30,
    desk: h - (small ? 30 : 58),
  };
}

export interface Look {
  /** 指針：0 全在紅的、1 全在藍的。畫面自己做阻尼，所以從外面給 */
  needle: number;
  /** 正在找的時候，錶面中間那一段會塗綠 */
  zone: boolean;
  /** 滑過或抓著哪一顆 */
  hot?: boolean[];
  font?: string;
}

const place = (st: Stage, bench: Bench, x: Pair) => {
  const pens = turned(x, bench.angle);
  return {
    bobs: x.map((v, i) => {
      const bx = st.pivot[i] + v * st.reach;
      const drop = Math.sqrt(st.rod ** 2 - (v * st.reach) ** 2);
      return { x: bx, y: st.top + drop };
    }),
    pens: pens.map((v, i) => st.pivot[i] + v * st.reach),
  };
};
/**
 * 手指碰到哪一顆：球本身，或那根桿子的下半截。
 * 晃著的時候球一秒跑五格，看到了再按下去它已經走了，所以按在它來回掃過的範圍裡都算抓到。
 */
export function touching(st: Stage, bench: Bench, p: { x: number; y: number }): 0 | 1 | null {
  const reach = Math.max(34, st.bob * 1.35);
  const far = place(st, bench, bench.sim.x).bobs.map((b, i) => {
    const [ax, ay] = [st.pivot[i] + (b.x - st.pivot[i]) * 0.45, st.top + (b.y - st.top) * 0.45];
    const t = Math.max(0, Math.min(1, ((p.x - ax) * (b.x - ax) + (p.y - ay) * (b.y - ay)) / ((b.x - ax) ** 2 + (b.y - ay) ** 2)));
    return Math.hypot(ax + (b.x - ax) * t - p.x, ay + (b.y - ay) * t - p.y);
  });
  const i = far[0] < far[1] ? 0 : 1;
  if (far[i] < reach) return i;
  if (!bench.running || p.y < st.top + st.rod * 0.6 || p.y > st.top + st.rod + reach) return null;
  const swept = st.pivot.findIndex((x) => Math.abs(p.x - x) < st.reach + st.bob);
  return swept < 0 ? null : (swept as 0 | 1);
}

const mix = (a: string, b: string, t: number) => {
  const n = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t)).join(' ')})`;
};
/** 角度一轉，兩支筆記的就不再是「紅球」「藍球」，顏色跟著換 */
export const inks = (angle: number): [string, string] => {
  const t = Math.min(1, Math.sin(2 * angle) ** 2);
  return [mix(RED, TOGETHER, t), mix(BLUE, APART, t)];
};

export function drawBench(g: G, bench: Bench, st: Stage, look: Look) {
  g.clearRect(0, 0, st.w, st.h);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const now = place(st, bench, bench.sim.x);
  posts(g, st);
  sheet(g, bench, st, look);
  shadows(g, st, now.bobs);
  meter(g, st, look);
  rail(g, st);
  links(g, st, bench, now);
  hang(g, st, bench, now.bobs, look);
  housing(g, st);
}

/* ---------------- 架子 ---------------- */

function bar(g: G, x: number, y: number, w: number, h: number, stops: [number, string][], across = false) {
  const grad = across ? g.createLinearGradient(x, 0, x + w, 0) : g.createLinearGradient(0, y, 0, y + h);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
}
const STEEL: [number, string][] = [[0, '#6d685c'], [0.18, '#f2eee1'], [0.36, '#cdc7b8'], [0.62, '#8d887a'], [1, '#4c483d']];

function posts(g: G, st: Stage) {
  const w = st.small ? 7 : 14;
  for (const side of [0, 1]) {
    const x = side ? st.w - (st.small ? 3 : 10) - w : st.small ? 3 : 10;
    bar(g, x, st.top - 10, w, st.desk - st.top + 10, STEEL, true);
    // 腳座
    const foot = st.small ? 14 : 34;
    g.fillStyle = '#1f1e18';
    g.beginPath();
    g.roundRect(x + w / 2 - foot / 2, st.desk - 12, foot, 14, [4, 4, 0, 0]);
    g.fill();
  }
}

/** 上面的紙捲箱：一根黑色的鑄鐵橫樑，紙從底下吐出來 */
function housing(g: G, st: Stage) {
  const h = st.top;
  const inset = st.small ? 0 : 0;
  g.fillStyle = 'rgb(40 30 15 / .22)';
  g.fillRect(st.paper[0], h, st.paper[1] - st.paper[0], st.small ? 6 : 10);
  bar(g, inset, 0, st.w - inset * 2, h, [[0, '#8f3f2a'], [0.05, '#d98a6c'], [0.09, '#a9543c'], [0.7, '#8c3f2b'], [0.9, '#6b2c1d'], [1, '#3f170e']]);
  // 兩端的紙捲軸頭
  const r = h * 0.33;
  for (const x of [h * 0.55, st.w - h * 0.55]) {
    g.fillStyle = '#2b1510';
    g.beginPath(); g.arc(x + 1, h / 2 + 2, r + 3, 0, TAU); g.fill();
    g.fillStyle = '#b9ae95';
    g.beginPath(); g.arc(x, h / 2, r, 0, TAU); g.fill();
    g.fillStyle = '#efe8d6';
    g.beginPath(); g.arc(x - r * 0.12, h / 2 - r * 0.14, r * 0.74, 0, TAU); g.fill();
    g.save();
    g.translate(x, h / 2);
    g.rotate(0.6);
    g.fillStyle = '#4a4538';
    g.fillRect(-r * 0.62, -r * 0.13, r * 1.24, r * 0.26);
    g.restore();
  }
  // 錶的名牌
  const name = '力氣在誰身上';
  g.font = `500 ${st.small ? 13 : 16}px 'Noto Sans TC', 'PingFang TC', sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.letterSpacing = st.small ? '1px' : '3px';
  g.fillStyle = 'rgb(40 12 5 / .7)';
  g.fillText(name, st.w / 2 + 1, h / 2 - 1);
  g.fillStyle = '#f6e6cf';
  g.fillText(name, st.w / 2 + 1, h / 2);
  g.letterSpacing = '0px';
  // 支點的銅座
  for (const x of st.pivot) {
    const w = st.small ? 26 : 44;
    const d = st.small ? 11 : 17;
    g.fillStyle = 'rgb(0 0 0 / .3)';
    g.beginPath(); g.roundRect(x - w / 2 + 2, h - d + 4, w, d * 1.6, 4); g.fill();
    g.fillStyle = '#8a6420';
    g.beginPath(); g.roundRect(x - w / 2, h - d, w, d * 1.6, 4); g.fill();
    g.fillStyle = '#d6a646';
    g.beginPath(); g.roundRect(x - w / 2, h - d, w, d * 1.6 - 3, 4); g.fill();
    g.fillStyle = '#f6dc97';
    g.fillRect(x - w / 2 + 3, h - d + 1.5, w - 6, 2);
    g.fillStyle = '#4a3410';
    g.beginPath(); g.arc(x, h, st.small ? 3 : 4.6, 0, TAU); g.fill();
  }
}

/** 筆架的橫桿：有公分刻度，夾子就是筆座底下的煞車 */
function rail(g: G, st: Stage) {
  const y = st.rail;
  const h = st.small ? 8 : 12;
  g.fillStyle = 'rgb(60 40 15 / .2)';
  g.fillRect(st.paper[0], y + h, st.paper[1] - st.paper[0], st.small ? 4 : 7);
  bar(g, 0, y - h / 2, st.w, h, [[0, '#f5f1e5'], [0.25, '#d5cfbf'], [0.7, '#a29c8b'], [1, '#6c6759']]);
  const cap = st.small ? 13 : 32;
  for (const x of [0, st.w - cap]) {
    g.fillStyle = '#1f1e18';
    g.beginPath(); g.roundRect(x, y - h * 0.95, cap, h * 1.9, 3); g.fill();
    g.fillStyle = '#4d4a3e';
    g.fillRect(x + 2, y - h * 0.95 + 1.5, cap - 4, 2);
  }
  g.strokeStyle = 'rgb(30 28 20 / .72)';
  g.lineWidth = st.small ? 1 : 1.4;
  g.beginPath();
  for (const c of st.pivot) {
    for (let n = -6; n <= 6; n++) {
      const x = c + (n / 6) * st.reach;
      g.moveTo(x, y - h / 2 + 1);
      g.lineTo(x, y - h / 2 + (n % 3 ? h * 0.4 : h * 0.8));
    }
  }
  g.stroke();
}

/* ---------------- 紙 ---------------- */

function sheet(g: G, bench: Bench, st: Stage, look: Look) {
  const [x0, x1] = st.paper;
  const { speed, nib, h, small } = st;
  const yOf = (s: number) => nib + (bench.s - s) * speed;
  const margin = small ? 13 : 26;
  const end = h - (small ? 5 : 9);

  g.save();
  // 紙的影子
  g.fillStyle = 'rgb(20 26 18 / .2)';
  g.fillRect(x0 + (small ? 3 : 7), st.top, x1 - x0, end - st.top + (small ? 0 : 1));
  g.beginPath();
  g.moveTo(x0, st.top - 4);
  g.lineTo(x1, st.top - 4);
  g.lineTo(x1, end);
  // 上一個人撕走的地方
  const teeth = small ? 44 : 60;
  for (let n = teeth; n >= 0; n--) g.lineTo(x0 + ((x1 - x0) * n) / teeth, end - (n % 2 ? (small ? 3 : 5) : 0));
  g.closePath();
  g.clip();
  g.fillStyle = '#f7f1df';
  g.fillRect(x0, 0, x1 - x0, h);

  // 橫線每秒一條，跟著紙走；直線不動，兩公分一條
  g.lineWidth = 1;
  g.strokeStyle = '#ecd9ba';
  g.beginPath();
  for (const c of st.pivot) for (let n = -6; n <= 6; n += 1) { const x = Math.round(c + (n / 6) * st.reach) + 0.5; g.moveTo(x, 0); g.lineTo(x, h); }
  g.stroke();
  const first = Math.floor(bench.s - (h - nib) / speed);
  const last = Math.ceil(bench.s + nib / speed);
  for (let n = first; n <= last; n++) {
    g.strokeStyle = n % 5 ? '#ecd9ba' : '#d9b98c';
    g.lineWidth = n % 5 ? 1 : 1.6;
    const y = yOf(n);
    g.beginPath(); g.moveTo(x0 + margin, y); g.lineTo(x1 - margin, y); g.stroke();
  }
  g.strokeStyle = '#d9b98c';
  g.lineWidth = 1.4;
  g.beginPath();
  for (const x of [x0 + margin, x1 - margin]) { g.moveTo(x, 0); g.lineTo(x, h); }
  g.stroke();
  // 齒孔
  const gap = speed / 2;
  g.fillStyle = '#6f6a55';
  for (let n = first * 2; n <= last * 2; n++) {
    const y = yOf(n / 2);
    for (const x of [x0 + margin / 2, x1 - margin / 2]) { g.beginPath(); g.arc(x, y, Math.min(gap * 0.2, small ? 2.4 : 4), 0, TAU); g.fill(); }
  }

  marks(g, bench, st, look, yOf, 'line');
  // 墨水
  const colors = inks(bench.angle);
  const hidden = bench.s - (h - nib) / speed - 0.5;
  g.lineWidth = small ? 1.9 : 2.7;
  g.save();
  g.globalCompositeOperation = 'multiply';
  // 紙出了機器會垂到桌子前面，那一截照樣是同一張紙
  for (const i of [0, 1]) {
    g.strokeStyle = colors[i];
    g.beginPath();
    let on = false;
    for (let n = bench.ink.length - 1; n >= 0; n--) {
      const dot = bench.ink[n];
      const x = st.pivot[i] + turned(dot.x, bench.angle)[i] * st.reach;
      const y = yOf(dot.s);
      if (on) g.lineTo(x, y);
      else g.moveTo(x, y);
      on = true;
      if (dot.s < hidden) break;
    }
    g.stroke();
  }
  g.restore();
  marks(g, bench, st, look, yOf, 'stamp');

  // 紙在桌緣折下去：折線一條細影，垂下去的那截整片暗一點
  const { desk } = st;
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#e6d9bd';
  g.fillRect(x0, desk, x1 - x0, h - desk);
  g.fillStyle = '#d2bf98';
  g.fillRect(x0, desk, x1 - x0, small ? 2 : 3);
  g.restore();
}

function marks(g: G, bench: Bench, st: Stage, look: Look, yOf: (s: number) => number, kind: 'line' | 'stamp') {
  const [x0, x1] = st.paper;
  const font = look.font ?? "'Chiron GoRound TC', 'Huninn', 'PingFang TC', sans-serif";
  const mid = (x0 + x1) / 2;
  for (const mark of bench.marks) {
    if (mark.kind !== kind) continue;
    const y = yOf(mark.s);
    if (y < st.top - 30 || y > st.h + 60) continue;
    if (mark.kind === 'line') {
      g.strokeStyle = '#d32c1a';
      g.lineWidth = st.small ? 2.2 : 3.2;
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      g.fillStyle = '#d32c1a';
      for (const [x, d] of [[x0, 1], [x1, -1]]) {
        const k = st.small ? 7 : 12;
        g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + d * k * 1.3, y); g.lineTo(x, y + k); g.fill();
      }
      if (!mark.text) continue;
      g.font = `700 ${st.small ? 13 : 17}px ${font}`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      const w = g.measureText(mark.text).width;
      g.fillStyle = '#f7f1df';
      g.fillRect(mid - w / 2 - 7, y + (st.small ? 3 : 5), w + 14, st.small ? 18 : 23);
      g.fillStyle = '#b81f0f';
      g.fillText(mark.text, mid, y + (st.small ? 17 : 23));
    } else {
      const size = st.small ? 19 : 30;
      g.save();
      g.translate(mid, y + (st.small ? 46 : 74));
      g.rotate(-0.09);
      g.font = `700 ${size}px ${font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const w = g.measureText(mark.text).width + size * 0.9;
      const color = mark.good ? '#c9301c' : '#5b5747';
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = 0.9;
      g.strokeStyle = g.fillStyle = color;
      g.lineWidth = st.small ? 2.4 : 3.6;
      g.beginPath(); g.roundRect(-w / 2, -size * 0.85, w, size * 1.7, 4); g.stroke();
      if (mark.good) {
        g.lineWidth = 1.2;
        const k = st.small ? 3.4 : 5.5;
        g.beginPath(); g.roundRect(-w / 2 + k, -size * 0.85 + k, w - k * 2, size * 1.7 - k * 2, 2); g.stroke();
      }
      g.fillText(mark.text, 0, size * 0.04);
      g.restore();
    }
  }
}

/* ---------------- 擺 ---------------- */

function coil(g: G, a: { x: number; y: number }, b: { x: number; y: number }, turns: number, r: number, width: number) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const lead = Math.min(16, len * 0.1);
  const at = (d: number, off: number): Pair => [a.x + ux * d - uy * off, a.y + uy * d + ux * off];
  const body = len - lead * 2;
  // 後半圈先畫、前半圈後畫，看起來才是一圈一圈的
  for (const front of [false, true]) {
    g.beginPath();
    if (!front) {
      g.moveTo(a.x, a.y); g.lineTo(...at(lead, 0));
      g.moveTo(b.x, b.y); g.lineTo(...at(len - lead, 0));
    }
    for (let n = 0; n < turns; n++) {
      const d = lead + (body * n) / turns;
      const next = body / turns;
      if (front) { g.moveTo(...at(d, -r)); g.lineTo(...at(d + next * 0.5, r)); }
      else { g.moveTo(...at(d + next * 0.5, r)); g.lineTo(...at(d + next, n === turns - 1 ? 0 : -r)); }
    }
    g.strokeStyle = '#2a2820';
    g.lineWidth = width + 1.8;
    g.stroke();
    g.strokeStyle = front ? '#ddd8c8' : '#7d796b';
    g.lineWidth = width;
    g.stroke();
  }
}

function shadows(g: G, st: Stage, bobs: { x: number; y: number }[]) {
  const [dx, dy] = st.small ? [6, 7] : [12, 13];
  g.save();
  g.beginPath();
  g.rect(st.paper[0], st.top, st.paper[1] - st.paper[0], st.rail - st.top);
  g.clip();
  g.strokeStyle = g.fillStyle = 'rgb(70 48 18 / .17)';
  g.lineWidth = st.small ? 3 : 5;
  bobs.forEach((b, i) => {
    g.beginPath(); g.moveTo(st.pivot[i] + dx, st.top + dy); g.lineTo(b.x + dx, b.y + dy); g.stroke();
    g.beginPath(); g.arc(b.x + dx, b.y + dy, st.bob, 0, TAU); g.fill();
  });
  g.restore();
}

/** 球和筆的連桿。角度是 0 時一顆球直接頂著一支筆；轉開之後兩顆球都牽著兩支筆，線的粗細就是各佔幾分 */
function links(g: G, st: Stage, bench: Bench, now: ReturnType<typeof place>) {
  const c = Math.cos(bench.angle);
  const s = Math.sin(bench.angle);
  const weight = [[c, s], [-s, c]];
  const thick = st.small ? 3 : 4.6;
  const colors = inks(bench.angle);
  now.pens.forEach((x, pen) => {
    now.bobs.forEach((b, i) => {
      const w = Math.abs(weight[pen][i]);
      if (w < 0.02) return;
      g.strokeStyle = i ? BLUE : RED;
      g.globalAlpha = bench.angle ? 0.35 + 0.5 * w : 1;
      if (!bench.angle) g.strokeStyle = '#3a382f';
      g.lineWidth = thick * w;
      g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(x, st.rail); g.stroke();
    });
    g.globalAlpha = 1;
    // 筆座
    const w = st.small ? 24 : 38;
    const h = st.small ? 15 : 22;
    g.fillStyle = 'rgb(60 40 15 / .28)';
    g.fillRect(x - w / 2 + 3, st.rail - h / 2 + 4, w, h);
    g.fillStyle = '#8a6420';
    g.beginPath(); g.roundRect(x - w / 2, st.rail - h / 2, w, h, 3); g.fill();
    g.fillStyle = '#d6a646';
    g.beginPath(); g.roundRect(x - w / 2, st.rail - h / 2, w, h - 3, 3); g.fill();
    g.fillStyle = '#f6dc97';
    g.fillRect(x - w / 2 + 2, st.rail - h / 2 + 1.5, w - 4, 2);
    // 筆尖
    g.fillStyle = colors[pen];
    g.beginPath();
    g.moveTo(x - w * 0.2, st.rail + h / 2 - 3);
    g.lineTo(x + w * 0.2, st.rail + h / 2 - 3);
    g.lineTo(x, st.nib + 1);
    g.fill();
  });
  // 夾子：煞車扳下去就是紅的
  bench.sim.held.forEach((held, i) => {
    if (!held || bench.angle) return;
    const x = now.pens[i];
    const k = st.small ? 0.62 : 1;
    g.fillStyle = '#5f1409';
    g.beginPath(); g.roundRect(x - 13 * k, st.rail - 7 * k, 26 * k, 13 * k, 3); g.fill();
    g.fillStyle = '#d8351f';
    g.beginPath(); g.roundRect(x - 13 * k, st.rail - 8 * k, 26 * k, 11 * k, 3); g.fill();
    g.fillStyle = 'rgb(255 255 255 / .55)';
    g.fillRect(x - 10 * k, st.rail - 6.5 * k, 20 * k, 1.8);
  });
}

function hang(g: G, st: Stage, bench: Bench, bobs: { x: number; y: number }[], look: Look) {
  const t = 0.68;
  const at = (i: number) => ({ x: st.pivot[i] + (bobs[i].x - st.pivot[i]) * t, y: st.top + (bobs[i].y - st.top) * t });
  if (bench.kc > 0) coil(g, at(0), at(1), st.small ? 11 : 13, st.small ? 6 : 12, (st.small ? 1.4 : 2.3) + bench.kc * (st.small ? 0.6 : 0.9));
  bobs.forEach((b, i) => {
    for (const [color, w, off] of [['#26251f', st.small ? 4.4 : 7, 0], ['#a9a391', st.small ? 1.4 : 2.2, st.small ? -0.8 : -1.4]] as const) {
      g.strokeStyle = color;
      g.lineWidth = w;
      g.beginPath(); g.moveTo(st.pivot[i] + off, st.top); g.lineTo(b.x + off, b.y); g.stroke();
    }
    if (bench.kc > 0) {
      const p = at(i);
      g.fillStyle = INK;
      g.beginPath(); g.arc(p.x, p.y, st.small ? 4 : 6.4, 0, TAU); g.fill();
    }
    ball(g, b.x, b.y, st.bob, i ? BLUE : RED, !!look.hot?.[i]);
  });
}

function ball(g: G, x: number, y: number, r: number, color: string, hot: boolean) {
  if (hot) {
    g.fillStyle = '#ffc61a';
    g.beginPath(); g.arc(x, y, r + 6, 0, TAU); g.fill();
  }
  g.save();
  g.fillStyle = mix(color, '#000000', 0.45);
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.clip();
  const light = g.createRadialGradient(x - r * 0.36, y - r * 0.4, r * 0.1, x - r * 0.1, y - r * 0.13, r);
  light.addColorStop(0, mix(color, '#ffffff', 0.3));
  light.addColorStop(0.55, color);
  light.addColorStop(1, mix(color, '#000000', 0.14));
  g.fillStyle = light;
  g.beginPath(); g.arc(x - r * 0.1, y - r * 0.13, r * 0.98, 0, TAU); g.fill();
  g.restore();
  g.strokeStyle = 'rgb(255 255 255 / .78)';
  g.lineWidth = r * 0.17;
  g.beginPath(); g.arc(x, y, r * 0.66, Math.PI * 1.06, Math.PI * 1.46); g.stroke();
}

/* ---------------- 錶 ---------------- */

/** 兩個支點中間那顆錶：力氣在誰身上 */
function meter(g: G, st: Stage, look: Look) {
  const x = st.w / 2;
  const u = st.small ? 0.54 : 0.86;
  const top = st.top;
  // 錶殼、玻璃、錶面三層
  const box = (grow: number, dy = 0, dx = 0) => {
    g.beginPath();
    g.roundRect(x - 86 * u - grow + dx, top - 8, (86 * u + grow) * 2, 122 * u + grow + 8 + dy, [0, 0, 22 * u + grow, 22 * u + grow]);
  };
  g.fillStyle = 'rgb(70 48 18 / .2)';
  box(9 * u, 11 * u, 11 * u); g.fill();
  g.fillStyle = '#4f1e12';
  box(9 * u, 4 * u); g.fill();
  g.fillStyle = '#98452f';
  box(9 * u); g.fill();
  g.fillStyle = '#1c1410';
  box(3 * u); g.fill();
  g.save();
  box(0); g.clip();
  g.fillStyle = '#f4eedd';
  g.fillRect(x - 100 * u, top - 8, 200 * u, 140 * u);

  const y = top + 98 * u;
  const r = 72 * u;
  const a = (v: number) => Math.PI * (1.15 + v * 0.7);
  const at = (v: number, d: number): Pair => [x + Math.cos(a(v)) * d, y + Math.sin(a(v)) * d];
  g.lineCap = 'butt';
  const arc = (from: number, to: number, color: string, w: number) => {
    g.strokeStyle = color; g.lineWidth = w;
    g.beginPath(); g.arc(x, y, r, a(from), a(to)); g.stroke();
  };
  arc(0, 0.5, RED, 9 * u);
  arc(0.5, 1, BLUE, 9 * u);
  if (look.zone) {
    arc(0.36, 0.64, '#f4eedd', 17 * u);
    arc(0.38, 0.62, '#2f9d5b', 17 * u);
  }
  g.strokeStyle = INK;
  for (let n = 0; n <= 10; n++) {
    g.lineWidth = (n % 5 ? 1.4 : 2.6) * (st.small ? 0.8 : 1);
    g.beginPath(); g.moveTo(...at(n / 10, r + 7 * u)); g.lineTo(...at(n / 10, r + (n % 5 ? 12 : 16) * u)); g.stroke();
  }
  g.lineCap = 'round';
  g.fillStyle = INK;
  g.font = `700 ${st.small ? 11 : 13.5}px 'Noto Sans TC', 'PingFang TC', sans-serif`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  // 字分在針的兩邊，針怎麼擺都壓不到
  const say = st.small ? 27 : 45;
  g.fillStyle = RED;
  g.fillText('紅的', x - say, y + 8 * u);
  g.fillStyle = BLUE;
  g.fillText('藍的', x + say, y + 8 * u);
  const v = Math.max(-0.02, Math.min(1.02, look.needle));
  const [tx, ty] = at(v, r + 3 * u);
  g.strokeStyle = 'rgb(60 40 10 / .2)';
  g.lineWidth = 3 * u;
  g.beginPath(); g.moveTo(x + 4 * u, y + 7 * u); g.lineTo(tx + 4 * u, ty + 7 * u); g.stroke();
  g.strokeStyle = '#17160f';
  g.lineWidth = st.small ? 1.9 : 2.8;
  g.beginPath(); g.moveTo(x, y + 4 * u); g.lineTo(tx, ty); g.stroke();
  g.fillStyle = '#17160f';
  g.beginPath(); g.arc(x, y + 8 * u, 13 * u, 0, TAU); g.fill();
  g.fillStyle = '#5c584a';
  g.beginPath(); g.arc(x - 2 * u, y + 6 * u, 5 * u, 0, TAU); g.fill();
  g.restore();
}
