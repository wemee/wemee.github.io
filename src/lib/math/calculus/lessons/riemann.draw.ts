/** 第 3 課的畫：色紙拼的鯨魚、剪刀、圖釘、剪下來的紅角。只畫，不改狀態 */
import { PENS, RULE, YELLOW, grain, noise, write, type Pt } from '../../paper/pen';
import { clamp } from '@/lib/kit';
import type { Plot, View } from '../../paper/plot';
import { LENGTH, scraps, whale, type Strip } from './riemann';

/** 美勞課的那一種藍綠色。每張紙差一點點，拼起來才看得出是一張一張 */
export const TINTS = ['#58a9b4', '#4a9aab', '#6bb5bb', '#3f8da2', '#7dbfc0'];
/** 貼到外面的：同一張紙，但是被老師用紅筆劃掉 */
const OVER = '#f7cbc3';

/** 畫面上的一張紙。高度會彈，所以和算出來的分開記 */
export interface Sheet extends Strip {
  /** 現在看起來多高 */
  y: number;
  /** 剛被剪開時往旁邊跳多少 px */
  dx: number;
  tint: number;
}

/** 地面離畫面底多高（按鈕要放在地面下），頭頂上面至少留多少 */
export const floorOf = (w: number) => (w < 700 ? 114 : 80);

/** 手機把鯨魚拉高：同一隻，胖一點 */
export function viewOf(w: number, h: number): View {
  const floor = floorOf(w);
  const mobile = w < 700;
  const ux = mobile ? w / (LENGTH + 0.9) : Math.min(w / (LENGTH + 0.95), (h - floor - 64) / 4);
  const uy = mobile ? (h - floor - 150) / 4 : ux;
  return { x: [LENGTH / 2 - w / 2 / ux, LENGTH / 2 + w / 2 / ux], y: [-floor / uy, (h - floor) / uy], free: true };
}

type Ctx = CanvasRenderingContext2D;
type Box = readonly [number, number, number, number];

/** 通過每一點的圓滑曲線 */
function smooth(points: readonly Pt[], per = 8): Pt[] {
  const out: Pt[] = [];
  const at = (i: number) => points[Math.min(Math.max(i, 0), points.length - 1)];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const mix = (j: 0 | 1) =>
        0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([mix(0), mix(1)]);
    }
  }
  return [...out, points[points.length - 1]];
}

/** 曲線從 a 到 b 的點（px） */
function edge(p: Plot, a: number, b: number): Pt[] {
  const n = Math.max(Math.ceil(((b - a) * p.ux) / 4), 2);
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = a + ((b - a) * i) / n;
    return p.px([x, whale(x)]);
  });
}

const path = (g: Ctx, points: readonly Pt[]) => {
  g.beginPath();
  for (const q of points) g.lineTo(...q);
  g.closePath();
};

/** 把畫布剪到鯨魚裡面（或外面） */
function mask(p: Plot, inside: boolean): void {
  const [x0, base] = p.px([0, 0]);
  const [x1] = p.px([LENGTH, 0]);
  const out: Pt[] = inside
    ? [[x0, base], ...edge(p, 0, LENGTH), [x1, base]]
    : [[-400, -400], [-400, base], [x0, base], ...edge(p, 0, LENGTH), [x1, base], [p.w + 400, base], [p.w + 400, -400]];
  path(p.g, out);
  p.g.clip();
}

/** 「1 格」畫在哪一格：背正要往上爬的地方，鯨魚和大部分的紙都碰不到 */
const UNIT: Pt = [4, 3];
/** 方格紙印到多高 */
const ROWS = 4;

