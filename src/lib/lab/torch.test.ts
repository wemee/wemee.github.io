import { describe, expect, it } from 'vitest';
import { manualSeed, matmul, mt19937, softmax, transpose } from './torch';

describe('torch 的亂數', () => {
  it('mt19937 和標準測試向量一樣（seed 5489 的第 10000 個）', () => {
    const next = mt19937(5489);
    for (let i = 0; i < 9999; i++) next();
    expect(next()).toBe(4123659995);
  });

  it('llm/03 的注意力矩陣和 notebook 存下來的輸出一字不差', () => {
    const rng = manualSeed(0);
    const x = rng.randn(6, 16);
    const key = rng.linear(16, 16);
    const query = rng.linear(16, 16);
    const att = matmul(matmul(x, transpose(query)), transpose(matmul(x, transpose(key))));
    const rows = Array.from({ length: 6 }, (_, i) =>
      softmax(Array.from({ length: 6 }, (_, j) => (j > i ? -Infinity : att.data[i * 6 + j] / 4))).map((v) => v.toFixed(2)),
    );
    expect(rows).toEqual([
      ['1.00', '0.00', '0.00', '0.00', '0.00', '0.00'],
      ['0.54', '0.46', '0.00', '0.00', '0.00', '0.00'],
      ['0.34', '0.31', '0.36', '0.00', '0.00', '0.00'],
      ['0.09', '0.11', '0.15', '0.64', '0.00', '0.00'],
      ['0.17', '0.17', '0.31', '0.16', '0.20', '0.00'],
      ['0.08', '0.13', '0.07', '0.44', '0.17', '0.11'],
    ]);
  });
});
