/**
 * 畫圖小工具：座標軸、線、點、長條、熱圖。純函式，只碰傳進來的 ctx，
 * 所以可以在 node 裡用 render-canvas 直接看圖。
 *
 *   const ax = axes(ctx, { box: [0, 0, w, h], x: [0, 10], y: [-1, 1], title: 'sin(x)', xlabel: 'x' });
 *   ax.line(xs, ys, { color: INK.blue });
 *   ax.scatter(xs, ys, { color: (i) => CYCLE[label[i]] });
 *   ax.px(3), ax.py(0.5)          資料 → 畫布
 *   ax.at(point)                  畫布 → 資料（在圖上拖東西用）
 *
 * paper: true 就畫成 matplotlib 預設的白紙黑框（python 那一軌用）。
 */
import { INK, inkOn, rampRGB, type Ramp } from './colors';

export type Ctx = CanvasRenderingContext2D;
export type Box = [x: number, y: number, width: number, height: number];
type Range = readonly [number, number];

export const MONO = "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'PingFang TC', 'Microsoft JhengHei', monospace";
/** 大數字、大字用的黑體 */
export const SANS = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
/** matplotlib 的預設字 DejaVu Sans；系統沒有的話，Verdana 是它的親戚 */
export const PAPER = "'DejaVu Sans', Verdana, 'Bitstream Vera Sans', sans-serif";

export interface AxesOptions {
  /** 外框：包含標題、刻度數字和軸名 */
  box: Box;
  x: Range;
  y: Range;
  title?: string;
  xlabel?: string;
  ylabel?: string;
  /** false 就不畫刻度，陣列就用指定的 */
  xticks?: false | number[];
  yticks?: false | number[];
  xformat?: (v: number) => string;
  yformat?: (v: number) => string;
  xlog?: boolean;
  ylog?: boolean;
  grid?: boolean;
  /** 四邊都畫框（matplotlib 樣），預設深色主題只畫左和下 */
  frame?: boolean;
  /** 刻度字級，預設 12 */
  size?: number;
  paper?: boolean;
}

export interface LineStyle {
  color?: string;
  width?: number;
  dash?: number[];
  alpha?: number;
}
export interface DotStyle {
  color?: string | ((i: number) => string);
  r?: number | ((i: number) => number);
  shape?: 'o' | 's' | '^' | 'x' | '*' | 'D';
  edge?: string | null;
  alpha?: number;
}

export interface Axes {
  /** 框框裡面（真正畫資料的地方） */
  readonly inner: Box;
  px(x: number): number;
  py(y: number): number;
  at(p: { x: number; y: number }): { x: number; y: number };
  has(p: { x: number; y: number }): boolean;
  line(xs: ArrayLike<number>, ys: ArrayLike<number>, style?: LineStyle): void;
  /** 畫函數，y = f(x) */
  curve(f: (x: number) => number, style?: LineStyle & { samples?: number }): void;
  scatter(xs: ArrayLike<number>, ys: ArrayLike<number>, style?: DotStyle): void;
  bars(xs: ArrayLike<number>, heights: ArrayLike<number>, style?: { color?: string | ((i: number) => string); width?: number; from?: number }): void;
  area(xs: ArrayLike<number>, low: ArrayLike<number> | number, high: ArrayLike<number>, style?: { color?: string; alpha?: number }): void;
  hline(y: number, style?: LineStyle): void;
  vline(x: number, style?: LineStyle): void;
  label(x: number, y: number, text: string, style?: { color?: string; size?: number; align?: CanvasTextAlign; dx?: number; dy?: number; bold?: boolean }): void;
  /** 二維陣列鋪滿整個框（決策邊界用）。row 0 在最下面，跟資料座標一致 */
  image(values: ArrayLike<number>, rows: number, cols: number, color: (v: number) => readonly [number, number, number, number?], smooth?: boolean): void;
}

