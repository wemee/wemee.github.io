/**
 * 紅筆看什麼、講什麼。只看配方和手動過哪裡，不碰畫面，所以「手機做不做得到」可以直接用測試跑。
 */
import { COUNT, SQUARE, active, align, repeats, squareness, type Recipe } from './recipe';

export interface Verdict {
  /** 做到第幾題（從 0 數） */
  goal?: 0 | 1;
  /** 第 1 枝不見了，音高還在 */
  first?: boolean;
  /** 一定要講的 */
  say?: string;
  /** 差在哪裡。蓋了甲上就不用再唸 */
  hint?: string;
}

/* 手機的紙只放得下一行，每句最多 21 個字 */
const square = (mine: boolean): Verdict =>
  mine ? { goal: 0, say: '方的。奇數枝才有份，第 n 枝剛好是 1/n' } : { hint: '抄來的不算。全部收掉，自己疊一次' };

/** 鉛筆放手之後。touched 是這一下碰過的 */
export function judgePull(r: Recipe, touched: readonly number[], mine: boolean): Verdict {
  if (squareness(r) > SQUARE) return square(mine);
  const on = active(r);
  const odds = on.filter((n) => n % 2);
  const times = repeats(r);
  if (on.length === 1 && times === 2) return { hint: '是高八度，可是只剩一枝。再拉一枝偶數的' };
  if (on.length < 2) return {};
  if (times === 2) return { goal: 1, say: '只剩偶數枝，一格就重複兩次：高八度' };
  if (times > 1) return { hint: times === 4 ? '衝過頭了，這是高兩個八度' : `高是高了，可是一格重複了 ${times} 次，不是八度` };
  const alone: Verdict = odds.length === 1 && on.length > 2 && touched.some((n) => n % 2) ? { hint: `第 ${odds[0]} 枝還留著，它一枝就把音高拉回來了` } : {};
  if (!on.includes(1)) return touched.includes(1) ? { first: true, say: '第 1 枝不見了，音高還在' } : { first: true, ...alone };

  const like = squareness(align(r));
  if (like > SQUARE) return { hint: '長短對了，起跑點沒對齊。按「整隊」' };
  if (odds.length < on.length || on.length < 3 || like < 0.93) return alone;
  const last = on[on.length - 1];
  if (last < 7) return { hint: `快方了。第 ${last + 2} 枝也拉一點起來` };
  const off = (n: number) => r.amp[n - 1] / r.amp[0] - 1 / n;
  const bad = [3, 5, 7, 9, 11, 13, 15].reduce((a, b) => (Math.abs(off(b)) > Math.abs(off(a)) ? b : a));
  return { hint: `快方了。第 ${bad} 枝太${off(bad) > 0 ? '長' : '短'}，它是第 1 枝的 1/${bad}` };
}

/** 畫完放手 */
export function judgeDraw(r: Recipe, mine: boolean): Verdict {
  const like = squareness(r);
  if (like > SQUARE) return square(mine);
  // 一邊寬一邊窄，會冒出第 2 枝；拿掉偶數枝卻很方，就是這個毛病。第 2 枝太長的是鋸齒，不是方波
  const [second, odd] = [r.amp[1] / r.amp[0], squareness({ amp: r.amp.map((a, i) => (i % 2 ? 0 : a)), phase: r.phase })];
  if (like > 0.87 && second > 0.08 && second < 0.3 && odd > 0.935) return { hint: '快方了。上面和下面要一樣寬' };
  if (like < 0.93) return {};
  // 邊畫斜了，第 5 枝以後會不夠；平的地方抖來抖去就會太多
  const [high, want] = [r.amp.map((a) => a / r.amp[0]), r.amp.map((_, i) => (i % 2 ? 0 : 1 / (i + 1)))].map((v) => Math.hypot(...v.slice(4)));
  return { hint: high < want ? '快方了，兩邊再直一點' : '快方了，平的地方再平一點' };
}

/**
 * 這條波是抄來的還是自己做的。抄到方波的人，3、5、7 都拆掉重拉過、或整圈重畫過，才算自己的。
 */
export function authorship() {
  let base: Recipe | null = null;
  const todo = new Set<number>();
  /** 一圈切成 20 格，自己畫過的 */
  const inked = new Set<number>();
  return {
    get mine() {
      return !todo.size;
    },
    /** 卡片、朋友寄來的、開場示範留在紙上的 */
    copy(r: Recipe): void {
      base = r;
      todo.clear();
      inked.clear();
      if (squareness(align(r)) > 0.95) for (const n of [3, 5, 7]) todo.add(n);
    },
    pull(r: Recipe, touched: readonly number[]): void {
      if (!base) return;
      // 只是碰一下、長短差不多，不算拆過
      for (const n of touched) if (n <= COUNT && Math.abs(r.amp[n - 1] - base.amp[n - 1]) > base.amp[n - 1] / 3) todo.delete(n);
    },
    /** 這一筆從一圈的哪裡畫到哪裡，0～1 */
    draw(from: number, to: number): void {
      for (let i = Math.round(from * 20); i < Math.round(to * 20); i++) inked.add(i);
      if (inked.size >= 16) todo.clear();
    },
  };
}
