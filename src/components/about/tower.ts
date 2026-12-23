/**
 * 把作品清單疊成一座塔：一層一個月，新的在上面。純邏輯，頁面在 build 時用。
 */
import type { Work } from '@/data/works';

export interface Brick {
  work: Work;
  /** 同一個月做的課，砌在專區那塊直的磚旁邊 */
  lessons: Work[];
}
export interface Tier {
  /** YYYY-MM */
  since: string;
  /** 這個月做了幾件，課也算 */
  count: number;
  bricks: Brick[];
}

export function stack(works: Work[]): Tier[] {
  const months = new Map<string, Work[]>();
  for (const w of works) months.set(w.since, [...(months.get(w.since) ?? []), w]);
  return [...months]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([since, all]) => {
      const here = new Set(all.map((w) => w.id));
      const nested = (w: Work) => w.series !== undefined && here.has(w.series);
      return {
        since,
        count: all.length,
        // 專區排在單件後面：它們各佔一整排，插在中間會把單件切散
        bricks: all
          .filter((w) => !nested(w))
          .map((work) => ({
            work,
            lessons: all.filter((w) => w.series === work.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
          }))
          .sort((a, b) => Number(a.lessons.length > 0) - Number(b.lessons.length > 0)),
      };
    });
}

/** 磚上放得下的課名：「耦合振子與正常模態」只寫「耦合振子」 */
export const short = (title: string) => title.split('與')[0].trim();

const DIGITS = '零一二三四五六七八九';
/** 1～99 的中文數字 */
export function zh(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 99) return String(n);
  const [tens, ones] = [Math.floor(n / 10), n % 10];
  return (tens > 1 ? DIGITS[tens] : '') + (tens ? '十' : '') + (ones || !tens ? DIGITS[ones] : '');
}

/** 兩個 YYYY-MM 之間隔了多久，例如「十年五個月」 */
export function span(from: string, to: string): string {
  const months = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7));
  const n = months(to) - months(from);
  const [y, m] = [Math.floor(n / 12), n % 12];
  return (y ? `${zh(y)}年` : '') + (m ? `${m === 2 ? '兩' : zh(m)}個月` : '');
}
