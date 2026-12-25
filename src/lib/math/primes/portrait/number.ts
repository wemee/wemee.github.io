/**
 * 一張圖就是一個數：亮的 8、暗的 1，從左上讀到右下。
 * 然後找長得最像它的質數：先試一格都不改，再試改一格、改兩格……換上去的都是長得像的數字。
 */
import { isPrime, powMod } from '../../numbers/prime';

/** 一邊幾格 */
export const SIDE = 20;
export const CELLS = SIDE * SIDE;

/** 換成什麼才不容易被看出來 */
export const ALIKE: Record<string, string> = { 1: '7', 8: '06935' };

export const toDigits = (picture: readonly boolean[]): string => picture.map((lit) => (lit ? '8' : '1')).join('');

export interface Change {
  /** 第幾格，左上是 0 */
  at: number;
  to: string;
}
export interface Guess {
  changes: Change[];
  /** 被哪個小質數分掉的。-1 是小質數都分不掉，認真算才知道不是；0 是中了 */
  by: number;
}

export function apply(digits: string, changes: readonly Change[]): string {
  const out = [...digits];
  for (const { at, to } of changes) out[at] = to;
  return out.join('');
}

/** 改一格的全部試完才改兩格。兩格的組合太多，認真猜這麼多次還沒有就再多改一格 */
const ENOUGH = 3000;
/** 先拿一萬以內的質數去分，九成四的合數不用認真算 */
const SIEVE = 10000;
const SMALL = simple(SIEVE);

function simple(limit: number): number[] {
  const out: number[] = [];
  const no = new Uint8Array(limit + 1);
  for (let p = 2; p <= limit; p++) {
    if (no[p]) continue;
    out.push(p);
    for (let q = p * p; q <= limit; q += p) no[q] = 1;
  }
  return out;
}

/**
 * 一個一個猜，每猜一次交出一個 Guess，最後一個一定是中的。
 * 尾巴是偶數或 5、數字加起來是 3 的倍數的，一看就知道不是，不算一次。
 */
export function* guesses(digits: string, random: () => number = Math.random): Generator<Guess, void> {
  const len = digits.length, last = len - 1;
  const base = BigInt(digits);
  // 每一格的 1 除以各個小質數剩多少。改一格只要加減這個，不用整個大數重除
  const rest = new Int32Array(SMALL.length), place = new Int32Array(SMALL.length * len);
  SMALL.forEach((p, i) => {
    let ten = 1 % p, sum = 0;
    for (let at = last; at >= 0; at--) {
      place[i * len + at] = ten;
      sum = (sum + Number(digits[at]) * ten) % p;
      ten = (ten * 10) % p;
    }
    rest[i] = sum;
  });

  const options: Change[] = [...digits].flatMap((d, at) => [...(ALIKE[d] ?? '')].map((to) => ({ at, to })));
  const step = ({ at, to }: Change) => Number(to) - Number(digits[at]);

  function judge(changes: Change[]): number | null {
    const tail = changes.find((c) => c.at === last)?.to ?? digits[last]!;
    if (!'1379'.includes(tail)) return null;
    for (let i = 1; i < SMALL.length; i++) {
      const p = SMALL[i]!;
      let r = rest[i]!;
      for (const c of changes) r += step(c) * place[i * len + c.at]!;
      if (r % p === 0) return p === 3 ? null : p;
    }
    let n = base;
    for (const c of changes) n += BigInt(step(c)) * 10n ** BigInt(last - c.at);
    // 先算一次最便宜的，過了再正式檢查 40 輪
    return powMod(2n, n - 1n, n) === 1n && isPrime(n) !== 'no' ? 0 : -1;
  }

  const first = judge([]);
  if (first !== null) yield { changes: [], by: first };
  if (first === 0) return;

  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [options[i], options[j]] = [options[j]!, options[i]!];
  }
  // 右下角是亮的話，8 結尾一定不是質數，那一格非改不可
  const forced = '1379'.includes(digits[last]!) ? [] : options.filter((o) => o.at === last && '1379'.includes(o.to));
  for (let count = 1; ; count++) {
    // 只有幾格亮的圖，隨便湊兩格多半是 3 的倍數，所以算的是真的猜了幾次；湊太久都湊不出來也不要卡住
    const draws = count === 1 ? options.length : ENOUGH * 100;
    for (let i = 0, tried = 0; i < draws && tried < ENOUGH; i++) {
      const changes = count === 1 ? [options[i]!] : forced.length ? [pick(forced)] : [];
      while (changes.length < count) {
        const more = pick(options);
        if (!changes.some((c) => c.at === more.at)) changes.push(more);
      }
      const by = judge(changes);
      if (by === null) continue;
      tried++;
      yield { changes, by };
      if (by === 0) return;
    }
  }
}
