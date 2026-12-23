/**
 * 舊規則與模型的對照。fixtures/old-version.json 是拿翻新前的程式碼加上 TF.js 4.22.0 跑出來的，
 * 不要用現在的程式碼重新產生，那樣就什麼都證明不了。
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { StairsWeightsAgent } from '@/lib/ai/agents/StairsWeightsAgent';
import { createRng } from '@/lib/kit/rng';
import { StairsGameCore, type StairsGameState } from '../StairsGameCore';
import { legacyRun, median } from './legacy';
import old from './fixtures/old-version.json';

const ACTIONS = ['left', 'right', 'none'] as const;
const snapshot = (s: StairsGameState) => [
  s.player.x,
  s.player.y,
  s.player.vy,
  s.score,
  s.scrollSpeed,
  s.stairs.reduce((sum, k) => sum + k.x, 0),
  s.stairs.filter((k) => k.type !== 'normal').length,
  +s.gameOver,
];
const model = new StairsWeightsAgent();
model.use(JSON.parse(readFileSync('public/models/stairs/model_weights.json', 'utf8')));

const start = (seed: number) => {
  const core = new StairsGameCore();
  core.setSeed(seed);
  core.reset();
  return core;
};

test.each(old.rules)('舊規則：種子 $seed 照同一串動作走，每一段都和舊版一樣', ({ seed, seq, at }) => {
  const core = start(seed);
  const seen: number[][] = [];
  [...seq].forEach((a, i) => {
    const s = core.step(ACTIONS[Number(a)]).observation;
    if (i % 40 === 39 || s.gameOver) seen.push(snapshot(s));
  });
  expect(seen.length).toBe(at.length);
  seen.forEach((row, i) => row.forEach((v, j) => expect(v).toBeCloseTo(at[i][j], 4)));
});

test('純 JS 推論和 TF.js 一致：30 局、5557 步的動作全部相同，機率差不到 1e-5', { timeout: 60_000 }, () => {
  let steps = 0;
  let worst = 0;
  for (const { seed, seq, probs, score } of old.model) {
    const core = start(seed);
    let state = core.getState();
    [...seq].forEach((a, i) => {
      const p = model.probabilities(state);
      if (i % 15 === 0) p.forEach((v, j) => (worst = Math.max(worst, Math.abs(v - probs[i / 15][j]))));
      expect(model.predict(state)).toBe(ACTIONS[Number(a)]);
      state = core.step(ACTIONS[Number(a)]).observation;
      steps++;
    });
    expect(state.score).toBe(score);
  }
  expect(steps).toBe(5557);
  expect(worst).toBeLessThan(1e-5);
});

describe('頁面上寫的話要是真的', () => {
  const rng = createRng(7);
  const secs = (kind: Parameters<typeof legacyRun>[0]) =>
    median(Array.from({ length: 300 }, (_, i) => legacyRun(kind, model, i + 1, rng.next)));
  const result = { model: secs('model'), rules: secs('rules'), random: secs('random'), still: secs('still') };

  test('練了五十萬步的 AI 沒有贏過亂按', () => expect(result.model).toBeLessThanOrEqual(result.random + 0.2));
  test('規則 AI 最久', () => expect(result.rules).toBeGreaterThan(Math.max(result.model, result.random)));
  test('不動的最短或差不多最短', () => expect(result.still).toBeLessThanOrEqual(Math.min(result.model, result.random) + 0.2));
});
