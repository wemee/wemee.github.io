import { describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { DIGGER_IDS, digAll, type DiggerId } from './diggers';
import { measure } from './maze';
import { QUIZ_SIZE, TWINS, makeQuiz } from './quiz';

// 要挖幾千座，機器忙的時候五秒不夠
vi.setConfig({ testTimeout: 60_000 });

const quizzes = Array.from({ length: 300 }, (_, i) => makeQuiz(createRng(i)));

it('十題，每種當一次答案，三個不重複的選項', () => {
  for (const quiz of quizzes) {
    expect(quiz.map((q) => q.answer).sort()).toEqual([...DIGGER_IDS].sort());
    for (const { answer, options } of quiz) {
      expect(new Set(options).size).toBe(3);
      expect(options).toContain(answer);
      expect(options.filter((o) => TWINS.includes(o)).length).toBeLessThanOrEqual(1);
    }
  }
});

describe('題目是公平的：會一起出現的選項，光看一張就分得出來', () => {
  // 高斯樸素貝氏：一半的迷宮拿來學，另一半拿來考
  const COUNT = 160;
  const rng = createRng('quiz');
  const features = (id: DiggerId) =>
    Array.from({ length: COUNT }, () => {
      const t = measure(digAll(id, QUIZ_SIZE, QUIZ_SIZE, { rng }).maze);
      return [t.deadEnds, t.straight, Math.log(t.corner), Math.log(t.longest), t.vertical, t.wall];
    });
  const data = Object.fromEntries(DIGGER_IDS.map((id) => [id, features(id)])) as Record<DiggerId, number[][]>;
  const model = Object.fromEntries(
    DIGGER_IDS.map((id) => {
      const rows = data[id].slice(0, COUNT / 2);
      return [id, rows[0].map((_, k) => {
        const mean = rows.reduce((a, r) => a + r[k], 0) / rows.length;
        return { mean, variance: rows.reduce((a, r) => a + (r[k] - mean) ** 2, 0) / rows.length + 1e-9 };
      })];
    }),
  ) as Record<DiggerId, { mean: number; variance: number }[]>;
  const score = (row: number[], id: DiggerId) =>
    row.reduce((a, v, k) => a - (v - model[id][k].mean) ** 2 / (2 * model[id][k].variance) - Math.log(model[id][k].variance) / 2, 0);
  const accuracy = (a: DiggerId, b: DiggerId) => {
    let right = 0;
    for (const [self, other] of [[a, b], [b, a]] as const) {
      for (const row of data[self].slice(COUNT / 2)) if (score(row, self) > score(row, other)) right++;
    }
    return right / COUNT;
  };

  it('可能同場的兩種，猜對率都超過九成五', () => {
    const pairs = new Set(quizzes.flat().flatMap(({ options: [a, b, c] }) => [[a, b], [a, c], [b, c]].map((p) => p.sort().join(' '))));
    for (const pair of pairs) {
      const [a, b] = pair.split(' ') as DiggerId[];
      expect(accuracy(a, b), pair).toBeGreaterThan(0.95);
    }
  });

  it('不准同場的三種，真的分不太出來', () => {
    expect(accuracy('wilson', 'aldous')).toBeLessThan(0.65);
    expect(accuracy('kruskal', 'wilson')).toBeLessThan(0.88);
    expect(accuracy('kruskal', 'aldous')).toBeLessThan(0.88);
  });
});
