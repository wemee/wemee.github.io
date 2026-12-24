/**
 * 桌角那堆紙團的規則：畫得出來的只有幾團，更早揉的壓在底下，但每一團都拿得回來。
 * 不管長相，也不碰 DOM。
 */

/** 桌角排得下、又每團都按得到的數量 */
export const SPOTS = 5;

export interface Heap<T> {
  /** 看得到的。索引就是位置，沒事不會換位置 */
  readonly spots: readonly T[];
  /** 壓在底下的，最後一個最靠近上面 */
  readonly under: readonly T[];
  /** 丟一團上去。滿了就落在最早那團的位置，把它壓下去 */
  add(ball: T): void;
  /** 拿走一團，空位由底下的補上；底下沒有了，就由最上面那團滾下來 */
  take(ball: T): boolean;
  /** 翻一翻：底下的上來，換同樣多團壓到最底。一直翻，每一團都會輪到 */
  dig(): void;
  /** 早揉的在前面 */
  all(): T[];
}

export function createHeap<T>(): Heap<T> {
  const spots: T[] = [];
  const under: T[] = [];
  const born = new Map<T, number>();
  let count = 0;
  let turn = 0;
  const age = (a: T, b: T) => born.get(a)! - born.get(b)!;

  return {
    spots,
    under,
    add(ball) {
      born.set(ball, count++);
      if (spots.length < SPOTS) return void spots.push(ball);
      const oldest = spots.indexOf([...spots].sort(age)[0]);
      under.push(spots[oldest]);
      spots[oldest] = ball;
    },
    take(ball) {
      if (!born.delete(ball)) return false;
      const buried = under.indexOf(ball);
      if (buried >= 0) return !!under.splice(buried, 1);
      const at = spots.indexOf(ball);
      const next = under.pop() ?? spots.pop()!;
      if (next !== ball) spots[at] = next;
      return true;
    },
    dig() {
      // 輪流換位置，不然底下少的時候，永遠是同樣那幾格在換
      const down = under.splice(-SPOTS).reverse().map((ball) => {
        const at = turn++ % spots.length;
        const old = spots[at];
        spots[at] = ball;
        return old;
      });
      under.unshift(...down);
    },
    all: () => [...born.keys()].sort(age),
  };
}
