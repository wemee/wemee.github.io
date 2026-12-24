/** 只給測試用：讓一般人玩到死，照遊戲的流程倒帶，再把蛇還給電腦 */
import { createRng, type Rng } from '@/lib/kit/rng';
import { Board, neighbor, xOf, yOf, type Dir } from './board';
import { Lifeline } from './lifeline';
import { Pilot, randomLoop } from './pilot';

const DIRS: Dir[] = [0, 1, 2, 3];

/** 追水果，只避開馬上會撞的那格，偶爾按錯 */
function novice(board: Board, rng: Rng): Dir {
  const far = (d: Dir) => {
    const n = neighbor(board.head, d);
    return Math.abs(xOf(n) - xOf(board.food)) + Math.abs(yOf(n) - yOf(board.food)) - (d === board.dir ? 0.5 : 0);
  };
  const ok = DIRS.filter((d) => board.resolve(d) === d && !board.deadly(d)).sort((a, b) => far(a) - far(b));
  if (!ok.length) return board.dir;
  return rng.chance(0.08) ? rng.pick(ok) : ok[0];
}

export interface Rescues {
  deaths: number;
  /** 倒帶點忘掉一切重問一次，不保證活的次數 */
  hopeless: number;
  /** 從倒帶點還給電腦，它自己又死了幾次 */
  computerDeaths: number;
}

export function rescues(mode: 'floor' | 'classic', games: number, deathsPerGame = 5): Rescues {
  const seen: Rescues = { deaths: 0, hopeless: 0, computerDeaths: 0 };
  for (let g = 0; g < games; g++) {
    const rng = createRng(`${mode}${g}`);
    const pilot = new Pilot(rng);
    const lifeline = new Lifeline(rng);
    const track = randomLoop(rng);
    const board = mode === 'floor' ? new Board(rng, track.slice(0, 80).reverse()) : new Board(rng);
    if (mode === 'floor') pilot.start(track, 80);

    /** 走到死、填滿，或 until 說可以停 */
    const run = (steer: () => Dir, until: () => boolean) => {
      for (let n = 0; n < 1500 && !board.dead && !board.full; n++) {
        lifeline.note(board.at, pilot.plan(board));
        if (until()) return;
        board.step(steer());
      }
    };
    const goBack = () => {
      board.rewind(lifeline.back(board).to);
      pilot.forget();
      if (!pilot.plan(board)?.sure) seen.hopeless++;
    };

    for (let k = 0; k < deathsPerGame; k++) {
      run(() => novice(board, rng), () => false);
      if (!board.dead) break;
      seen.deaths++;
      goBack();
      // 輪流：一次自己再試，一次還給電腦，等它走到追得到尾巴的地方再拿回來
      if (k % 2) continue;
      let died = 0;
      for (; died < 9; died++) {
        run(() => pilot.next(board), () => pilot.plan(board)?.kind !== 'squeeze' && !!pilot.plan(board));
        if (!board.dead) break;
        goBack();
      }
      seen.computerDeaths += died;
    }
  }
  return seen;
}
