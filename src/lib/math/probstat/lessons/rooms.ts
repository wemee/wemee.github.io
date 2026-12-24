/**
 * 第 5 課第二張圖的規則：一間房子、幾扇門、一群亂走的人。
 * 每個人待一下，隨便挑一扇開著的門走過去。每一趟花的時間都一樣，
 * 所以「人數的比例」就是「門數的比例」，不會因為哪間比較大而偏掉。
 */
import type { Pt } from '@/lib/math/paper/pen';

export const ROOMS = ['廚房', '客廳', '廁所', '走廊', '房間'] as const;
export const TOILET = 2;
/** 哪兩間之間有門 */
export const DOORS = [[0, 1], [0, 2], [0, 3], [1, 3], [1, 4], [2, 3], [3, 4]] as const;

export interface Room {
  x: readonly [number, number];
  y: readonly [number, number];
  /** 房名和人數寫在哪個角落，那裡不站人 */
  sign: readonly ['left' | 'right', 'top' | 'bottom'];
}
export interface Door {
  at: Pt;
  /** 開在直的牆上還是橫的牆上。直牆：前一間在左；橫牆：前一間在上 */
  wall: 'v' | 'h';
  /** 鉸鏈換到另一邊，門板才不會互撞 */
  flip?: boolean;
}
export interface Plan {
  size: readonly [number, number];
  rooms: Room[];
  doors: Door[];
  /** 隔間牆：直或橫、位置、從哪到哪 */
  walls: (readonly ['v' | 'h', number, number, number])[];
  /** 角落留給字的大小 */
  sign: readonly [number, number];
}
/** 橫的平面圖，給電腦 */
export const WIDE: Plan = {
  size: [10, 6],
  rooms: [
    { x: [0, 3.4], y: [3, 6], sign: ['left', 'top'] },
    { x: [3.4, 10], y: [3, 6], sign: ['left', 'top'] },
    { x: [0, 2.2], y: [0, 3], sign: ['left', 'bottom'] },
    { x: [2.2, 6.4], y: [0, 3], sign: ['left', 'bottom'] },
    { x: [6.4, 10], y: [0, 3], sign: ['left', 'bottom'] },
  ],
  doors: [
    { at: [3.4, 3.98], wall: 'v' },
    { at: [1.1, 3], wall: 'h' },
    { at: [2.9, 3], wall: 'h', flip: true },
    { at: [5, 3], wall: 'h' },
    { at: [8.2, 3], wall: 'h' },
    { at: [2.2, 2.02], wall: 'v' },
    { at: [6.4, 2.02], wall: 'v' },
  ],
  walls: [['h', 3, 0, 10], ['v', 3.4, 3, 6], ['v', 2.2, 0, 3], ['v', 6.4, 0, 3]],
  sign: [1.75, 1.3],
};
/** 同一間房子的直的平面圖，給手機 */
export const TALL: Plan = {
  size: [6.6, 8.4],
  rooms: [
    { x: [0, 3.3], y: [4.7, 8.4], sign: ['left', 'top'] },
    { x: [0, 3.3], y: [0, 4.7], sign: ['left', 'top'] },
    { x: [3.3, 6.6], y: [6.2, 8.4], sign: ['right', 'top'] },
    { x: [3.3, 6.6], y: [2.9, 6.2], sign: ['right', 'top'] },
    { x: [3.3, 6.6], y: [0, 2.9], sign: ['right', 'top'] },
  ],
  doors: [
    { at: [2.3, 4.7], wall: 'h' },
    { at: [3.3, 7.1], wall: 'v' },
    { at: [3.3, 5.6], wall: 'v' },
    { at: [3.3, 3.8], wall: 'v' },
    { at: [3.3, 1.4], wall: 'v' },
    { at: [4.25, 6.2], wall: 'h', flip: true },
    { at: [4.25, 2.9], wall: 'h', flip: true },
  ],
  walls: [['v', 3.3, 0, 8.4], ['h', 4.7, 0, 3.3], ['h', 6.2, 3.3, 6.6], ['h', 2.9, 3.3, 6.6]],
  sign: [1.85, 1.7],
};
/** 客廳 3、走廊 3、房間 2、廚房 1、廁所 1，剛好十個門邊 */
export const OPEN = [true, false, false, true, true, true, true];

export const degrees = (open: readonly boolean[]): number[] =>
  ROOMS.map((_, r) => DOORS.reduce((n, d, i) => n + (open[i] && (d[0] === r || d[1] === r) ? 1 : 0), 0));

/** 每一間屬於哪一塊走得通的地方 */
export function groups(open: readonly boolean[]): number[] {
  const of = ROOMS.map((_, r) => r);
  for (let again = true; again; ) {
    again = false;
    DOORS.forEach(([a, b], i) => {
      if (!open[i] || of[a] === of[b]) return;
      of[a] = of[b] = Math.min(of[a], of[b]);
      again = true;
    });
  }
  return of;
}

