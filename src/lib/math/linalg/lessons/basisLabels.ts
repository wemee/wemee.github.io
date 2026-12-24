/** 換基底：紙上的字要寫在哪裡，要讓開使用者戳出來的洞、糖、手指、紅圈圈。只算位置，不畫。單位都是 px */
import type { Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { toMine, type Basis } from './basis';
import type { Board } from './basisDraw';
import { around, LINE, NAME, NEVER, pick, strip, width, WORDS, type Block, type Box, type Spot, type Want } from './spots';

export const holeSize = (p: Plot) => Math.min(Math.max(p.ux * 0.25, 15), 24);
export const candySize = (p: Plot) => holeSize(p) * 1.22;

export const holeBox = (p: Plot, at: Pt): Box => around(p.px(at), holeSize(p) * 1.5);
export const ringBox = (p: Plot, at: Pt): Box => around(p.px(at), holeSize(p) * 1.6);
export const candyBox = (p: Plot, at: Pt): Box => around(p.px(at), candySize(p) * 1.8, candySize(p) * 1.3);

const SHEET = { at: [0.5, 1.95] as Pt, half: [4.15, 3.05] as Pt, lean: -0.055 };
const SHEET_SMALL = { at: [0.8, 2.15] as Pt, half: [3.1, 3.0] as Pt, lean: -0.05 };

export const sheetHome = (small: boolean) => (small ? SHEET_SMALL : SHEET).at;

/** 描圖紙的四個角（數學座標）。slide 是還差多少才蓋好 */
export function sheetCorners(d: Board): Pt[] {
  const { at, half, lean } = d.small ? SHEET_SMALL : SHEET;
  const away = 1 - d.sheet;
  const turn = lean - away * 0.22;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [ox, oy] = [at[0] + away * (d.small ? 9 : 13), at[1] + away * 2.6];
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => [ox + i * half[0] * c - j * half[1] * s, oy + i * half[0] * s + j * half[1] * c]);
}

/** 一枝手指：食指往右下斜，拳頭在後面 */
export function fingerBoxes(p: Plot, at: Pt, small: boolean): Box[] {
  const [x, y] = p.px(at);
  const k = small ? 0.72 : 0.95;
  return ([[-9, -9, 22, 24], [2, 12, 36, 50], [12, 26, 88, 95]] as const).map(([a, b, c, d]) => [x + a * k, y + b * k, x + c * k, y + d * k]);
}

/** 紙條貼在左上角。紙小（平板直拿、視窗矮）的時候紙條也小一點，才不會蓋到糖 */
export function slipShape(p: Plot, d: Pick<Board, 'small' | 'left'>) {
  const k = d.small ? 1 : Math.min(Math.max(p.ux / 88, 0.66), 1);
  const [w, h] = d.small ? [168, 72] : [296, 118];
  const [x, y] = [d.left, d.small ? 12 : 26];
  return { x, y, w, h, k, box: [x - 4, y - 8, x + w * k + 8, y + h * k + 8] as Box };
}

/**
 * 戳出來的東西，給小字躲的版本。洞和紅圈圈是圓的：格子點擠在一起，當成方塊算會連本來放得下的縫都放棄
 */
function round(p: Plot, d: Board): Block[] {
  const hole = holeSize(p);
  const disc = (at: Pt, r: number): Block[] => [[1, 0.55], [0.55, 1], [0.82, 0.82]].map(([a, b]) => ({ box: around(p.px(at), r * a, r * b), cost: NEVER }));
  return [...d.holes.flatMap((v) => disc(v.at, hole * 1.5)), ...(d.ring ? disc(d.ring.at, hole * 1.55) : []), ...(d.candy ? [{ box: candyBox(p, d.candy.at), cost: NEVER }] : [])];
}

/** b₁、b₂ 寫在箭頭尖端再往前一點；那裡有洞、有手指就繞著尖端找別的地方 */
export function nameAt(p: Plot, d: Board, tip: Pt): { at: Pt; size: number } {
  const [x, y] = p.px(tip);
  const [ox, oy] = p.px([0, 0]);
  const ahead = Math.atan2(y - oy, x - ox);
  const size = d.small ? 20 : 26;
  const wants = [size, holeSize(p) * 1.5 + size * 0.6].flatMap((far, i) =>
    [0, 0.7, -0.7, 1.3, -1.3, 2, -2].map((turn, k) => ({ x: x + Math.cos(ahead + turn) * far, y: y + Math.sin(ahead + turn) * far * 0.95, align: 'center' as const, cost: i * 3 + k })),
  );
  const hand = d.sayHand ? fingerBoxes(p, d.sayHand, d.small).map((box) => ({ box, cost: NEVER })) : [];
  const spot = pick(d.moving ? [] : [...round(p, d), ...hand], page(p), size * 1.1, size * 1.1, wants);
  return { at: [spot.x, spot.y], size };
}

