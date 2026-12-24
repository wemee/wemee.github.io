/**
 * 那一排天線放大看：每根照順序喊，晚一點的圈圈就小一點，圈圈的前緣連起來是一條斜線，整道波就往斜的那邊走。
 * 方向和地圖一樣：上北下南，左西右東。
 */
import { halo, INK, MAP_FONT } from '../map/basemap';
import { SIGNAL } from '../map/waves';
import { seats, sinOf, weights, type Row } from './antenna';

/** 多久喊一次，秒。和下面的速度都放慢過，先後是真的 */
export const BEAT = 2.1;
/** 波前一秒走幾個畫面寬 */
const SPEED = 0.43;

/** 一個波長佔畫面寬的多少：八根半波長佔七成寬，再寬就整排縮小 */
const unitOf = (s: number[]) => Math.min(0.2, 0.9 / Math.max(0.5, s[s.length - 1] - s[0]));

/** 第 i 根在一拍裡第幾秒喊，最早的那根是 0 */
export function shoutAt(row: Row, i: number): number {
  const s = seats(row);
  const u = sinOf(row.aim);
  const first = Math.min(s[0] * u, s[row.n - 1] * u);
  return ((s[i] * u - first) * unitOf(s)) / SPEED;
}

/** time 是 null 時畫一張靜止的：挑每根都喊完、斜線走到畫面中間的那一刻 */
export function drawCloseup(ctx: CanvasRenderingContext2D, width: number, height: number, row: Row, time: number | null, delay: string): void {
  const s = seats(row);
  const w = weights(row);
  const unit = width * unitOf(s);
  const v = width * SPEED;
  const cx = width / 2;
  const top = 46;
  const x = (i: number) => cx + s[i] * unit;
  const u = sinOf(row.aim);
  const down = Math.sqrt(1 - u * u);
  const last = Math.max(shoutAt(row, 0), shoutAt(row, row.n - 1));
  const frozen = time === null;
  const now = time === null ? Math.max(last + 0.1, last / 2 + (0.55 * (height - top)) / v) : time % BEAT;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, width, height - top);
  ctx.clip();
  ctx.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    const t = now + k * BEAT;
    const radius = (i: number) => (t - shoutAt(row, i)) * v;
    const fade = frozen ? +!k : Math.max(0, 1 - (t * v) / (height * 1.25));
    if (!fade) continue;
    for (let i = 0; i < row.n; i++) {
      const r = radius(i);
      if (r <= 0) continue;
      ctx.beginPath();
      ctx.arc(x(i), top, r, 0, Math.PI);
      ctx.strokeStyle = SIGNAL;
      ctx.globalAlpha = 0.75 * fade * w[i];
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // 前緣連起來的那條線，喊到第幾根就連到第幾根
    const out = s.map((_, i) => i).filter((i) => radius(i) >= 0);
    if (out.length > 1) {
      const end = (i: number): [number, number] => [x(i) + u * radius(i), top + down * radius(i)];
      ctx.beginPath();
      ctx.moveTo(...end(out[0]));
      ctx.lineTo(...end(out[out.length - 1]));
      ctx.globalAlpha = fade;
      ctx.lineWidth = 5.5;
      ctx.stroke();
    }
  }
  // 整排往哪邊走：和斜線垂直的那支箭頭，一直都在
  if (row.n > 1) {
    const reach = height - top - 12;
    const [tx, ty] = [cx + u * reach, top + down * reach];
    ctx.globalAlpha = 1;
    ctx.strokeStyle = ctx.fillStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    ctx.moveTo(cx, top + 4);
    ctx.lineTo(tx - u * 10, ty - down * 10);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - u * 12 - down * 6, ty - down * 12 + u * 6);
    ctx.lineTo(tx - u * 12 + down * 6, ty - down * 12 - u * 6);
    ctx.fill();
  }
  ctx.restore();

  // 天線與稜線
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(6, top);
  ctx.lineTo(width - 6, top);
  ctx.stroke();
  for (let i = 0; i < row.n; i++) {
    const since = now - shoutAt(row, i);
    const hot = since >= 0 && !frozen ? Math.exp(-since * 7) : 0;
    const tall = 14 + 10 * w[i];
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x(i), top);
    ctx.lineTo(x(i), top - tall);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x(i), top - tall, 4 + hot * 2.4, 0, Math.PI * 2);
    ctx.fillStyle = hot > 0.08 ? SIGNAL : '#fffaf0';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  if (row.n > 1 && Math.abs(row.aim) > 1) {
    ctx.font = `15px ${MAP_FONT}`;
    ctx.textBaseline = 'alphabetic';
    const late = u > 0 ? row.n - 1 : 0;
    const edge = late ? Math.min(width - 6, x(late) + 14) : Math.max(6, x(late) - 14);
    ctx.textAlign = late ? 'right' : 'left';
    halo(ctx, `最晚，晚 ${delay} 奈秒`, edge, 13, INK, '#fffaf0', 4);
  }
}
