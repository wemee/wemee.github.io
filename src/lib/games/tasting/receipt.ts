/** 收據的內容：把這一趟記下來，最後排成一行一行。畫面與分享圖都照這份排 */
import { CLERKS } from './maps';
import { RULES } from './rules';
import type { ClerkId, GameEvent } from './types';
import { floorOf, GOODS, NAME, PAPER, whenOf } from './words';

export interface Ledger {
  /** 吃了幾口（試吃、折價券不算、特賣算一口） */
  bites: number;
  deals: number;
  /** 依序被誰攔下 */
  bought: ClerkId[];
  score: number;
  /** 走到第幾層，從 0 起算 */
  level: number;
}

export const newLedger = (): Ledger => ({ bites: 0, deals: 0, bought: [], score: 0, level: 0 });

export function note(book: Ledger, e: GameEvent): void {
  if (e.type === 'eat' || e.type === 'special') book.bites++;
  if (e.type === 'deal') book.deals++;
  if (e.type === 'caught') book.bought.push(e.clerk);
}

/** 最常攔到你的人；一樣多就算最後攔到你的那個 */
export function nemesis(book: Ledger): { clerk: ClerkId; times: number } | null {
  let top: { clerk: ClerkId; times: number } | null = null;
  for (const id of CLERKS) {
    const times = book.bought.filter((b) => b === id).length;
    if (times && (!top || times > top.times || (times === top.times && book.bought.lastIndexOf(id) > book.bought.lastIndexOf(top.clerk)))) top = { clerk: id, times };
  }
  return top;
}

/** 買了什麼：照攤位合併，每份都是一張百元鈔 */
export const basket = (book: Ledger) =>
  CLERKS.map((clerk) => ({ clerk, count: book.bought.filter((b) => b === clerk).length })).filter((x) => x.count)
    .map((x) => ({ ...x, money: x.count * 100 }));

export const paid = (book: Ledger) => Math.min(book.bought.length, RULES.bills) * 100;

/** 一行：左邊品名、中間數量、右邊金額。kind 決定怎麼印 */
export interface Row { kind: 'item' | 'line' | 'sum' | 'big' | 'note'; name?: string; count?: string; money?: string }

export function rowsOf(book: Ledger, record: { value: number | null; isNew: boolean }): Row[] {
  const who = nemesis(book);
  return [
    { kind: 'item', name: PAPER.tasted, count: `${book.bites} ${PAPER.mouth}`, money: '0' },
    ...basket(book).map(({ clerk, count, money }): Row => ({ kind: 'item', name: GOODS[clerk], count: `${count} ${PAPER.each}`, money: String(money) })),
    { kind: 'line' },
    { kind: 'sum', name: PAPER.total, money: String(paid(book)) },
    { kind: 'item', name: PAPER.change, money: String(RULES.bills * 100 - paid(book)) },
    { kind: 'line' },
    ...(book.deals ? [{ kind: 'note', name: PAPER.deal, count: `${book.deals} ${PAPER.times}` } satisfies Row] : []),
    { kind: 'note', name: PAPER.reach, count: `${floorOf(book.level)} ${whenOf(book.level)}` },
    // 每個人都只攔到一次，就沒有「最常」這回事
    ...(who ? [{ kind: 'note', name: who.times > 1 ? PAPER.nemesis : PAPER.latest, count: who.times > 1 ? `${NAME[who.clerk]} ${who.times} ${PAPER.times}` : NAME[who.clerk] } satisfies Row] : []),
    { kind: 'big', name: PAPER.saved, money: String(book.score) },
    { kind: 'note', name: record.isNew ? PAPER.fresh : PAPER.best, count: record.isNew ? '' : String(record.value ?? book.score) },
  ];
}
