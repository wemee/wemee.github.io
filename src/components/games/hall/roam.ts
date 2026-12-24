/**
 * 沒人碰的時候，自己一台一台逛下去。
 *
 * 難的是「什麼時候該停」：投幣鈕永遠指著正前面那台，機台要是在人伸手的時候自己換掉，
 * 他就會被送進別的遊戲。所以有人在看、在決定就不換；真的剛好撞上，以他看到的那台為準。
 */

/** 沒人碰的時候，每台看幾秒 */
export const LINGER = 6;
/** 玩過的人放著不動多久，機器又開始自己逛 */
export const BORED = 45;
/** 自己換台之後這麼久以內按下去的，要的是剛剛那台：手伸出去的時候，眼前還是它 */
export const REACTION = 1;

/** `cameBack`：剛從遊戲裡出來的人是要回到那一台，不是來看輪播的 */
export function createRoam(cameBack = false) {
  let touched = false;
  let clock = 0;
  let idle = 0;
  let slip = { from: 0, when: -Infinity };
  const rest = () => (touched || cameBack ? BORED : 0);

  return {
    get touched() { return touched; },
    /** 有人操作了 */
    wake(): void {
      touched = true;
      idle = 0;
      slip.when = -Infinity;
    },
    /** 滑鼠在動，還沒按 */
    stir(): void {
      idle = Math.min(idle, rest());
    },
    /** 每一步問一次：現在要自己走去下一台嗎？`busy` 是有人正要決定，到時間才問 */
    tick(dt: number, busy: () => boolean): boolean {
      clock += dt;
      idle += dt;
      if (idle <= rest() + LINGER) return false;
      idle = rest();
      return !busy();
    },
    /** 記下剛剛自己從哪台走掉 */
    slipped(from: number): void {
      slip = { from, when: clock };
    },
    /** 這一刻按下去的人，要的是哪一台 */
    meant: (here: number): number => (clock - slip.when < REACTION ? slip.from : here),
  };
}
