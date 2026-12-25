/** see() 只要有一格和訓練時不一樣，它不會報錯，只會變笨。所以直接看它跑得好不好 */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Brain, Learner } from './learner';
import { median } from './players';
import { StairwellCore } from './StairwellCore';

test('練過的 AI 在沒練過的門牌上，多數撐得過兩分鐘', { timeout: 30_000 }, () => {
  const brain = new Brain(JSON.parse(readFileSync('public/models/stairs/stairwell_ai.json', 'utf8')));
  const seconds = Array.from({ length: 21 }, (_, i) => {
    const core = new StairwellCore(10000 + i * 449);
    const kid = new Learner(core, brain);
    while (!core.you.dead && core.t < 60 * 180) core.step(kid.next());
    return core.t / 60;
  });
  expect(median(seconds)).toBeGreaterThan(120);
});
