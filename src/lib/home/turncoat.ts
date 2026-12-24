/**
 * 樓下那面黑板的規則：4 站著，9 的手伸下來補一筆就改口；再碰一下，4 拿板擦搶回去。
 * 沒人碰就自己輪流演。沒有畫面，turncoat.test.ts 看著，也拿真的模型對過答案。
 */
import { polylines, resample } from '@/lib/digits/path';
import type { Stroke } from '@/lib/digits/ink';
import { clamp } from '@/lib/kit/juice';

/** 手寫辨識那一頁開場示範的同一個 4，黑板座標 0–280 */
export const FOUR: Stroke[] = polylines('M30 14C29 30 26 44 26 54C44 56 60 54 74 52M66 14C65 40 63 66 62 92')
  .map((s) => resample(s.map((v) => 50 + v * 1.8), 4));
/** 那一頁的提示替 9 想出來的一筆（真的模型算的） */
export const PATCH: Stroke = resample([134, 62.5, 155, 83], 2);
/** 模型的答案：寫著 4、補完之後，十個數字各有多少把握。沒寫的都是 0 */
export const ODDS = { 4: { 4: 1 }, 9: { 9: 0.99, 4: 0.004 } } as const satisfies Record<number, Record<number, number>>;
/** 最有把握的那個怎麼喊（words.ts 的 shout，把握 98% 以上） */
export const shout = (n: Said) => `${n}！一定是 ${n}！`;

export type Said = 4 | 9;

/** 手伸到、動手、收回去各花幾秒 */
export const T = { out: 0.3, work: 0.34, back: 0.4 };
/** 沒人碰的時候：4 多久之後 9 開始求情、再多久自己動手；改口之後 4 多久搶回去 */
const WAIT = { beg: 1.1, four: 4.2, nine: 4.4 };

export class Turncoat {
  said: Said = 4;
  /** 改口之後過了幾秒 */
  since = 9;
  /** 正在動手的是誰（9 補一筆、4 擦掉），走了幾秒；0 是沒人動手 */
  mover: Said | 0 = 0;
  at = 0;
  /** 沒人碰幾秒了 */
  private idle = 0;

  /** 碰一下：沒人動手就換另一個動手，已經在動手就馬上做完 */
  touch() {
    this.idle = 0;
    if (this.mover && this.mover !== this.said) this.flip();
    else this.start();
  }

  private start() {
    this.mover = this.said === 4 ? 9 : 4;
    this.at = 0;
  }

  private flip() {
    this.said = this.mover as Said;
    this.since = 0;
    this.at = Math.max(this.at, T.out + T.work);
  }

  /** 改口的那一格回傳 true */
  step(dt: number): boolean {
    this.since += dt;
    if (this.mover) {
      this.at += dt;
      const done = this.mover !== this.said && this.at >= T.out + T.work;
      if (done) this.flip();
      if (this.at >= T.out + T.work + T.back) this.mover = 0;
      return done;
    }
    this.idle += dt;
    if (this.idle > (this.said === 4 ? WAIT.four : WAIT.nine)) {
      this.idle = 0;
      this.start();
    }
    return false;
  }

  /** 9 眼巴巴比著要補的地方 */
  get begging(): boolean {
    return !this.mover && this.said === 4 && this.idle > WAIT.beg;
  }

  /** 誰的手還伸著：動完手的那一刻才收 */
  get reaching(): Said | 0 {
    return this.at < T.out + T.work ? this.mover : 0;
  }

  /** 那一筆畫到哪、或擦到哪，0–1 */
  get stroke(): number {
    return this.mover ? clamp((this.at - T.out) / T.work, 0, 1) : 0;
  }
}
