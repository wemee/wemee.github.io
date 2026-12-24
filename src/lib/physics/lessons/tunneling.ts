/**
 * 穿隧這一課的物理，不碰 DOM。長度用 Å（0.1 奈米）、能量用 eV、時間用 ħ/eV，電子的 ħ²/2m = 3.81 eV·Å²。
 *
 * 牆是一片一片的，一片剛好 1 Å、兩格，格點取在格子正中間，所以模擬裡的牆和公式裡的牆一樣厚，
 * 不會像舊版那樣把格子造成的誤差說成波包的能量寬度。
 * 格子不要再切細：最快的波一步轉的相位（H·k²·DT）超過 π，split-step 就會自己長出雜訊，
 * 牆厚的時候漏過去的波比那個雜訊還小，量到的會多一截。
 */
import { fft, fftFreqs, ifft } from '../fft';

/** ħ²/2m，電子 */
export const H = 3.80998;
/** 要多少 eV 才推得開門 */
export const WALL = 5;
export const MAX_PLATES = 6;
/** 波包的寬度（|ψ|² 的標準差，Å）。能量因此有一點寬，丟出去的每一顆不是完全一樣的能量 */
export const SIGMA = 14;

/** 單一能量的平面波穿過 plates 片牆的機率，精確式 */
export function chance(energy: number, plates: number): number {
  if (energy <= 0) return 0;
  const gap = WALL - energy;
  if (Math.abs(gap) < 1e-9) return 1 / (1 + (WALL * plates * plates) / (4 * H));
  const k = Math.sqrt(Math.abs(gap) / H);
  const s = gap > 0 ? Math.sinh(k * plates) : Math.sin(k * plates);
  return 1 / (1 + (WALL * s) ** 2 / (4 * energy * Math.abs(gap)));
}

