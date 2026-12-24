import { expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { DAYS, EACH, KINDS, MACHINES, makeDrop, makePuzzle, visit, type Kind, type Puzzle } from './distributions';

/** 最厲害的考生：出題會用到的旋鈕都看過，挑整體最說得通的那台 */
function student(rng: ReturnType<typeof createRng>) {
  const seen = Array.from({ length: 1500 }, () => makePuzzle(rng));
  return (xs: readonly number[]): Kind => {
    const fit = ({ kind, q }: Puzzle) => xs.reduce((s, x) => s + Math.log(MACHINES[kind].f(x, q)), 0);
    const whole = xs.every(Number.isInteger);
    let best: [number, Kind] = [-Infinity, 'normal'];
    for (const kind of KINDS) {
      if (MACHINES[kind].whole !== whole) continue;
      const all = seen.filter((p) => p.kind === kind).map(fit);
      const top = Math.max(...all);
      const score = top + Math.log(all.reduce((s, v) => s + Math.exp(v - top), 0) / all.length);
      if (score > best[0]) best = [score, kind];
    }
    return best[1];
  };
}

it('題目公平：只看 40 個就分得出來', () => {
  const rng = createRng(21);
  const guess = student(rng);
  const rounds = 500;
  const wrong: string[] = [];
  for (let i = 0; i < rounds; i++) {
    const { kind, q } = makePuzzle(rng);
    const said = guess(Array.from({ length: 40 }, () => MACHINES[kind].place(makeDrop(rng), q)));
    if (said !== kind) wrong.push(`${kind}→${said}`);
  }
  expect(wrong.length / rounds, wrong.join(' ')).toBeLessThan(0.05);
});

it.each([['桌機', 180], ['手機', 120]])('%s 叫一萬個人來：按一次，幾乎都落在 9.5～10.5', (_, span) => {
  const rng = createRng(77);
  const press = (even: boolean) => {
    let [wait, gap] = [0, 0];
    for (let d = 0; d < DAYS; d++) for (const p of visit(rng, span, 10, even).people) {
      wait += p.wait;
      gap += p.gap;
    }
    return { wait: wait / DAYS / EACH, gap: gap / DAYS / EACH };
  };
  const presses = Array.from({ length: 600 }, () => press(false));
  expect(presses.filter(({ wait }) => Math.abs(wait - 10) > 0.5).length).toBeLessThanOrEqual(3);
  expect(presses.filter(({ gap }) => Math.abs(gap - 20) > 1).length).toBeLessThanOrEqual(3);
  for (let i = 0; i < 40; i++) expect(Math.abs(press(true).wait - 5)).toBeLessThan(0.15);
});
