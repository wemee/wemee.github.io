/**
 * 一段聲音（或一顆電子的波包）與它的頻譜，沒有畫面也沒有聲音。
 *
 * 不確定性原理在這裡不是假設，是量出來的：畫一個波形、做傅立葉變換、各自算標準差、相乘。
 * 兩個寬度都用 |ψ|²（能量）的標準差；用振幅算會差 √2。
 * 時間和頻率（Hz）的下限是 1/4π；換成角頻率 k = 2πf 就是課本上的 ½。
 */
import { fft, fftFreqs, fftShift } from '@/lib/physics/fft';

/** slant 斜剪：邊緣最圓滑（高斯）；square 直剪：邊很陡；double 剪成兩小段 */
export type Cut = 'slant' | 'square' | 'double';
export const CUTS: Cut[] = ['slant', 'square', 'double'];

/** u 是離正中央多遠，以「剩下的長度」為 1。±½ 就是兩片刀的位置 */
export function envelope(cut: Cut, u: number): number {
  switch (cut) {
    case 'slant':
      // 標準差是長度的四分之一：兩片刀之間有 95% 的聲音
      return Math.exp(-4 * u * u);
    case 'square':
      // 不是真的垂直：理想方波的頻譜尾巴太長，⟨f²⟩ 會發散，量出來的寬度只反映格子多大
      return Math.exp(-Math.LN2 * (2 * Math.abs(u)) ** 8);
    case 'double':
      return Math.exp(-(((u - 0.36) / 0.13) ** 2)) + Math.exp(-(((u + 0.36) / 0.13) ** 2));
  }
}

export interface Measured {
  /** |ψ|² 的標準差 */
  dx: number;
  dk: number;
  /** dx·dk，下限是 0.5 */
  product: number;
  meanK: number;
  /** 由小到大的 k，與正規化的機率密度 */
  k: Float64Array;
  power: Float64Array;
}

/** ψ(x) = shape(x)·e^{ik₀x}，兩邊各自做數值積分。span 是整個格子多寬 */
export function measure(shape: (x: number) => number, { k0 = 0, span = 40, n = 1024 } = {}): Measured {
  const step = span / n;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  let sum = 0, first = 0, second = 0;
  for (let i = 0; i < n; i++) {
    const x = (i - n / 2) * step;
    const a = shape(x);
    re[i] = a * Math.cos(k0 * x);
    im[i] = a * Math.sin(k0 * x);
    sum += a * a;
    first += a * a * x;
    second += a * a * x * x;
  }
  const dx = Math.sqrt(second / sum - (first / sum) ** 2);

  fft(re, im);
  const k = fftShift(fftFreqs(n, step));
  const power = fftShift(re.map((r, i) => r * r + im[i] * im[i]));
  sum = first = second = 0;
  for (let i = 0; i < n; i++) {
    sum += power[i];
    first += power[i] * k[i];
    second += power[i] * k[i] * k[i];
  }
  const meanK = first / sum;
  const dk = Math.sqrt(second / sum - meanK ** 2);
  const area = sum * (k[1] - k[0]);
  return { dx, dk, product: dx * dk, meanK, k, power: power.map((p) => p / area) };
}

/** 一種剪法的頻譜長相。長度是 1 時量一次就好，剪成多長只是把它拉寬或壓窄 */
export interface Shape {
  /** 時間的標準差，佔長度的幾分之幾 */
  sigmaT: number;
  /** 頻率的標準差 × 長度 */
  sigmaF: number;
  /** 兩個寬度相乘，是下限 1/4π 的幾倍 */
  times: number;
  /** 山的面積 ÷ 山高 */
  area: number;
  /** 離中心 q（＝頻率差 × 長度）的地方多亮，最亮是 1 */
  bright(q: number): number;
  /** u 在 0～1 之間平均抽，就會照著頻譜的分布抽到一個 q */
  draw(u: number): number;
}

