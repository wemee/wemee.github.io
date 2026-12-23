/**
 * 雙筆記錄器的規矩：誰抓著球、紙走多遠、紅線什麼時候到、算不算數。不碰畫面，時間都從 update(dt) 進來。
 * 位置的單位是「一格軌道」：1 就是拉到底（12 公分）。
 */
import { Coupled, handover, pendulums, type Pair } from './coupled-oscillator';

/** 押、找、轉 */
export type Act = 'bet' | 'find' | 'turn';
export type Mode = 'together' | 'apart';
/** 找到了：指針從頭到尾偏不到這麼多（0～1）。差一格半格的手抖要放過 */
export const STILL = 0.12;
/** 傳出去這麼多就不用等了，直接算被偷 */
export const STOLEN = 0.3;
/** 力氣拉得太小看不出來 */
export const ENOUGH = 0.35;
/** 轉到這麼近就算對準 45 度（弧度） */
export const AIMED = Math.PI / 180;

export type Mark = { s: number } & (
  | { kind: 'line'; text: string }
  | { kind: 'stamp'; text: string; good: boolean }
);
export interface Ink {
  /** 寫下這一點時，紙已經走了幾秒 */
  s: number;
  x: Pair;
}

export interface BenchEvents {
  /** 夾子鬆開 */
  release?(): void;
  /** 紅線走到筆尖。第一次是全部交過去，第二次是還回來 */
  line?(times: number): void;
  /** 找到一種推法；first 表示以前沒找到過 */
  found?(mode: Mode, first: boolean): void;
  /** 撐到最後但還是傳了一點，或半路就被偷走。moved 是傳了幾成 */
  lost?(moved: number, early: boolean): void;
  tooSmall?(): void;
  /** 轉對角度，而且停在那裡 */
  aimed?(): void;
}

/** 記錄紙留幾秒，夠長的紙還沒走出畫面就好 */
const KEEP = 40;
const RESET = 0.35;

export class Bench {
  sim = new Coupled(pendulums(1.2));
  act: Act = 'bet';
  /** 夾住時兩顆停在這裡，放手就從這裡走 */
  from: Pair = [-1, 0];
  running = false;
  /** 紙走了幾秒 */
  s = 0;
  ink: Ink[] = [];
  marks: Mark[] = [];
  found = new Set<Mode>();
  /** 記錄的角度（弧度）：0 是一顆球一支筆 */
  angle = 0;
  /** 這次放手到現在，藍的身上最少與最多有幾成力氣 */
  low = 0;
  high = 0;
  /** 離紅線走到筆尖還有幾秒；null 是這次沒有紅線 */
  left: number | null = null;
  /** 正在回到夾子上：0～1 */
  private back = 1;
  /** 一回到夾子上就放手 */
  private armed = false;
  private times = 0;
  private start: Pair = [0, 0];
  private steady = 0;
  private done = false;

  constructor(private on: BenchEvents = {}) {
    this.clamp();
    this.sim.x = [...this.from];
    this.back = 1;
  }

  get kc() {
    return this.sim.p.kc;
  }
  set kc(kc: number) {
    this.sim.p = pendulums(kc);
    // 還沒放手就換彈簧，紅線跟著搬；已經在走的就照原來的算完
    if (!this.running) this.aim();
  }
  get handover() {
    return handover(this.sim.p);
  }
  get catching() {
    return this.back < 1;
  }
  get moved() {
    return this.high - this.low;
  }

  /** 兩顆都收回夾子上。andGo：一就位就放手 */
  clamp(from: Pair = this.from, andGo = false) {
    this.armed = andGo;
    this.from = [...from];
    this.start = [...this.sim.x];
    this.sim.held = [true, true];
    this.sim.v = [0, 0];
    this.back = 0;
    this.running = false;
    this.aim();
  }

  /** 紅線該印在哪：從筆尖往上數一次交棒的距離 */
  private aim() {
    this.marks = this.marks.filter((m) => m.s <= this.s);
    this.left = null;
    const time = this.handover;
    const [a, b] = this.from.map(Math.abs).sort((x, y) => x - y);
    const wants = this.act === 'bet' ? a < 0.04 && b >= ENOUGH : this.act === 'find';
    if (!wants || !Number.isFinite(time)) return;
    this.left = time;
    this.marks.push({ s: this.s + time, kind: 'line', text: this.act === 'find' ? '撐到這條線' : '到這條線，誰在晃？' });
  }

