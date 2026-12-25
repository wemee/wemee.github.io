/** 畫架、那張圖、放大鏡、存下來的圖。拿到什麼畫什麼，不記狀態 */
import { NIGHT, backdrop, box, dot, lamp, person, poly, type G } from '../night';
import { SIDE } from './number';

const TAU = Math.PI * 2;
/** 暗的數字：近看讀得到，遠看退到後面 */
const FAINT = '#68658f';
const FONT = 'Huninn, "PingFang TC", "Microsoft JhengHei", sans-serif';

/** 圖在畫布上的位置，c 是一格幾 px */
export interface Board { x: number; y: number; c: number }

export interface Picture {
  lit: readonly boolean[];
  digits: string;
  /** 前幾格已經從色塊翻成數字了 */
  read: number;
  /** 正在試的格子：t 從 0 到 1 淡掉 */
  trials: readonly { at: number; to: string; t: number }[];
  /** 0 還不是質數 ～ 1 燈亮了 */
  glow: number;
  /** 圈起來的格子 */
  rings: readonly number[];
  /** 鍵盤或放大鏡現在在哪一格 */
  cursor?: number;
}

export const cellAt = (b: Board, i: number) => ({ x: b.x + (i % SIDE) * b.c, y: b.y + Math.floor(i / SIDE) * b.c });

