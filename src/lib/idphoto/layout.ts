/** 把一張證件照排滿一張相紙。純計算，單位公釐；最後才換成像素。 */
import type { Paper, Spec } from './specs';

export const DPI = 300;
/** 剪刀下刀的空間 */
export const GAP = 2;
/** 相紙邊上那把尺的長度與佔掉的高度 */
export const RULER = 100;
export const RULER_BAND = 7;
/** 量出來差太多多半是看錯刻度，不是印表機的問題 */
export const MEASURED: readonly [number, number] = [80, 120];

export const px = (mm: number, dpi = DPI): number => (mm / 25.4) * dpi;

export interface Cell {
  x: number;
  y: number;
  /** 照片轉 90 度放，才塞得下比較多張 */
  turned: boolean;
}

export interface Sheet {
  paper: Paper;
  spec: Spec;
  cells: Cell[];
  /** 照片畫在紙上的大小。校正過的話不等於規格，印出來才會等於 */
  w: number;
  h: number;
  ruler: { x: number; y: number; length: number };
  /** 印表機會縮小，就先放大這麼多 */
  scale: number;
}

export const calibrate = (measured: number): number => {
  const mm = Number.isFinite(measured) ? Math.min(MEASURED[1], Math.max(MEASURED[0], measured)) : RULER;
  return RULER / mm;
};

/** 一排放得下幾張、中間留多少。4×6 塞得下就不減張數，縫可以縮到零：緊貼的兩張共用一刀 */
function line(room: number, size: number, gap: number, least: number) {
  const n = Math.max(0, Math.floor((room + least) / (size + least) + 1e-6));
  return { n, gap: n > 1 ? Math.min(gap, Math.max(0, (room - n * size) / (n - 1))) : 0 };
}

/** measured：上一張印出來，那把 100 公釐的尺實際量到幾公釐 */
export function layoutSheet(spec: Spec, paper: Paper, measured = RULER): Sheet {
  const scale = calibrate(measured);
  const [w, h] = [spec.w * scale, spec.h * scale];
  // 會縮小的機器是把整張圖塞進可列印範圍，邊不會被裁掉，留白可以少一點
  const edge = scale > 1.01 ? Math.min(paper.edge, 0.5) : paper.edge;
  const room = { w: paper.w - edge * 2, h: paper.h - edge - RULER_BAND };
  const gap = GAP * scale;
  const least = paper.roomy ? gap : 0;
  const pack = (cw: number, ch: number) => ({ x: line(room.w, cw, gap, least), y: line(room.h, ch, gap, least), cw, ch });
  const upright = pack(w, h);
  const lying = pack(h, w);
  // 一樣多就放正的：比較好剪，也比較好看
  const turned = lying.x.n * lying.y.n > upright.x.n * upright.y.n;
  const { x, y, cw, ch } = turned ? lying : upright;
  const span = (l: { n: number; gap: number }, size: number) => l.n * size + Math.max(0, l.n - 1) * l.gap;
  const x0 = (paper.w - span(x, cw)) / 2;
  const y0 = edge + (room.h - span(y, ch)) / 2;
  const cells: Cell[] = [];
  for (let r = 0; r < y.n; r++) for (let c = 0; c < x.n; c++) cells.push({ x: x0 + c * (cw + x.gap), y: y0 + r * (ch + y.gap), turned });
  const length = RULER * scale;
  return { paper, spec, cells, w, h, scale, ruler: { x: (paper.w - length) / 2, y: paper.h - RULER_BAND + 1, length } };
}

/** 輸出檔的像素。4×6 吋在 300 DPI 剛好是 1800×1200 */
export const sheetPixels = (paper: Paper, dpi = DPI) => ({ w: Math.round(px(paper.w, dpi)), h: Math.round(px(paper.h, dpi)) });
