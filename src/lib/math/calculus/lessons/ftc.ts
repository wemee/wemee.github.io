/**
 * 第 4 課的數學：一座玻璃缸，一個水龍頭，一隻鴨子。
 * f 是水龍頭開多大（公升／秒，負的是放水），F 是缸裡有多少水。
 * 每一步都只做 F += f·dt，所以不管是誰在帶（水龍頭或鴨子），兩條線永遠互為導數與積分。
 */

export const DT = 1 / 60;
/** 水龍頭最多開多大 */
export const FLOW = 1.6;
/** 缸有多高 */
export const CAP = 6;
/** 快滿、快空的時候水龍頭自己關小，跟馬桶水箱的浮球一樣。差 1 公升就開始管 */
const EASE = 0.4;

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

export type Driver = 'valve' | 'duck';

export class Tank {
  /** 第 i 格是第 i·DT 秒：f[i] 管的是從 F[i] 到 F[i+1] */
  readonly f: number[] = [];
  readonly F: number[];
  flow = 0;
  /** 抓著鴨子的手在多高（濾掉滑鼠一格一格的抖動，斜率才不會毛毛的） */
  private hand: number;

  constructor(level = 1) {
    this.F = [level];
    this.hand = level;
  }

  get level(): number {
    return this.F[this.F.length - 1];
  }
  /** 走了幾秒 */
  get time(): number {
    return this.f.length * DT;
  }

  /** 手在水龍頭上：want 是手想開多大 */
  valve(want: number): void {
    this.write(want);
    this.hand = this.level;
  }

  /** 手在鴨子上：want 是手的高度。水有重量，鴨子會慢一點點跟上，速度才不會亂跳 */
  duck(want: number): void {
    const pull = 11;
    this.hand += (clamp(want, 0, CAP) - this.hand) * 0.22;
    const push = pull * pull * (this.hand - this.level) - 2 * pull * this.flow;
    this.write(this.flow + push * DT);
  }

  private write(want: number): void {
    const f = clamp(want, Math.max(-FLOW, -this.level / EASE), Math.min(FLOW, (CAP - this.level) / EASE));
    this.flow = f;
    this.f.push(f);
    this.F.push(this.level + f * DT);
  }
}

/* ------------------------------------------------ 兩題考試 */

const smooth = (k: number) => {
  const t = clamp(k, 0, 1);
  return t * t * (3 - 2 * t);
};

/** [從第幾秒, 開多大]，每一段之間用 0.5 秒轉過去 */
type Plan = readonly (readonly [number, number])[];
const TURN = 0.5;
const follow = (plan: Plan, t: number): number => {
  let v = plan[0][1];
  for (const [at, next] of plan.slice(1)) v += (next - v) * smooth((t - at) / TURN);
  return v;
};

export interface Exam {
  driver: Driver;
  seconds: number;
  /** 一開始缸裡有多少水 */
  start: number;
  /** 正確答案：第 i 格的 f 與 F */
  f: number[];
  F: number[];
  /** 平均差多少以內算過 */
  pass: number;
}

function exam(driver: Driver, seconds: number, start: number, plan: Plan, pass: number): Exam {
  const tank = new Tank(start);
  for (let i = 0; i < seconds / DT; i++) tank.valve(follow(plan, i * DT));
  return { driver, seconds, start, f: tank.f, F: tank.F, pass };
}

/** 第一題給水位，只能動水龍頭：等速上升、停住、下降、再慢慢上升 */
export const LEVEL_EXAM = exam('valve', 11, 1, [[0, 0], [0.8, 1.1], [3.4, 0], [5, -1.2], [7.2, 0.7]], 0.4);
/** 第二題給水龍頭，只能動鴨子：開、關、放水、關 */
export const FLOW_EXAM = exam('duck', 10.5, 1.2, [[0, 0], [0.8, 1], [3.8, 0], [5.4, -1], [8.2, 0]], 0.36);

/** 平均差多少。考水位就比水位，考水龍頭就比水龍頭 */
export function score(tank: Tank, e: Exam): number {
  const [mine, right] = e.driver === 'valve' ? [tank.F, e.F] : [tank.f, e.f];
  const n = Math.min(mine.length, right.length);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs(mine[i] - right[i]);
  return sum / n;
}

/** 考完，老師圈哪裡、寫什麼 */
export interface Slip {
  /** 圈在第幾格 */
  i: number;
  text: string;
}

/** 開錯多久才算一個錯：太短的只是手抖 */
const SPAN = Math.round(0.9 / DT);

/**
 * 錯在哪裡。水位差最多的地方通常只是「剩下來的」，真正出錯是更早、水龍頭開得不對的那一段，
 * 所以考水龍頭要往回找是哪一段把水位推歪的；考鴨子比的就是水龍頭，直接找差最多的一段。
 */
export function slip(tank: Tank, e: Exam): Slip {
  const n = Math.min(tank.f.length, e.f.length);
  const off = Array.from({ length: n }, (_, i) => tank.f[i] - e.f[i]);
  let [from, to, way] = [0, n, 0];
  if (e.driver === 'valve') {
    const gap = (i: number) => tank.F[i] - e.F[i];
    to = off.reduce((best, _, i) => (Math.abs(gap(i + 1)) > Math.abs(gap(best)) ? i + 1 : best), 1);
    way = Math.sign(gap(to));
    // 從上一次還對得準的地方開始算
    from = to;
    while (from > 0 && gap(from) * way > 0) from--;
  }
  const size = Math.min(SPAN, to - from);
  let [i, worst, sum] = [from, -1, 0];
  for (let k = from; k < to; k++) {
    sum += off[k] - (k - size >= from ? off[k - size] : 0);
    if (k - from < size - 1) continue;
    const bad = way ? sum * way : Math.abs(sum);
    if (bad > worst) [worst, i] = [bad, k - (size >> 1)];
  }
  const half = size >> 1;
  const mean = (list: number[]) => list.slice(Math.max(i - half, 0), i + half + 1).reduce((a, v, _, { length }) => a + v / length, 0);
  const [mine, right] = [mean(tank.f), mean(e.f)];
  return { i, text: advise(e.driver, mine, right) };
}

/** 手機的紙邊只放得下一行：都不要超過 18 個字 */
function advise(driver: Driver, mine: number, right: number): string {
  const valve = driver === 'valve';
  if (Math.abs(right) < 0.3) return valve ? '圈起來這段路是平的，要關' : '圈起來這段要關，鴨子別動';
  const up = right > 0;
  // 方向對，只是太用力
  if (mine * right > 0 && Math.abs(mine) > Math.abs(right)) {
    if (valve) return `圈起來這段${up ? '開太大' : '放太快'}，看路多陡`;
    return `圈起來這段拉太快，慢慢往${up ? '上' : '下'}`;
  }
  if (valve) return up ? '圈起來這段要開大，看路多陡' : '圈起來這段路往下，要放水';
  return up ? '圈起來這段要開，鴨子一路往上' : '圈起來這段要放，鴨子一路往下';
}
