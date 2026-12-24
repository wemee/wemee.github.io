/**
 * OpenStreetMap 的 natural=coastline → src/lib/math/coastline/coast.data.ts
 *
 * 1. 下載（約 6 MB，不進 repo）。伺服器忙線會回 HTML 或 504，等一下再試：
 *    curl -A 'coastline-ruler/1.0' -o coast.json https://overpass-api.de/api/interpreter --data-urlencode \
 *      'data=[out:json][timeout:180];way["natural"="coastline"](21.7,119.2,25.5,122.2);out body geom;'
 * 2. npx esbuild scripts/coastline/build.ts --bundle --format=esm --platform=node --alias:@=./src --outfile=node_modules/.cache/coastline.mjs && node node_modules/.cache/coastline.mjs coast.json
 * 3. 目錄的小圖用的是縮過的輪廓，接著跑 scripts/coastline/outline.ts。
 *
 * 一條海岸在 OSM 裡切成很多段，照節點編號頭尾相接成一圈；接不成一圈的（被下載範圍切斷的）丟掉。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { decode, encode } from '@/lib/math/coastline/codec';
import { tm2 } from '@/lib/math/coastline/project';
import { simplify } from '@/lib/math/coastline/simplify';
import { lengthOf, ringOf, type Pt } from '@/lib/math/coastline/walk';

interface Way { type: string; id: number; nodes: number[]; geometry: { lon: number; lat: number }[] }
type Geo = { lon: number; lat: number };

/** 要量的兩圈：簡化只拿掉離直線不到 2 公尺的點，最短的尺是 125 公尺 */
const FINE = 2;
/** 只當背景畫、不量的小島 */
const ROUGH = { taiwan: 25, penghu: 5 };

const raw = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const ways: Way[] = raw.elements.filter((e: Way) => e.type === 'way');
const byStart = new Map(ways.map((w) => [w.nodes[0], w]));
if (byStart.size !== ways.length) throw new Error('有兩段從同一個節點出發，不知道該接哪一段');

const used = new Set<number>();
const rings: Geo[][] = [];
for (const first of ways) {
  if (used.has(first.id)) continue;
  const line: Geo[] = [];
  let way: Way | undefined = first;
  let end = first.nodes[0];
  while (way && !used.has(way.id)) {
    used.add(way.id);
    line.push(...way.geometry.slice(0, -1));
    end = way.nodes[way.nodes.length - 1];
    if (end === first.nodes[0]) break;
    way = byStart.get(end);
  }
  if (end === first.nodes[0]) rings.push(line);
}

const middle = (ring: Geo[]) => {
  const [lon, lat] = [ring.map((p) => p.lon), ring.map((p) => p.lat)];
  return { lon: (Math.min(...lon) + Math.max(...lon)) / 2, lat: (Math.min(...lat) + Math.max(...lat)) / 2 };
};
const area = (ring: readonly Pt[]) => ring.reduce((s, [x, y], i) => {
  const [nx, ny] = ring[(i + 1) % ring.length];
  return s + (x * ny - nx * y) / 2;
}, 0);
const flat = (ring: Geo[], central: 119 | 121) => ring.map((p) => tm2(p.lon, p.lat, central));
const whole = (ring: readonly Pt[]): Pt[] => ring.map(([x, y]) => [Math.round(x), Math.round(y)] as const)
  .filter(([x, y], i, all) => { const [px, py] = all[(i + all.length - 1) % all.length]; return x !== px || y !== py; });

function pick(central: 119 | 121, inside: (at: Geo) => boolean, rough: number, smallest: number) {
  const near = rings.filter((r) => inside(middle(r))).map((r) => flat(r, central)).sort((a, b) => area(b) - area(a));
  const [main, ...rest] = near;
  const slim = whole(simplify(main, FINE));
  if (area(slim) <= 0) throw new Error('OSM 的海岸線應該是陸地在左手邊，也就是逆時針');
  if (decode(encode(slim)).some(([x, y], i) => x !== slim[i][0] || y !== slim[i][1])) throw new Error('壓縮後解不回來');
  console.log(`原始 ${main.length} 點、${(lengthOf(ringOf(main)) / 1000).toFixed(1)} km → ${slim.length} 點、${(lengthOf(ringOf(slim)) / 1000).toFixed(1)} km，面積 ${(area(main) / 1e6).toFixed(1)} km²`);
  return {
    raw: { points: main.length, length: Math.round(lengthOf(ringOf(main))) },
    main: encode(slim),
    others: rest.filter((r) => area(r) >= smallest).map((r) => encode(whole(simplify(r, rough)))).filter((t) => decode(t).length > 3),
  };
}

const data = {
  /** OSM 資料的時間 */
  stamp: raw.osm3s.timestamp_osm_base.slice(0, 10),
  // 左上角那幾座是福建的島，不在這張圖裡
  taiwan: pick(121, (p) => p.lon > 119.95 || (p.lon < 119.8 && p.lat < 23.9), ROUGH.taiwan, 2e5),
  penghu: pick(119, (p) => p.lon > 119.38 && p.lon < 119.75 && p.lat > 23.4 && p.lat < 23.85, ROUGH.penghu, 2e4),
};
const text = `/**
 * 海岸線座標（TWD97 二度分帶，公尺；台灣 121° 帶、澎湖 119° 帶）。由 scripts/coastline/build.ts 產生，不要手改。
 * 資料 © OpenStreetMap 貢獻者，以 ODbL 1.0 授權：https://www.openstreetmap.org/copyright
 */
export const COAST = ${JSON.stringify(data, null, 1)};
`;
writeFileSync('src/lib/math/coastline/coast.data.ts', text);
console.log(`其他小島 ${data.taiwan.others.length}＋${data.penghu.others.length} 座，共 ${(text.length / 1024).toFixed(0)} KB`);
