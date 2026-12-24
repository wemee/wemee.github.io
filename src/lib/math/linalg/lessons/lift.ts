/**
 * 第二幕：平移怎麼變成矩陣。把紙抬到高度 1，下面墊一疊紙，再把最上面那張往旁邊推，
 * 整疊歪成 3×3 的矩陣；從正上方看下去，只看到紙平平地搬走了。純計算，畫法在 liftDraw.ts。
 */
import type { Pt } from '../../paper/pen';

export type Pt3 = readonly [number, number, number];

/** 三枝箭頭的落點各是一欄。推的是第三枝，所以只有第三欄會變 */
export type Mat3 = readonly [Pt3, Pt3, Pt3];
export const push = ([x, y]: Pt): Mat3 => [[1, 0, 0], [0, 1, 0], [x, y, 1]];
export const act3 = ([i, j, k]: Mat3, [x, y, z]: Pt3): Pt3 =>
  [0, 1, 2].map((n) => i[n] * x + j[n] * y + k[n] * z) as unknown as Pt3;

/** 鏡頭：0 是正上方，1 是斜著看。中間就是眼睛走下來的過程 */
const SIDE = { rise: 0.52, turn: 0.42 };
export function camera(k: number) {
  const rise = Math.PI / 2 + (SIDE.rise - Math.PI / 2) * k;
  const turn = SIDE.turn * k;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [up, flat] = [Math.cos(rise), Math.sin(rise)];
  return {
    /** 空間 → 紙面（平行投影，直線還是直線） */
    see: ([x, y, z]: Pt3): Pt => [x * c - y * s, (x * s + y * c) * flat + z * up],
    /** 紙面上的一點，在高度 z 的那一層是哪裡 */
    pick: ([u, v]: Pt, z: number): Pt => {
      const w = (v - z * up) / flat;
      return [u * c + w * s, w * c - u * s];
    },
  };
}

/** 紅框在哪裡 */
export const FRAME: Pt = [1.25, -0.75];
export const LIMIT: Pt = [1.7, 1.1];