const memo = new Map<string, number>();
/** 一顆真的丟出去的電子（有能量寬度的波包）過得去的機率。丟球抽籤用這個，和 Packet 模擬出來的一致 */
export function packetChance(energy: number, plates: number): number {
  const key = `${energy.toFixed(3)}:${plates}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  const k0 = Math.sqrt(energy / H);
  const dk = 1 / (2 * SIGMA);
  let sum = 0;
  let weight = 0;
  for (let i = -100; i <= 100; i++) {
    const z = i / 20;
    const k = k0 + z * dk;
    const w = Math.exp((-z * z) / 2);
    weight += w;
    if (k > 0) sum += w * chance(H * k * k, plates);
  }
  memo.set(key, sum / weight);
  return sum / weight;
}

/** 鋼珠：推得開就過，推不開就回來 */
export const steelPasses = (energy: number) => energy > WALL;

/* ---------------- 同一顆電子，沒人看的時候 ---------------- */

const N = 512;
const DX = 0.5;
const X0 = -146;
const DT = 0.02;
const SPONGE = 20;
/** 波包從這裡出發，牆的左面是 0 */
export const START = -62;

/**
 * 含時薛丁格方程，split-step 傅立葉（Strang 分裂）。每一步都是乘上長度為 1 的相位，機率不會憑空增減。
 * FFT 讓格子首尾相接，跑出右邊的波會從左邊繞回來，所以兩端有一層吸收的海綿；
 * 被吸走的機率記回它那一邊，反射加穿透才會是 1。
 */
export class Packet {
  readonly re = new Float64Array(N);
  readonly im = new Float64Array(N);
  /** 一開始最高的波高，畫圖時拿來當 1 */
  readonly peak: number;
  time = 0;
  private lostLeft = 0;
  private lostRight = 0;
  private readonly vr = new Float64Array(N);
  private readonly vi = new Float64Array(N);
  private readonly kr = new Float64Array(N);
  private readonly ki = new Float64Array(N);
  private readonly mask = new Float64Array(N);

  constructor(readonly energy: number, readonly plates: number) {
    const k0 = Math.sqrt(energy / H);
    const k = fftFreqs(N, DX);
    this.peak = (2 * Math.PI * SIGMA * SIGMA) ** -0.25;
    for (let i = 0; i < N; i++) {
      const x = X0 + (i + 0.5) * DX;
      const v = x > 0 && x < plates ? WALL : 0;
      this.vr[i] = Math.cos((v * DT) / 2);
      this.vi[i] = -Math.sin((v * DT) / 2);
      this.kr[i] = Math.cos(H * k[i] * k[i] * DT);
      this.ki[i] = -Math.sin(H * k[i] * k[i] * DT);
      const edge = Math.min(i + 0.5, N - i - 0.5) * DX;
      this.mask[i] = edge < SPONGE ? Math.sin((Math.PI / 2) * (edge / SPONGE)) ** 0.25 : 1;
      const a = this.peak * Math.exp(-((x - START) ** 2) / (4 * SIGMA * SIGMA));
      this.re[i] = a * Math.cos(k0 * (x - START));
      this.im[i] = a * Math.sin(k0 * (x - START));
    }
  }

  /** 中心走到牆面要多久 */
  get arrival() {
    return -START / (2 * Math.sqrt(H * this.energy));
  }

  step(n = 1) {
    const { re, im, mask } = this;
    for (; n > 0; n--) {
      turn(re, im, this.vr, this.vi);
      fft(re, im);
      turn(re, im, this.kr, this.ki);
      ifft(re, im);
      turn(re, im, this.vr, this.vi);
      for (let i = 0; i < N; i++) {
        const m = mask[i];
        if (m === 1) continue;
        const lost = (re[i] * re[i] + im[i] * im[i]) * (1 - m * m) * DX;
        if (i < N / 2) this.lostLeft += lost;
        else this.lostRight += lost;
        re[i] *= m;
        im[i] *= m;
      }
      this.time += DT;
    }
  }

  advance(time: number) {
    this.step(Math.max(0, Math.round(time / DT)));
  }

  /** 機率現在在哪：反射、牆裡、穿透 */
  split(): { back: number; inside: number; through: number } {
    let back = this.lostLeft;
    let inside = 0;
    let through = this.lostRight;
    for (let i = 0; i < N; i++) {
      const x = X0 + (i + 0.5) * DX;
      const p = (this.re[i] ** 2 + this.im[i] ** 2) * DX;
      if (x < 0) back += p;
      else if (x < this.plates) inside += p;
      else through += p;
    }
    return { back, inside, through };
  }

  /** x（Å）那裡的波：[波高, 這一刻的起伏]，以出發時的波峰為 1 */
  at(x: number): [number, number] {
    const f = Math.min(N - 2, Math.max(0, (x - X0) / DX - 0.5));
    const i = Math.floor(f);
    const t = f - i;
    const re = this.re[i] + (this.re[i + 1] - this.re[i]) * t;
    const im = this.im[i] + (this.im[i + 1] - this.im[i]) * t;
    return [Math.hypot(re, im) / this.peak, re / this.peak];
  }
}

function turn(re: Float64Array, im: Float64Array, c: Float64Array, s: Float64Array) {
  for (let i = 0; i < N; i++) {
    const r = re[i];
    re[i] = r * c[i] - im[i] * s[i];
    im[i] = r * s[i] + im[i] * c[i];
  }
}

/* ---------------- 紙上的點 ---------------- */

export interface Tally {
  thrown: number;
  through: number;
}

/**
 * 訪客自己量到的點在半對數紙上連成一條線：每多一片，剩下幾分之一。
 * 過去的顆數太少的點不準，權重跟著顆數走；不到三種厚度就還看不出是不是直線，回 null。
 */
export function fitDecay(tallies: ReadonlyMap<number, Tally>): { factor: number; at(plates: number): number } | null {
  const points = [...tallies].filter(([, t]) => t.through >= 4);
  if (points.length < 3) return null;
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const [x, { thrown, through }] of points) {
    // 過去太多顆的點不能把別的點壓到沒有聲音，直線本來就只是近似
    const w = Math.min(through, 60);
    const y = Math.log(through / thrown);
    sw += w;
    sx += w * x;
    sy += w * y;
    sxx += w * x * x;
    sxy += w * x * y;
  }
  const slope = (sw * sxy - sx * sy) / (sw * sxx - sx * sx);
  const level = (sy - slope * sx) / sw;
  return { factor: Math.exp(-slope), at: (x) => Math.exp(level + slope * x) };
}

/* ---------------- 鋼珠其實也會過，只是要丟很多次 ---------------- */

/** 半公克的鋼珠、每秒一公尺，撞上一公分厚、要兩倍能量才過得去的牆：過去的機率是 10 的負幾次方 */
export function steelExponent(): number {
  const mass = 0.5e-3;
  const energy = (mass * 1 ** 2) / 2;
  const kappa = Math.sqrt(2 * mass * energy) / 1.0546e-34;
  return (2 * kappa * 0.01) / Math.LN10;
}
