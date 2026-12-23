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

/** string 是弦，violin 是琴身，peg 是琴頭；tune 是頭髮上那些金色與青色的音符；edge 是立牌的白邊 */
export type Zone =
  | 'nose' | 'lens' | 'brow' | 'cheek' | 'mouth' | 'beard' | 'ear' | 'hair' | 'neck'
  | 'gear' | 'tune' | 'belly' | 'plate' | 'coat' | 'string' | 'violin' | 'peg' | 'edge';

export function violinCoords(x: number, y: number) {
  const { ax, ay, ux, uy } = VIOLIN;
  return { t: (x - ax) * ux + (y - ay) * uy, d: -(x - ax) * uy + (y - ay) * ux };
}

export const stringOffset = (i: number, t: number) => {
  const { bridge, nut } = VIOLIN;
  return STRINGS[i].bridge + ((STRINGS[i].nut - STRINGS[i].bridge) * (t - bridge)) / (nut - bridge);
};

/** 弦從拉弦板到弦枕，t 的範圍 */
const STRING_ENDS = [30, 488];

/** 手從 a 滑到 b 會依序刷過哪幾根弦。看的是線段有沒有跨過弦，刷得再快、從琴的哪裡起手都不會漏 */
export function strum(a: { x: number; y: number }, b: { x: number; y: number }): number[] {
  const [from, to] = [violinCoords(a.x, a.y), violinCoords(b.x, b.y)];
  const hits: { i: number; at: number }[] = [];
  STRINGS.forEach((_, i) => {
    const [before, after] = [from.d - stringOffset(i, from.t), to.d - stringOffset(i, to.t)];
    if (before < 0 === after < 0) return;
    const at = before / (before - after);
    const t = from.t + (to.t - from.t) * at;
    if (t > STRING_ENDS[0] && t < STRING_ENDS[1]) hits.push({ i, at });
  });
  return hits.sort((p, q) => p.at - q.at).map((h) => h.i);
}

/** 碰到的是哪一根弦：最近的那根。左右多讓一點空間給最外側兩根，手指才點得到 */
export function stringAt(x: number, y: number): number | null {
  const { t, d } = violinCoords(x, y);
  if (t < STRING_ENDS[0] || t > STRING_ENDS[1] || Math.abs(d - 4) > 46) return null;
  const gaps = STRINGS.map((_, i) => Math.abs(d - stringOffset(i, t)));
  return gaps.indexOf(Math.min(...gaps));
}

export function gearAt(x: number, y: number): number | null {
  // 小顆的在上面，所以倒著找；被東西擋住的那一塊不算
  for (let i = GEARS.length - 1; i >= 0; i--) {
    const g = GEARS[i];
    if (Math.hypot(x - g.cx, y - g.cy) > g.r + 4) continue;
    if (i === 0 && x > 165 + Math.max(0, y - 740) * 0.45) continue;
    if (i === 1 && y > 660 - (x - 209) * 0.46) continue;
    if (i === 3 && x < 664) continue; // 被護目鏡的帶子壓住
    return i;
  }
  return null;
}

type Shape = [number, number][] | { x: number; y: number; rx: number; ry?: number };
/**
 * 他的地圖，前面的蓋住後面的，照著原圖描。
 * 每一塊都要有自己的名字：沒描到的會掉進最後的頭髮或衣服，戳額頭聽到「衣服而已」就穿幫了。
 */
