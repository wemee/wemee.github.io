/**
 * 可設種子的亂數，同一個種子永遠跑出同一串。
 *   const rng = createRng(1234);        rng.int(1, 6);  rng.pick(list);  rng.shuffle(list);  rng.gauss();
 *   const daily = createRng(dailySeed('snake'));   // 每日題：全台灣同一天玩到同一題，午夜換
 */
export interface Rng {
  /** [0, 1)，可以直接當 Math.random 傳給別人 */
  next(): number;
  /** [min, max) */
  range(min: number, max: number): number;
  /** 整數，頭尾都包含 */
  int(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** 回傳洗好的新陣列，不動原本的 */
  shuffle<T>(items: readonly T[]): T[];
  gauss(mean?: number, sd?: number): number;
}

export function createRng(seed: number | string = Math.random() * 2 ** 32): Rng {
  let state = typeof seed === 'string' ? hash(seed) : seed >>> 0;

  // mulberry32，和舊遊戲（彈道對決、推演、Mesh 模擬）用的是同一個，種子可以沿用
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));

  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int,
    chance: (probability) => next() < probability,
    pick: (items) => items[int(0, items.length - 1)],
    shuffle(items) {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(0, i);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    // 1 - next() 落在 (0, 1]，log 才不會是 -Infinity
    gauss: (mean = 0, sd = 1) =>
      mean + sd * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
  };
}

/** 台灣時間的日期，例如 '2026-12-24'（台灣沒有日光節約時間，固定 +8） */
export function taipeiDate(now: Date = new Date()): string {
  return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

/** 每日題的種子。name 讓不同遊戲同一天不會抽到同一串 */
export function dailySeed(name: string, now?: Date): string {
  return `${name}:${taipeiDate(now)}`;
}

/** FNV-1a */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