/** 好看的刻度：1、2、2.5、5 的倍數，至多 count 個 */
export function ticks(min: number, max: number, count = 6): number[] {
  const span = max - min;
  if (!(span > 0) || count < 1) return [];
  const rough = span / count;
  const p = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => span / s <= count)!;
  const out: number[] = [];
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-9; k++) out.push(Number((k * step).toPrecision(12)));
  return out;
}

const logTicks = (min: number, max: number) => {
  const out: number[] = [];
  for (let e = Math.ceil(Math.log10(min) - 1e-9); 10 ** e <= max * (1 + 1e-9); e++) out.push(10 ** e);
  return out;
};

/** 同一條軸上的數字小數位要一樣多，不然會參差不齊；負號用真的負號 */
export function formatTicks(values: number[]): (v: number) => string {
  const d = Math.max(0, ...values.map((v) => (String(v).split('.')[1] ?? '').length));
  return (v) => v.toFixed(Math.min(d, 4)).replace('-', '−');
}

export function axes(ctx: Ctx, o: AxesOptions): Axes {
  const { box, xlog, ylog, paper = false, size = 12, frame = paper } = o;
  const ink = paper ? '#000' : INK.dim;
  const family = paper ? PAPER : MONO;
  const [bx, by, bw, bh] = box;
  const f = (v: number, log?: boolean) => (log ? Math.log10(v) : v);

  ctx.save();
  ctx.font = `${size}px ${family}`;
  // 刻度數字的寬度決定左邊要留多少，所以先挑刻度再量
  const ty = o.yticks === false ? [] : (o.yticks ?? (ylog ? logTicks(...o.y) : ticks(...o.y, Math.max(2, Math.floor(bh / (size * 3.6))))));
  const fy = o.yformat ?? formatTicks(ty);
  const gutter = ty.length ? Math.max(...ty.map((v) => ctx.measureText(fy(v)).width)) + 9 : 1;
  const left = gutter + (o.ylabel ? size * 1.7 : 0);
  const bottom = (o.xticks === false ? 1 : size * 1.75) + (o.xlabel ? size * 1.5 : 0);
  const top = o.title ? size * 2 : size * 0.6;
  const right = size * 0.7;
  const x0 = Math.round(bx + left);
  const y0 = Math.round(by + top);
  const w = Math.max(1, Math.round(bw - left - right));
  const h = Math.max(1, Math.round(bh - top - bottom));

  const [xa, xb] = o.x.map((v) => f(v, xlog));
  const [ya, yb] = o.y.map((v) => f(v, ylog));
  const px = (v: number) => x0 + ((f(v, xlog) - xa) / (xb - xa)) * w;
  const py = (v: number) => y0 + h - ((f(v, ylog) - ya) / (yb - ya)) * h;

  if (paper) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(x0, y0, w, h);
  }
  const tx = o.xticks === false ? [] : (o.xticks ?? (xlog ? logTicks(...o.x) : ticks(...o.x, Math.max(2, Math.floor(w / (size * 4.6))))));
  const fx = o.xformat ?? formatTicks(tx);

  const hair = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
    ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
  };
  ctx.lineWidth = 1;
  if (o.grid) {
    ctx.strokeStyle = paper ? '#d9d9d9' : '#0f3f4b';
    ctx.beginPath();
    for (const v of tx) hair(px(v), y0, px(v), y0 + h);
    for (const v of ty) hair(x0, py(v), x0 + w, py(v));
    ctx.stroke();
  }
  ctx.strokeStyle = paper ? '#000' : INK.faint;
  ctx.beginPath();
  hair(x0, y0, x0, y0 + h);
  hair(x0, y0 + h, x0 + w, y0 + h);
  if (frame) {
    hair(x0, y0, x0 + w, y0);
    hair(x0 + w, y0, x0 + w, y0 + h);
  }
  for (const v of tx) hair(px(v), y0 + h, px(v), y0 + h + 4);
  for (const v of ty) hair(x0, py(v), x0 - 4, py(v));
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  for (const v of ty) ctx.fillText(fy(v), x0 - 7, py(v) + 0.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const v of tx) ctx.fillText(fx(v), px(v), y0 + h + 7);
  if (o.xlabel) ctx.fillText(o.xlabel, x0 + w / 2, y0 + h + (o.xticks === false ? size * 0.5 : size * 1.95));
  if (o.ylabel) {
    ctx.save();
    ctx.translate(bx + size * 0.2, y0 + h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(o.ylabel, 0, 0);
    ctx.restore();
  }
  if (o.title) {
    ctx.font = `${paper ? '' : '600 '}${Math.round(size * 1.15)}px ${family}`;
    ctx.fillStyle = paper ? '#000' : INK.text;
    ctx.textBaseline = 'alphabetic';
    if (paper) ctx.fillText(o.title, x0 + w / 2, y0 - size * 0.6);
    else {
      ctx.textAlign = 'left';
      ctx.fillText(o.title, x0, y0 - size * 0.6);
    }
  }
  ctx.restore();

  const clipped = (draw: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, w, h);
    ctx.clip();
    draw();
    ctx.restore();
  };
  const pen = ({ color, width = 2, dash = [], alpha = 1 }: LineStyle) => {
    ctx.strokeStyle = color ?? (paper ? '#1f77b4' : INK.blue);
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = dash.length ? 'butt' : 'round';
    ctx.setLineDash(dash);
    ctx.globalAlpha = alpha;
  };

  const ax: Axes = {
    inner: [x0, y0, w, h],
    px,
    py,
    at: (p) => {
      const u = xa + ((p.x - x0) / w) * (xb - xa);
      const v = ya + ((y0 + h - p.y) / h) * (yb - ya);
      return { x: xlog ? 10 ** u : u, y: ylog ? 10 ** v : v };
    },
    has: (p) => p.x >= x0 && p.x <= x0 + w && p.y >= y0 && p.y <= y0 + h,

    line(xs, ys, style = {}) {
      clipped(() => {
        pen(style);
        ctx.beginPath();
        for (let i = 0; i < xs.length; i++) {
          if (i && Number.isFinite(ys[i - 1])) ctx.lineTo(px(xs[i]), py(ys[i]));
          else ctx.moveTo(px(xs[i]), py(ys[i]));
        }
        ctx.stroke();
      });
    },
    curve(fn, { samples = Math.ceil(w / 2), ...style } = {}) {
      const xs = Array.from({ length: samples + 1 }, (_, i) => o.x[0] + ((o.x[1] - o.x[0]) * i) / samples);
      ax.line(xs, xs.map(fn), style);
    },
    scatter(xs, ys, { color, r = 4, shape = 'o', edge = null, alpha = 1 } = {}) {
      ctx.save();
      ctx.globalAlpha = alpha;
      for (let i = 0; i < xs.length; i++) {
        const c = typeof color === 'function' ? color(i) : (color ?? (paper ? '#1f77b4' : INK.blue));
        dot(ctx, px(xs[i]), py(ys[i]), typeof r === 'function' ? r(i) : r, shape, c, edge);
      }
      ctx.restore();
    },
    bars(xs, heights, { color, width = 0.8, from = 0 } = {}) {
      clipped(() => {
        for (let i = 0; i < xs.length; i++) {
          ctx.fillStyle = typeof color === 'function' ? color(i) : (color ?? (paper ? '#1f77b4' : INK.blue));
          const a = px(xs[i] - width / 2);
          const b = px(xs[i] + width / 2);
          ctx.fillRect(a, Math.min(py(from), py(heights[i])), b - a, Math.abs(py(from) - py(heights[i])));
        }
      });
    },
    area(xs, low, high, { color, alpha = 0.25 } = {}) {
      clipped(() => {
        ctx.fillStyle = color ?? (paper ? '#1f77b4' : INK.blue);
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        for (let i = 0; i < xs.length; i++) ctx.lineTo(px(xs[i]), py(high[i]));
        for (let i = xs.length - 1; i >= 0; i--) ctx.lineTo(px(xs[i]), py(typeof low === 'number' ? low : low[i]));
        ctx.fill();
      });
    },
    hline(y, style = {}) {
      clipped(() => {
        pen({ width: 1.5, color: INK.faint, ...style });
        ctx.beginPath();
        ctx.moveTo(x0, py(y));
        ctx.lineTo(x0 + w, py(y));
        ctx.stroke();
      });
    },
    vline(x, style = {}) {
      clipped(() => {
        pen({ width: 1.5, color: INK.faint, ...style });
        ctx.beginPath();
        ctx.moveTo(px(x), y0);
        ctx.lineTo(px(x), y0 + h);
        ctx.stroke();
      });
    },
    label(x, y, text, { color, size: s = size, align = 'left', dx = 0, dy = 0, bold } = {}) {
      ctx.save();
      ctx.font = `${bold ? '700 ' : ''}${s}px ${family}`;
      ctx.fillStyle = color ?? (paper ? '#000' : INK.text);
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, px(x) + dx, py(y) + dy);
      ctx.restore();
    },
    image(values, rows, cols, color, smooth = false) {
      const tile = bitmap(rows, cols, (r, c) => color(values[(rows - 1 - r) * cols + c]));
      ctx.save();
      ctx.imageSmoothingEnabled = smooth;
      ctx.drawImage(tile, x0, y0, w, h);
      ctx.restore();
    },
  };
  return ax;
}

