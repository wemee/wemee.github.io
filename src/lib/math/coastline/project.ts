/**
 * TWD97 二度分帶：GRS80 橢球上的橫麥卡托投影（Krüger 級數到 n³）。
 * 台灣本島用中央經線 121°（EPSG:3826），澎湖用 119°（EPSG:3825）。輸出公尺。
 */
import type { Pt } from './walk';

const A = 6378137;
const F = 1 / 298.257222101;
const K0 = 0.9999;
const EAST = 250000;
const N = F / (2 - F);
const RADIUS = (A / (1 + N)) * (1 + N ** 2 / 4 + N ** 4 / 64);
const ALPHA = [
  N / 2 - (2 / 3) * N ** 2 + (5 / 16) * N ** 3,
  (13 / 48) * N ** 2 - (3 / 5) * N ** 3,
  (61 / 240) * N ** 3,
];
const RAD = Math.PI / 180;

export function tm2(lon: number, lat: number, central: 119 | 121): Pt {
  const phi = lat * RAD;
  const lam = (lon - central) * RAD;
  const e = (2 * Math.sqrt(N)) / (1 + N);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e * Math.atanh(e * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(lam));
  const eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
  let [x, y] = [eta, xi];
  ALPHA.forEach((a, i) => {
    const k = 2 * (i + 1);
    x += a * Math.cos(k * xi) * Math.sinh(k * eta);
    y += a * Math.sin(k * xi) * Math.cosh(k * eta);
  });
  return [EAST + K0 * RADIUS * x, K0 * RADIUS * y];
}
