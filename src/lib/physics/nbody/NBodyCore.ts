/**
 * 平面上 N 顆星互相吸引。純物理，不碰 DOM。單位裡 G = 1。
 *
 * 三個決定是整頁的地基，動了其中一個，另外兩個也要重驗：
 *
 * 1. **Velocity Verlet（kick–drift–kick），不用 Euler。** 它是辛積分器：能量只在真值附近
 *    小幅來回，不會單向漂走。用 Euler 的話，圓軌道幾圈就往外螺旋，
 *    「不碰它，它會一直這樣跑」就變成假的。
 * 2. **固定的時間步長。** 同樣的開頭、同樣的手勢，每次都要得到逐位元相同的結果，
 *    兩個宇宙的差別才真的只來自那百萬分之一。所以 step() 裡只有加減乘除和 sqrt
 *    （IEEE 規定要精確捨入），沒有 sin、cos、pow，換一個瀏覽器也不會變。
 * 3. **軟化長度 ε。** 1/r² 在兩顆星貼近時會發散，固定步長會炸開，所以改算 r² + ε²。
 *    位能用同一個 ε，軟化後的系統才有真正守恆的能量，漂移讀數才有意義。
 */
export const G = 1;

/** 手指是一團有厚度的重力，不是一個點：星星可以從指尖穿過去，不會被彈成砲彈 */
export const HAND_SOFTENING = 0.16;

