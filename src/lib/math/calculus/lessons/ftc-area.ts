/** 第 4 課第二幕：六個函數和它們的反導數。面積＝兩次水位相減 */
import { bellArea } from './riemann-race';

export interface Pair {
  f: (x: number) => number;
  /** 任一個反導數，+C 由畫面上的手決定 */
  F: (x: number) => number;
  x: readonly [number, number];
  /** 夾子一開始夾在哪 */
  a: number;
  b: number;
  tex: string;
  /** 空的就是寫不出來 */
  answer: string;
  remark: string;
}

export const PAIRS: Pair[] = [
  { f: (x) => x * x, F: (x) => x ** 3 / 3, x: [-2, 2], a: 0, b: 2, tex: 'x^2', answer: String.raw`\tfrac{x^3}{3}`, remark: '上一課剪了好幾百張色紙的那塊，這裡減一次：8/3 − 0。' },
  { f: (x) => x ** 3 - x, F: (x) => x ** 4 / 4 - x ** 2 / 2, x: [-1.7, 1.7], a: -1, b: 1, tex: 'x^3-x', answer: String.raw`\tfrac{x^4}{4}-\tfrac{x^2}{2}`, remark: '從 −1 到 1，一塊在上、一塊在下，剛好抵銷。水位繞了一圈回到原地，相減是 0。' },
  { f: Math.sin, F: (x) => -Math.cos(x), x: [-0.5, 6.8], a: 0, b: Math.PI, tex: String.raw`\sin x`, answer: String.raw`-\cos x`, remark: '一個拱門底下剛好是 2，不是 1.99，也沒有 π。把 b 再推到 2π 看看。' },
  { f: Math.cos, F: Math.sin, x: [-2, 5.2], a: 0, b: Math.PI / 2, tex: String.raw`\cos x`, answer: String.raw`\sin x`, remark: '上面從正的變成負的，下面就是山頂；從負的變成正的，就是谷底。放水放到一半改成開水，水位當然從那裡回升。' },
  { f: Math.exp, F: Math.exp, x: [-2.2, 1.5], a: 0, b: 1, tex: 'e^x', answer: 'e^x', remark: '下面和上面是同一條線。水越多開越大，開越大水越多。' },
  { f: (x) => Math.exp(-x * x), F: bellArea, x: [-3, 3], a: -1, b: 1, tex: 'e^{-x^2}', answer: '', remark: '下面那條線明明在，可是用加減乘除、次方、三角、指數怎麼拼都寫不出它的式子。這種就乖乖回去剪色紙。' },
];

/** 從 a 走到 b 塗到的面積（往回走是負的） */
export const swept = (p: Pair, a: number, b: number): number => p.F(b) - p.F(a);
