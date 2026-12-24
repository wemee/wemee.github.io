/**
 * 死了要倒帶到哪一步。遊戲答應的是「撐不住就還我」，所以倒回去的地方，照著粉筆走一定不能死。
 *
 * 只記「那時候說還有救」不夠，那句話可能是走到一半的舊路給的，或是要賭下一顆水果掉在哪。
 * 倒帶前換一個什麼都不記得的電腦，站在那一步上重新問一次，不保證活就再往前找。
 * 同一個洞掉兩次就不再給死巷，倒遠一點，回到追得到尾巴的地方。
 */
import type { Rng } from '@/lib/kit/rng';
import type { Board } from './board';
import { Pilot, type Plan } from './pilot';

/** 照著走一定不會死 */
const SURE = 1;
/** 追得到尾巴，不必背路 */
const OPEN = 2;
const grade = (plan: Plan | null) => (!plan?.sure ? 0 : plan.kind === 'squeeze' ? SURE : OPEN);

export class Lifeline {
  /** 每一步當時的判斷 */
  private notes: number[] = [];
  /** 上次倒帶停在哪 */
  private landed = -1;
  private readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  reset() {
    this.notes = [];
    this.landed = -1;
  }

  note(at: number, plan: Plan | null) {
    this.notes[at] = grade(plan);
  }

  /** 從第 from 步往回找。farther 是「同一個洞掉第二次，刻意倒遠一點」 */
  back(board: Board, from = board.at): { to: number; farther: boolean } {
    const find = (need: number) => {
      for (let at = from; at > board.start; at--) {
        // 沒問過的步數（快轉來的）也要當場問
        if ((this.notes[at] ?? OPEN) >= need && grade(new Pilot(this.rng).plan(board.past(at))) >= need) return at;
      }
      return board.start;
    };
    const nearest = find(SURE);
    const to = nearest <= this.landed ? find(OPEN) : nearest;
    this.landed = to;
    return { to, farther: to < nearest };
  }
}
