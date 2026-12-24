/**
 * 骰子畫三角形的規則與統計，純函式。
 *
 * 每一個點都記成「離每個角各有多近」的比重（加起來是 1），不記座標：
 * 往一個角走一半，就是全部比重砍半、那個角再加一半。角搬家的時候點自己跟著走，不用重擲。
 */
export type Pt = readonly [number, number];
/** 角的編號。三個角：0 上、1 左下、2 右下；四個角：0 左上、1 左下、2 右下、3 右上 */
export type Corner = number;
export type Weights = readonly [number, number, number, number];

/** 擲到這裡紙就滿了 */
export const FULL = 12000;

/* ------------------------------------------------ 走一步 */

/** 規則只有這一行：往那個角走一半 */
export const toward = (w: Weights, corner: Corner): Weights =>
  [0, 1, 2, 3].map((i) => w[i] / 2 + (i === corner ? 0.5 : 0)) as unknown as Weights;

export const spot = (w: Weights, corners: readonly Pt[]): Pt => [
  corners.reduce((sum, c, i) => sum + w[i] * c[0], 0),
  corners.reduce((sum, c, i) => sum + w[i] * c[1], 0),
];

/** 紙上的位置 → 比重。只用前三個角算就夠了；在三角形外面，有的比重是負的 */
export function weigh([x, y]: Pt, [a, b, c]: readonly Pt[]): Weights {
  // 三個角被拖成一直線的時候不要除以 0
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) || 1e-6;
  const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
  const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
  return [1 - u - v, u, v, 0];
}

/* ------------------------------------------------ 骰子 */

export interface Rules {
  /** 幾個角 */
  sides: 3 | 4;
  /** 不准跟上一次同一個角 */
  noRepeat: boolean;
}

/** 骰子上的點數是哪個角。不算的（四個角時的 5、6）是 −1 */
export const cornerOf = (face: number, sides: 3 | 4): Corner => (sides === 3 ? Math.floor((face - 1) / 2) : face <= 4 ? face - 1 : -1);
/** 哪幾個點數會走去這個角 */
export const facesOf = (corner: Corner, sides: 3 | 4): number[] => (sides === 3 ? [corner * 2 + 1, corner * 2 + 2] : [corner + 1]);

/** 擲一次。不算的點數、不准的角就重擲，所以剩下的每個角機會還是一樣大 */
export function roll(die: () => number, { sides, noRepeat }: Rules, last: Corner = -1): { face: number; corner: Corner } {
  for (;;) {
    const face = die();
    const corner = cornerOf(face, sides);
    if (corner >= 0 && !(noRepeat && corner === last)) return { face, corner };
  }
}

/* ------------------------------------------------ 一片點 */

/** 走過的每一點。紅點被人拎走再放下，就從新的地方接著走（strays 記得從第幾點開始） */
export class Cloud {
  count = 0;
  at: Weights;
  last: Corner = -1;
  /** 最近一次把紅點放在哪、那時候已經有幾點 */
  start: { at: Weights; count: number };
  private readonly data: Float32Array;

  constructor(at: Weights, readonly size = FULL) {
    this.data = new Float32Array(size * 4);
    this.at = at;
    this.start = { at, count: 0 };
  }

  get full(): boolean {
    return this.count >= this.size;
  }
  step(corner: Corner): Weights {
    this.at = toward(this.at, corner);
    this.last = corner;
    if (!this.full) this.data.set(this.at, this.count++ * 4);
    return this.at;
  }
  point(i: number): Weights {
    return this.data.subarray(i * 4, i * 4 + 4) as unknown as Weights;
  }
  /** 把紅點放到別的地方。已經點上去的都留著 */
  drop(at: Weights): void {
    this.at = at;
    this.last = -1;
    this.start = { at, count: this.count };
  }
  clear(at: Weights = this.at): void {
    this.count = 0;
    this.drop(at);
  }
}

/* ------------------------------------------------ 地址：最後幾次擲的，就是落在哪個小三角 */

/** 最後一次在最前面：path[0] 決定大塊，path[1] 決定那一塊裡的哪一小塊…… */
export type Path = readonly Corner[];

/** 整個三角形照 path 縮 path.length 次之後，三個頂點在哪（比重）。最早擲的先縮 */
export function cell(path: Path): Weights[] {
  const whole: Weights[] = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
  return [...path].reverse().reduce((tri, corner) => tri.map((w) => toward(w, corner)), whole);
}

/** 所有長度是 depth 的地址 */
export const paths = (depth: number): Path[] =>
  depth === 0 ? [[]] : [0, 1, 2].flatMap((c) => paths(depth - 1).map((rest) => [c, ...rest]));

