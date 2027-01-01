/** 換你當樓管：三天的班表、派法的分布、話要怎麼講。勝算全部查 odds.json，這裡不寫死任何數字 */
import { codeOf, dutyOf, ORDER_LIST, type OddsFile } from './odds';
import oddsFile from './odds.json';
import { CLERKS, FLOORS, type Grid } from './maps';
import type { Duty } from './TastingCore';
import type { ClerkId, Frame, Order } from './types';

const odds = oddsFile as OddsFile;
/** 每種派法各開幾局算出來的 */
export const GAMES = odds.games;

export interface Day {
  level: number;
  staff: readonly ClerkId[];
  /** 今天拿得到的牌子 */
  deck: readonly Order[];
  orders: Duty;
  /** 可以放人假、換樓層 */
  free?: boolean;
}

const everyone = (order: Order, staff: readonly ClerkId[] = CLERKS): Duty => Object.fromEntries(staff.map((id) => [id, order]));
const three = CLERKS.filter((id) => id !== 'orange');

export const DAYS: readonly Day[] = [
  // 先照這樣開一次，親眼看他們排成一串
  { level: 0, staff: CLERKS, deck: ORDER_LIST, orders: everyone('chase') },
  { level: 1, staff: three, deck: ORDER_LIST, orders: { jerky: 'chase', mochi: 'ahead', milk: 'flank' } },
  { level: 1, staff: CLERKS, deck: ['chase', 'shy'], orders: everyone('chase') },
  { level: 2, staff: CLERKS, deck: ORDER_LIST, orders: { jerky: 'chase', mochi: 'ahead', milk: 'flank', orange: 'shy' }, free: true },
];

export const rateOf = (duty: Duty, level: number) => odds.floors[level % FLOORS.length].rate[codeOf(duty)];

/** 同樣這些人、同樣這些牌子，所有派法各攔得到幾成 */
export function spread(duty: Duty, level: number, deck: readonly Order[]): { code: number; rate: number }[] {
  const staff = CLERKS.filter((id) => duty[id]);
  let all: Duty[] = [{}];
  for (const id of staff) all = all.flatMap((d) => deck.map((order) => ({ ...d, [id]: order })));
  return all.map((d) => ({ code: codeOf(d), rate: rateOf(d, level) }));
}

/** 從最會攔的數下來第幾名；一樣的並列 */
export const rankOf = (list: readonly { rate: number }[], rate: number) => 1 + list.filter((x) => x.rate > rate).length;

/** 這一次的結果和長期比起來：運氣好、運氣差、本來就這樣，或一半一半 */
export type Luck = 'lucky' | 'unlucky' | 'solid' | 'hopeless' | 'even';
export function luckOf(caught: boolean, rate: number): Luck {
  if (rate >= 40 && rate <= 60) return 'even';
  if (caught) return rate < 40 ? 'lucky' : 'solid';
  return rate > 60 ? 'unlucky' : 'hopeless';
}

/** 一個跟著一個走的人最多有幾個：前面兩格內有同事、或兩個人同一格又同方向，就算接在一起 */
export function queueOf(frame: Frame, grid: Grid): number {
  const crew = frame.clerks.filter((c) => c.mood === 'work');
  const cells = crew.map((c) => grid.at(c.x, c.y));
  const group = crew.map((_, i) => i);
  crew.forEach((a, i) => {
    const ahead = new Set(a.path.slice(0, 2).map((p) => grid.at(p.x, p.y)));
    crew.forEach((b, j) => {
      if (i === j || !(ahead.has(cells[j]) || (cells[i] === cells[j] && a.dir === b.dir))) return;
      // 面對面走過來的不算排隊
      if (((a.dir + 2) & 3) === b.dir) return;
      const [from, to] = [group[i], group[j]];
      for (let k = 0; k < group.length; k++) if (group[k] === from) group[k] = to;
    });
  });
  return Math.max(0, ...group.map((g) => group.filter((x) => x === g).length));
}

/** 網址、按鈕用：讀得懂的派法才收 */
export const readDuty = (text: string | null): Duty | null => {
  const code = Number(text);
  return text && Number.isInteger(code) && code > 0 && code < 5 ** CLERKS.length && Object.keys(dutyOf(code)).length > 1 ? dutyOf(code) : null;
};
