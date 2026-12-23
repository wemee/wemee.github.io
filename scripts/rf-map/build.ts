/**
 * 產生 src/lib/rf/map/terrain.data.ts（高度圖、溪流、山徑）。結果固定，改了 shape.ts 或 places.ts 的航點才需要重跑：
 *   npx esbuild scripts/rf-map/build.ts --bundle --format=esm --platform=node --alias:@=./src --outfile=node_modules/.cache/rf-map.mjs && node node_modules/.cache/rf-map.mjs
 * 要跑兩次：第一次更新高度，第二次的山徑才會走在新的地形上（程式會提醒）。
 */
import { writeFileSync } from 'node:fs';
import { decodeHeights, encodeHeights } from '@/lib/rf/map/codec';
import { HEIGHTS } from '@/lib/rf/map/terrain.data';
import { PLACES, ROUTE } from '@/lib/rf/map/places';
import { walkField } from '@/lib/rf/map/walk';
import { growMountain, HEIGHT_KM, WIDTH_KM, type Relief } from './shape';

const relief = growMountain();
const nx = Math.round(WIDTH_KM / relief.step) + 1;
const ny = Math.round(HEIGHT_KM / relief.step) + 1;
const off = Math.round(-relief.x0 / relief.step);
const crop = new Int16Array(nx * ny);
for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) crop[j * nx + i] = Math.round(relief.h[(j + off) * relief.nx + i + off]);
const text = encodeHeights(crop, nx, ny);
if (decodeHeights(text, nx, ny).some((h, k) => h !== crop[k])) throw new Error('壓縮後解不回來');
if (text !== HEIGHTS) console.warn('高度變了：寫完之後再跑一次，山徑才會對');

/* ---- 溪流：集水面積夠大才畫，從上游往下游串成線 ---- */
type Pt = [number, number];
function streams(r: Relief, min: number) {
  const wet = (k: number) => r.area[k] >= min;
  const ups = new Uint8Array(r.h.length);
  for (let k = 0; k < r.h.length; k++) if (wet(k) && r.down[k] !== k) ups[r.down[k]]++;
  const lines: { width: number; pts: Pt[] }[] = [];
  for (let k = 0; k < r.h.length; k++) {
    if (!wet(k) || ups[k] === 1) continue; // 只從源頭或匯流點起頭
    const pts: Pt[] = [];
    let at = k;
    let most = r.area[k];
    for (;;) {
      pts.push([(at % r.nx) * r.step + r.x0, ((at / r.nx) | 0) * r.step + r.y0]);
      const to = r.down[at];
      if (to === at || (pts.length > 1 && ups[at] !== 1)) break;
      most = Math.max(most, r.area[at]);
      at = to;
    }
    if (pts.length > 5) lines.push({ width: most, pts });
  }
  return lines
    .map(({ width, pts }) => ({ width, pts: smooth(pts, 3).filter(([x, y]) => x > -0.2 && y > -0.2 && x < WIDTH_KM + 0.2 && y < HEIGHT_KM + 0.2) }))
    .filter(({ pts }) => pts.length > 3);
}

/** 移動平均抹掉格子的鋸齒，頭尾不動，再每隔幾點留一個 */
function smooth(pts: Pt[], passes: number, keep = 2): Pt[] {
  let p = pts;
  for (let n = 0; n < passes; n++) {
    p = p.map((c, i) => (i === 0 || i === p.length - 1 ? c : [(p[i - 1][0] + c[0] * 2 + p[i + 1][0]) / 4, (p[i - 1][1] + c[1] * 2 + p[i + 1][1]) / 4]));
  }
  return p.filter((_, i) => i % keep === 0 || i === p.length - 1);
}

/* ---- 山徑：航點之間用走起來最快的路線接起來 ---- */
const legs = ROUTE.slice(1).map((to, i) => {
  const from = ROUTE[i];
  const path = walkField(PLACES[from], { every: 1, onTrail: true, cliff: 0.42 }).pathTo(PLACES[to]);
  const pts = path.map(({ x, y }): Pt => [x, y]);
  pts[0] = [PLACES[from].x, PLACES[from].y];
  pts[pts.length - 1] = [PLACES[to].x, PLACES[to].y];
  return smooth(pts, 2);
});

/** 登山口往南出山的產業道路：沿著溪邊走緩坡 */
const road = smooth(
  walkField(PLACES.trailhead, { every: 1, onTrail: true, cliff: 0.12 }).pathTo({ x: 8.86, y: HEIGHT_KM }).map(({ x, y }): Pt => [x, y]),
  4,
);
road.push([8.86, HEIGHT_KM + 0.2]);

const pack = (pts: Pt[]) => pts.map(([x, y]) => `${Math.round(x * 100)},${Math.round(y * 100)}`).join(' ');
const rivers = streams(relief, 0.32).sort((a, b) => b.width - a.width);
writeFileSync(
  'src/lib/rf/map/terrain.data.ts',
  `// 由 scripts/rf-map/build.ts 產生，不要手改\n` +
    `export const HEIGHTS =\n  \`${text}\`;\n\n` +
    `/** [上游集水面積 km², 折線]，折線單位是 10 公尺 */\n` +
    `export const STREAMS: [number, string][] = [\n${rivers.map((r) => `  [${r.width.toFixed(1)}, '${pack(r.pts)}'],`).join('\n')}\n];\n\n` +
    `/** 航點之間的山徑，順序同 places.ts 的 ROUTE */\n` +
    `export const TRAIL: string[] = [\n${legs.map((l) => `  '${pack(l)}',`).join('\n')}\n];\n\n` +
    `/** 登山口往外的路 */\nexport const ROAD = '${pack(road)}';\n`,
);
console.log(`高度 ${text.length} 字元，溪流 ${rivers.length} 條，山徑 ${legs.map((l) => l.length).join('/')} 點`);
