/**
 * 每棟樓各當成一個有阻尼的單擺（單自由度振動），地板怎麼動，樓就怎麼反應。沒有 DOM。
 * 長度用 mm、時間用秒；住戶感覺到的是那一層樓的絕對加速度，單位 gal（1 gal = 10 mm/s²）。
 */
import { HZ, type Quake } from './waves';

export const MM_PER_PX = 0.025;
/** 手機真的晃多少，地板只動六十分之一，不然慢搖十公分就已經是四級地震 */
export const HAND = 1 / 60;
export const DAMPING = 0.05;
/** 地板有重量，跟手大約慢十分之一秒；手指的抖動也就不會變成假地震 */
const HEAVY = 24;
const TAU = 2 * Math.PI;

export interface Building { name: string; floors: number; meters: number; period: number; /** 多少 gal 才會大叫 */ loud: number }
/** 耐震規範的鋼筋混凝土構架經驗式 */
export const period = (meters: number) => 0.07 * meters ** 0.75;
const building = (name: string, floors: number, meters: number, loud: number): Building => ({ name, floors, meters, loud, period: period(meters) });
export const STREET = [building('透天', 3, 10, 8), building('公寓', 10, 33, 7), building('大樓', 30, 100, 4.5)] as const;
export const MAX_FLOORS = 40;
/** 你家：一層算 3.3 公尺，越高的樓越容易被慢慢的晃嚇到（跟上面三棟同一條線） */
export function home(floors: number) {
  const b = building('你家', floors, floors * 3.3, 0);
  b.loud = Math.min(8, Math.max(4.5, 8 - (3.5 * (b.period - 0.39)) / 1.82));
  return b;
}
/** 住在第 n 層，分到樓頂晃動的幾成。一樓就是地面 */
export const share = (floor: number, floors: number) => (floors <= 1 ? 1 : (Math.max(0, floor - 1) / (floors - 1)) ** 1.25);

/** 掛在樓頂的球。輕輕晃的單擺，節奏只看繩子長短，跟球多重無關 */
export const BALL = { mass: 0.06, damping: 0.03, shortest: 0.36, longest: 3.2, start: 0.6 };
const G = 9.81;
export const swing = (meters: number) => TAU * Math.sqrt(meters / G);
/** 反過來：要晃一趟這麼多秒，繩子該多長 */
export const cord = (seconds: number) => G * (seconds / TAU) ** 2;
/** 球的節奏在慢快尺上的位置（%），和反過來 */
const SLOW = swing(BALL.longest), WIDE = SLOW - swing(BALL.shortest);
export const onDial = (seconds: number) => ((SLOW - seconds) / WIDE) * 92 + 4;
export const offDial = (percent: number) => SLOW - ((percent - 4) / 92) * WIDE;
/**
 * 牛媽媽打呼：節奏固定的地面晃動，比大樓自己的 2.21 秒慢一點點。
 * 一樣快的話，掛什麼球都只會變好；差到 2.4 秒，把球調成大樓自己的節奏又救不了。2.3 秒左右兩件事都成立。
 */
export const SNORE = { period: 2.32, mm: 1.1 };

/** 0 沒感覺、1 好像有、2 有一點、3 大叫 */
export type Level = 0 | 1 | 2 | 3;

export class Street {
  /** 地板位置、速度、加速度 */
  x = 0;
  v = 0;
  a = 0;
  homes: Building[] = [...STREET];
  /** 每一棟的人住在樓的多高：1 是頂樓 */
  high = [1, 1, 1];
  /** 樓頂相對地板的位移與速度 */
  u = [0, 0, 0];
  w = [0, 0, 0];
  /** 最近一次晃到多大：住戶那層的加速度（gal）、樓頂相對位移（mm） */
  feel = [0, 0, 0];
  swing = [0, 0, 0];
  time = 0;
  /** 每秒來回幾下，停著是 0。只有用手搖才有 */
  tempo = 0;
  /** 大樓頂的球：繩長（公尺，0 是沒掛）、相對樓頂的位移與速度 */
  rope = 0;
  z = 0;
  zv = 0;
  wave: { quake: Quake; at: number } | null = null;
  snoring = false;
  private snored = 0;
  private target = 0;
  private acc: number | null = null;
  private peak = 0;
  private way = 0;
  private turnedAt = 0;
  private halves: number[] = [];

  /** 手指抓著地板：地板跟著走 */
  drag(mm: number) { this.acc = null; this.target = mm; }
  /** 手機感測：手的加速度 m/s² */
  hand(acc: number) { this.acc = acc * 1000 * HAND; }
  /** 放一個地震進來；正在晃的就停掉 */
  play(quake: Quake) { this.calm(); this.wave = { quake, at: 0 }; }
  snore(on: boolean) { this.calm(); this.snoring = on; this.snored = 0; }
  /** 全部歸零：換幕用 */
  calm() {
    this.wave = null; this.snoring = false; this.acc = null; this.target = this.x = this.v = this.a = this.z = this.zv = this.tempo = 0;
    for (const list of [this.u, this.w, this.feel, this.swing]) list.fill(0);
    this.halves = []; this.way = 0; this.going = false; this.peak = 0; this.turnedAt = this.edge = this.time;
  }
  /** 第四棟：你家 */
  settle(b: Building | null, floor = 1) {
    this.homes = [...STREET]; this.high = [1, 1, 1];
    for (const list of [this.u, this.w, this.feel, this.swing]) list.length = 3;
    if (!b) return;
    this.homes.push(b); this.high.push(share(floor, b.floors));
    for (const list of [this.u, this.w, this.feel, this.swing]) list.push(0);
  }

