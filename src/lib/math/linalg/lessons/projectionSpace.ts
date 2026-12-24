/**
 * 投影第二幕右邊那張平面：放在紙的哪裡、畫多大、字寫在哪裡。
 * 三個點都拖得動，懸空的點會跑到平面下面、影子會跑到紙邊外面，所以全部照現在的樣子算。只算位置，不畫。
 */
import { clamp } from '@/lib/kit';
import type { Pt } from '../../paper/pen';
import { num, type Plot, type View } from '../../paper/plot';
import { best, dot3, heightAt, onPlane, see, UP, type Camera, type Rod, type Vec3 } from './projectionFit';
import { around, NEVER, pick, strip, width, WORDS, type Block, type Box, type Spot, type Want } from './spots';

/** 平面平常畫多大：中間高度從哪到哪、斜率正負多少 */
export const [M0, M1, K1] = [0.5, 5.5, 2];

/** 三個點的時候鉛筆的兩頭 */
export const SHORT = [0.3, 3.7] as const;
const small = (p: Plot) => p.w < 600;

/* ------------------------------------------------ 放在哪裡 */

/** 看得到的範圍，和平面平常待的地方。space 0 是十三個點，1 是三個點加一張平面；手機上下分兩塊 */
export function fitView(w: number, h: number, space: number): { view: View; home: Pick<Camera, 'at' | 'scale'> } {
  const a: View = { x: [-0.4, 10.2], y: [-0.4, 6.1], free: w < 600 };
  let b: View = { x: [-0.4, 10.4], y: [-0.4, 6.1] };
  let home: Pick<Camera, 'at' | 'scale'> = { at: [7.1, 2.2], scale: 0.6 };
  if (w < 600) {
    const [low, high] = [-5.5, 6.1];
    const wide = ((high - low) * (w - 28)) / (h - 92);
    b = { x: [2.1 - wide / 2, 2.1 + wide / 2], y: [low, high], free: true };
    home = { at: [2.1, -3.9], scale: Math.min((wide * 0.94) / 9.6, 0.98) };
  }
  const mix = (u: readonly [number, number], v: readonly [number, number]) => [u[0] + (v[0] - u[0]) * space, u[1] + (v[1] - u[1]) * space] as const;
  return { view: { x: mix(a.x, b.x), y: mix(a.y, b.y), free: a.free }, home };
}

/** 畫出來的邊：[低, 高, 左, 右]。真的平面沒有邊，影子快走出去就多畫一點 */
export type Edges = readonly [number, number, number, number];
export function edgesFor(feet: readonly (readonly [m: number, k: number])[]): Edges {
  const more = 0.35;
  return [
    Math.min(M0, ...feet.map(([m]) => m - more)),
    Math.max(M1, ...feet.map(([m]) => m + more)),
    Math.min(-K1, ...feet.map(([, k]) => k - more)),
    Math.max(K1, ...feet.map(([, k]) => k + more)),
  ];
}
export const cornersOf = ([m0, m1, k0, k1]: Edges) => ([[m0, k0], [m1, k0], [m1, k1], [m0, k1]] as const).map(([m, k]) => onPlane(m, k));

/** 右前角離中心多遠、在哪個方向（沿著平面量） */
export const frontCorner = ([, m1, k0]: Edges) => {
  const [a, b] = [(m1 - 3) * Math.sqrt(3), k0 * Math.SQRT2];
  return { reach: Math.hypot(a, b), lean: Math.atan2(b, a) };
};
/** 右前角外面那個弧形把手 */
export function handleArc(edges: Edges, steps: number): Vec3[] {
  const { reach, lean } = frontCorner(edges);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = lean + ((2 * i) / steps - 1) * 0.24;
    const r = reach * 1.1;
    return onPlane(3 + (r * Math.cos(t)) / Math.sqrt(3), (r * Math.sin(t)) / Math.SQRT2);
  });
}

/** 鉛筆在三個點那裡的高度 */
export const shadowOf = (dots: readonly Pt[], r: Rod): Vec3 => dots.map(([x]) => heightAt(r, x)) as unknown as Vec3;
export const middle = (r: Pick<Rod, 'x' | 'y'>): [number, number] => {
  const k = (r.y[1] - r.y[0]) / (r.x[1] - r.x[0]);
  return [r.y[0] + k * (2 - r.x[0]), k];
};
/** 平面現在畫到哪：鉛筆在的地方、最後會停的地方都要在紙上 */
export const edgesNow = (dots: readonly Pt[], r: Rod): Edges => edgesFor([middle(r), middle({ x: r.x, y: best(dots, r.x) })]);

