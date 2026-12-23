/**
 * 帳本的世界：一張沒有山的方格紙。同心圓收費站、錢花光的那條線、踩過就掉下來的「−6」票根。
 * 全部是畫在 createMap 的 draw 那層的純函式，不碰 DOM。
 */
import { ease } from '@/lib/kit/juice';
import { distanceText } from '@/lib/rf/lessons/link-budget';
import { halo, INK, MAP_FONT } from '@/lib/rf/map/basemap';
import { WORLD, type Spot } from '@/lib/rf/map/terrain';
import { toX, toY, type Box, type View } from '@/lib/rf/map/view';
import { SIGNAL } from '@/lib/rf/map/waves';
import { edgeSize, gapOf, stubSize, type Labels, type Ring } from './labels';

export const HAND_FONT = "Iansui, 'Chocolate Classical Sans', 'Noto Sans TC', 'PingFang TC', cursive";
const RED = '#b3261e';
const PALE = 'rgba(251, 246, 233, 0.94)';
/** 1.55 公里和 1.6 公里是兩條線，這裡要多一位 */
export const edgeText = (km: number): string => `${km < 10 ? `${km.toFixed(2)} 公里` : distanceText(km)}，錢花光`;
/** 給 labels.ts 量字用 */
export const measurer = (ctx: CanvasRenderingContext2D) => (text: string, size: number): number => {
  ctx.font = `${size}px ${MAP_FONT}`;
  return ctx.measureText(text).width;
};

