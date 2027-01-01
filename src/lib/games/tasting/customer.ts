/**
 * 電腦客人：沒人碰時自己演、換邊那一幕逃給樓管看，也拿來當「第一次玩的人」量難度。
 *
 * 他只看得到店員站哪、面向哪，不知道誰拿什麼口令，所以會把每個人都當成直直朝自己來。
 * 刻意不完美：看到的是零點幾秒前的樣子、只往前想幾格、偶爾嘴饞就不看人了，也會按錯路口。
 */
import { createRng } from '@/lib/kit/rng';
import { back, FAR, FLOORS, gridOf, type Grid } from './maps';
import { STEP, type Dir, type Frame } from './types';
import { RULES, TICKS } from './rules';

export interface Habit {
  /** 反應慢幾秒：看到的是這麼久以前的店員 */
  lag: number;
  /** 往前想幾格 */
  horizon: number;
  /** 要比店員早幾格到才敢走那條路；越小越敢擠 */
  margin: number;
  /** 每秒有多少機會嘴饞（貪心），一次幾秒；這段時間只看得到貼到臉上的人 */
  greed: number;
  greedFor: readonly [number, number];
  /** 每個路口有多少機會按錯或按太慢 */
  slip: number;
  /** 選路的隨興程度，單位是格 */
  whim: number;
}

export const HABITS = {
  /** 沒人碰時自己演：撐得久一點，但看得出會緊張 */
  demo: { lag: 0.12, horizon: 10, margin: 0.8, greed: 0.02, greedFor: [0.5, 1.2], slip: 0.01, whim: 0.7 },
  /** 換你當樓管時逃的那個人 */
  duty: { lag: 0.2, horizon: 8, margin: 0.6, greed: 0.03, greedFor: [0.5, 1.2], slip: 0.01, whim: 0.5 },
  /** 第一次玩的一般人 */
  novice: { lag: 0.35, horizon: 6, margin: 0.4, greed: 0.12, greedFor: [0.6, 1.5], slip: 0.08, whim: 1 },
  /** 第一次玩，而且手忙腳亂 */
  clumsy: { lag: 0.5, horizon: 4, margin: 0.2, greed: 0.2, greedFor: [0.8, 2], slip: 0.15, whim: 1.5 },
} as const satisfies Record<string, Habit>;

export interface Customer {
  /** 每一步都要叫，傳現在的畫面；回傳想走的方向，null＝照舊 */
  act(seen: Frame): Dir | null;
}

/** 嘴饞時多近才會回神（格） */
const STARTLE = 2;
/** 他在某人背後時，那個人要繞回來至少多花幾格 */
const TURNAROUND = 4;
/** 掉頭之後堅持多久（步） */
const COMMIT = 1.2 * TICKS;

