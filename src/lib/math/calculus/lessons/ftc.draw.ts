/** 第 4 課的畫：記錄紙、水龍頭、玻璃缸、鴨子。只畫，不改狀態；全部是 px */
import { PENS, RULE, YELLOW, shade, write, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { CAP, DT, FLOW, type Exam, type Tank } from './ftc';

export const WATER = '#a5d2e8';
const DEEP = '#2b7fa8';
/** 同一個藍，寫小字要深一點才有 4.5:1 */
const DEEP_TEXT = '#1f6a90';
/** 小鴨的嘴 */
const BEAK = '#ef8a2b';

/** 每樣東西擺在哪 */
export interface Rig {
  small: boolean;
  /** 記錄紙的左右 */
  left: number;
  right: number;
  /** 筆尖停在這裡，紙往左走 */
  pen: number;
  /** 水龍頭是 0 的高度；缸底的高度 */
  zero: number;
  floor: number;
  /** 一公升（和一公升／秒）幾 px。兩張圖用同一把尺，上面多高，下面就多陡 */
  unit: number;
  /** 一秒幾 px。跟缸的寬度一樣，紙上塗掉多少藍色，缸裡就多多少藍色 */
  second: number;
  /** 缸的中心 */
  tank: number;
}

export function rigOf(w: number, h: number, covered: number): Rig {
  const small = w < 700;
  const [top, gap, bottom] = small ? [22, 34, 92] : [58, 66, 92];
  const unit = (h - top - gap - bottom) / (2 * FLOW + CAP);
  const second = small ? 56 : Math.min(Math.max((w - covered) * 0.11, 76), 104);
  const tank = w - (small ? 14 : 62) - second / 2;
  const right = tank - second / 2 - (small ? 8 : 26);
  const left = covered;
  return {
    small, left, right, unit, second, tank,
    pen: left + (right - left) * (small ? 0.62 : 0.66),
    zero: top + FLOW * unit,
    floor: h - bottom,
  };
}

export const yOf = {
  flow: (r: Rig, f: number) => r.zero - f * r.unit,
  level: (r: Rig, F: number) => r.floor - F * r.unit,
};

export interface FtcLook {
  tank: Tank;
  exam: Exam | null;
  /** 手在哪裡：畫切線三角形、誰亮著 */
  clock: number;
  /** 考完：把差的地方塗紅 */
  graded: boolean;
}

/* ------------------------------------------------ 整張 */

export function drawFtc(p: Plot, r: Rig, look: FtcLook): void {
  const { tank, exam } = look;
  bands(p, r, tank.time);
  if (exam) target(p, r, look);
  records(p, r, look);
  if (!exam) steep(p, r, tank);
  machine(p, r, look);
  labels(p, r, tank);
}

/** 兩條紙各記什麼。桌機寫在紙的上緣外面，手機寫在紙裡 */
function labels(p: Plot, r: Rig, tank: Tank): void {
  const f = Math.abs(tank.flow) < 0.005 ? 0 : tank.flow;
  const rows: [string, string, number, string][] = [
    ['水龍頭', f === 0 ? '關著' : `每秒${f > 0 ? '進' : '放'} ${Math.abs(f).toFixed(2)} 公升`, yOf.flow(r, FLOW), PENS.ink.color],
    ['缸裡', `${tank.level.toFixed(2)} 公升`, yOf.level(r, CAP) + (r.small ? 0 : 7), DEEP_TEXT],
  ];
  for (const [name, value, y, color] of rows) {
    if (r.small) write(p.g, `${name} ${value}`, r.left + 10, y + 9, { size: 16, color, halo: '#fff' });
    else {
      write(p.g, name, r.left + 26, y - 38, { size: 22, color });
      write(p.g, value, r.left + 26 + name.length * 22 + 14, y - 38, { size: 22, color });
    }
  }
}

/** 第 i 格在畫面的哪裡 */
const at = (r: Rig, tank: Tank, i: number) => r.pen - (tank.time - i * DT) * r.second;

/** 兩條記錄紙，邊邊有齒孔，跟著時間往左走 */
function bands(p: Plot, r: Rig, time: number): void {
  const { g } = p;
  const pad = r.small ? 11 : 20;
  g.save();
  g.beginPath();
  g.rect(r.left, 0, r.right - r.left, p.h);
  g.clip();
  for (const [y0, y1] of [[yOf.flow(r, FLOW) - pad, yOf.flow(r, -FLOW) + pad], [yOf.level(r, CAP) - pad * 0.6, r.floor + pad]]) {
    g.fillStyle = '#fff';
    g.fillRect(r.left, y0, r.right - r.left, y1 - y0);
    g.strokeStyle = PENS.print.color;
    g.lineWidth = 1.3;
    g.beginPath();
    for (const y of [y0, y1]) {
      g.moveTo(r.left, y);
      g.lineTo(r.right, y);
    }
    g.stroke();
    // 齒孔
    const hole = r.small ? 1.8 : 3;
    const every = r.second / 4;
    g.fillStyle = RULE;
    g.beginPath();
    for (let x = r.pen - (((time * r.second) % every) + every * 40); x < r.right; x += every) {
      if (x < r.left - 9) continue;
      for (const y of [y0 + pad * 0.32, y1 - pad * 0.32]) {
        g.moveTo(x + hole, y);
        g.arc(x, y, hole, 0, 7);
      }
    }
    g.fill();
    // 每秒一條
    g.strokeStyle = RULE;
    g.lineWidth = 1;
    g.beginPath();
    for (let s = Math.floor(time) - 12; s < time + 8; s++) {
      const x = r.pen - (time - s) * r.second;
      g.moveTo(x, y0 + pad * 0.62);
      g.lineTo(x, y1 - pad * 0.62);
    }
    g.stroke();
  }
  g.restore();
  g.strokeStyle = PENS.print.color;
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(r.right, yOf.flow(r, FLOW) - pad);
  g.lineTo(r.right, yOf.flow(r, -FLOW) + pad);
  g.moveTo(r.right, yOf.level(r, CAP) - pad * 0.6);
  g.lineTo(r.right, r.floor + pad);
  g.stroke();
  // 關水的那條線
  p.ink([[r.left, r.zero], [r.right, r.zero]], { pen: 'pencil', width: 1.6, seed: 11 });
  p.ink([[r.left, r.floor], [r.right, r.floor]], { pen: 'pencil', width: 1.6, seed: 12 });
}

/** 筆畫過的地方：上面塗掉的面積，下面的水位 */
function records(p: Plot, r: Rig, { tank, exam, graded }: FtcLook): void {
  const { g } = p;
  const n = tank.f.length;
  const from = Math.max(0, Math.floor(n - (r.pen - r.left) / r.second / DT) - 2);
  g.save();
  g.beginPath();
  g.rect(r.left, 0, r.pen - r.left + 1, p.h);
  g.clip();
  // 面積：往上的是進來的水，往下的是流掉的
  const lit = p.lit === 'area';
  const top: Pt[] = [];
  for (let i = from; i < n; i++) top.push([at(r, tank, i), yOf.flow(r, tank.f[i])]);
  if (n) top.push([r.pen, yOf.flow(r, tank.flow)]);
  if (top.length > 1) {
    const area: Pt[] = [[top[0][0], r.zero], ...top, [r.pen, r.zero]];
    for (const up of [true, false]) {
      g.save();
      g.beginPath();
      g.rect(0, up ? 0 : r.zero, p.w, up ? r.zero : p.h);
      g.clip();
      if (up) {
        g.beginPath();
        area.forEach((q) => g.lineTo(...q));
        g.fillStyle = lit ? YELLOW : WATER;
        g.fill();
      } else shade(g, area, lit ? YELLOW : PENS.pencil.color, { alpha: lit ? 0.9 : 0.35, base: 0.06, gap: 7, width: 2.4, seed: 2 });
      g.restore();
    }
    p.hits.push({ part: 'area', points: area, area: true });
  }
  const line: Pt[] = [];
  for (let i = from; i <= n; i++) line.push([at(r, tank, i), yOf.level(r, tank.F[i])]);
  if (graded && exam) misses(p, r, tank, exam, from);
  if (top.length > 1) p.ink(top, { part: 'f', width: r.small ? 2.6 : 3.4, seed: 21, wobble: 0 });
  if (line.length > 1) p.ink(line, { part: 'F', color: DEEP, width: r.small ? 2.8 : 3.8, seed: 22, wobble: 0 });
  // 起跑線
  const x0 = at(r, tank, 0);
  if (x0 > r.left) {
    for (const y of [r.zero, yOf.level(r, tank.F[0])]) {
      g.fillStyle = PENS.pencil.color;
      g.beginPath();
      g.arc(x0, y, 3.4, 0, 7);
      g.fill();
    }
  }
  g.restore();
}

/** 考題：印在紙上的虛線，會從右邊慢慢走過來 */
function target(p: Plot, r: Rig, { tank, exam }: FtcLook): void {
  if (!exam) return;
  const { g } = p;
  const valve = exam.driver === 'valve';
  const list = valve ? exam.F : exam.f;
  const y = (v: number) => (valve ? yOf.level(r, v) : yOf.flow(r, v));
  const pts: Pt[] = [];
  for (let i = 0; i < list.length; i += 3) {
    const x = at(r, tank, i);
    if (x > r.left - 20 && x < r.right + 20) pts.push([x, y(list[i])]);
  }
  if (pts.length < 2) return;
  g.save();
  g.beginPath();
  g.rect(r.left, 0, r.right - r.left, p.h);
  g.clip();
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  g.strokeStyle = '#ffe7a3';
  g.lineWidth = (r.small ? 0.5 : 0.42) * r.unit;
  g.beginPath();
  pts.forEach((q) => g.lineTo(...q));
  g.stroke();
  g.strokeStyle = PENS.pencil.color;
  g.lineWidth = r.small ? 1.8 : 2.4;
  g.setLineDash(r.small ? [7, 6] : [11, 8]);
  // 虛線黏在紙上，不要跟著畫面跳
  g.lineDashOffset = (r.left - at(r, tank, 0)) % 19;
  g.beginPath();
  pts.forEach((q) => g.lineTo(...q));
  g.stroke();
  g.restore();
}

/** 考完，差的地方塗紅 */
function misses(p: Plot, r: Rig, tank: Tank, exam: Exam, from: number): void {
  const valve = exam.driver === 'valve';
  const [mine, right] = valve ? [tank.F, exam.F] : [tank.f, exam.f];
  const y = (v: number) => (valve ? yOf.level(r, v) : yOf.flow(r, v));
  const n = Math.min(mine.length, right.length);
  const [a, b]: Pt[][] = [[], []];
  for (let i = from; i < n; i++) {
    a.push([at(r, tank, i), y(mine[i])]);
    b.push([at(r, tank, i), y(right[i])]);
  }
  if (a.length > 1) shade(p.g, [...a, ...b.reverse()], PENS.red.color, { alpha: 0.6, base: 0.16, gap: 6, width: 3 });
}

/** 上面的高度，就是下面的坡度：往右一秒，往上剛好 f 那麼多 */
function steep(p: Plot, r: Rig, tank: Tank): void {
  const f = tank.flow;
  const [x, y] = [r.pen, yOf.level(r, tank.level)];
  const rise = f * r.unit;
  p.ink([[x, r.zero], [x, r.zero - rise]], { pen: 'red', part: 'f', width: r.small ? 3 : 4, seed: 31, wobble: 0.3 });
  p.ink([[x, y], [x + r.second, y]], { pen: 'pencil', width: 1.8, dash: [6, 5], seed: 32 });
  p.ink([[x, y], [x + r.second, y - rise]], { pen: 'pencil', part: 'slope', width: 2.2, seed: 33, wobble: 0.3 });
  if (Math.abs(rise) > 2) p.ink([[x + r.second, y], [x + r.second, y - rise]], { pen: 'red', part: 'slope', width: r.small ? 3 : 4, seed: 34, wobble: 0.3 });
  if (r.small) return;
  write(p.g, '1 秒', x + r.second * (f < 0 ? 0.66 : 0.5), y + (f < 0 ? -14 : 15), { pen: 'pencil', size: 17, align: 'center' });
  // 兩條紅線一樣長，數字也寫同一個
  if (Math.abs(f) < 0.12) return;
  const text = num(Math.abs(f), 1);
  write(p.g, text, x - 12, r.zero - rise / 2, { pen: 'red', size: 22, align: 'right' });
  write(p.g, text, x + r.second + 10, y - rise / 2, { pen: 'red', size: 22 });
}

/* ------------------------------------------------ 水龍頭、缸、鴨子 */

function machine(p: Plot, r: Rig, { tank, clock }: FtcLook): void {
  const { g } = p;
  const s = r.second / 96;
  const f = tank.flow;
  const cx = r.tank;
  const half = r.second / 2;
  const knob = yOf.flow(r, f);
  const body = yOf.flow(r, -FLOW) + (r.small ? 12 : 22);
  const rim = yOf.level(r, CAP) - 6;
  const water = yOf.level(r, tank.level);
  const w = r.small ? 2.2 : 3;

  // 兩支筆的手臂：一支接把手，一支接鴨子
  arm(p, [cx, knob], r.pen, r);
  // 進水管：從紙的右邊進來
  g.save();
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = w;
  g.fillStyle = '#dfe7f2';
  const pipe = 15 * s;
  g.beginPath();
  g.rect(cx, body - pipe / 2, p.w - cx + 20, pipe);
  g.fill();
  g.stroke();
  // 閥身與出水口
  g.beginPath();
  g.moveTo(cx - 13 * s, body - 13 * s);
  g.lineTo(cx + 15 * s, body - 13 * s);
  g.lineTo(cx + 15 * s, body + 10 * s);
  g.lineTo(cx + 9 * s, body + 14 * s);
  g.lineTo(cx + 9 * s, body + 22 * s);
  g.lineTo(cx - 9 * s, body + 22 * s);
  g.lineTo(cx - 9 * s, body + 14 * s);
  g.lineTo(cx - 13 * s, body + 10 * s);
  g.closePath();
  g.fill();
  g.stroke();
  // 閥桿：拉多高就開多大
  g.lineWidth = 5 * s + 1.5;
  g.beginPath();
  g.moveTo(cx, body - 13 * s);
  g.lineTo(cx, knob);
  g.stroke();
  g.restore();
  // 「關」的記號
  p.ink([[cx - 26 * s, r.zero], [cx + 26 * s, r.zero]], { pen: 'print', width: 1.6, seed: 41 });
  write(g, '關', cx + (r.small ? 24 : 40 * s), r.zero, { pen: 'pencil', size: r.small ? 14 : 18, halo: '#fbfcfe' });

  // 流下來的水
  if (f > 0.02) {
    const thick = (f / FLOW) * 13 * s + 1.5;
    g.save();
    g.fillStyle = WATER;
    g.strokeStyle = DEEP;
    g.lineWidth = 1.4;
    g.beginPath();
    const y0 = body + 22 * s;
    const n = 14;
    const wob = (k: number, side: number) => Math.sin(k * 9 - clock * 16 + side) * thick * 0.1;
    for (let i = 0; i <= n; i++) g.lineTo(cx - thick / 2 + wob(i / n, 0), y0 + ((water - y0) * i) / n);
    for (let i = n; i >= 0; i--) g.lineTo(cx + thick / 2 + wob(i / n, 1.4), y0 + ((water - y0) * i) / n);
    g.fill();
    g.stroke();
    g.restore();
  }

  // 缸裡的水
  g.save();
  const wave = (x: number) => Math.sin(x * 0.11 - clock * 7) * Math.min(Math.abs(f), 1) * 2.6 * s + Math.sin(x * 0.05 + clock * 2) * 0.8;
  g.beginPath();
  g.moveTo(cx - half, r.floor);
  for (let x = -half; x <= half; x += 4) g.lineTo(cx + x, water + wave(x));
  g.lineTo(cx + half, r.floor);
  g.closePath();
  g.fillStyle = p.lit === 'F' || p.lit === 'area' ? YELLOW : WATER;
  g.fill();
  g.beginPath();
  for (let x = -half; x <= half; x += 4) g.lineTo(cx + x, water + wave(x));
  g.strokeStyle = DEEP;
  g.lineWidth = w;
  g.stroke();
  // 沖下去的泡泡
  if (f > 0.05) {
    g.strokeStyle = '#fff';
    g.lineWidth = 1.6;
    for (let i = 0; i < 7; i++) {
      const k = (clock * (0.9 + i * 0.07) + i * 0.37) % 1;
      const depth = Math.min((r.floor - water) * 0.7, 70 * s) * k;
      g.globalAlpha = 1 - k;
      g.beginPath();
      g.arc(cx + Math.sin(i * 2.4 + k * 3) * 15 * s, water + 6 + depth, (2 + (i % 3)) * s + 0.6, 0, 7);
      g.stroke();
    }
  }
  g.restore();

  // 放水：缸底右邊的小管子
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = w;
  g.fillStyle = '#dfe7f2';
  const [px, py] = [cx + half, r.floor - 11 * s];
  if (f < -0.02) {
    const thick = (-f / FLOW) * 11 * s + 2;
    g.fillStyle = WATER;
    g.strokeStyle = DEEP;
    g.lineWidth = 1.4;
    g.beginPath();
    const bend = r.small ? 8 : 22 * s;
    g.moveTo(px + bend - 1, py - thick / 2);
    g.quadraticCurveTo(px + bend + 10 * s, py - thick / 2, px + bend + 10 * s + thick / 2, p.h);
    g.lineTo(px + bend + 10 * s - thick / 2, p.h);
    g.quadraticCurveTo(px + bend + 4 * s, py + thick / 2, px + bend - 1, py + thick / 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#dfe7f2';
    g.strokeStyle = PENS.ink.color;
    g.lineWidth = w;
  }
  g.beginPath();
  g.rect(px, py - 8 * s, r.small ? 8 : 22 * s, 16 * s);
  g.fill();
  g.stroke();
  g.restore();

  // 玻璃
  for (const [i, q] of [[[cx - half, rim], [cx - half, r.floor]], [[cx + half, rim], [cx + half, r.floor]], [[cx - half - 5, r.floor], [cx + half + 5, r.floor]]].entries()) p.ink(q as unknown as Pt[], { width: w + 0.4, seed: 50 + i });
  for (let l = 1; l <= CAP; l++) {
    const y = yOf.level(r, l);
    p.ink([[cx + half - (l % 2 ? 9 : 14) * s, y], [cx + half, y]], { width: 1.8, seed: 60 + l });
    if (!r.small && l < CAP + 1) write(g, String(l), cx + half + 9, y, { pen: 'pencil', size: 16 });
  }

  arm(p, [cx - 20 * s, water], r.pen, r);
  drawDuck(g, [cx, water + wave(0) * 0.8], 60 * s + (r.small ? 9 : 0), Math.sin(clock * 3) * 0.05 - f * 0.12);
  drawHandle(p, [cx, knob], s, r.small);
  nib(p, [r.pen, knob], PENS.ink.color, r.small);
  nib(p, [r.pen, water], DEEP, r.small);
}

/** 從手上的東西水平伸到筆的那支臂 */
function arm(p: Plot, from: Pt, pen: number, r: Rig): void {
  p.ink([from, [pen, from[1]]], { pen: 'pencil', width: r.small ? 1.8 : 2.4, seed: 44, wobble: 0.4, grain: false, color: '#8a93a6' });
}

/** T 字把手。黃色的地方可以抓 */
function drawHandle(p: Plot, [x, y]: Pt, s: number, small: boolean): void {
  const { g } = p;
  const w = small ? 21 : 33 * s;
  const h = small ? 8 : 10.5 * s;
  g.save();
  g.fillStyle = YELLOW;
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = small ? 2.2 : 3;
  g.beginPath();
  g.roundRect(x - w, y - h, w * 2, h * 2, h);
  g.fill();
  g.stroke();
  g.beginPath();
  for (const d of [-0.35, 0, 0.35]) {
    g.moveTo(x + w * d, y - h * 0.42);
    g.lineTo(x + w * d, y + h * 0.42);
  }
  g.lineWidth = 1.6;
  g.stroke();
  g.restore();
}

/** 記錄筆：筆尖剛好在 at */
function nib(p: Plot, [x, y]: Pt, color: string, small: boolean): void {
  const { g } = p;
  const k = small ? 0.62 : 1;
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.rotate(0.62);
  g.lineJoin = 'round';
  g.lineWidth = 2.6;
  g.strokeStyle = PENS.ink.color;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-6.5, -17);
  g.lineTo(6.5, -17);
  g.closePath();
  g.fillStyle = '#f3dfc0';
  g.fill();
  g.stroke();
  g.beginPath();
  g.rect(-6.5, -58, 13, 41);
  g.fillStyle = color;
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-2.4, -6.2);
  g.lineTo(2.4, -6.2);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.restore();
}

