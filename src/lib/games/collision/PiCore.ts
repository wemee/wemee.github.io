/**
 * 兩塊鋼和一面牆：完全彈性、沒有摩擦，小的先靜止、大的從右邊撞過來。
 *
 * 撞得最密的時候，真實時間裡一毫秒可以有上百萬次，用時間步長一定會漏。這裡用「攤開」的算法：
 * 位置乘上 √質量之後，兩塊的狀態是夾角 θ = arctan(√(小/大)) 的楔形裡的一個點，每撞一次就像光在
 * 鏡子上反射。把鏡子一面一面攤開，反射就變成一條直線，直線跨過第 k 個 θ 就是第 k 次碰撞。
 * 所以任何時刻的位置和次數都有公式，撞三百萬次也不會累積誤差。
 *
 * 狀態只記那條直線走到哪，不記時間：擠最緊的那一刻，時間的有效位數不夠用。
 */

/** 第 level 次加重是 100 的幾次方 */
export const MAX_LEVEL = 6;
export const ratioOf = (level: number) => 100 ** level;

/** 相鄰兩次碰撞在攤開圖上隔的角度 */
export const thetaOf = (ratio: number) => Math.atan(1 / Math.sqrt(ratio));

/** 總共會撞幾次：π 裡塞得下幾個 θ，剛好塞滿的最後一次不算（那要等到無限久以後） */
export function totalHits(ratio: number): number {
  const fits = Math.PI / thetaOf(ratio);
  // 質量比 1 和 3 時剛好整除，浮點數會多出一點點零頭
  return Math.ceil(fits - 1e-7) - 1;
}

export interface Setup {
  /** 大的是小的幾倍重 */
  ratio: number;
  /** 小的離牆多遠 */
  gap: number;
  /** 大的離牆多遠（已扣掉小的寬度） */
  start: number;
  /** 大的一開始的速度（往牆的方向） */
  speed: number;
}

export interface Pose {
  /** 小的離牆多遠、大的離牆多遠（已扣掉小的寬度） */
  small: number;
  big: number;
  /** 正的是離開牆 */
  smallV: number;
  bigV: number;
}

/** 撞最密時，每秒最多讓次數長大成幾倍（自然對數）。太大聽不出加速，太小會拖 */
const GROWTH = 3.4;
/** 前後各幾次照真實時間撞，不放慢 */
const FREE_HITS = 5;

export class PiRun {
  readonly theta: number;
  readonly total: number;
  /** √質量比 */
  private readonly root: number;
  /** 攤開後那條直線走到哪：從右邊的正數一路減到負數，0 是擠最緊的時候 */
  private along: number;
  /** 撞了幾次 */
  count = 0;
  /** 現在放慢幾倍，1 是真實速度 */
  slow = 1;
  /** 畫面上每秒撞幾次，聲音用 */
  rate = 0;

  constructor(readonly setup: Setup) {
    const { ratio, gap, start, speed } = setup;
    if (!(ratio >= 1 && gap > 0 && start > gap && speed > 0)) throw new Error('起始位置不合理');
    this.root = Math.sqrt(ratio);
    this.theta = thetaOf(ratio);
    this.total = totalHits(ratio);
    this.along = this.root * start;
  }

  get done() {
    return this.count >= this.total;
  }

  /** 第 k 次撞的是誰：奇數是兩塊互撞，偶數是小的撞牆 */
  static kind(k: number): 'block' | 'wall' {
    return k % 2 ? 'block' : 'wall';
  }

  /** 攤開後的角度，0 → π；除以 θ 就是撞了幾次 */
  private get turned() {
    return Math.atan2(this.setup.gap, this.along) / this.theta;
  }

  /** 前進 seconds 秒的「畫面時間」，回傳這段裡多撞了幾次。realtime 就完全不放慢 */
  advance(seconds: number, realtime = false): number {
    const before = this.count;
    const { gap, speed } = this.setup;
    // 次數一瞬間可以翻倍，切細一點放慢的倍率才跟得上
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const turned = this.turned;
      const natural = (speed * this.root * gap) / (gap * gap + this.along * this.along) / this.theta;
      const limit = GROWTH * (Math.min(turned, Math.PI / this.theta - turned) + FREE_HITS);
      this.slow = realtime ? 1 : Math.hypot(1, natural / limit);
      this.rate = natural / this.slow;
      this.along -= (this.root * speed * seconds) / steps / this.slow;
    }
    this.count = Math.min(this.total, Math.floor(this.turned + 1e-9));
    return this.count - before;
  }

  pose(): Pose {
    const { gap, speed } = this.setup;
    const { count, theta, root } = this;
    const turned = this.turned * theta;
    const even = count % 2 === 0;
    // 把攤開的角度折回楔形裡；相減會吃掉有效位數，夾一下避免穿過去
    const inside = even ? turned - count * theta : (count + 1) * theta - turned;
    const angle = Math.min(Math.max(inside, 0), theta);
    const far = Math.hypot(gap, this.along);
    const heading = even ? Math.PI - count * theta : (count + 1) * theta - Math.PI;
    return {
      small: far * Math.sin(angle),
      big: (far * Math.cos(angle)) / root,
      smallV: root * speed * Math.sin(heading),
      bigV: speed * Math.cos(heading),
    };
  }
}

