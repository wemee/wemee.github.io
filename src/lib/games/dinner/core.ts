/**
 * 主揪說了算：規則。沒有 DOM，全部可以列舉。
 *
 * 三個人各有一張喜好排名，四家店排成一條街。從左走到右，每走到下一家就三個人表決
 * 「剛剛留下的那家，還是這家」，輸的淘汰。三個人、喜好沒有並列，所以不會平手。
 */

export const SHOPS = ['火鍋', '牛肉麵', '熱炒', '自助餐'] as const;
export type Shop = number;

/** 從最想吃排到最不想吃 */
export type Taste = readonly Shop[];
export type Table = readonly [Taste, Taste, Taste];
export type Route = readonly Shop[];

export interface Vote {
  /** 剛剛留下的那家 */
  held: Shop;
  /** 新走到的這家 */
  fresh: Shop;
  /** 三個人各指哪一家 */
  hands: [Shop, Shop, Shop];
  winner: Shop;
  loser: Shop;
}

const orders = (rest: Shop[]): Shop[][] => (rest.length < 2 ? [rest] : rest.flatMap((s) => orders(rest.filter((r) => r !== s)).map((o) => [s, ...o])));

/** 四家店的 24 種排法，字典序。走法和喜好都用這一張表 */
export const ORDERS: readonly Route[] = orders([0, 1, 2, 3]);

/** 特別難搞的一桌：四家都有機會，而且三個人都覺得熱炒比自助餐好 */
export const TRICKY: Table = [
  [0, 1, 2, 3],
  [1, 2, 3, 0],
  [2, 3, 0, 1],
];

const pick = (taste: Taste, a: Shop, b: Shop): Shop => (taste.indexOf(a) < taste.indexOf(b) ? a : b);

export function vote(table: Table, held: Shop, fresh: Shop): Vote {
  const hands = table.map((t) => pick(t, held, fresh)) as Vote['hands'];
  const winner = hands.filter((h) => h === held).length >= 2 ? held : fresh;
  return { held, fresh, hands, winner, loser: winner === held ? fresh : held };
}

export function walk(table: Table, route: Route): Vote[] {
  let held = route[0];
  return route.slice(1).map((fresh) => {
    const v = vote(table, held, fresh);
    held = v.winner;
    return v;
  });
}

export const dinner = (table: Table, route: Route): Shop => walk(table, route).at(-1)!.winner;

/** 24 種走法裡，每家店各贏幾種 */
export function wins(table: Table): number[] {
  const count = [0, 0, 0, 0];
  for (const route of ORDERS) count[dinner(table, route)]++;
  return count;
}

export const reachable = (table: Table): Shop[] => [0, 1, 2, 3].filter((s) => wins(table)[s] > 0);

/** 三個人都覺得比 shop 好的店；有的話就是大家一起吃了虧 */
export const unanimous = (table: Table, shop: Shop): Shop | undefined =>
  [0, 1, 2, 3].find((s) => s !== shop && table.every((t) => pick(t, s, shop) === s));

/**
 * 要吃到 target 的一條路，target 一定在最後：晚一點出場只會少被問幾次，不會更糟，
 * 所以只要有路，就有一條是它壓軸的。
 */
export const routeTo = (table: Table, target: Shop): Route | undefined =>
  ORDERS.find((r) => r[3] === target && dinner(table, r) === target);

/* ---------- 576 桌 ---------- */

const same = (a: Route, b: Route) => a.every((s, i) => s === b[i]);

/** 第一個人的排名拿來當店名的編號，剩下兩個人各 24 種，一共 24 × 24 桌 */
export const seat = (row: number, col: number): Table => [ORDERS[0], ORDERS[col], ORDERS[row]];

/** 任何一桌都對得到 576 桌裡的一格：把店重新編號，讓第一個人的排名變成 0 1 2 3 */
export function seatOf(table: Table): { row: number; col: number } {
  const rename = (t: Taste) => ORDERS.findIndex((o) => same(o, t.map((s) => table[0].indexOf(s))));
  return { col: rename(table[1]), row: rename(table[2]) };
}

/** 坐到某一格：店名照第一個人現在的排名翻回來 */
export const sitAt = (row: number, col: number, first: Taste = ORDERS[0]): Table =>
  seat(row, col).map((t) => t.map((s) => first[s])) as unknown as Table;

/* ---------- 網址 ---------- */

export const encode = (table: Table): string => table.map((t) => t.join('')).join('-');

export function decode(text: string | null): Table | undefined {
  const tastes = (text ?? '').split('-').map((part) => ORDERS.find((o) => o.join('') === part));
  return tastes.length === 3 && tastes.every(Boolean) ? (tastes as unknown as Table) : undefined;
}
