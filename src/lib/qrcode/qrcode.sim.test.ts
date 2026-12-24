/** 比較久的對照：全部型號，還有大量亂塗。跑法：SIM=1 npx vitest run src/lib/qrcode */
import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import type { Point } from '@/pages/tools/qrcode/_scene';
import { capacity, damage, narrowDown, settle } from './damage';
import { encode, LEVELS } from './encode';
import { read, reading, sameAsVendor, swept } from './vendor';

describe('產生', () => {
  it.each(LEVELS)('容錯 %s 的 40 種型號：資料的每一格都和另一個產生器相同，也解得回來', (level) => {
    const rng = createRng(7);
    const seen = new Set<number>();
    let text = 'a';
    while (!seen.has(40)) {
      const qr = encode(text, level);
      if (!seen.has(qr.version)) {
        seen.add(qr.version);
        sameAsVendor(qr, text);
        expect(read(qr)).toBe(text);
      }
      text += Array.from({ length: 1 + (qr.version >> 1) }, () => rng.pick([...'abcxyz/?=你'])).join('');
    }
    expect(seen.size).toBe(40);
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

  it('掛了往上試：量尺落在試過沒活的線上面、活了的線下面', () => {
    const rng = createRng(77);
    let saved = 0;
    let doomed = 0;
    for (let i = 0; i < 40; i++) {
      const text = TEXTS[i % 3];
      // 一半塗到誰都救不了
      const layers = Array.from({ length: i % 2 ? 1 : 5 }, () => swept(scribble(rng)));
      const cover = (u: number, v: number) => layers.some((l) => l(u, v));
      const all = LEVELS.map((level) => {
        const qr = encode(text, level);
        return { qr, alive: read(qr, cover) === text };
      });
      const guess = damage(all[0].qr, cover);
      if (all[0].alive || Math.max(...guess.eyes) > 0) continue;
      const won = all.findIndex((a) => a.alive);
      const tried = all.slice(1, won < 0 ? undefined : won + 1);
      const { hurt } = narrowDown(settle(guess, all[0].qr, false, 0), tried);
      for (const { qr, alive } of [all[0], ...tried]) {
        if (alive) expect(hurt).toBeLessThanOrEqual(capacity(qr));
        else expect(hurt).toBeGreaterThan(capacity(qr));
      }
      if (won < 0) doomed++;
      else saved++;
    }
    console.log({ saved, doomed });
    expect(Math.min(saved, doomed)).toBeGreaterThan(5);
  });

  it('600 張亂塗：只看有沒有蓋到就估得很準；和解碼器對過之後，掃得到的都不過線、掃不到的都過線', () => {
    const rng = createRng(20261224);
    const seen = { inside: 0, insideRead: 0, over: 0, overRead: 0 };
    for (let i = 0; i < 600; i++) {
      const text = TEXTS[i % 3];
      const qr = encode(text, LEVELS[(i >> 2) % 4]);
      const cover = swept(scribble(rng));
      const guess = damage(qr, cover);
      const { hurt, limit } = guess;
      if (Math.max(...guess.eyes) > 0) continue;
      const got = reading(qr, cover);
      const ok = got.text === text;
      expect(settle(guess, qr, ok, got.fixed).hurt > limit).toBe(!ok);
      if (hurt <= limit) {
        seen.inside++;
        seen.insideRead += Number(ok);
      } else {
        seen.over++;
        seen.overRead += Number(ok);
      }
    }
    console.log(seen); // 2026-12-24：沒破 445 張讀到 442，破了 132 張讀到 4
    expect(seen.inside).toBeGreaterThan(120);
    expect(seen.over).toBeGreaterThan(120);
    expect(seen.insideRead / seen.inside).toBeGreaterThan(0.94);
    expect(seen.overRead / seen.over).toBeLessThan(0.08);
  });
});
