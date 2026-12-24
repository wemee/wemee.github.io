/**
 * 手繪的筆畫 → 一條首尾相接、等速走完的路，才能拿去做 DFT。單位是「格」，y 向上。
 *
 * 兩件事決定了圓圈用得省不省：
 * - 等弧長重新取樣。照手的快慢取樣的話，畫慢的地方點特別密，圓都浪費在那裡。
 * - 抬筆的路也算在內，而且走成順的弧線（毛筆字的牽絲）。硬跳過去的話，那一刀要很多小圓才切得出來。
 */
import type { Pt } from '../paper/pen';

export interface Loop {
  /** N 個點，第 n 個是 n/N 圈的時候筆在哪 */
  points: Pt[];
  /** 這個時候筆有沒有碰到紙 */
  down: boolean[];
}

export const N = 1024;
/** 抬筆的時候走快一點，圓才不會花太多力氣在看不見的地方 */
const LIFT_SPEED = 2.2;
/** 取樣間距（格），一格大約 30px */
const STEP = 0.06;

const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

export function lengthOf(points: readonly Pt[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) sum += dist(points[i - 1], points[i]);
  return sum;
}

export function sizeOf(points: readonly Pt[]): { x: [number, number]; y: [number, number]; span: number } {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x: [x0, x1], y: [y0, y1], span: Math.hypot(x1 - x0, y1 - y0) };
}

/** 沿著折線走，每一段等長，頭尾一定是原來的頭尾 */
export function even(points: readonly Pt[], count: number): Pt[] {
  const total = lengthOf(points);
  if (!total) return Array.from({ length: count }, () => points[0]);
  const out: Pt[] = [];
  let i = 1;
  let walked = 0;
  for (let n = 0; n < count; n++) {
    const want = (total * n) / (count - 1);
    while (i < points.length - 1 && walked + dist(points[i - 1], points[i]) < want) walked += dist(points[i - 1], points[i++]);
    const d = dist(points[i - 1], points[i]);
    out.push(mix(points[i - 1], points[i], d ? Math.min((want - walked) / d, 1) : 0));
  }
  return out;
}

/** 滑鼠座標是整數，直接用會有一格一格的階梯。輕輕順過，頭尾不動，尖角還在 */
export function smooth(points: readonly Pt[], passes = 3): Pt[] {
  let line = even(points, Math.max(Math.round(lengthOf(points) / STEP), 4) + 1);
  for (let k = 0; k < passes; k++) {
    line = line.map((p, i) => {
      if (!i || i === line.length - 1) return p;
      const [a, b] = [line[i - 1], line[i + 1]];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  return line;
}

/** 從 a 飛到 b：離開和落下的方向接著前後那一筆 */
function lift(a: Pt, da: Pt, b: Pt, db: Pt): Pt[] {
  const h = dist(a, b) * 0.9;
  const n = Math.max(Math.ceil(dist(a, b) / STEP), 6);
  return Array.from({ length: n + 1 }, (_, i): Pt => {
    const t = i / n;
    const [t2, t3] = [t * t, t * t * t];
    const [p, q, u, v] = [2 * t3 - 3 * t2 + 1, 3 * t2 - 2 * t3, (t3 - 2 * t2 + t) * h, (t3 - t2) * h];
    return [p * a[0] + q * b[0] + u * da[0] + v * db[0], p * a[1] + q * b[1] + u * da[1] + v * db[1]];
  });
}

/** 一筆的起筆或收筆朝哪個方向（單位向量），看 0.6 格長才不會被最後一抖騙走 */
function heading(line: readonly Pt[], end: boolean): Pt {
  const reach = Math.min(Math.round(0.6 / STEP), line.length - 1);
  const [a, b] = end ? [line[line.length - 1 - reach], line[line.length - 1]] : [line[0], line[reach]];
  const d = dist(a, b) || 1;
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
}

/**
 * 頭尾幾乎碰到：當作他想接起來，把差的那一點攤給最後一段，圖才會真的閉合。
 * 圓、橢圓、愛心都是這樣畫出來的。
 */
function closeUp(line: Pt[]): Pt[] | null {
  const [head, tail] = [line[0], line[line.length - 1]];
  const gap = dist(head, tail);
  const total = lengthOf(line);
  if (gap > Math.max(sizeOf(line).span * 0.13, 0.35) || gap * 6 > total) return null;
  const from = line.length * 0.72;
  return line.map((p, i) => {
    const k = Math.min(Math.max((i - from) / (line.length - 1 - from), 0), 1);
    const w = k * k * (3 - 2 * k);
    return [p[0] + (head[0] - tail[0]) * w, p[1] + (head[1] - tail[1]) * w];
  });
}

/** 有沒有畫到東西。只是點一下、或抖了一下不算 */
export const drawn = (stroke: readonly Pt[]): boolean => stroke.length > 2 && lengthOf(stroke) > 0.8;

export function loopOf(strokes: readonly (readonly Pt[])[], n = N): Loop {
  const lines = strokes.filter((s) => s.length > 1 && lengthOf(s) > 0).map((s) => smooth(s));
  if (!lines.length) return { points: [], down: [] };
  const closed = lines.length === 1 ? closeUp(lines[0]) : null;

  const legs: { line: Pt[]; down: boolean; long: number; time: number }[] = [];
  const go = (line: Pt[], on: boolean) => {
    const long = lengthOf(line);
    legs.push({ line, down: on, long, time: on ? long : long / LIFT_SPEED });
  };
  if (closed) go(closed, true);
  else {
    lines.forEach((line, i) => {
      const next = lines[(i + 1) % lines.length];
      go(line, true);
      go(lift(line[line.length - 1], heading(line, true), next[0], heading(next, false)), false);
    });
  }

  const total = legs.reduce((s, l) => s + l.time, 0);
  const points: Pt[] = [];
  const down: boolean[] = [];
  let leg = 0;
  let before = 0;
  let i = 1;
  let walked = 0;
  for (let k = 0; k < n; k++) {
    const t = (total * k) / n;
    while (leg < legs.length - 1 && t >= before + legs[leg].time) {
      before += legs[leg++].time;
      i = 1;
      walked = 0;
    }
    const { line, long, time, down: on } = legs[leg];
    const want = Math.min((t - before) / (time || 1), 1) * long;
    while (i < line.length - 1 && walked + dist(line[i - 1], line[i]) < want) walked += dist(line[i - 1], line[i++]);
    const d = dist(line[i - 1], line[i]);
    points.push(mix(line[i - 1], line[i], d ? Math.min((want - walked) / d, 1) : 0));
    down.push(on);
  }
  return { points, down };
}

/** 筆碰到紙的那幾段，每段 [從第幾點, 到第幾點]（含頭含尾） */
export function runs(down: readonly boolean[]): [number, number][] {
  const out: [number, number][] = [];
  down.forEach((on, i) => {
    if (!on) return;
    if (i && down[i - 1]) out[out.length - 1][1] = i;
    else out.push([i, i]);
  });
  return out;
}