export function createCustomer(seed: number, habit: Habit = HABITS.demo): Customer {
  const rng = createRng(seed);
  const delay = Math.round(habit.lag * TICKS);
  /** 最近看到的店員：剛離開的格、正要去的格、離那格還有多遠、被殺價了沒，照時間排 */
  let past: { from: number; to: number; rest: number; prey: boolean }[][] = [];
  let scene = '';
  let grid: Grid;
  let cell = -1;
  let rethink = 0;
  let greedy = 0;
  /** 這一陣子對四個方向的偏好。隔一秒左右才變一次，不然會在原地左右抖 */
  let mood = [0, 0, 0, 0];
  /** 上一次掉頭是第幾步 */
  let turnedAt = -COMMIT;

  const think = (f: Frame): Dir | null => {
    const p = f.shopper;
    const at = grid.at(p.x, p.y);
    const along = (p.x - grid.xs[at]) * STEP[p.dir].x + (p.y - grid.ys[at]) * STEP[p.dir].y;
    // 已經走過這格中間就來不及在這裡轉了，改想下一格
    const ahead = grid.next[at * 4 + p.dir];
    const from = along > RULES.cutLate && ahead >= 0 ? ahead : at;
    const saw = past[0];
    const threats = saw.filter((c) => !c.prey && (!greedy || grid.walk(c.from, at) <= STARTLE));
    const prey = f.haggle > 1.2 ? saw.filter((c) => c.prey) : [];
    /** 最快的那個店員幾格後會到這裡；把他想成不太會回頭 */
    const arrive = (to: number) => {
      let least = FAR;
      for (const c of threats) {
        const d = c.rest + grid.walk(c.to, to) + (grid.walk(c.from, to) < grid.walk(c.to, to) ? TURNAROUND : 0);
        if (d < least) least = d;
      }
      return least;
    };
    const nearest = threats.reduce((n, c) => Math.min(n, grid.walk(c.to, at)), FAR);

    // 掉頭要有理由；剛掉過頭更不想再掉一次，除非前面真的沒路
    const doubt = f.tick - turnedAt < COMMIT ? 30 : 5;

    let best: Dir | null = null;
    let top = -Infinity;
    for (const d of [0, 1, 2, 3] as Dir[]) {
      const first = grid.next[from * 4 + d];
      if (first < 0) continue;
      const turning = d === back(p.dir);
      // 走到那一格還要幾格路
      const head = from !== at ? (turning ? along : 2 - along) : turning ? 1 + along : 1 - along;
      // 從這個方向出去，趕在店員之前到得了哪些格子
      const seen = new Set([from]);
      let ring = arrive(first) > head + RULES.touch + habit.margin ? [first] : [];
      let deep = 0;
      let room = 0;
      let meal = Infinity;
      for (let n = head; ring.length && n < head + habit.horizon; n++) {
        deep++;
        const next: number[] = [];
        for (const c of ring) {
          if (seen.has(c)) continue;
          seen.add(c);
          room++;
          let bite = f.food[c] ? n : Infinity;
          // 有人逼近時折價券很香；沒人時先留著
          if (f.food[c] === 2) bite += nearest < 7 ? -8 : nearest > 12 ? 6 : 0;
          if (f.special && Math.round(f.special.x) === grid.xs[c] && Math.round(f.special.y) === grid.ys[c]) bite = n - 6;
          for (const k of prey) if (k.to === c || k.from === c) bite = Math.min(bite, n - 7);
          if (bite < meal) meal = bite;
          for (let e = 0; e < 4; e++) {
            const to = grid.next[c * 4 + e];
            if (to >= 0 && !seen.has(to) && arrive(to) > n + 1 + RULES.touch + habit.margin) next.push(to);
          }
        }
        ring = next;
      }
      if (meal === Infinity) {
        // 附近沒得吃，往最近的那口走
        let far = FAR;
        for (let i = 0; i < f.food.length; i++) if (f.food[i]) far = Math.min(far, grid.walk(first, i));
        meal = far + habit.horizon / 2;
      }
      // 先求不被堵到，再看哪邊有得吃
      const score = -(habit.horizon - deep) * 8 + Math.min(room, 14) * 0.25 - Math.min(meal, 24)
        + (deep ? 0 : (arrive(first) - head) * 4) + (d === p.dir ? 1 : turning ? -doubt : 0) + mood[d];
      if (score > top) {
        top = score;
        best = d;
      }
    }
    if (best === back(p.dir) && p.moving) turnedAt = f.tick;
    return best;
  };

  return {
    act(f) {
      if (f.scene !== scene) {
        scene = f.scene;
        grid = gridOf(FLOORS.find((x) => x.id === scene)!);
      }
      if (f.phase !== 'play') {
        past = [];
        cell = -1;
        turnedAt = -COMMIT;
        return null;
      }
      past.push(f.clerks.filter((c) => c.mood !== 'counter' && c.mood !== 'ask').map((c) => {
        const near = grid.at(c.x, c.y);
        // 還在走出來的人，當他已經站在門口
        const from = grid.isOpen(near) ? near : grid.door;
        const along = (c.x - grid.xs[from]) * STEP[c.dir].x + (c.y - grid.ys[from]) * STEP[c.dir].y;
        const ahead = grid.next[from * 4 + c.dir];
        const passed = along > 0 && ahead >= 0;
        return { from, to: passed ? ahead : from, rest: Math.min(1, passed ? 1 - along : Math.abs(along)), prey: c.mood === 'scared' };
      }));
      if (past.length > delay + 1) past.shift();

      if (rng.chance(1 / TICKS)) mood = mood.map(() => rng.gauss(0, habit.whim));
      if (greedy) greedy--;
      else if (rng.chance(habit.greed / TICKS)) greedy = Math.round(rng.range(...habit.greedFor) * TICKS);

      const at = grid.at(f.shopper.x, f.shopper.y);
      // 進到新的一格、或過了一陣子，才重新想一次
      if (at === cell && --rethink > 0) return null;
      const entered = at !== cell;
      cell = at;
      rethink = Math.round(rng.range(0.14, 0.26) * TICKS);
      const want = think(f);
      if (entered && grid.exits[at] > 2 && rng.chance(habit.slip)) return rng.chance(0.5) ? null : rng.pick([0, 1, 2, 3] as Dir[]);
      return want === f.shopper.dir && f.shopper.moving ? null : want;
    },
  };
}
