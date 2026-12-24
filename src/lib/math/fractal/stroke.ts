/**
 * 手畫的一筆 → 一條可以拿來一直換的折線（rule.ts 的 rule）。單位是「格」。
 *
 * 亂畫的線會有兩種麻煩，都用同一招解決：頭尾順著方向各接一截，你畫的那一段原封不動。
 * - 某一段比頭尾的距離還長（畫一個圈，頭尾根本碰在一起），換一次就變大一次，會衝出紙外。
 * - 每一段都不長，但縮小版的面積加起來比整張還大，換幾次就疊成一團墨。
 * 底線變長，每一段的倍率就跟著變小。
 */
import { lengthOf, sizeOf, smooth } from '../fourier/path';
import type { Pt } from '../paper/pen';
import { dist, mix, ratios } from './rule';

/** 最多記得住幾段（不含接上去的兩截） */
export const MOST = 8;
/** 最長的一段最多是底線的幾倍。再長也收得攏，只是要換幾十次才看得出來 */
export const LONGEST = 0.78;
/** 縮小版的面積加起來最多是整張的幾倍（Σr²）。剛好 1 的時候維度是 2，直角的 ∧ 就在這裡 */
const CROWDED = 1.06;
/** 要接的時候，接到這麼鬆 */
const ROOMY = 0.85;

/** ok 直接能用　straight 一直線　closed 頭尾碰在一起　long 有一段太長　crowded 太擠 */
export type Kind = 'ok' | 'straight' | 'closed' | 'long' | 'crowded';

export interface Stroke {
  kind: Kind;
  /** 換的規則，頭尾就是底線的兩端 */
  rule: Pt[];
  /** 頭尾各接了一截：rule 的第一段和最後一段不是你畫的 */
  tails: boolean;
  /** 手畫的線（順過），和同一點在折線上的位置。把 line 慢慢移到 goal，就是「拉直」 */
  line: Pt[];
  goal: Pt[];
}

/** 有沒有畫到東西。只點一下、抖一下不算 */
export const isStroke = (raw: readonly Pt[]): boolean => raw.length > 1 && sizeOf(raw).span > 0.7;

const area = (rule: readonly Pt[]) => ratios(rule).reduce((s, r) => s + r * r, 0);
const longest = (rule: readonly Pt[]) => Math.max(...ratios(rule));

export function read(raw: readonly Pt[]): Stroke {
  const line = smooth(raw);
  const { span } = sizeOf(line);
  const keep = corners(line, span);
  let own = keep.map((i) => line[i]);
  const gap = dist(own[0], own[own.length - 1]);
  // 頭尾差一點點就碰到：當作他想接起來
  const closed = own.length > 3 && gap < span * 0.16;
  if (closed) own = [...own.slice(0, -1), own[0]];
  own = forks(own, span);

  // 一直線沒有轉折可以抓，中間給一個
  const straight = own.length < 3;
  if (straight) own = [own[0], mix(own[0], own[1], 0.5), own[1]];
  const goal = straight ? along(line, [0, line.length - 1], [own[0], own[2]]) : along(line, keep, own);

  const kind: Kind = straight ? 'straight' : closed ? 'closed' : longest(own) > LONGEST ? 'long' : area(own) > CROWDED ? 'crowded' : 'ok';
  const tails = kind === 'closed' || kind === 'long' || kind === 'crowded';
  return { kind, rule: tails ? extend(own) : own, tails, line, goal };
}

/** 頭尾各接一截，剛好長到不會越換越大、也不會疊成一團 */
export function extend(own: readonly Pt[]): Pt[] {
  const [a, b] = [own[0], own[own.length - 1]];
  const [u, v] = heading(own);
  const reach = (t: number): Pt[] => [[a[0] - u * t, a[1] - v * t], ...own, [b[0] + u * t, b[1] + v * t]];
  const fine = (t: number) => area(reach(t)) <= ROOMY && longest(reach(t)) <= LONGEST;
  // 接得越長，每一段的倍率越小，兩截自己各趨近 1/2：Σr² 一定降得到 0.5 附近，所以找得到
  let hi = lengthOf(own) / 64;
  while (!fine(hi)) hi *= 1.5;
  let lo = hi / 1.5;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (fine(mid)) hi = mid;
    else lo = mid;
  }
  return reach(hi);
}

