/**
 * 91「敲敲看」的規則：石頭往下掉，用 2、3、5、7 敲開；敲不碎的是質數，點燈。
 * 想用別的數（51 想用 17）就把石頭攤成一格一格的點，自己拉寬度，排得滿就算敲開。
 * 沒有 DOM。畫面看 draw.ts，按鈕、聲音、試演看 page.ts。
 */
import { clamp, damp } from '@/lib/kit/juice';
import type { Scene } from '../night';
import { isPrime, spell } from '../numbers';

export const LIST: readonly number[] = [12, 15, 13, 28, 35, 37, 51, 45, 53, 57, 98, 71, 87, 59, 91];
export const HAMMERS = [2, 3, 5, 7] as const;
/** 最後那顆。用 2、3、5、7 一定敲不動 */
export const BIG = { n: '8539734250799242291', p: '3141592661', q: '2718281831' } as const;
export const LIVES = 3;
/** 一輪能攤開幾次。難的有七顆，攤開的次數不夠用，槌子才有人按 */
export const SHEETS = 3;
/** 掛燈的那條線，頂欄和「回路上」下面 */
export const WIRE = 126;

/** 哪一顆出場時說什麼、要亮哪幾顆鈕 */
const HINT: Record<number, [string, ...string[]]> = {
  12: ['2 和 3 都敲得動它。', '2', '3'],
  15: ['這顆要用 3 或 5。', '3', '5'],
  13: ['敲不碎的就是質數。幫它點燈。', 'lamp'],
  51: ['想敲的數不在下面？攤開來排。', 'sheet'],
};
const BIG_SAYS = ['敲不動。', '還是敲不動。', '連個凹痕都沒有。', '它真的不是質數。只是你的槌子都太小。'];

/** 停在排得滿的寬度這麼久（秒）才算數，不然手一揮就全部矇中 */
const DWELL = 0.28;
/** 排滿之後先亮給你看，再碎 */
const GLOW = 0.75;

export interface Stone {
  /** 在 list 裡第幾顆。失敗之後要從這裡接 */
  i: number;
  big: boolean;
  /** 敲到剩多少；最後那顆太大，放在 BIG */
  n: number;
  was: number;
  r: number;
  x: number;
  y: number;
  /** 上一步的 y，畫的時候插值用 */
  y0: number;
  v: number;
  kick: number;
  seed: number;
  age: number;
  tries: number;
}
export interface Dot { x: number; y: number }
export interface Sheet {
  s: Stone;
  /** 每排幾顆 */
  w: number;
  /** 手指拉到哪，有小數 */
  pull: number;
  dots: Dot[];
  /** 停在排得滿的寬度多久了 */
  fit: number;
  /** 大於 0：排滿了，正在亮，倒數到 0 就碎 */
  glow: number;
}
export interface Lamp { n: number; x: number; y: number; t: number }
export interface Bit { x: number; y: number; vx: number; vy: number; r: number; t: number }

export type Noise = 'crack' | 'clang' | 'thump' | 'lose' | 'lamp' | 'boom' | 'open' | 'tick' | 'full';
export interface Hooks {
  /** want：要亮起來的鈕，'2' '3' '5' '7' 'lamp' 'sheet' */
  say(text: string, ...want: string[]): void;
  play(noise: Noise, n?: number): void;
  end(won: boolean): void;
}

/** 攤開之後的方陣：每格多大、第 i 顆放哪。兩邊各留 42 px，右邊要放把手 */
export function grid(scene: Scene, n: number, w: number) {
  const rows = Math.ceil(n / w);
  const top = WIRE + 78, room = scene.ground - 14 - top;
  const pitch = Math.min(34 * scene.u, Math.min(scene.w - 84, 1000) / w, room / rows);
  const left = scene.w / 2 - (w * pitch) / 2, up = top + (room - rows * pitch) / 2;
  return {
    rows, pitch, left, up,
    at: (i: number): Dot => ({ x: left + ((i % w) + 0.5) * pitch, y: up + (Math.floor(i / w) + 0.5) * pitch }),
  };
}

/** 剛攤開時的寬度：接近正方形，而且故意排不滿 */
export function firstWidth(n: number): number {
  let w = Math.ceil(Math.sqrt(n)) + 1;
  while (w < n && n % w === 0) w++;
  return Math.min(w, n);
}

/** 手指移動幾 px 換一欄。前面跟著方陣的邊走，欄數多了再加速，不然 98 要拉好幾趟 */
const pxPer = (w: number) => clamp(320 / w, 4.5, 16);

