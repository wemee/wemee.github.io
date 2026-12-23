/**
 * 帳本的世界：一張沒有山的方格紙。同心圓收費站、錢花光的那條線、踩過就掉下來的「−6」票根。
 * 全部是畫在 createMap 的 draw 那層的純函式，不碰 DOM。
 */
import { ease } from '@/lib/kit/juice';
import { distanceText, TOLLS_KM } from '@/lib/rf/lessons/link-budget';
import { halo, INK, MAP_FONT } from '@/lib/rf/map/basemap';
import { WORLD, type Spot } from '@/lib/rf/map/terrain';
import { toX, toY, type View } from '@/lib/rf/map/view';
import { SIGNAL } from '@/lib/rf/map/waves';

export const HAND_FONT = "Iansui, 'Chocolate Classical Sans', 'Noto Sans TC', 'PingFang TC', cursive";
const RED = '#b3261e';
const PALE = 'rgba(251, 246, 233, 0.94)';
/** 半徑比這個小的圈擠在一起，不放站名和票根，px */
const NEAR = 58;
/** 1.55 公里和 1.6 公里是兩條線，這裡要多一位 */
const reachText = (km: number) => (km < 10 ? `${km.toFixed(2)} 公里` : distanceText(km));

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

export interface Ring {
  km: number;
  /** 踩過之後過了幾秒；沒踩過是 null。票根用它彈出來 */
  paid: number | null;
  /** 票根掉在哪個方位（弧度，正東 0、順時針） */
  angle: number;
}

export interface Tolls {
  from: Spot;
  rings: Ring[];
  /** 錢花光的那一圈，公里 */
  reach: number;
  /** 站名寫在哪個方位（弧度） */
  toward: number;
  /** 0～1，整組淡掉 */
  alpha?: number;
  still?: boolean;
}

/** 收費站的圓、站名、票根 */
export function drawTolls(ctx: CanvasRenderingContext2D, v: View, { from, rings, reach, toward, alpha = 1, still = false }: Tolls): void {
  if (alpha <= 0) return;
  const ox = toX(v, from.x);
  const oy = toY(v, from.y);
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

  // 錢花光的那一圈：紅的，字順著圓弧寫
  const edge = reach * v.scale;
  if (edge < v.width * 3) {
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
    // 寫在圈內、離路遠一點的地方，才不會被畫面邊緣或票根蓋到
    ctx.font = `${edge < 130 ? 13 : 15}px ${MAP_FONT}`;
    arcText(ctx, `${reachText(reach)}，錢花光`, ox, oy, edge - 14, toward + Math.min(1.25, 240 / edge), RED);
  }

  // 站名印在往登山口的方向
  for (const { km, paid } of rings) {
    const r = km * v.scale;
    // 最後一圈剛好踩在登山口上，那裡已經有地名了
    if (r < NEAR || km > 6) continue;
    const a = toward - Math.min(1.1, 66 / r);
    const [x, y] = [ox + Math.cos(a) * r, oy + Math.sin(a) * r];
    if (x < 30 || x > v.width - 30 || y < 12 || y > v.height - 12) continue;
    ctx.font = `13px ${MAP_FONT}`;
    halo(ctx, distanceText(km), x, y, paid === null ? '#4d5750' : INK, PALE, 6);
  }

  for (const { km, paid, angle } of rings) {
    if (paid === null) continue;
    const r = km * v.scale;
    if (r < NEAR) continue;
    const pop = still ? 1 : Math.min(1, paid / 0.28);
    const s = ease.outBack(pop);
    ctx.save();
    // 掉在走過的路旁邊，不壓到人；登山口那張換到另一邊，才不會壓到地名
    const a = angle + (km > 6 ? -96 / r : Math.min(1.1, (v.width < 600 ? 50 : 58) / r));
    const size = v.width < 600 ? 0.84 : 1;
    ctx.translate(ox + Math.cos(a) * r, oy + Math.sin(a) * r);
    ctx.rotate((((km * 977) % 1) - 0.5) * 0.36);
    ctx.scale(s * size, s * size);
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
export function drawPointer(ctx: CanvasRenderingContext2D, v: View, from: Spot, to: Spot, text: string): void {
  const [ox, oy, tx, ty] = [toX(v, from.x), toY(v, from.y), toX(v, to.x), toY(v, to.y)];
  const [dx, dy] = [tx - ox, ty - oy];
  const t = Math.min(1, (dx > 0 ? v.width - 40 - ox : 40 - ox) / dx, (v.height - 30 - oy) / dy);
  if (t >= 1) return;
  const [x, y] = [ox + dx * t, oy + dy * t];
  const a = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(x, y);
  ctx.save();
  ctx.rotate(a);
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
  ctx.font = `14px ${MAP_FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  halo(ctx, text, -16, 0, INK, PALE, 5);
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

export { TOLLS_KM };
