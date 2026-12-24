/**
 * 黑板上的筆畫，和餵給網路之前的處理。
 * 下面四個數字和 look() 的每一步都和訓練、舊版一樣，改了辨識率就會掉（docs/redesign/invariants.md 2.4）。
 */
import { PIXELS, SIDE } from './net';

/** 黑板的座標是 280×280，畫面上放多大都換算回來 */
export const BOARD = 280;
export const STROKE_WIDTH = 15;
const BBOX_PADDING = 20;
/** 紅色通道超過這個值才算墨水 */
const INK_THRESHOLD = 200;
/** 字縮成 20×20，放在 28×28 的正中間 */
const INSET = 4;
const FRAMED = 20;

/** 一筆：[x0, y0, x1, y1, …] */
export type Stroke = number[];
type Ctx = CanvasRenderingContext2D;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 從黑板上剪下來的正方形，這一塊會變成中間那 20×20 */
export interface Crop {
  x: number;
  y: number;
  size: number;
  /** 墨水本身的範圍，沒有外擴 */
  ink: Box;
}
export interface Sight {
  /** 784 個 0–1，網路真正看到的東西 */
  pixels: Float32Array;
  crop: Crop;
}

export function wipe(ctx: Ctx, side = BOARD) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, side, side);
}

/** 從第 from 個點開始補畫。一段一段畫，和邊寫邊畫的結果才會一樣 */
export function ink(ctx: Ctx, stroke: Stroke, from = 0) {
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = STROKE_WIDTH;
  ctx.lineCap = ctx.lineJoin = 'round';
  const line = (ax: number, ay: number, bx: number, by: number) => {
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  };
  if (stroke.length === 2) line(stroke[0], stroke[1], stroke[0] + 0.01, stroke[1]); // 只點一下也要有一點
  for (let i = Math.max(1, from); i * 2 < stroke.length; i++)
    line(stroke[i * 2 - 2], stroke[i * 2 - 1], stroke[i * 2], stroke[i * 2 + 1]);
}

/** 找到墨水，外擴 20，補成正方形。沒有墨水回 null */
export function frame({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>): Crop | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i += 4)
      if (data[i] > INK_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        maxY = y;
      }
  if (maxX < 0) return null;
  const left = Math.max(0, minX - BBOX_PADDING);
  const top = Math.max(0, minY - BBOX_PADDING);
  const w = Math.min(width, maxX + BBOX_PADDING) - left;
  const h = Math.min(height, maxY + BBOX_PADDING) - top;
  const size = Math.max(w, h);
  return {
    x: left - (size - w) / 2,
    y: top - (size - h) / 2,
    size,
    ink: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
  };
}

/**
 * small 是 28×28 的畫布，縮小交給瀏覽器，和舊版同一個做法。
 * 兩張畫布都要開 willReadFrequently：沒開的話 Chrome 讀過幾次會從 GPU 換到 CPU 畫，縮出來的灰階跟著變，
 * 同一個字的機率會飄到 0.22（舊版就這樣）。開了就一直是舊版剛打開時的答案。
 */
export function look(board: Ctx, small: Ctx): Sight | null {
  const crop = frame(board.getImageData(0, 0, board.canvas.width, board.canvas.height));
  if (!crop) return null;
  small.fillStyle = '#000';
  small.fillRect(0, 0, SIDE, SIDE);
  small.drawImage(board.canvas, crop.x, crop.y, crop.size, crop.size, INSET, INSET, FRAMED, FRAMED);
  const { data } = small.getImageData(0, 0, SIDE, SIDE);
  const pixels = new Float32Array(PIXELS);
  for (let i = 0; i < PIXELS; i++) pixels[i] = data[i * 4] / 255;
  return { pixels, crop };
}

/** 28×28 的一格，在黑板上是哪裡（格子中心） */
export const toBoard = (crop: Crop, column: number, row: number): [number, number] => [
  crop.x + ((column + 0.5 - INSET) / FRAMED) * crop.size,
  crop.y + ((row + 0.5 - INSET) / FRAMED) * crop.size,
];
/** 黑板上的一筆粗細，縮下去剩幾格 */
export const thickness = (crop: Crop) => (STROKE_WIDTH / crop.size) * FRAMED;
