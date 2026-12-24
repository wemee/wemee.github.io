/**
 * 樓下那張登山地圖的規則：點哪裡，哪裡就有人喊一聲，散在山裡的人聽到了跳一下、聽不到頭上一個叉。
 * 聽不聽得到照電波六課同一套算法（coverage.ts），所以叉一定落在圈圈畫不到的地方。
 * 沒人點就自己換地方喊。沒有畫面，holler.test.ts 看著。
 */
import { clamp } from '@/lib/kit/juice';
import { coverage, type Coverage } from '@/lib/rf/map/coverage';
import { PLACES } from '@/lib/rf/map/places';
import type { Spot } from '@/lib/rf/map/terrain';

/** 誰在山裡：山徑上三個、溪谷和稜線上幾個 */
export const PEOPLE: Spot[] = [PLACES.hut, PLACES.cliff, { x: 8.5, y: 6.65 }, { x: 8.55, y: 4.05 }, { x: 8.7, y: 2.15 }, { x: 4.4, y: 6.2 }, { x: 3.0, y: 4.7 }, { x: 10.6, y: 3.6 }, { x: 11.4, y: 5.6 }];
/** 沒人點的時候輪流從這些地方喊，每一處都有人聽到、有人聽不到（手機看得到的範圍裡也是） */
export const TOUR: Spot[] = [{ x: 5.4, y: 2.1 }, { x: 7, y: 6.5 }, { x: 5.6, y: 4.9 }, { x: 7.16, y: 2.1 }];

/** 前緣一秒走幾公里 */
const SPEED = 4.6;
/** 一聲演幾秒、最後幾秒淡掉 */
const LASTS = 6.5;
const FADE = 0.5;
/** 點在一個人附近（公里），就是他喊 */
const CLOSE = 0.4;

export interface Listener extends Spot {
  /** 聽不聽得到現在這一聲 */
  hears: boolean;
  /** 電波到他那裡之後幾秒，負的是還沒到 */
  since: number;
}

export class Holler {
  from: Spot = TOUR[0];
  field!: Coverage;
  /** 喊了幾秒 */
  age = 0;
  listeners: Listener[] = [];
  private turn = 0;

  constructor() {
    this.shout(TOUR[0]);
  }

  /** 換人喊。正在傳的那一聲就算了 */
  shout(p: Spot) {
    const near = PEOPLE.filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < CLOSE).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    this.from = near[0] ?? p;
    this.field = coverage(this.from, { rays: 240, reach: 11 });
    this.age = 0;
    this.listeners = PEOPLE.filter((q) => !near.includes(q)).map(({ x, y }) => ({ x, y, hears: this.field.at({ x, y }) > 0, since: -Math.hypot(x - this.from.x, y - this.from.y) / SPEED }));
  }

  /** 回傳這一格電波剛到的人 */
  step(dt: number): Listener[] {
    this.age += dt;
    if (this.age >= LASTS) this.shout(TOUR[++this.turn % TOUR.length]);
    return this.listeners.filter((q) => (q.since += dt) >= 0 && q.since < dt);
  }

  /** 前緣走到幾公里 */
  get front(): number {
    return this.age * SPEED;
  }

  /** 換人之前先淡掉，0–1 */
  get alpha(): number {
    return clamp((LASTS - this.age) / FADE, 0, 1);
  }
}
