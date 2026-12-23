/**
 * 頭像的解剖圖：哪裡是鼻子、齒輪的軸心在哪、弦怎麼走。
 * 座標一律是原圖 avatar.png 的像素（1024×1024）；figure.webp 四周多留了 PAD。
 * parts.webp 是從原圖切出來會動的零件，每一格寫成 [x, y, 寬, 高]。
 */
export const PAD = 48;
export const FIGURE = { width: 1120, height: 1096 };
export const ATLAS = { width: 1024, height: 944 };

type Cell = readonly [number, number, number, number];
export const CELLS = {
  eyeL: [2, 2, 320, 320],
  eyeR: [326, 2, 320, 320],
  glareL: [650, 2, 320, 320],
  glareR: [2, 326, 320, 320],
  iris: [762, 326, 128, 128],
} satisfies Record<string, Cell>;

/**
 * sprite＝整顆（被衣服擋住的部分補齊了）、under＝轉開之後底下露出來的、mask＝沒被擋住的範圍。
 * turn 是它跟著第一顆轉多快，負的是反方向，照齒數算。
 */
export const GEARS: { x: number; y: number; size: number; cx: number; cy: number; r: number; turn: number; sprite: Cell; under: Cell; mask: Cell }[] = [
  { x: 87, y: 641, size: 214, cx: 194, cy: 748, r: 104, turn: 1, sprite: [326, 326, 214, 214], under: [544, 326, 214, 214], mask: [2, 828, 107, 107] },
  { x: 172, y: 537, size: 174, cx: 258.7, cy: 624.1, r: 84, turn: -36 / 21, sprite: [2, 650, 174, 174], under: [180, 650, 174, 174], mask: [113, 828, 87, 87] },
  { x: 853, y: 766, size: 80, cx: 893, cy: 806, r: 37, turn: 36 / 20, sprite: [358, 650, 80, 80], under: [442, 650, 80, 80], mask: [204, 828, 40, 40] },
  { x: 650, y: 347, size: 76, cx: 688.5, cy: 385, r: 35, turn: 36 / 29, sprite: [526, 650, 76, 76], under: [606, 650, 76, 76], mask: [248, 828, 38, 38] },
  { x: 584, y: 280, size: 54, cx: 610.5, cy: 307.5, r: 24, turn: -36 / 21, sprite: [686, 650, 54, 54], under: [744, 650, 54, 54], mask: [290, 828, 27, 27] },
];

/** 弦的座標系：從拉弦板往弦枕走是 t，橫過四根弦是 d */
export const VIOLIN = { ax: 700, ay: 706, ux: 0.5561, uy: -0.8311, bridge: 88, nut: 488 };
/** 由左到右 G、D、A、E：在琴橋與弦枕處的 d */
export const STRINGS: { note: string; bridge: number; nut: number }[] = [
  { note: 'G3', bridge: -20, nut: -2 },
  { note: 'D4', bridge: -6.5, nut: 4.5 },
  { note: 'A4', bridge: 9, nut: 13 },
  { note: 'E5', bridge: 23, nut: 20 },
];

export type Zone = 'nose' | 'lens' | 'beard' | 'hair' | 'gear' | 'belly' | 'plate' | 'coat' | 'violin';

const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;

export function violinCoords(x: number, y: number) {
  const { ax, ay, ux, uy } = VIOLIN;
  return { t: (x - ax) * ux + (y - ay) * uy, d: -(x - ax) * uy + (y - ay) * ux };
}

export const stringOffset = (i: number, t: number) => {
  const { bridge, nut } = VIOLIN;
  return STRINGS[i].bridge + ((STRINGS[i].nut - STRINGS[i].bridge) * (t - bridge)) / (nut - bridge);
};

/** 碰到的是哪一根弦：最近的那根。左右多讓一點空間給最外側兩根，手指才點得到 */
export function stringAt(x: number, y: number): number | null {
  const { t, d } = violinCoords(x, y);
  if (t < 30 || t > 500 || Math.abs(d - 4) > 46) return null;
  const gaps = STRINGS.map((_, i) => Math.abs(d - stringOffset(i, t)));
  return gaps.indexOf(Math.min(...gaps));
}

export function gearAt(x: number, y: number): number | null {
  // 小顆的在上面，所以倒著找；衣服擋住的那一半不算
  for (let i = GEARS.length - 1; i >= 0; i--) {
    const g = GEARS[i];
    if (Math.hypot(x - g.cx, y - g.cy) > g.r + 4) continue;
    if (i === 0 && x > 165 + Math.max(0, y - 740) * 0.45) continue;
    if (i === 1 && y > 660 - (x - 209) * 0.46) continue;
    return i;
  }
  return null;
}

/** 這一點是他的哪裡。呼叫的人要先確定這一點真的在他身上 */
export function zoneAt(x: number, y: number): Zone {
  if (inEllipse(x, y, 508, 462, 46, 52)) return 'nose';
  if (inEllipse(x, y, 432, 396, 64, 60) || inEllipse(x, y, 588, 396, 64, 60)) return 'lens';
  if (gearAt(x, y) !== null) return 'gear';
  if (stringAt(x, y) !== null) return 'violin';
  if (y > 852 + Math.abs(x - 512) ** 2 * 0.0008 && x > 180 && x < 845) return 'plate';
  if (y > 770 && x > 320 && x < 700) return 'belly';
  if (inEllipse(x, y, 512, 575, 118, 78)) return 'beard';
  if (y < 560 && x < 850 && !inEllipse(x, y, 505, 400, 130, 170)) return 'hair';
  return 'coat';
}
