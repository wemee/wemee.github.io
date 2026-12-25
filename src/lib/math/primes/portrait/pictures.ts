/** 一進來就掛在畫架上的那張，還有把一個字變成點陣 */
import { SIDE } from './number';

/** 路燈底下站著戴帽子的小人。右下角是暗的，才有機會只改一格；燈下的光點挑過位置，這張有 10 種改一格就中的改法 */
export const FIRST: boolean[] = [...`
....................
..#######...........
..#....###..........
..#...#####.........
..#...#####.........
..#....###....####..
..#..........######.
..#....#...########.
..#.................
..#..#.#.#...#####..
..#..........#####..
..#...........###...
..#........########.
..#.......#########.
..#.......#.#####.#.
..#.......#.#####.#.
..#.........##.##...
..#.........##.##...
.####......###.###..
....................`.replace(/\n/g, '')].map((c) => c === '#');

/**
 * 把一塊大的字縮成 20 × 20。alpha 是 size × size 的墨水濃淡（0～255），字先照自己的框放到最大。
 * 一格裡墨水夠多才算亮。筆畫細的字整張都淡，所以門檻跟著最濃的那格走。
 */
export function stencil(alpha: Uint8Array | Uint8ClampedArray, size: number): boolean[] {
  let left = size, right = -1, up = size, down = -1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (alpha[y * size + x]! > 60) {
    left = Math.min(left, x); right = Math.max(right, x); up = Math.min(up, y); down = Math.max(down, y);
  }
  if (right < 0) return Array<boolean>(SIDE * SIDE).fill(false);
  // 四邊留一格暗的，右下角才不會剛好是亮的
  const inner = SIDE - 2, one = Math.max(right - left + 1, down - up + 1) / inner;
  const x0 = (left + right + 1) / 2 - (SIDE / 2) * one, y0 = (up + down + 1) / 2 - (SIDE / 2) * one;
  const ink = Array.from({ length: SIDE * SIDE }, (_, i) => {
    const fx = x0 + (i % SIDE) * one, fy = y0 + Math.floor(i / SIDE) * one;
    let sum = 0, n = 0;
    for (let y = Math.max(0, Math.floor(fy)); y < Math.min(size, fy + one); y++) for (let x = Math.max(0, Math.floor(fx)); x < Math.min(size, fx + one); x++) { sum += alpha[y * size + x]!; n++; }
    return n ? sum / n : 0;
  });
  const most = Math.max(...ink), cut = (t: number) => ink.map((v) => v > most * t);
  const fair = cut(0.45);
  // 筆畫很多的字會糊成一團，門檻拉高一點
  return fair.filter(Boolean).length > 165 ? cut(0.6) : fair;
}

/** 一個字、一個字母或一個符號的點陣，用路牌上那套圓體 */
export async function letter(word: string): Promise<boolean[]> {
  const size = 320, font = '240px Huninn';
  await document.fonts.load(font, word).catch(() => []); // 載不到就用系統字
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.font = `${font}, "PingFang TC", "Microsoft JhengHei", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(word, size / 2, size / 2);
  const { data } = g.getImageData(0, 0, size, size);
  return stencil(Uint8Array.from({ length: size * size }, (_, i) => data[i * 4 + 3]!), size);
}
