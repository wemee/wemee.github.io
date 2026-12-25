/**
 * 房間裡站著整棟公寓，公寓裡有這間房間：同一個縮小的動作一直套下去。
 * 這裡只有幾何和「往裡面掉」的規則，沒有畫面；畫的在 droste.draw.ts，droste.test.ts 看著。
 */
import { plan, type RoomDef } from '@/components/home/rooms';
import { clamp, damp } from '@/lib/kit/juice';

export const ME = 'fractal';

/** 照 Rooms.astro 在 1280 寬時的樣子，單位是那一頁的 px */
const PAGE = 1280;
const U = 9.728;
const SLAB = 10;
const STAIRS = 237;
/** 「樓下住了 N 戶」那一條 */
export const HEAD = 118;
export const PLATE = { left: 84, right: 74, side: 92 };
/** 牆和地板交界在房間多高的地方；公寓站在地板上，離底多遠 */
export const FLOOR = 0.915;
const FEET = 0.965;

export interface Box { x: number; y: number; w: number; h: number }
/** 放大 k 倍再搬到 (x, y)：p → k·p + (x, y) */
export interface Zoom { k: number; x: number; y: number }
export interface Cell { room: RoomDef; box: Box; view: Box; plate: Box }
export interface House {
  w: number;
  h: number;
  cells: Cell[];
  /** 自己那一間的畫面在整棟的哪裡 */
  view: Box;
  /** 整棟 → 站在那一間裡的整棟 */
  inward: Zoom;
}

export const after = (outer: Zoom, inner: Zoom): Zoom => ({ k: outer.k * inner.k, x: outer.k * inner.x + outer.x, y: outer.k * inner.y + outer.y });
/** 怎麼縮都不會動的那一點：p = k·p + (x, y) */
export const fixedPoint = ({ k, x, y }: Zoom) => ({ x: x / (1 - k), y: y / (1 - k) });

/** 整棟的排法。aspect 是這間房間在螢幕上的寬除以高：自己那層樓跟著調，裡外才是同一個形狀 */
export function buildHouse(rooms: RoomDef[], aspect: number): House {
  const both = PAGE - STAIRS - 4 * SLAB;
  const left = (both * 2.1) / 3.1;
  const columns = { 1: [SLAB, left], 2: [SLAB * 2 + left, STAIRS], 3: [SLAB * 3 + left + STAIRS, both - left] };
  const { seats, rows } = plan(rooms.map((r) => (r.id === ME ? { ...r, high: Math.round((left / aspect + PLATE.left + SLAB) / U) } : r)));
  const cells = seats.map(({ id, column, row, span }): Cell => {
    const room = rooms.find((r) => r.id === id)!;
    const [x, w] = columns[column];
    const box = { x, y: HEAD + (row - 1) * U + SLAB, w, h: span * U - SLAB };
    if (room.plate === 'side') return { room, box, view: { ...box, x: x + PLATE.side, w: w - PLATE.side }, plate: { ...box, w: PLATE.side } };
    const high = column === 3 ? PLATE.right : PLATE.left;
    const top = room.plate === 'top';
    return { room, box, view: { ...box, y: box.y + (top ? high : 0), h: box.h - high }, plate: { ...box, y: top ? box.y : box.y + box.h - high, h: high } };
  });
  const w = PAGE;
  const h = HEAD + rows * U + SLAB;
  const { view } = cells.find((c) => c.room.id === ME)!;
  const k = Math.min((view.w * 0.94) / w, (view.h * (FEET - 0.03)) / h);
  return { w, h, cells, view, inward: { k, x: view.x + (view.w - w * k) / 2, y: view.y + view.h * FEET - h * k } };
}

/**
 * 掉到第 at 層時，最外面那棟在螢幕上的哪裡。整數層：這間房間的畫面剛好鋪滿螢幕。
 * 每掉一層就放大 1/k 倍，對著不動點放；放滿一層，裡面那棟剛好站到外面那棟的位置，所以只看小數。
 */
export function camera(house: House, at: number, width: number, height: number): Zoom {
  const { view, inward } = house;
  const k = Math.max(width / view.w, height / view.h);
  const start = { k, x: width / 2 - k * (view.x + view.w / 2), y: height / 2 - k * (view.y + view.h / 2) };
  const p = fixedPoint(inward);
  const zoom = inward.k ** -(at - Math.floor(at));
  const [qx, qy] = [k * p.x + start.x, k * p.y + start.y];
  return { k: k * zoom, x: qx - k * zoom * p.x, y: qy - k * zoom * p.y };
}

/** 從外到內每一棟各在哪裡，小到看不見為止 */
export function levels(house: House, at: number, width: number, height: number, smallest = 0.5): Zoom[] {
  const list = [camera(house, at, width, height)];
  while (list[list.length - 1].k * house.w * house.inward.k > smallest) list.push(after(list[list.length - 1], house.inward));
  return list;
}

/** 沒人碰的時候幾秒掉一層 */
const IDLE = 1 / 11;
/** 落地之後站穩一下再繼續掉 */
const REST = 1.1;
const SPRING = { pull: 8.5, damping: 0.72 };
const GENTLE = { pull: 2.4, damping: 1 };
/** 點一下至少要掉這麼多層 */
export const LEAST = 0.55;
/** 一秒最多掉幾層，再快眼睛就跟不上了 */
const FASTEST = 5;

/** 往裡面掉。沒人碰慢慢掉；點一下，猛地掉到下一層站住，連點就一路往下。calm：不自己動，掉也慢慢掉 */
export class Fall {
  /** 掉了幾層。整數是整棟剛好站在房間裡 */
  at = 0;
  speed = 0;
  /** 先站著，等 wake() 才開始掉 */
  private rest = Infinity;
  private goal: number | null = null;
  constructor(private calm = false) {}

  /** 有人看到這間房間了 */
  wake() {
    if (!this.calm) this.rest = Math.min(this.rest, REST);
  }

  get falling() {
    return this.goal !== null;
  }

  drop() {
    // 快掉到底了就算進下一層，不然那一下幾乎看不出來
    this.goal = this.goal === null ? Math.ceil(this.at + LEAST) : this.goal + 1;
  }

  step(dt: number) {
    if (this.goal !== null) {
      const { pull, damping } = this.calm ? GENTLE : SPRING;
      this.speed = clamp(this.speed + ((this.goal - this.at) * pull * pull - 2 * damping * pull * this.speed) * dt, -FASTEST, FASTEST);
      this.at += this.speed * dt;
      if (Math.abs(this.goal - this.at) < 4e-4 && Math.abs(this.speed) < 0.02) {
        this.at = this.goal;
        this.goal = null;
        this.speed = 0;
        this.rest = this.calm ? Infinity : REST;
      }
      return;
    }
    this.rest -= dt;
    this.speed = damp(this.speed, this.rest > 0 ? 0 : IDLE, 3, dt);
    this.at += this.speed * dt;
  }
}
