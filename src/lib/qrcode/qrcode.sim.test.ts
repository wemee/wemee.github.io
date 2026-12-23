/** 比較久的對照：全部型號，還有大量亂塗。跑法：SIM=1 npx vitest run src/lib/qrcode */
import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import type { Point } from '@/pages/tools/qrcode/_scene';
import { damage } from './damage';
import { encode, LEVELS, type Level } from './encode';
import { read, sameAsVendor, swept } from './vendor';

describe('產生', () => {
  it('40 種型號 × 4 種容錯，資料的每一格都和另一個產生器相同，也解得回來', () => {
    const rng = createRng(7);
    const letters = [...'abcxyz/?=你'];
    for (const level of LEVELS) {
      const seen = new Set<number>();
      let text = '';
      while (seen.size < 40) {
        const { version } = encode(text + 'a', level);
        if (!seen.has(version)) {
          seen.add(version);
          sameAsVendor(encode(text + 'a', level), text + 'a');
          expect(read(encode(text + 'a', level))).toBe(text + 'a');
        }
        if (version === 40) break;
        text += Array.from({ length: 1 + version }, () => rng.pick(letters)).join('');
      }
      expect(seen.size).toBeGreaterThan(36);
    }
  });
});

describe('量尺說的和實際掃的對得起來', () => {
  const TEXTS = ['https://wemee.github.io/tools/qrcode/', '你好，挫屎勇', 'https://www.google.com/maps/place/Taipei+101/@25.0339639,121.5644722,17z/data=!3m1!4b1!4m6'];

  function scribble(rng: ReturnType<typeof createRng>): Point[] {
    let x = rng.range(0.3, 0.8);
    let y = rng.range(0.3, 0.7);
    let way = 1;
    const line = [{ x, y }];
    for (let i = rng.int(1, 7); i > 0; i--) {
      x = Math.min(0.92, Math.max(0.3, x + way * rng.range(0.15, 0.5)));
      y = Math.min(0.92, y + rng.range(0, 0.07));
      way = -way;
      line.push({ x, y });
    }
    return line;
  }

  it('600 張亂塗：沒破上限的幾乎都讀得到，破了的幾乎都讀不到', () => {
    const rng = createRng(20261224);
    const seen = { inside: 0, insideRead: 0, over: 0, overRead: 0 };
    for (let i = 0; i < 600; i++) {
      const text = TEXTS[i % 3];
      const qr = encode(text, LEVELS[(i >> 2) % 4] as Level);
      const cover = swept(scribble(rng));
      const { hurt, limit, eyes } = damage(qr, cover);
      if (Math.max(...eyes) > 0) continue;
      const ok = read(qr, cover) === text;
      if (hurt <= limit) {
        seen.inside++;
        seen.insideRead += Number(ok);
      } else {
        seen.over++;
        seen.overRead += Number(ok);
      }
    }
    console.log(seen);
    expect(seen.inside).toBeGreaterThan(120);
    expect(seen.over).toBeGreaterThan(120);
    expect(seen.insideRead / seen.inside).toBeGreaterThan(0.94);
    expect(seen.overRead / seen.over).toBeLessThan(0.08);
  });
});
