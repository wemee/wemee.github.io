/**
 * 一個晚上：同一組星、同一雙手，同時跑好幾個宇宙。純邏輯，不碰 DOM。
 *
 * 第 i 個宇宙只有第一顆星的位置往右挪了 HAIR × i / (份數 − 1)，其他一模一樣。
 * 手勢用「第幾格」記在 tape 裡，重播時每個宇宙在同一步吃到同樣的力，
 * 所以分家的原因只會是那一點點差距，不會是手抖。
 */
import { NBodyCore, type BodyInit } from './NBodyCore';
import type { Target } from './targets';

/** 固定步長。改了要重跑 nbody.test.ts 的能量漂移 */
export const DT = 5e-4;
/** 一格（1/60 秒）走幾步。64 步＝0.032 單位時間，8 字一圈約 3.3 秒 */
export const STEPS = 64;
/** 百萬分之一。8 字放大到 170 公尺寬的話，差不多是一根頭髮（0.08 公釐） */
export const HAIR = 1e-6;
/**
 * 手有幾顆星重。太重會一把把星星甩掉，剩兩顆互繞，反而不亂；
 * 四分之一顆星最容易把它們攪成一團（見 nbody.test.ts 的手勢模擬）。
 */
export const HAND_MASS = 0.25;
/** 兩個宇宙差到這麼多，肉眼就看得出來了 */
export const SPLIT = 0.05;
export const MAX_BODIES = 8;
/** 位置存成幾欄一排的貼圖。2048 是 WebGL2 保證有的寬度 */
export const COLUMNS = 2048;

export interface Hand {
  x: number;
  y: number;
  mass: number;
}

export interface Tape {
  hands: (Hand | undefined)[];
  throws: { tick: number; body: BodyInit }[];
}

export const emptyTape = (): Tape => ({ hands: [], throws: [] });

/** 兩顆星剛剛靠到最近。拿來撥音 */
export interface Pass {
  universe: number;
  pair: number;
  distance: number;
}

export class Night {
  readonly universes: NBodyCore[];
  tick = 0;
  /** 每個宇宙留幾顆星的位置 */
  readonly slots: number;
  /** 一格存幾次位置。靠得很近的兩顆星一圈只要幾格，存太疏會畫成多邊形 */
  readonly grain: number;
  /** 一共留幾次（兩個宇宙 68 秒、一百個 34 秒），滿了從頭蓋 */
  readonly samples: number;
  /**
   * 走過的位置，一次一段：history[((第幾次 % samples) × 宇宙數 × slots + 列) × 2]。
   * 光尾、倒帶、插值都是「讀第幾次」，不必另外記。
   */
  readonly history: Float32Array;
  /** 每一格的最大差距。畫「你剛剛那一次」用 */
  readonly spreads: number[] = [];
  /** 每個宇宙第一顆被甩掉的是誰，還沒有是 −1 */
  readonly fates: Int8Array;
  /** 每顆星是第幾格進場的（丟進來的那幾顆不是 0） */
  readonly births: number[];
  /** 第一次看得出分家是第幾格 */
  splitTick = -1;
  /** 第一次有星星被甩掉是第幾格 */
  loseTick = -1;
  /** 這一格發生的近距離交會 */
  passes: Pass[] = [];

  /** 正在照著 tape 重播；使用者一伸手就改成現場 */
  playing: boolean;
  private last?: Hand;
  private readonly ears: { universe: number; before: Float64Array; now: Float64Array }[];

  constructor(
    readonly target: Target,
    readonly copies: number,
    readonly tape: Tape = emptyTape(),
    /** 先跑幾格。一百個宇宙一次跑完會卡一下，可以給 0，之後自己分幾次呼叫 warm() */
    ahead = target.preroll,
  ) {
    const bodies = target.bodies();
    this.universes = Array.from({ length: copies }, (_, i) => {
      const core = new NBodyCore(bodies, target.softening);
      core.nudge(copies > 1 ? (HAIR * i) / (copies - 1) : 0);
      return core;
    });
    this.fates = new Int8Array(copies).fill(-1);
    this.births = bodies.map(() => 0);
    const crowd = copies > 2;
    this.slots = crowd ? Math.min(MAX_BODIES, bodies.length + tape.throws.length + 1) : MAX_BODIES;
    this.grain = crowd ? 2 : 4;
    this.samples = COLUMNS * (crowd ? 2 : 8);
    this.history = new Float32Array(this.samples * copies * this.slots * 2);
    this.universes.forEach((_, u) => this.remember(u, 0));
    this.playing = tape.hands.length > 0 || tape.throws.length > 0;
    // 聽得出來的頂多幾個宇宙，一百個就挑幾個代表
    const listen = copies <= 2 ? copies : 8;
    const pairs = (this.slots * (this.slots - 1)) / 2;
    this.ears = Array.from({ length: listen }, (_, i) => ({
      universe: listen > 1 ? Math.round((i * (copies - 1)) / (listen - 1)) : 0,
      before: new Float64Array(pairs).fill(Infinity),
      now: new Float64Array(pairs).fill(Infinity),
    }));
    this.warm(ahead);
  }

