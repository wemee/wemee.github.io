/**
 * 易辛模型這一課的物理，不碰 DOM。L×L 個小磁針，左右、上下頭尾相接；Metropolis 一次試翻一根：
 * 翻了會比較合群就翻，比較不合群就照 e^(−ΔE/T) 的機會翻。能量用 J、溫度用 J/k_B。
 */

/** 臨界溫度，無限大格子的精確值（Onsager，1944） */
export const T_CRITICAL = 2 / Math.log(1 + Math.SQRT2);

/** 無限大格子平衡時的磁化，精確式。多數派佔的比例是 (1 + 它) / 2 */
export const exactMagnetization = (t: number) => (t >= T_CRITICAL ? 0 : (1 - Math.sinh(2 / t) ** -4) ** (1 / 8));

/** 邊長是 2 的次方，找鄰居才能用位元遮罩，不必取餘數 */
export const SIDE = 128;
const N = SIDE * SIDE;
const ROW = N - SIDE;
const COL = SIDE - 1;

export type Start = 'random' | 'up' | 'down';

export class Ising {
  readonly spins = new Int8Array(N);
  /** Σs 與總能量都是整數，邊翻邊加，跑再久也不會有誤差 */
  private sum = 0;
  private bonds = 0;
  private temperature = 1;
  private seed: number;
  /** 試翻要抽中多小的 32 位元整數才算數，用 (s·鄰居和 + 4) / 2 查 */
  private readonly accept = new Float64Array(5);
  private hot: { x: number; y: number; r2: number } | null = null;

  constructor(seed = 1, start: Start = 'random') {
    this.seed = seed | 0;
    this.t = 1.5;
    this.reset(start);
  }

  /** mulberry32 的整數版，一次試翻只要一兩個 */
  private roll(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  reset(start: Start) {
    for (let i = 0; i < N; i++) this.spins[i] = start === 'up' ? 1 : start === 'down' ? -1 : this.roll() & 1 ? 1 : -1;
    this.recount();
  }

  /** 從頭數一遍。只在整片換掉時用 */
  private recount() {
    const s = this.spins;
    this.sum = 0;
    this.bonds = 0;
    for (let i = 0; i < N; i++) {
      this.sum += s[i];
      this.bonds += s[i] * (s[(i & ROW) | ((i + 1) & COL)] + s[(i + SIDE) & (N - 1)]);
    }
  }

  get t() {
    return this.temperature;
  }
  set t(t: number) {
    this.temperature = t;
    for (let i = 0; i < 5; i++) this.accept[i] = Math.min(1, Math.exp((-2 * (i * 2 - 4)) / t)) * 2 ** 32;
  }

  /** −1～1 */
  get magnetization() {
    return this.sum / N;
  }
  /** 多數派佔幾成，0.5～1 */
  get majority() {
    return (1 + Math.abs(this.magnetization)) / 2;
  }
  /** 每根磁針的能量，全部對齊是 −2 */
  get energy() {
    return -this.bonds / N;
  }

  /** 手指按著的地方溫度無限高。x、y、r 是格子座標；null 就是放開 */
  heat(spot: { x: number; y: number; r: number } | null) {
    this.hot = spot && { x: spot.x, y: spot.y, r2: spot.r * spot.r };
  }

  /** 平均每根試翻 amount 次。回傳翻了幾根 */
  sweep(amount = 1): number {
    const { spins: s, accept, hot } = this;
    let flips = 0;
    let { sum, bonds } = this;
    for (let n = Math.round(N * amount); n > 0; n--) {
      const i = this.roll() & (N - 1);
      const near = s[(i & ROW) | ((i + 1) & COL)] + s[(i & ROW) | ((i - 1) & COL)] + s[(i + SIDE) & (N - 1)] + s[(i - SIDE) & (N - 1)];
      const agree = s[i] * near;
      let turn: boolean;
      // 溫度無限高就是丟銅板。要是每次都翻，整塊會一起閃，不會變成雜訊
      if (hot && ((i & COL) - hot.x) ** 2 + ((i >> 7) - hot.y) ** 2 < hot.r2) turn = this.roll() < 2 ** 31;
      else turn = agree <= 0 || this.roll() < accept[(agree + 4) >> 1];
      if (turn) {
        sum -= 2 * s[i];
        bonds -= 2 * agree;
        s[i] = -s[i] as 1 | -1;
        flips++;
      }
    }
    this.sum = sum;
    this.bonds = bonds;
    return flips;
  }

  /** 用手指硬翻一根 */
  flip(x: number, y: number) {
    const i = ((y & COL) * SIDE) | (x & COL);
    const s = this.spins;
    const near = s[(i & ROW) | ((i + 1) & COL)] + s[(i & ROW) | ((i - 1) & COL)] + s[(i + SIDE) & (N - 1)] + s[(i - SIDE) & (N - 1)];
    this.sum -= 2 * s[i];
    this.bonds -= 2 * s[i] * near;
    s[i] = -s[i] as 1 | -1;
  }
}

/* ---------------- 慢慢加熱 ---------------- */

/** 這條曲線的溫度軸，51 點 */
export const HEATING = { from: 1, to: 3.5, points: 51 } as const;
const temperatureAt = (i: number) => HEATING.from + ((HEATING.to - HEATING.from) * i) / (HEATING.points - 1);

/**
 * 從全部站同一邊的低溫慢慢往上加熱，每一格溫度先等它安定，再量多數派佔幾成。
 * 一定要往上：從亂的狀態降溫，磁區來不及長成一整片，量到的是「還沒安定」，不是那個溫度該有的樣子。
 * 越靠近臨界溫度安定得越慢，所以那一段多等一點。
 */
export class Heating {
  /** 量好的點，多數派佔幾成 */
  readonly curve: number[] = [];
  private left = 0;
  private waiting = true;
  private total = 0;
  private count = 0;

  constructor(readonly model: Ising) {
    model.reset(model.magnetization < 0 ? 'down' : 'up');
    this.next();
  }

  private get plan(): [wait: number, measure: number] {
    const near = Math.abs(this.model.t - 2.3);
    return near < 0.16 ? [260, 160] : near < 0.5 ? [90, 90] : [30, 40];
  }
  private next() {
    this.model.t = temperatureAt(this.curve.length);
    this.waiting = true;
    this.left = this.plan[0];
  }

  get done() {
    return this.curve.length >= HEATING.points;
  }

  /** 跑 sweeps 次掃描 */
  run(sweeps: number) {
    for (; sweeps > 0 && !this.done; sweeps--) {
      this.model.sweep();
      if (!this.waiting) {
        this.total += this.model.majority;
        this.count++;
      }
      if (--this.left > 0) continue;
      if (this.waiting) {
        this.waiting = false;
        this.total = this.count = 0;
        this.left = this.plan[1];
      } else {
        this.curve.push(this.total / this.count);
        if (!this.done) this.next();
      }
    }
  }
}