  step(dt: number, parts = 4) {
    const h = dt / parts;
    for (let i = 0; i < parts; i++) {
      this.ground(h);
      const { a } = this;
      this.homes.forEach((b, k) => {
        const n = TAU / b.period;
        let top = -2 * DAMPING * n * this.w[k] - n * n * this.u[k];
        if (k === 2 && this.rope) {
          // 球拉著樓、樓也拉著球：兩個綁在一起的振子，直接照受力算
          const m = Math.sqrt(G / this.rope), pull = 2 * BALL.damping * m * this.zv + m * m * this.z;
          top += BALL.mass * pull;
          this.zv += (-pull - top) * h;
          this.z += this.zv * h;
        }
        this.w[k] += (top - a) * h;
        this.u[k] += this.w[k] * h;
        const gal = Math.abs((1 - this.high[k]) * a + this.high[k] * top) / 10;
        const fade = Math.exp(-h / (b.period * 1.2));
        this.feel[k] = Math.max(gal, this.feel[k] * fade);
        this.swing[k] = Math.max(Math.abs(this.u[k]), this.swing[k] * fade);
      });
    }
    this.time += dt;
    if (!this.wave && !this.snoring) this.listen();
  }

  private ground(h: number) {
    if (this.wave) {
      const { quake, at } = this.wave;
      this.x = quake.x[at]; this.a = quake.a[at];
      this.wave.at += Math.round(h * HZ);
      if (this.wave.at >= quake.x.length) { this.wave = null; this.x = this.v = this.a = this.target = 0; }
      return;
    }
    if (this.snoring) {
      this.snored += h;
      const w = TAU / SNORE.period, size = SNORE.mm * Math.min(1, this.snored / 3);
      this.x = size * Math.sin(w * this.snored); this.a = -w * w * this.x;
      return;
    }
    if (this.acc === null) this.a = HEAVY * HEAVY * (this.target - this.x) - 2 * HEAVY * this.v;
    // 只有加速度，積分兩次會飄走，所以用一條很軟的彈簧拉回中間（0.12 Hz 以下不算）
    else this.a = this.acc - 2 * 0.7 * 0.75 * this.v - 0.75 * 0.75 * this.x;
    this.v += this.a * h;
    this.x += this.v * h;
  }

  /** 從地板每次掉頭的間隔算節奏 */
  private listen() {
    const { x, time } = this;
    if (this.way === 0) { if (Math.abs(x - this.peak) > 0.12) { this.way = Math.sign(x - this.peak); this.peak = x; this.turnedAt = time; } }
    else if ((x - this.peak) * this.way >= 0) { if (x !== this.peak) { this.peak = x; this.edge = time; } }
    else if (Math.abs(x - this.peak) > 0.12) {
      // 從靜止起步的那一下只走了半邊，算進去會報得太快
      if (this.going && this.edge > this.turnedAt) this.halves = [...this.halves, this.edge - this.turnedAt].slice(-4);
      this.going = true;
      this.turnedAt = this.edge; this.peak = x; this.edge = time; this.way = -this.way;
      const mean = this.halves.reduce((s, n) => s + n, 0) / this.halves.length;
      if (this.halves.length) this.tempo = 1 / (2 * mean);
    }
    if (time - this.turnedAt > 2.6) { this.halves = []; this.tempo = 0; this.way = 0; this.going = false; this.peak = x; this.turnedAt = time; }
  }
  private edge = 0;
  /** 已經掉過一次頭，接下來每一段才是完整的半趟 */
  private going = false;

  /** 地震自己來的時候，誰晃最大就看誰；用手搖的時候，看照這個節奏搖下去最後會晃最大的那棟。沒在搖是 -1 */
  get fits() {
    if (this.wave || this.snoring) return this.most;
    const a = STREET.map((_, k) => amplify(k, this.tempo));
    return this.tempo ? a.indexOf(Math.max(...a)) : -1;
  }

  /** 這棟的感覺是現在這隻手搖出來的，不是上一次的餘震，也不是手頓了一下 */
  yells(k: number) {
    if (this.level(k) !== 3) return false;
    if (this.wave || this.snoring) return true;
    return this.fits === k || (this.feel[k] > STREET[k].loud * 2.5 && this.feel[k] > (this.feel[this.fits] ?? 0) * 3);
  }

  /** 最有感覺的那棟 */
  get most() { return this.feel.indexOf(Math.max(...this.feel)); }

  /** 跟最慘的那棟比起來差很多，就不好意思大叫 */
  level(k: number): Level { return felt(this.feel[k], this.homes[k].loud, Math.max(...this.feel)); }
  get levels(): Level[] { return this.homes.map((_, k) => this.level(k)); }
}

export function felt(gal: number, loud: number, most = gal): Level {
  if (gal >= loud && gal >= 0.35 * most) return 3;
  return gal >= 3 && gal >= 0.22 * most ? 2 : gal >= 0.9 ? 1 : 0;
}

/** 一直用同一個節奏搖，最後樓頂相對地板晃幾倍 */
export function amplify(k: number, tempo: number) {
  const r = tempo * STREET[k].period;
  return (r * r) / Math.hypot(1 - r * r, 2 * DAMPING * r);
}

/** 放一個地震，住在第 floor 層的人最多感覺到幾 gal */
export function feels(b: Building, floor: number, quake: Quake) {
  const s = new Street();
  s.settle(b, floor);
  s.play(quake);
  let top = 0;
  while (s.wave) { s.step(1 / 60); top = Math.max(top, s.feel[3]); }
  return top;
}
