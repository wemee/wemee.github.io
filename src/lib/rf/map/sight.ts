/**
 * 兩點之間：距離、剖面、視線、淨空、繞射損耗、收不收得到。
 *   const path = sight(PLACES.you, PLACES.trailhead);
 *   path.clear            // 直線有沒有被地面擋住
 *   path.lossDb           // 地形多收的 dB（自由空間以外的）
 *   link(PLACES.you, PLACES.hut).marginDb   // 還剩多少，負的就是送不到
 *
 * 繞射用 ITU-R P.526 的 Bullington 法：把整段地形換成一道等效刀鋒，刀鋒損耗就是 radio.ts 的 knifeEdgeLossDb。
 * 它適合用來回答「大概通不通」。沒有算的：樹林、身體、降雨、建物、多路徑。
 */
import { fresnelParameter, fresnelRadiusM, getRadioPreset, knifeEdgeLossDb, solveLink, type LinkResult } from '../radio';
import { GRID, heightAt, type Spot } from './terrain';

/** 有效地球半徑（4/3 倍），公尺。標準大氣會把電波往下彎，等於地球比較平 */
export const EFFECTIVE_EARTH_M = (4 / 3) * 6_371_000;
/** 拿在手上、掛在背包肩帶上的高度 */
export const HAND_M = 1.5;
/** 台灣 LoRa 用的 920–925 MHz 中間 */
export const LORA_MHZ = 923;

export const distanceKm = (a: Spot, b: Spot): number => Math.hypot(b.x - a.x, b.y - a.y);

/** a 看 b 的方位角，度，正北 0、順時針 */
export const bearingDeg = (a: Spot, b: Spot): number => ((Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI + 360) % 360;

/** 地球表面在兩端連線中間隆起多少，公尺 */
export const earthBulgeM = (d1Km: number, d2Km: number): number => (d1Km * d2Km * 1e6) / (2 * EFFECTIVE_EARTH_M);

export interface ProfilePoint extends Spot {
  /** 離起點幾公里 */
  d: number;
  /** 地面海拔 */
  ground: number;
  /** 視線在這裡的海拔，已扣掉地球隆起（所以可以直接和 ground 比） */
  sight: number;
  /** 第一菲涅耳區在這裡的半徑，公尺 */
  fresnel: number;
}

export interface SightOptions {
  /** 兩端天線離地高度，公尺 */
  fromM?: number;
  toM?: number;
  freqMHz?: number;
  /** 取樣間隔，公里 */
  step?: number;
}

export interface Sight {
  distanceKm: number;
  profile: ProfilePoint[];
  /** 視線沒有碰到地面 */
  clear: boolean;
  /** 最擠的那一點：離地最少的淨空（公尺，負的就是被擋），以及它是菲涅耳半徑的幾成 */
  tightest: ProfilePoint & { clearanceM: number; ratio: number };
  /** 高過視線的每一座山頭，由近到遠；over 是比視線高幾公尺 */
  blocks: (ProfilePoint & { over: number })[];
  /** 地形造成的額外損耗 */
  lossDb: number;
}

export function profile(from: Spot, to: Spot, options: SightOptions = {}): ProfilePoint[] {
  const { fromM = HAND_M, toM = HAND_M, freqMHz = LORA_MHZ, step = GRID.step } = options;
  const total = distanceKm(from, to);
  const n = Math.max(2, Math.ceil(total / step));
  const start = heightAt(from.x, from.y) + fromM;
  const end = heightAt(to.x, to.y) + toM;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const d = total * t;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    return {
      x,
      y,
      d,
      ground: heightAt(x, y),
      sight: start + (end - start) * t - earthBulgeM(d, total - d),
      fresnel: fresnelRadiusM(d * 1000, (total - d) * 1000, freqMHz),
    };
  });
}

export function sight(from: Spot, to: Spot, options: SightOptions = {}): Sight {
  const points = profile(from, to, options);
  const { freqMHz = LORA_MHZ } = options;
  const total = points[points.length - 1].d;
  const blocks: Sight['blocks'] = [];
  let tightest = { ...points[0], clearanceM: Infinity, ratio: Infinity };
  let inside = false;
  for (const p of points.slice(1, -1)) {
    const clearanceM = p.sight - p.ground;
    const ratio = clearanceM / p.fresnel;
    if (ratio < tightest.ratio) tightest = { ...p, clearanceM, ratio };
    if (clearanceM < 0) {
      if (!inside) blocks.push({ ...p, over: -clearanceM });
      else if (-clearanceM > blocks[blocks.length - 1].over) blocks[blocks.length - 1] = { ...p, over: -clearanceM };
    }
    inside = clearanceM < 0;
  }
  return { distanceKm: total, profile: points, clear: !blocks.length, tightest, blocks, lossDb: bullingtonDb(points, freqMHz) };
}

/** ITU-R P.526 §4.5.1，輸入是已經把地球隆起算進視線的剖面 */
function bullingtonDb(points: ProfilePoint[], freqMHz: number): number {
  const total = points[points.length - 1].d;
  if (total <= 0) return 0;
  const start = points[0].sight;
  const end = points[points.length - 1].sight;
  // 把隆起加回地面，就能用直線的斜率比
  const ground = (p: ProfilePoint) => p.ground + earthBulgeM(p.d, total - p.d);
  let fromSlope = -Infinity;
  let toSlope = -Infinity;
  let worst = -Infinity;
  for (const p of points.slice(1, -1)) {
    const g = ground(p);
    fromSlope = Math.max(fromSlope, (g - start) / p.d);
    toSlope = Math.max(toSlope, (g - end) / (total - p.d));
    const line = start + ((end - start) * p.d) / total;
    worst = Math.max(worst, fresnelParameter(g - line, p.d * 1000, (total - p.d) * 1000, freqMHz));
  }
  let nu = worst;
  if (fromSlope >= (end - start) / total) {
    const d = (end - start + toSlope * total) / (fromSlope + toSlope);
    const line = start + ((end - start) * d) / total;
    nu = fresnelParameter(start + fromSlope * d - line, d * 1000, (total - d) * 1000, freqMHz);
  }
  return terrainLossDb(nu, total);
}

/** 等效刀鋒 → 整段地形的損耗；後面那一項是 P.526 對「不只一道稜線」的補正 */
export function terrainLossDb(nu: number, distance: number): number {
  const edge = knifeEdgeLossDb(nu);
  return edge + (1 - Math.exp(-edge / 6)) * (10 + 0.02 * distance);
}

export interface Link extends LinkResult {
  sight: Sight;
  /** 地形多收的 */
  terrainDb: number;
  /** 送得到 */
  ok: boolean;
}

/** 整條鏈路：自由空間＋地形。預設兩端都是手持 LoRa（radio.ts 的 lora-longfast） */
export function link(from: Spot, to: Spot, options: SightOptions & { preset?: string; extraDb?: number } = {}): Link {
  const { preset = 'lora-longfast', extraDb = 0, ...rest } = options;
  const radio = getRadioPreset(preset);
  const path = sight(from, to, { freqMHz: radio.freqMHz, ...rest });
  const free = solveLink(radio.budget, path.distanceKm, rest.freqMHz ?? radio.freqMHz);
  const marginDb = free.marginDb - path.lossDb - extraDb;
  return { ...free, rxPowerDbm: free.rxPowerDbm - path.lossDb - extraDb, marginDb, sight: path, terrainDb: path.lossDb, ok: marginDb >= 0 };
}