/** rows×cols 的小點陣圖，之後放大畫。color 回傳 [r, g, b, a?]，a 是 0～1 */
export function bitmap(rows: number, cols: number, color: (row: number, col: number) => readonly [number, number, number, number?]): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = cols;
  tile.height = rows;
  const g = tile.getContext('2d')!;
  const img = g.createImageData(cols, rows);
  for (let r = 0, i = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++, i += 4) {
      const [R, G, B, A = 1] = color(r, c);
      img.data[i] = R;
      img.data[i + 1] = G;
      img.data[i + 2] = B;
      img.data[i + 3] = A * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return tile;
}

export function dot(ctx: Ctx, x: number, y: number, r: number, shape: DotStyle['shape'], fill: string, edge: string | null = null) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  if (shape === 's') ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
  else if (shape === 'D') {
    ctx.moveTo(x, y - r * 1.2);
    ctx.lineTo(x + r * 1.2, y);
    ctx.lineTo(x, y + r * 1.2);
    ctx.lineTo(x - r * 1.2, y);
  } else if (shape === '^') {
    ctx.moveTo(x, y - r * 1.1);
    ctx.lineTo(x + r, y + r * 0.85);
    ctx.lineTo(x - r, y + r * 0.85);
  } else if (shape === '*') {
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5 - Math.PI / 2;
      const q = k % 2 ? r * 0.55 : r * 1.35;
      ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
  } else if (shape === 'x') {
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.moveTo(x + r, y - r);
    ctx.lineTo(x - r, y + r);
    ctx.strokeStyle = fill;
    ctx.lineWidth = Math.max(1.2, r * 0.45);
    ctx.stroke();
    return;
  } else ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

