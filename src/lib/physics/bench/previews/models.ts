/**
 * 首頁九台機器的預覽模型。全部是真的物理（閉式解、取樣、積分），不碰 DOM；
 * 只取每一課最有代表性的一組參數，完整的模型在各課自己的檔案裡。
 */
import type { Rng } from '@/lib/kit/rng';
import { DISTANCE, HALF, START } from '@/lib/physics/lessons/double-slit/optics';

/* ---------------- 耦合振子：只推左邊 ---------------- */

const K = 1.6;
const KC = 0.15;
const W1 = Math.sqrt(K);
const W2 = Math.sqrt(K + 2 * KC);

/** 能量從左邊完全交到右邊要多久（m = 1 的無單位時間） */
export const HANDOVER = Math.PI / (W2 - W1);

/** 只把左邊拉開 1、放手，t 之後兩邊各在哪。閉式解，不會漂 */
export function pushLeft(t: number): [number, number] {
  const a = Math.cos(W1 * t) / 2;
  const b = Math.cos(W2 * t) / 2;
  return [a + b, a - b];
}
/** 力氣有幾成在右邊 */
export const shareRight = (t: number) => Math.sin(((W2 - W1) * t) / 2) ** 2;

/* ---------------- 易辛模型：Metropolis ---------------- */

export class Ising {
  readonly spins: Int8Array;
  private sum = 0;
  private table = new Float64Array(5);
  private temperature = 1;

  constructor(readonly size: number, private rng: Rng, start: 'random' | 'up' = 'random') {
    this.spins = new Int8Array(size * size);
    for (let i = 0; i < this.spins.length; i++) this.spins[i] = start === 'up' || rng.chance(0.5) ? 1 : -1;
    this.sum = this.spins.reduce((s, v) => s + v, 0);
    this.t = 1;
  }

  get t() {
    return this.temperature;
  }
  set t(t: number) {
    this.temperature = t;
    for (let i = 0; i < 5; i++) this.table[i] = Math.min(1, Math.exp((-2 * (i * 2 - 4)) / t));
  }

  get magnetization() {
    return this.sum / this.spins.length;
  }

  /** 平均每格試翻一次；給小數就翻那個比例 */
  sweep(amount = 1) {
    const { size: L, spins: s, table, rng } = this;
    for (let n = Math.round(s.length * amount); n > 0; n--) {
      const i = Math.floor(rng.next() * s.length);
      const x = i % L;
      const row = i - x;
      const near =
        s[row + ((x + 1) % L)] + s[row + ((x + L - 1) % L)] + s[(i + L) % s.length] + s[(i + s.length - L) % s.length];
      const agree = s[i] * near;
      if (agree <= 0 || rng.next() < table[(agree + 4) >> 1]) {
        s[i] = -s[i] as 1 | -1;
        this.sum += 2 * s[i];
      }
    }
  }
}

/* ---------------- 測不準：高斯波包 ---------------- */

/** 高斯波包的頻寬。兩邊寬度都用 |ψ|² 的標準差量，乘積剛好是下限 1/2 */
export const spreadK = (sigmaX: number) => 1 / (2 * sigmaX);

/* ---------------- 雙狹縫：一顆一顆落 ---------------- */

/** 公尺。和課裡一打開時同一組：500 nm 的綠光，條紋間距 λL/d 剛好 4 mm */
export const SLIT = { wavelength: START.wavelength * 1e-9, separation: START.gap / 1000, width: START.slit / 1000, distance: DISTANCE / 1000, half: HALF / 1000 };

export function slitIntensity(y: number, open: 'both' | 'watched' = 'both'): number {
  const s = y / SLIT.distance / SLIT.wavelength;
  const beta = Math.PI * SLIT.width * s;
  const envelope = Math.abs(beta) < 1e-9 ? 1 : (Math.sin(beta) / beta) ** 2;
  return open === 'watched' ? envelope : envelope * Math.cos(Math.PI * SLIT.separation * s) ** 2;
}

/** 抽一顆光子落在哪（公尺）。拒絕取樣，強度最高就是 1 */
export function landPhoton(rng: Rng): number {
  for (;;) {
    const y = (rng.next() * 2 - 1) * SLIT.half;
    if (rng.next() < slitIntensity(y)) return y;
  }
}

/* ---------------- 穿隧：矩形牆的精確穿透率 ---------------- */

/** ħ = m = 1，E < V 時的穿透率。不是 e^(−2κw) 近似 */
export function tunnelChance(energy: number, wall: number, width: number): number {
  const kappa = Math.sqrt(2 * (wall - energy));
  return 1 / (1 + (wall * Math.sinh(kappa * width)) ** 2 / (4 * energy * (wall - energy)));
}

/* ---------------- 貝爾：兩邊都紅要答不一樣，其他要一樣 ---------------- */

/** 每一邊看到藍燈、紅燈時把偏振片轉到幾度 */
const ANGLE = { a: [0, 45], b: [22.5, -22.5] } as const;

export interface BellRound {
  /** 0 藍、1 紅 */
  askA: 0 | 1;
  askB: 0 | 1;
  a: 0 | 1;
  b: 0 | 1;
  win: boolean;
}

export function bellRound(rng: Rng): BellRound {
  const askA = rng.chance(0.5) ? 1 : 0;
  const askB = rng.chance(0.5) ? 1 : 0;
  const a = rng.chance(0.5) ? 1 : 0;
  const delta = ((ANGLE.a[askA] - ANGLE.b[askB]) * Math.PI) / 180;
  const same = rng.chance(Math.cos(delta) ** 2);
  const b = same ? a : ((1 - a) as 0 | 1);
  return { askA, askB, a, b, win: same !== (askA === 1 && askB === 1) };
}

