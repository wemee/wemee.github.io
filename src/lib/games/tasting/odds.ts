/**
 * 換邊那一幕的勝算：同一張派工單開很多局，數抓到幾次、幾秒抓到、店員有沒有擠成一串。
 * 算好的結果在 odds.json（odds.make.ts 產生），頁面用 oddsOf() 查。
 */
import { CLERKS, FLOORS, gridOf } from './maps';
import { createCustomer, HABITS, type Habit } from './customer';
import { TICKS } from './rules';
import { TastingCore, type Duty } from './TastingCore';
import type { ClerkId, Order } from './types';

export const ORDER_LIST: readonly Order[] = ['chase', 'ahead', 'flank', 'shy'];

/** 派工單的編號：五進位，肉乾姐在最高位；0＝請假，1～4＝四種口令 */
export const codeOf = (duty: Duty): number =>
  CLERKS.reduce((n, id) => n * 5 + (duty[id] ? ORDER_LIST.indexOf(duty[id]) + 1 : 0), 0);

export function dutyOf(code: number): Duty {
  const duty: Duty = {};
  for (let i = CLERKS.length - 1; i >= 0; i--) {
    if (code % 5) duty[CLERKS[i]] = ORDER_LIST[(code % 5) - 1];
    code = Math.floor(code / 5);
  }
  return duty;
}

export interface Trial {
  caught: boolean;
  secs: number;
  by: ClerkId | null;
  /** 大家都出來之後，有兩個人同一格、或前後相鄰又同方向的時間比例 */
  bunched: number;
}

/** 開一局。客人和店員都由 seed 決定 */
export function trial(duty: Duty, level: number, seed: number, habit: Habit = HABITS.duty): Trial {
  const core = new TastingCore({ seed, level, duty });
  const customer = createCustomer(seed * 7919 + 13, habit);
  const grid = gridOf(FLOORS[level % FLOORS.length]);
  const f = core.peek();
  let by: ClerkId | null = null;
  let out = 0;
  let bunched = 0;
  let began = 0;
  while (!core.done) {
    for (const e of core.tick(customer.act(f))) if (e.type === 'caught') by = e.clerk;
    if (f.phase === 'ready') began = f.tick;
    if (f.clerks.some((c) => c.mood !== 'work')) continue;
    out++;
    const at = f.clerks.map((c) => grid.at(c.x, c.y));
    if (f.clerks.some((a, i) => f.clerks.some((b, j) => j > i && (at[i] === at[j] || (a.dir === b.dir && grid.walk(at[i], at[j]) === 1))))) bunched++;
  }
  return { caught: by !== null, secs: (f.tick - began) / TICKS, by, bunched: out ? bunched / out : 0 };
}

export interface Tally { games: number; rate: number; secs: number; bunched: number }

/** 同一張派工單開 games 局的平均；secs 只算抓到的那些局 */
export function tally(duty: Duty, level: number, games: number, habit?: Habit, from = 0): Tally {
  let caught = 0;
  let secs = 0;
  let bunched = 0;
  for (let seed = from; seed < from + games; seed++) {
    const t = trial(duty, level, seed, habit);
    if (t.caught) {
      caught++;
      secs += t.secs;
    }
    bunched += t.bunched;
  }
  return { games, rate: caught / games, secs: caught ? secs / caught : 0, bunched: bunched / games };
}

/** 索引是 codeOf()；rate、bunched 是百分比，secs 是抓到時的平均秒數；不到兩個人的都是 0 */
export interface OddsFile {
  games: number;
  floors: { rate: number[]; secs: number[]; bunched: number[] }[];
}
