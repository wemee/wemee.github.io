/**
 * 一顆一顆量電子有多快，疊成一堆。沒有畫面。
 * 每一顆的左右就是它真正的速度，上下是它在那一格裡第幾個到。高度用「山頂是 1」來算，和 shape.bright() 同一把尺：
 * 疊出來的和曲線對不對得上，測試裡就比得出來。
 */
import type { Rng } from '@/lib/kit/rng';
import { speedOf, type Shape } from './packet';

/** 螢幕左右兩邊是每秒幾公里 */
export const VMAX = 1200;
/** 山很胖的時候分成幾格。再多，每一格分到的顆數太少，要按很多次才看得出是一座山 */
const FEWEST = 35;

export class Piles {
  /** 一定是奇數，正中央才有一格 */
  readonly bins: number;
  /** 每一格裡，照先後順序，每一顆在螢幕的哪裡（0 最左、1 最右） */
  readonly columns: number[][];
  /** 量了幾顆、已經落定的有幾顆（飛出螢幕的也算） */
  measured = 0;
  settled = 0;
  /** 山頂那一格佔全部的幾成 */
  private readonly crown: number;

  /** nm 是電子關在多窄的地方；width 是螢幕幾個 px 寬，山越瘦就切得越細，但不能細過一顆點 */
  constructor(private readonly shape: Shape, private readonly nm: number, width: number) {
    const fine = (2 * VMAX) / speedOf(0.1, nm);
    this.bins = 2 * Math.floor(Math.min(Math.max(FEWEST, fine), width / 3) / 2) + 1;
    this.columns = Array.from({ length: this.bins }, () => []);
    this.crown = (2 * VMAX) / this.bins / speedOf(shape.area, nm);
  }

  /** 量一顆，回傳每秒幾公里 */
  measure(rng: Rng): number {
    this.measured++;
    return speedOf(this.shape.draw(rng.next()), this.nm);
  }

  /** 這個速度會落在哪一格；飛出螢幕是 undefined */
  column(v: number): number[] | undefined {
    return this.columns[Math.floor(Piles.x(v) * this.bins)];
  }

  static x = (v: number) => 0.5 + v / VMAX / 2;

  settle(v: number) {
    this.settled++;
    this.column(v)?.push(Piles.x(v));
  }

  /** 一顆多高（山頂是 1）。少的時候就是一顆點的大小 dot，多了就照比例縮，山頂那一格剛好頂到曲線 */
  unit(dot: number): number {
    return Math.min(dot, 1 / (this.settled * this.crown));
  }
}
