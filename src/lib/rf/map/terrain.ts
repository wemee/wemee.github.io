/**
 * 歸零山的高度圖。整個電波專區都在這座虛構的山上，所有課共用同一份地形。
 *   heightAt(6.9, 3.8)  → 公尺
 * 座標：x 往東、y 往南，單位公里，原點是地圖左上角（西北角）。畫面和計算都用這一套。
 * 資料由 scripts/rf-map/build.ts 產生，不要手改 terrain.data.ts。
 */
import { HEIGHTS } from './terrain.data';
import { decodeHeights } from './codec';

export interface Spot {
  x: number;
  y: number;
}

export const WORLD = { width: 14, height: 8 } as const;

/** 原始資料的格距；之後細分成兩倍，所有查詢都用細的那份 */
const RAW_STEP = 0.04;
const RAW_NX = 351;
const RAW_NY = 201;

export const GRID = { nx: RAW_NX * 2 - 1, ny: RAW_NY * 2 - 1, step: RAW_STEP / 2 } as const;

/** 20 公尺一格、列優先的高度（公尺）。畫暈渲和等高線直接拿這個用 */
export const heights: Float32Array = refine(decodeHeights(HEIGHTS, RAW_NX, RAW_NY));

/** 三次 B 樣條細分：四捨五入到公尺的階梯會被抹平，等高線才圓滑 */
function refine(raw: Int16Array): Float32Array {
  const { nx, ny } = GRID;
  const at = (i: number, n: number) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  const wide = new Float32Array(nx * RAW_NY);
  for (let j = 0; j < RAW_NY; j++) {
    for (let i = 0; i < nx; i++) {
      const k = i >> 1;
      const p = (d: number) => raw[j * RAW_NX + at(k + d, RAW_NX)];
      wide[j * nx + i] = i & 1 ? (p(-1) + 23 * p(0) + 23 * p(1) + p(2)) / 48 : (p(-1) + 4 * p(0) + p(1)) / 6;
    }
  }
  const out = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const k = j >> 1;
    const row = (d: number) => at(k + d, RAW_NY) * nx;
    const [a, b, c, d] = [row(-1), row(0), row(1), row(2)];
    for (let i = 0; i < nx; i++) {
      out[j * nx + i] = j & 1
        ? (wide[a + i] + 23 * wide[b + i] + 23 * wide[c + i] + wide[d + i]) / 48
        : (wide[a + i] + 4 * wide[b + i] + wide[c + i]) / 6;
    }
  }
  return out;
}

/** 地面海拔，公尺。圖外回傳最靠近的邊界高度 */
export function heightAt(x: number, y: number): number {
  const { nx, ny, step } = GRID;
  const u = Math.min(Math.max(x / step, 0), nx - 1.0001);
  const v = Math.min(Math.max(y / step, 0), ny - 1.0001);
  const i = u | 0;
  const j = v | 0;
  const fx = u - i;
  const fy = v - j;
  const k = j * nx + i;
  const top = heights[k] + (heights[k + 1] - heights[k]) * fx;
  const low = heights[k + nx] + (heights[k + nx + 1] - heights[k + nx]) * fx;
  return top + (low - top) * fy;
}

/** 坡度（公尺／公尺）與下坡方向 */
export function slopeAt(x: number, y: number): { slope: number; dx: number; dy: number } {
  const e = GRID.step;
  const gx = (heightAt(x + e, y) - heightAt(x - e, y)) / (2000 * e);
  const gy = (heightAt(x, y + e) - heightAt(x, y - e)) / (2000 * e);
  const slope = Math.hypot(gx, gy);
  return { slope, dx: slope ? -gx / slope : 0, dy: slope ? -gy / slope : 0 };
}

export const inside = (p: Spot, margin = 0): boolean =>
  p.x >= margin && p.y >= margin && p.x <= WORLD.width - margin && p.y <= WORLD.height - margin;

/** 地圖方格座標，例如「G4」：每格 1 公里，由西往東 A～N、由北往南 1～8 */
export function gridRef({ x, y }: Spot): string {
  const col = Math.min(WORLD.width - 1, Math.max(0, Math.floor(x)));
  const row = Math.min(WORLD.height - 1, Math.max(0, Math.floor(y)));
  return `${String.fromCharCode(65 + col)}${row + 1}`;
}
