/**
 * 先下注再量的流程。畫面在 Bet.astro。
 *   const game = bet('bet', {
 *     guess: () => line.values,                     // 還沒猜就回 null
 *     measure: async (guess) => truth,              // 真的去做實驗，做完回傳量到的
 *     verdict: (guess, truth) => '一句中肯的話',     // 不猜直接量時 guess 是 null
 *     reset: () => line.clear(),                    // 再賭一次
 *   });
 *   line 畫好時呼叫 game.arm()，紅色按鍵才會亮。換一題用 game.pose('新的問題', '怎麼下注')。
 */
import { button } from './controls';
import { find } from './dom';

export type BetState = 'ask' | 'armed' | 'running' | 'told';

export interface BetOptions<G, T> {
  guess(): G | null;
  measure(guess: G | null): T | Promise<T>;
  verdict(guess: G | null, truth: T): string;
  /** 按「再賭一次」時清掉畫面。清完 guess() 還有值（旋鈕停在那裡）就直接可以再量；不給就沒有第二次，按鍵停在「量完了」 */
  reset?(): void;
  onState?(state: BetState): void;
}

export interface Bet {
  readonly state: BetState;
  /** 訪客猜好了（畫好線、轉過旋鈕） */
  arm(): void;
  /** 直接開始量，等於按下按鍵 */
  go(): Promise<void>;
  /** 換一題：問題和怎麼下注 */
  pose(ask: string, how: string): void;
}

export function bet<G, T>(target: string | HTMLElement, options: BetOptions<G, T>): Bet {
  const el = find(target);
  const told = el.querySelector<HTMLElement>('[data-told]')!;
  const skip = el.querySelector<HTMLButtonElement>('[data-skip]');
  let state: BetState = 'ask';

  const key = button(`${el.id}-go`, () => (state === 'told' ? again() : api.go()));
  const first = key.text;
  const set = (next: BetState) => {
    // 字變成「…」按鍵會縮一截，旁邊的東西就跟著動；量的時候照原來的寬度撐著
    if (next === 'running') key.el.style.minWidth = `${key.el.offsetWidth}px`;
    else if (state === 'running') key.el.style.minWidth = '';
    state = next;
    el.dataset.state = next;
    key.lit = next === 'armed';
    key.disabled = next === 'ask' || next === 'running' || (next === 'told' && !options.reset);
    key.text = next === 'running' ? '…' : next !== 'told' ? first : options.reset ? '再賭一次' : '量完了';
    options.onState?.(next);
  };
  const again = () => {
    options.reset?.();
    // 線會被擦掉，旋鈕還停在上次的位置；手上已經有猜測就直接能按，不必叫人再轉一下
    set(options.guess() === null ? 'ask' : 'armed');
  };
  skip?.addEventListener('click', () => run(null));

  const run = async (guess: G | null) => {
    if (state === 'running') return;
    set('running');
    try {
      const truth = await options.measure(guess);
      told.textContent = options.verdict(guess, truth);
    } catch (error) {
      // 量到一半壞了：留著他的猜測，讓他能再按一次，不能整台卡在「…」
      console.error(`${el.id} 沒有量完`, error);
      return set(options.guess() === null ? 'ask' : 'armed');
    }
    set('told');
  };
  const api: Bet = {
    get state() {
      return state;
    },
    arm: () => {
      if (state === 'ask') set('armed');
    },
    go: () => run(options.guess()),
    pose(ask, how) {
      el.querySelector('.ask .ph-phrases')!.textContent = ask;
      el.querySelector('.how')!.textContent = how;
    },
  };
  return api;
}

/**
 * 猜的和真的兩條線差多少，拿來決定那句話怎麼講。兩條要一樣長。
 * 猜的是 crt.sketch() 畫出來的線，就只比他畫到的那一段：沒畫到的地方他沒說，不能算他錯。
 */
export function compare(guess: ArrayLike<number> & { from?: number; to?: number }, truth: ArrayLike<number>): {
  /** 平均差多少，除以真的那條的高低落差：0.05 是很準，0.3 以上是另一條線 */
  off: number;
  /** 兩條起伏像不像：1 同步、0 無關、-1 正好相反 */
  alike: number;
  /** 差最多的地方，0～1 是從左到右 */
  worst: number;
} {
  const last = Math.min(guess.length, truth.length) - 1;
  const { from = 0, to = last } = guess;
  const n = to - from + 1;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= last; i++) {
    lo = Math.min(lo, truth[i]);
    hi = Math.max(hi, truth[i]);
  }
  let sg = 0, st = 0, sq = 0, worst = from, most = -1;
  for (let i = from; i <= to; i++) {
    sg += guess[i];
    st += truth[i];
    const d = Math.abs(guess[i] - truth[i]);
    sq += d * d;
    if (d > most) [most, worst] = [d, i];
  }
  let gg = 0, tt = 0, gt = 0;
  for (let i = from; i <= to; i++) {
    const g = guess[i] - sg / n;
    const t = truth[i] - st / n;
    gg += g * g;
    tt += t * t;
    gt += g * t;
  }
  return { off: Math.sqrt(sq / n) / (hi - lo || 1), alike: gg && tt ? gt / Math.sqrt(gg * tt) : 0, worst: worst / last };
}
