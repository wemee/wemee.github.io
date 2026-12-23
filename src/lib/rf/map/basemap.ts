/**
 * 紙上印好的那一層：暈渲、分層設色、等高線、溪、山徑、方格、折痕、地名。
 *   drawBasemap(ctx, view, { ratio: devicePixelRatio });
 * 一次約 100 毫秒，所以畫進快取再每幀貼上去（createMap 已經這樣做）。
 * 顏色照瑞士地圖的老方法：向陽面偏暖黃、背光面偏藍紫，越高反差越大。橘色一律不用，留給訊號。
 */
import { contours } from './contour';
import { heightOf, PLACES, type Place, type PlaceId } from './places';
import { GRID, heights, WORLD } from './terrain';
import { ROAD, STREAMS, TRAIL } from './terrain.data';
import { toX, toY, touches, type Box, type View } from './view';

export const INK = '#2b2f2a';
export const PAPER = '#f6efdd';
export const MAP_FONT = "'Chocolate Classical Sans', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";

export interface BasemapOptions {
  /** 裝置像素倍率 */
  ratio?: number;
  /** 等高線間距（公尺）；不給就看比例挑 */
  interval?: number;
  /** 不畫哪些：地名、山徑、方格、折痕 */
  hide?: ('labels' | 'trail' | 'grid' | 'folds')[];
  /** 不要標名字的地點（自己要放圖示的時候） */
  skip?: PlaceId[];
  /** 蓋在地圖上的面板：會被切到的地名換一邊放，兩邊都放不下就不印 */
  panels?: Box[];
  /** 站在地圖上的人和房子：換邊的地名要避開它們 */
  crowd?: Box[];
}

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (x: number, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x);

/** 分層設色：溪谷到山頂 */
const TINTS: [number, RGB][] = [
  [1000, [160, 196, 170]],
  [1350, [186, 212, 174]],
  [1750, [213, 224, 180]],
  [2150, [235, 231, 190]],
  [2500, [247, 234, 203]],
  [2870, [255, 249, 236]],
];

export function tint(h: number): RGB {
  if (h <= TINTS[0][0]) return TINTS[0][1];
  for (let i = 1; i < TINTS.length; i++) {
    const [top, color] = TINTS[i];
    if (h <= top) {
      const [low, from] = TINTS[i - 1];
      return mix(from, color, (h - low) / (top - low));
    }
  }
  return TINTS[TINTS.length - 1][1];
}

let relief: HTMLCanvasElement | OffscreenCanvas | null = null;

/** 整張圖的暈渲，一格 20 公尺一個像素，放大交給瀏覽器內插；只算一次 */
function reliefImage(): HTMLCanvasElement | OffscreenCanvas {
  if (relief) return relief;
  const { nx, ny } = GRID;
  const canvas = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: nx, height: ny }) : new OffscreenCanvas(nx, ny);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const image = ctx.createImageData(nx, ny);
  const px = image.data;
  const at = (i: number, j: number) => heights[(j < 0 ? 0 : j >= ny ? ny - 1 : j) * nx + (i < 0 ? 0 : i >= nx ? nx - 1 : i)];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const h = at(i, j);
      const gx = (at(i + 1, j) - at(i - 1, j)) / 40;
      const gy = (at(i, j + 1) - at(i, j - 1)) / 40;
      const flat = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      // 光從西北來；再補一點正西的光，南北走向的稜線才不會糊掉
      const light = (0.5 * gx + 0.5 * gy + 0.72) * flat * 0.78 + (0.7 * gx + 0.72) * flat * 0.22;
      const tone = clamp((light - 0.72) / 0.72, -1, 1);
      // 凹處暗一點、稜頂亮一點，地形的骨架會跳出來
      const curve = clamp((at(i - 3, j) + at(i + 3, j) + at(i, j - 3) + at(i, j + 3) - 4 * h) / 70, -1, 1);
      const high = clamp((h - 1000) / 1700);
      let c = tint(h);
      // 森林線以下的陰坡綠一點
      const woods = clamp((2380 - h) / 500) * clamp(0.75 - tone * 0.5);
      c = mix(c, [122, 160, 128], woods * 0.3);
      if (tone > 0) c = mix(c, [255, 250, 222], tone * (0.42 + 0.36 * high));
      else c = mix(c, [104, 124, 170], -tone * (0.46 + 0.22 * high));
      c = curve > 0 ? mix(c, [104, 130, 150], curve * 0.17) : mix(c, [255, 252, 236], -curve * 0.3);
      const k = (j * nx + i) * 4;
      [px[k], px[k + 1], px[k + 2], px[k + 3]] = [c[0], c[1], c[2], 255];
    }
  }
  ctx.putImageData(image, 0, 0);
  return (relief = canvas);
}

