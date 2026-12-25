/** 兩隊賽跑：除以 4 餘 1 對餘 3。只算數和排時間，不碰 DOM */
import { END, isPrime } from '../numbers';

/** 餘 1 隊全程唯一一次領先 */
export const UPSET = 26861;
/** 下一盞，追平 */
export const BACK = 26863;

export const teamOf = (n: number): 1 | 3 | 0 => (n > 2 && isPrime(n) ? (n % 4 as 1 | 3) : 0);

const one = new Uint16Array(END + 1);
const three = new Uint16Array(END + 1);
for (let n = 1; n <= END; n++) {
  const t = teamOf(n);
  one[n] = one[n - 1]! + (t === 1 ? 1 : 0);
  three[n] = three[n - 1]! + (t === 3 ? 1 : 0);
}

/** 走到 n 為止，兩隊各幾盞 */
export function score(n: number): { one: number; three: number; diff: number } {
  const i = Math.min(END, Math.max(0, Math.floor(n)));
  return { one: one[i]!, three: three[i]!, diff: one[i]! - three[i]! };
}

/** 差距最大的那一次，畫比例用 */
export const WIDEST = 47;

/** 一段跑法：用幾秒跑到哪。bend > 1 是越跑越快，< 1 是慢慢煞住 */
interface Leg { to: number; secs: number; bend?: number }
const LEGS: Leg[] = [
  { to: 31, secs: 2.2 },
  { to: 1200, secs: 1.6, bend: 2.6 },
  { to: 25000, secs: 2.4, bend: 1.5 },
  { to: UPSET - 40, secs: 0.9, bend: 0.4 },
  { to: UPSET, secs: 2.2, bend: 0.65 },
  { to: UPSET, secs: 1.8 },
  { to: BACK, secs: 0.8 },
  { to: BACK, secs: 1.1 },
  { to: END, secs: 3.4, bend: 1.8 },
];
export const SECONDS = LEGS.reduce((s, l) => s + l.secs, 0);

/** 開跑 t 秒時走到幾號 */
export function posAt(t: number): number {
  let from = 1;
  for (const { to, secs, bend = 1 } of LEGS) {
    if (t < secs) return from + (to - from) * Math.max(0, t / secs) ** bend;
    t -= secs;
    from = to;
  }
  return END;
}
