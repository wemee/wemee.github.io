/**
 * 手感。按住不放的連續移動（DAS／ARR）、消行停頓時先按的旋轉、手指的滑與甩。
 * 時間都用「格」（1/60 秒）算，和螢幕更新率無關。
 */
import type { TetrisAction, TetrisCore } from '../TetrisCore';

/** 按住多久之後開始連走 */
export const DAS = 9;
/** 連走時每幾格走一步 */
export const ARR = 2;
/** 按住下，每幾格掉一格 */
export const SOFT = 2;

export class Handling {
  private dir: -1 | 0 | 1 = 0;
  private charge = 0;
  private falling = false;
  private fallWait = 0;
  /** 沒有方塊可以轉的時候先記著，下一塊一出來就轉 */
  private early: TetrisAction[] = [];

  constructor(
    private readonly core: () => TetrisCore,
    private readonly act: (action: TetrisAction) => void,
  ) {}

  /** 左右按鍵的狀態改變。兩個都按著時，後按的算數 */
  hold(dir: -1 | 0 | 1) {
    if (dir === this.dir) return;
    this.dir = dir;
    this.charge = 0;
    if (dir) this.act(dir < 0 ? 'left' : 'right');
  }

  soft(on: boolean) {
    this.falling = on;
    this.fallWait = 0;
  }

  tap(action: 'rotateCW' | 'rotateCCW' | 'hold' | 'hardDrop') {
    if (this.core().current) this.act(action);
    // 硬降不預先記：上一塊還在消行時多按一下，會把沒看清楚的下一塊直接丟下去
    else if (action !== 'hardDrop') this.early = [...this.early, action].slice(-2);
  }

  release() {
    this.dir = 0;
    this.falling = false;
    this.early = [];
  }

  /** 每格叫一次，在規則走之前 */
  update() {
    const active = this.core().current !== null;
    if (active && this.early.length) {
      const queued = this.early;
      this.early = [];
      queued.forEach(this.act);
    }
    if (this.dir) {
      // 沒有方塊時照樣蓄著，下一塊出來就能一路貼牆
      this.charge++;
      const over = this.charge - DAS;
      if (over >= 0 && active && over % ARR === 0) this.act(this.dir < 0 ? 'left' : 'right');
    }
    if (this.falling && active && this.fallWait-- <= 0) {
      this.fallWait = SOFT - 1;
      this.act('softDrop');
    }
  }
}

export interface TouchHost {
  /** 一格在螢幕上多寬（CSS px） */
  cell(): number;
  move(dir: -1 | 1): void;
  drop(): void;
  soft(on: boolean): void;
  rotate(turn: 'rotateCW' | 'rotateCCW'): void;
  hold(): void;
}

/** 手指要多快才算甩（px／毫秒） */
const FLICK = 0.55;

/**
 * 手機的一根拇指：左右滑＝移動、點＝轉（點最左邊三分之一是反轉）、慢慢往下拖＝加速、
 * 往下甩＝直接放、往上推＝暫放。先決定方向再動作，直的手勢不會順便把方塊推歪。
 */
export class Thumb {
  private axis: 'none' | 'x' | 'down' | 'up' | 'done' = 'none';
  private from = { x: 0, y: 0, t: 0 };
  private anchor = 0;
  private last = { y: 0, t: 0 };
  private speed = 0;
  private slowing = false;

  constructor(private readonly host: TouchHost) {}

  down(x: number, y: number, t: number) {
    this.axis = 'none';
    this.from = { x, y, t };
    this.anchor = x;
    this.last = { y, t };
    this.speed = 0;
    this.slowing = false;
  }

  move(x: number, y: number, t: number) {
    const dx = x - this.from.x;
    const dy = y - this.from.y;
    const dt = Math.max(1, t - this.last.t);
    this.speed = this.speed * 0.4 + ((y - this.last.y) / dt) * 0.6;
    this.last = { y, t };

    if (this.axis === 'none') {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      this.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : dy > 0 ? 'down' : 'up';
      if (this.axis === 'x') this.anchor = this.from.x;
    }
    if (this.axis === 'x') {
      const step = Math.max(16, this.host.cell() * 0.92);
      while (Math.abs(x - this.anchor) >= step) {
        const dir = x > this.anchor ? 1 : -1;
        this.anchor += dir * step;
        this.host.move(dir);
      }
    } else if (this.axis === 'down') {
      // 還在往下而且不快，才是「慢慢放」；快的等放手再決定是不是甩
      const slow = t - this.from.t > 160 && this.speed < FLICK && dy > 18;
      if (slow !== this.slowing) {
        this.slowing = slow;
        this.host.soft(slow);
      }
    } else if (this.axis === 'up' && dy < -34) {
      this.axis = 'done'; // 同一次按著只換一次
      this.host.hold();
    }
  }

  up(x: number, y: number, t: number, width: number) {
    const dy = y - this.from.y;
    if (this.slowing) this.host.soft(false);
    if (this.axis === 'none') {
      if (t - this.from.t < 350) this.host.rotate(x < width / 3 ? 'rotateCCW' : 'rotateCW');
      return;
    }
    const paused = t - this.last.t > 90;
    if (this.axis === 'down' && !paused && dy > 26 && this.speed >= FLICK) this.host.drop();
  }

  cancel() {
    if (this.slowing) this.host.soft(false);
    this.axis = 'none';
    this.slowing = false;
  }
}
