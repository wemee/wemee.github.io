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
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** 頭尾相接，所以兩點之間最遠只有半圈 */
const apart = (d: number) => Math.min(Math.abs(d), SIDE - Math.abs(d));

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
  private touch: { x: number; y: number; r2: number; side: number } | null = null;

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

  /** 給 seed 就重演同一場 */
  reset(start: Start, seed?: number) {
    if (seed !== undefined) this.seed = seed | 0;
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

  /**
   * 手指按著的地方。x、y、r 是格子座標；null 就是放開。
   * 不給 side 是熱的：底下溫度無限高，不挑邊。給了 side 就是一塊強磁鐵：底下全部照它的方向站。
   */
  finger(spot: { x: number; y: number; r: number; side?: number } | null) {
    this.touch = spot && { x: spot.x, y: spot.y, r2: spot.r * spot.r, side: spot.side ?? 0 };
  }

  /** 平均每根試翻 amount 次。回傳翻了幾根 */
  sweep(amount = 1): number {
    const { spins: s, accept, touch } = this;
    let flips = 0;
    let { sum, bonds } = this;
    for (let n = Math.round(N * amount); n > 0; n--) {
      const i = this.roll() & (N - 1);
      const near = s[(i & ROW) | ((i + 1) & COL)] + s[(i & ROW) | ((i - 1) & COL)] + s[(i + SIDE) & (N - 1)] + s[(i - SIDE) & (N - 1)];
      const agree = s[i] * near;
      let turn: boolean;
      // 溫度無限高就是丟銅板。要是每次都翻，整塊會一起閃，不會變成雜訊
      if (touch && apart((i & COL) - touch.x) ** 2 + apart((i >> 7) - touch.y) ** 2 < touch.r2) turn = touch.side ? s[i] !== touch.side : this.roll() < 2 ** 31;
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

  /**
   * 兩派是不是都頭尾相接、各自繞成了一圈。這時中間的邊界是直的，沒有彎就沒有往內收的力氣，會一直僵著。
   * 沿著同一色往外走，記住走了多遠；走回同一格卻多走了一整圈，就是繞過去了。
   */
  get deadlocked(): boolean {
    const s = this.spins;
    const seen = new Uint8Array(N);
    const px = new Int16Array(N);
    const py = new Int16Array(N);
    const queue = new Uint16Array(N);
    const round = { up: false, down: false };
    for (let start = 0; start < N; start++) {
      if (seen[start]) continue;
      seen[start] = 1;
      queue[0] = start;
      for (let head = 0, tail = 1; head < tail; head++) {
        const i = queue[head];
        for (const [dx, dy] of STEPS) {
          const j = ((i + dy * SIDE) & ROW) | ((i + dx) & COL);
          if (s[j] !== s[start]) continue;
          if (!seen[j]) {
            seen[j] = 1;
            px[j] = px[i] + dx;
            py[j] = py[i] + dy;
            queue[tail++] = j;
          } else if (px[j] !== px[i] + dx || py[j] !== py[i] + dy) round[s[i] > 0 ? 'up' : 'down'] = true;
        }
      }
    }
    return round.up && round.down;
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

/* ---------------- 訪客畫的線 ---------------- */

/** 一條線最大的一次下跌。陡不陡、崖在哪都照它自己的高低算：起筆低一點的懸崖還是懸崖 */
function plunge(curve: ArrayLike<number>) {
  let peak = 0;
  let from = 0;
  let size = 0;
  for (let i = 1; i < curve.length; i++) {
    if (curve[i] > curve[peak]) peak = i;
    if (curve[peak] - curve[i] > size) [from, size] = [peak, curve[peak] - curve[i]];
  }
  return {
    top: curve[from],
    bottom: curve[from] - size,
    size,
    /** 跌完 part（0 還在頂、1 到底了）的那個溫度。沒有跌就不能問 */
    at(part: number) {
      const level = curve[from] - size * part;
      let i = from + 1;
      while (curve[i] > level) i++;
      return temperatureAt(i - (level - curve[i]) / (curve[i - 1] - curve[i]));
    },
  };
}

/**
 * 訪客猜的是哪一種線，決定判語怎麼講。
 *   short 垮掉的那一段沒畫到，畫到的都對
 *   steady、messy、same 平的：一直很齊、一直很亂、不上不下
 *   up 越熱越齊；climbs 有掉下來，但中間又往上爬
 *   slow 慢慢散；shallow 有懸崖但沒掉到底；low 有懸崖但冷的時候不夠齊
 *   early、late、right 懸崖畫對了，位置早了、晚了、剛好
 */
export type Guess = 'short' | 'steady' | 'messy' | 'same' | 'up' | 'climbs' | 'slow' | 'shallow' | 'low' | 'early' | 'late' | 'right';

export function readGuess(guess: ArrayLike<number> & { from?: number; to?: number }, real: ArrayLike<number>): Guess {
  const { from = 0, to = guess.length - 1 } = guess;
  const drop = plunge(guess);
  const climb = plunge(Array.from(guess, (v) => -v)).size;
  const cliff = plunge(real).at(0.5);
  /** 高低差不到這麼多，就是手在抖，算平的 */
  const FLAT = 0.12;
  if (drop.size < FLAT && climb < FLAT) {
    let level = 0;
    let off = 0;
    for (let i = from; i <= to; i++) {
      level += guess[i] / (to - from + 1);
      off += Math.abs(guess[i] - real[i]) / (to - from + 1);
    }
    // 沒畫到的地方他沒說，不能算他錯
    if (off < 0.08 && (temperatureAt(to) < cliff || temperatureAt(from) > cliff)) return 'short';
    return level > 0.8 ? 'steady' : level < 0.65 ? 'messy' : 'same';
  }
  if (climb > drop.size / 2) return drop.size < FLAT ? 'up' : 'climbs';
  if (drop.at(0.8) - drop.at(0.2) > 0.6) return 'slow';
  if (drop.bottom > 0.7) return 'shallow';
  if (drop.top < 0.8) return 'low';
  const late = drop.at(0.5) - cliff;
  return Math.abs(late) < 0.13 ? 'right' : late > 0 ? 'late' : 'early';
}

/* ---------------- 急冷 ---------------- */

/**
 * 機器自己演的那幾場：挑過的種子，倒得最快的幾場，兩種顏色輪流贏，第一場只要 680 次掃描。
 * 規則沒有動，只是不讓剛進門的人等到一場僵局。
 */
export const SHOWS = [160, 1, 125, 90];

/** 僵住時手指是一塊磁鐵：按住 held 秒之後半徑幾格。可以長到半圈，所以不管按在哪、條有多寬，按住就一定切得斷 */
export const magnetReach = (held: number, tip = 14) => Math.min(SIDE / 2, tip + held * 20);

/** 一局急冷：盯著誰贏，和有沒有僵住 */
export class Quench {
  sweeps = 0;
  /** 現在僵著 */
  locked = false;
  /** 僵過 */
  stuck = false;
  private next = 0;
  private tied = false;
  /** 連著幾次看到一樣的結果 */
  private streak = 0;

  constructor(private readonly model: Ising) {}

  /** 模型又掃了幾次之後叫一次。僵住了、又鬆開了、分出勝負了，各回報一次 */
  watch(sweeps: number): 'locked' | 'freed' | 'won' | null {
    this.sweeps += sweeps;
    if (this.model.majority > 0.965) return 'won';
    if (this.sweeps < this.next) return null;
    this.next = this.sweeps + 50;
    // 誰繞成一圈在很早就定了，可是那時邊界還彎彎的，說它僵住沒人信；等三秒，拉直了再說
    const tied = this.model.deadlocked;
    this.streak = tied === this.tied ? this.streak + 1 : 1;
    this.tied = tied;
    // 只切開一條縫會自己黏回去，要斷得夠開才算
    if (this.locked && !tied && this.streak >= 3) {
      this.locked = false;
      return 'freed';
    }
    if (!this.locked && tied && this.streak >= 6 && this.sweeps >= 900) {
      this.locked = this.stuck = true;
      return 'locked';
    }
    return null;
  }
}
