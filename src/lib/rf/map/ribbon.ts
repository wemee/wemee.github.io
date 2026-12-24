/**
 * 登山布條「到此一通」：山友綁在樹上認路的那種布條，解開一課就綁一條。
 *   drawRibbon(ctx, { x: 60, y: 10, text: '到此一通', time });
 * 純畫圖，動畫由呼叫的人給 time（秒）與 tied（0～1，從飛進來到綁好）。
 */
import { MAP_FONT } from './basemap';

/** 山徑上常見的布條色。橘色留給訊號，所以沒有 */
export const RIBBON_COLORS = ['#f4c20d', '#2f7dc1', '#e85d8a', '#3fa35b', '#f2efe4', '#7a5bc4'] as const;

export interface RibbonOptions {
  /** 打結的位置 */
  x: number;
  y: number;
  text: string;
  /** 小字，寫在下半段 */
  small?: string;
  color?: string;
  /** 布條寬、最短多長（字多會自己變長），px */
  width?: number;
  length?: number;
  time?: number;
  /** 0 還沒來，1 綁好了 */
  tied?: number;
  /** 風多大，0 不動 */
  wind?: number;
}

export function drawRibbon(ctx: CanvasRenderingContext2D, o: RibbonOptions): void {
  const { x, y, text, small = '', color = RIBBON_COLORS[0], width = 34, time = 0, tied = 1, wind = 1 } = o;
  if (tied <= 0) return;
  const chars = [...text];
  // 小字：中文一個一個直排，數字整組橫著放
  const notes = small.match(/[\x21-\x7e]+|[^\x00-\x7e]/g) ?? [];
  const size = width * 0.72;
  const tiny = width * 0.34;
  const length = Math.max(o.length ?? 0, width * 1.5 + chars.length * size * 1.12 + notes.length * tiny * 1.14);
    const N = 26;
  const seg = length / N;
  // 剛甩上去時整條是橫的，綁好之後垂下來
  const settle = 1 - (1 - tied) ** 3;
  const kick = (1 - settle) * 1.5 + Math.exp(-tied * 4) * Math.sin(tied * 18) * 0.5;
  let px = x;
  let py = y;
  let angle = 0;
  const spine: { x: number; y: number; a: number; twist: number }[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const sway = wind * (Math.sin(time * 1.9 - t * 3.4) * 0.2 + Math.sin(time * 3.1 - t * 6.5 + 1.3) * 0.1) * t ** 0.7;
    angle = kick * (1 - t * 0.3) + sway;
    spine.push({ x: px, y: py, a: angle, twist: 1 - 0.34 * wind * (0.5 + 0.5 * Math.sin(time * 2.2 - t * 5)) * t });
    px += Math.sin(angle) * seg;
    py += Math.cos(angle) * seg;
  }

  ctx.save();
  // 影子落在地圖上
  ctx.fillStyle = 'rgba(30, 26, 40, 0.2)';
  outline(ctx, spine, width, 5, 7);
  ctx.fill();

  ctx.fillStyle = color;
  outline(ctx, spine, width, 0, 0);
  ctx.fill();
  // 布的皺摺：順著布畫一條明暗漸層，轉向背光的地方暗一點
  const end = spine[N];
  const folds = ctx.createLinearGradient(x, y, end.x, end.y);
  for (let i = 0; i < N; i++) {
    const turn = (spine[i + 1].a - spine[i].a) * 2.4 + (spine[i].twist - 0.83) * 0.7;
    folds.addColorStop(i / N, turn > 0 ? `rgba(255, 255, 255, ${Math.min(0.32, turn * 1.6)})` : `rgba(26, 18, 40, ${Math.min(0.3, -turn * 1.6)})`);
  }
  ctx.fillStyle = folds;
  ctx.fill();

  // 字一個一個跟著布走
  const ink = isLight(color) ? '#221c2c' : '#fffaf0';
  const place = (at: number, draw: () => void) => {
    const f = Math.min(N - 1.001, (at / length) * N);
    const i = Math.floor(f);
    const s = spine[i];
    const n = spine[i + 1];
    const g = f - i;
    ctx.save();
    ctx.translate(s.x + (n.x - s.x) * g, s.y + (n.y - s.y) * g);
    ctx.rotate(-(s.a + (n.a - s.a) * g));
    ctx.scale(s.twist, 1);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    draw();
    ctx.restore();
  };
  const first = width * 0.95;
  chars.forEach((c, i) =>
    place(first + i * size * 1.12, () => {
      ctx.font = `700 ${size}px ${MAP_FONT}`;
      ctx.fillText(c, 0, 0);
    }),
  );
  const rest = first + chars.length * size * 1.12 + 2;
  notes.forEach((c, i) =>
    place(rest + i * tiny * 1.14, () => {
      ctx.font = `${c.length > 1 ? tiny * 0.95 : tiny}px ${MAP_FONT}`;
      ctx.fillText(c, 0, 0);
    }),
  );

  // 結：兩片短的尾巴和一個疙瘩
  ctx.translate(x, y);
  ctx.rotate(kick * 0.3);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(side * width * 0.75, -width * 0.5, side * width * 1.05, -width * 0.06);
    ctx.lineTo(side * width * 0.8, width * 0.34);
    ctx.quadraticCurveTo(side * width * 0.42, width * 0.02, 0, width * 0.2);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = side < 0 ? 'rgba(26, 18, 40, 0.16)' : 'rgba(255, 255, 255, 0.18)';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(0, width * 0.06, width * 0.3, width * 0.26, 0.2, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = 'rgba(26, 18, 40, 0.24)';
  ctx.fill();
  ctx.restore();
}

function outline(ctx: CanvasRenderingContext2D, spine: { x: number; y: number; a: number; twist: number }[], width: number, dx: number, dy: number) {
  const n = spine.length;
  const side = (i: number, s: number): [number, number] => {
    const p = spine[i];
    const half = (width / 2) * p.twist * Math.min(1, 0.62 + (i / n) * 2.4);
    return [p.x + dx + Math.cos(p.a) * half * s, p.y + dy - Math.sin(p.a) * half * s];
  };
  ctx.beginPath();
  for (let i = 0; i < n; i++) ctx.lineTo(...side(i, 1));
  // 尾端剪成燕尾，才不會脫線
  const tail = spine[n - 1];
  ctx.lineTo(tail.x + dx - Math.sin(tail.a) * width * 0.34, tail.y + dy - Math.cos(tail.a) * width * 0.34);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(...side(i, -1));
  ctx.closePath();
}

function isLight(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150;
}
