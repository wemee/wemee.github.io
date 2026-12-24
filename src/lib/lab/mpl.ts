/**
 * 長得像 matplotlib 印出來的紙：python 那一軌八堂課共用。
 * 和 plot.ts 的 axes() 不同的地方：框的位置固定、刻度可以是任何東西（會動、會淡出），軸在動的時候才不會跟著刻度的字寬晃。
 *
 *   const ax = frame(ctx, { box: [50, 20, 300, 200], x: [0, 10], y: [0, 1], size: 12 });
 *   ax.clip(() => polyline(ctx, xs.map(ax.px), ys.map(ax.py), { color: TAB[0] }));
 */
import { formatTicks, PAPER, ticks, type Box, type Ctx } from './plot';

/** 值全部是開場的樣子：按了復原、自己拖回去都算。這時要看到的是開場那句提示，不是結論 */
export const isHome = <V extends object>(values: V, home: V, except?: keyof V) => (Object.keys(home) as (keyof V)[]).every((k) => k === except || values[k] === home[k]);

/** 這一格還沒有人碰過（目錄縮圖不算）。自己動給人看的東西看這個，一碰就停 */
export const untouched = (out: { el: HTMLElement; reduced: boolean }) => {
  const cell = out.el.closest<HTMLElement>('.cell');
  return !!cell && !out.reduced && !('touched' in cell.dataset);
};
/** 每 4.4 秒探頭一次，0 → 1 → 0。第一次接在示範的游標按下去的時候 */
export const peek = (t: number) => {
  const x = ((t - 1.5) % 4.4) / 1.5;
  return t > 1.5 && x < 1 ? Math.sin(Math.PI * x) ** 2 : 0;
};

type Range = readonly [number, number];
/** [資料上的位置, 印出來的字, 淡入淡出] */
export type Mark = readonly [at: number, text: string, alpha?: number];

export interface FrameOptions {
  /** 黑框本身，刻度和標題在外面 */
  box: Box;
  x: Range;
  y: Range;
  /** 不給就自動挑；false 不畫 */
  xticks?: readonly Mark[] | false;
  yticks?: readonly Mark[] | false;
  title?: string;
  xlabel?: string;
  ylabel?: string;
  size?: number;
  /** 框裡的底色 */
  face?: string;
}

/** 自動縮放留的 5%（rcParams 的 axes.xmargin） */
export const pad = (lo: number, hi: number, by = 0.05): [number, number] => [lo - (hi - lo) * by, hi + (hi - lo) * by];

export const marks = (lo: number, hi: number, count: number): Mark[] => {
  const at = ticks(lo, hi, count);
  const f = formatTicks(at);
  return at.map((v) => [v, f(v)]);
};

export const comma = (v: number, digits = 0) => v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function sheet(ctx: Ctx, [x, y, w, h]: Box, color = '#fff') {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

export function frame(ctx: Ctx, o: FrameOptions) {
  const { box, size = 12, face } = o;
  const [x0, y0, w, h] = box.map(Math.round) as unknown as Box;
  const px = (v: number) => x0 + ((v - o.x[0]) / (o.x[1] - o.x[0])) * w;
  const py = (v: number) => y0 + h - ((v - o.y[0]) / (o.y[1] - o.y[0])) * h;
  const inside = (p: number, a: number, len: number) => p >= a - 0.5 && p <= a + len + 0.5;

  if (face) {
    ctx.fillStyle = face;
    ctx.fillRect(x0, y0, w, h);
  }
  ctx.save();
  ctx.font = `${size}px ${PAPER}`;
  ctx.fillStyle = ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  const tick = (alpha: number, x1: number, y1: number, x2: number, y2: number) => {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
    ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
    ctx.stroke();
  };
  const xs = o.xticks === false ? [] : (o.xticks ?? marks(...o.x, Math.max(2, Math.floor(w / (size * 4.2)))));
  const ys = o.yticks === false ? [] : (o.yticks ?? marks(...o.y, Math.max(2, Math.floor(h / (size * 3)))));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const [v, text, alpha = 1] of xs) {
    if (alpha <= 0 || !inside(px(v), x0, w)) continue;
    tick(alpha, px(v), y0 + h, px(v), y0 + h + size * 0.35);
    ctx.fillText(text, px(v), y0 + h + size * 1.45);
  }
  ctx.textAlign = 'right';
  for (const [v, text, alpha = 1] of ys) {
    if (alpha <= 0 || !inside(py(v), y0, h)) continue;
    tick(alpha, x0, py(v), x0 - size * 0.35, py(v));
    ctx.fillText(text, x0 - size * 0.62, py(v) + size * 0.36);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  if (o.xlabel) ctx.fillText(o.xlabel, x0 + w / 2, y0 + h + size * (xs.length ? 2.75 : 1.4));
  if (o.ylabel) {
    const wide = Math.max(0, ...ys.map(([, text]) => ctx.measureText(text).width));
    ctx.save();
    ctx.translate(x0 - size * (ys.length ? 1.1 : 0.6) - wide, y0 + h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(o.ylabel, 0, 0);
    ctx.restore();
  }
  if (o.title) {
    ctx.font = `${size * 1.2}px ${PAPER}`;
    ctx.fillText(o.title, x0 + w / 2, y0 - size * 0.6);
  }
  ctx.restore();

  return {
    box: [x0, y0, w, h] as Box,
    px,
    py,
    /** 只畫在框裡 */
    clip(draw: () => void) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, w, h);
      ctx.clip();
      draw();
      ctx.restore();
    },
    /** 框要最後畫，資料才不會蓋到它 */
    edge(color = '#000') {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, w, h);
    },
  };
}
export type Frame = ReturnType<typeof frame>;