/** 「538,134 544,132」→ [[5.38, 1.34], …] */
export const unpack = (text: string): [number, number][] => text.split(' ').map((s) => s.split(',').map((n) => Number(n) / 100) as [number, number]);

/** 六個航點之間的五段山徑，公里 */
export const trail: [number, number][][] = TRAIL.map(unpack);
export const trailSpots = trail.flat().map(([x, y]) => ({ x, y }));

function trace(ctx: CanvasRenderingContext2D, v: View, pts: ArrayLike<ArrayLike<number>>) {
  ctx.beginPath();
  // 走中點的二次曲線，折線就變圓滑
  for (let i = 0; i < pts.length; i++) {
    const x = toX(v, pts[i][0]);
    const y = toY(v, pts[i][1]);
    if (!i) ctx.moveTo(x, y);
    else if (i === pts.length - 1) ctx.lineTo(x, y);
    else ctx.quadraticCurveTo(x, y, (x + toX(v, pts[i + 1][0])) / 2, (y + toY(v, pts[i + 1][1])) / 2);
  }
}

/** 畫一條沿著山徑的線（走過的路、訊息走過的路都用這個） */
export function traceTrail(ctx: CanvasRenderingContext2D, v: View, leg: number): void {
  trace(ctx, v, trail[leg]);
}

export function drawBasemap(ctx: CanvasRenderingContext2D, v: View, options: BasemapOptions = {}): void {
  const { ratio = 1, hide = [] } = options;
  const interval = options.interval ?? (v.scale > 420 ? 10 : v.scale > 190 ? 20 : 50);
  const show = (what: NonNullable<BasemapOptions['hide']>[number]) => !hide.includes(what);
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, v.width, v.height);

  // 等高線和溪都只畫到圖邊，圖廓留白
  ctx.save();
  ctx.beginPath();
  ctx.rect(toX(v, 0), toY(v, 0), WORLD.width * v.scale, WORLD.height * v.scale);
  ctx.clip();
  const { step } = GRID;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // 像素中心對到格點
  ctx.drawImage(reliefImage() as CanvasImageSource, toX(v, -step / 2), toY(v, -step / 2), GRID.nx * step * v.scale, GRID.ny * step * v.scale);

  drawStreams(ctx, v);
  drawContours(ctx, v, interval);
  if (show('grid')) drawGrid(ctx, v);
  if (show('trail')) drawTrail(ctx, v);
  if (show('labels')) for (const spot of labelPlan(v, options)) drawPlace(ctx, v, spot);
  if (show('folds')) drawFolds(ctx, v);
  ctx.restore();
  drawNeatline(ctx, v);
  grain(ctx, v, ratio);
  ctx.restore();
}