/** 她走的兩段路，和寫在旁邊的「數到幾」 */
export function legs(b: Basis, says: Pt) {
  return [
    { n: says[0], step: b.b1, from: [0, 0] as Pt, part: 'x' },
    { n: says[1], step: b.b2, from: toMine(b, [says[0], 0]), part: 'y' },
  ];
}

/** 「數到幾」寫在哪。平常在前進方向的左手邊；那邊有洞、有糖就換到路的另一側，還是不行再離遠一點 */
export function countSpots(p: Plot, d: Board, says: Pt): { text: string; at: Pt; box: Box }[] {
  const { small, basis } = d;
  const [side, w, h] = small ? [13, 7, 9] : [18, 10, 12];
  const hole = holeSize(p);
  const blocks = round(p, d);
  for (const tip of [basis.b1, basis.b2]) {
    const name = nameAt(p, d, tip);
    blocks.push({ box: around(name.at, name.size * 0.6), cost: NAME });
  }
  return legs(basis, says).flatMap(({ n, step, from }) => {
    const s = Math.sign(n);
    const r = Math.hypot(...step) || 1;
    return Array.from({ length: Math.abs(n) }, (_, i) => {
      // 洞就在路上，寫到整個洞的旁邊；兩邊都是洞，才寫在路上
      const wants = [side, side * 1.4, side * 2, hole * 1.6 + w].flatMap((far) => [far, -far]).concat(0).flatMap((off, a) =>
        [0, 0.16, -0.16, 0.3, -0.3].map((slide, b) => {
          const [x, y] = p.px([from[0] + step[0] * s * (i + 0.5 + slide), from[1] + step[1] * s * (i + 0.5 + slide)]);
          return { x: x - (step[1] * s * off) / r, y: y - (step[0] * s * off) / r, align: 'center' as const, cost: a * 2 + b * 3 };
        }),
      );
      const { x, y, box } = pick(blocks, page(p), w * 2, h * 2, wants);
      return { text: num((i + 1) * s), at: [x, y] as Pt, box };
    });
  });
}

/** 字不能寫出去的範圍 */
const page = (p: Plot): Box => [10, 6, p.w - p.covered - 10, p.h - 6];

/** 使用者戳出來的東西：字絕對不能壓到 */
const marks = (p: Plot, d: Board): Block[] =>
  [...d.holes.map((h) => holeBox(p, h.at)), ...(d.ring ? [ringBox(p, d.ring.at)] : []), ...(d.candy ? [candyBox(p, d.candy.at)] : [])].map((box) => ({ box, cost: NEVER }));

/** 紙上已經被佔掉的地方 */
function taken(p: Plot, d: Board, hers: Pt | null): Block[] {
  const { small, basis } = d;
  const out: Block[] = marks(p, d);
  const add = (cost: number, ...boxes: Box[]) => boxes.forEach((box) => out.push({ box, cost }));
  const line = (a: Pt, b: Pt) => out.push(...strip(p.px(a), p.px(b)));

  add(NEVER, ...d.taken);
  if (d.slip) add(NEVER, slipShape(p, d).box);
  if (d.sheet > 0.5) add(WORDS, sheetTitle(p, d));
  const numbers = small ? 8 : 10;
  for (let i = Math.ceil(p.box.x[0]); i <= p.box.x[1]; i++) if (i) add(LINE, around([p.px([i, 0])[0], p.oy + (small ? 13 : 16)], numbers));
  for (let i = Math.ceil(p.box.y[0]); i <= p.box.y[1]; i++) if (i) add(LINE, around([p.ox - numbers * 1.7, p.px([0, i])[1]], numbers));

  if (d.arrows > 0.3) {
    for (const tip of [basis.b1, basis.b2]) {
      const name = nameAt(p, d, tip);
      add(NAME, around(name.at, name.size * 0.6));
      add(WORDS, around(p.px(tip), 15));
      line([0, 0], tip);
    }
    const says = d.walk?.says ?? (d.tags > 0.02 && !d.hush ? hers : null);
    if (says) for (const { n, step, from } of legs(basis, says)) line(from, [from[0] + step[0] * n, from[1] + step[1] * n]);
    if (d.walk) add(NAME, ...countSpots(p, d, d.walk.says).map((c) => c.box));
    if (d.tags > 0.02 && d.candy) line([d.candy.at[0], 0], d.candy.at);
  }
  return out;
}