/** 線型的長短，單位是線粗，照 rcParams 的 lines.*_pattern */
export const DASH: Record<string, number[]> = { '-': [], '--': [3.7, 1.6], ':': [1, 1.65], '-.': [6.4, 1.6, 1, 1.6] };

export function polyline(ctx: Ctx, xs: ArrayLike<number>, ys: ArrayLike<number>, { color = '#1f77b4', width = 2, style = '-' }: { color?: string; width?: number; style?: string } = {}) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = style === '-' ? 'round' : 'butt';
  ctx.setLineDash(DASH[style].map((v) => v * width));
  ctx.beginPath();
  for (let i = 0; i < xs.length; i++) ctx.lineTo(xs[i], ys[i]);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** 圖例：淡淡的圓角框 */
export function legend(ctx: Ctx, at: { x: number; y: number }, items: { text: string; color: string; width: number; style: string }[], size: number) {
  ctx.save();
  ctx.font = `${size}px ${PAPER}`;
  const w = Math.max(...items.map((i) => ctx.measureText(i.text).width)) + size * 4.2;
  const row = size * 1.55;
  const h = items.length * row + size * 0.7;
  const [x, y] = [Math.round(at.x), Math.round(at.y - h)];
  ctx.beginPath();
  ctx.roundRect(x + 0.5, y + 0.5, w, h, 3);
  ctx.fillStyle = 'rgb(255 255 255 / 0.85)';
  ctx.fill();
  ctx.strokeStyle = '#ccc';
  ctx.lineWidth = 1;
  ctx.stroke();
  items.forEach((item, i) => {
    const cy = y + size * 0.35 + (i + 0.5) * row;
    polyline(ctx, [x + size * 0.5, x + size * 2.9], [cy, cy], item);
    ctx.fillStyle = '#000';
    ctx.fillText(item.text, x + size * 3.5, cy + size * 0.36);
  });
  ctx.restore();
  return { x, y, w, h, row };
}

/** matplotlib 預設字型（DejaVu Sans）裡沒有的字。遇到就畫豆腐，跟它一樣 */
export const NO_GLYPH = /[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef\u{1f000}-\u{1ffff}]/u;

/** 沒有這個字的時候，字型畫的那個空框。(x, y) 是基線左端 */
export function tofu(ctx: Ctx, x: number, y: number, size: number, wide = size * 0.6) {
  ctx.lineWidth = Math.max(1, size / 16);
  ctx.strokeRect(x + size * 0.08, y - size * 0.74, wide - size * 0.16, size * 0.78);
}

/** 紙上可以拖的把手：黃色在白紙上不夠明顯，所以有深色的邊 */
export function grip(ctx: Ctx, path: () => void) {
  ctx.beginPath();
  path();
  ctx.fillStyle = '#ffc61a';
  ctx.strokeStyle = '#00212b';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([]);
  ctx.fill();
  ctx.stroke();
}

/** 目錄縮圖的畫布要多高才剛好填滿那個框：桌機和手機的框長寬比不一樣 */
export function thumbTall(el: HTMLElement): number {
  const box = el.parentElement?.parentElement;
  return box?.clientWidth ? Math.round((760 * box.clientHeight) / box.clientWidth) : 480;
}
