/**
 * 雙狹縫的光學，沒有畫面。遠場（Fraunhofer）近似：算出每個位置的機率，再一顆一顆抽落點。
 * 不解波動方程；條紋不是畫上去的，是抽出來的，這一課要證明的就是這件事。
 *
 * 強度的單位是「一條縫單獨打開時，正中央的亮度」：
 *   一條縫 1、兩條縫但知道走哪條 1＋1＝2、兩條縫沒人知道 |1＋1|²＝4（而暗紋是 0）
 */
import type { Rng } from '@/lib/kit/rng';

export interface Setup {
  /** 波長，nm */
  wavelength: number;
  /** 兩條縫中心相隔，mm */
  gap: number;
  /** 每條縫的寬度，mm */
  slit: number;
  /** 縫有沒有打開 */
  left: boolean;
  right: boolean;
  /** 縫邊裝了偵測器，走哪條都會留下紀錄 */
  watched: boolean;
}

/** 縫到底片的距離，mm */
export const DISTANCE = 1000;
/** 底片中心到邊緣，mm。底片寬 3 公分 */
export const HALF = 15;
/** 剛好一條亮紋 4 mm */
export const START: Setup = { wavelength: 500, gap: 0.125, slit: 0.034, left: true, right: true, watched: false };

const NM = 1e-6;

/** 只開一條縫時，落在 y（mm）的亮度，正中央是 1 */
export function single(y: number, s: Setup): number {
  const beta = (Math.PI * s.slit * y) / (s.wavelength * NM * DISTANCE);
  return Math.abs(beta) < 1e-9 ? 1 : (Math.sin(beta) / beta) ** 2;
}

export function intensity(y: number, s: Setup): number {
  const open = Number(s.left) + Number(s.right);
  const one = single(y, s);
  // 知道走哪條，或只有一條可以走：機率相加
  if (open < 2 || s.watched) return open * one;
  // 不知道走哪條：兩個振幅先相加（相位差 2α），再平方。|e^{iα} + e^{−iα}|² = 4cos²α
  const alpha = (Math.PI * s.gap * y) / (s.wavelength * NM * DISTANCE);
  return 4 * one * Math.cos(alpha) ** 2;
}

/** 相鄰兩條亮紋的距離，mm */
export const fringe = (s: Setup) => (s.wavelength * NM * DISTANCE) / s.gap;
/** 整團光從中央到第一次全暗，mm */
export const spread = (s: Setup) => (s.wavelength * NM * DISTANCE) / s.slit;
export const striped = (s: Setup) => s.left && s.right && !s.watched;

/** 至少有正中央那條的 4% 亮，才算看得出來 */
const SEEN = 0.04;
const STEP = 0.01;

/**
 * 底片上看得出來的亮紋有幾條。直接沿著底片找亮度的峰，不能拿 m × 條紋間距去推：
 * 縫寬的時候整團光往中間收，亮紋最亮的地方也跟著往內移，那一點上可能已經是暗的。
 */
export function stripes(s: Setup): number {
  if (!striped(s)) return s.left || s.right ? 1 : 0;
  let n = 1;
  let last = intensity(0, s);
  let climbing = false;
  // 多看一點點，剛好壓在底片邊上的峰才認得出來
  for (let i = 1; i <= HALF / STEP + 1; i++) {
    const here = intensity(i * STEP, s);
    // 剛爬過頭：前一點就是峰，左右對稱所以一次兩條
    if (climbing && here < last && last >= SEEN * intensity(0, s)) n += 2;
    climbing = here > last;
    last = here;
  }
  return n;
}

/** 底片左右兩邊各切到一條：最亮的地方在底片外面，露進來的那一截還是看得到 */
export const cropped = (s: Setup) => striped(s) && intensity(HALF, s) >= SEEN * intensity(0, s) && intensity(HALF + STEP, s) > intensity(HALF, s);

const BINS = 1500;

/** 照機率抽落點。同一個設定建一次，之後 land() 很便宜 */
export class Film {
  /** 每一格的機率，加起來是 1 */
  readonly chance = new Float64Array(BINS);
  private readonly upTo = new Float64Array(BINS);
  /** 落在底片範圍內的光有多少。拿來比：遮掉一條縫，同一盞燈打到底片的光就少一半 */
  readonly light: number;

  constructor(readonly setup: Setup) {
    let total = 0;
    for (let i = 0; i < BINS; i++) total += this.chance[i] = intensity(Film.at(i + 0.5), setup);
    this.light = (total * HALF * 2) / BINS;
    let sum = 0;
    for (let i = 0; i < BINS; i++) this.upTo[i] = sum += this.chance[i] = total ? this.chance[i] / total : 0;
  }

  static at = (bin: number) => -HALF + (bin / BINS) * HALF * 2;

  /** 下一顆落在哪（mm）；兩條縫都蓋住就沒有光，回 null */
  land(rng: Rng): number | null {
    if (!this.light) return null;
    const u = rng.next() * this.upTo[BINS - 1];
    let lo = 0;
    let hi = BINS - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.upTo[mid] < u) lo = mid + 1;
      else hi = mid;
    }
    return Film.at(lo + rng.next());
  }

  /** 走哪一條縫。只有裝了偵測器、或只開一條時才問得出答案 */
  which(rng: Rng): 'left' | 'right' | null {
    const { left, right, watched } = this.setup;
    if (left !== right) return left ? 'left' : 'right';
    return left && watched ? (rng.next() < 0.5 ? 'left' : 'right') : null;
  }
}

/** 光的顏色，給 canvas 用的 [r, g, b]。兩端眼睛看不太到的地方也留一點亮度，螢幕上才看得見 */
export function colorOf(nm: number): [number, number, number] {
  const ramp = (from: number, to: number) => Math.min(1, Math.max(0, (nm - from) / (to - from)));
  const r = nm < 440 ? 0.55 * (1 - ramp(400, 440)) : ramp(510, 580);
  const g = nm < 490 ? ramp(440, 490) : 1 - ramp(580, 645);
  const b = 1 - ramp(490, 510);
  // 摻一點白：螢幕的純色太暗，在黑底上看不清楚一顆一顆的點
  return [r, g, b].map((c) => Math.round(255 * (0.36 + 0.64 * c))) as [number, number, number];
}
