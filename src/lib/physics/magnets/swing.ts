/** 看得到的那顆球。每一步都走 pendulum.ts 的 step()，停在哪一顆的判斷也和 land() 同一條。 */
import { energy, H, MAGNETS, nearest, PACE, potential, RIM, step, type Bob } from './pendulum';

/** 窪地的底：球最後停的地方，被繩子往中間拉，離磁鐵正上方差一點點 */
export const REST = MAGNETS.map((m) => {
  let k = 1;
  for (let i = 0; i < 400; i++) {
    const at = (q: number) => potential(m.x * q, m.y * q);
    k -= 0.002 * (at(k + 1e-4) - at(k - 1e-4)) / 2e-4;
  }
  return { x: m.x * k, y: m.y * k, e: potential(m.x * k, m.y * k) };
});

export class Swing {
  readonly start: { x: number; y: number };
  private s: Bob;
  private before: { x: number; y: number };
  private owed = 0;
  steps = 0;
  /** 停在哪一顆。在它真的停下來之前就定了：力氣已經不夠翻出去 */
  who: 0 | 1 | 2 | null = null;
  /** 走到第幾步定下來的 */
  landed = 0;
  still = false;
  /** x、y 交錯，一步一點 */
  trail: number[];

  constructor(x: number, y: number) {
    this.start = { x, y };
    this.s = { x, y, vx: 0, vy: 0 };
    this.before = { x, y };
    this.trail = [x, y];
  }

  advance() {
    const { x, y } = this.s;
    this.before = { x, y };
    const e = step(this.s);
    if (this.who === null && e < RIM.e) {
      this.who = nearest(x, y);
      this.landed = this.steps;
    }
    this.steps++;
    this.trail.push(this.s.x, this.s.y);
    if (this.who !== null && energy(this.s) - REST[this.who].e < 4e-4) this.still = true;
  }

  /** 過了幾秒。回傳這段時間裡答案有沒有定下來 */
  tick(dt: number): boolean {
    if (this.still) return false;
    const undecided = this.who === null;
    for (this.owed += (dt * PACE) / H; this.owed >= 1 && !this.still; this.owed--) this.advance();
    return undecided && this.who !== null;
  }

  get at() {
    const t = this.still ? 1 : this.owed;
    return { x: this.before.x + (this.s.x - this.before.x) * t, y: this.before.y + (this.s.y - this.before.y) * t };
  }
}

/** 每一格各放一顆，一起走。互相碰不到，只是同時演 */
export class Swarm {
  readonly bobs: (Bob & { who: number; steps: number })[];
  private owed = 0;
  private steps = 0;
  /** 還沒定下來的有幾顆 */
  left: number;

  constructor(starts: { x: number; y: number }[]) {
    this.bobs = starts.map(({ x, y }) => ({ x, y, vx: 0, vy: 0, who: -1, steps: 0 }));
    this.left = starts.length;
  }

  get now() {
    return this.steps;
  }
  /** settled 在某一顆的答案定下來時叫一次 */
  tick(dt: number, settled: (index: number) => void) {
    for (this.owed += (dt * PACE) / H; this.owed >= 1; this.owed--) {
      this.bobs.forEach((b, i) => {
        const { x, y } = b;
        if (step(b) >= RIM.e || b.who >= 0) return;
        b.who = nearest(x, y);
        b.steps = this.steps;
        this.left--;
        settled(i);
      });
      this.steps++;
    }
  }
}
