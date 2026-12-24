/**
 * 畫一座山，算「抓 n 個取平均」的分布。純邏輯，不碰畫面。
 *
 * 山是 0～10 之間 96 格的高度。n 個平均的分布不是模擬出來的，是用傅立葉算的：
 * 總和的頻譜＝單一個的頻譜自乘 n 次，所以手一邊畫，下面每一排都算得完。
 *
 * 畫面上看到的是「用大約 0.3 寬的格子去數」的樣子（INK 那麼寬的暈開）。山只有兩根針的時候，
 * 平均只可能是 n＋1 個值，不暈開的話永遠是一把梳子；中央極限定理講的是落在某個範圍的機率，不是每一根針。
 */
import type { Rng } from '@/lib/kit/rng';

export const BINS = 96;
/** 橫軸 0～10 */
export const WIDE = 10;
const CELL = WIDE / BINS;
/** 墨水暈開多寬（標準差，單位是格）。山很窄的時候跟著變窄，才不會把漏斗撐胖 */
const INK = 1.25;
const spread = (sd: number) => Math.min(INK, 0.35 * sd);

/** 每一格 0～1 的高度 */
export type Hill = Float64Array;
export const xOf = (bin: number) => (bin + 0.5) * CELL;

export const blank = (): Hill => new Float64Array(BINS);

/** 從 a 拖到 b：經過的格子改成新的高度。點一下是三格寬，不然只是一根看不到的針 */
export function strike(hill: Hill, [ax, ay]: readonly [number, number], [bx, by]: readonly [number, number]): void {
  const [i, j] = [ax / CELL - 0.5, bx / CELL - 0.5];
  const dab = i === j ? 1 : 0;
  const lo = Math.max(Math.round(Math.min(i, j)) - dab, 0);
  const hi = Math.min(Math.round(Math.max(i, j)) + dab, BINS - 1);
  for (let k = lo; k <= hi; k++) {
    const t = Math.abs(j - i) < 1e-6 ? 1 : Math.min(Math.max((k - i) / (j - i), 0), 1);
    const v = ay + (by - ay) * t;
    // 壓到底就是擦掉
    hill[k] = v < 0.02 ? 0 : Math.min(v, 1);
  }
}

export interface Facts {
  mass: number;
  /** 橫軸單位 */
  mean: number;
  sd: number;
}

export function facts(hill: Hill): Facts {
  let mass = 0;
  let m = 0;
  for (let i = 0; i < BINS; i++) {
    mass += hill[i];
    m += hill[i] * xOf(i);
  }
  if (mass < 1e-9) return { mass: 0, mean: WIDE / 2, sd: 0 };
  const mean = m / mass;
  let v = 0;
  for (let i = 0; i < BINS; i++) v += hill[i] * (xOf(i) - mean) ** 2;
  return { mass, mean, sd: Math.sqrt(v / mass) };
}

/** n 個平均的分布：在 lo、lo＋step、… 這些 x 上的密度 */
export interface Row {
  n: number;
  lo: number;
  step: number;
  density: Float64Array;
  peak: number;
  /** 和同樣平均、同樣胖瘦的鐘重疊多少，0～1 */
  bell: number;
  /** 畫出來有多寬（橫軸單位，含暈開） */
  sd: number;
}

export const gaussian = (x: number, mean: number, sd: number) => Math.exp(-0.5 * ((x - mean) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));

const SIZE = 4096;
/** 墨水暈出去的部分也要留位子，左右各幾格 */
const EDGE = 5;
/** 到這裡為止用 FFT 精確算；再大就只算中間那一段 */
const EXACT = Math.floor(SIZE / (BINS + 2 * EDGE));

/** 一座山各種 n 的平均。hill 空的時候回傳空陣列 */
export function average(hill: Hill, ns: readonly number[]): Row[] {
  const f = facts(hill);
  if (!f.mass) return [];
  const p = Float64Array.from(hill, (v) => v / f.mass);
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  re.set(p);
  fft(re, im, false);
  return ns.map((n) => (n === 1 ? single(p, f) : n <= EXACT ? exact(re, im, n, f) : wide(p, n, f)));
}

function single(p: Float64Array, f: Facts): Row {
  return finish({ n: 1, lo: xOf(0), step: CELL, density: p.map((v) => v / CELL), sd: Math.max(f.sd, CELL * 0.4) }, f.mean);
}