/** 黃色小鴨，臉朝左（看著記錄紙）。at 是水線的中間，size 是身長 */
export function drawDuck(g: CanvasRenderingContext2D, [x, y]: Pt, size: number, tilt = 0): void {
  const k = size / 60;
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.scale(k, k);
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = 2.6 / Math.max(k, 0.75);
  // 身體：尾巴在右邊翹起來，水線以下留一點
  g.beginPath();
  g.moveTo(-26, -2);
  g.bezierCurveTo(-27, 12, -14, 15, 2, 15);
  g.bezierCurveTo(20, 15, 27, 6, 30, -17);
  g.bezierCurveTo(22, -12, 15, -11, 8, -11);
  g.bezierCurveTo(-2, -11, -4, -13, -5, -17);
  g.lineTo(-22, -15);
  g.closePath();
  g.fillStyle = YELLOW;
  g.fill();
  g.stroke();
  // 頭
  g.beginPath();
  g.arc(-14, -26, 14.5, 0, 7);
  g.fill();
  g.stroke();
  // 蓋掉頭和身體之間的線
  g.beginPath();
  g.ellipse(-14, -14, 8.5, 5.5, 0, 0, 7);
  g.fill();
  // 嘴
  g.beginPath();
  g.moveTo(-27, -27);
  g.quadraticCurveTo(-37, -27, -39, -22);
  g.quadraticCurveTo(-34, -18.5, -25.5, -20);
  g.closePath();
  g.fillStyle = BEAK;
  g.fill();
  g.stroke();
  // 眼睛、翅膀
  g.fillStyle = PENS.ink.color;
  g.beginPath();
  g.ellipse(-17.5, -29.5, 2.2, 2.9, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(-3, -2);
  g.bezierCurveTo(2, 8, 14, 7, 17, -4);
  g.stroke();
  g.restore();
}