/** 底下淡淡的方格：要數「幾格大」，得先看得到一格多大 */
export function drawGrid(p: Plot, sheets: readonly Sheet[]): void {
  const { g } = p;
  g.save();
  g.strokeStyle = RULE;
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 0; x <= LENGTH; x++) {
    g.moveTo(...p.px([x, 0]));
    g.lineTo(...p.px([x, ROWS]));
  }
  for (let y = 1; y <= ROWS; y++) {
    g.moveTo(...p.px([0, y]));
    g.lineTo(...p.px([LENGTH, y]));
  }
  g.stroke();
  g.restore();
  const [x, y] = UNIT;
  // 被色紙蓋到就不寫，字才不會壓在紅線上
  if (sheets.some((s) => s.a < x + 1 && s.b > x && Math.max(s.y, s.h) > y)) return;
  const [x0, y0] = p.px([x, y + 1]);
  g.save();
  g.fillStyle = '#e9eff8';
  g.fillRect(x0, y0, p.ux, p.uy);
  g.restore();
  p.poly([[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], { pen: 'pencil', width: 2.2, seed: 80 });
  const [cx, cy] = p.px([x + 0.5, y + 0.5]);
  // 手機的一格又窄又高，字直著寫
  const size = Math.min(p.uy * 0.44, p.ux < 48 ? 17 : 22);
  if (p.ux < 48) for (const [i, c] of ['1', '格'].entries()) write(g, c, cx, cy + (i - 0.5) * size * 1.05, { pen: 'pencil', size, align: 'center', halo: false });
  else write(g, '1 格', cx, cy, { pen: 'pencil', size, align: 'center', halo: false });
}

function boxOf(p: Plot, s: Sheet): Box {
  const [x, y] = p.px([s.a, s.y]);
  const [x1, base] = p.px([s.b, 0]);
  return [x + s.dx, y, x1 - x, base - y];
}

/** 一張色紙：平塗、一點纖維、裁切的白邊 */
function paperOf(g: Ctx, [x, y, w, h]: Box, color: string): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
  g.save();
  g.globalAlpha *= 0.12;
  g.fillStyle = grain(g, '#12323c');
  g.fillRect(x, y, w, h);
  g.restore();
  // 色紙的芯是白的，剪過的邊會露出來
  const line = Math.min(1.8, w * 0.16);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillRect(x, y, w, Math.min(line, h));
  g.fillRect(x, y, line, h);
}

export interface CollageLook {
  sheets: Sheet[];
  /** 0～1：紅角正在轉半圈補過去 */
  patch: number;
  /** 老師圈起來的那一張 */
  worst?: Sheet | null;
}

export function drawCollage(p: Plot, { sheets, patch, worst }: CollageLook): void {
  const { g } = p;
  // 沒貼到的地方：打幾條淡淡的斜線，才知道那是「缺」，不是「外面」
  g.save();
  mask(p, true);
  hatch(p);
  g.restore();

  // 由右到左疊，左邊那張的影子才會落在右邊那張上
  const order = [...sheets].reverse();
  g.save();
  // 紅角剪掉之後，外面就沒有紙可以投影子了
  if (patch) mask(p, true);
  g.fillStyle = 'rgba(28,38,66,0.17)';
  for (const s of order) {
    const [x, y, w, h] = boxOf(p, s);
    g.fillRect(x + 3, y + 3, w + 1, h - 3);
  }
  g.restore();
  g.save();
  mask(p, true);
  for (const s of order) paperOf(g, boxOf(p, s), TINTS[s.tint]);
  g.restore();

  if (!patch) {
    g.save();
    mask(p, false);
    for (const s of order) paperOf(g, boxOf(p, s), OVER);
    strike(p, (c) => order.forEach((s) => c.rect(...boxOf(p, s))));
    g.restore();
  }

  if (p.lit === 'over') glow(p, () => mask(p, false), order);
  if (p.lit === 'sum') glow(p, () => {}, order);
  if (p.lit === 'all') glow(p, () => mask(p, true), null);
  if (worst) {
    const [x, y, w, h] = boxOf(p, worst);
    const top = Math.min(y, ...edge(p, worst.a, worst.b).map((q) => q[1]));
    const n = 40;
    const ring = Array.from({ length: n + 4 }, (_, i): Pt => {
      const t = -2 + (i / n) * 2 * Math.PI;
      const spread = 1 + (i / n) * 0.05;
      // 最旁邊那張紙的圈會跑出畫面
      return [clamp(x + w / 2 + Math.cos(t) * (w * 0.62 + 12) * spread, 4, p.w - 4), (top + y + h * 0.25) / 2 + Math.sin(t) * ((y + h * 0.25 - top) * 0.6 + 16) * spread];
    });
    p.ink(ring, { pen: 'red', width: 3.4, seed: 61 });
  }
}

