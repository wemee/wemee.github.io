/**
 * 環狀單線道上的車流：每台車用同一條跟車公式、同一組參數，沒有亂數、沒有劇本。
 * 塞車波是算出來的，不是演的（RingCore.test.ts 守著這件事）。純邏輯，單位一律公尺與秒。
 *
 * 公式：IDM（Intelligent Driver Model）
 *   Treiber, Hennecke & Helbing, Phys. Rev. E 62, 1805 (2000)，arXiv:cond-mat/0002177
 *   dv/dt = a [ 1 − (v/v0)^4 − (s* / s)² ]，  s* = s0 + v·T + v·Δv / (2√(ab))
 * 場景：22 台車、230 公尺的環、要大家開 30 km/h
 *   Sugiyama et al., New J. Phys. 10, 033001 (2008)
 * 定速車：Stern et al., Transp. Res. C 89, 205 (2018)，arXiv:1705.01693
 */

export const KMH = 3.6;

/** 每台車都一樣 */
export const DRIVER = {
  /** 期望車速：2008 年實驗請駕駛開的 30 km/h */
  v0: 30 / KMH,
  /** 跟車時距。原論文高速公路用 1.6 秒；這裡是市區低速、跟得比較緊 */
  T: 1,
  /** 停下來時和前車的距離 */
  s0: 2,
  /** 起步加速度、舒適減速度：原論文的值 */
  a: 0.73,
  b: 1.67,
  /** 車長 */
  length: 4.5,
} as const;

/** 點一下＝踩這麼用力、這麼久。1.5 m/s² 是平常停紅燈的力道 */
export const TAP = { decel: 1.5, seconds: 2 } as const;

export const RING = 230;
export const CARS = 22;
export const MIN_CARS = 12;
export const MAX_CARS = 26;

/** IDM 的加速度。gap 是和前車的淨距離，dv 是自己比前車快多少 */
export function idm(v: number, gap: number, dv: number, headway: number = DRIVER.T): number {
  const { v0, s0, a, b } = DRIVER;
  const want = s0 + Math.max(0, v * headway + (v * dv) / (2 * Math.sqrt(a * b)));
  return a * (1 - (v / v0) ** 4 - (want / Math.max(gap, 0.1)) ** 2);
}

/** n 台車平均分布時，大家能一起維持的車速 */
export function cruise(n: number, ring = RING): number {
  const gap = ring / n - DRIVER.length;
  let lo = 0;
  let hi: number = DRIVER.v0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (idm(mid, gap, 0) > 0) lo = mid;
    else hi = mid;
  }
  return lo;
}

export interface Car {
  /** 車頭位置，0～ring，往前增加 */
  x: number;
  v: number;
  /** 上一步的加速度 */
  a: number;
  /** 跟車時距，秒。大家都一樣；測試用它來檢查「只把距離留大」有沒有用 */
  headway: number;
  /** 被點到的，踩到這個時間為止 */
  brakeUntil: number;
  /** 煞車燈 */
  lit: boolean;
  /** 總共踩了幾次煞車（煞車燈亮起的次數） */
  brakes: number;
  /** 總共開了多遠 */
  odo: number;
}

export interface Snapshot {
  /** 平均、最慢、最快車速 m/s */
  mean: number;
  min: number;
  max: number;
  /** 幾台慢到幾乎停住（低於 5 km/h） */
  slow: number;
}

export const SLOW = 5 / KMH;

/** 一段車陣：連著幾台慢到幾乎停住的車 */
export interface Jam {
  /** 車陣中間在路上的哪裡 */
  center: number;
  /** 佔了多長的路，公尺 */
  length: number;
  cars: number;
}

export class RingCore {
  readonly ring = RING;
  cars: Car[] = [];
  time = 0;
  /** 第一次有人踩煞車之前是完美的勻速；浮點誤差會自己長成塞車，所以這段用解析解 */
  touched = false;
  /** 這一場塞車算在誰頭上：被點過的車。底片上的黃線、車上的黃點都看這個 */
  culprits = new Set<number>();
  /** 定速車：哪一台、開多快（m/s） */
  steady: { car: number; speed: number } | null = null;
  /** 某台車的煞車燈剛亮 */
  onBrake?: (car: number) => void;

