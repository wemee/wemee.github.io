/** 投影第二幕的畫面：一枝拴滿橡皮筋的長鉛筆；右邊那張在空中的平面。純畫圖 */
import { lerp } from '@/lib/kit';
import { PENS, YELLOW, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { drawBand, drawPin } from './projectionDraw';
import { best, heightAt, LIFT, onPlane, see, TILT, UP, type Camera, type Rod, type Vec3 } from './projectionFit';

export interface Fit {
  dots: readonly Pt[];
  /** 正在被擦掉的點，和擦到剩多少 */
  rubbed: readonly { at: Pt; alpha: number }[];
  rod: Rod;
  /** 橡皮筋橫向的抖動，px */
  hum: number;
  /** 0～1：停穩了 */
  still: number;
  bill: number;
  /** 帳條多長算滿 */
  full: number;
  least: number;
  /** 搗蛋的那個點 */
  odd: number | null;
  say?: string;
  left: number;
  /** 0～1：右邊的平面浮出來 */
  space: number;
  /** 0～1：三條橡皮筋飛過去接成一條 */
  flight: number;
  cam: Camera;
  /** 影子底下的黃色圓底多大（px），0 是現在不能抓。平面會蓋掉骨架墊在底下的那個，所以在平面上再畫一次 */
  grab: number;
  /** 轉平面的把手：0 沒有，1 在，2 手在上面 */
  handle: 0 | 1 | 2;
}

const INK = PENS.ink.color;
/** 平面畫出來的範圍：中間高度、斜率。真的平面沒有邊 */
export const [M0, M1, K1] = [0.5, 5.5, 2];
/** 右前角離中心多遠、在哪個方向（沿著平面量） */
export const REACH = Math.hypot((M1 - 3) * Math.sqrt(3), K1 * Math.SQRT2);
export const LEAN = Math.atan2(-K1 * Math.SQRT2, (M1 - 3) * Math.sqrt(3));

/** 一枝六角鉛筆，從 a 躺到 b；筆芯剛好在 a、b 連成的線上 */
function drawPencil(p: Plot, a: Pt, b: Pt): void {
  const { g } = p;
  const [[x0, y0], [x1, y1]] = [p.px(a), p.px(b)];
  const len = Math.hypot(x1 - x0, y1 - y0);
  const r = Math.min(Math.max(p.ux * 0.075, 5), 7.5);
  const wood = r * 4.2;
  g.save();
  g.translate(x0, y0);
  g.rotate(Math.atan2(y1 - y0, x1 - x0));
  const outline = () => {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(wood, -r);
    g.lineTo(len, -r);
    g.lineTo(len, r);
    g.lineTo(wood, r);
    g.closePath();
  };
  g.save();
  g.translate(4, 8);
  g.fillStyle = 'rgba(31, 58, 110, 0.12)';
  outline();
  g.fill();
  g.restore();
  g.fillStyle = '#f0e4d2';
  outline();
  g.fill();
  // 筆身三個面
  const tail = r * 4.6;
  for (const [y, h, c] of [[-r, r * 0.66, '#5b83c9'], [-r * 0.36, r * 0.86, '#3763ad'], [r * 0.48, r * 0.52, '#274d92']] as const) {
    g.fillStyle = c;
    g.beginPath();
    // 削過的邊是波浪
    g.moveTo(wood + r * 0.9, y);
    g.quadraticCurveTo(wood - r * 0.2, y + h / 2, wood + r * 0.9, y + h);
    g.lineTo(len - tail, y + h);
    g.lineTo(len - tail, y);
    g.fill();
  }
  g.fillStyle = INK;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(wood * 0.34, -r * 0.34);
  g.lineTo(wood * 0.34, r * 0.34);
  g.fill();
  // 鐵箍和橡皮擦
  g.fillStyle = '#cdd6e4';
  g.fillRect(len - tail, -r, tail * 0.5, r * 2);
  g.fillStyle = '#e88f84';
  g.beginPath();
  g.roundRect(len - tail * 0.5, -r, tail * 0.5, r * 2, [0, r * 0.8, r * 0.8, 0]);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(wood, -r);
  g.lineTo(len - tail * 0.5, -r);
  g.roundRect(len - tail * 0.5, -r, tail * 0.5, r * 2, [0, r * 0.8, r * 0.8, 0]);
  g.moveTo(len - tail * 0.5, r);
  g.lineTo(wood, r);
  g.lineTo(0, 0);
  g.moveTo(len - tail, -r);
  g.lineTo(len - tail, r);
  g.stroke();
  g.restore();
}

/** 橡皮筋繞過鉛筆的那一圈 */
function drawLoop(p: Plot, at: Pt, wide: number): void {
  const { g } = p;
  const [x, y] = p.px(at);
  const r = Math.min(Math.max(p.ux * 0.075, 5), 7.5) + 1.5;
  g.save();
  g.strokeStyle = PENS.red.color;
  g.lineWidth = 2.6 * wide;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 1.5, y - r);
  g.quadraticCurveTo(x + 2.5, y, x - 0.5, y + r);
  g.stroke();
  g.restore();
}

