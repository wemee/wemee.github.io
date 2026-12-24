/**
 * 一條會重複的波＝16 枝鉛筆：第 n 枝在一圈裡抖 n 次，amp 是多長，phase 是從哪裡開始抖。
 *   y(θ) = Σ amp[n−1] · sin(nθ + phase[n−1])
 * 這裡只有數學，不碰畫面和聲音。
 */

/** 幾枝鉛筆。16 枝 × 最高的琴鍵（1175 Hz）還在取樣率的一半以下，不會折回來變成走音的假頻率 */
export const COUNT = 16;
const TAU = 2 * Math.PI;

export interface Recipe {
  amp: number[];
  phase: number[];
}

const each = (fn: (n: number) => number) => Array.from({ length: COUNT }, (_, i) => fn(i + 1));
export const recipe = (amp: (n: number) => number, phase: (n: number) => number = () => 0): Recipe => ({ amp: each(amp), phase: each(phase) });
export const copy = (r: Recipe): Recipe => ({ amp: [...r.amp], phase: [...r.phase] });

export const valueAt = (r: Recipe, theta: number): number => r.amp.reduce((s, a, i) => (a ? s + a * Math.sin((i + 1) * theta + r.phase[i]) : s), 0);

/** 一圈的樣子，等距取 size 點 */
export function cycle(r: Recipe, size: number, out = new Float32Array(size)): Float32Array {
  out.fill(0);
  r.amp.forEach((a, i) => {
    if (a) addSine(out, i + 1, a * Math.cos(r.phase[i]), a * Math.sin(r.phase[i]));
  });
  return out;
}

/** out += b·sin(nθ) + c·cos(nθ)。用旋轉遞推，每一幀重算整張波表也不痛 */
export function addSine(out: Float32Array, n: number, b: number, c: number): void {
  const step = (TAU * n) / out.length;
  const [cos, sin] = [Math.cos(step), Math.sin(step)];
  let [s, k] = [0, 1];
  for (let i = 0; i < out.length; i++) {
    out[i] += b * s + c * k;
    [s, k] = [s * cos + k * sin, k * cos - s * sin];
  }
}

/** 手畫的一圈 → 配方。dc 是整條線的平均高度：喇叭只管起伏，不管它畫得高還是低 */
export function analyse(samples: ArrayLike<number>): { recipe: Recipe; dc: number } {
  const size = samples.length;
  let dc = 0;
  for (let i = 0; i < size; i++) dc += samples[i] / size;
  const [amp, phase]: [number[], number[]] = [[], []];
  for (let n = 1; n <= COUNT; n++) {
    let [b, c] = [0, 0];
    for (let i = 0; i < size; i++) {
      b += samples[i] * Math.sin((TAU * n * i) / size);
      c += samples[i] * Math.cos((TAU * n * i) / size);
    }
    amp.push((2 / size) * Math.hypot(b, c));
    phase.push(Math.atan2(c, b));
  }
  return { recipe: { amp, phase }, dc };
}

export const peak = (samples: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < samples.length; i++) m = Math.max(m, Math.abs(samples[i]));
  return m;
};

/** 比最長的那枝短這麼多，就當作沒拉 */
const FAINT = 0.03;
/** 真的有在出力的鉛筆，1 起算 */
export function active(r: Recipe): number[] {
  const floor = Math.max(...r.amp) * FAINT;
  return r.amp.flatMap((a, i) => (a > floor && a > 0.004 ? [i + 1] : []));
}

/** 每一枝都從零出發。搖過、手畫的通常不是 */
export const aligned = (r: Recipe): boolean => active(r).every((n) => Math.cos(r.phase[n - 1]) > 0.999);
export const align = (r: Recipe): Recipe => recipe((n) => r.amp[n - 1]);

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** 原本的一格裡，其實重複了幾次。只剩偶數枝就是 2，音高跳高八度 */
export const repeats = (r: Recipe): number => active(r).reduce(gcd, 0) || 1;

/** 轉到最對齊的位置之後，和方波有多像。1 是一模一樣；16 枝最多到 0.987 */
export function squareness(r: Recipe): number {
  const size = Math.hypot(...r.amp);
  if (size < 0.01) return 0;
  let best = 0;
  for (let k = 0; k < 720; k++) {
    let sum = 0;
    for (let n = 1; n <= COUNT; n += 2) sum += (r.amp[n - 1] * Math.cos(r.phase[n - 1] - (n * TAU * k) / 720)) / n;
    best = Math.max(best, sum);
  }
  // 方波的配方是 4/(πn)，n 只有奇數；整條的長度是 √2
  return ((best / size) * 4) / Math.PI / Math.SQRT2;
}
/** 1、3、5、7 照比例拉到就過（0.974），少了 7 不行（0.966） */
export const SQUARE = 0.969;

