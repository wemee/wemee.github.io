/**
 * 站在這裡發射，整座山哪裡收得到：以發射點為中心，一圈一圈、每個方位各算一次餘裕。
 *   const c = coverage(PLACES.you);
 *   c.at({ x: 8.5, y: 6.94 })   // 那裡的餘裕 dB，負的收不到
 * 用極座標存，因為畫出來的就是同心圓；拖人的時候每次重算約 10 毫秒。
 * 算法和 sight.ts 的 link() 相同（自由空間＋Bullington 等效刀鋒），只是格子比較粗，差一兩 dB 正常。
 */
import { fsplDb, getRadioPreset, wavelengthM } from '../radio';
import { EFFECTIVE_EARTH_M, HAND_M, terrainLossDb } from './sight';
import { heightAt, type Spot } from './terrain';

export interface CoverageOptions {
  /** 發射天線、接收天線離地高度，公尺 */
  fromM?: number;
  toM?: number;
  preset?: string;
  freqMHz?: number;
  /** 額外的增減，dB（換天線、換功率、樹林） */
  extraDb?: number;
  /** 往這個方位（度，正北 0、順時針）多幾 dB：天線方向圖 */
  gainDb?: (bearing: number) => number;
  /** 方位數、每圈間隔（公里）、最遠（公里） */
  rays?: number;
  step?: number;
  reach?: number;
}

export interface Coverage extends Spot {
  rays: number;
  rings: number;
  step: number;
  /** [方位 * rings + 圈] 的餘裕 dB */
  margin: Float32Array;
  at(p: Spot): number;
}

export function coverage(from: Spot, options: CoverageOptions = {}): Coverage {
  const { fromM = HAND_M, toM = HAND_M, preset = 'lora-longfast', extraDb = 0, gainDb, rays = 360, step = 0.06, reach = 12 } = options;
  const radio = getRadioPreset(preset);
  const freq = options.freqMHz ?? radio.freqMHz;
  const b = radio.budget;
  const budget = b.txPowerDbm + b.txGainDbi - b.txLossDb + b.rxGainDbi - b.rxLossDb - b.sensitivityDbm + extraDb;
  const rings = Math.ceil(reach / step);
  const margin = new Float32Array(rays * rings);
  const start = heightAt(from.x, from.y) + fromM;

  /** 每個方位量地面的距離（公里）。腳邊多量兩點：離天線二十公尺的小土堆，擋得比遠方的山還兇 */
  const near = [0.02, 0.04].filter((d) => d < step * 0.9);
  const km = Float64Array.from({ length: near.length + rings }, (_, i) => near[i] ?? (i - near.length + 1) * step);
  const free = new Float32Array(rings);
  /** radio.ts 的 fresnelParameter，公里版；一次覆蓋要叫七萬次，波長先算好 */
  const lambda = wavelengthM(freq);
  const nuOf = (h: number, d1: number, d2: number) => h * Math.sqrt((2 * (d1 + d2)) / (lambda * d1 * d2 * 1000));
  for (let r = 0; r < rings; r++) free[r] = budget - fsplDb((r + 1) * step, freq);
  /** 換成「地球是平的、地面往下掉」：離發射點 d 公里的地面要扣掉 d²/2a */
  const drop = km.map((d) => (d * 1000) ** 2 / (2 * EFFECTIVE_EARTH_M));
  const ground = new Float64Array(km.length);
  /** 走過的地面的上凸包（第幾個量測點）。從後面回頭看，擋住視線的一定是凸包上的點，不必每次全部掃過 */
  const hull = new Int32Array(km.length);

  for (let a = 0; a < rays; a++) {
    const bearing = (a / rays) * 360;
    const sin = Math.sin((bearing * Math.PI) / 180);
    const cos = Math.cos((bearing * Math.PI) / 180);
    const gain = gainDb ? gainDb(bearing) : 0;
    let horizon = -Infinity;
    let size = 0;
    for (let i = 0; i < km.length; i++) {
      const d = km[i];
      ground[i] = heightAt(from.x + sin * d, from.y - cos * d) - drop[i];
      const ring = i - near.length;
      if (ring >= 0) {
        const end = ground[i] + toM;
        const line = (end - start) / d;
        let nu = -1;
        if (horizon >= line) {
          // 看不到：兩端各自往上看到的稜線延伸出去，交點就是等效刀鋒
          let back = -Infinity;
          for (let k = size - 1; k >= 0; k--) {
            const s = (ground[hull[k]] - end) / (d - km[hull[k]]);
            if (s < back) break;
            back = s;
          }
          const db = (end - start + back * d) / (horizon + back);
          nu = nuOf((horizon - line) * db, db, d - db);
        } else {
          // 看得到：找最擠的那一點。離兩端越近，同樣的高度差扣越多
          for (let k = 0; k < size; k++) {
            const p = km[hull[k]];
            nu = Math.max(nu, nuOf(ground[hull[k]] - start - line * p, p, d - p));
          }
        }
        margin[a * rings + ring] = free[ring] + gain - (nu > -0.7 ? terrainLossDb(nu, d) : 0);
      }
      horizon = Math.max(horizon, (ground[i] - start) / d);
      while (size > 1) {
        const [p, q] = [hull[size - 2], hull[size - 1]];
        if ((ground[q] - ground[p]) * (d - km[p]) > (ground[i] - ground[p]) * (km[q] - km[p])) break;
        size--;
      }
      hull[size++] = i;
    }
  }

  return {
    x: from.x,
    y: from.y,
    rays,
    rings,
    step,
    margin,
    at(p) {
      const d = Math.hypot(p.x - from.x, p.y - from.y);
      const r = Math.min(rings - 1, Math.max(0, Math.round(d / step) - 1));
      const a = Math.round((((Math.atan2(p.x - from.x, from.y - p.y) / (2 * Math.PI)) + 1) % 1) * rays) % rays;
      return margin[a * rings + r];
    },
  };
}