/** 方格紙。拉近的時候多印一層一百公尺的細格 */
export function drawGridPaper(ctx: CanvasRenderingContext2D, v: View): void {
  const [x0, y0, w, h] = [toX(v, 0), toY(v, 0), WORLD.width * v.scale, WORLD.height * v.scale];
  const lines = (every: number, color: string, width: number) => {
    ctx.beginPath();
    for (let x = 0; x <= WORLD.width + 1e-6; x += every) {
      const px = Math.round(toX(v, x)) + 0.5;
      if (px < -2 || px > v.width + 2) continue;
      ctx.moveTo(px, Math.max(0, y0));
      ctx.lineTo(px, Math.min(v.height, y0 + h));
    }
    for (let y = 0; y <= WORLD.height + 1e-6; y += every) {
      const py = Math.round(toY(v, y)) + 0.5;
      if (py < -2 || py > v.height + 2) continue;
      ctx.moveTo(Math.max(0, x0), py);
      ctx.lineTo(Math.min(v.width, x0 + w), py);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  ctx.save();
  if (v.scale > 150) lines(0.1, `rgba(86, 128, 142, ${Math.min(0.2, (v.scale - 150) / 700)})`, 1);
  else lines(0.2, 'rgba(86, 128, 142, 0.13)', 1);
  lines(1, 'rgba(60, 104, 122, 0.42)', 1);
  ctx.restore();
}

export interface Tolls {
  from: Spot;
  rings: Ring[];
  /** 錢花光的那一圈，公里 */
  reach: number;
  labels: Labels;
  /** 走動的人占的地方：字快被他蓋到就淡掉 */
  people: Box[];
  /** 0～1，整組淡掉 */
  alpha?: number;
  still?: boolean;
}

/** 收費站的圓、站名、票根。字放哪裡已經由 labels.ts 排好 */
export function drawTolls(ctx: CanvasRenderingContext2D, v: View, { from, rings, reach, labels, people, alpha = 1, still = false }: Tolls): void {
  if (alpha <= 0) return;
  const ox = toX(v, from.x);
  const oy = toY(v, from.y);
  const clear = (b: Box) => alpha * Math.min(1, Math.max(0, 1 + Math.min(...people.map((p) => gapOf(p, b))) / 6));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const { km, paid } of rings) {
    const r = km * v.scale;
    if (r < 9) continue;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.strokeStyle = PALE;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = paid === null ? 1.1 : 1.8;
    ctx.stroke();
  }

  // 錢花光的那一圈：紅的，字順著圓弧寫在圈內
  const edge = reach * v.scale;
  if (labels.edge !== null) {
    ctx.beginPath();
    ctx.arc(ox, oy, edge, 0, Math.PI * 2);
    ctx.strokeStyle = PALE;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = RED;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([9, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `${edgeSize(edge)}px ${MAP_FONT}`;
    arcText(ctx, edgeText(reach), ox, oy, edge - 14, labels.edge, RED);
  }

  ctx.font = `13px ${MAP_FONT}`;
  for (const { text, x, y, box, paid } of labels.names) {
    ctx.globalAlpha = clear(box);
    if (ctx.globalAlpha > 0) halo(ctx, text, x, y, paid ? INK : '#4d5750', PALE, 6);
  }
  if (labels.pointer) {
    ctx.globalAlpha = clear(labels.pointer.box);
    drawPointer(ctx, labels.pointer);
  }
  ctx.globalAlpha = alpha;

  for (const { km, paid, x, y } of labels.stubs) {
    const pop = still ? 1 : Math.min(1, paid / 0.28);
    const s = ease.outBack(pop) * stubSize(v);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((((km * 977) % 1) - 0.5) * 0.36);
    ctx.scale(s, s);
    stub(ctx);
    ctx.restore();
  }
  ctx.restore();
}

/** 票根：左邊「−6」，右邊四格亮一格，遠一倍只剩四分之一 */
function stub(ctx: CanvasRenderingContext2D) {
  const [w, h] = [66, 30];
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2);
  ctx.lineTo(w / 2, -h / 2);
  // 撕過的邊
  for (let i = 0; i < 5; i++) ctx.lineTo(w / 2 - (i % 2 ? 0 : 3), -h / 2 + (h * (i + 0.5)) / 5);
  ctx.lineTo(w / 2, h / 2);
  ctx.lineTo(-w / 2, h / 2);
  ctx.closePath();
  ctx.save();
  ctx.translate(2.5, 3.5);
  ctx.fillStyle = 'rgba(28, 26, 43, 0.2)';
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fffdf6';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = RED;
  ctx.font = `23px ${HAND_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('−6', -14, 1);
  const c = 8.4;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.rect(9 + (i % 2) * c, -c + (i >> 1) * c, c, c);
    if (i === 2) {
      ctx.fillStyle = SIGNAL;
      ctx.fill();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/** 沿著圓弧寫字；寫在下半圈時倒過來排，字才是正的 */
function arcText(ctx: CanvasRenderingContext2D, text: string, ox: number, oy: number, r: number, middle: number, fill: string) {
  const chars = [...text];
  const wide = chars.map((c) => ctx.measureText(c).width + 1.5);
  const total = wide.reduce((a, b) => a + b, 0) / r;
  const low = Math.sin(middle) > 0;
  let a = low ? middle + total / 2 : middle - total / 2;
  chars.forEach((c, i) => {
    const step = wide[i] / r;
    const at = low ? a - step / 2 : a + step / 2;
    ctx.save();
    ctx.translate(ox + Math.cos(at) * r, oy + Math.sin(at) * r);
    ctx.rotate(at + (low ? -Math.PI / 2 : Math.PI / 2));
    halo(ctx, c, 0, 0, fill, PALE, 5);
    ctx.restore();
    a = low ? a - step : a + step;
  });
}

/** 稜線到登山口的皮尺：直線距離 */
export function drawTape(ctx: CanvasRenderingContext2D, v: View, from: Spot, to: Spot, alpha: number): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(toX(v, from.x), toY(v, from.y));
  ctx.lineTo(toX(v, to.x), toY(v, to.y));
  ctx.strokeStyle = PALE;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([2, 5]);
  ctx.stroke();
  ctx.restore();
}

/** 鏡頭還沒拉遠時，畫面邊上指著登山口的箭頭 */
function drawPointer(ctx: CanvasRenderingContext2D, { x, y, angle, lines, side }: NonNullable<Labels['pointer']>): void {
  const strength = ctx.globalAlpha;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.translate(x, y);
  ctx.save();
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-6, 9);
  ctx.lineTo(-1, 0);
  ctx.lineTo(-6, -9);
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.strokeStyle = PALE;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = strength;
  ctx.font = `14px ${MAP_FONT}`;
  ctx.textAlign = side === 'left' ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  if (strength > 0) lines.forEach((line, i) => halo(ctx, line, side === 'left' ? -16 : 16, (i - (lines.length - 1) / 2) * 17, INK, PALE, 5));
  ctx.restore();
}

/** 地名印在腳下 */
export function drawName(ctx: CanvasRenderingContext2D, v: View, at: Spot, text: string): void {
  ctx.font = `15px ${MAP_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  halo(ctx, text, toX(v, at.x), toY(v, at.y) + 18, INK, PALE, 6);
}

/** 一封信。飛到一半被山擋下來就轉著掉下去 */
export function drawEnvelope(ctx: CanvasRenderingContext2D, x: number, y: number, alpha = 1, turn = 0): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.beginPath();
  ctx.rect(-12, -8, 24, 16);
  ctx.fillStyle = '#fffaf0';
  ctx.strokeStyle = SIGNAL;
  ctx.lineWidth = 2.4;
  ctx.fill();
  ctx.moveTo(-12, -8);
  ctx.lineTo(0, 2);
  ctx.lineTo(12, -8);
  ctx.stroke();
  ctx.restore();
}