/** 走久了每一間該有幾個人。走不通的話，要看現在各塊裡有幾個人 */
export function expected(open: readonly boolean[], now: readonly number[]): number[] {
  const deg = degrees(open);
  const of = groups(open);
  return ROOMS.map((_, r) => {
    const mine = ROOMS.map((_, q) => q).filter((q) => of[q] === of[r]);
    const sum = mine.reduce((n, q) => n + deg[q], 0);
    const people = mine.reduce((n, q) => n + now[q], 0);
    return sum ? (people * deg[r]) / sum : now[r];
  });
}

/**
 * 從現在的人數走到散開，大約要幾秒：每一間和走久了的樣子都差不到 1 人。
 * 還沒散開的那段，門邊的次數記到的是「從哪裡出發」，不是「走久了」，兩邊一定差很多
 */
export function settling(open: readonly boolean[], now: readonly number[]): number {
  const deg = degrees(open);
  const goal = expected(open, now);
  const dt = 0.1;
  let people = [...now];
  let t = 0;
  for (; t < 60 && people.some((n, r) => Math.abs(n - goal[r]) > 1); t += dt) {
    const come = ROOMS.map(() => 0);
    DOORS.forEach(([a, b], i) => {
      if (!open[i]) return;
      come[a] += people[b] / deg[b];
      come[b] += people[a] / deg[a];
    });
    people = people.map((n, r) => (deg[r] ? n + ((come[r] - n) * dt) / (TRIP + STAY) : n));
  }
  return t;
}

/** 廁所兩扇門都開、全部剛好開四扇，而且沒有人被關在別間：走久了廁所就是四分之一的人 */
export function quartered(open: readonly boolean[], now: readonly number[]): boolean {
  const deg = degrees(open);
  const sum = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
  return deg[TOILET] === 2 && sum(deg) === 8 && Math.abs(expected(open, now)[TOILET] - sum(now) / 4) < 1e-9;
}

export interface Walker {
  room: number;
  at: Pt;
  from: Pt;
  to: Pt;
  /** 正要走哪一扇門，-1 是在房間裡待著 */
  door: number;
  /** 剩幾秒 */
  left: number;
  crossed: boolean;
}

/** 走一趟多久；待在房間裡平均多久 */
export const TRIP = 0.9;
export const STAY = 0.7;

type Rand = () => number;

export function spot({ rooms, sign }: Plan, r: number, rand: Rand): Pt {
  const { x, y, sign: [side, edge] } = rooms[r];
  for (;;) {
    const at: Pt = [x[0] + 0.3 + rand() * (x[1] - x[0] - 0.6), y[0] + 0.3 + rand() * (y[1] - y[0] - 0.6)];
    const wide = side === 'left' ? at[0] - x[0] : x[1] - at[0];
    const deep = edge === 'top' ? y[1] - at[1] : at[1] - y[0];
    if (wide > sign[0] || deep > sign[1]) return at;
  }
}

const settle = (plan: Plan, room: number, rand: Rand): Walker => {
  const at = spot(plan, room, rand);
  return { room, at, from: at, to: at, door: -1, left: -STAY * Math.log(1 - rand()), crossed: false };
};
export const crowd = (plan: Plan, n: number, room: number, rand: Rand): Walker[] => Array.from({ length: n }, () => settle(plan, room, rand));
/** 換一張平面圖：每個人留在原本那一間 */
export const redraw = (plan: Plan, people: readonly Walker[], rand: Rand): Walker[] => people.map((w) => settle(plan, w.room, rand));

/** 走 dt 秒。cross 在有人跨過門的那一刻叫：dir 0 是照 between 的順序走，1 是反方向 */
export function move(plan: Plan, people: Walker[], open: readonly boolean[], dt: number, rand: Rand, cross?: (door: number, dir: 0 | 1) => void): void {
  for (const w of people) {
    w.left -= dt;
    if (w.door < 0) {
      if (w.left > 0) continue;
      const ways = DOORS.map((_, i) => i).filter((i) => open[i] && (DOORS[i][0] === w.room || DOORS[i][1] === w.room));
      if (!ways.length) {
        w.left = 0.4;
        continue;
      }
      w.door = ways[Math.min(Math.floor(rand() * ways.length), ways.length - 1)];
      const [a, b] = DOORS[w.door];
      w.from = w.at;
      w.to = spot(plan, w.room === a ? b : a, rand);
      w.left = TRIP;
      w.crossed = false;
      continue;
    }
    const k = 1 - Math.max(w.left, 0) / TRIP;
    const gate = plan.doors[w.door].at;
    const half = k < 0.5 ? k * 2 : k * 2 - 1;
    const [p, q] = k < 0.5 ? [w.from, gate] : [gate, w.to];
    w.at = [p[0] + (q[0] - p[0]) * half, p[1] + (q[1] - p[1]) * half];
    if (k >= 0.5 && !w.crossed) {
      w.crossed = true;
      const [a, b] = DOORS[w.door];
      const dir = w.room === a ? 0 : 1;
      w.room = dir ? a : b;
      cross?.(w.door, dir);
    }
    if (w.left > 0) continue;
    w.door = -1;
    w.left = -STAY * Math.log(1 - rand());
  }
}

export const headcount = (people: readonly Walker[]): number[] => ROOMS.map((_, r) => people.reduce((n, w) => n + (w.room === r ? 1 : 0), 0));