/** 往哪個方向接：順著頭尾。頭尾碰在一起的就橫著切過去，圈圈掛在線上 */
function heading(own: readonly Pt[]): Pt {
  const [a, b] = [own[0], own[own.length - 1]];
  let [x, y] = [b[0] - a[0], b[1] - a[1]];
  if (Math.hypot(x, y) < sizeOf(own).span * 0.02) {
    const n = own.length - 1;
    const [cx, cy] = own.slice(0, n).reduce(([sx, sy], p) => [sx + p[0] / n, sy + p[1] / n], [0, 0]);
    [x, y] = [a[1] - cy, cx - a[0]];
    if (x < 0) [x, y] = [-x, -y];
  }
  const d = Math.hypot(x, y) || 1;
  return [x / d, y / d];
}

/* ------------------------------------------------ 找轉折 */

/** 來回描的樹枝：回到分岔的地方不會剛剛好，差一點點就算同一點 */
function forks(own: readonly Pt[], span: number): Pt[] {
  const out = [...own];
  for (let i = 2; i < out.length; i++) {
    const back = out.findIndex((p, k) => k < i - 1 && !(k === 0 && i === out.length - 1) && dist(p, out[i]) < span * 0.075);
    if (back >= 0 && dist(out[back], out[i - 1]) > 0) out[i] = out[back];
  }
  return out;
}

/** 離直線最遠的那一點就是轉折，一直找到剩下的都差不多直（Douglas–Peucker）。回傳是 line 的第幾點 */
function corners(line: readonly Pt[], span: number): number[] {
  const keep = split(line, span * 0.035);
  // 太多段：一次拿掉一個最不起眼的。把標準整個放寬的話，一排一樣高的鋸齒會一次全部不見
  while (keep.length - 1 > MOST) {
    let least = 1;
    for (let i = 2; i < keep.length - 1; i++) if (bump(line, keep, i) < bump(line, keep, least)) least = i;
    keep.splice(least, 1);
  }
  // 收筆的小勾、轉角的小抖：太短的一段併進隔壁
  for (;;) {
    let worst = -1;
    let least = span * 0.07;
    for (let i = 1; i < keep.length; i++) {
      const d = dist(line[keep[i - 1]], line[keep[i]]);
      if (d < least) [worst, least] = [i, d];
    }
    if (worst < 0 || keep.length < 3) return keep;
    keep.splice(worst === keep.length - 1 ? worst - 1 : worst === 1 ? 1 : blunter(line, keep, worst), 1);
  }
}

/** 短短一段的兩端，拿掉哪一個比較不影響形狀 */
const blunter = (line: readonly Pt[], keep: readonly number[], i: number): number => (bump(line, keep, i - 1) < bump(line, keep, i) ? i - 1 : i);
/** 這個轉折凸出多少 */
const bump = (line: readonly Pt[], keep: readonly number[], k: number): number => off(line[keep[k]], line[keep[k - 1]], line[keep[k + 1]]);

function split(line: readonly Pt[], slack: number): number[] {
  const out = [0];
  const go = (from: number, to: number) => {
    let far = -1;
    let most = slack;
    for (let i = from + 1; i < to; i++) {
      const d = off(line[i], line[from], line[to]);
      if (d > most) [far, most] = [i, d];
    }
    if (far < 0) return void out.push(to);
    go(from, far);
    go(far, to);
  };
  go(0, line.length - 1);
  return out;
}

/** 一點離線段 a→b 多遠 */
function off(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(Math.max(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0), 1);
  return dist(p, [a[0] + dx * t, a[1] + dy * t]);
}