  release() {
    if (this.running) return;
    this.finishBack();
    if (this.act === 'find' && Math.max(...this.from.map(Math.abs)) < ENOUGH) return this.on.tooSmall?.();
    this.sim.held = [false, false];
    this.run();
    this.on.release?.();
  }

  private run() {
    this.running = true;
    this.armed = false;
    this.times = 0;
    this.done = false;
    this.low = this.high = this.sim.share;
  }

  /** 手指抓住一顆。找的時候兩顆都停下來等你擺，其他時候另一顆繼續晃 */
  grab(i: 0 | 1) {
    if (this.act === 'find' && this.running) this.clamp();
    this.finishBack();
    this.sim.held[i] = true;
    this.sim.v[i] = 0;
    if (this.running) this.left = null;
  }

  drag(i: 0 | 1, x: number) {
    this.sim.x[i] = Math.max(-1, Math.min(1, x));
    if (!this.running) {
      this.from[i] = this.sim.x[i];
      if (this.act !== 'find') this.aim();
    }
    // 在同一個位置上橫著拖：紙沒動，筆還是會畫出一條橫線
    this.write();
  }

  /** 手指離開。speed 是甩出去的速度（軌道格／秒） */
  drop(i: 0 | 1, speed = 0) {
    if (this.act === 'find') return;
    this.sim.v[i] = Math.max(-5, Math.min(5, speed));
    if (this.running) {
      this.sim.held[i] = false;
      this.low = this.high = this.sim.share;
      this.marks = this.marks.filter((m) => m.s <= this.s);
    } else this.release();
  }

  private finishBack() {
    if (this.back >= 1) return;
    this.back = 1;
    this.sim.x = [...this.from];
    this.write();
  }

  private write() {
    this.ink.push({ s: this.s, x: [...this.sim.x] });
    if (this.ink.length > 2 && this.ink[0].s < this.s - KEEP) this.ink.splice(0, 60);
  }

  stamp(text: string, good: boolean) {
    this.marks.push({ s: this.s, kind: 'stamp', text, good });
    this.marks = this.marks.filter((m) => m.s > this.s - KEEP);
  }

  update(dt: number) {
    if (this.back < 1) {
      this.back = Math.min(1, this.back + dt / RESET);
      const t = 1 - (1 - this.back) ** 3;
      this.sim.x = this.start.map((x, i) => x + (this.from[i] - x) * t) as Pair;
      this.write();
      if (this.back === 1 && this.armed) this.release();
      return;
    }
    if (!this.running) return;
    this.sim.step(dt);
    this.s += dt;
    this.write();
    this.low = Math.min(this.low, this.sim.share);
    this.high = Math.max(this.high, this.sim.share);

    if (this.act === 'turn') {
      const off = Math.abs(this.angle - Math.PI / 4);
      this.steady = off <= AIMED + 1e-9 ? this.steady + dt : 0;
      if (this.steady > 0.5 && !this.done) {
        this.done = true;
        this.on.aimed?.();
      }
      if (off > AIMED * 4) this.done = false;
      return;
    }
    if (this.left === null) return;
    this.left -= dt;
    if (this.act === 'find' && this.moved > STOLEN) {
      this.left = null;
      this.marks = this.marks.filter((m) => m.s <= this.s);
      const moved = this.moved;
      this.clamp();
      this.on.lost?.(moved, true);
    } else if (this.left <= 0) {
      this.left = null;
      this.times++;
      if (this.act === 'bet' && this.times === 1) {
        this.left = this.handover;
        this.marks.push({ s: this.s + this.left, kind: 'line', text: '這條，是還回來' });
      }
      this.on.line?.(this.times);
      if (this.act !== 'find') return;
      if (this.moved > STILL) {
        const moved = this.moved;
        this.clamp();
        return this.on.lost?.(moved, false);
      }
      const mode: Mode = this.from[0] * this.from[1] > 0 ? 'together' : 'apart';
      const first = !this.found.has(mode);
      this.found.add(mode);
      this.on.found?.(mode, first);
    }
  }

  /** 換一題 */
  go(act: Act) {
    this.act = act;
    this.steady = 0;
    this.done = false;
    this.angle = 0;
    this.clamp(act === 'bet' ? [-1, 0] : act === 'find' ? [0, 0] : [-0.95, 0.3], act === 'turn');
  }

  /** 牆上那兩塊銅牌：直接照那種推法放一次 */
  replay(mode: Mode) {
    this.clamp(mode === 'together' ? [0.8, 0.8] : [-0.8, 0.8], true);
    this.marks = this.marks.filter((m) => m.s <= this.s);
    this.left = null;
  }
}
