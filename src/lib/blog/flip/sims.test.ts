import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { castList, castOf, qrDark } from './doodles';
import { Pen } from './pen';
import { breakout, CALM_FROM, digMaze, elastic, lossy, MAZE_H, MAZE_W, siege, snake, STACK, traffic } from './sims';

const speed = (f: { b: { vx: number; vy: number; r: number }[] }) => f.b.reduce((n, b) => n + b.r ** 2 * (b.vx ** 2 + b.vy ** 2), 0);

describe('塗鴉裡的模擬', () => {
  it('打磚塊最後一塊都不剩，而且每次都接得到球', () => {
    const { bricks, frames, PADDLE } = breakout();
    expect(bricks.every((b) => b.dead < frames.length)).toBe(true);
    for (const f of frames) if (f.y >= PADDLE - 3) expect(Math.abs(f.x - f.paddle)).toBeLessThan(14);
  });

  it('蛇一次走一格、不撞自己，長到快要填滿整張紙', () => {
    const { order, frames } = snake();
    frames.forEach(({ body }, i) => {
      expect(new Set(body).size).toBe(body.length);
      if (!i) return;
      const [a, b] = [order[frames[i - 1]!.body[0]!]!, order[body[0]!]!];
      expect(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])).toBe(1);
    });
    expect(frames.at(-1)!.body.length).toBeGreaterThan(145);
  });

  it('車流：點一下煞車就塞住不散，一台車慢慢開就通了', () => {
    const stuck = traffic().map((f) => f.slow.filter(Boolean).length);
    expect(stuck[0]).toBe(0);
    expect(Math.min(...stuck.slice(60, CALM_FROM))).toBeGreaterThanOrEqual(6);
    expect(Math.max(...stuck.slice(240))).toBe(0);
  });

  it('碰撞：正常版能量守恆，出錯版會停下來，修好又彈回來', () => {
    expect(speed(elastic().at(-1)!)).toBeCloseTo(speed(elastic()[0]!), -1);
    expect(speed(lossy()[149]!)).toBeLessThan(speed(lossy()[0]!) * 0.02);
    expect(speed(lossy().at(-1)!)).toBeGreaterThan(speed(lossy()[0]!) * 0.9);
  });

  it('塔防一開始守得住，最後守不住', () => {
    const gate = siege().map((f) => f.gate);
    expect(gate[180]).toBe(0);
    expect(gate.at(-1)).toBeGreaterThanOrEqual(4);
  });
});

describe('Claude 那幾張', () => {
  it('迷宮每一格都挖得到、沒有圈，紅線是一格一格接起來的', () => {
    const { moves, dugAt, walls, longest } = digMaze();
    const n = MAZE_W * MAZE_H;
    const touching = (a: number, b: number) => Math.abs((a % MAZE_W) - (b % MAZE_W)) + Math.abs(Math.floor(a / MAZE_W) - Math.floor(b / MAZE_W)) === 1;
    const blocked = new Set(walls.map(([a, b]) => `${a} ${b}`));
    expect(dugAt.every((t, k) => moves[t] === k)).toBe(true);
    // 相鄰的格子有 (寬-1)×高＋寬×(高-1) 對，沒牆的剛好 n-1 對，就是一棵樹
    expect((MAZE_W - 1) * MAZE_H + MAZE_W * (MAZE_H - 1) - walls.length).toBe(n - 1);
    for (const way of [moves, longest]) way.forEach((k, i) => {
      if (!i) return;
      const [a, b] = [way[i - 1]!, k].sort((p, q) => p - q) as [number, number];
      expect(touching(a, b) && !blocked.has(`${a} ${b}`)).toBe(true);
    });
    expect(new Set(longest).size).toBe(longest.length);
  });

  it('方塊照順序掉得到位，九塊剛好填滿左邊九欄的四排', () => {
    const full = new Set<string>();
    for (const cells of STACK) {
      expect(cells).toHaveLength(4);
      // 上面沒有擋路的，下面也至少有一格撐著
      for (const [c, r] of cells) for (let up = r; up < 12; up++) expect(full.has(`${c},${up}`)).toBe(false);
      expect(cells.some(([c, r]) => r === 0 || full.has(`${c},${r - 1}`))).toBe(true);
      for (const [c, r] of cells) full.add(`${c},${r}`);
    }
    for (let c = 0; c < 9; c++) for (let r = 0; r < 4; r++) expect(full.has(`${c},${r}`)).toBe(true);
    expect([...full].some((k) => k.startsWith('9,'))).toBe(false);
  });
});

describe('翻頁動畫', () => {
  /** 記下每一筆的假畫布 */
  const fake = () => {
    const log: string[] = [];
    const g = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => t[k] ?? ((...a: number[]) => { log.push(`${k}(${a.map((n) => (typeof n === 'number' ? n.toFixed(3) : n)).join()})`); }),
      set: (t, k: string, v) => { t[k] = v; return true; },
    });
    return { g: g as unknown as CanvasRenderingContext2D, log };
  };
  const frame = (slug: string, i: number) => {
    const { doodle, variant } = castOf(slug);
    const { g, log } = fake();
    const pen = new Pen(g, '#000', '#f00', '#fff');
    pen.begin(i);
    doodle.draw(pen, i, variant);
    return log;
  };

  it('每一格都畫得出來，沒有 NaN；往回翻看到的是同一張', () => {
    const bad: string[] = [];
    for (const slug of [...castList, '新文章']) {
      const { doodle, variant } = castOf(slug);
      const n = doodle.n(variant);
      expect(n, slug).toBeGreaterThan(100);
      for (let i = 0; i < n; i += 13) {
        const a = frame(slug, i);
        const text = a.join();
        if (a.length <= 8 || /NaN|Infinity|undefined/.test(text) || frame(slug, i).join() !== text) bad.push(`${slug} 第 ${i} 格`);
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it('配了塗鴉的文章都還在', () => {
    expect(castList.filter((slug) => !existsSync(path.resolve(__dirname, `../../../content/blog/${slug}.md`)))).toEqual([]);
  });

  it('QR Code 那張翻到最後真的掃得到', () => {
    // 站上工具用的同一支解碼器，是給瀏覽器的 UMD 檔
    const jsQR = new Function('module', 'exports', `${readFileSync(path.resolve(__dirname, '../../../../public/tools/qrcode/jsQR.min.js'), 'utf8')};return module.exports`)({ exports: {} }, {});
    const N = 25, S = 4, Q = 4;
    const size = (N + Q * 2) * S;
    const data = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const r = Math.floor(y / S) - Q, c = Math.floor(x / S) - Q;
      if (r >= 0 && c >= 0 && r < N && c < N && qrDark(r, c)) data.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
    }
    expect((jsQR.default ?? jsQR)(data, size, size)?.data).toBe('https://wemee.github.io/blog/');
  });
});