export function shapeOf(cut: Cut): Shape {
  // 64 個長度寬的格子：頻譜上每一格 1/64，畫起來才是平滑的
  const m = measure((u) => envelope(cut, u), { span: 64, n: 8192 });
  const q = m.k.map((k) => k / (2 * Math.PI));
  const step = q[1] - q[0];
  const top = Math.max(...m.power);
  // 格子之間一律當成直線：bright 照這樣畫，draw 也照這樣抽，疊起來才會是同一座山
  const upTo = new Float64Array(q.length);
  let sum = 0;
  for (let i = 1; i < q.length; i++) upTo[i] = sum += (m.power[i - 1] + m.power[i]) / 2;
  return {
    sigmaT: m.dx,
    sigmaF: m.dk / (2 * Math.PI),
    times: m.product / 0.5,
    area: (sum * step) / top,
    bright(at) {
      const i = (at - q[0]) / step;
      const lo = Math.floor(i);
      if (lo < 0 || lo + 1 >= q.length) return 0;
      return (m.power[lo] + (m.power[lo + 1] - m.power[lo]) * (i - lo)) / top;
    },
    draw(u) {
      let lo = 0;
      let hi = q.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (upTo[mid] <= u * sum) lo = mid;
        else hi = mid;
      }
      // 只回傳格點的話，速度會變成一格一格的，疊起來就長出假的條紋：格子裡面也要抽
      const rest = u * sum - upTo[lo];
      const from = m.power[lo];
      const root = Math.sqrt(Math.max(0, from * from + 2 * (m.power[lo + 1] - from) * rest));
      return q[lo] + (from + root ? (2 * rest) / (from + root) : 0) * step;
    },
  };
}

// ---------- 琴鍵 ----------

export const hzOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export const midiOf = (hz: number) => 69 + 12 * Math.log2(hz / 440);

/** 有幾個琴鍵「認領」這一聲：在那個音高上，亮度至少有最亮處的一半。ms 是剩下的長度 */
export function claimed(shape: Shape, midi: number, ms: number): number {
  const center = hzOf(midi);
  let n = 0;
  for (let key = 21; key <= 108; key++) if (shape.bright(((hzOf(key) - center) * ms) / 1000) >= 0.5) n++;
  return n;
}

/** 兩個只差 gap Hz 的音，頻譜重疊幾成（斜剪，高斯）。1 是完全分不開 */
export function overlap(gap: number, ms: number, sigmaF: number): number {
  const sigma = (sigmaF * 1000) / ms;
  return erfc(gap / (2 * Math.SQRT2 * sigma));
}

/** Abramowitz & Stegun 7.1.26，誤差小於 1.5e-7，寫在螢幕上的百分比夠用 */
function erfc(x: number): number {
  const t = 1 / (1 + 0.3275911 * x);
  return t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
}

// ---------- 聲音 ----------

/** 剪出來的那一段，照著同一個波形算取樣，聽到的就是看到的 */
export function samples(cut: Cut, ms: number, hz: number, rate: number): Float32Array<ArrayBuffer> {
  // 前後多留 0.7 個長度，尾巴自己收到聽不見，剪接的地方才不會有爆音
  const n = Math.ceil((ms / 1000) * 2.4 * rate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = (i - (n - 1) / 2) / rate;
    out[i] = envelope(cut, (t * 1000) / ms) * Math.sin(2 * Math.PI * hz * t);
  }
  return out;
}

// ---------- 換成電子 ----------

/** 1 毫秒的聲音對到 0.1 奈米的電子波包，兩邊的圖才會一樣寬 */
export const NM_PER_MS = 0.1;
const H = 6.62607015e-34;
const ELECTRON = 9.1093837e-31;
/** 頻譜上的 q（＝ Δ(1/λ) × 長度）換成速度差，km/s。p = h/λ，v = p/m */
export const speedOf = (q: number, nm: number) => (H / ELECTRON) * (q / (nm * 1e-9)) * 1e-3;