/** 一格一格畫。b 給多大就畫多大，所以放大鏡和存圖用同一個 */
export function picture(g: G, b: Board, p: Picture) {
  const { c } = b, gap = c > 12 ? 1 : 0;
  box(g, b.x, b.y, c * SIDE, c * SIDE, NIGHT.road);
  g.font = `${Math.round(c * 0.98)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < p.lit.length; i++) {
    const { x, y } = cellAt(b, i), on = p.lit[i]!;
    if (i >= p.read) {
      if (on) box(g, x + gap / 2, y + gap / 2, c - gap, c - gap, NIGHT.yellow);
      else dot(g, x + c / 2, y + c / 2, c * 0.06, NIGHT.wall2);
      continue;
    }
    if (on) {
      g.globalAlpha = 0.17 + 0.13 * p.glow;
      box(g, x, y, c, c, NIGHT.yellow);
      g.globalAlpha = 1;
    }
    g.fillStyle = on ? NIGHT.yellow : FAINT;
    g.fillText(p.digits[i]!, x + c / 2, y + c * 0.54);
  }
  // 翻到這裡了
  if (p.read > 0 && p.read < p.lit.length) for (let k = 0; k < 5; k++) {
    const i = p.read - 1 - k;
    if (i < 0) break;
    const { x, y } = cellAt(b, i);
    g.globalAlpha = 1 - k / 5;
    box(g, x, y, c, c, NIGHT.cream);
  }
  for (const { at, to, t } of p.trials) {
    const { x, y } = cellAt(b, at), big = c * (1.9 - t * 0.7);
    g.globalAlpha = 1 - t * t;
    box(g, x + (c - big) / 2, y + (c - big) / 2, big, big, NIGHT.cream);
    g.font = `${Math.round(big * 0.98)}px ${FONT}`;
    g.fillStyle = NIGHT.ink;
    g.fillText(to, x + c / 2, y + c / 2 + big * 0.04);
  }
  g.globalAlpha = 1;
  g.lineWidth = Math.max(2, c * 0.12);
  for (const at of p.rings) {
    const { x, y } = cellAt(b, at);
    g.strokeStyle = NIGHT.cream;
    g.beginPath();
    g.arc(x + c / 2, y + c / 2, c * 0.95, 0, TAU);
    g.stroke();
  }
  if (p.cursor !== undefined) {
    const { x, y } = cellAt(b, p.cursor);
    g.strokeStyle = NIGHT.cream;
    g.strokeRect(x, y, c, c);
  }
}

export interface Stage {
  w: number;
  h: number;
  ground: number;
  board: Board;
  now: number;
  /** 小人跳起來多高，0～1 */
  hop: number;
}

export function stage(g: G, s: Stage, p: Picture) {
  const { w, h, ground, board: b } = s, wide = b.c * SIDE;
  const left = b.x, right = b.x + wide, up = b.y, down = b.y + wide, mid = b.x + wide / 2;
  const roomy = w - right > 150, frame = roomy ? 12 : 7;
  backdrop(g, { w, h, u: Math.min(1.1, h / 800), ground, step: 0, px: 0 });

  // 路燈：地方夠就站在旁邊，手機上站在畫架後面，燈頭從右上角探出來
  const x = roomy ? right + 92 : right - 16, tall = ground - up + (roomy ? 10 : 24), size = roomy ? 1.35 : 0.8;
  const spread = roomy ? Math.min(230, w - x + 60) : wide * 0.9;
  lamp(g, x, ground, { size, up: tall / (168 * size), glow: p.glow * (roomy ? 1 : 0.7), spread });

  // 畫架的腳
  for (const [from, to] of [[-0.16, -0.4], [0.16, 0.4], [0, 0]] as const) poly(g, [
    [mid + from * wide - 6, up - frame], [mid + from * wide + 6, up - frame], [mid + to * wide + 6, ground + 6], [mid + to * wide - 6, ground + 6],
  ], NIGHT.wood);
  box(g, left - frame, up - frame, wide + frame * 2, wide + frame * 2, NIGHT.wall2);
  if (roomy) box(g, left - frame - 14, down + frame, wide + frame * 2 + 28, 12, NIGHT.wood);
  picture(g, b, p);
  if (p.glow > 0) {
    // 燈光灑在圖上，從燈那一側亮過來
    const light = g.createRadialGradient(right, up, 0, right, up, wide * 1.35);
    light.addColorStop(0, 'rgb(255 198 26 / 0.22)');
    light.addColorStop(1, 'rgb(255 198 26 / 0)');
    g.globalAlpha = p.glow;
    g.fillStyle = light;
    g.fillRect(left, up, wide, wide);
    g.globalAlpha = 1;
  }
  // 手機上沒地方站，就站到畫的底下
  const under = ground - down - frame;
  if (roomy) person(g, left - 74, ground - s.hop * 26, { size: 1.15 });
  else if (under > 46) person(g, mid - wide * 0.13, ground - s.hop * 6, { size: Math.min(1, under / 86) });
}

/** 存下來帶走的那張，1080 × 1350 */
export function poster(g: G, p: Picture, title: string, ask: string) {
  const w = 1080, h = 1350, ground = h - 60;
  box(g, 0, 0, w, h, NIGHT.ink);
  box(g, 0, ground, w, h - ground, NIGHT.road);
  box(g, 28, 28, 1024, 1024, NIGHT.wall2);
  picture(g, { x: 40, y: 40, c: 50 }, p);
  lamp(g, 930, ground, { size: 1.15, spread: 130 });
  person(g, 868, ground, { size: 1.15 });
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = NIGHT.yellow;
  g.font = `52px ${FONT}`;
  g.fillText(title, 40, 1144);
  g.font = `32px ${FONT}`;
  g.fillStyle = NIGHT.cream;
  g.fillText(ask, 40, 1204);
  g.fillStyle = '#b3b0cf';
  g.fillText('wemee.github.io/math/primes/181', 40, 1256);
}

/** 放大鏡：中心對準畫布上的 (x, y)，鏡片放在 (lx, ly) */
export function lens(g: G, b: Board, p: Picture, x: number, y: number, lx: number, ly: number, r: number, zoom = 2.6) {
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = NIGHT.wood;
  g.lineWidth = 11;
  g.beginPath();
  g.moveTo(lx + r * 0.72, ly + r * 0.72);
  g.lineTo(lx + r * 1.25, ly + r * 1.25);
  g.stroke();
  g.beginPath();
  g.arc(lx, ly, r, 0, TAU);
  g.fillStyle = NIGHT.ink;
  g.fill();
  g.save();
  g.clip();
  picture(g, { x: lx + (b.x - x) * zoom, y: ly + (b.y - y) * zoom, c: b.c * zoom }, p);
  g.restore();
  g.beginPath(); // 畫圈圈的時候換過路徑了
  g.arc(lx, ly, r, 0, TAU);
  g.strokeStyle = NIGHT.cream;
  g.lineWidth = 5;
  g.stroke();
  g.restore();
}
