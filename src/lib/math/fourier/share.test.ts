import { describe, expect, it } from 'vitest';
import type { Pt } from '../paper/pen';
import { chainOf, same } from './circles';
import { reel } from './film';
import { createGif, paletteOf } from './gif';
import { decode, encode, received, refit, sent } from './link';
import { loopOf, runs, sizeOf } from './path';
import { remark } from './show';

const heart: Pt[] = Array.from({ length: 200 }, (_, i) => {
  const t = (i / 199) * 2 * Math.PI;
  return [(16 * Math.sin(t) ** 3) / 3.4, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 3.4];
});
const word: Pt[][] = [[[-3, 4], [3, 4]], [[0, 6], [0, 1], [-3, -3]], [[0, 1], [3, -3]]];

describe('寫進網址的圓', () => {
  it('一筆畫：拆開來平均差不到 1px', () => {
    const chain = chainOf(loopOf([heart]));
    const text = encode(chain);
    expect(text).toMatch(/^[\w-]+$/);
    const back = decode(text)!;
    expect(back.circles.slice(0, 5).map((c) => c.f)).toEqual(chain.circles.slice(0, 5).map((c) => c.f));
    const off = chain.loop.points.map(([x, y], i) => (back.loop.points[i][0] - x) ** 2 + (back.loop.points[i][1] - y) ** 2);
    expect(Math.sqrt(off.reduce((a, b) => a + b) / off.length)).toBeLessThan(0.035);
  });

  it('好幾筆：抬筆的地方也記得，網址不會太長', () => {
    const chain = chainOf(loopOf(word));
    const text = encode(chain);
    expect(text.length).toBeLessThan(900);
    expect(runs(decode(text)!.loop.down)).toEqual(runs(chain.loop.down));
  });

  it('亂改的網址回 null，不會丟錯', () => {
    const text = encode(chainOf(loopOf([heart])));
    for (const bad of ['', 'a', 'z' + text.slice(1), text.slice(0, -3), 'a中文', 'aAAAAAAA', `${text}<script>`]) expect(decode(bad)).toBeNull();
  });

  it('放大縮小之後，需要的圓一樣是那幾個', () => {
    const chain = chainOf(loopOf([heart]));
    const small = refit(chain, { x: [-2, 2], y: [-2, 2] });
    const { x, y } = sizeOf(small.loop.points);
    expect(Math.max(x[1] - x[0], y[1] - y[0])).toBeCloseTo(4, 5);
    expect(small.circles[0].f).toBe(chain.circles[0].f);
    expect(same(small)).toBeLessThanOrEqual(same(chain));
  });

  it('寄的人說幾個圓，收的人就看到幾個，不管紙多大', () => {
    for (const strokes of [[heart], word]) {
      const chain = chainOf(loopOf(strokes));
      const back = decode(encode(chain))!;
      for (const x of [[-2, 2], [-9, 9]] as Pt[]) expect(received(refit(back, { x, y: x }))).toBe(sent(chain));
    }
  });
});

/** 只為了測試寫的 GIF 解碼器：回傳每一張疊好之後的顏色 */
function play(bytes: Uint8Array): { frames: Uint8Array[]; delays: number[] } {
  const u16 = (i: number) => bytes[i] | (bytes[i + 1] << 8);
  const [w, h] = [u16(6), u16(8)];
  const colors = 2 << (bytes[10] & 7);
  const palette = bytes.slice(13, 13 + colors * 3);
  let i = 13 + colors * 3 + 19;
  const canvas = new Uint8Array(w * h * 3);
  const frames: Uint8Array[] = [];
  const delays: number[] = [];
  while (bytes[i] !== 0x3b) {
    expect([bytes[i], bytes[i + 1]]).toEqual([0x21, 0xf9]);
    delays.push(u16(i + 4) * 10);
    const clear = bytes[i + 6];
    i += 8;
    expect(bytes[i]).toBe(0x2c);
    const [x0, y0, fw, fh] = [u16(i + 1), u16(i + 3), u16(i + 5), u16(i + 7)];
    const min = bytes[i + 10];
    i += 11;
    const data: number[] = [];
    while (bytes[i]) {
      data.push(...bytes.slice(i + 1, i + 1 + bytes[i]));
      i += bytes[i] + 1;
    }
    i++;
    const out: number[] = [];
    let [size, hold, held, at] = [min + 1, 0, 0, 0];
    let table: number[][] = [];
    const reset = () => {
      table = Array.from({ length: (1 << min) + 2 }, (_, k) => [k]);
      size = min + 1;
    };
    let last: number[] | null = null;
    for (;;) {
      while (held < size) {
        hold |= data[at++] << held;
        held += 8;
      }
      const code = hold & ((1 << size) - 1);
      hold >>>= size;
      held -= size;
      if (code === 1 << min) {
        reset();
        last = null;
      } else if (code === (1 << min) + 1) break;
      else {
        const run = table[code] ?? [...last!, last![0]];
        out.push(...run);
        if (last && table.length < 4096) table.push([...last, run[0]]);
        if (table.length === 1 << size && size < 12) size++;
        last = run;
      }
    }
    expect(out).toHaveLength(fw * fh);
    out.forEach((c, k) => {
      if (c === clear) return;
      const o = ((y0 + ((k / fw) | 0)) * w + x0 + (k % fw)) * 3;
      canvas.set(palette.slice(c * 3, c * 3 + 3), o);
    });
    frames.push(canvas.slice());
  }
  return { frames, delays };
}

describe('GIF', () => {
  it('圓數和頁面上寫的一樣，放大之後也不重算', () => {
    for (const strokes of [[heart], [heart.map(([x, y]): Pt => [x / 4, y / 4])], word]) {
      const chain = chainOf(loopOf(strokes));
      const show = reel(chain);
      expect(show.full).toBe(same(chain));
      while (show.phase !== 'done') show.step(0.05);
      expect(remark(show)).toBe('一模一樣');
    }
  });

  it('編完再解開，每一張都和原來的一樣（含只存變動的那一塊）', () => {
    const [w, h] = [70, 40];
    const inks: [number, number, number][] = [[252, 252, 252], [28, 60, 108], [228, 52, 28], [204, 220, 236]];
    const shots = [0, 1, 2, 3].map((n) => {
      const px = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        const [x, y] = [i % w, (i / w) | 0];
        // 最後兩張一模一樣；夠亂，代號會用滿 4096 個
        const c = Math.hypot(x - 20 - Math.min(n, 2) * 9, y - 20) < 9 ? 2 : (x * 7 + y * y * 3) % 11 < 4 ? 1 : x % 10 ? 0 : 3;
        px.set([...inks[c], 255], i * 4);
      }
      return px;
    });
    const gif = createGif(w, h, paletteOf(shots));
    shots.forEach((s, i) => gif.add(s, i === 3 ? 1600 : 50));
    const { frames, delays } = play(gif.end());
    expect(delays).toEqual([50, 50, 50, 1600]);
    frames.forEach((f, n) => {
      for (let i = 0; i < w * h; i++) for (let a = 0; a < 3; a++) expect(Math.abs(f[i * 3 + a] - shots[n][i * 4 + a])).toBeLessThanOrEqual(4);
    });
  });
});