/**
 * 這個位置在哪個小三角裡。hole 是 true 表示走到 path 那一塊就掉進中間的洞了；三角形外面是 null。
 */
export function locate(at: Weights, depth: number): { path: Path; hole: boolean } | null {
  let w = [at[0], at[1], at[2]];
  if (Math.min(...w) < 0) return null;
  const path: Corner[] = [];
  while (path.length < depth) {
    const corner = w.findIndex((v) => v >= 0.5);
    if (corner < 0) return { path, hole: true };
    path.push(corner);
    w = w.map((v, i) => 2 * v - (i === corner ? 1 : 0));
  }
  return { path, hole: false };
}

/* ------------------------------------------------ 換你當骰子 */

/** 換你按這麼多下 */
export const PRESSES = 100;
/** 至少按這麼多下，才拿去比 */
export const ENOUGH = 40;
/** 真骰子擲幾輪來比 */
export const ROUNDS = 1000;

/** 跟上一次同一個角，總共幾次。點都從三角形裡面出發，所以這也就是三個最尖的小三角裡有幾點 */
export const repeats = (rolls: readonly Corner[]): number => rolls.reduce((n, r, i) => n + (i > 0 && r === rolls[i - 1] ? 1 : 0), 0);

/** 九格各有幾點：tally[最後一次][再前一次]。第一點沒有「再前一次」，不算 */
export function tally(rolls: readonly Corner[]): number[][] {
  const out = [0, 1, 2].map(() => [0, 0, 0]);
  for (let i = 1; i < rolls.length; i++) out[rolls[i]][rolls[i - 1]]++;
  return out;
}

export const dice = (n: number, next: () => number): Corner[] => Array.from({ length: n }, () => Math.floor(next() * 3));

/** 真骰子擲 rounds 輪、每輪 n 次，每一輪跟上一次同一個角幾次 */
export const rounds = (n: number, next: () => number, count = ROUNDS): number[] => Array.from({ length: count }, () => repeats(dice(n, next)));

export interface Verdict {
  side: 'few' | 'many' | 'same';
  /** 那幾輪真骰子裡，跟你一樣少（或一樣多）的有幾輪 */
  as: number;
  text: string;
}

/**
 * 跟同樣次數的真骰子比。只講那一千輪裡看得到的事，不說「你就是怎樣」：
 * 運氣好的骰子也會長得像人，像骰子的人也可能只是剛好。
 */
export function verdict(mine: number, real: readonly number[]): Verdict {
  const total = real.length;
  const less = real.filter((r) => r <= mine).length;
  const more = real.filter((r) => r >= mine).length;
  const side = less <= more ? 'few' : 'many';
  const as = Math.min(less, more);
  const word = side === 'few' ? '少' : '多';
  const all = `真骰子擲了 ${total.toLocaleString('en-US')} 輪`;
  if (as === 0) return { side, as, text: `${all}，沒有一輪這麼${word}。${side === 'few' ? '骰子不怕重複，你這次有點怕。' : '是故意的嗎？'}` };
  if (as <= total * 0.025) return { side, as, text: `${all}，只有 ${as} 輪這麼${word}。不能說骰子不會這樣，只能說很少。` };
  if (as <= total * 0.15) return { side, as, text: `${all}，有 ${as} 輪這麼${word}。有點偏，也可能只是運氣。` };
  return { side: 'same', as, text: `${all}，跟你差不多的一大堆。光看這一項，分不出你和骰子。` };
}

/* ------------------------------------------------ 紙上的話 */

/** 只講這時候畫面上看得到的事 */
export function remark(n: number, { sides, noRepeat }: Rules, square = true): string {
  if (n === 0) return sides === 3 ? '還沒擲。紅點在等骰子。' : '四個角。擲到 5、6 不算，重擲。';
  if (n < 12) return '東跳西跳，什麼都看不出來。';
  if (n < 80) return '還是很亂。按住骰子，會越擲越快。';
  if (n >= FULL) return `${FULL.toLocaleString('en-US')} 次，紙滿了。再擲就換一張。`;
  if (sides === 4 && !noRepeat) {
    if (n < 2500) return '四個角。猜猜看會長出什麼。';
    return square ? '塗滿了，什麼都沒有。' : '搬歪了才有深有淺，擺成正方形就全部塗滿。';
  }
  if (n < 500) return '好像有些地方一直沒有點？';
  if (n < 2500) return sides === 3 ? '中間空了一塊，旁邊三塊中間也各空一塊。' : '只多了一條規則，洞就出來了。';
  return sides === 3 ? '沒有人叫它留洞，骰子也不知道自己在畫什麼。' : '一樣的骰子、一樣的四個角，只是不准連續去同一個。';
}
