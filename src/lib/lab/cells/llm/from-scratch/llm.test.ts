/** 八格的計算，和 notebook 或手算的答案對；載資料的那幾格，也用真的檔案把每句話都跑一遍 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ADDER, answer, dpo, loadAdder } from '@/lib/lab/adder';
import { findCopies, POEMS } from '@/lib/lab/copied';
import { CORPUS, VOCAB } from '@/lib/lab/corpus';
import { session, type GPT } from '@/lib/lab/minigpt';
import { loadPoet, POET, POET_STEPS } from '@/lib/lab/poet';
import { bpe, vocabulary } from './01-tokenization';
import { followers, land } from './02-next-token';
import { tiny, walk } from './04-transformer';
import { write } from './05-train-gpt';
import { advance, newJob } from './06-kv-cache';
import { correct, spoken, type Record07 } from './07-sft';
import { prefsOf } from './08-dpo';

const read = (path: string) => {
  const b = readFileSync(`public${path}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
beforeAll(() => {
  vi.stubGlobal('fetch', async (path: string) => new Response(read(path)));
});

describe('01 斷詞', () => {
  const twister = '吃葡萄不吐葡萄皮，不吃葡萄倒吐葡萄皮';
  it('黏的順序和次數，跟 Python 的 Counter 一樣', () => {
    const { merges, tokens } = bpe(twister, 4);
    expect(merges.map((m) => [m.text, m.freq])).toEqual([['葡萄', 4], ['吃葡萄', 2], ['吐葡萄', 2], ['吐葡萄皮', 2]]);
    expect(tokens.map((t) => t.text)).toEqual(['吃葡萄', '不', '吐葡萄皮', '，', '不', '吃葡萄', '倒', '吐葡萄皮']);
  });
  it('整份唐詩的前三次合併是明月、故鄉、千里', () => {
    expect(bpe(CORPUS.replaceAll('\n', ''), 3).merges.map((m) => [m.text, m.freq])).toEqual([['明月', 4], ['故鄉', 3], ['千里', 3]]);
  });
  it('黏完把 token 接回去，一個字都不會少；詞表多出來的就是黏出來的', () => {
    for (let n = 0; n <= 11; n++) {
      const { tokens, merges } = bpe(twister, n);
      expect(tokens.map((t) => t.text).join('')).toBe(twister);
      expect(vocabulary(twister, merges)).toHaveLength(new Set(twister).size + n);
    }
    expect(bpe(twister, 99).merges).toHaveLength(11); // 剩一個 token 就停
  });
});

describe('02 bigram', () => {
  const table = followers(CORPUS);
  it('「春」後面：草兩次，眠來山澗各一次', () => {
    expect(Object.fromEntries(table.get('春')!.map((r) => [r.char, +(r.p * 6).toFixed(6)]))).toEqual({ 草: 2, 眠: 1, 來: 1, 山: 1, 澗: 1 });
  });
  it('每一列加起來是 1，抽一萬次的比例對得上', () => {
    for (const row of table.values()) expect(row.reduce((s, r) => s + r.p, 0)).toBeCloseTo(1, 9);
    const row = table.get('春')!;
    let grass = 0;
    for (let i = 0; i < 10000; i++) if (land(row, (i + 0.5) / 10000).char === '草') grass++;
    expect(grass / 10000).toBeCloseTo(1 / 3, 3);
  });
});

describe('04 拆殘差', () => {
  // 標準答案是 PyTorch 跑的：torch.manual_seed(0)，餵「床前明月光」
  it('只拆殘差：第 5 層五個字就幾乎是同一個向量，梯度倒是還在', () => {
    const { blur, grad } = walk({ seed: 0, layers: 6, residual: false, norm: true });
    [0.66, 0.91, 0.98].forEach((v, i) => expect(blur[i + 1]).toBeCloseTo(v, 1));
    expect(blur[5]).toBeGreaterThan(0.99);
    expect(grad[0] / grad[6]).toBeGreaterThan(0.05);
  });
  it('兩個都拆：12 層，第一層的梯度剩 10 的 -15 次方', () => {
    const { grad } = walk({ seed: 0, layers: 12, residual: false, norm: false });
    expect(grad[0]).toBeGreaterThan(1e-16);
    expect(grad[0]).toBeLessThan(1e-14);
  });
  it('都不拆：12 層五個字還分得開，梯度也傳得到底', () => {
    const { blur, grad } = walk({ seed: 0, layers: 12, residual: true, norm: true });
    expect(Math.max(...blur)).toBeLessThan(0.3);
    expect(grad[0] / grad[12]).toBeGreaterThan(0.5);
  });
  it('很小的數字怎麼印', () => {
    expect([1, 0.13, 12.3, 3.5e-16, 0].map(tiny)).toEqual(['1.0', '0.13', '12', '10⁻¹⁵', '0']);
  });
});

describe('05 背詩', () => {
  it('25 首的作者和語料一行一行對得上', () => {
    const lines = CORPUS.trim().split('\n');
    expect(POEMS).toHaveLength(lines.length);
    const at = (start: string) => POEMS[lines.findIndex((l) => l.startsWith(start))].join('');
    expect(at('床前明月光')).toBe('李白靜夜思');
    expect(at('葡萄美酒')).toBe('王翰涼州詞');
    expect(at('千里黃雲')).toBe('高適別董大');
  });
  it('照抄的判斷：六個字以上、不從標點開始、跨首算兩首', () => {
    const { source, share } = findCopies([...'春澗中。\n君自故鄉來，花花花']);
    expect(source.slice(0, 11)).toEqual([7, 7, 7, 7, 7, 8, 8, 8, 8, 8, 8]);
    expect(source.slice(11)).toEqual([-1, -1, -1]);
    expect(share).toBeCloseTo(10 / 13, 6);
    expect(findCopies([...'明月光花']).share).toBe(0);
  });
  it('訓練越久抄越多，溫度拉高就不抄了', async () => {
    const mean = (gpt: GPT, t: number) => [0, 1, 2].reduce((s, seed) => s + findCopies(write(gpt, seed, t)).share / 3, 0);
    const by = await Promise.all(POET_STEPS.map(async (s) => mean(await loadPoet(s), 0.8)));
    expect(by[0]).toBe(0);
    expect(by[1]).toBeLessThan(0.1); // 100 步
    expect(by[4]).toBeGreaterThan(0.6); // 600 步
    expect(by[6]).toBeGreaterThan(0.95); // 3000 步
    const done = await loadPoet(3000);
    expect(mean(done, 3)).toBeLessThan(0.1);
  });
  it('同一個 seed 寫出來一樣', async () => {
    const gpt = await loadPoet(1000);
    expect(write(gpt, 3, 0.8)).toEqual(write(gpt, 3, 0.8));
  });
});

describe('06 KV cache', () => {
  it('有沒有 cache 寫出來一字不差，讀的次數是 n 和 n(n+1)/2', async () => {
    const gpt = await loadPoet(3000);
    const run = (cache: boolean, n: number) => {
      const job = newJob(cache);
      let clock = 0;
      // 假的時鐘：每看一次過 1 毫秒，逼它分很多次算
      while (!advance(job, brain, n, 5, () => clock++));
      return job;
    };
    const brain = session(gpt);
    const slow = run(false, 40);
    brain.clear();
    const fast = run(true, 40);
    expect(fast.ids).toEqual(slow.ids);
    expect([slow.read, fast.read]).toEqual([820, 40]);
    expect(slow.ids.map((i) => VOCAB[i]).join('')).toHaveLength(41);
    expect(POET.block).toBeGreaterThanOrEqual(200);
  });
});

describe('07 SFT 的錄影', () => {
  const { steps, rows } = JSON.parse(new TextDecoder().decode(read('/lab/data/sft.json'))) as Record07;
  const score = (k: number, from: number) => Array.from({ length: 100 }, (_, i) => correct(rows[k][from + i][0], Math.floor((from + i) / 10), i % 10)).filter(Boolean).length;
  it('格子裡的步數、題數都錄到了', () => {
    expect(steps).toEqual([0, 10, 20, 40, 80, 150, 300, 600, 1000, 1500, 2000, 2500]);
    for (const row of rows) expect(row).toHaveLength(200);
  });
  it('一開始只會背詩；訓練完，教過的大多對，沒教過的幾乎全錯', () => {
    expect(rows[0].filter(([said]) => /\d/.test(spoken(said)))).toHaveLength(0);
    expect(score(0, 0)).toBe(0);
    expect(score(11, 0)).toBeGreaterThanOrEqual(80);
    expect(score(11, 100)).toBeLessThanOrEqual(5);
    // 課文說的幾個數字
    expect([4, 8, 11].map((k) => score(k, 0))).toEqual([8, 61, 98]);
    expect([98, 99].map((i) => spoken(rows[11][i][0]))).toEqual(['16。', '16。']);
    expect(rows[11][114]).toMatchObject([expect.stringMatching(/^5。/), expect.anything(), expect.arrayContaining([998])]);
    expect(rows[4].slice(0, 100).every(([, chars]) => /^\d+$/.test(chars))).toBe(true); // 80 步，前六名全是數字
  });
  it('沒教過的題，格式一樣漂亮，而且很有把握', () => {
    const fresh = rows[11].slice(100);
    expect(fresh.filter(([said]) => /^\d+。$/.test(spoken(said))).length).toBeGreaterThanOrEqual(95);
    expect(fresh.reduce((s, [, , p]) => s + p[0], 0) / 100).toBeGreaterThan(800);
  });
});

describe('08 DPO', () => {
  /** PyTorch 讀同一份 adder.bin 走兩步：每步更新前的 loss、8 題平均「好的」比「壞的」多多少 */
  const TORCH = [0.693147, 22.23204, 0.677072, 22.5577];
  let gpt: GPT;
  beforeAll(async () => void (gpt = await loadAdder()));

  it('和 PyTorch 走一樣的兩步', () => {
    const run = dpo(gpt, prefsOf('right, wrong'), 0.1);
    const seen: number[][] = [];
    for (let k = 0; k < 2; k++) {
      while (!run.nudge());
      seen.push([run.loss, run.margin]);
    }
    seen.flat().forEach((v, i) => expect(v).toBeCloseTo(TORCH[i], 3));
  });
  it('起點：10×10 全對', () => {
    for (const [a, b] of [[0, 0], [3, 4], [9, 9], [7, 8]]) expect(answer(gpt, a, b)).toBe(String(a + b));
    expect(ADDER.vocab).toBe(344);
  });
});