  /** 開場前那一段再跑幾格 */
  warm(ticks: number): void {
    const goal = Math.min(this.tick + ticks, this.target.preroll);
    while (this.tick < goal) this.advance();
  }

  get count(): number {
    return this.births.length;
  }

  /** 現在（或正在重播的）手 */
  get hand(): Hand | undefined {
    return this.last;
  }

  /** 使用者伸手了：從現在起改錄他的 */
  takeOver(): void {
    if (!this.playing) return;
    this.playing = false;
    this.tape.hands.length = Math.min(this.tape.hands.length, this.tick);
    this.tape.throws = this.tape.throws.filter((t) => t.tick < this.tick);
  }

  /** 丟一顆星。每個宇宙都收到同一顆 */
  throwStar(body: BodyInit): boolean {
    if (this.count >= this.slots) return false;
    this.takeOver();
    this.tape.throws.push({ tick: this.tick, body });
    this.receive(body);
    return true;
  }

  private receive(body: BodyInit): void {
    for (const core of this.universes) core.add(body);
    this.births.push(this.tick);
    this.universes.forEach((_, u) => this.remember(u, this.tick * this.grain));
  }

  /** 往前一格。live 是使用者現在的手；重播中會忽略它 */
  advance(live?: Hand): void {
    const { tape, tick } = this;
    if (this.playing) {
      for (const t of tape.throws) if (t.tick === tick && this.count < this.slots) this.receive(t.body);
      live = tape.hands[tick];
    } else if (live) {
      tape.hands[tick] = live;
    }

    const from = this.last;
    const every = STEPS / this.grain;
    this.universes.forEach((core, u) => {
      if (!live) core.hand(0, 0, 0);
      for (let s = 1; s <= STEPS; s++) {
        if (live) {
          const f = s / STEPS;
          const a = from ?? { ...live, mass: 0 };
          core.hand(a.x + (live.x - a.x) * f, a.y + (live.y - a.y) * f, a.mass + (live.mass - a.mass) * f);
        }
        core.step(DT);
        if (s % every === 0) this.remember(u, tick * this.grain + s / every);
      }
    });
    this.last = live;
    this.tick++;
    this.measure();
  }

  private remember(u: number, sample: number): void {
    const { history, slots } = this;
    const { count, px, py } = this.universes[u];
    const at = ((sample % this.samples) * this.copies + u) * slots * 2;
    for (let i = 0; i < count; i++) {
      history[at + i * 2] = px[i];
      history[at + i * 2 + 1] = py[i];
    }
  }

  /** 還讀得到的最早一格 */
  get oldest(): number {
    return Math.max(0, this.tick - this.samples / this.grain + 1);
  }

  /** 第 u 個宇宙的第 i 顆星，在第 tick 格（可以是小數）的位置 */
  at(u: number, i: number, tick: number): [number, number] {
    const t = Math.min(Math.max(tick, this.oldest, this.births[i]), this.tick) * this.grain;
    const a = Math.floor(t);
    const b = Math.min(a + 1, this.tick * this.grain);
    const read = (sample: number, axis: number) =>
      this.history[(((sample % this.samples) * this.copies + u) * this.slots + i) * 2 + axis];
    const f = t - a;
    return [read(a, 0) * (1 - f) + read(b, 0) * f, read(a, 1) * (1 - f) + read(b, 1) * f];
  }

  private measure(): void {
    const { universes, fates, count } = this;
    const [first] = universes;
    let widest = 0;
    for (let u = 0; u < universes.length; u++) {
      const core = universes[u];
      for (let i = 0; i < count; i++) {
        widest = Math.max(widest, Math.hypot(core.px[i] - first.px[i], core.py[i] - first.py[i]));
        if (fates[u] < 0 && core.escaped(i)) {
          fates[u] = i;
          if (this.loseTick < 0) this.loseTick = this.tick;
        }
      }
    }
    this.spreads.push(widest);
    if (this.splitTick < 0 && widest > SPLIT) this.splitTick = this.tick;
    this.listen();
  }

  private listen(): void {
    this.passes = [];
    for (const ear of this.ears) {
      const { px, py } = this.universes[ear.universe];
      let pair = 0;
      for (let i = 0; i < this.count; i++) {
        for (let j = 0; j < i; j++, pair++) {
          const d = Math.hypot(px[i] - px[j], py[i] - py[j]);
          const now = ear.now[pair];
          if (now < d && now <= ear.before[pair] && now < 1.4) {
            this.passes.push({ universe: ear.universe, pair, distance: now });
          }
          ear.before[pair] = now;
          ear.now[pair] = d;
        }
      }
    }
  }
}