export class Knock {
  stones: Stone[] = [];
  bits: Bit[] = [];
  lamps: Lamp[] = [];
  lives = LIVES;
  sheets = SHEETS;
  sheet: Sheet | null = null;
  over: '' | 'won' | 'lost' = '';
  /** 用完最後一把槌子的那一顆 */
  failed: Stone | null = null;
  /** 還沒有人碰：石頭停在半空等 */
  hover = false;
  /** 沒有最後那顆的短清單（試演）敲完了 */
  done = false;
  shake = 0;
  swing: { p: number; t: number; s: Stone } | null = null;
  private queue: number[];
  private wait = 0.5;
  private lock = 0;
  private since = 0;
  private told = false;
  /** 寬度換了、還沒講出來多久。拉的時候一直講會很吵 */
  private quiet = Infinity;
  private taught = false;

  constructor(public scene: Scene, private hooks: Hooks, private list: readonly number[] = LIST, from = 0, readonly calm = false) {
    this.queue = list.map((_, i) => i).slice(from);
  }

  /** 最低的那一顆，槌子都打它 */
  get target(): Stone | null {
    return this.stones.reduce<Stone | null>((a, b) => (!a || b.y > a.y ? b : a), null);
  }
  /** 走到 51 才教攤開；失敗接著玩的也留著 */
  get canSpread(): boolean {
    const at = this.list.indexOf(51);
    return this.stones.some((s) => s.big || s.i >= at) || (this.queue[0] ?? Infinity) > at;
  }

  /** 訪客在第一顆還沒敲開時接手：石頭留著，後面換成正式的清單 */
  adopt(list: readonly number[]) {
    this.list = list;
    this.queue = list.map((_, i) => i).slice(this.stones.length);
  }

  resize(scene: Scene) {
    const kx = scene.w / this.scene.w, ky = scene.ground / this.scene.ground;
    this.scene = scene;
    for (const s of this.stones) {
      s.x *= kx; s.y *= ky; s.v *= ky; s.y0 = s.y;
      s.r = this.radius(s);
    }
    for (const l of this.lamps) l.t = 1;
  }

  hit(p: number) {
    const s = this.target;
    if (!s || this.lock > 0 || this.over) return;
    if (this.sheet) return this.measure(p);
    this.swing = { p, t: 0, s };
    if (s.big) {
      this.lock = 0.22; s.kick = 26; this.shake = 0.1;
      this.hooks.play('thump');
      this.hooks.say(BIG_SAYS[Math.min(s.tries++, BIG_SAYS.length - 1)]!);
      return;
    }
    if (isPrime(s.n)) return this.lose(s, `${s.n} 是質數，敲下去壞的是槌子。`);
    if (s.n % p) {
      this.lock = 0.45;
      this.hooks.play('clang');
      this.hooks.say(`${s.n} 沒辦法用 ${p} 分。`);
      return;
    }
    const before = s.n;
    s.kick = 150;
    this.burst(s, 9);
    this.leave(s, s.n / p);
    this.hooks.say(this.stones.includes(s) ? `${before} = ${p} × ${s.n}，還能敲。` : `${s.was} = ${spell(s.was)}`);
  }

  light() {
    const s = this.target;
    if (!s || this.over || this.sheet?.glow) return;
    if (s.big) return this.hooks.say('騙不了燈。它是合數，只是你敲不開。');
    if (!isPrime(s.n)) return this.lose(s, `${s.n} = ${spell(s.n)}，不是質數。`);
    this.hooks.say(`${s.n} 是質數。`);
    this.toLamp(s, this.sheet ? this.middle : s);
  }

  /** 攤開；已經攤開的就收回去 */
  spread() {
    const s = this.target;
    if (!s || this.over || this.sheet?.glow) return;
    if (this.sheet) {
      this.sheet = null;
      s.age = 0;
      return this.hooks.say('');
    }
    if (s.big) return this.hooks.say('攤開要 853 京顆點，這片天放不下。');
    if (!this.sheets) return this.hooks.say('攤開的次數用完了，靠槌子吧。');
    this.sheets--;
    s.kick = 0;
    const w = firstWidth(s.n);
    // 從石頭裡散出來：向日葵的排法，點和點不會疊在一起
    const dots = Array.from({ length: s.n }, (_, i) => {
      const a = i * 2.39996, r = s.r * 0.85 * Math.sqrt(i / s.n);
      return { x: s.x + Math.cos(a) * r, y: s.y + Math.sin(a) * r };
    });
    this.sheet = { s, w, pull: w, dots, fit: 0, glow: 0 };
    this.hooks.play('open');
    this.quiet = this.taught ? 0 : Infinity;
    if (!this.taught) this.hooks.say('拉寬、拉窄，排成滿滿的長方形就算敲開。');
    this.taught = true;
  }