/** 公式的某一項亮了 */
function glow(p: Plot, clip: () => void, sheets: Sheet[] | null): void {
  const { g } = p;
  g.save();
  clip();
  // 藍綠色紙疊螢光筆會變成深綠，所以整張換成黃的；紅角本來就紅，疊上去還是看得出來
  if (p.lit === 'over') {
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = 0.75;
  }
  g.fillStyle = YELLOW;
  g.strokeStyle = '#fbfcfe';
  if (sheets) {
    for (const s of sheets) {
      const [x, y, w, h] = boxOf(p, s);
      g.fillRect(x, y, w, h);
      g.lineWidth = Math.min(1.8, w / 6);
      g.strokeRect(x, y, w, h);
    }
  } else g.fillRect(0, 0, p.w, p.px([0, 0])[1]);
  g.restore();
}

/** 缺的地方 */
function hatch(p: Plot): void {
  const { g } = p;
  const [x0, base] = p.px([0, 0]);
  const [x1] = p.px([LENGTH, 0]);
  g.strokeStyle = PENS.print.color;
  g.globalAlpha = 0.6;
  g.lineWidth = 1.2;
  g.beginPath();
  for (let c = x0 - base; c < x1; c += 9) {
    g.moveTo(c, base);
    g.lineTo(c + base, 0);
  }
  g.stroke();
}

/** 多的地方：紅筆斜斜劃掉。cut 決定劃在哪個形狀裡 */
function strike(p: Plot, cut: (g: Ctx) => void, alpha = 1): void {
  const { g } = p;
  const [x0, base] = p.px([0, 0]);
  const [x1] = p.px([LENGTH, 0]);
  g.save();
  g.beginPath();
  cut(g);
  g.clip();
  g.globalAlpha *= alpha;
  g.strokeStyle = grain(g, PENS.red.color);
  g.lineWidth = 3;
  g.beginPath();
  for (let i = 0, c = x0; c < x1 + base; c += 8, i++) {
    const wob = noise(i * 0.7, 5) * 2;
    g.moveTo(c + wob, 0);
    g.lineTo(c - base - wob, base);
  }
  g.stroke();
  g.restore();
}

/**
 * 紅角剪下來，繞著圖釘轉半圈：補得進去的變回色紙的顏色，補不進去的掉到地上。
 * k 0～1，前半段翹起來，後半段落下去。
 */
export function drawPatch(p: Plot, sheets: Sheet[], k: number): void {
  if (!k) return;
  const { g } = p;
  for (const s of sheets) {
    for (const c of scraps(s)) {
      const curve = edge(p, c.a, c.b);
      const [xa, top] = p.px([c.a, s.h]);
      const [xb] = p.px([c.b, s.h]);
      const shape: Pt[] = [...curve, [xb, top], [xa, top]];
      const pin = p.px([s.at, s.h]);
      g.save();
      if (c.fits) {
        const lift = Math.sin(Math.PI * k);
        // 落地之後才剪到輪廓裡：多出來的那一點點留著紅色，就是真正的誤差
        g.translate(pin[0], pin[1] - lift * 10);
        g.rotate(Math.PI * k);
        g.translate(-pin[0], -pin[1]);
        g.shadowColor = 'rgba(28,38,66,0.3)';
        g.shadowBlur = 10 * lift;
        path(g, shape);
        g.fillStyle = OVER;
        g.fill();
        g.shadowBlur = 0;
        g.shadowColor = 'transparent';
        g.clip();
        strikeLocal(g, shape);
        // 落定的最後一刻才變回色紙的顏色
        g.globalAlpha = Math.max((k - 0.8) / 0.2, 0);
        g.fillStyle = TINTS[(s.tint + 1) % TINTS.length];
        path(g, shape);
        g.fill();
      } else {
        const t = k * 1.15;
        const mx = (xa + xb) / 2;
        const my = top + 12;
        g.globalAlpha = Math.max(1 - Math.max(k - 0.75, 0) * 4, 0);
        g.translate(mx + Math.sin(t * 5 + s.a) * 16 * k, my + 620 * t * t);
        g.rotate(Math.sin(t * 6 + s.a * 3) * 0.7 * Math.min(t * 2, 1));
        g.translate(-mx, -my);
        path(g, shape);
        g.fillStyle = OVER;
        g.fill();
        g.clip();
        strikeLocal(g, shape);
      }
      g.restore();
    }
  }
  if (k < 0.999) return;
  // 補完還是超出去的一絲
  g.save();
  mask(p, false);
  for (const s of sheets) {
    for (const c of scraps(s).filter((q) => q.fits)) {
      const pin = p.px([s.at, s.h]);
      const corners: Pt[] = [...edge(p, c.a, c.b), p.px([c.b, s.h]), p.px([c.a, s.h])];
      path(g, corners.map(([x, y]): Pt => [2 * pin[0] - x, 2 * pin[1] - y]));
      g.fillStyle = PENS.red.color;
      g.fill();
    }
  }
  g.restore();
}

