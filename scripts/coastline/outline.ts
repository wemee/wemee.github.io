/**
 * coast.data.ts（86 KB）→ outline.data.ts（2 KB）：目錄小圖用的台灣輪廓，從兩腳規一開始站的那一點起算。
 * 誤差 300 公尺，16 公里以上的尺量出來和原始資料差不到 1 公里（coastline.test.ts 守著）。
 * 重抓岸線、跑過 build.ts 之後再跑一次：
 *   npx esbuild scripts/coastline/outline.ts --bundle --format=esm --platform=node --alias:@=./src --outfile=node_modules/.cache/outline.mjs && node node_modules/.cache/outline.mjs
 */
import { writeFileSync } from 'node:fs';
import { encode } from '@/lib/math/coastline/codec';
import { loadPlaces } from '@/lib/math/coastline/place';
import { simplify } from '@/lib/math/coastline/simplify';

const { ring, start } = loadPlaces().taiwan;
const points = simplify([...ring.points.slice(start), ...ring.points.slice(0, start)], 0.3);
const text = encode(points.map(([x, y]) => [Math.round(x * 20), Math.round(y * 20)] as const));
writeFileSync('src/lib/math/coastline/outline.data.ts', `/**
 * 台灣本島的輪廓，單位是 1/20 公里。由 scripts/coastline/outline.ts 產生，不要手改。
 * 資料 © OpenStreetMap 貢獻者，以 ODbL 1.0 授權：https://www.openstreetmap.org/copyright
 */
export const OUTLINE = ${JSON.stringify(text)};
`);
console.log(`${points.length} 點，${text.length} 字`);