/** 耳朵聽起來有多大聲。高的泛音比低音刺耳得多，權重是 A 加權在 262 Hz 附近的粗略形狀 */
const loudness = (r: Recipe) => Math.sqrt(r.amp.reduce((s, a, i) => s + a * a * (8 - 7 / (i + 1)), 0));
/** 乘上這個再送去喇叭：鉛筆越多還是越大聲一點，但 16 枝全拉也不會爆 */
export const gain = (r: Recipe): number => 1 / (0.6 + loudness(r));

/* ------------------------------------------------ 拉鉛筆 */

/** 把第 n 枝拉到多長。縮到底附近就當作收好了，不留一點點看不見的 */
export function pulled(r: Recipe, n: number, to: number): Recipe {
  const amp = [...r.amp];
  amp[n - 1] = to < 0.035 ? 0 : Math.min(to, 1);
  return { amp, phase: r.phase };
}
/** 只留前 keep 枝，後面的收進紙袋 */
export const tucked = (r: Recipe, keep: number): Recipe => ({ amp: r.amp.map((a, i) => (i < keep ? a : 0)), phase: r.phase });

/* ------------------------------------------------ 聽寫 */

/** 開 0.6 次方之後比，短的鉛筆才不會被忽略（耳朵也不會忽略它） */
const heard = (r: Recipe): number[] => {
  const v = r.amp.map((a) => a ** 0.6);
  const size = Math.hypot(...v) || 1;
  return v.map((x) => x / size);
};
/** 兩個聲音有多像，0～100。只看長短，不看相位，也不管大小聲 */
export function score(mine: Recipe, theirs: Recipe): number {
  const [a, b] = [heard(mine), heard(theirs)];
  const off = Math.hypot(...a.map((x, i) => x - b[i]));
  return Math.round(100 * Math.max(0, 1 - off * 0.72));
}
/** 差最多的是第幾枝；too 是太長還是太短 */
export function worst(mine: Recipe, theirs: Recipe): { n: number; too: '長' | '短' } {
  const [a, b] = [heard(mine), heard(theirs)];
  const diff = a.map((x, i) => x - b[i]);
  const i = diff.reduce((m, d, k) => (Math.abs(d) > Math.abs(diff[m]) ? k : m), 0);
  return { n: i + 1, too: diff[i] > 0 ? '長' : '短' };
}
/** 題目：只動前 6 枝，每枝不是全長、一半，就是沒有 */
export const DICTATION: number[][] = [
  [1, 0, 1, 0, 0.5, 0],
  [1, 1, 0, 0.5, 0, 0],
  [1, 0, 0, 0, 1, 0],
  [1, 0.5, 0, 0, 0, 1],
  [1, 0, 0.5, 0, 0, 0.5],
  [1, 0, 0, 1, 0, 0.5],
  [1, 1, 1, 0, 0, 0],
];
export const PASS = 90;
/** 老師只用前幾枝。聽題目、交卷的時候，後面的都先收起來 */
export const SHORT = 6;

/** 相位全部打亂，長短不動。第 1 枝留在原地，才看得出變的是形狀，不是整條平移 */
export function shaken(r: Recipe, random: () => number = Math.random): Recipe {
  const old = cycle(r, 128);
  let best = copy(r);
  let most = -1;
  // 隨機一次有時候剛好長得差不多，多丟幾次挑變最多的
  for (let k = 0; k < 12; k++) {
    const next = { amp: [...r.amp], phase: r.phase.map((p, i) => (i ? random() * TAU - Math.PI : p)) };
    const diff = cycle(next, 128).reduce((s, v, i) => s + (v - old[i]) ** 2, 0);
    if (diff > most) [best, most] = [next, diff];
  }
  return best;
}