const WELL = [0, 33, 43]; // INK.well

export interface HeatOptions {
  box: Box;
  cmap?: Ramp;
  vmin?: number;
  vmax?: number;
  /** 格子裡印數字；給函式就自己決定寫什麼，回傳 null 不寫。字色會自己跟底色保持 4.5:1 */
  text?: boolean | ((v: number, row: number, col: number) => string | null);
  /** 格子裡的字級，預設跟著格子大小走 */
  textSize?: number;
  /** 格子不必是正方形：填滿整個 box */
  stretch?: boolean;
  rowLabels?: string[];
  colLabels?: string[];
  /** 軸標籤的字級與字型 */
  labelSize?: number;
  labelFont?: string;
  gap?: number;
  /** 其他列的底色壓暗、字變細，只留這一列 */
  focusRow?: number | null;
}

/** 熱圖。回傳 at(點) → 在第幾列第幾欄，給 hover／tap 用 */
export function heatmap(ctx: Ctx, rows: ArrayLike<number>[], o: HeatOptions) {
  const { cmap = 'ember', text, rowLabels, colLabels, labelSize = 16, labelFont = MONO, gap = 2, focusRow = null } = o;
  const R = rows.length;
  const C = rows[0].length;
  const all = rows.flatMap((r) => Array.from(r)).filter(Number.isFinite);
  const { vmin = Math.min(...all), vmax = Math.max(...all) } = o;
  const [bx, by, bw, bh] = o.box;
  const left = rowLabels ? labelSize * 1.9 : 0;
  const top = colLabels ? labelSize * 1.7 : 0;
  const [cw, ch] = o.stretch ? [(bw - left) / C, (bh - top) / R] : Array<number>(2).fill(Math.min((bw - left) / C, (bh - top) / R));
  const textSize = o.textSize ?? Math.max(9, Math.min(15, Math.min(cw, ch) * 0.3));
  const x0 = bx + left;
  const y0 = by + top;
  const mid = (r: number, c: number) => [x0 + (c + 0.5) * cw - gap / 2, y0 + (r + 0.5) * ch - gap / 2] as const;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let r = 0; r < R; r++) {
    // 壓暗的是底色，不是字：字跟著壓暗就讀不到了
    const dim = focusRow === null || focusRow === r ? 0 : 0.5;
    ctx.font = `${focusRow === r ? '700 ' : ''}${textSize}px ${MONO}`;
    for (let c = 0; c < C; c++) {
      const v = rows[r][c];
      const rgb = Number.isFinite(v) ? rampRGB(cmap, (v - vmin) / (vmax - vmin || 1)) : WELL;
      const fill = rgb.map((k, i) => k + (WELL[i] - k) * dim);
      ctx.fillStyle = `rgb(${fill.map(Math.round).join()})`;
      ctx.fillRect(x0 + c * cw, y0 + r * ch, cw - gap, ch - gap);
      const s = typeof text === 'function' ? text(v, r, c) : text ? v.toFixed(2) : null;
      if (s) {
        ctx.fillStyle = inkOn(fill);
        ctx.fillText(s, ...mid(r, c));
      }
    }
  }
  ctx.font = `${labelSize}px ${labelFont}`;
  rowLabels?.forEach((s, r) => {
    ctx.fillStyle = focusRow === null || focusRow === r ? INK.text : INK.dim;
    ctx.fillText(s, x0 - labelSize, mid(r, 0)[1]);
  });
  ctx.fillStyle = INK.text;
  colLabels?.forEach((s, c) => ctx.fillText(s, mid(0, c)[0], y0 - labelSize * 0.85));
  ctx.restore();
  return {
    /** 格子的寬與高 */
    cell: [cw, ch] as const,
    box: [x0, y0, cw * C - gap, ch * R - gap] as Box,
    mid,
    at(p: { x: number; y: number }) {
      const col = Math.floor((p.x - x0) / cw);
      const row = Math.floor((p.y - y0) / ch);
      return row >= 0 && row < R && col >= 0 && col < C ? { row, col } : null;
    },
  };
}

/** 直的色條，放在熱圖右邊 */
export function colorbar(ctx: Ctx, { box, cmap = 'ember', vmin = 0, vmax = 1, size = 12, label }: { box: Box; cmap?: Ramp; vmin?: number; vmax?: number; size?: number; label?: string }) {
  const [x, y, , h] = box;
  const w = 12;
  const tile = bitmap(64, 1, (r) => rampRGB(cmap, 1 - r / 63));
  ctx.save();
  ctx.drawImage(tile, x, y, w, h);
  ctx.font = `${size}px ${MONO}`;
  ctx.fillStyle = INK.dim;
  ctx.textBaseline = 'middle';
  for (const v of ticks(vmin, vmax, 5)) ctx.fillText(formatTicks(ticks(vmin, vmax, 5))(v), x + w + 7, y + h - ((v - vmin) / (vmax - vmin)) * h);
  if (label) {
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label, x, y - 8);
  }
  ctx.restore();
}

export const linspace = (a: number, b: number, n: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
