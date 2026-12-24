/** 猜這是誰挖的：十題，每種剛好當一次答案，越後面選項越像。 */
import type { Rng } from '@/lib/kit/rng';
import { DIGGER_IDS, type DiggerId } from './diggers';

/** 這三種挖出來的，連統計都分不太出來（quiz.test.ts 有算），所以絕不同時當選項 */
export const TWINS: readonly DiggerId[] = ['kruskal', 'wilson', 'aldous'];
export const QUIZ_SIZE = 25;

/** 和誰最像，由像到不像 */
const RIVALS: Record<DiggerId, DiggerId[]> = {
  dfs: ['hunt-kill', 'growing'],
  prim: ['kruskal', 'growing'],
  division: ['eller', 'wilson'],
  kruskal: ['prim', 'growing'],
  wilson: ['growing', 'eller'],
  'hunt-kill': ['dfs', 'growing'],
  eller: ['sidewinder', 'wilson'],
  sidewinder: ['eller', 'kruskal'],
  aldous: ['prim', 'sidewinder'],
  growing: ['hunt-kill', 'kruskal'],
};

export interface Question {
  answer: DiggerId;
  options: DiggerId[];
}

export function makeQuiz(rng: Rng): Question[] {
  return rng.shuffle(DIGGER_IDS).map((answer, i) => {
    const rivals = RIVALS[answer].slice(0, i < 3 ? 0 : i < 7 ? 1 : 2);
    const options = [answer, ...rivals];
    for (const id of rng.shuffle(DIGGER_IDS)) {
      if (options.length === 3) break;
      const twin = TWINS.includes(id) && options.some((o) => TWINS.includes(o));
      // 前三題故意不放最像的，先讓人學會看
      if (!options.includes(id) && !twin && (i >= 3 || !RIVALS[answer].includes(id))) options.push(id);
    }
    return { answer, options: rng.shuffle(options) };
  });
}