export interface BodyInit {
  mass: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export class NBodyCore {
  count = 0;
  /** 位置、速度、質量。給畫面直接讀，不要從外面寫 */
  m = new Float64Array(0);
  px = new Float64Array(0);
  py = new Float64Array(0);
  vx = new Float64Array(0);
  vy = new Float64Array(0);
  time = 0;

  private ax = new Float64Array(0);
  private ay = new Float64Array(0);
  private handX = 0;
  private handY = 0;
  private handMass = 0;
  private energy0 = 0;

  constructor(
    bodies: readonly BodyInit[],
    readonly softening = 0.01,
  ) {
    this.load(bodies);
    this.centre();
    this.accelerate();
    this.rebase();
  }

  private load(bodies: readonly BodyInit[]): void {
    this.count = bodies.length;
    this.m = Float64Array.from(bodies, (b) => b.mass);
    this.px = Float64Array.from(bodies, (b) => b.x);
    this.py = Float64Array.from(bodies, (b) => b.y);
    this.vx = Float64Array.from(bodies, (b) => b.vx);
    this.vy = Float64Array.from(bodies, (b) => b.vy);
    this.ax = new Float64Array(this.count);
    this.ay = new Float64Array(this.count);
  }

  /** 移到質心座標：總動量不是零的話，整群星會慢慢飄出畫面 */
  private centre(): void {
    const { count: n, m, px, py, vx, vy } = this;
    let total = 0;
    let cx = 0;
    let cy = 0;
    let ux = 0;
    let uy = 0;
    for (let i = 0; i < n; i++) {
      total += m[i];
      cx += m[i] * px[i];
      cy += m[i] * py[i];
      ux += m[i] * vx[i];
      uy += m[i] * vy[i];
    }
    if (!total) return;
    for (let i = 0; i < n; i++) {
      px[i] -= cx / total;
      py[i] -= cy / total;
      vx[i] -= ux / total;
      vy[i] -= uy / total;
    }
  }

  private accelerate(): void {
    const { count: n, m, px, py, ax, ay } = this;
    const eps2 = this.softening * this.softening;
    ax.fill(0);
    ay.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = px[j] - px[i];
        const dy = py[j] - py[i];
        const r2 = dx * dx + dy * dy + eps2;
        const s = G / (r2 * Math.sqrt(r2));
        ax[i] += s * m[j] * dx;
        ay[i] += s * m[j] * dy;
        ax[j] -= s * m[i] * dx;
        ay[j] -= s * m[i] * dy;
      }
    }
    if (this.handMass <= 0) return;
    for (let i = 0; i < n; i++) {
      const dx = this.handX - px[i];
      const dy = this.handY - py[i];
      const r2 = dx * dx + dy * dy + HAND_SOFTENING * HAND_SOFTENING;
      const s = (G * this.handMass) / (r2 * Math.sqrt(r2));
      ax[i] += s * dx;
      ay[i] += s * dy;
    }
  }

  /**
   * 手指現在在哪、多重。它吸得動星星，星星拉不動它，所以手在的時候能量不守恆，
   * 這是正常的。手拿開（質量歸零）的那一刻重新記一次能量，之後的漂移才算數。
   */
  hand(x: number, y: number, mass: number): void {
    const leaving = this.handMass > 0 && mass <= 0;
    this.handX = x;
    this.handY = y;
    this.handMass = mass;
    if (!leaving) return;
    this.accelerate();
    this.rebase();
  }

  step(dt: number): void {
    const { count: n, px, py, vx, vy, ax, ay } = this;
    const half = dt * 0.5;
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * half;
      vy[i] += ay[i] * half;
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
    }
    this.accelerate();
    for (let i = 0; i < n; i++) {
      vx[i] += ax[i] * half;
      vy[i] += ay[i] * half;
    }
    this.time += dt;
  }

  /** 丟一顆新的進來。不重算質心：畫面不能因為多一顆就跳一下 */
  add(body: BodyInit): void {
    this.load([...this.bodies(), body]);
    this.accelerate();
    this.rebase();
  }

  /** 把第一顆星往右挪一點點。只有這裡會讓兩個宇宙不一樣 */
  nudge(dx: number): void {
    this.px[0] += dx;
    this.accelerate();
    this.rebase();
  }

  /** 一模一樣的另一份，拿去偷看接下來會怎樣 */
  clone(): NBodyCore {
    const copy = new NBodyCore([], this.softening);
    copy.load(this.bodies());
    copy.accelerate();
    copy.rebase();
    return copy;
  }

  bodies(): BodyInit[] {
    return Array.from(this.m, (mass, i) => ({
      mass,
      x: this.px[i],
      y: this.py[i],
      vx: this.vx[i],
      vy: this.vy[i],
    }));
  }

  energy(): number {
    const { count: n, m, px, py, vx, vy } = this;
    const eps2 = this.softening * this.softening;
    let e = 0;
    for (let i = 0; i < n; i++) {
      e += 0.5 * m[i] * (vx[i] * vx[i] + vy[i] * vy[i]);
      for (let j = i + 1; j < n; j++) {
        const dx = px[j] - px[i];
        const dy = py[j] - py[i];
        e -= (G * m[i] * m[j]) / Math.sqrt(dx * dx + dy * dy + eps2);
      }
    }
    return e;
  }

  private rebase(): void {
    this.energy0 = this.energy();
  }

  /** |E − E₀| / |E₀|，積分器準不準就看它。手在的時候沒有意義 */
  drift(): number {
    return Math.abs((this.energy() - this.energy0) / (this.energy0 || 1));
  }

  angularMomentum(): number {
    const { m, px, py, vx, vy } = this;
    return m.reduce((sum, mass, i) => sum + mass * (px[i] * vy[i] - py[i] * vx[i]), 0);
  }

  /**
   * 第 i 顆是不是已經被甩掉、不會回來了。三件事都要成立：
   * 沒有跟任何一顆互相繞著（不然被甩掉的其實是別人，它只是跟著伴一起走）、
   * 離其他星夠遠而且正在往外飛、速度超過其他星一起拉它的逃脫速度。
   */
  escaped(i: number, far = 2.6): boolean {
    const { count: n, m, px, py, vx, vy } = this;
    let rest = 0;
    let cx = 0;
    let cy = 0;
    let ux = 0;
    let uy = 0;
    let pull = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = px[j] - px[i];
      const dy = py[j] - py[i];
      const wx = vx[j] - vx[i];
      const wy = vy[j] - vy[i];
      const r = Math.sqrt(dx * dx + dy * dy);
      if (0.5 * (wx * wx + wy * wy) * r < G * (m[i] + m[j])) return false;
      pull += (G * m[j]) / r;
      rest += m[j];
      cx += m[j] * px[j];
      cy += m[j] * py[j];
      ux += m[j] * vx[j];
      uy += m[j] * vy[j];
    }
    if (!rest) return false;
    const dx = px[i] - cx / rest;
    const dy = py[i] - cy / rest;
    const wx = vx[i] - ux / rest;
    const wy = vy[i] - uy / rest;
    // 手還在的話，它也會拉一把，而且還會動：兩個門檻都抓寬一點
    const away = this.handMass > 0 ? far * 1.5 : far;
    if (dx * dx + dy * dy < away * away || dx * wx + dy * wy <= 0) return false;
    if (this.handMass > 0) pull += (4 * G * this.handMass) / Math.sqrt((px[i] - this.handX) ** 2 + (py[i] - this.handY) ** 2);
    return 0.5 * (wx * wx + wy * wy) > pull * (1 + m[i] / rest);
  }

  /**
   * 第 i 顆被甩到很遠，要多久才繞得回來（模擬時間）。把其他星當成一顆，用克卜勒第三定律估一圈的週期；
   * 逃得掉就是 Infinity，沒有走遠就是 0。
   */
  absence(i: number, far = 2.6): number {
    const { count: n, m, px, py, vx, vy } = this;
    let rest = 0;
    let [cx, cy, ux, uy] = [0, 0, 0, 0];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      if (Math.hypot(px[j] - px[i], py[j] - py[i]) < far * 0.7) return 0;
      rest += m[j];
      cx += m[j] * px[j];
      cy += m[j] * py[j];
      ux += m[j] * vx[j];
      uy += m[j] * vy[j];
    }
    if (!rest) return 0;
    const dx = px[i] - cx / rest;
    const dy = py[i] - cy / rest;
    const wx = vx[i] - ux / rest;
    const wy = vy[i] - uy / rest;
    const r = Math.hypot(dx, dy);
    if (r < far || dx * wx + dy * wy <= 0) return 0;
    const pull = G * (rest + m[i]);
    const size = 1 / (2 / r - (wx * wx + wy * wy) / pull);
    return size > 0 ? 2 * Math.PI * Math.sqrt((size * size * size) / pull) : Infinity;
  }
}
