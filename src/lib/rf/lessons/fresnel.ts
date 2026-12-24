/**
 * 第 2 站「電波很胖」的規則：把山沿著一條線切開、推高其中一座、拔桿子、換頻率，看地面收多少。
 *   const cut = cutTo(PLACES.hut);
 *   measure(cut, { ...HANDS, fromM: 4 }).lossDb        // 桿子 4 公尺，剩幾 dB 的損耗
 * 高度一律用「比兩端地面連線高幾公尺」（u）。山屋比鞍部低三百公尺，不把它拉平，十幾公尺胖的橄欖球根本看不見。
 * 損耗和 sight.ts 的 sight() 同一套（ITU-R P.526 Bullington），差別只是這裡的地面可以動，測試守著兩邊一致。
 */
import { fresnelParameter, fresnelRadiusM, SPEED_OF_LIGHT } from '../radio';
import { PLACES } from '../map/places';
import { distanceKm, earthBulgeM, HAND_M, LORA_MHZ, terrainLossDb } from '../map/sight';
import { GRID, heightAt, type Spot } from '../map/terrain';

export interface Cut {
  from: Spot;
  to: Spot;
  /** 兩端距離，公里 */
  km: number;
  /** 每 step 一點的地面 u（公尺），第 0 點是起點、最後一點是終點 */
  ground: Float64Array;
  /** 每一點離起點幾公里 */
  d: Float64Array;
}

export interface Setup {
  /** 兩端天線離地，公尺 */
  fromM: number;
  toM: number;
  mhz: number;
  /** 被手指推出來的那座山：在幾公里處、山尖的 u。null 是沒動過 */
  peak: { d: number; u: number } | null;
}

/** 無線電拿在手上，沒有人動過山 */
export const HANDS: Setup = { fromM: HAND_M, toM: HAND_M, mhz: LORA_MHZ, peak: null };
/** 先借你兩根十公尺的桿子：腳邊的地就啃不到，才看得清楚中間那座山 */
export const POLES: Setup = { ...HANDS, fromM: 10, toM: 10 };
export const MHZ = { min: 145, max: 2437 } as const;
export const BANDS = [
  { mhz: 145, name: '業餘對講機' },
  { mhz: 433, name: '遙控器' },
  { mhz: 923, name: 'LoRa' },
  { mhz: 2437, name: 'Wi-Fi' },
] as const;

/** 沿線往前後延伸也能問：畫圖時兩端外面還有山 */
export function groundAt(cut: Pick<Cut, 'from' | 'to' | 'km'>, d: number): number {
  const { from, to, km } = cut;
  const t = d / km;
  const base = heightAt(from.x, from.y) + (heightAt(to.x, to.y) - heightAt(from.x, from.y)) * t;
  return heightAt(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t) - base + earthBulgeM(d, km - d);
}

/** 沿著 from → to 切一刀。from 不給就是第 2 站站的地方，喘氣鞍部 */
export function cutTo(to: Spot, from: Spot = PLACES.saddle): Cut {
  const km = distanceKm(from, to);
  const n = Math.max(2, Math.ceil(km / GRID.step));
  const d = Float64Array.from({ length: n + 1 }, (_, i) => (km * i) / n);
  return { from, to, km, d, ground: d.map((x) => groundAt({ from, to, km }, x)) };
}

/** 推出來的山有多寬，公里（高度降到 1/e 的地方） */
const PEAK_KM = 0.085;
/** 推過之後的地面。只會長高，不會挖下去 */
export function raise(ground: number, d: number, peak: Setup['peak'], foot: number): number {
  if (!peak || peak.u <= foot) return ground;
  return Math.max(ground, ground + (peak.u - foot) * Math.exp(-(((d - peak.d) / PEAK_KM) ** 2)));
}

export interface Reading {
  lossDb: number;
  /** 等效刀鋒的 ν，和它在幾公里處 */
  nu: number;
  at: number;
  /** 視線沒有被擋住 */
  clear: boolean;
  /**
   * 橄欖球被占掉最多的一點：在幾公里處、淨空幾公尺、是那裡半徑的幾成。給畫圖用的，不是「山離視線多遠」：
   * 中間那座山還低的時候，最擠的是桿子腳邊的地。要說山有多高用 peakGap，要說誰擋著用 tallest
   */
  tight: { d: number; gap: number; ratio: number };
}

