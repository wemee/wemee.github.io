/**
 * 遊戲的時鐘。頓格就是不讓它走，但欠下的時間後面會快一點點補回來，
 * 所以箱子永遠踩得到配樂的拍子，一場也不會因為開了頓格就變長。
 */
const STEP = 1 / 60;
/** 最多欠幾秒，再多就追不回來了 */
const MAX_DEBT = 0.36;

export class Clock {
  /** 還沒還的秒數 */
  debt = 0;
  private hold = 0;
  private spare = 0;

  freeze(ms: number) {
    this.hold = Math.min(Math.max(this.hold, ms / 1000), Math.max(0, MAX_DEBT - this.debt));
  }

  get frozen() {
    return this.hold > 0;
  }

  /** 兩步之間走到哪裡，0～1，畫面內插用 */
  get alpha() {
    return this.spare / STEP;
  }

  /** 真實時間過了 dt 秒，遊戲要走幾步 */
  advance(dt: number): number {
    const stopped = Math.min(this.hold, dt);
    this.hold -= stopped;
    this.debt += stopped;
    const moving = dt - stopped;
    const repaid = Math.min(this.debt, moving * (0.5 + this.debt * 3));
    this.debt -= repaid;
    this.spare += moving + repaid;
    const steps = Math.floor(this.spare / STEP + 1e-9);
    this.spare = Math.max(0, this.spare - steps * STEP);
    return steps;
  }
}
