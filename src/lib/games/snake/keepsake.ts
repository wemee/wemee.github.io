/**
 * 填滿盤面的獎品：你那條蛇走出來的一筆畫，燒成一塊花磚，鏡射著鋪滿整個地板。
 * 每一局填滿的路線都不一樣，所以每個人的地板也不一樣。
 */
import { ease } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { CELLS, SIZE, neighbor, xOf, yOf, type Dir } from './board';
import { BLUE, CREAM, INK, MUSTARD, OXBLOOD, layer, type Ctx, type Layer } from './floor';

const PINE = '#2f5548';
/** 地、蛇、蛇背上的線、角落的花 */
const GLAZES = [
  [CREAM, OXBLOOD, '#f6e7c4', BLUE],
  [BLUE, CREAM, OXBLOOD, MUSTARD],
  [OXBLOOD, CREAM, PINE, MUSTARD],
  [CREAM, PINE, '#f6e7c4', OXBLOOD],
  [PINE, CREAM, OXBLOOD, MUSTARD],
] as const;

/** 頭到尾 100 格 → 存進瀏覽器的短字串：起點加 99 個方向 */
export function encodePath(body: readonly number[]): string {
  let out = `${body[0]}:`;
  for (let i = 1; i < body.length; i++) {
    for (let d = 0 as Dir; d < 4; d++) if (neighbor(body[i - 1], d as Dir) === body[i]) out += d;
  }
  return out;
}

/** 看不懂、走出盤面、有重複或沒填滿都回 null（存檔可能被改過） */
export function decodePath(text: string): number[] | null {
  const m = /^(\d{1,2}):([0-3]{99})$/.exec(text);
  if (!m) return null;
  const body = [Number(m[1])];
  for (const d of m[2]) body.push(neighbor(body[body.length - 1], Number(d) as Dir));
  return body.every((c) => c >= 0) && new Set(body).size === CELLS ? body : null;
}

/** 路線外面留的邊，單位是格 */
const MARGIN = 0.85;
export const SPAN = SIZE + MARGIN * 2;