/** 跟著紙片一起轉的紅筆線 */
function strikeLocal(g: Ctx, shape: readonly Pt[]): void {
  const xs = shape.map((q) => q[0]);
  const ys = shape.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  g.strokeStyle = PENS.red.color;
  g.lineWidth = 2.6;
  g.beginPath();
  for (let c = Math.floor(x0 / 8) * 8; c < x1 + (y1 - y0); c += 8) {
    g.moveTo(c, y0);
    g.lineTo(c - (y1 - y0), y1);
  }
  g.stroke();
}

/* ------------------------------------------------ 鯨魚的線條 */

/** eye 1 睜開、0 閉著；gaze −1～1 往左看還是往右看 */
export function drawWhale(p: Plot, eye = 1, gaze = 0.4): void {
  // 手機上 x、y 的比例不同，眼睛用 px 畫才不會變形
  const k = Math.min(p.ux, p.uy) / 90;
  const w = k > 0.6 ? 3.4 : 2.6;
  const line = (points: Pt[], o: { width?: number; pencil?: boolean; seed: number }) =>
    p.ink(smooth(points.map((q) => p.px(q))), { pen: o.pencil ? 'pencil' : 'ink', width: o.width ?? w * 0.8, seed: o.seed });
  p.ink([[0, p.px([0, 0])[1]], [p.w, p.px([0, 0])[1]]], { pen: 'pencil', width: 1.8, seed: 90 });
  p.curve(whale, { from: 0, to: LENGTH, width: w, seed: 3 });
  p.line([LENGTH, whale(LENGTH)], [LENGTH, 0], { width: w, seed: 4 });
  p.line([0, 0], [0, whale(0)], { width: w, seed: 5 });
  // 嘴：抹香鯨的下巴又小又靠後
  line([[12, 0.8], [11.3, 0.66], [10.5, 0.68], [9.8, 0.85], [9.3, 1.14], [9.18, 1.32]], { seed: 6 });
  const { g } = p;
  const [ex, ey] = p.px([9.62, 1.78]);
  if (eye > 0.5) {
    g.save();
    g.fillStyle = PENS.ink.color;
    g.beginPath();
    g.ellipse(ex, ey, 9 * k + 2, 11 * k + 2.4, 0, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(ex + 4.6 * k * gaze, ey - 4 * k, 3 * k + 0.7, 0, 7);
    g.fill();
    g.restore();
  } else {
    const r = 11 * k + 2;
    p.ink([[ex - r, ey - 1], [ex - r * 0.5, ey + r * 0.42], [ex, ey + r * 0.56], [ex + r * 0.5, ey + r * 0.42], [ex + r, ey - 1]], { width: w * 0.9, seed: 9 });
  }
  // 鰭
  line([[8.3, 0.98], [7.85, 0.86], [7.3, 0.52], [6.95, 0.06]], { seed: 7 });
  line([[8.3, 0.98], [8.36, 0.7], [8.1, 0.36], [7.6, 0.06]], { seed: 8 });
  // 身上的皺褶、尾巴的筋
  for (const [i, x] of [5.35, 5.85, 6.35, 6.85].entries()) {
    const y = 2.15 + i * 0.16;
    line([[x, y], [x + 0.1, y - 0.17], [x + 0.36, y - 0.22]], { pencil: true, width: 2, seed: 20 + i });
  }
  for (const [i, x] of [0.78, 1.09, 1.4].entries()) line([[x, 0.42], [x + (x - 1.09) * 0.1, 0.8], [x + (x - 1.09) * 0.3, 1.12]], { pencil: true, width: 2, seed: 30 + i });
}

/** 噴水孔在哪裡（數學座標） */
export const BLOWHOLE: Pt = [10.9, whale(10.9)];

/** 寬、高兩條量尺，畫在正被圖釘釘著的那張紙上 */
export function drawMeasure(p: Plot, s: Sheet): void {
  if ((s.b - s.a) * p.ux < 34) return;
  const [xa, base] = p.px([s.a, 0]);
  const [xb] = p.px([s.b, 0]);
  const [x, y] = p.px([s.at, s.y]);
  const y0 = base + 10;
  p.ink([[xa + 3, y0], [xb - 3, y0]], { part: 'w', width: 2.4 });
  for (const e of [xa + 3, xb - 3]) p.ink([[e, y0 - 5], [e, y0 + 5]], { width: 2.4, seed: 71 });
  const ix = Math.min(Math.max(x, xa + 9), xb - 9);
  // 螢光筆疊在色紙上會變橄欖綠，所以亮起來的時候直接墊一條黃的
  const post: Pt[] = [[ix, base - 2], [ix, y + 10]];
  p.hits.push({ part: 'h', points: post });
  const lit = p.lit === 'h';
  if (lit) p.ink(post, { width: 11, color: YELLOW, seed: 72, wobble: 0.3, grain: false });
  p.ink(post, { width: 2.6, dash: [7, 6], color: lit ? PENS.ink.color : '#fbfcfe' });
}

/* ------------------------------------------------ 剪刀、圖釘 */

/** 從刀尖到柄的中心多遠（以 size 為 1） */
export const HANDLE = 0.98;

/** 刀尖在 (x, y)，刀尖朝下。open 0～1 張多開 */
export function drawScissors(p: Plot, [x, y]: Pt, size: number, open: number): void {
  const { g } = p;
  const s = size / 100;
  const swing = 0.05 + 0.27 * open;
  g.save();
  g.translate(x, y - 60 * s);
  g.scale(s, s);
  g.lineJoin = g.lineCap = 'round';
  g.lineWidth = 3 / Math.max(s, 0.8);
  g.strokeStyle = PENS.ink.color;
  for (const side of [-1, 1]) {
    g.save();
    g.rotate(side * swing);
    // 刀刃
    g.fillStyle = side < 0 ? '#dfe7f2' : '#f6f8fc';
    g.beginPath();
    g.moveTo(0, 60);
    g.lineTo(side * 7, 6);
    g.lineTo(side * 4.5, -9);
    g.lineTo(-side * 4.5, -5);
    g.closePath();
    g.fill();
    g.stroke();
    // 柄：黃的，可以抓
    g.beginPath();
    g.ellipse(side * 11, -31, 13, 21, side * 0.3, 0, 7);
    g.ellipse(side * 11.5, -31.5, 6.5, 13.5, side * 0.3, 0, 7, true);
    g.fillStyle = YELLOW;
    g.fill('evenodd');
    g.beginPath();
    g.ellipse(side * 11, -31, 13, 21, side * 0.3, 0, 7);
    g.stroke();
    g.beginPath();
    g.ellipse(side * 11.5, -31.5, 6.5, 13.5, side * 0.3, 0, 7);
    g.stroke();
    g.restore();
  }
  g.fillStyle = PENS.ink.color;
  g.beginPath();
  g.arc(0, 0, 3.4, 0, 7);
  g.fill();
  g.restore();
}

/** 圖釘的頭。有抓點的那一根不塗色，底下的黃色圓會透出來 */
export function drawPin(p: Plot, at: Pt, r: number, color: string | null): void {
  const { g } = p;
  const [x, y] = p.px(at);
  g.save();
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = color ? 1.5 : 2.6;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  if (color) {
    g.fillStyle = color;
    g.fill();
  } else {
    g.fillStyle = YELLOW;
    g.fill();
  }
  g.stroke();
  if (!color) {
    g.fillStyle = PENS.ink.color;
    g.beginPath();
    g.arc(x, y, 2.4, 0, 7);
    g.fill();
  } else {
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.beginPath();
    g.arc(x - r * 0.3, y - r * 0.32, r * 0.3, 0, 7);
    g.fill();
  }
  g.restore();
}
