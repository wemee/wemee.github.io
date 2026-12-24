/** 耳力測驗的規則：聽兩聲，猜第二聲比較高還是低。過一格就剪短一點，錯三次結束。 */

/** 每一格剩幾毫秒 */
export const RUNGS = [120, 60, 30, 20, 12, 8, 5, 3] as const;
export const LIVES = 3;
/** 長的猜對一次就過；短的要兩次，不然瞎猜也會一直過 */
export const need = (rung: number) => (rung < 3 ? 1 : 2);

export class EarTest {
  /** 正在考第幾格 */
  rung = 0;
  /** 這一格已經猜對幾次 */
  streak = 0;
  wrong = 0;
  /** 每一次的結果，照順序 */
  readonly log: { rung: number; right: boolean }[] = [];

  get over() {
    return this.wrong >= LIVES || this.rung >= RUNGS.length;
  }
  get ms() {
    return RUNGS[Math.min(this.rung, RUNGS.length - 1)];
  }
  /** 撐到幾毫秒：最後一格整格通過的；第一格都沒過是 null */
  get reached(): number | null {
    return this.rung ? RUNGS[this.rung - 1] : null;
  }

  /** 猜錯留在原地重考，猜對的次數也重數 */
  answer(right: boolean) {
    if (this.over) return;
    this.log.push({ rung: this.rung, right });
    if (!right) {
      this.wrong++;
      this.streak = 0;
    } else if (++this.streak >= need(this.rung)) {
      this.rung++;
      this.streak = 0;
    }
  }
}

/** guess 是第幾格的旗子；-1 是「第一格就不行」。沒插旗是 null */
export function verdict(guess: number | null, reached: number | null, overlapped: number, looked = false): string {
  const organ = looked ? '眼睛' : '耳朵';
  const got = reached === null ? `第一格就倒了。再來一次，${looked ? '數數看哪一段比較密' : '這次把喇叭開大聲一點'}。` : `你撐到 ${reached} 毫秒。`;
  if (reached === null) return got;
  const rung = RUNGS.indexOf(reached as (typeof RUNGS)[number]);
  const bet = guess === null ? '' : rung === guess ? '跟你押的一樣，你很懂自己。' : rung > guess ? `你只押 ${RUNGS[guess]}，太小看自己了。` : `你押了 ${RUNGS[guess]}。`;
  const pct = Math.round(overlapped * 100);
  const why = rung === RUNGS.length - 1
    ? `螢幕上兩座山疊了 ${pct}%，你還是${looked ? '看' : '聽'}得出來。這不算打破原理，下面有講。`
    : overlapped < 0.35
      ? `可是螢幕上兩座山才疊了 ${pct}%，這次是${organ}的問題。`
      : `再短一格，兩座山就疊了 ${pct}%，分不開的不只是${organ}。`;
  return `${got}${bet}${why}`;
}