/* ---------------- N 體：三顆等重的星走八字 ---------------- */

export class FigureEight {
  /** x, y, vx, vy ×3 */
  readonly s: Float64Array;

  constructor() {
    const [x, y, vx, vy] = [0.97000436, -0.24308753, 0.93240737, 0.86473146];
    this.s = Float64Array.from([x, y, vx / 2, vy / 2, -x, -y, vx / 2, vy / 2, 0, 0, -vx, -vy]);
  }

  private kick(h: number) {
    const s = this.s;
    for (let i = 0; i < 12; i += 4) {
      for (let j = i + 4; j < 12; j += 4) {
        const dx = s[j] - s[i];
        const dy = s[j + 1] - s[i + 1];
        const f = h / (dx * dx + dy * dy) ** 1.5;
        s[i + 2] += dx * f;
        s[i + 3] += dy * f;
        s[j + 2] -= dx * f;
        s[j + 3] -= dy * f;
      }
    }
  }

  /** 蛙跳法，能量誤差有界、不會越積越多 */
  step(h: number) {
    this.kick(h / 2);
    for (let i = 0; i < 12; i += 4) {
      this.s[i] += h * this.s[i + 2];
      this.s[i + 1] += h * this.s[i + 3];
    }
    this.kick(h / 2);
  }

  get energy() {
    const s = this.s;
    let e = 0;
    for (let i = 0; i < 12; i += 4) {
      e += (s[i + 2] ** 2 + s[i + 3] ** 2) / 2;
      for (let j = i + 4; j < 12; j += 4) e -= 1 / Math.hypot(s[j] - s[i], s[j + 1] - s[i + 1]);
    }
    return e;
  }
}

/* ---------------- 交通：IDM 跟車模型，環狀道路 ---------------- */

export const ROAD = { length: 230, cars: 22, car: 4.5, wish: 30 / 3.6, headway: 1, accel: 0.7, brake: 1.5, gap: 2 };

export class RingRoad {
  x: Float64Array;
  v: Float64Array;
  a: Float64Array;
  time = 0;
  private braking = 0;

  constructor(cars = ROAD.cars) {
    this.x = Float64Array.from({ length: cars }, (_, i) => (i * ROAD.length) / cars);
    this.a = new Float64Array(cars);
    // 先解出「大家保持等距」時的車速，才不會一開始就在加速
    const gap = ROAD.length / cars - ROAD.car;
    let v = 0;
    for (let i = 0; i < 200; i++) v += 0.2 * this.pull(v, v, gap);
    this.v = new Float64Array(cars).fill(v);
  }

  get cars() {
    return this.x.length;
  }
  /** 從最擠的地方開走幾台，或讓幾台從最大的空檔切進來（切進來那下會逼後面踩煞車，跟真的一樣） */
  set cars(goal: number) {
    const room = (i: number) => (this.x[(i + 1) % this.cars] - this.x[i] + ROAD.length) % ROAD.length;
    /** 哪一台的 score 最高 */
    const best = (score: (i: number) => number) => {
      let at = 0;
      for (let i = 1; i < this.cars; i++) if (score(i) > score(at)) at = i;
      return at;
    };
    while (this.cars > goal) {
      const at = best((i) => -room(i) - room((i + this.cars - 1) % this.cars));
      for (const key of ['x', 'v', 'a'] as const) this[key] = this[key].filter((_, i) => i !== at);
    }
    while (this.cars < goal) {
      const at = best(room);
      const next = (at + 1) % this.cars;
      // 陣列的順序就是路上的順序，所以插在它後面那一格
      const put = (list: Float64Array, value: number) => Float64Array.from([...list.slice(0, at + 1), value, ...list.slice(at + 1)]);
      const x = put(this.x, (this.x[at] + room(at) / 2) % ROAD.length);
      this.v = put(this.v, Math.min(this.v[at], this.v[next]));
      this.a = put(this.a, 0);
      this.x = x;
    }
  }

  private pull(v: number, front: number, gap: number) {
    const want = ROAD.gap + Math.max(0, v * ROAD.headway + (v * (v - front)) / (2 * Math.sqrt(ROAD.accel * ROAD.brake)));
    return ROAD.accel * (1 - (v / ROAD.wish) ** 4 - (want / Math.max(gap, 0.1)) ** 2);
  }

  /** 第 0 台輕踩兩秒煞車 */
  tap() {
    this.braking = 2;
  }

  step(dt: number) {
    const { x, v, a, cars } = this;
    for (let i = 0; i < cars; i++) {
      const ahead = (i + 1) % cars;
      const gap = ((x[ahead] - x[i] + ROAD.length) % ROAD.length) - ROAD.car;
      a[i] = this.pull(v[i], v[ahead], gap);
    }
    if (this.braking > 0) {
      a[0] = Math.min(a[0], -1.5);
      this.braking -= dt;
    }
    for (let i = 0; i < cars; i++) {
      v[i] = Math.max(0, v[i] + a[i] * dt);
      x[i] = (x[i] + v[i] * dt) % ROAD.length;
    }
    this.time += dt;
  }

  /** 大家平均開多快，公里／小時 */
  get speed() {
    return (this.v.reduce((sum, v) => sum + v, 0) / this.cars) * 3.6;
  }
  get spread() {
    return Math.max(...this.v) - Math.min(...this.v);
  }
}
