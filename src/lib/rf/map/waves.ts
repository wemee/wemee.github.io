/**
 * 無線電橘的電波：一圈圈往外走的同心圓，線的粗細就是那個位置收到的訊號，撞到山就細到不見。
 *   drawWaves(ctx, view, coverage(PLACES.you), { time });
 * 橘色在這一區只代表訊號，其他東西都不可以用。
 */
import type { Coverage } from './coverage';
import { toX, toY, type View } from './view';

export const SIGNAL = '#e8590c';

export interface WaveOptions {
  /** 秒；圓圈往外流的相位。減少動態時固定給 0 */
  time?: number;
  /** 電波前緣走到幾公里；還沒到的地方不畫。預設無限遠 */
  reach?: number;
  /** 圈距與最粗的線，px */
  gap?: number;
  thick?: number;
  color?: string;
  alpha?: number;
  /** 只畫這幾公里以內 */
  within?: number;
}

/** 餘裕 dB → 線粗 0～1。0 dB 以下收不到就不畫；看得到的地方大多有 40 dB 以上 */
export function weight(marginDb: number): number {
  if (marginDb <= 0) return 0;
  const t = Math.min(1, marginDb / 58);
  return 0.1 + 0.9 * t * t;
}

export function drawWaves(ctx: CanvasRenderingContext2D, v: View, c: Coverage, options: WaveOptions = {}): void {
  const { time = 0, reach = Infinity, gap = 12, thick = 6.4, color = SIGNAL, alpha = 0.9, within = Infinity } = options;
  const ox = toX(v, c.x);
  const oy = toY(v, c.y);
  const corner = Math.max(
    Math.hypot(ox, oy),
    Math.hypot(v.width - ox, oy),
    Math.hypot(ox, v.height - oy),
    Math.hypot(v.width - ox, v.height - oy),
  );
  const last = Math.min(corner, reach * v.scale, within * v.scale, c.rings * c.step * v.scale);
  const phase = (time * 26) % gap;
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha *= alpha;
  for (let r = phase + gap * 0.9; r < last; r += gap) ring(ctx, c, ox, oy, r, v, gap, thick, last, reach === Infinity);
  ctx.restore();
}

function ring(ctx: CanvasRenderingContext2D, c: Coverage, ox: number, oy: number, r: number, v: View, gap: number, thick: number, last: number, steady: boolean) {
  const n = Math.max(20, Math.min(c.rays, Math.ceil((Math.PI * 2 * r) / 6)));
  const at = Math.min(c.rings - 1, Math.max(0, r / v.scale / c.step - 1));
  const k = Math.floor(at);
  const f = at - k;
  const k1 = Math.min(c.rings - 1, k + 1);
  // 前緣淡出，中心淡入，圈圈才不會憑空冒出來
  const edge = steady ? 1 : Math.min(1, (last - r) / (gap * 4) + 0.15);
  const near = Math.min(1, r / (gap * 1.6));
  let run: number[] = [];
  // 一圈填一次：全部疊成一條大路徑的話，瀏覽器要花好幾倍時間算交叉
  ctx.beginPath();
  const flush = () => {
    if (run.length > 4) {
      // 外緣順著走、內緣倒回來，圍成一條粗細會變的帶子
      for (let i = 0; i < run.length; i += 3) {
        const x = ox + run[i] * (r + run[i + 2]);
        const y = oy + run[i + 1] * (r + run[i + 2]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      for (let i = run.length - 3; i >= 0; i -= 3) ctx.lineTo(ox + run[i] * (r - run[i + 2]), oy + run[i + 1] * (r - run[i + 2]));
      ctx.closePath();
    }
    run = [];
  };
  for (let i = 0; i <= n; i++) {
    const turn = (i % n) / n;
    const ray = turn * c.rays;
    const a = Math.floor(ray) % c.rays;
    const b = (a + 1) % c.rays;
    const g = ray - Math.floor(ray);
    const m = (ray0: number) => c.margin[ray0 * c.rings + k] * (1 - f) + c.margin[ray0 * c.rings + k1] * f;
    const half = (weight(m(a) * (1 - g) + m(b) * g) * thick * edge * near) / 2;
    if (half < 0.12) {
      flush();
      continue;
    }
    const angle = turn * Math.PI * 2;
    run.push(Math.sin(angle), -Math.cos(angle), half);
  }
  flush();
  ctx.fill();
}