  /** 手指橫著拉了幾 px */
  drag(dx: number) {
    const sh = this.sheet;
    if (!sh || sh.glow) return;
    sh.pull = clamp(sh.pull + dx / pxPer(sh.pull), 2, sh.s.n);
    // 排滿的時候黏一下，手抖不會滑掉
    if (Math.abs(sh.pull - sh.w) > (this.full(sh) ? 0.85 : 0.5)) this.widen(Math.round(sh.pull));
  }
  /** 鍵盤：一次一欄 */
  nudge(by: 1 | -1) {
    const sh = this.sheet;
    if (!sh || sh.glow) return;
    this.widen(clamp(sh.w + by, 2, sh.s.n));
    sh.pull = sh.w;
  }
  /** 放手：剛好排滿就不用再等 */
  release() {
    const sh = this.sheet;
    if (!sh || sh.glow) return;
    if (this.full(sh)) this.lockIn(sh);
    else sh.pull = sh.w;
  }

  /** 槌子用完之後，從敗掉的那顆接下去。天上還沒敲完的也要重來 */
  resume() {
    if (this.over !== 'lost' || !this.failed) return;
    this.queue = [this.failed, ...this.stones].map((s) => s.i).sort((a, b) => a - b).concat(this.queue);
    Object.assign(this, { stones: [], bits: [], swing: null, failed: null, over: '', since: 0, told: false, wait: 0.3, lock: 0, lives: LIVES, sheets: SHEETS });
    this.hooks.say('槌子補滿了。');
  }

