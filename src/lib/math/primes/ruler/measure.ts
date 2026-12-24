/** 尺和梳子的算術，沒有畫面。兩頭都要在路上（1 到 END）才算數 */
import { END, isPrime } from '../numbers';

/** 尺最長幾步。到 36 剛好看得到六座高樓，手機上也還拉得準 */
export const MAX = 36;

/** 尺的左頭放在 n，兩頭是不是都踩到燈 */
export const hit = (n: number, len: number): boolean => n + len <= END && isPrime(n) && isPrime(n + len);

let known: { len: number; upTo: Uint16Array } | undefined;
/** 左頭從 1 推到 n，一共中了幾次 */
export function count(len: number, n: number): number {
  if (known?.len !== len) {
    const upTo = new Uint16Array(END + 1);
    for (let i = 1; i <= END; i++) upTo[i] = upTo[i - 1]! + (hit(i, len) ? 1 : 0);
    known = { len, upTo };
  }
  return known.upTo[Math.min(Math.max(Math.floor(n), 0), END)]!;
}

/** TOTAL[len]：整條路跑完的分數 */
export const TOTAL: readonly number[] = (() => {
  const total = Array<number>(MAX + 1).fill(0);
  for (let n = 2; n <= END; n++) if (isPrime(n)) for (let len = 1; len <= MAX; len++) if (hit(n, len)) total[len]!++;
  return total;
})();
export const BEST = Math.max(...TOTAL);

/** 跑完之後的評語。最多兩句，講得出原因就講原因 */
export function verdict(len: number): string {
  const total = TOTAL[len]!;
  const head = `長 ${len}：${total.toLocaleString('en-US')} 分`;
  if (total === 0) return `${head}。一頭奇數、一頭偶數，偶數的燈只有 2 那一盞。`;
  if (total === 1) return `${head}，中的是 2 和 ${2 + len}。之後總有一頭踩在偶數上。`;
  if (len === 2) return `${head}。一直走下去，永遠都還會再中嗎？`;
  if (len === 4) return `${head}，和長 2 一模一樣。`;
  if (len === 30) return `${head}，最高。一頭躲過 3 和 5，另一頭就一起躲過。`;
  if (len % 3 === 0) return `${head}，大約是長 2 的兩倍。一頭躲過 3 的倍數，另一頭就跟著躲過。`;
  if (len % 5 === 0) return `${head}，比長 2 多三分之一。這次一起躲過的是 5 的倍數。`;
  if (len % 7 === 0) return `${head}，比長 2 多一點。這次一起躲過的是 7 的倍數。`;
  const p = [11, 13, 17].find((p) => len % p === 0);
  if (p) return `${head}，只比長 2 多一點點。這次一起躲過的是 ${p} 的倍數。`;
  return `${head}，和長 2 差不多。`;
}

/** 梳子：十根齒，每齒隔 210 步 */
export const TEETH = 10;
export const GAP = 210;
/** 整條路上只有這裡十盞全亮（測試有掃過） */
export const FULL = 199;
export const COMB_END = END - GAP * (TEETH - 1);

export const tooth = (n: number, i: number): number => n + GAP * i;
export function lit(n: number): number {
  let k = 0;
  for (let i = 0; i < TEETH; i++) if (isPrime(tooth(n, i))) k++;
  return k;
}
