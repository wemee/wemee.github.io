/**
 * 油墨：顏色、七種方塊的印法、網點、紙紋。全部是純繪圖，在 node 裡也能跑。
 * 只有兩色墨加一個灰，方塊靠「印法」分辨（實色、斜線、網點、挖圓），不靠七種顏色；
 * 實心的紅只留給長條，一眼就看得到它來了沒有。
 */
import { GARBAGE, kindOf, linksOf, TYPE_INDEX, type Cell, type TetrominoType } from '../TetrisCore';

export type Ctx = CanvasRenderingContext2D;

export const INK = { paper: '#ebdfc3', sheet: '#f6eed9', black: '#1a1613', red: '#d9301a', gray: '#9a8f7a', dim: '#847863' } as const;

// 兩套字都只留了用到的字（public/fonts/tetris-*.woff2，合計 60 KB，授權見 OFL-tetris.txt）。
// 改了文案要重做：pyftsubset DelaGothicOne-Regular.ttf --text=... --flavor=woff2，
// 標籤用 WDXLLubrifontTC-Regular.ttf。缺字會退回系統字體，tetris.test.ts 會擋下來。
export const DISPLAY = "'Tetris Poster', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
export const LABEL = "'Tetris Label', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
const PLAIN = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";

/** 畫面上最小的字 */
export const SMALLEST = 16;
/** 上面兩套海報字的筆畫都很粗，比這個小就糊成一塊（慢、鏽、暫），改用系統黑體 */
export const POSTER_FROM = 28;
export const typeSize = (size: number) => Math.max(SMALLEST, size);
export const typeFace = (s: string, size: number, font: string) =>
  size >= POSTER_FROM || /^[\d,]+$/.test(s) ? `${typeSize(size)}px ${font}` : `700 ${typeSize(size)}px ${PLAIN}`;

export function layer(width: number, height: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return [canvas, canvas.getContext('2d')!];
}

/** paper：黑字印在紙上（你）。negative：反白印在黑底上（機器） */
export type Theme = 'paper' | 'negative';

const UP = 1;
const RIGHT = 2;
const DOWN = 4;
const LEFT = 8;

function stripes(g: Ctx, size: number, color: string, lean: 1 | -1, count: number, weight: number) {
  const gap = size / count;
  g.strokeStyle = color;
  g.lineWidth = gap * weight;
  g.beginPath();
  for (let i = -count - 1; i <= count * 2 + 1; i++) {
    const x = i * gap;
    g.moveTo(x, lean > 0 ? size + 1 : -1);
    g.lineTo(x + size + 2, lean > 0 ? -1 : size + 1);
  }
  g.stroke();
}

function dots(g: Ctx, size: number, color: string, count: number, radius: number) {
  const gap = size / count;
  g.fillStyle = color;
  g.beginPath();
  for (let row = 0; row <= count * 2; row++) {
    for (let i = -1; i <= count; i++) {
      const x = (i + (row % 2 ? 1 : 0.5)) * gap;
      const y = (row * gap) / 2;
      g.moveTo(x + gap * radius, y);
      g.arc(x, y, gap * radius, 0, 7);
    }
  }
  g.fill();
}

/** 一格的樣子。同一塊的格子之間沒有縫，邊緣留一條紙色的線 */
function paintCell(g: Ctx, kind: number, links: number, size: number, theme: Theme) {
  const paper = theme === 'paper' ? INK.sheet : INK.black;
  const ink = theme === 'paper' ? INK.black : INK.paper;
  const seam = Math.max(1, size * 0.045);
  const x0 = links & LEFT ? 0 : seam;
  const y0 = links & UP ? 0 : seam;
  const x1 = size - (links & RIGHT ? 0 : seam);
  const y1 = size - (links & DOWN ? 0 : seam);
  g.save();
  g.beginPath();
  g.rect(x0, y0, x1 - x0, y1 - y0);
  g.clip();

  let edge: string | null = null;
  const fill = (color: string) => {
    g.fillStyle = color;
    g.fillRect(0, 0, size, size);
  };
  switch (kind) {
    case TYPE_INDEX.I: fill(INK.red); break;
    case TYPE_INDEX.T: fill(ink); break;
    case TYPE_INDEX.O: {
      fill(ink);
      const cx = links & RIGHT ? size : links & LEFT ? 0 : -1;
      const cy = links & DOWN ? size : links & UP ? 0 : -1;
      if (cx >= 0 && cy >= 0) {
        g.fillStyle = paper;
        g.beginPath();
        g.arc(cx, cy, size * 0.56, 0, 7);
        g.fill();
      }
      break;
    }
    case TYPE_INDEX.S: fill(paper); stripes(g, size, INK.red, 1, 3, 0.42); edge = INK.red; break;
    case TYPE_INDEX.Z: fill(paper); stripes(g, size, ink, -1, 3, 0.42); edge = ink; break;
    case TYPE_INDEX.J: fill(theme === 'paper' ? INK.gray : INK.dim); break;
    case TYPE_INDEX.L: fill(paper); dots(g, size, ink, 4, 0.36); edge = ink; break;
    case GARBAGE: {
      fill(theme === 'paper' ? '#d8caa9' : '#332c25');
      stripes(g, size, theme === 'paper' ? '#8d8069' : '#6b6150', 1, 5, 0.22);
      stripes(g, size, theme === 'paper' ? '#8d8069' : '#6b6150', -1, 5, 0.22);
      edge = theme === 'paper' ? '#8d8069' : '#6b6150';
      break;
    }
  }
  if (edge) {
    const line = Math.max(1.5, size * 0.09);
    g.fillStyle = edge;
    if (!(links & UP)) g.fillRect(0, y0, size, line);
    if (!(links & DOWN)) g.fillRect(0, y1 - line, size, line);
    if (!(links & LEFT)) g.fillRect(x0, 0, line, size);
    if (!(links & RIGHT)) g.fillRect(x1 - line, 0, line, size);
  }
  g.restore();
}

