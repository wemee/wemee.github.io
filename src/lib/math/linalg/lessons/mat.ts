/**
 * 2×2 矩陣，用「兩欄」存：第一欄是 î 停在哪裡，第二欄是 ĵ 停在哪裡。
 * 這兩課要講的就是這件事，所以程式也照這樣寫。向量是直的，寫在矩陣右邊。
 */
import type { Pt } from '../../paper/pen';

export type Mat = readonly [Pt, Pt];

export const I: Mat = [[1, 0], [0, 1]];
/** M·v ＝ x 步 î ＋ y 步 ĵ */
export const act = ([i, j]: Mat, [x, y]: Pt): Pt => [i[0] * x + j[0] * y, i[1] * x + j[1] * y];
/** A·B：先做 B 再做 A。B 的兩枝箭頭再被 A 搬一次 */
export const after = (a: Mat, b: Mat): Mat => [act(a, b[0]), act(a, b[1])];
export const det = ([i, j]: Mat): number => i[0] * j[1] - i[1] * j[0];
/** 反矩陣。壓扁了就沒有 */
export function undo(m: Mat): Mat | null {
  const d = det(m);
  if (Math.abs(d) < 1e-9) return null;
  const [[a, c], [b, e]] = m;
  return [[e / d, -c / d], [-b / d, a / d]];
}
export const mix = (a: Mat, b: Mat, k: number): Mat =>
  a.map((v, n) => v.map((x, l) => x + (b[n][l] - x) * k)) as unknown as Mat;
/** 兩個矩陣差最多的那一格差多少 */
export const gap = (a: Mat, b: Mat): number => Math.max(...a.flatMap((v, n) => v.map((x, l) => Math.abs(x - b[n][l]))));
export const same = (a: Mat, b: Mat, eps = 1e-6): boolean => gap(a, b) < eps;