/* ---------------- 把前提弄壞 ---------------- */

export interface World {
  ratio: number;
  /** 恢復係數：1 是完全彈性，兩塊互撞和撞牆都用同一個 */
  bounce?: number;
  /** 動摩擦係數 */
  friction?: number;
}

export interface Trace {
  hits: number;
  /** escaped：小的追不上了。stuck：越撞越密，永遠撞不完。rest：被摩擦力停在半路 */
  end: 'escaped' | 'stuck' | 'rest';
  /** 每次碰撞後的 (√大·V, √小·v)，除以一開始的大小；第 0 點是撞之前 */
  points: { x: number; y: number }[];
}

const G = 9.8;
/** 大的一開始離牆 1 公尺、小的 0.2 公尺，每秒 1 公尺滑過去 */
const BENCH = { small: 0.2, big: 1, speed: 1 };

/**
 * 一次一次算到不撞為止。沒有公式可以用（有摩擦、不夠彈）的時候靠這個，也拿來驗證上面的公式。
 * 不夠彈的時候會越撞越小步、永遠撞不完，剩下的速度小於 still 就不再往下算；有摩擦的會真的停住，不看 still。
 */
export function trace({ ratio, bounce = 1, friction = 0 }: World, limit = 6000, still = 1e-6): Trace {
  const root = Math.sqrt(ratio);
  const brake = friction * G;
  let small = BENCH.small;
  let big = BENCH.big;
  let v = 0;
  let V = -BENCH.speed;
  const points = [{ x: -1, y: 0 }];
  let hits = 0;

  while (hits < limit) {
    if (brake === 0) {
      // 沒有摩擦時兩種碰撞輪流發生，不必知道位置
      if (hits % 2 === 0 ? V >= v : v >= 0) return { hits, end: 'escaped', points };
    } else {
      const next = nextHit(small, big, v, V, brake);
      if (!next) return { hits, end: 'rest', points };
      ({ small, big, v, V } = next);
    }
    const wall = brake === 0 ? hits % 2 === 1 : big > small;
    if (wall) {
      v = -v * bounce;
      small = 0;
    } else {
      const drift = (ratio * V + v) / (ratio + 1);
      const apart = bounce * (v - V);
      V = drift + apart / (ratio + 1);
      v = V - apart;
    }
    hits++;
    points.push({ x: V / BENCH.speed, y: v / root / BENCH.speed });
    if (brake === 0 && Math.hypot(V, v / root) < still) return { hits, end: 'stuck', points };
  }
  return { hits, end: 'stuck', points };
}

/** 有摩擦時的下一次碰撞：每塊都等減速到停，把時間切在有人停下來的地方，每段解一次二次式 */
function nextHit(small: number, big: number, v: number, V: number, brake: number) {
  for (let segment = 0; segment < 3; segment++) {
    const av = -Math.sign(v) * brake;
    const aV = -Math.sign(V) * brake;
    const stop = Math.min(v ? Math.abs(v) / brake : Infinity, V ? Math.abs(V) / brake : Infinity);
    if (stop === Infinity) return null;
    const wall = v < 0 ? firstRoot(small, v, av) : Infinity;
    const block = v > V || (av > aV && big > small) ? firstRoot(big - small, V - v, aV - av) : Infinity;
    const t = Math.min(wall, block, stop);
    const at = {
      small: small + v * t + (av * t * t) / 2,
      big: big + V * t + (aV * t * t) / 2,
      v: v + av * t,
      V: V + aV * t,
    };
    if (t === wall) return { ...at, small: 0 };
    if (t === block) return { ...at, big: at.small };
    // 剛好停住的那塊要歸零，不然正負號會抖
    small = at.small;
    big = at.big;
    v = Math.abs(v) / brake === stop ? 0 : at.v;
    V = Math.abs(V) / brake === stop ? 0 : at.V;
  }
  return null;
}

/** gap + speed·t + accel·t²/2 = 0 最小的正根 */
function firstRoot(gap: number, speed: number, accel: number): number {
  if (gap <= 0) return speed < 0 ? 0 : Infinity;
  const inside = speed * speed - 2 * accel * gap;
  if (inside < 0) return Infinity;
  // 用這種寫法，accel 是 0 或很小時不會除出爆掉的數
  const t = (2 * gap) / (-speed + Math.sqrt(inside));
  return t > 0 ? t : Infinity;
}

/* ---------------- 鋼塊有多大 ---------------- */

const STEEL = 7850; // kg/m³
/** 這麼重的實心鋼，正方體邊長幾公尺 */
export const steelSide = (kg: number) => Math.cbrt(kg / STEEL);