const sprites = new Map<string, HTMLCanvasElement>();
/** 螢幕改變大小之後舊尺寸的圖就用不到了 */
export const forgetSprites = () => sprites.clear();

export function drawCell(g: Ctx, cell: Cell, x: number, y: number, size: number, theme: Theme, scale: number) {
  const kind = kindOf(cell);
  if (!kind) return;
  // 垃圾一列一條，才數得出是四列
  if (kind === GARBAGE) cell &= ~((UP | DOWN) << 4);
  const key = `${cell},${size},${theme},${scale}`;
  let sprite = sprites.get(key);
  if (!sprite) {
    const [canvas, s] = layer(size * scale, size * scale);
    s.scale(canvas.width / size, canvas.height / size);
    paintCell(s, kind, linksOf(cell), size, theme);
    sprites.set(key, canvas);
    sprite = canvas;
  }
  g.drawImage(sprite, x, y, size + bleed, size + bleed);
}

let bleed = 0;
/** 海報歪掉的時候，相鄰兩格的反鋸齒邊會露出一條縫；多畫半個像素蓋住 */
export const setBleed = (px: number) => (bleed = px);

/** 四格 → 帶連接方向的 Cell，還沒落地的方塊也能畫成一整塊 */
export function pieceCells(type: TetrominoType, cells: readonly (readonly [number, number])[]): [number, number, Cell][] {
  const has = (x: number, y: number) => cells.some(([a, b]) => a === x && b === y);
  return cells.map(([x, y]) => [
    x,
    y,
    TYPE_INDEX[type] |
      ((Number(has(x, y - 1)) | (Number(has(x + 1, y)) << 1) | (Number(has(x, y + 1)) << 2) | (Number(has(x - 1, y)) << 3)) << 4),
  ]);
}

/** 一顆球：網點從 from 開始出現，到 to 連成一片 */
export function halftone(size: number, color: string, gap: number, angle = 0.35, from = 0, to = 1): HTMLCanvasElement {
  const [canvas, g] = layer(size, size);
  const r = size / 2;
  g.beginPath();
  g.arc(r, r, r, 0, 7);
  g.clip();
  g.translate(r, r);
  g.rotate(angle);
  g.fillStyle = color;
  g.beginPath();
  for (let row = 0, y = -r * 1.1; y < r * 1.1; y += gap / 2, row++) {
    for (let x = -r * 1.1 + (row % 2 ? gap / 2 : 0); x < r * 1.1; x += gap) {
      const t = (x + r) / (2 * r);
      const radius = gap * 0.56 * Math.min(1, Math.max(0, (t - from) / (to - from)) ** 1.2);
      if (radius < 0.5) continue;
      g.moveTo(x + radius, y);
      g.arc(x, y, radius, 0, 7);
    }
  }
  g.fill();
  return canvas;
}

/** 紙的纖維和印得不勻的墨：一張可以重複鋪的雜訊 */
export function grain(size = 256): HTMLCanvasElement {
  const [canvas, g] = layer(size, size);
  let state = 7;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < size * 26; i++) {
    const light = random() < 0.62;
    g.fillStyle = light ? `rgba(246,236,214,${0.05 + random() * 0.22})` : `rgba(40,28,16,${0.03 + random() * 0.1})`;
    const r = random() < 0.03 ? 2 : 1;
    g.fillRect(Math.floor(random() * size), Math.floor(random() * size), r, r);
  }
  g.strokeStyle = 'rgba(70,50,30,.07)';
  for (let i = 0; i < 40; i++) {
    const x = random() * size;
    const y = random() * size;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + random() * 14 - 7, y + random() * 14 - 7, x + random() * 26 - 13, y + random() * 26 - 13);
    g.stroke();
  }
  return canvas;
}