/** 視線在 d 公里處的 u */
export const sightLine = (cut: Pick<Cut, 'km'>, s: Setup, d: number): number => s.fromM + ((s.toM - s.fromM) * d) / cut.km;
/** 橄欖球在 d 公里處的半徑，公尺 */
export const radiusAt = (cut: Pick<Cut, 'km'>, mhz: number, d: number): number => (d <= 0 || d >= cut.km ? 0 : fresnelRadiusM(d * 1000, (cut.km - d) * 1000, mhz));
/** 要讓 d 公里處的半徑是 r 公尺，得用多少 MHz：捏橄欖球用的，r = √(λd₁d₂/d) 倒過來 */
export const mhzForRadius = (cut: Pick<Cut, 'km'>, d: number, r: number): number => (SPEED_OF_LIGHT * d * (cut.km - d) * 1000) / (cut.km * r * r) / 1e6;

export function measure(cut: Cut, s: Setup): Reading {
  const { km } = cut;
  const foot = s.peak ? groundAt(cut, s.peak.d) : 0;
  const [a, b] = [s.fromM, s.toM];
  let fromSlope = -Infinity;
  let toSlope = -Infinity;
  let nu = -Infinity;
  let at = 0;
  let clear = true;
  let tight = { d: 0, gap: Infinity, ratio: Infinity };
  for (let i = 1; i < cut.d.length - 1; i++) {
    const d = cut.d[i];
    const g = raise(cut.ground[i], d, s.peak, foot);
    fromSlope = Math.max(fromSlope, (g - a) / d);
    toSlope = Math.max(toSlope, (g - b) / (km - d));
    const line = a + ((b - a) * d) / km;
    const v = fresnelParameter(g - line, d * 1000, (km - d) * 1000, s.mhz);
    if (v > nu) [nu, at] = [v, d];
    const gap = line - g;
    if (gap < 0) clear = false;
    const ratio = gap / radiusAt(cut, s.mhz, d);
    if (ratio < tight.ratio) tight = { d, gap, ratio };
  }
  // 視線被擋住才換成等效刀鋒；剛好擦到（兩邊斜率加起來是 0）時，上面找到的那一點就是答案
  if (fromSlope > (b - a) / km && fromSlope + toSlope > 1e-9) {
    const d = (b - a + toSlope * km) / (fromSlope + toSlope);
    nu = fresnelParameter(a + fromSlope * d - (a + ((b - a) * d) / km), d * 1000, (km - d) * 1000, s.mhz);
    at = d;
  }
  return { lossDb: terrainLossDb(nu, km), nu, at, clear, tight };
}

/** 被推的那個山尖離視線幾公尺；高過視線是負的 */
export const peakGap = (cut: Pick<Cut, 'km'>, s: Setup, peak: NonNullable<Setup['peak']>): number => sightLine(cut, s, peak.d) - peak.u;

/** 地面高出視線最多的一點：在幾公里處、高出幾公尺（沒擋到是負的） */
export function tallest(cut: Cut, s: Setup): { d: number; over: number } {
  const foot = s.peak ? groundAt(cut, s.peak.d) : 0;
  let best = { d: 0, over: -Infinity };
  for (let i = 1; i < cut.d.length - 1; i++) {
    const d = cut.d[i];
    const over = raise(cut.ground[i], d, s.peak, foot) - sightLine(cut, s, d);
    if (over > best.over) best = { d, over };
  }
  return best;
}

/** 桿子要拔多高，地面才一點都不收（公尺，精確到十公分） */
export function mastFor(cut: Cut, s: Setup = HANDS, enoughDb = 0.05): number {
  let [lo, hi] = [0, 4000];
  while (hi - lo > 0.01) {
    const mid = (lo + hi) / 2;
    if (measure(cut, { ...s, fromM: mid }).lossDb > enoughDb) lo = mid;
    else hi = mid;
  }
  return Math.ceil(hi * 10) / 10;
}

/** 中間那座小山本來的位置和高度 */
export function hump(cut: Cut): { d: number; u: number } {
  let best = { d: 0, u: -Infinity };
  cut.d.forEach((d, i) => {
    if (d > cut.km * 0.35 && d < cut.km * 0.7 && cut.ground[i] > best.u) best = { d, u: cut.ground[i] };
  });
  return best;
}

/** 損耗 dB → 還剩幾成（0～1） */
export const shareOf = (lossDb: number): number => 10 ** (-lossDb / 10);
/** 人看得懂的寫法：全部、72%、1/4、1/2,600 */
export function shareText(lossDb: number): string {
  const share = shareOf(lossDb);
  if (share > 0.985) return '全部';
  if (share > 0.55) return `${Math.round(share * 100)}%`;
  const n = Math.round(1 / share);
  if (n < 1000) return `1/${n}`;
  const step = 10 ** (Math.floor(Math.log10(n)) - 1);
  const round = Math.round(n / step) * step;
  return round < 10_000 ? `1/${round.toLocaleString('en')}` : `1/${Math.round(round / 10_000).toLocaleString('en')} 萬`;
}

/** 台北 101，公尺 */
export const TAIPEI_101_M = 508;
