/**
 * 點下去算誰的：離落點最近、又在 reach 以內的那一個。
 * 觸控範圍不放在 CSS 的偽元素裡：折行、透明度、誰疊在誰上面都會讓它默默失效，
 * 而且兩個數字靠在一起時，只有「給最近的」才對。
 */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Zone<T> {
  id: T;
  /** 折行的片段一行一個框 */
  rects: ArrayLike<Rect>;
  /** 包在 snip 裡面的數字：跟外面那段重疊，讓它先 */
  inner?: boolean;
}

/** 手指大概按得多歪（px）。28 加上一個字的寬高，一定超過 44 */
export const REACH = { mouse: 10, touch: 28 };
const INNER = 9;

export function nearest<T>(x: number, y: number, zones: Zone<T>[], reach: number): T | null {
  let best: T | null = null;
  let least = Infinity;
  for (const { id, rects, inner } of zones) {
    for (const r of Array.from(rects)) {
      const far = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      const score = far - (inner ? INNER : 0);
      if (far <= reach && score < least) [best, least] = [id, score];
    }
  }
  return best;
}
