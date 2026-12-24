/** 單子上會跳的那幾行字。數字全部從回報來，前人的紀錄讀 data/unsolved.ts */
import { recordOf } from '@/data/unsolved';
import type { HuntId, Reports } from './hunts';

const n0 = (x: number) => Math.round(x).toLocaleString('en-US');

/** 1414236446719942480 → 1.4×10¹⁸；小的照寫 */
export function short(x: number | bigint): string {
  if (x < 1e9) return n0(Number(x));
  const [m, e] = Number(x).toExponential(1).split('e+') as [string, string];
  return `${m}×10${[...e].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')}`;
}

/** 追上前人要多久。兩位有效數字就好，再細是假的 */
export function wait(seconds: number): string {
  const years = seconds / (365.25 * 86400);
  if (years < 1) return `${Math.ceil(years * 365.25)} 天`;
  const [unit, size] = years >= 1e8 ? ['億', 1e8] : years >= 1e4 ? ['萬', 1e4] : ['', 1];
  return `${Number((years / size).toPrecision(2)).toLocaleString('en-US')} ${unit}年`;
}

export interface Lines {
  /** 正在跳的大數字前面的字 */
  verb: string;
  big: string;
  /** 手上這一個長什麼樣子 */
  now: string;
  /** 所以呢 */
  so: string;
}

const chase = (id: 'goldbach' | 'collatz', n: number, ms: number) => {
  const r = recordOf(id);
  return `前人查到 ${r.value}，照這樣追上要 ${wait(((r.n! - n) / n) * (ms / 1000))}。`;
};

const WRITE: { [K in HuntId]: (r: Reports[K], ms: number) => Omit<Lines, 'big'> } = {
  goldbach: (r, ms) => ({
    verb: '拆到',
    now: `${r.n} = ${r.p} + ${r.n - r.p}`,
    so: `反例 0 個。${chase('goldbach', r.n, ms)}`,
  }),
  collatz: (r, ms) => ({
    verb: '跳到',
    now: `${r.high} 衝到 ${short(r.peak)} 才掉下來`,
    so: `反例 0 個。${chase('collatz', r.n, ms)}`,
  }),
  twin: (r) => ({
    verb: '走到',
    now: `剛遇到 ${r.last} 和 ${r.last + 2}`,
    so: `已經 ${n0(r.pairs)} 對。再遇到一對，就知道剛才那對不是最後。走再遠，也說不出後面還有沒有。`,
  }),
  riemann: (r) => ({
    verb: '數到',
    now: `實際 ${n0(r.count)} 盞，曲線說 ${n0(r.curve)}`,
    so: `差 ${n0(Math.abs(r.count - r.curve))}，猜想容許差 ${n0(r.room)}。只要超過一次，猜想就垮了。`,
  }),
  chowla: (r) => ({
    verb: '數到',
    now: `隔壁兩個：一樣比不一樣${r.same < r.differ ? '少' : '多'} ${n0(Math.abs(r.same - r.differ))} 次`,
    so: `銅板丟這麼多次，差個 ${n0(Math.sqrt(r.n))} 很平常。再數下去也一樣說不準。`,
  }),
  polya: (r) => (r.found
    ? { verb: '錯在', now: `偶數隊領先 ${-r.lead} 人`, so: '前面九億多個都對，到這個才錯。所以其他幾張找不到反例，也不算證明。' }
    : { verb: '數到', now: `奇數隊領先 ${n0(r.lead)} 人`, so: '反例 0 個。1919 年就有人在問了。' }),
};

export function write<K extends HuntId>(id: K, report: Reports[K], ms: number): Lines {
  return { ...WRITE[id](report, ms), big: n0(report.n) };
}
