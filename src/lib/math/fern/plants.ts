/** 四株現成的。係數是調出來的，好看的條件是：四個框加起來剛好鋪滿整株，不要疊太多，也不要留太大的洞 */
import { extent, roomy, type Affine, type Plant } from './ifs';
import type { Rgb } from './ink';
import type { Pt } from '../paper/pen';

export interface Kind extends Plant {
  id: string;
  name: string;
  colors: readonly Rgb[];
}

const kind = (id: string, name: string, maps: readonly Affine[], root: Pt, colors: readonly Rgb[]): Kind =>
  ({ id, name, maps, root, box: roomy(extent(maps)), colors });

const rad = (deg: number) => (deg * Math.PI) / 180;
/** 轉 deg 度、放大 s 倍，把 from 送到 to */
export const turn = (s: number, deg: number, to: Pt, from: Pt = [0, 0], flip = 1): Affine => {
  const [c, n] = [s * Math.cos(rad(deg)), s * Math.sin(rad(deg))];
  const [a, b, d, e] = [c * flip, -n, n * flip, c];
  return [a, b, d, e, to[0] - a * from[0] - b * from[1], to[1] - d * from[0] - e * from[1]];
};

/** 整株放大：矩陣不變，平移跟著放大。四株差不多大，互相變的時候鏡頭才不用衝來衝去 */
const grow = (by: number, maps: readonly Affine[]): Affine[] => maps.map(([a, b, c, d, e, f]) => [a, b, c, d, e * by, f * by]);

/** Barnsley 的蕨，《Fractals Everywhere》表 III.3 的原版數字，不要改 */
export const FERN = kind('fern', '蕨', [
  [0, 0, 0, 0.16, 0, 0],
  [0.85, 0.04, -0.04, 0.85, 0, 1.6],
  [0.2, -0.26, 0.23, 0.22, 0, 1.6],
  [-0.15, 0.28, 0.26, 0.24, 0, 0.44],
], [0, 0], [[31, 58, 110], [31, 110, 84], [96, 142, 58]]);

/** 樹幹是整棵樹壓扁的，三根樹枝各是一棵小的 */
export const TREE = kind('tree', '樹', grow(9, [
  [0.026, 0, 0, 0.41, 0, 0],
  turn(0.6, 8, [0, 0.36]),
  turn(0.5, 48, [0, 0.26]),
  turn(0.6, -28, [0, 0.36]),
]), [0, 0], [[31, 58, 110], [150, 52, 66], [226, 72, 40]]);

/** 大框每次轉 14 度、縮一點，三個小框就被甩成三條手臂 */
export const WHIRL = kind('whirl', '漩渦', grow(4, [
  turn(0.18, 0, [1, 0]),
  turn(0.93, 14, [0, 0]),
  turn(0.18, 120, [-0.5, Math.sqrt(0.75)]),
  turn(0.18, 240, [-0.5, -Math.sqrt(0.75)]),
]), [0, 0], [[31, 58, 110], [34, 92, 120], [31, 122, 100]]);

/** 三個小框站成三角形，大框轉 60 度，三個角就變六個角 */
export const FLAKE = kind('flake', '雪花', grow(3, [
  turn(0.285, 0, [0, 1]),
  turn(0.72, 60, [0, 0]),
  turn(0.285, 0, [-Math.sqrt(0.75), -0.5]),
  turn(0.285, 0, [Math.sqrt(0.75), -0.5]),
]), [0, 0], [[31, 58, 110], [58, 98, 160], [110, 146, 196]]);

export const KINDS: readonly Kind[] = [FERN, TREE, WHIRL, FLAKE];