/** 從 a 走到 b，相位走近的那一邊 */
export function blend(a: Recipe, b: Recipe, k: number): Recipe {
  return {
    amp: a.amp.map((v, i) => v + (b.amp[i] - v) * k),
    phase: a.phase.map((p, i) => {
      // 沒出力的鉛筆從哪裡開始都一樣，直接站到對方的位置，拉出來才不會繞一圈
      if (a.amp[i] < 0.004) return b.phase[i];
      const d = ((((b.phase[i] - p) % TAU) + 3 * Math.PI) % TAU) - Math.PI;
      return p + d * k;
    }),
  };
}

/* ------------------------------------------------ 抄來的配方 */

/** 嘴巴的兩個共鳴峰（Hz、寬度），決定唱的是哪個母音；聲帶的泛音大約照 1/n 變小 */
const vowel = (formants: [number, number][]) => {
  const raw = each((n) => formants.reduce((g, [f, w]) => g / Math.hypot(1 - ((n * 261.63) / f) ** 2, (n * 261.63 * w) / f ** 2), 1 / n));
  const top = Math.max(...raw);
  return recipe((n) => raw[n - 1] / top);
};

export interface Card {
  name: string;
  /** 按下去之後紅筆寫的一句 */
  say: string;
  recipe: Recipe;
}
export const CARDS: Card[] = [
  { name: '笛子', say: '幾乎只有第 1 枝，所以很乾淨。', recipe: recipe((n) => [1, 0.22, 0.09, 0.03][n - 1] ?? 0) },
  { name: '單簧管', say: '低音的單簧管幾乎只有奇數枝，聽起來空空的。', recipe: recipe((n) => [1, 0.04, 0.72, 0.06, 0.42, 0.1, 0.2, 0.1, 0.12, 0.05, 0.06][n - 1] ?? 0) },
  { name: '小提琴', say: '每一枝都有份，弓毛鋸出來的差不多就是鋸齒。', recipe: recipe((n) => [1, 0.62, 0.52, 0.34, 0.42, 0.2, 0.17, 0.2, 0.1, 0.08, 0.07, 0.06, 0.04, 0.04, 0.03, 0.02][n - 1]) },
  { name: '方波', say: '只有奇數枝，第 n 枝是 1/n。', recipe: recipe((n) => (n % 2 ? 1 / n : 0)) },
  { name: '三角波', say: '也是奇數枝，可是矮得更快：1/n²。', recipe: recipe((n) => (n % 2 ? 1 / n ** 2 : 0), (n) => (n % 4 === 3 ? Math.PI : 0)) },
  { name: '鋸齒波', say: '一枝都不少，第 n 枝是 1/n。', recipe: recipe((n) => 1 / n) },
  { name: '啊', say: '第 3、4 枝那邊鼓起來，嘴巴就張開了。', recipe: vowel([[850, 110], [1220, 120], [2810, 180]]) },
  { name: '喔', say: '山頭往左搬一點，嘴巴就圓了。', recipe: vowel([[560, 90], [900, 110], [2700, 180]]) },
  { name: '咿', say: '第 1 枝最長，遠遠那邊還有一小撮。', recipe: vowel([[330, 70], [2790, 120], [3310, 160]]) },
];

/* ------------------------------------------------ 寄給朋友 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** 每枝兩個字：長短、從哪裡開始，各 64 格 */
export const encode = (r: Recipe): string =>
  r.amp.map((a, i) => ALPHABET[Math.round(Math.min(a, 1) ** 0.5 * 63)] + ALPHABET[Math.round((((r.phase[i] % TAU) + TAU) % TAU) / TAU * 64) % 64]).join('');
export function decode(text: string): Recipe | null {
  const at = [...text].map((c) => ALPHABET.indexOf(c));
  if (at.length !== COUNT * 2 || at.includes(-1)) return null;
  const r = recipe((n) => (at[n * 2 - 2] / 63) ** 2, (n) => (at[n * 2 - 1] / 64) * TAU);
  return active(r).length ? r : null;
}

/* ------------------------------------------------ 第二張紙：疊到很多枝 */

/** 前 terms 枝奇數鉛筆疊出來的方波，兩邊的平台在 ±1 */
export function squareSum(terms: number, theta: number): number {
  let s = 0;
  for (let i = 0; i < terms; i++) s += Math.sin((2 * i + 1) * theta) / (2 * i + 1);
  return (s * 4) / Math.PI;
}
/** 角上多出來的那一截，佔整個跳躍高度的比例。最高點剛好在 π/(2·terms) */
export const overshoot = (terms: number): number => (squareSum(terms, Math.PI / (2 * terms)) - 1) / 2;
