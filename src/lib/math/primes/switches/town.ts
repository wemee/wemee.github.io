/**
 * 一百盞燈的山坡小鎮：同一條夜路繞著山往下，從右邊走出去，就從下一層的左邊回來。
 * 純函式，拿到什麼畫什麼。
 */
import { clamp } from '@/lib/kit';
import { NIGHT, backdrop, box, dot, lamp, person, poly, text, type G, type Scene } from '../night';
import { LAMPS } from './rules';

export interface Town {
  scene: Scene;
  cols: number;
  rows: number;
  /** 一步、一層各幾 px */
  step: number;
  rise: number;
  left: number;
  top: number;
  /** 路面上放數字的那一條多高 */
  strip: number;
  /** 路燈的大小倍率 */
  size: number;
  num: number;
}

/** 小鎮放在 top 到 bottom 之間。窄螢幕一層 10 盞，寬螢幕一層 20 盞。手機橫著拿很矮，也要排 20 盞，不然燈會被壓扁 */
export function plan(scene: Scene, top: number, bottom: number): Town {
  const cols = scene.w >= 900 || (scene.w >= 700 && bottom - top < 480) ? 20 : 10;
  const rows = LAMPS / cols;
  const margin = scene.w < 900 ? 10 : 40;
  const step = Math.min((scene.w - margin * 2) / cols, 72);
  const rise = (bottom - top) / rows;
  const num = clamp(Math.min(step * 0.34, rise * 0.3), 11, 19);
  const strip = num + 5;
  return { scene, cols, rows, step, rise, top, strip, num, left: (scene.w - step * cols) / 2, size: clamp((rise - strip - 5) / 174, 0.06, 0.5) };
}

const rowOf = (t: Town, pos: number) => clamp(Math.ceil(pos / t.cols) - 1, 0, t.rows - 1);
const colX = (t: Town, pos: number, row: number) => t.left + (pos - row * t.cols - 0.5) * t.step;
/** 路面順著山勢微微起伏，每一層都差一點 */
const slope = (t: Town, x: number, row: number) => Math.sin(x / 210 + row * 0.55) * Math.min(t.rise * 0.045, 4);
const roadY = (t: Town, x: number, row: number) => t.top + (row + 1) * t.rise - t.strip + slope(t, x, row);

export interface Spot { x: number; y: number }
/** 第 pos 盞燈底下（可以在兩盞中間） */
export function spot(t: Town, pos: number): Spot {
  const row = rowOf(t, pos);
  const x = colX(t, pos, row);
  return { x, y: roadY(t, x, row) };
}

/** 手指最近的那一盞。一格只有三十幾 px 寬，所以整片都算數，不用點得準 */
export function nearest(t: Town, x: number, y: number): number {
  const row = clamp(Math.floor((y - t.top) / t.rise), 0, t.rows - 1);
  const col = clamp(Math.floor((x - t.left) / t.step), 0, t.cols - 1);
  return row * t.cols + col + 1;
}

export interface Walker {
  k: number;
  pos: number;
  /** 0 踩在地上 ～ 1 跳到最高 */
  air: number;
  /** 一大群人一起走時不寫背號 */
  crowd: boolean;
}

export interface TownLook {
  /** 每一盞的亮度 0～1，第 n 盞在 [n] */
  glow: ArrayLike<number>;
  /** 紅帽子站在哪一盞底下，0 是還沒站 */
  me: number;
  walkers: readonly Walker[];
  /** 剛走過的人留下的腳步：每隔 k 盞一個弧，畫到第 reach 盞 */
  trail: { k: number; reach: number } | null;
}

export function drawTown(g: G, t: Town, { glow, me, walkers, trail }: TownLook) {
  const { scene, rows, cols, step, size, strip } = t;
  const { w } = scene;
  backdrop(g, scene, 0, roadY(t, 0, 0));
  for (let row = 0; row < rows; row++) {
    // 每一層的山壁，越下面越暗，最後接到路面的顏色
    if (row) band(g, t, row - 1, strip, t.rise, row % 2 ? NIGHT.ink : NIGHT.hill);
    band(g, t, row, 0, strip + 1, NIGHT.road);
  }
  box(g, 0, t.top + rows * t.rise + 4, w, scene.h, NIGHT.road);

  if (trail && trail.k <= cols) hops(g, t, trail.k, trail.reach);

  for (let n = 1; n <= LAMPS; n++) {
    const { x, y } = spot(t, n);
    const lit = glow[n]!;
    lamp(g, x, y, { size, glow: lit, spread: step * 0.46 });
    // 縮到這麼小，燈泡只剩一兩 px，補大一點才看得出開關
    if (lit > 0) {
      const bulb = y - 164 * size;
      g.globalAlpha = lit * 0.22;
      dot(g, x, bulb, Math.max(30 * size, 8), NIGHT.yellow);
      g.globalAlpha = lit;
      dot(g, x, bulb, Math.max(10 * size, 3.4), NIGHT.yellow);
      g.globalAlpha = 1;
    }
    text(g, n, x, y + strip / 2 + 1, n === me ? t.num + 2 : t.num, n === me ? NIGHT.cream : lit > 0.5 ? NIGHT.yellow : NIGHT.dim);
  }

  const tall = Math.max(size * 1.35, 0.3);
  if (me) { const { x, y } = spot(t, me); person(g, x, y + 1, { size: tall }); }
  for (const p of walkers) {
    const row = rowOf(t, p.pos);
    // 剛從右邊走出去、從下一層左邊進來：兩頭都畫，才看得出是同一個人
    for (const r of row && p.pos - row * cols < 1 ? [row - 1, row] : [row]) {
      const x = colX(t, p.pos, r);
      const feet = roadY(t, x, r) - p.air * hopHeight(t, p.k);
      person(g, x, feet, { stride: p.pos * (p.k > cols ? 0.5 : 1 / p.k + 0.4), size: tall, shirt: NIGHT.wood });
      if (!p.crowd) text(g, p.k, x, feet - 90 * tall, Math.max(t.num, 15), NIGHT.cream);
    }
  }
}

/** 第 row 層的路面往下 from～to px 的那一條 */
function band(g: G, t: Town, row: number, from: number, to: number, fill: string) {
  const { w } = t.scene;
  const xs = Array.from({ length: 33 }, (_, i) => (i / 32) * w);
  poly(g, [...xs.map((x) => [x, roadY(t, x, row) + from] as const), ...xs.reverse().map((x) => [x, roadY(t, x, row) + to] as const)], fill);
}

const hopHeight = (t: Town, k: number) => (k > t.cols ? 3 : Math.min(t.rise * 0.34, 4 + k * t.step * 0.12));

/** 一步一個弧，像在數線上跳格子。跨到下一層的那一步，兩邊各畫一半 */
function hops(g: G, t: Town, k: number, reach: number) {
  const high = hopHeight(t, k);
  g.save();
  g.strokeStyle = NIGHT.cream;
  g.globalAlpha = 0.5;
  g.lineWidth = Math.max(1.2, t.size * 5);
  for (let n = k; n <= reach; n += k) {
    const a = n - k;
    for (const row of new Set([rowOf(t, a + 1), rowOf(t, n)])) {
      const from = colX(t, a, row), to = colX(t, n, row), y = roadY(t, (from + to) / 2, row);
      g.beginPath();
      g.moveTo(from, y);
      g.quadraticCurveTo((from + to) / 2, y - high * 2, to, y);
      g.stroke();
    }
  }
  g.restore();
}