export function makeKeepsake(body: readonly number[], size: number, dpr: number): Layer {
  const l = layer(size, size, dpr);
  const { ctx } = l;
  const rng = createRng(encodePath(body));
  const [ground, line, thread, flower] = rng.pick(GLAZES);
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.scale(size / SPAN, size / SPAN);

  // 四個角各四分之一朵花，四塊拼起來才是一朵
  for (const [x, y] of [[0, 0], [SPAN, 0], [0, SPAN], [SPAN, SPAN]]) {
    for (const [r, color] of [[1.32, INK], [1.2, flower], [0.72, ground], [0.42, INK]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.translate(MARGIN + 0.5, MARGIN + 0.5);
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(xOf(body[0]), yOf(body[0]));
    for (let i = 1; i < body.length - 1; i++) ctx.arcTo(xOf(body[i]), yOf(body[i]), xOf(body[i + 1]), yOf(body[i + 1]), 0.42);
    ctx.lineTo(xOf(body[body.length - 1]), yOf(body[body.length - 1]));
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [w, color] of [[0.84, INK], [0.68, line], [0.14, thread]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    trace();
    ctx.stroke();
  }
  // 頭是一顆圓點，尾巴是紅的
  const dot = (cell: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(xOf(cell), yOf(cell), r, 0, Math.PI * 2);
    ctx.fill();
  };
  dot(body[0], 0.46, INK);
  dot(body[0], 0.36, MUSTARD);
  dot(body[body.length - 1], 0.27, flower === OXBLOOD || line === OXBLOOD ? MUSTARD : OXBLOOD);
  ctx.restore();

  // 顏料的砂點與燒出來的深淺
  for (let i = 0; i < size * size * 0.03; i++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(255,246,222,.15)' : 'rgba(30,18,10,.16)';
    ctx.fillRect(rng.range(0, size), rng.range(0, size), 1, 1);
  }
  return l;
}

/** 一塊蓋好的磚（含縫與厚度），flipX 決定鏡射與翻牌的角度 */
function lay(ctx: Ctx, tile: Layer, x: number, y: number, size: number, mirrorX: boolean, mirrorY: boolean, turn: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(Math.max(0.001, Math.cos(((1 - turn) * Math.PI) / 2)), 1);
  ctx.fillStyle = 'rgba(28,16,10,.55)';
  ctx.fillRect(-size / 2 - 1, -size / 2 - 1, size + 2, size + 2);
  ctx.scale(mirrorX ? -1 : 1, mirrorY ? -1 : 1);
  ctx.drawImage(tile.canvas, -size / 2 + 0.8, -size / 2 + 0.8, size - 1.6, size - 1.6);
  if (turn < 1) {
    ctx.fillStyle = `rgba(28,16,10,${0.55 * (1 - turn)})`;
    ctx.fillRect(-size / 2, -size / 2, size, size);
  }
  ctx.restore();
}

export interface Paving {
  tile: Layer;
  /** 同一塊磚的大圖，給一開始還有整個盤面那麼大的時候用 */
  big: Layer;
  /** 鋪好之後一塊多大 */
  size: number;
  /** 第一塊磚的中心，與它一開始（整個盤面）的大小 */
  x: number;
  y: number;
  from: number;
}

/** 縮成一塊磚花多久；之後每遠一圈晚一點翻 */
const SHRINK = 1.1;
const RIPPLE = 0.11;
const FLIP = 0.32;

export const pavingSeconds = (p: Paving, w: number, h: number) =>
  SHRINK + RIPPLE * Math.hypot(Math.max(p.x, w - p.x), Math.max(p.y, h - p.y)) / p.size + FLIP;

/** t 秒時的樣子。回傳到目前為止翻開了幾塊，用來配「喀」的聲音 */
export function drawPaving(ctx: Ctx, p: Paving, w: number, h: number, t: number): number {
  const { size, x, y } = p;
  let laid = 0;
  const left = Math.ceil((x + size / 2) / size);
  const right = Math.ceil((w - x + size / 2) / size);
  const up = Math.ceil((y + size / 2) / size);
  const down = Math.ceil((h - y + size / 2) / size);
  for (let j = -up; j <= down; j++) {
    for (let i = -left; i <= right; i++) {
      if (!i && !j) continue;
      const turn = (t - SHRINK - RIPPLE * Math.hypot(i, j)) / FLIP;
      if (turn <= 0) continue;
      laid++;
      lay(ctx, p.tile, x + i * size, y + j * size, size, i % 2 !== 0, j % 2 !== 0, ease.outCubic(Math.min(turn, 1)));
    }
  }
  const s = ease.inOutCubic(Math.min(t / SHRINK, 1));
  lay(ctx, s < 1 ? p.big : p.tile, x, y, p.from + (size - p.from) * s, false, false, 1);
  return laid;
}

/** 銅條彎成的字：外面一圈暗縫、銅條、裡面填磨石子色 */
export function drawInlay(ctx: Ctx, text: string, x: number, y: number, size: number, fill: string | CanvasPattern, font: string) {
  ctx.save();
  ctx.font = `${size}px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const bar = Math.max(3, size * 0.034);
  ctx.strokeStyle = 'rgba(12,16,12,.55)';
  ctx.lineWidth = bar * 2 + 5;
  ctx.strokeText(text, x, y);
  const g = ctx.createLinearGradient(x, y - size / 2, x + size * 0.5, y + size / 2);
  for (const [at, color] of [[0, '#fbe9ae'], [0.2, '#c08d38'], [0.42, '#f1d17e'], [0.62, '#9a6b27'], [0.85, '#e4bd63'], [1, '#8b5e22']] as const) g.addColorStop(at, color);
  ctx.strokeStyle = g;
  ctx.lineWidth = bar * 2;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}