/** 左邊那張圖裡，點的高度寫在離點多遠（px）：鉛筆的另一邊 */
export const heightAway = (above: boolean) => (above ? -22 : 23);

/** 這一塊歸平面用（px）：桌機在左邊那張圖和按鈕之間；手機在橫軸下面，點拖到底的時候還要讓開它的數字 */
export function room(p: Plot, dots: readonly Pt[]): Box {
  if (!small(p)) return [p.px([3.95, 0])[0], 14, p.w - p.covered - 8, p.h - 64];
  const rod: Rod = { x: SHORT, y: best(dots, SHORT), v: [0, 0] };
  const under = dots.filter(([x, y]) => y < heightAt(rod, x)).map((d) => p.px(d)[1] + heightAway(false) + 12);
  return [6, Math.max(p.oy + 5, ...under), p.w - 6, p.h - 6];
}

/**
 * 平面該放哪、畫多大。放得下就待在平常的地方；懸空的點拉遠了，先挪開，挪不動才縮小。
 * 只看點、不看鉛筆現在扳成怎樣，不然拖著影子的時候整張圖會在手底下跑。
 */
export function frame(p: Plot, home: Pick<Camera, 'at' | 'scale'>, cam: Camera, dots: readonly Pt[]): Pick<Camera, 'at' | 'scale'> {
  const [left, top, right, bottom] = room(p, dots);
  const flat: Camera = { ...cam, at: [0, 0], scale: 1 };
  /** 縮放前的位置（px），和它左、上、右、下各要留多少 */
  const things: { v: Pt; pad: Box }[] = [];
  const add = (q: Vec3, ...pad: [number, number, number, number]) => {
    const [x, y] = see(flat, q);
    things.push({ v: [x * p.ux, -y * p.uy], pad });
  };
  const edges = edgesNow(dots, { x: SHORT, y: best(dots, SHORT), v: [0, 0] });
  for (const c of cornersOf(edges)) add(c, 3, 3, 3, 11);
  for (const c of handleArc(edges, 4)) add(c, 4, 4, 4, 4);
  const pin = dots.map((d) => d[1]) as unknown as Vec3;
  const word = small(p) ? 32 : 42;
  add(pin, 14, dot3(pin, UP) >= 0 ? word : 12, 14, dot3(pin, UP) < 0 ? word : 12);

  const fit = (i: 0 | 1, lo: number, hi: number) => {
    let s = Infinity;
    for (const a of things) for (const b of things) if (b.v[i] > a.v[i]) s = Math.min(s, (hi - lo - a.pad[i] - b.pad[i + 2]) / (b.v[i] - a.v[i]));
    return s;
  };
  const scale = Math.min(home.scale, fit(0, left, right), fit(1, top, bottom));
  const put = (i: 0 | 1, want: number, lo: number, hi: number) =>
    clamp(want, Math.max(...things.map(({ v, pad }) => lo + pad[i] - v[i] * scale)), Math.min(...things.map(({ v, pad }) => hi - pad[i + 2] - v[i] * scale)));
  const [x, h] = p.px(home.at);
  return { scale, at: p.inv([put(0, x, left, right), put(1, h, top, bottom)]) };
}

/* ------------------------------------------------ 字寫在哪裡 */

export const list = (q: Vec3) => `(${q.map((v) => num(v, 1)).join(', ')})`;
/** 橡皮筋短到幾 px 就不寫圈號了：整條都被點蓋住，寫了也不知道在說誰 */
export const TINY = 6;

export interface SpaceWords {
  y: Spot;
  q: Spot;
  /** ①②③；沒有地方寫就是 null */
  legs: (Spot | null)[];
}
/** 上一格畫面各挑了第幾個位置，拖著的時候字才不會跳來跳去。-1 是還沒寫 */
export interface Keep {
  y: number;
  q: number;
  legs: number[];
}
export const freshKeep = (): Keep => ({ y: -1, q: -1, legs: [-1, -1, -1] });

export interface SpaceScene {
  /** 懸空的點、平面上的點（px） */
  y: Pt;
  q: Pt;
  /** 三條橡皮筋各從哪到哪（px） */
  legs: readonly (readonly [Pt, Pt])[];
  /** 兩個點的座標，照要寫的樣子 */
  text: readonly [y: string, q: string];
  /** 平面上的點底下的黃色圓底多大 */
  grab: number;
  /** 其他已經被佔掉的地方：按鈕、左邊那張圖、把手 */
  taken: readonly Block[];
}