function exact(re: Float64Array, im: Float64Array, n: number, f: Facts): Row {
  const a = new Float64Array(SIZE);
  const b = new Float64Array(SIZE);
  const sdBins = f.sd / CELL / Math.sqrt(n);
  const h = spread(sdBins);
  for (let k = 0; k < SIZE; k++) {
    const w = (2 * Math.PI * (k <= SIZE / 2 ? k : k - SIZE)) / SIZE;
    const r = Math.hypot(re[k], im[k]) ** n * Math.exp(-0.5 * (h * n * w) ** 2);
    const t = Math.atan2(im[k], re[k]) * n;
    a[k] = r * Math.cos(t);
    b[k] = r * Math.sin(t);
  }
  fft(a, b, true);
  const step = CELL / n;
  const out = EDGE * n;
  const density = Float64Array.from({ length: n * (BINS - 1) + 1 + 2 * out }, (_, i) => Math.max(a[(i - out + SIZE) % SIZE], 0) / step);
  return finish({ n, lo: xOf(0) - EDGE * CELL, step, density, sd: Math.hypot(sdBins, h) * CELL }, f.mean);
}

/** n 很大的時候格子太多，改成在平均附近 ±6 個標準差直接反算 */
function wide(p: Float64Array, n: number, f: Facts): Row {
  const sd = f.sd / Math.sqrt(n) || 1e-6;
  const h = spread(sd / CELL) * CELL;
  const T = 13;
  const K = 160;
  const dt = T / K;
  const cr = new Float64Array(K + 1);
  const ci = new Float64Array(K + 1);
  for (let k = 0; k <= K; k++) {
    const w = (k * dt) / (sd * n);
    let [r, i] = [0, 0];
    for (let j = 0; j < BINS; j++) if (p[j]) {
      r += p[j] * Math.cos(w * (xOf(j) - f.mean));
      i += p[j] * Math.sin(w * (xOf(j) - f.mean));
    }
    const size = Math.hypot(r, i) ** n * Math.exp(-0.5 * ((h / sd) * k * dt) ** 2) * (k ? 1 : 0.5);
    const turn = Math.atan2(i, r) * n;
    cr[k] = size * Math.cos(turn);
    ci[k] = size * Math.sin(turn);
  }
  const Z = 240;
  const step = (12 * sd) / Z;
  const density = new Float64Array(Z + 1);
  for (let z = 0; z <= Z; z++) {
    const u = -6 + (12 * z) / Z;
    let s = 0;
    for (let k = 0; k <= K; k++) s += cr[k] * Math.cos(k * dt * u) + ci[k] * Math.sin(k * dt * u);
    density[z] = Math.max((s * dt) / (Math.PI * sd), 0);
  }
  return finish({ n, lo: f.mean - 6 * sd, step, density, sd: Math.hypot(sd, h) }, f.mean);
}

function finish(row: Omit<Row, 'peak' | 'bell'>, mean: number): Row {
  let peak = 0;
  let bell = 0;
  row.density.forEach((v, i) => {
    peak = Math.max(peak, v);
    bell += Math.min(v, gaussian(row.lo + i * row.step, mean, row.sd)) * row.step;
  });
  return { ...row, peak, bell: Math.min(bell, 1) };
}

/**
 * 像鐘幾 %，紙上寫的和挑戰判定用的都是這一個整數。無條件捨去：
 * 四捨五入的話，97.6% 會寫成 98%，紅筆卻說還不到 98%。
 */
export const percent = (bell: number): number => Math.floor(bell * 100);

export function densityAt(row: Row, x: number): number {
  const i = (x - row.lo) / row.step;
  const k = Math.floor(i);
  if (k < 0 || k >= row.density.length - 1) return 0;
  return row.density[k] + (row.density[k + 1] - row.density[k]) * (i - k);
}

/** 要抓幾個來平均才會有這麼像鐘。找到 2 的次方為止 */
export function needs(hill: Hill, bell: number, most = 2 ** 20): number {
  for (let n = 32; n <= most; n *= 2) if (average(hill, [n])[0]?.bell >= bell) return n;
  return most;
}

/** 1024、26 萬：再長就寫不進紙邊了 */
export const short = (n: number) => (n < 10000 ? String(n) : `${Math.round(n / 10000)} 萬`);

/** 從山裡抓一個 */
export function pick(hill: Hill, rng: Rng, mass = facts(hill).mass): number {
  let u = rng.next() * mass;
  for (let i = 0; i < BINS; i++) {
    u -= hill[i];
    if (u <= 0 && hill[i]) return xOf(i) + (rng.next() - 0.5) * CELL;
  }
  return WIDE / 2;
}

/** 柯西：看起來像鐘，尾巴卻長到沒有平均數。n 個平均的分布跟 1 個一模一樣 */
export const CAUCHY = { at: 5, half: 0.75 };
export const cauchy = (x: number) => CAUCHY.half / (Math.PI * ((x - CAUCHY.at) ** 2 + CAUCHY.half ** 2));
export const pickCauchy = (rng: Rng) => CAUCHY.at + CAUCHY.half * Math.tan(Math.PI * (rng.next() - 0.5));

/* ------------------------------------------------ 醜山 */

