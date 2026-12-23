import { createRng } from '@/lib/kit/rng';
import { INK, ramp } from '../colors';
import { CORPUS, VOCAB } from '../corpus';
import { manualSeed, mat, matmul, softmax, transpose } from '../torch';
import type { Thumb } from './types';

const SERIF = "'Noto Serif TC', 'Songti TC', 'PMingLiU', serif";
const LEN = 10;

/** 每個字後面接過哪些字，各幾次。標點和換行不算 */
export function bigrams(text: string): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const run of text.split(/[，。？\n]/)) {
    const chars = [...run];
    chars.slice(1).forEach((next, i) => {
      const row = out.get(chars[i]) ?? new Map();
      row.set(next, (row.get(next) ?? 0) + 1);
      out.set(chars[i], row);
    });
  }
  return out;
}

/** 字是照 bigram 次數抽出來接的，注意力是一個還沒訓練過的頭真的算出來的 */
const thumb: Thumb = {
  ratio: 1.45,
  start: 3.6,
  alt: '一首詩一個字一個字長出來，旁邊的三角形是每個字回頭看前面每個字的注意力',
  make() {
    const next = bigrams(CORPUS);
    const starts = [...next.keys()].filter((c) => [...next.get(c)!.values()].reduce((a, b) => a + b, 0) > 2);
    const torch = manualSeed(3);
    const table = torch.randn(VOCAB.length, 16);
    const key = torch.linear(16, 16);
    const query = torch.linear(16, 16);

    const poem = (n: number) => {
      const rng = createRng(`poem-${n}`);
      let text = [rng.pick(starts)];
      while (text.length < LEN) {
        const row = next.get(text.at(-1)!);
        if (!row) {
          text = [rng.pick(starts)];
          continue;
        }
        const bag = [...row].flatMap(([c, k]) => Array<string>(k).fill(c));
        text.push(rng.pick(bag));
      }
      const x = mat(LEN, 16);
      text.forEach((c, i) => x.data.set(table.data.subarray(VOCAB.indexOf(c) * 16, VOCAB.indexOf(c) * 16 + 16), i * 16));
      const att = matmul(matmul(x, transpose(query)), transpose(matmul(x, transpose(key))));
      return { text, rows: text.map((_, i) => softmax(Array.from(att.data.subarray(i * LEN, i * LEN + i + 1), (v) => v / 4))) };
    };
    const cache = new Map<number, ReturnType<typeof poem>>();

    return (ctx, w, h, t) => {
      const BEAT = 0.62;
      const loop = LEN * BEAT + 3;
      const n = Math.floor(t / loop);
      if (!cache.has(n)) cache.set(n, poem(n));
      const { text, rows } = cache.get(n)!;
      const at = (t % loop) / BEAT;
      const shown = Math.min(LEN, Math.floor(at) + 1);

      const pad = Math.min(w, h) * 0.05;
      // 右邊留兩行給直書的詩，剩下的給三角形
      const big = Math.min(w * 0.115, (h - pad * 2) / 5.1);
      const cell = Math.min((h - pad * 2) / LEN, (w - pad * 3 - big * 2.3) / (LEN + 1.15));
      const x0 = pad + cell * 1.15;
      const y0 = h - pad - cell * LEN;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let r = 0; r < shown; r++) {
        const fresh = r === shown - 1 ? Math.min(1, (at % 1) * 3) : 1;
        ctx.globalAlpha = at >= LEN ? 1 : fresh;
        ctx.fillStyle = r === shown - 1 ? INK.white : INK.dim;
        ctx.font = `${cell * 0.68}px ${SERIF}`;
        ctx.fillText(text[r], pad + cell * 0.45, y0 + (r + 0.5) * cell);
        rows[r].forEach((v, c) => {
          ctx.fillStyle = ramp('ember', 0.1 + v * 1.15);
          ctx.fillRect(x0 + c * cell, y0 + r * cell, cell - 2, cell - 2);
        });
      }
      ctx.globalAlpha = 1;

      // 詩照規矩直著寫，由右往左
      ctx.font = `600 ${big}px ${SERIF}`;
      ctx.fillStyle = INK.white;
      const X = (i: number) => w - pad - big * (0.5 + Math.floor(i / 5) * 1.3);
      const Y = (i: number) => pad + big * (0.52 + (i % 5) * 1.02);
      for (let i = 0; i < shown; i++) {
        ctx.globalAlpha = i === shown - 1 && at < LEN ? Math.min(1, (at % 1) * 4) : 1;
        ctx.fillText(text[i], X(i), Y(i));
      }
      ctx.globalAlpha = 1;
      if (shown < LEN && at % 1 > 0.4) ctx.fillRect(X(shown) - big * 0.4, Y(shown) - big * 0.4, big * 0.8, Math.max(2, big * 0.07));
    };
  },
};
export default thumb;