export function spaceWords(p: Plot, s: SpaceScene, keep: Keep): SpaceWords {
  const little = small(p);
  const size = little ? 16 : 21;
  const pinR = little ? 8 : 10;
  const page: Box = little ? [5, p.oy + 3, p.w - 5, p.h - 5] : [p.px([3.92, 0])[0], 8, p.w - p.covered - 6, p.h - 5];
  const [pin, foot] = [around(s.y, pinR + 1), around(s.q, Math.max(s.grab, 9))];
  const blocks: Block[] = [...s.taken, { box: pin, cost: NEVER }, { box: foot, cost: NEVER }, ...strip(s.y, s.q, WORDS), ...s.legs.flatMap(([a, b]) => strip(a, b, 3))];

  // 兩個座標各自往外寫：上面那個點寫在上面，下面那個寫在下面
  const high = size * 1.1;
  const coordinate = (text: string, [x, y]: Pt, other: Pt, r: number, stay: number): Spot => {
    const wide = width(text, size) + 4;
    const far = Math.min(Math.abs(y - other[1]) / 20, 1) * 9;
    const [up, down] = y <= other[1] ? [0, far] : [far, 0];
    const wants: Want[] = [];
    for (const [i, off] of [r + high / 2 + 3, r + high / 2 + 13, r + high * 1.5 + 6].entries())
      for (const slide of [0, 0.25, -0.25, 0.5, -0.5])
        for (const [sign, cost] of [[-1, up], [1, down]] as const) wants.push({ x: x + slide * wide, y: y + sign * off, align: 'center', cost: cost + i * 4 + Math.abs(slide) * 5 });
    for (const lift of [0, -0.7, 0.7]) wants.push({ x: x + r + 7, y: y + lift * high, cost: 5 + Math.abs(lift) * 2 }, { x: x - r - 7, y: y + lift * high, align: 'right', cost: 6 + Math.abs(lift) * 2 });
    return pick(blocks, page, wide, high, wants, stay);
  };
  const y = coordinate(s.text[0], s.y, s.q, pinR, keep.y);
  blocks.push({ box: y.box, cost: NEVER });
  const q = coordinate(s.text[1], s.q, s.y, little ? 14 : 17, keep.q);
  blocks.push({ box: q.box, cost: NEVER });

  // 圈號寫在自己那條的旁邊，朝外，不要壓到中間那條
  const tag = little ? 17 : 21;
  const legs: (Spot | null)[] = [null, null, null];
  const long = ([a, b]: readonly [Pt, Pt]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  // 短的先挑：長的旁邊到處都是空位
  for (const i of [0, 1, 2].sort((i, j) => long(s.legs[i]) - long(s.legs[j]))) {
    const [a, b] = s.legs[i];
    if (long([a, b]) < TINY) continue;
    const out = (a[0] + b[0]) / 2 < (s.y[0] + s.q[0]) / 2 ? -1 : 1;
    const wants: Want[] = [];
    for (const [n, far] of [0.8, 1.1, 1.45, 1.9].entries())
      for (const t of [0.5, 0.3, 0.7, 0.1, 0.9])
        for (let k = 0; k < 12; k++) {
          const turn = (k * Math.PI) / 6;
          const [x, y] = [a[0] + (b[0] - a[0]) * t + out * Math.cos(turn) * far * tag, a[1] + (b[1] - a[1]) * t + Math.sin(turn) * far * tag];
          wants.push({ x, y, align: 'center', cost: n * 4 + Math.abs(t - 0.5) * 8 + (1 - Math.cos(turn)) * 2 });
        }
    const spot = pick(blocks, page, tag, tag, wants, keep.legs[i]);
    if (!spot.clear) continue;
    blocks.push({ box: spot.box, cost: NEVER });
    legs[i] = spot;
  }
  return { y, q, legs };
}

/** 左邊那張圖（手機是上面那張）伸過來的部分：點、點旁邊的數字、鉛筆 */
export function chartBlocks(p: Plot, dots: readonly Pt[], rod: Rod): Block[] {
  const [x0, x1] = rod.x;
  return [
    ...dots.flatMap((d): Block[] => {
      const [x, y] = p.px(d);
      return [{ box: around([x, y], 11), cost: NEVER }, { box: around([x, y + heightAway(d[1] >= heightAt(rod, d[0]))], 16, 11), cost: NEVER }];
    }),
    ...strip(p.px([x0, rod.y[0]]), p.px([x1, rod.y[1]]), WORDS),
  ];
}

/** 右前角的弧形把手 */
export function handleBlocks(p: Plot, cam: Camera, edges: Edges): Block[] {
  const arc = handleArc(edges, 4).map((q) => p.px(see(cam, q)));
  return arc.slice(1).flatMap((b, i) => strip(arc[i], b, WORDS));
}