/** 手畫線上的每一點，拉直以後在折線的哪裡 */
function along(line: readonly Pt[], keep: readonly number[], own: readonly Pt[]): Pt[] {
  let leg = 1;
  return line.map((_, i) => {
    while (leg < keep.length - 1 && i > keep[leg]) leg++;
    const [from, to] = [keep[leg - 1], keep[leg]];
    return mix(own[leg - 1], own[leg], (i - from) / (to - from || 1));
  });
}

/* ------------------------------------------------ 拖的時候 */

/** 和第 j 個轉折踩在同一點上的（樹枝的分岔、圈圈接回來的地方）。拖的時候要一起走，不然會裂開 */
export const twins = (rule: readonly Pt[], j: number): number[] =>
  rule.flatMap((p, i) => (dist(p, rule[j]) < 1e-6 ? [i] : []));

/**
 * 第 j 個轉折（和踩在同一點的）想移到 to，最近能到哪。每一段都不能超過底線的 most 倍，
 * 超過的地方就像手臂伸直了一樣拉不過去。
 */
export function reach(rule: readonly Pt[], j: number, to: Pt, most: number): Pt {
  const n = rule.length - 1;
  const mine = twins(rule, j);
  const fine = (p: Pt) => {
    const next = rule.map((q, i) => (mine.includes(i) ? p : q));
    return dist(next[0], next[n]) > 1e-6 && longest(next) <= most + 1e-9;
  };
  if (fine(to)) return to;
  const near = [...new Set(mine.flatMap((i) => [i - 1, i + 1]))].filter((i) => i >= 0 && i <= n && !mine.includes(i));
  const ends = mine.filter((i) => i === 0 || i === n);
  let p = to;
  // 中間的點：離左右鄰居都不能超過 most × 底線，要去幾個圓共有的那一塊裡，離手最近的地方
  if (!ends.length) p = closest(to, near.map((i) => rule[i]), dist(rule[0], rule[n]) * most);
  else for (let k = 0; k < 24; k++) {
    // 頭尾：底線跟著變。鄰居那一段要短（阿波羅尼斯圓的裡面），離另一頭要夠遠
    const other = rule[ends[0] ? 0 : n];
    const q = most * most;
    for (const i of near) {
      const c: Pt = [(rule[i][0] - q * other[0]) / (1 - q), (rule[i][1] - q * other[1]) / (1 - q)];
      p = into(p, c, (most * dist(rule[i], other)) / (1 - q));
    }
    const rest = Math.max(0, ...rule.slice(1).map((v, i) => (mine.includes(i) || mine.includes(i + 1) ? 0 : dist(rule[i], v))));
    const d = dist(other, p) || 1e-9;
    if (d * most < rest) p = mix(other, p, rest / most / d);
  }
  if (fine(p)) return p;
  // 還差一點點：從原來的地方往那裡走，走到不行為止
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (fine(mix(rule[j], p, mid))) lo = mid;
    else hi = mid;
  }
  return mix(rule[j], p, lo);
}

/** 幾個一樣大的圓共有的地方，離 to 最近的一點：不是在某個圓的邊上，就是在兩個圓的交點 */
function closest(to: Pt, centers: readonly Pt[], r: number): Pt {
  const spots: Pt[] = centers.map((c) => into(to, c, r));
  centers.forEach((a, i) => {
    for (const b of centers.slice(i + 1)) {
      const half = dist(a, b) / 2;
      if (half < 1e-9 || half > r) continue;
      const up = Math.sqrt(r * r - half * half) / (2 * half);
      const [mx, my] = mix(a, b, 0.5);
      for (const s of [up, -up]) spots.push([mx - (b[1] - a[1]) * s, my + (b[0] - a[0]) * s]);
    }
  });
  const shared = spots.filter((p) => centers.every((c) => dist(c, p) <= r + 1e-9));
  return shared.reduce((best, p) => (dist(p, to) < dist(best, to) ? p : best), shared[0] ?? to);
}

/** 拉回圓裡面 */
function into(p: Pt, c: Pt, r: number): Pt {
  const d = dist(c, p);
  return d <= r ? p : mix(c, p, r / d);
}
