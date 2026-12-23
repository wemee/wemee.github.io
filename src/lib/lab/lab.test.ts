import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { linearPolicy, resetPole, stepPole } from './cartpole';
import { cellBox } from './cells/python/matplotlib/01-basics';
import { INK } from './colors';
import { CORPUS, VOCAB } from './corpus';
import { ddimStep, denoise, schedule } from './diffusion';
import { majority } from './home';
import { formatTicks, ticks } from './plot';
import { react } from './thumbs/agent';
import { boost } from './thumbs/boosting';
import { IRIS, TITANIC, unpackDigits } from './thumbs/data';
import { bigrams } from './thumbs/llm';
import { climb } from './thumbs/rl';

describe('首頁那一格', () => {
  it('公式和真的投 2 萬輪對得起來', () => {
    const rng = createRng(1);
    for (const [n, p] of [[1, 0.6], [21, 0.6], [101, 0.6], [41, 0.45]] as const) {
      let wins = 0;
      const rounds = 20000;
      for (let r = 0; r < rounds; r++) {
        let yes = 0;
        for (let i = 0; i < n; i++) if (rng.next() < p) yes++;
        if (yes > n / 2) wins++;
      }
      expect(Math.abs(wins / rounds - majority(n, p))).toBeLessThan(0.012);
    }
  });
  it('六成準的人越多越準，不到五成的越多越錯', () => {
    expect(majority(101, 0.6)).toBeCloseTo(0.979, 3);
    expect(majority(101, 0.45)).toBeLessThan(majority(1, 0.45));
  });
});

describe('matplotlib 的格子', () => {
  it.each([
    // 真的跑 plt.subplots(rows, cols, figsize=(9, 3.5)) 量 get_position()，y 換成從上面量
    [1, 2, 0, [0.125, 0.12, 0.3523, 0.77]],
    [1, 2, 1, [0.5477, 0.12, 0.3523, 0.77]],
    [2, 3, 4, [0.3985, 0.54, 0.2279, 0.35]],
    [3, 5, 7, [0.4457, 0.3918, 0.1336, 0.2265]],
  ])('%i×%i 的第 %i 格和 matplotlib 量到的一樣', (rows, cols, k, box) => {
    cellBox(rows, cols, k).forEach((v, i) => expect(v).toBeCloseTo(box[i], 3));
  });
});

describe('縮圖裡的資料與算法', () => {
  it('iris 有 150 朵，統計量和 sklearn 的說明一致', () => {
    expect(IRIS).toHaveLength(150);
    const mean = (f: (p: (typeof IRIS)[0]) => number) => IRIS.reduce((s, p) => s + f(p), 0) / 150;
    expect(mean((p) => p.x)).toBeCloseTo(3.758, 2);
    expect(mean((p) => p.y)).toBeCloseTo(1.199, 2);
  });
  it('鐵達尼號 891 人，342 人生還', () => {
    expect(TITANIC.reduce((s, g) => s + g.n, 0)).toBe(891);
    expect(TITANIC.reduce((s, g) => s + g.alive, 0)).toBe(342);
  });
  it('語料和 notebooks/_llm_shared.py 一字不差', () => {
    const py = readFileSync('notebooks/_llm_shared.py', 'utf8');
    expect(/CORPUS = """([\s\S]*?)"""/.exec(py)![1]).toBe(CORPUS);
    expect(VOCAB).toHaveLength(new Set(CORPUS).size);
    // 每一對相鄰的字都真的在詩裡出現過
    for (const [a, row] of bigrams(CORPUS)) for (const b of row.keys()) expect(CORPUS).toContain(a + b);
  });
  it('boosting 每多一棵樹，訓練誤差都不會變大', () => {
    const rng = createRng(2);
    const xs = Array.from({ length: 60 }, () => rng.range(0, 10)).sort((a, b) => a - b);
    const ys = xs.map((x) => Math.sin(x) + rng.gauss(0, 0.2));
    const { predict } = boost(xs, ys, 30, 0.3);
    const mse = Array.from({ length: 31 }, (_, n) => ys.reduce((s, y, i) => s + (y - predict(xs[i], n)) ** 2, 0) / ys.length);
    for (let i = 1; i < mse.length; i++) expect(mse[i]).toBeLessThanOrEqual(mse[i - 1] + 1e-9);
    expect(mse.at(-1)!).toBeLessThan(mse[0] * 0.3);
  });
  it('倒立擺：不管它會倒，學會的那一回撐滿 500 步', () => {
    const rng = createRng(5);
    let s = resetPole(rng);
    let n = 0;
    for (let over = false; !over && n < 500; n++) ({ state: s, over } = stepPole(s, 1));
    expect(n).toBeLessThan(15);
    const episodes = climb(12);
    expect(episodes.at(-1)!.steps).toBe(500);
    expect(episodes.length).toBeGreaterThan(5);
    expect(linearPolicy([0, 0, 1, 1])([0, 0, 0.1, 0])).toBe(1);
  });
  it('擴散：去噪的終點是資料集裡的一張圖', () => {
    const digits = unpackDigits(new Uint8Array(readFileSync('public/lab/data/digits-120.bin')));
    expect(digits).toHaveLength(120);
    const abs = schedule(1000);
    expect(abs[999]).toBeLessThan(1e-4);
    const rng = createRng(3);
    let x = Float32Array.from({ length: 784 }, () => rng.gauss());
    const path = Array.from({ length: 57 }, (_, i) => (i === 56 ? 1 : abs[Math.round((999 * (56 - i)) / 56)]));
    for (let i = 0; i < 56; i++) x = ddimStep(digits, x, path[i], path[i + 1]) as typeof x;
    const gap = Math.min(...digits.map((d) => d.reduce((s, v, i) => s + Math.abs(v - x[i]), 0) / 784));
    expect(gap).toBeLessThan(0.02);
    // 訊號很強的時候，去噪器會直接認出原圖
    const back = denoise(digits, digits[7].map((v) => v * Math.sqrt(0.99)) as Float32Array, 0.99);
    expect(back.every((v, i) => Math.abs(v - digits[7][i]) < 1e-3)).toBe(true);
  });
  it('agent 的答案是工具算出來的', () => {
    const log = react();
    const [clock, minutes] = log.filter((r) => r.kind === 'see').map((r) => r.text);
    const [h, m] = clock.split(':').map(Number);
    expect(Number(minutes)).toBe(1440 - h * 60 - m);
    expect(log.at(-1)!.text).toContain(minutes);
  });
});

describe('畫圖工具', () => {
  it('刻度是整齊的數字，小數位數一致', () => {
    expect(ticks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
    expect([0, 0.5, 1].map(formatTicks([0, 0.5, 1]))).toEqual(['0.0', '0.5', '1.0']);
  });
  it('字的顏色在底色上都讀得到（4.5:1）', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    for (const k of ['dim', 'text', 'white', 'touch', 'red', 'orange', 'green', 'cyan', 'blue', 'violet', 'magenta'] as const) {
      expect(ratio(INK[k], INK.bg), k).toBeGreaterThanOrEqual(4.5);
    }
  });
});