function drawContours(ctx: CanvasRenderingContext2D, v: View, interval: number) {
  const index = interval * 5;
  const thin = new Path2D();
  const bold = new Path2D();
  const spots: { x: number; y: number; a: number; level: number }[] = [];
  const pad = 20;
  for (const { level, points, closed } of contours(interval)) {
    const main = level % index === 0;
    const path = main ? bold : thin;
    let pen = false;
    let run = 0;
    for (let i = 0; i < points.length; i += 2) {
      const x = toX(v, points[i]);
      const y = toY(v, points[i + 1]);
      if (x < -pad || y < -pad || x > v.width + pad || y > v.height + pad) {
        pen = false;
        continue;
      }
      if (pen) path.lineTo(x, y);
      else path.moveTo(x, y);
      pen = true;
      if (!main || i < 24 || i > points.length - 26) continue;
      // 主曲線每隔一段標一次高度，挑比較直的地方
      const back = [toX(v, points[i - 24]), toY(v, points[i - 23])];
      const next = [toX(v, points[i + 24]), toY(v, points[i + 25])];
      run += Math.hypot(x - toX(v, points[i - 2]), y - toY(v, points[i - 1]));
      const chord = Math.hypot(next[0] - back[0], next[1] - back[1]);
      const straight = chord / (Math.hypot(x - back[0], y - back[1]) + Math.hypot(next[0] - x, next[1] - y));
      if (run > 260 && straight > 0.965 && chord > 30 && !spots.some((s) => Math.hypot(s.x - x, s.y - y) < 150)) {
        spots.push({ x, y, a: Math.atan2(next[1] - back[1], next[0] - back[0]), level });
        run = 0;
      }
    }
    if (closed && pen && points.length > 8) path.closePath();
  }
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(126, 84, 48, 0.44)';
  ctx.lineWidth = 0.7;
  ctx.stroke(thin);
  ctx.strokeStyle = 'rgba(112, 70, 38, 0.72)';
  ctx.lineWidth = 1.25;
  ctx.stroke(bold);

  ctx.font = `500 9.5px ui-monospace, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const s of spots) {
    const upright = Math.abs(s.a) > Math.PI / 2 ? s.a + Math.PI : s.a;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(upright);
    halo(ctx, String(s.level), 0, 0, '#7a4a28', 'rgba(238, 230, 204, 0.85)', 3.5);
    ctx.restore();
  }
}

const rivers = STREAMS.map(([area, text]) => ({ area, pts: unpack(text) }));

function drawStreams(ctx: CanvasRenderingContext2D, v: View) {
  ctx.lineCap = ctx.lineJoin = 'round';
  const zoom = clamp(v.scale / 107, 0.8, 3);
  for (const { area, pts } of rivers) {
    const w = clamp(0.55 + Math.sqrt(area) * 0.42, 0.7, 2.6) * zoom;
    trace(ctx, v, pts);
    ctx.strokeStyle = `rgba(62, 126, 166, ${clamp(0.42 + area * 0.09, 0.45, 0.92)})`;
    ctx.lineWidth = w;
    ctx.stroke();
  }
}

function drawTrail(ctx: CanvasRenderingContext2D, v: View) {
  ctx.lineCap = ctx.lineJoin = 'round';
  // 登山口以下是車走得到的路
  trace(ctx, v, unpack(ROAD));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5.4;
  ctx.stroke();
  ctx.strokeStyle = '#fffaf0';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const leg of trail) {
    trace(ctx, v, leg);
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 250, 236, 0.85)';
    ctx.lineWidth = 4.6;
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.setLineDash([7, 4]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;
    ctx.stroke();
    ctx.lineCap = 'round';
  }
  ctx.setLineDash([]);
}

function drawGrid(ctx: CanvasRenderingContext2D, v: View) {
  ctx.beginPath();
  for (let x = 1; x < WORLD.width; x++) {
    const px = Math.round(toX(v, x)) + 0.5;
    ctx.moveTo(px, toY(v, 0));
    ctx.lineTo(px, toY(v, WORLD.height));
  }
  for (let y = 1; y < WORLD.height; y++) {
    const py = Math.round(toY(v, y)) + 0.5;
    ctx.moveTo(toX(v, 0), py);
    ctx.lineTo(toX(v, WORLD.width), py);
  }
  ctx.strokeStyle = 'rgba(40, 62, 96, 0.2)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** 圖的邊框。鏡頭退到看得見圖廓的時候才有 */
function drawNeatline(ctx: CanvasRenderingContext2D, v: View) {
  const [x, y, w, h] = [toX(v, 0), toY(v, 0), WORLD.width * v.scale, WORLD.height * v.scale];
  if (x < 0 && y < 0 && x + w > v.width && y + h > v.height) return;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 2.4;
  ctx.strokeRect(x - 6, y - 6, w + 12, h + 12);
}

/** 折痕跟著紙走：直的五道、橫的一道 */
function drawFolds(ctx: CanvasRenderingContext2D, v: View) {
  const top = toY(v, 0);
  const low = toY(v, WORLD.height);
  const left = toX(v, 0);
  const right = toX(v, WORLD.width);
  const wide = Math.min(90, v.scale * 0.5);
  for (let i = 1; i < 6; i++) {
    const x = toX(v, (WORLD.width * i) / 6);
    const ridge = i % 2 ? 1 : -1;
    const g = ctx.createLinearGradient(x - wide, 0, x + wide, 0);
    g.addColorStop(0, 'rgba(60, 48, 24, 0)');
    g.addColorStop(0.5, ridge > 0 ? 'rgba(60, 48, 24, 0)' : 'rgba(60, 48, 24, 0.13)');
    g.addColorStop(0.5, ridge > 0 ? 'rgba(60, 48, 24, 0.13)' : 'rgba(60, 48, 24, 0)');
    g.addColorStop(1, 'rgba(60, 48, 24, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - wide, top, wide * 2, low - top);
    ctx.fillStyle = 'rgba(255, 252, 240, 0.5)';
    ctx.fillRect(x - 0.8, top, 1.6, low - top);
  }
  const y = toY(v, WORLD.height / 2);
  const g = ctx.createLinearGradient(0, y - wide, 0, y + wide);
  g.addColorStop(0, 'rgba(60, 48, 24, 0)');
  g.addColorStop(0.5, 'rgba(60, 48, 24, 0.02)');
  g.addColorStop(0.5, 'rgba(60, 48, 24, 0.12)');
  g.addColorStop(1, 'rgba(60, 48, 24, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(left, y - wide, right - left, wide * 2);
  ctx.fillStyle = 'rgba(255, 252, 240, 0.5)';
  ctx.fillRect(left, y - 0.8, right - left, 1.6);
  // 十字交會的地方磨到露白
  for (let i = 1; i < 6; i++) {
    const x = toX(v, (WORLD.width * i) / 6);
    ctx.fillStyle = 'rgba(255, 253, 244, 0.8)';
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const r = k % 2 ? 1.6 : 5 + ((i * 7 + k * 5) % 6);
      ctx.lineTo(x + Math.cos((k * Math.PI) / 4) * r, y + Math.sin((k * Math.PI) / 4) * r);
    }
    ctx.fill();
  }
}

export function halo(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, edge = 'rgba(250, 244, 226, 0.9)', width = 4) {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = edge;
  ctx.lineWidth = width;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** 地圖拉得越近，字越大 */
const zoomOf = (v: View) => clamp(v.scale / 107, 0.82, 1.5);

/** 溪名順著水流排，字保持正的：每個字往右、往下幾個字寬 */
const FLOW: Partial<Record<PlaceId, [number, number]>> = { unread: [0.32, 1.25], read: [0.2, 1.3], noReply: [0.26, 1.3] };

/** 旁邊有山頭或視線經過的，名字改放左邊或上面 */
const SIDE: Partial<Record<PlaceId, [-1 | 0 | 1, number]>> = { zero: [-1, 0], saddle: [0, -15], hut: [-1, -3], cliff: [-1, 2] };

export interface LabelSpot {
  id: PlaceId;
  /** 名字在點的左邊（-1）、正上方（0）或右邊（1） */
  side: -1 | 0 | 1;
  /** 名字和點隔幾 px */
  gap: number;
}

/** 名字佔的地方。中文字是方的，用字數算就夠準，不用真的量 */
function labelBox(v: View, { id, side, gap }: LabelSpot): Box {
  const { kind, name, ...p } = PLACES[id];
  const big = zoomOf(v);
  const [x, y] = [toX(v, p.x), toY(v, p.y)];
  if (kind === 'stream') {
    const size = 13.5 * big;
    const [dx, dy] = FLOW[id] ?? [1.2, 0];
    return { left: x - (dx + 0.5) * size, right: x + (dx + 0.5) * size, top: y - (dy + 0.5) * size, bottom: y + (dy + 0.5) * size };
  }
  const size = (kind === 'peak' ? 16 : 14) * big;
  const wide = name.length * size;
  const left = side > 0 ? x + gap : side < 0 ? x - gap - wide : x - wide / 2;
  const mid = kind === 'peak' ? y + 2 * big : y + (SIDE[id]?.[1] ?? 0) * big;
  const half = kind === 'peak' ? 15 * big : size * 0.6;
  return { left, right: left + wide, top: mid - half, bottom: mid + half };
}

/** 每個地名印在哪一邊。兩邊都只印得出半個字的，連山頭的記號一起不印 */
export function labelPlan(v: View, { skip = [], panels = [], crowd = [] }: BasemapOptions = {}): LabelSpot[] {
  const page = { left: 0, top: 0, right: v.width, bottom: v.height };
  const big = zoomOf(v);
  const whole = (b: Box) => b.left >= page.left && b.top >= page.top && b.right <= page.right && b.bottom <= page.bottom && !panels.some((p) => touches(p, b));
  const taken: Box[] = [];
  const moved: LabelSpot[] = [];
  const plan: LabelSpot[] = [];
  for (const id of Object.keys(PLACES) as PlaceId[]) {
    if (skip.includes(id)) continue;
    const [x, y] = [toX(v, PLACES[id].x), toY(v, PLACES[id].y)];
    const mark = { left: x - 7, right: x + 7, top: y - 7, bottom: y + 7 };
    if (!whole(mark)) continue;
    // 有房子或人站在這個點上，名字就從他旁邊開始寫
    const host = crowd.find((b) => Math.abs((b.left + b.right) / 2 - x) < 3 && Math.abs(b.bottom - 6 - y) < 3);
    const gap = PLACES[id].kind === 'peak' ? 11 * big : host ? host.right - x + 1 : 12 * big;
    const spot: LabelSpot = { id, side: SIDE[id]?.[0] ?? 1, gap };
    const box = labelBox(v, spot);
    if (whole(box)) {
      taken.push(box);
      plan.push(spot);
    } else if (PLACES[id].kind !== 'stream') moved.push(spot);
  }
  // 該在原位的先放好，剩下的再換邊，才不會搶到別人的位置
  const loose = (b: Box): Box => ({ left: b.left - 8, right: b.right + 8, top: b.top - 4, bottom: b.bottom + 4 });
  for (const { id, side: home, gap } of moved) {
    for (const side of [1, -1] as const) {
      const box = labelBox(v, { id, side, gap });
      if (side === home || !whole(box) || [...taken, ...crowd].some((b) => touches(b, loose(box)))) continue;
      taken.push(box);
      plan.push({ id, side, gap });
      break;
    }
  }
  return plan;
}

function drawPlace(ctx: CanvasRenderingContext2D, v: View, { id, side, gap }: LabelSpot) {
  const p: Place = PLACES[id];
  const big = zoomOf(v);
  const x = toX(v, p.x);
  const y = toY(v, p.y);
  ctx.textBaseline = 'middle';
  if (p.kind === 'stream') {
    const size = 13.5 * big;
    const [dx, dy] = FLOW[id] ?? [1.2, 0];
    ctx.font = `italic ${size}px ${MAP_FONT}`;
    ctx.textAlign = 'center';
    [...p.name].forEach((c, i) => halo(ctx, c, x + dx * size * (i - 1), y + dy * size * (i - 1), '#256a93', 'rgba(228, 238, 220, 0.85)', 3.2));
    return;
  }
  ctx.textAlign = side > 0 ? 'left' : side < 0 ? 'right' : 'center';
  if (p.kind === 'peak') {
    const s = 5.6 * big;
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s, y + s * 0.8);
    ctx.lineTo(x - s, y + s * 0.8);
    ctx.closePath();
    ctx.fillStyle = INK;
    ctx.strokeStyle = 'rgba(250, 244, 226, 0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fill();
    ctx.font = `${16 * big}px ${MAP_FONT}`;
    halo(ctx, p.name, x + gap * side, y - 5 * big, INK);
    ctx.font = `600 ${11 * big}px ui-monospace, Menlo, monospace`;
    halo(ctx, String(heightOf(id)), x + gap * side, y + 10 * big, '#5d4a35');
    return;
  }
  ctx.font = `${14 * big}px ${MAP_FONT}`;
  halo(ctx, p.name, x + gap * side, y + (SIDE[id]?.[1] ?? 0) * big, INK);
}

let grainTile: HTMLCanvasElement | OffscreenCanvas | null = null;
/** 紙的纖維：很淡的亮暗點，放大暈渲才不會有塑膠感 */
function grain(ctx: CanvasRenderingContext2D, v: View, ratio: number) {
  const n = 180;
  if (!grainTile) {
    grainTile = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: n, height: n }) : new OffscreenCanvas(n, n);
    const g = grainTile.getContext('2d') as CanvasRenderingContext2D;
    const image = g.createImageData(n, n);
    let s = 7;
    for (let k = 0; k < n * n; k++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const r = ((s >> 12) & 255) / 255;
      const light = r > 0.5;
      image.data.set(light ? [255, 252, 240, (r - 0.5) * 46] : [70, 56, 34, (0.5 - r) * 42], k * 4);
    }
    g.putImageData(image, 0, 0);
  }
  const pattern = ctx.createPattern(grainTile as CanvasImageSource, 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.scale(1 / ratio, 1 / ratio);
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, v.width * ratio, v.height * ratio);
  ctx.restore();
}