const ridge = (parts: readonly (readonly [at: number, wide: number, tall: number])[]): Hill => {
  const hill = blank();
  for (let i = 0; i < BINS; i++) for (const [at, wide, tall] of parts) {
    const d = Math.abs(xOf(i) - at) / wide;
    if (d < 1) hill[i] = Math.max(hill[i], tall * (1 - d ** 3));
  }
  return hill;
};
/** 幫你亂畫：都是普通的醜，32 個平均後一定像鐘（有測試） */
export const UGLY: Hill[] = [
  ridge([[0.9, 0.5, 0.95], [2.6, 0.35, 0.3], [4.4, 0.7, 0.12], [6.1, 0.3, 0.62], [8.7, 0.8, 0.85]]),
  ridge([[1.2, 0.9, 1], [2.3, 0.5, 0.45], [9, 0.55, 0.4]]),
  ridge([[0.7, 0.4, 0.5], [2.2, 0.4, 0.95], [3.7, 0.4, 0.2], [5.2, 0.4, 0.8], [6.7, 0.4, 0.35], [8.2, 0.4, 1], [9.4, 0.3, 0.6]]),
  ridge([[1.5, 1.1, 0.9], [8.5, 1.1, 0.9]]),
];

/** 這座山還有幾成是別人幫忙畫的（沒被改過的格子佔的面積，0～1）。挑戰只算自己畫的 */
export function borrowed(hill: Hill, given: Hill): number {
  let same = 0;
  let all = 0;
  hill.forEach((v, i) => {
    all += v;
    if (v === given[i]) same += v;
  });
  return all ? same / all : 0;
}

/* ------------------------------------------------ 第二幕：銅板 */

/** 一路丟下去的「正面比反面多幾個」，從 ahead 開始 */
export function toss(rng: Rng, ahead: number): number {
  return ahead + (rng.next() < 0.5 ? 1 : -1);
}

/** 每 5 次記一個點，畫得夠細了 */
export const BEAT = 5;
/** 5 個銅板的 32 種結果，各是多幾個正面 */
const FIVE = Array.from({ length: 32 }, (_, bits) => [0, 1, 2, 3, 4].reduce((s, k) => s + ((bits >> k) & 1 ? 1 : -1), 0));

/**
 * 很多個平行時空，都從 ahead 開始丟 steps 次。只留前 keep 條來畫，平均是全部的。
 * 一條的終點晃 √1000 ≈ 32 個，一千條平均還會晃 1 個，那就會看到「平均多 7 個」；一萬條才停得住（有測試）。
 */
export function worlds(rng: Rng, many: number, steps: number, ahead: number, keep: number): { lines: Int16Array[]; middle: Float64Array } {
  const dots = steps / BEAT;
  const middle = new Float64Array(dots + 1);
  const lines: Int16Array[] = [];
  for (let w = 0; w < many; w++) {
    const line = w < keep ? new Int16Array(dots + 1) : null;
    if (line) lines.push(line);
    let at = ahead;
    let bits = 0;
    for (let i = 0; i <= dots; i++) {
      middle[i] += at;
      if (line) line[i] = at;
      // 一個亂數有 32 個 0 和 1，夠丟 6 組
      if (i % 6 === 0) bits = Math.floor(rng.next() * 2 ** 32);
      at += FIVE[bits & 31];
      bits >>>= 5;
    }
  }
  return { lines, middle: middle.map((v) => v / many) };
}

/** 丟滿之後看停在哪再說話：一條線會停在哪全看運氣，常常真的跌破 0 */
export function ending(end: number): string {
  if (end <= 0) return `這次${end ? `跌破 0，變成少 ${-end} 個` : '剛好回到 0'}，看起來很像有人在補。其實是亂走剛好走到這裡。按「一萬個平行時空」，看平均停在哪。`;
  if (end < 10) return `這次最後只多 ${end} 個，像是補了一點。其實是亂走剛好走到這裡。按「一萬個平行時空」，看平均停在哪。`;
  return end > 10 ? `這次最後變成多 ${end} 個，比剛剛還多。` : `這次最後還是多 ${end} 個，剛好一個都沒補。`;
}

/* ------------------------------------------------ FFT */

const COS = new Float64Array(SIZE / 2).map((_, i) => Math.cos((2 * Math.PI * i) / SIZE));
const SIN = new Float64Array(SIZE / 2).map((_, i) => Math.sin((2 * Math.PI * i) / SIZE));

function fft(re: Float64Array, im: Float64Array, inverse: boolean): void {
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= SIZE; len <<= 1) {
    const half = len >> 1;
    const jump = SIZE / len;
    for (let i = 0; i < SIZE; i += len) for (let k = 0; k < half; k++) {
      const wr = COS[k * jump];
      const wi = sign * SIN[k * jump];
      const a = i + k;
      const b = a + half;
      const xr = re[b] * wr - im[b] * wi;
      const xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr;
      im[b] = im[a] - xi;
      re[a] += xr;
      im[a] += xi;
    }
  }
  if (inverse) for (let i = 0; i < SIZE; i++) {
    re[i] /= SIZE;
    im[i] /= SIZE;
  }
}