/** 「隔壁的格子」寫在描圖紙的右上角，大約佔這麼大 */
function sheetTitle(p: Plot, d: Board): Box {
  const [x, y] = p.px(sheetCorners(d)[2]);
  return d.small ? [x - 98, y + 6, x, y + 38] : [x - 132, y + 16, x, y + 60];
}

/** 糖旁邊「你說、她說」那一塊。said 是老師那句話已經寫在哪；stay 是上一格畫面挑了第幾個 */
export function tagSpot(p: Plot, d: Board, hers: Pt | null, said?: Box, stay = -1): Spot & { size: number } {
  const size = d.small ? 21 : 30;
  // 數字一直在變，寬度照最寬的算，不然小數一長一短，整塊字會左右跳
  const [wide, high] = [width('她說 (8.8, 8.8)', size), size * (d.hush ? 1.15 : 2.35)];
  const [x, y] = p.px(d.candy!.at);
  const side = d.small ? 40 : 54;
  const up = candySize(p) * 1.3 + high / 2 + (d.small ? 2 : 5);
  const blocks = taken(p, d, hers);
  if (said) blocks.push({ box: said, cost: NEVER });
  const wants = [{ x: x + side, y, cost: 0 }, { x: x - side, y, align: 'right' as const, cost: 1 }, ...rows(x, y, wide, up, high)];
  return { ...pick(blocks, page(p), wide, high, wants, stay), size };
}

/** 左右都不行的時候：上面一排、下面一排，還是不行就再遠一點。越靠正中間越好 */
const rows = (x: number, y: number, wide: number, up: number, high: number) =>
  [up, up + high * 0.5, up + high].flatMap((far, i) =>
    [0, 0.25, -0.25, 0.5, -0.5].flatMap((slide) => {
      const cost = 3 + i * 4 + Math.abs(slide) * 2;
      const from = x + slide * wide;
      const align = 'center' as const;
      return [{ x: from, y: y - far, align, cost }, { x: from, y: y + far, align, cost: cost + 1 }];
    }),
  );

/** 老師的一句話。有在講哪裡就寫在旁邊，旁邊真的沒地方才寫到紙條下面。under 是紙條的下緣 */
export function saySpot(p: Plot, d: Board, size: number, under: number): Spot {
  const wide = width(d.say, size);
  const high = size * 1.15;
  const first = under + (d.small ? 16 : 24);
  const below = [0, 1, 2].map((i) => ({ x: d.left + 4, y: first + i * size * 1.3, cost: 60 + i }));
  if (!d.sayBy) return pick(marks(p, d), page(p), wide, high, below);
  const blocks = taken(p, d, null);
  // 手指會走來走去，字不能跟著跳：只避開它開口當下待著的地方，和正在講的這個地方
  if (d.sayHand) for (const at of [d.sayBy, d.sayHand]) blocks.push(...fingerBoxes(p, at, d.small).map((box) => ({ box, cost: NEVER })));
  const [x, y] = p.px(d.sayBy);
  const gap = holeSize(p) * 2.5;
  const up = holeSize(p) * 1.6 + high / 2 + 3;
  return pick(blocks, page(p), wide, high, [
    { x: x + gap, y, cost: 0 },
    { x: x - gap, y, align: 'right', cost: 1 },
    ...rows(x, y, wide, up, high),
    // 洞戳在箭頭尖端，旁邊那格讓給 b₁、b₂，字寫到它的後面
    ...[0, -0.7, 0.7].flatMap((k): Want[] => [
      { x: x + gap + size * 1.3, y: y + k * high, cost: 20 },
      { x: x - gap - size * 1.3, y: y + k * high, align: 'right', cost: 21 },
    ]),
    ...below,
  ]);
}

/** 座標的寫法，紙上寫的和報讀唸的一樣 */
export const pair = ([x, y]: Pt, digits = 1) => `(${num(x, digits)}, ${num(y, digits)})`;