const MAP: [Zone, Shape][] = [
  ['nose', { x: 509, y: 455, rx: 46, ry: 50 }],
  ['mouth', { x: 512, y: 539, rx: 58, ry: 17 }],
  ['lens', { x: 433, y: 395, rx: 63 }],
  ['lens', { x: 585, y: 395, rx: 63 }],
  ['lens', [[352, 368], [382, 368], [382, 414], [352, 414]]],
  ['lens', [[484, 378], [534, 378], [534, 402], [484, 402]]],
  ['lens', [[638, 368], [663, 368], [663, 414], [638, 414]]],
  ['cheek', [[374, 424], [400, 434], [433, 446], [470, 434], [476, 492], [455, 506], [436, 522], [428, 547], [410, 536], [396, 512], [384, 480]]],
  ['cheek', [[644, 424], [618, 434], [585, 446], [548, 434], [544, 492], [566, 505], [585, 520], [592, 547], [612, 536], [628, 508], [638, 480]]],
  ['beard', [[378, 478], [642, 478], [634, 530], [612, 566], [590, 597], [560, 622], [515, 636], [470, 622], [440, 597], [410, 566], [386, 530]]],
  ['nose', [[482, 398], [536, 398], [556, 446], [462, 446]]],
  ['ear', [[330, 384], [351, 382], [360, 408], [376, 436], [386, 484], [370, 488], [354, 462], [338, 430]]],
  ['ear', [[642, 432], [660, 412], [678, 424], [666, 456], [650, 480], [637, 486]]],
  // 畫上去、不會轉的齒輪也是齒輪：額頭兩顆、頭髮裡一顆、脖子三顆、肩上一顆
  ['gear', { x: 420, y: 285, rx: 50 }],
  ['gear', { x: 566, y: 283, rx: 46 }],
  ['gear', { x: 553, y: 342, rx: 20 }],
  ['gear', { x: 370, y: 197, rx: 27 }],
  ['gear', { x: 322, y: 642, rx: 34 }],
  ['gear', { x: 455, y: 697, rx: 36 }],
  ['gear', { x: 556, y: 694, rx: 38 }],
  ['gear', { x: 501, y: 757, rx: 24 }],
  ['brow', [[384, 250], [425, 230], [470, 238], [506, 254], [530, 238], [580, 234], [634, 296], [640, 338], [600, 344], [534, 380], [484, 380], [440, 338], [376, 346], [374, 310]]],
  ['neck', [[398, 556], [440, 597], [470, 622], [515, 636], [560, 622], [590, 597], [616, 566], [602, 612], [592, 650], [576, 672], [545, 708], [520, 738], [502, 788], [486, 745], [470, 726], [440, 712], [426, 698], [416, 668], [404, 630]]],
  ['tune', [[664, 130], [672, 108], [702, 92], [716, 60], [738, 40], [747, 50], [738, 80], [718, 100], [738, 118], [743, 140], [730, 168], [700, 182], [655, 187], [650, 168], [664, 158]]],
  ['tune', { x: 618, y: 240, rx: 38 }],
  ['tune', [[640, 296], [686, 258], [706, 282], [738, 244], [758, 244], [796, 186], [832, 262], [792, 312], [745, 332], [712, 322], [690, 347], [640, 347]]],
  // 琴身左邊多讓一點白邊，手指才好起手
  ['violin', [[790, 414], [824, 406], [858, 406], [880, 414], [920, 434], [948, 456], [960, 492], [958, 530], [944, 568], [916, 596], [900, 630], [876, 628], [852, 636], [830, 664], [817, 694], [820, 712], [842, 732], [832, 748], [820, 772], [816, 802], [803, 836], [775, 872], [750, 882], [726, 790], [714, 784], [706, 712], [694, 634], [688, 594], [712, 568], [712, 505], [732, 484], [758, 456]]],
  ['belly', [[350, 784], [674, 784], [692, 890], [334, 890]]],
];

const inside = (shape: Shape, x: number, y: number) => {
  if (!Array.isArray(shape)) return ((x - shape.x) / shape.rx) ** 2 + ((y - shape.y) / (shape.ry ?? shape.rx)) ** 2 < 1;
  let odd = false;
  shape.forEach(([ax, ay], i) => {
    const [bx, by] = shape.at(i - 1)!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  });
  return odd;
};

/** 這一點是他的哪裡。呼叫的人要先確定這一點真的在他身上 */
export function zoneAt(x: number, y: number): Zone {
  if (gearAt(x, y) !== null) return 'gear';
  if (stringAt(x, y) !== null) return 'string';
  const { t, d } = violinCoords(x, y);
  if (t > STRING_ENDS[1] && Math.abs(d - 4) < 80) return 'peg';
  if (y > 852 + Math.abs(x - 512) ** 2 * 0.0008 && x > 180 && x < 845) return 'plate';
  return MAP.find(([, shape]) => inside(shape, x, y))?.[0] ?? (y < 560 && x < 850 ? 'hair' : 'coat');
}
