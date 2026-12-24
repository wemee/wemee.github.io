/** 第 3 課第二幕的數學：六個函數、四種量法，每對半剪一次對到小數第幾位 */
export type Rule = 'left' | 'mid' | 'right' | 'simpson';
export const RULES: Rule[] = ['left', 'mid', 'right', 'simpson'];

export interface Track {
  f: (x: number) => number;
  a: number;
  b: number;
  /** 真正的積分，用反導數算出來的 */
  truth: number;
  /** 題目與答案的 TeX */
  tex: string;
  answer: string;
  /** 跑完之後老師說的話 */
  remark: string;
}

/** √π·erf(3)：鐘形曲線沒有寫得出來的反導數，用級數算 */
export function bellArea(x: number): number {
  let term = x;
  let sum = x;
  for (let n = 1; n < 200 && Math.abs(term) > 1e-18; n++) {
    term *= -(x * x) / n;
    sum += term / (2 * n + 1);
  }
  return sum;
}

export const TRACKS: Track[] = [
  { f: (x) => x * x, a: 0, b: 2, truth: 8 / 3, tex: String.raw`\int_0^2 x^2\,dx`, answer: String.raw`\tfrac{8}{3}`, remark: '中間的每一步都是左右兩邊的兩倍長。辛普森一步就到：三次以內的函數，它一點誤差都沒有。' },
  { f: (x) => Math.exp(x), a: 0, b: 1, truth: Math.E - 1, tex: String.raw`\int_0^1 e^x\,dx`, answer: 'e-1', remark: '一路往上爬的函數，釘在左邊永遠貼不夠，釘在右邊永遠貼太多。' },
  { f: Math.cos, a: 0, b: Math.PI / 2, truth: 1, tex: String.raw`\int_0^{\pi/2}\cos x\,dx`, answer: '1', remark: '一路往下走就反過來：左邊貼太多，右邊貼不夠。差多少倒是跟剛剛一樣慢慢減。' },
  { f: Math.sin, a: 0, b: Math.PI, truth: 2, tex: String.raw`\int_0^\pi \sin x\,dx`, answer: '2', remark: '這次左右兩邊跟中間跑得一樣快。頭尾一樣高的時候，上坡少貼的和下坡多貼的剛好抵銷。' },
  { f: (x) => x ** 3 - x, a: 0, b: 2, truth: 2, tex: String.raw`\int_0^2 (x^3-x)\,dx`, answer: '2', remark: '前半段在水面下，那一塊算負的。加起來的 2，是上面減掉下面。' },
  { f: (x) => Math.exp(-x * x), a: -3, b: 3, truth: 2 * bellArea(3), tex: String.raw`\int_{-3}^3 e^{-x^2}dx`, answer: String.raw`\approx 1.7724`, remark: '用飛的！兩頭又平又貼地的曲線，最笨的剪法也準得不得了。範圍拉到無限寬，面積是 √π。' },
];

export function estimate({ f, a, b }: Track, n: number, rule: Rule): number {
  const w = (b - a) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x = a + i * w;
    if (rule === 'left') sum += f(x);
    else if (rule === 'mid') sum += f(x + w / 2);
    else if (rule === 'right') sum += f(x + w);
    else sum += (f(x) + 4 * f(x + w / 2) + f(x + w)) / 6;
  }
  return sum * w;
}

/** 終點：對到小數第 6 位 */
export const GOAL = 6;
export const START = -1;

/** 誤差 0.01 就是「對到小數第 2 位」。誤差是 0（或只剩浮點雜訊）就直接到終點 */
export function digits(error: number): number {
  const d = -Math.log10(Math.max(Math.abs(error), 1e-12));
  return Math.min(Math.max(d, START), GOAL + 0.35);
}

/** 對半剪 0、1、2…次之後，每個人跑到哪裡 */
export const places = (t: Track, rule: Rule, hops: number): number[] => Array.from({ length: hops + 1 }, (_, k) => digits(estimate(t, 2 ** k, rule) - t.truth));
