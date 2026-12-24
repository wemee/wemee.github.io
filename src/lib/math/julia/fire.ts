/**
 * 一張 Julia 的火：c 走到哪，它現在該連著、正在裂、還是已經冷了。沒有 DOM。
 *
 * 跨過邊界那一下的裂縫是真的。c 出去之後 0 會逃走，ν(0) 是它的逃逸時間；
 * 「ν(z) 比 ν(0) + k 還大」的那些點，在 k = 0 的時候剛好在 0 那裡掐斷，
 * k 每多 1，每一塊就再斷成兩塊。所以把 k 從 0 往上推，看到的就是它真正碎掉的順序，
 * 推到無限大就是那張 Julia（康托塵）。
 */
import { MOST, type Mood, type Sheet } from './burn';
import { fateOf, type C, type Fate } from './plane';

/** 裂到這麼多層，每一粒早就比一個像素小了 */
export const DUST = 40;

export type News = 'crack' | 'heal' | null;

export class Fire {
  fate: Fate;
  /** 裂到第幾層；連著的時候沒有意義 */
  k = DUST;
  /** 長回來長到第幾步 */
  grown = 1e4;
  readonly mood: Mood = { heat: 1, ash: 0 };
  /** 這一刻的事過了幾秒 */
  since = 0;

  private c: C;

  constructor(c: C) {
    this.c = { ...c };
    this.fate = fateOf(c);
    if (this.broken) {
      this.mood.heat = this.ember;
      this.mood.ash = 1 - this.ember;
    }
  }

  get broken(): boolean {
    return this.fate.kind === 'dust';
  }

  /** 剛碎不久、離邊界很近的，灰裡還悶著一點火 */
  private get ember(): number {
    return this.fate.kind === 'dust' ? 0.08 + 0.42 * Math.min(Math.max((this.fate.nu - 24) / 120, 0), 1) : 1;
  }

  step(dt: number, c: C): News {
    const before = this.broken;
    if (c.x !== this.c.x || c.y !== this.c.y) {
      this.c = { ...c };
      this.fate = fateOf(c);
    }
    this.since += dt;
    let news: News = null;
    if (this.broken !== before) {
      this.since = 0;
      news = this.broken ? 'crack' : 'heal';
      if (this.broken) this.k = -0.5;
      else this.grown = 1.2;
    }

    const ease = (from: number, to: number, seconds: number) => from + (to - from) * (1 - Math.exp(-dt / seconds));
    if (this.broken) {
      // 第一刀最慢，看得到它在正中間掐斷；後面越裂越快
      if (this.k < DUST) this.k += dt * (1.9 + 7 * this.since ** 2);
      const cold = this.k > 5;
      this.mood.heat = ease(this.mood.heat, cold ? this.ember : 1.25, cold ? 0.8 : 0.12);
      this.mood.ash = ease(this.mood.ash, cold ? 1 - this.ember : 0, cold ? 0.9 : 0.1);
    } else {
      if (this.grown < 1e4) this.grown *= Math.exp(4.6 * dt);
      this.mood.heat = ease(this.mood.heat, 1, 0.35);
      this.mood.ash = ease(this.mood.ash, 0, 0.45);
    }
    return news;
  }

  /** 直接跳到這一刻的結尾（減少動態效果、測試用） */
  settle(): void {
    this.k = DUST;
    this.grown = 1e4;
    this.mood.heat = this.ember;
    this.mood.ash = this.broken ? 1 - this.ember : 0;
  }

  /** high、tall 見 Sheet */
  sheet(high: number, tall: number): Sheet {
    const { fate, c } = this;
    const dust = fate.kind === 'dust';
    const cracking = dust && this.k < DUST;
    return {
      c: { ...c },
      center: { x: 0, y: 0 },
      high,
      tall,
      // 離邊界近的，有些點要在門口繞好幾趟才逃得掉，多給幾倍的步數
      limit: dust ? Math.min(MOST, Math.ceil(fate.nu * 4) + 80) : 360,
      hollow: dust || fate.kind === 'thread',
      edge: cracking ? fate.nu + this.k : Infinity,
      home: fate.kind === 'whole' ? fate.at : null,
      period: fate.kind === 'whole' ? fate.period : 1,
      pull: fate.kind === 'whole' ? fate.pull : 0,
      grown: dust || fate.kind !== 'whole' ? 1e4 : this.grown,
    };
  }
}

/** Julia 都在這個圓裡面：半徑 (1 + √(1 + 4|c|)) / 2 */
export const reach = (c: C): number => (1 + Math.sqrt(1 + 4 * Math.hypot(c.x, c.y))) / 2;

/** 地圖看的範圍 */
export const MAP = { x0: -2.2, x1: 0.92, y0: -1.36, y1: 1.36 } as const;
/** tall：連留白一共多高；inner：圖框多高，都是 CSS px */
export const mapSheet = (tall: number, inner: number): Sheet => ({
  c: null,
  center: { x: (MAP.x0 + MAP.x1) / 2, y: (MAP.y0 + MAP.y1) / 2 },
  high: ((MAP.y1 - MAP.y0) * tall) / inner,
  tall,
  limit: 400,
  edge: Infinity,
  hollow: false,
  home: null,
  period: 1,
  pull: 0,
  grown: 1e4,
});