/** 左上角的帳：誤差平方和，一條會伸縮的紅線，最短到哪裡用鉛筆記著 */
function drawBill(p: Plot, f: Fit): void {
  const small = p.w < 600;
  const [x, y] = [f.left + (small ? 14 : 70), small ? 28 : 44];
  const long = small ? Math.min(p.w * 0.5, 190) : 300;
  const { g } = p;
  p.text(`總帳 ${num(f.bill, 1)}`, p.inv([x, y]), { pen: 'red', size: small ? 23 : 32, part: 'r' });
  const top = y + (small ? 21 : 30);
  const at = (v: number) => x + Math.min(v / f.full, 1.08) * long;
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = PENS.red.color;
  g.lineWidth = small ? 6 : 8;
  g.beginPath();
  g.moveTo(x + 3, top);
  g.lineTo(Math.max(at(f.bill), x + 3), top);
  g.stroke();
  g.restore();
  if (f.still > 0.02) {
    const m = at(f.least);
    p.ink([[m, top - 11], [m, top + 11]], { pen: 'ink', width: 2.4, seed: 61, alpha: f.still });
  }
  if (f.say) p.text(f.say, p.inv([x, top + (small ? 26 : 38)]), { pen: 'red', size: small ? 18 : 24 });
}

const mix = (a: Pt, b: Pt, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/** 三條誤差依序沿著三個軸走：從影子走到懸空的那個點 */
export function legs(dots: readonly Pt[], r: Rod): Vec3[] {
  const q = dots.map(([x]) => heightAt(r, x));
  const out: Vec3[] = [[q[0], q[1], q[2]]];
  dots.forEach(([, y], i) => {
    q[i] = y;
    out.push([q[0], q[1], q[2]]);
  });
  return out;
}

/** 右前角外面的弧形雙箭頭：抓這裡是轉平面，不是搬點。黃色只留給可以搬的點 */
function drawHandle(p: Plot, f: Fit): void {
  if (!f.handle) return;
  const on = f.handle === 2;
  const r = REACH * 1.1;
  const arc = Array.from({ length: 13 }, (_, i) => {
    const t = LEAN + (i / 6 - 1) * 0.24;
    return p.px(see(f.cam, onPlane(3 + (r * Math.cos(t)) / Math.sqrt(3), (r * Math.sin(t)) / Math.SQRT2)));
  });
  const o = { pen: 'ink', width: on ? 4 : 2.8 } as const;
  p.ink(arc, { ...o, seed: 741, taper: 0 });
  const wing = p.w < 600 ? 9 : 12;
  for (const [tip, from, seed] of [[arc[0], arc[3], 742], [arc[12], arc[9], 744]] as const) {
    const t = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
    for (const side of [2.5, -2.5]) p.ink([[tip[0] + Math.cos(t + side) * wing, tip[1] + Math.sin(t + side) * wing], tip], { ...o, seed: seed + (side > 0 ? 0 : 1), taper: 0.1 });
  }
}

function drawSpace(p: Plot, f: Fit): void {
  const { g } = p;
  const { cam } = f;
  const on = (m: number, k: number) => see(cam, onPlane(m, k));
  const small = p.w < 600;
  g.save();
  g.globalAlpha *= f.space;
  const corners = ([[M0, -K1], [M1, -K1], [M1, K1], [M0, K1]] as const).map(([m, k]) => p.px(on(m, k)));
  // 影子底下那張紙
  g.save();
  g.translate(0, 9);
  g.fillStyle = 'rgba(31, 58, 110, 0.10)';
  g.beginPath();
  corners.forEach((c) => g.lineTo(...c));
  g.fill();
  g.restore();
  g.fillStyle = '#fbfcfe';
  g.beginPath();
  corners.forEach((c) => g.lineTo(...c));
  g.fill();
  p.fillPx(corners, 'ink', { part: 'A', seed: 3, alpha: 0.22 });
  for (let m = Math.ceil(M0); m < M1; m++) p.line(on(m, -K1), on(m, K1), { pen: 'print', width: 1, seed: 700 + m });
  for (let k = 1 - K1; k < K1; k++) p.line(on(M0, k), on(M1, k), { pen: 'print', width: 1, seed: 720 + k });
  p.poly(([[M0, -K1], [M1, -K1], [M1, K1], [M0, K1]] as const).map(([m, k]) => on(m, k)), { width: 2, seed: 730 });

  drawHandle(p, f);
  if (f.dots.length !== 3) return g.restore();
  const path = legs(f.dots, f.rod);
  const foot = path[0];
  const y = path[3];
  const seat = best(f.dots, f.rod.x);
  const under: Vec3 = legs(f.dots, { x: f.rod.x, y: seat, v: [0, 0] })[0];
  // 正下方的影子：鉛筆還沒擺好的時候，它也一直在那裡
  const [sx, sy] = p.px(see(cam, under));
  g.save();
  g.fillStyle = 'rgba(31, 58, 110, 0.3)';
  g.beginPath();
  g.ellipse(sx, sy, 13, Math.max(13 * cam.tip, 3), 0, 0, 7);
  g.fill();
  g.restore();

  if (f.grab) {
    const [x, y] = p.px(see(cam, foot));
    g.fillStyle = YELLOW;
    g.beginPath();
    g.arc(x, y, p.lit === 'q' ? Math.max(f.grab, 19) : f.grab, 0, 7);
    g.fill();
  }

  // 三條橡皮筋從左邊飛過來，頭尾相接
  const k = f.flight;
  if (k > 0) {
    f.dots.forEach(([x, high], i) => {
      const [a0, b0]: Pt[] = [[x, heightAt(f.rod, x)], [x, high]];
      const [a1, b1] = [see(cam, path[i]), see(cam, path[i + 1])];
      const t = Math.min(Math.max(k * 1.7 - i * 0.35, 0), 1);
      const e = t * t * (3 - 2 * t);
      if (t > 0) p.line(mix(a0, a1, e), mix(b0, b1, e), { pen: 'red', width: lerp(5, 3.2, e), seed: 760 + i, taper: 0 });
      if (t < 1) return;
      // 圈號寫在折線的外側，不要壓到中間那條
      const mid: Pt = [(a1[0] + b1[0]) / 2, (a1[1] + b1[1]) / 2];
      const axis = mix(see(cam, foot), see(cam, y), i === 0 ? 0.15 : i === 1 ? 0.5 : 0.95);
      const out = Math.sign(mid[0] - axis[0]) || 1;
      p.text('①②③'[i], mid, { pen: 'red', size: small ? 17 : 21, align: 'center', dx: out * (small ? 13 : 17), dy: i === 2 ? -8 : 4 });
    });
  }
  const whole = Math.min(Math.max(k * 4 - 3, 0), 1);
  if (whole > 0) {
    g.save();
    g.globalAlpha *= whole;
    drawBand(p, see(cam, y), see(cam, foot), f.hum, 0, { wide: 0.7, part: 'r' });
    if (f.still > 0.5 && Math.hypot(...foot.map((v, i) => v - y[i])) > 0.4) {
      // 兩個方向都是直角，才算真的垂直於整張平面
      g.globalAlpha *= (f.still - 0.5) * 2;
      const s = 0.42;
      for (const [along, seed] of [[LIFT, 71], [TILT, 74]] as const) {
        const l = Math.hypot(...along);
        const step = (t: number, h: number): Pt => see(cam, foot.map((v, i) => v + (along[i] / l) * t * s + (Math.sign(y[1] - foot[1]) * UP[i] * h * s) / Math.sqrt(6)) as unknown as Vec3);
        p.curve([step(1, 0), step(1, 1), step(0, 1)], { pen: 'red', width: 2.2, seed, part: '90' });
      }
    }
    g.restore();
  }
  const size = small ? 16 : 21;
  // 黃底已經在了，再疊一層螢光筆會變成橘色
  p.dot(see(cam, foot), { r: small ? 6 : 7.5, part: f.grab ? undefined : 'q', seed: 751 });
  drawPin(p, see(cam, y), { r: small ? 8 : 10 });
  const list = (q: Vec3) => `(${q.map((v) => num(v, 1)).join(', ')})`;
  p.text(list(y), see(cam, y), { size, align: 'center', dy: -(small ? 21 : 27), part: 'y' });
  p.text(list(foot), see(cam, foot), { size, align: 'center', dy: small ? 26 : 32, part: 'q' });
  g.restore();
}

export function drawFit(p: Plot, f: Fit): void {
  const { g } = p;
  const small = p.w < 600;
  const three = f.space;
  p.line([0, 0], [three > 0 ? lerp(40, 4, three) : 40, 0], { pen: 'pencil', width: 1.5, seed: 41 });
  p.line([0, 0], [0, three > 0 ? lerp(40, 6.2, three) : 40], { pen: 'pencil', width: 1.5, seed: 42 });

  for (const { at, alpha } of f.rubbed) p.dot(at, { r: 6, alpha: alpha * 0.8, seed: 9 });
  const wide = f.dots.length > 4 ? 0.62 : 0.8;
  const ends: Pt[] = [0, 1].map((i) => [f.rod.x[i], f.rod.y[i]]);
  f.dots.forEach(([x, y], i) => {
    const h = heightAt(f.rod, x);
    drawBand(p, [x, y], [x, h], f.hum * (i % 2 ? -0.5 : 0.5), 0, { wide, part: 'r' });
  });
  drawPencil(p, ends[0], ends[1]);
  f.dots.forEach(([x], i) => drawLoop(p, [x, heightAt(f.rod, x)], i === f.odd ? 1.2 : 1));
  for (const [i, d] of f.dots.entries()) drawPin(p, d, { r: f.odd === i || three > 0 ? 9 : small ? 5.5 : 7 });
  if (three > 0) {
    g.save();
    g.globalAlpha *= three;
    f.dots.forEach(([x, y], i) => {
      const above = y >= heightAt(f.rod, x);
      p.text(num(y, 1), [x, y], { size: small ? 18 : 24, align: 'center', dy: above ? -22 : 23, part: 'y' });
      const mid = (y + heightAt(f.rod, x)) / 2;
      if (f.flight > 0) p.text('①②③'[i], [x, mid], { pen: 'red', size: small ? 15 : 19, dx: 9 });
    });
    g.restore();
    drawSpace(p, f);
  }
  if (f.dots.length) drawBill(p, f);
}