  constructor(n = CARS) {
    this.reset(n);
  }

  /** 回到大家等距離、同速度。offset 是第 0 台的位置 */
  reset(n = this.cars.length, offset = 0): void {
    const v = cruise(n, this.ring);
    this.cars = Array.from({ length: n }, (_, i) => ({
      x: (offset + (i * this.ring) / n) % this.ring,
      v,
      a: 0,
      headway: DRIVER.T,
      brakeUntil: -1,
      lit: false,
      brakes: 0,
      odo: 0,
    }));
    this.time = 0;
    this.touched = false;
    this.culprits.clear();
    this.steady = null;
  }

  /** 前面那台。車的順序永遠不變（單線道，不能超車） */
  leader(i: number): number {
    return (i + 1) % this.cars.length;
  }

  /** 和前車的淨距離 */
  gap(i: number): number {
    const d = this.cars[this.leader(i)].x - this.cars[i].x;
    return (d <= 0 ? d + this.ring : d) - DRIVER.length;
  }

  /** 點一台車：踩兩秒煞車。blame 給 false 就不記名（塞車本來就在，不是它弄出來的） */
  tap(i: number, blame = true): void {
    this.cars[i].brakeUntil = this.time + TAP.seconds;
    this.touched = true;
    if (blame) this.culprits.add(i);
  }

  /** 讓一台車定速。speed 給 null 就還給一般駕駛 */
  hold(car: number, speed: number | null): void {
    this.steady = speed === null ? null : { car, speed };
    if (speed !== null) this.touched = true;
  }

  step(dt: number): void {
    const { cars, ring } = this;
    this.time += dt;
    if (!this.touched) {
      for (const car of cars) {
        car.x = (car.x + car.v * dt) % ring;
        car.odo += car.v * dt;
      }
      return;
    }

    // 先用同一瞬間的狀態算完所有加速度，再一起移動
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      let a = idm(car.v, this.gap(i), car.v - cars[this.leader(i)].v, car.headway);
      if (this.steady?.car === i) {
        // 一般駕駛的規則還在（不會撞），只是多一條：不超過定下來的車速，收油門也慢慢來
        a = Math.min(a, Math.max((this.steady.speed - car.v) * 0.6, -0.8));
      }
      if (this.time <= car.brakeUntil) a = Math.min(a, -TAP.decel);
      car.a = Math.max(a, -8);
    }
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const v = Math.max(0, car.v + car.a * dt);
      const moved = ((car.v + v) / 2) * dt;
      car.x = (car.x + moved) % ring;
      car.odo += moved;
      car.v = v;
      // 真的在減速，或停著還沒起步。兩個門檻分開，燈才不會在邊界上閃
      const lit = car.lit
        ? car.a < -0.12 || (v < 0.4 && car.a < 0.12)
        : car.a < -0.3 || (v < 0.15 && car.a < 0.12);
      if (lit && !car.lit) {
        car.brakes++;
        this.onBrake?.(i);
      }
      car.lit = lit;
    }
  }

  /** 現在塞成幾段，各在哪裡。點不只一台的話，可能會有兩段各走各的 */
  jams(): Jam[] {
    const { cars, ring } = this;
    const n = cars.length;
    const slow = (i: number) => cars[(i + n) % n].v < SLOW;
    const tails = cars.map((_, i) => i).filter((i) => slow(i) && !slow(i - 1));
    // 整圈都停住就沒有頭尾，當成一段
    if (!tails.length && slow(0)) tails.push(0);
    return tails.map((tail) => {
      let count = 0;
      let length = 0;
      while (count < n && slow(tail + count)) {
        length += this.gap((tail + count) % n) + DRIVER.length;
        count++;
      }
      return { cars: count, length, center: (cars[tail].x - DRIVER.length + length / 2 + ring) % ring };
    });
  }

  snapshot(): Snapshot {
    let sum = 0;
    let min = Infinity;
    let max = 0;
    let slow = 0;
    for (const { v } of this.cars) {
      sum += v;
      min = Math.min(min, v);
      max = Math.max(max, v);
      if (v < SLOW) slow++;
    }
    return { mean: sum / this.cars.length, min, max, slow };
  }
}
