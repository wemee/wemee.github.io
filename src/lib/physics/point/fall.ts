/**
 * 掉進一條直直的隧道要多久。沒有摩擦、沒有空氣、不管地球在轉。
 * 一樣密的地球：重力剛好和離地心多遠成正比，不管洞往哪挖都是簡諧運動，半個週期就是到另一頭的時間。
 * 真的地球：密度用 PREM（Dziewonski & Anderson 1981，表 I），一層一層加起來算重力。
 */
import { EARTH } from './core';

const G = 6.6743e-11, SURFACE = 9.81;
/** 一樣密的地球，任何一條隧道的時間，秒 */
export const HALF = Math.PI * Math.sqrt((EARTH * 1000) / SURFACE);

/** 每層：外緣半徑（公里）、密度多項式（公克／立方公分，x＝半徑／6371） */
const PREM: [number, number[]][] = [
  [1221.5, [13.0885, 0, -8.8381]], [3480, [12.5815, -1.2638, -3.6426, -5.5281]], [5701, [7.9565, -6.4761, 5.5283, -3.0807]],
  [5771, [5.3197, -1.4836]], [5971, [11.2494, -8.0298]], [6151, [7.1089, -3.8045]], [6346.6, [2.691, 0.6924]],
  [6356, [2.9]], [6368, [2.6]], [6371, [1.02]],
];
export function density(r: number): number {
  const x = r / EARTH, poly = (PREM.find(([edge]) => r <= edge) ?? PREM[PREM.length - 1])[1];
  return poly.reduce((sum, c, i) => sum + c * x ** i, 0) * 1000;
}

let table: { g: Float64Array; well: Float64Array } | null = null;
/** 每 1 公里一格：重力（m/s²），和從地面掉到那裡每公斤換到多少能量（J） */
function inside() {
  if (table) return table;
  const g = new Float64Array(EARTH + 1), well = new Float64Array(EARTH + 1);
  let mass = 0;
  for (let r = 1; r <= EARTH; r++) {
    // 一公里切成四小片，層的交界才不會偏
    for (let k = 0; k < 4; k++) { const m = r - 1 + (k + 0.5) / 4; mass += 4 * Math.PI * (m * 1000) ** 2 * density(m) * 250; }
    g[r] = (G * mass) / (r * 1000) ** 2;
  }
  for (let r = EARTH - 1; r >= 0; r--) well[r] = well[r + 1] + ((g[r] + g[r + 1]) / 2) * 1000;
  return (table = { g, well });
}
const at = (list: Float64Array, r: number) => { const i = Math.min(EARTH - 1, Math.floor(r)); return list[i] + (list[i + 1] - list[i]) * (r - i); };
export const gravity = (r: number) => at(inside().g, r);

export interface Ride {
  /** 到另一頭幾秒 */
  time: number;
  /** 出發後 t 秒，走了全長的幾分之幾（0～1，過了就停在 1） */
  where(t: number): number;
}
/** 一樣密的地球：往哪挖都一樣 */
export const evenRide: Ride = { time: HALF, where: (t) => (1 - Math.cos((Math.min(Math.max(t, 0), HALF) / HALF) * Math.PI)) / 2 };
/** 一樣密的地球裡，過正中間那一下的速度，公里／秒 */
export const topSpeed = (dip: number) => (EARTH * Math.sin((dip * Math.PI) / 180) * Math.PI) / HALF;

/** 真的地球：往下 dip 度的直隧道 */
export function realRide(dip: number): Ride {
  const { well } = inside(), rad = (dip * Math.PI) / 180, half = EARTH * Math.sin(rad), low = EARTH * Math.cos(rad), N = 240;
  // 位置寫成 half·cos(u)，兩頭速度是零的地方才積得準
  const when = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const u = ((i + 0.5) / N) * (Math.PI / 2), r = Math.min(EARTH, Math.hypot(low, half * Math.cos(u)));
    when[i + 1] = when[i] + (half * 1000 * Math.sin(u) * (Math.PI / 2 / N)) / Math.sqrt(2 * Math.max(at(well, r), 1e-9));
  }
  const mid = when[N];
  const first = (t: number) => {
    let a = 0, b = N;
    while (b - a > 1) { const m = (a + b) >> 1; if (when[m] <= t) a = m; else b = m; }
    const u = ((a + (t - when[a]) / (when[b] - when[a])) / N) * (Math.PI / 2);
    return (1 - Math.cos(u)) / 2;
  };
  return { time: mid * 2, where: (t) => (t <= 0 ? 0 : t >= mid * 2 ? 1 : t <= mid ? first(t) : 1 - first(mid * 2 - t)) };
}
