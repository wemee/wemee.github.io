/**
 * 數字蛇的規則：從尾巴接數字，整條讀起來都要是質數（right-truncatable primes）。
 * 這種數全部只有 83 個，一開始就長完一整棵樹，之後查表就好。
 */
import { factorSmall, isPrime } from '../../numbers/prime';

/** 一位數的質數，只有這四顆能當頭 */
export const HEADS = [2, 3, 5, 7] as const;
export const FRUITS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
/** 接在後面還有機會的，只有這四個 */
const ALIVE = [1, 3, 7, 9];
export const LONGEST = 8;
const NOSES = 3;

const prime = (n: number) => isPrime(BigInt(n)) !== 'no';

export interface Kind {
  n: number;
  /** 幾節 */
  len: number;
  /** 後面接得下去的 */
  kids: number[];
  /** 畫成樹的時候站在第幾欄：葉子一欄一片，有分岔的站在孩子中間 */
  col: number;
}

export const KINDS: ReadonlyMap<number, Kind> = (() => {
  const all = new Map<number, Kind>();
  let leaf = 0;
  const visit = (n: number, len: number): Kind => {
    const kind: Kind = { n, len, kids: [], col: 0 };
    all.set(n, kind);
    for (const d of FRUITS) if (prime(n * 10 + d)) kind.kids.push(n * 10 + d);
    const cols = kind.kids.map((k) => visit(k, len + 1).col);
    kind.col = cols.length ? (cols[0]! + cols[cols.length - 1]!) / 2 : leaf++;
    return kind;
  };
  for (const h of HEADS) visit(h, 1);
  return all;
})();
export const LEAVES = [...KINDS.values()].filter((k) => !k.kids.length).length;
/** 每一種長度各有幾條 */
export const ROWS = Array.from({ length: LONGEST }, (_, i) => [...KINDS.values()].filter((k) => k.len === i + 1).length);

/** 最小的因數和剩下的：7397 → [13, 569] */
export function split(n: number): [number, number] {
  const p = Number(factorSmall(BigInt(n))![0]!.prime);
  return [p, n / p];
}

/** fresh 還不知道　good 吃過，能吃　done 能吃，可是那條路走完了　bad 不能吃　gone 永遠不能吃，不必再長出來 */
export type Taste = 'fresh' | 'good' | 'done' | 'bad' | 'gone';

export interface Bite {
  /** 接上去之後是多少 */
  n: number;
  ok: boolean;
  /** 不是質數的話，最小的因數和剩下的 */
  by?: [number, number];
  /** 第一次學到：偶數和 5 結尾一定死 */
  rule?: 'even' | 'five';
  /** 吃錯了，原本的尾巴也跟著掉一節 */
  drop: boolean;
  /** stuck：這條怎麼接都不行；top：第 8 節，全世界的盡頭 */
  end?: 'stuck' | 'top';
}

export class Snake {
  n = 0;
  noses = NOSES;
  readonly seen = new Set<number>();
  /** 看過盡頭了沒。看過以後才說一共有幾條 */
  finished = false;
  private readonly bad = new Set<number>();
  private readonly closed = new Set<number>();
  private readonly rules = new Set<'even' | 'five'>();
  /** 在第 8 節吃錯幾次。讓人自己咬兩次，才說是盡頭 */
  private strikes = 0;

  get len(): number { return this.n ? String(this.n).length : 0; }
  private get kids(): readonly number[] { return this.n ? KINDS.get(this.n)!.kids : HEADS; }

  /** 這條和它後面的每一條都走完了 */
  over(n: number): boolean {
    const { kids } = KINDS.get(n)!;
    return this.closed.has(n) || (kids.length > 0 && kids.every((k) => this.seen.has(k) && this.over(k)));
  }

  taste(d: number): Taste {
    const next = this.n * 10 + d;
    if (!this.n && !HEADS.includes(d as 2)) return 'gone';
    if (this.n && ((d % 2 === 0 && this.rules.has('even')) || (d === 5 && this.rules.has('five')))) return 'gone';
    if (this.seen.has(next)) return this.over(next) ? 'done' : 'good';
    return this.closed.has(this.n) || this.bad.has(next) ? 'bad' : 'fresh';
  }
  can(d: number): boolean { return this.taste(d) === 'fresh' || this.taste(d) === 'good'; }

  bite(d: number): Bite {
    const n = this.n * 10 + d;
    if (this.kids.includes(n)) {
      if (!this.seen.has(n)) this.noses = Math.min(NOSES, this.noses + 1);
      this.seen.add(n);
      this.n = n;
      this.strikes = 0;
      return { n, ok: true, drop: false };
    }
    const out: Bite = { n, ok: false, by: split(n), drop: false };
    this.bad.add(n);
    const rule = d % 2 === 0 ? 'even' : d === 5 ? 'five' : undefined;
    if (rule && !this.rules.has(rule)) { this.rules.add(rule); out.rule = rule; }
    if (!this.kids.length) out.end = this.finish();
    else if (this.len > 1) { this.n = Math.floor(this.n / 10); out.drop = true; }
    return out;
  }

  private finish(sniffed = false): Bite['end'] {
    if (this.len === LONGEST && !sniffed && ++this.strikes < 2) return undefined;
    this.closed.add(this.n);
    if (this.len < LONGEST) return 'stuck';
    this.finished = true;
    return 'top';
  }

  /** 聞一聞：指出一顆不能吃的。0 是剩下的都能吃（不花鼻子） */
  sniff(random = Math.random): { d: number; end?: Bite['end'] } {
    if (!this.kids.length) { this.noses--; return { d: 0, end: this.finish(true) }; }
    const no = FRUITS.filter((d) => this.taste(d) === 'fresh' && !this.kids.includes(this.n * 10 + d));
    const alive = no.filter((d) => ALIVE.includes(d)), from = alive.length ? alive : no;
    if (!from.length) return { d: 0 };
    const d = from[Math.floor(random() * from.length)]!;
    this.noses--;
    this.bad.add(this.n * 10 + d);
    return { d };
  }

  /** 退回最近一個還有路沒走的地方，回傳掉了哪幾節（從尾巴開始） */
  retreat(): number[] {
    const lost: number[] = [];
    while (this.n && this.over(this.n)) { lost.push(this.n % 10); this.n = Math.floor(this.n / 10); }
    return lost;
  }

  /** 從挑頭重新開始。走過的記得；四顆頭都走完了才全部忘掉 */
  again(): void {
    this.n = 0;
    this.noses = NOSES;
    if (HEADS.every((h) => this.seen.has(h) && this.over(h))) for (const set of [this.seen, this.bad, this.closed]) set.clear();
  }
}
