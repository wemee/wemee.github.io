/** 一百盞燈、一百個人的規則。沒有畫面，全部可以直接算 */

export const LAMPS = 100;

/** 第 k 號碰得到第 n 盞嗎 */
export const reaches = (k: number, n: number): boolean => n % k === 0;

/** 一百個人走完，誰碰過第 n 盞。由小到大，第一個是開、第二個是關，輪流下去 */
export const visitors = (n: number): number[] => {
  const out: number[] = [];
  for (let k = 1; k <= n; k++) if (reaches(k, n)) out.push(k);
  return out;
};

const all = Array.from({ length: LAMPS }, (_, i) => i + 1);

/** 剛好被碰過 times 次的燈 */
export const touched = (times: number): number[] => all.filter((n) => visitors(n).length === times);
/** 被碰過 times 次以上的燈 */
export const touchedMore = (times: number): number[] => all.filter((n) => visitors(n).length >= times);
/** 1 號到 last 號都走完之後，還亮著的燈 */
export const litAfter = (last: number): number[] => all.filter((n) => visitors(n).filter((k) => k <= last).length % 2 === 1);

/** 換個派法：燈先全亮（1 除外），每個人只關不開，也不關自己那盞 */
export const SIEVERS = [2, 3, 5, 7];
/** 只關燈的人，第一盞輪得到他親手關的一定是自己乘自己：更前面的都被小號的先關了 */
export const NEXT_SIEVER = 11;

export const closes = (k: number, n: number): boolean => n > k && reaches(k, n);
/** 第 n 盞是誰關的；沒人關就是 0 */
export const closedBy = (n: number, sent: readonly number[]): number => sent.find((k) => closes(k, n)) ?? 0;
export const litAfterSieve = (sent: readonly number[]): number[] => all.filter((n) => n > 1 && !closedBy(n, sent));

/**
 * 第 k 號走到每一站的時間（秒）：開頭幾步慢，規則要看得清楚；後面越走越快，不讓人等。
 * 第 i 個數是碰到第 (i + 1) × k 盞的時刻。
 */
export function pace(k: number): number[] {
  const out: number[] = [];
  let t = 0;
  let hop = 0.34;
  for (let n = k; n <= LAMPS; n += k) {
    out.push((t += hop));
    hop = Math.max(hop * 0.84, 0.011);
  }
  return out;
}

/** 走了 t 秒人在哪：pos 是第幾盞（可以在中間），done 是碰完幾盞，air 是跳到一半的程度 0～1 */
export function whereabouts(k: number, stops: readonly number[], t: number): { pos: number; done: number; air: number } {
  let done = 0;
  while (done < stops.length && stops[done]! <= t) done++;
  const from = done ? stops[done - 1]! : 0;
  // 碰完最後一盞就照最後的速度走出去
  const to = stops[done] ?? from + Math.max(from - (stops[done - 2] ?? 0), 0.05);
  const p = (t - from) / (to - from);
  return { pos: (done + p) * k, done, air: done < stops.length ? 4 * p * (1 - p) : 0 };
}