  step(dt: number) {
    this.lock -= dt;
    this.shake = Math.max(0, this.shake - dt);
    for (const b of this.bits) { b.t += dt; b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
    this.bits = this.bits.filter((b) => b.t < 1.1);
    for (const l of this.lamps) l.t = Math.min(1, l.t + dt / 0.7);
    if (this.swing && (this.swing.t += dt / 0.2) > 1) this.swing = null;
    for (const s of this.stones) s.y0 = s.y;
    if (this.over) {
      this.since += dt;
      if (!this.told && this.since > (this.over === 'won' ? 0.9 : 1.1)) { this.told = true; this.hooks.end(this.over === 'won'); }
      return;
    }
    if (this.sheet) return this.stepSheet(this.sheet, dt); // 攤開的時候其他東西都停住，讓人想

    const low = this.target, next = this.queue[0];
    const two = next !== undefined && next > 6 && !!low && low.y > this.scene.ground * 0.5;
    if (!low || (two && this.stones.length < 2)) {
      if ((this.wait -= dt) <= 0) { this.spawn(); this.wait = 0.55; }
    }
    for (const s of [...this.stones]) {
      s.age += dt;
      s.y += (s.v - s.kick) * dt;
      s.kick *= Math.exp(-6 * dt);
      if (this.hover) s.y = Math.min(s.y, this.scene.ground * 0.52);
      if (s.y + s.r * (s.big ? 0.55 : 0.9) < this.scene.ground) continue;
      if (s.big) {
        this.shake = 0.6; this.over = 'won';
        return this.hooks.play('boom');
      }
      if (isPrime(s.n)) { this.hooks.say(`${s.n} 是質數，自己亮了。`); this.toLamp(s); }
      else { this.lose(s, `${s.n} = ${spell(s.n)}，沒敲到。`); if (this.over) return; }
    }
  }

  private full({ s, w }: Sheet) { return w < s.n && s.n % w === 0; }

  private widen(w: number) {
    const sh = this.sheet!;
    if (w === sh.w) return;
    sh.w = w;
    sh.fit = 0;
    this.quiet = 0;
    this.hooks.play('tick', sh.s.n % w ? w : 0);
  }

  /** 攤開時按槌子：直接排成那個寬度給你看。這時候槌子只是尺，不會壞 */
  private measure(p: number) {
    const sh = this.sheet!, { n } = sh.s;
    if (sh.glow) return;
    this.widen(Math.min(p, n));
    sh.pull = sh.w;
    if (this.full(sh)) return this.lockIn(sh);
    this.lock = 0.45;
    this.quiet = Infinity;
    this.hooks.play('clang');
    this.hooks.say(`${n} 沒辦法用 ${p} 分。`);
  }

  private lockIn(sh: Sheet) {
    const { s, w } = sh, b = s.n / w, rest = this.rest(s.n, w);
    sh.glow = GLOW;
    this.hooks.play('full');
    this.hooks.say(!isPrime(rest) ? `${s.n} = ${w} × ${b}，${rest} 還能敲。`
      : w > 7 ? `${s.n} = ${w} × ${b}。用 ${w} 敲也算。` : `${s.n} = ${w} × ${b}`);
  }

  /** 排成 w 欄之後手上剩哪一塊：兩邊都是質數就和槌子一樣留下商，不然留下還能敲的那邊 */
  private rest(n: number, w: number): number {
    const b = n / w;
    return isPrime(b) && !isPrime(w) ? w : b;
  }

  private stepSheet(sh: Sheet, dt: number) {
    const { s, w, dots } = sh;
    const { at } = grid(this.scene, s.n, w);
    dots.forEach((d, i) => {
      const to = at(i);
      d.x = this.calm ? to.x : damp(d.x, to.x, 16, dt);
      d.y = this.calm ? to.y : damp(d.y, to.y, 16, dt);
    });
    if (sh.glow) {
      if ((sh.glow -= dt) > 0) return;
      this.sheet = null;
      for (const d of dots) this.bits.push({ ...d, vx: (d.x - this.scene.w / 2) * 1.2 + (Math.random() - 0.5) * 120, vy: -60 - Math.random() * 240, r: 9, t: 0 });
      s.age = 0;
      this.hooks.play('crack');
      this.leave(s, this.rest(s.n, w), this.middle);
      return;
    }
    if (this.full(sh) && (sh.fit += dt) > DWELL) return this.lockIn(sh);
    this.quiet += dt;
    if (this.quiet > 0.4 && this.quiet < Infinity) {
      this.quiet = Infinity;
      this.hooks.say(w === s.n ? '排成一長排，誰都排得滿。不算。' : `每排 ${w} 顆，最後一排只有 ${s.n % w} 顆。`);
    }
  }

  /** 方陣的正中間 */
  private get middle(): Dot { return { x: this.scene.w / 2, y: (WIRE + 64 + this.scene.ground) / 2 }; }

  /** 敲掉一塊，剩 n。剩下的是質數就飛上去當燈 */
  private leave(s: Stone, n: number, from?: Dot) {
    if (!from) this.hooks.play('crack');
    s.n = n;
    s.r = this.radius(s);
    if (isPrime(n)) this.toLamp(s, from);
  }
  private radius(s: Stone) {
    return s.big ? Math.min(this.scene.w * 0.42, this.scene.h * 0.27) : (36 + Math.sqrt(s.n) * 3) * this.scene.u;
  }

  private spawn() {
    const i = this.queue.shift(), { w, ground, u } = this.scene;
    const base = { y0: 0, kick: 0, tries: 0 };
    if (i === undefined) {
      if (this.list !== LIST) { this.done = true; return; }
      const s: Stone = { ...base, i: LIST.length, big: true, n: 0, was: 0, r: 0, x: w / 2, y: 0, v: 0, seed: 5, age: 1 };
      s.r = this.radius(s);
      s.y = s.y0 = -s.r;
      s.v = (ground + s.r * 0.1) / 15;
      this.stones.push(s);
      return this.hooks.say('這顆也不是質數。敲敲看。');
    }
    const n = this.list[i]!, k = i + 1;
    const s: Stone = { ...base, i, big: false, n, was: n, r: 0, x: w * (0.5 + (k > 5 ? (k % 2 ? -0.17 : 0.17) : 0)), y: 190 * u + 46, v: 0, seed: n, age: 0 };
    s.r = this.radius(s);
    s.y0 = s.y;
    // 草稿的節奏：從 190u＋20 掉到地上要這麼久。線往下挪了，時間不能跟著變短
    const run = ground - 190 * u, seconds = ((run - 20 - s.r * 0.9) / run) * (k < 4 ? 11 : 8.5 - k * 0.12);
    s.v = (ground - s.y - s.r * 0.9) / seconds;
    this.stones.push(s);
    if (HINT[n]) this.hooks.say(...HINT[n]);
    else if (k === 4) this.hooks.say('');
  }

  private lose(s: Stone, why: string) {
    this.sheet = null;
    this.lives--;
    this.shake = 0.35;
    this.hooks.play('lose');
    this.hooks.say(why);
    if (!this.lives) { this.over = 'lost'; this.failed = s; }
    // 用完最後一把的那顆等一下要重敲，不能先變成燈
    if (this.lives && isPrime(s.n)) return this.toLamp(s);
    this.away(s);
    this.burst(s, 14);
  }
  private away(s: Stone) { this.stones.splice(this.stones.indexOf(s), 1); }
  private toLamp(s: Stone, from: Dot = s) {
    this.sheet = null;
    this.away(s);
    this.lamps.push({ n: s.n, x: from.x, y: from.y, t: 0 });
    this.hooks.play('lamp', s.n);
  }
  private burst(s: Stone, count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, v = 90 + Math.random() * 210;
      this.bits.push({ x: s.x + Math.cos(a) * s.r * 0.6, y: s.y + Math.sin(a) * s.r * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 130, r: 4 + Math.random() * 9, t: 0 });
    }
  }
}
