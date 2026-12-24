/** 八格共用的算式。對的答案有兩種來源：手算得出來的，或同一組設定在 PyTorch 裡跑出來的。 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { grads } from '../cells/ml/pytorch/01-tensors-autograd';
import { loop, run } from '../cells/ml/pytorch/03-training-loop';
import cnnCell, { judge, readNets, reseat } from '../cells/ml/pytorch/04-cnn';
import regCell, { readExam, result } from '../cells/ml/pytorch/05-regularization';
import transferCell, { readWall, seats, sortWall } from '../cells/ml/pytorch/07-transfer-learning';
import capstoneCell, { ask, readShop, tailor } from '../cells/ml/pytorch/08-capstone';
import type { CellDef } from '../live/cell';
import { cellRoot, fakeDom } from '../live/fakeDom';
import { mountCell } from '../live/mount';
import { renderCode } from '../live/render';
import { area, facets, height } from './facets';
import { GOOD } from './good';
import { Mlp } from './mlp';
import { MOONS, MOON_Y } from './moons';
import { conv, pool, tidy } from './nets';

const load = (name: string): ArrayBuffer => {
  const f = readFileSync(`public/lab/data/${name}`);
  return f.buffer.slice(f.byteOffset, f.byteOffset + f.length) as ArrayBuffer;
};
const box = [-1.7, -1.6, 2.7, -1.6, 2.7, 2.1, -1.7, 2.1];

describe('01 autograd', () => {
  it('x² 在 3 的梯度是 6，x³+2x 在 2 的梯度是 14（notebook 的兩題）', () => {
    expect(grads(3, 2, false).total).toBe(6);
    expect(grads(2, 3, true)).toMatchObject({ power: 12, line: 2, total: 14 });
  });
  it('跟真的移動一點點量出來的一樣', () => {
    for (const p of [2, 3]) {
      for (const more of [true, false]) {
        for (let x = -3; x <= 3; x += 0.5) {
          const e = 1e-5;
          const y = (v: number) => v ** p + (more ? 2 * v : 0);
          const slope = (y(x + e) - y(x - e)) / (2 * e);
          expect(grads(x, p, more).total).toBeCloseTo(slope, 5);
        }
      }
    }
  });
});

describe('Mlp', () => {
  it('倒著算的梯度，跟一個一個權重推推看的一樣', () => {
    const net = new Mlp([2, 5, 4, 2], 3);
    const x = MOONS.slice(0, 40);
    const y = MOON_Y.slice(0, 20);
    net.loss(x, y);
    net.forward(MOONS); // 算到一半被拿去畫圖，梯度也不能壞
    net.accuracy(MOONS, MOON_Y);
    net.backward();
    for (const [w, g] of net.W.map((w, i) => [w, net.gW[i]] as const)) {
      for (let i = 0; i < w.length; i++) {
        const old = w[i];
        w[i] = old + 1e-5;
        const up = net.loss(x, y);
        w[i] = old - 1e-5;
        const down = net.loss(x, y);
        w[i] = old;
        expect(g[i]).toBeCloseTo((up - down) / 2e-5, 4);
      }
    }
  });
  it('參數量跟 PyTorch 數的一樣', () => {
    expect([2, 16, 32, 64].map((n) => new Mlp([2, n, n, 2], 0).params)).toEqual([18, 354, 1218, 4482]);
  });
});

describe('02 摺紙', () => {
  it('每一塊都是網路真的輸出，拼起來剛好蓋滿', () => {
    const net = new Mlp([2, 16, 16, 2], 0);
    for (let e = 0; e < 60; e++) {
      net.zeroGrad();
      net.loss(MOONS, MOON_Y);
      net.backward();
      net.step(0.05);
    }
    const sheet = facets(net, box);
    expect(sheet.length).toBeGreaterThan(40);
    let sum = 0;
    for (const { poly, plane } of sheet) {
      sum += area(poly);
      let [cx, cy] = [0, 0];
      for (let i = 0; i < poly.length; i += 2) [cx, cy] = [cx + poly[i], cy + poly[i + 1]];
      const [x, y] = [(cx / poly.length) * 2, (cy / poly.length) * 2];
      const [a, b] = net.forward(Float64Array.of(x, y));
      expect(height(plane, x, y)).toBeCloseTo(b - a, 6);
    }
    expect(sum).toBeCloseTo(4.4 * 3.7, 6);
  });
  it('把 ReLU 全拿掉，不管幾個神經元都是一張沒有摺痕的紙', () => {
    for (const n of [2, 16, 32]) expect(facets(new Mlp([2, n, n, 2], 0, [false, false]), box)).toHaveLength(1);
  });
});

describe('03 四拍', () => {
  const all = { zero: true, back: true, step: true, lr: 0.05 };
  const last = (r: ReturnType<typeof run>) => r.losses.at(-1)!;
  it('四拍都在就學得會', () => {
    const it = run(all);
    expect(it.losses[0]).toBeCloseTo(0.695, 2);
    expect(last(it)).toBeLessThan(0.05);
    it.losses.forEach((v, i) => expect(Math.abs(v - GOOD[i])).toBeLessThan(0.001));
    expect(it.net.accuracy(MOONS, MOON_Y)).toBeGreaterThan(0.97);
  });
  it('少了 backward 或 step，一步都沒走', () => {
    for (const off of [{ back: false }, { step: false }]) {
      const it = loop({ ...all, ...off });
      for (let e = 0; e < 5; e++) for (const beat of it.beat) beat();
      expect(last(it)).toBe(it.losses[0]);
    }
  });
  it('少了 zero_grad，loss 反而衝高', () => {
    const r = run({ ...all, zero: false });
    expect(Math.max(...r.losses)).toBeGreaterThan(3);
    expect(last(r)).toBeGreaterThan(r.losses[0]);
  });
});

describe('04 兩個網路', () => {
  const nets = readNets(load('pytorch-mnist-plain.bin'), load('pytorch-mnist-shuffled.bin'));
  it('瀏覽器裡認出來的，跟 PyTorch 一模一樣', () => {
    const says = (shuffle: boolean, k: 0 | 1) => nets.tests.slice(-5).map((x) => judge(nets, x, shuffle)[k].digit).join('');
    expect(says(false, 0)).toBe('96906');
    expect(says(false, 1)).toBe('95906');
    expect(says(true, 0)).toBe('96906');
    expect(says(true, 1)).toBe('92902');
  });
  it('把握也一樣（第 9 張：0.884／0.862，換位子後 0.841／0.665）', () => {
    const p = [false, true].flatMap((s) => judge(nets, nets.tests[8], s).map((g) => g.p));
    [0.884, 0.862, 0.841, 0.665].forEach((want, i) => expect(p[i]).toBeCloseTo(want, 2));
  });
  it('座位表是 784 個不重複的位子', () => {
    expect(new Set(nets.perm).size).toBe(784);
    expect([...reseat(nets.tests[0], nets.perm)].sort()).toEqual([...nets.tests[0]].sort());
  });
  it('歪在角落的小字，整理完跟 MNIST 一樣置中、大小差不多', () => {
    // 把第一張測試圖縮成一半，丟到右下角
    const small = new Float32Array(784);
    for (let r = 0; r < 14; r++) for (let c = 0; c < 14; c++) small[(r + 14) * 28 + c + 14] = nets.tests[0][r * 2 * 28 + c * 2];
    const x = tidy(small);
    let [m, mx, my] = [0, 0, 0];
    x.forEach((v, i) => ((m += v), (mx += v * (i % 28)), (my += v * Math.floor(i / 28))));
    expect(mx / m).toBeCloseTo(13.5, 0);
    expect(my / m).toBeCloseTo(13.5, 0);
    expect(judge(nets, x, false).map((g) => g.digit)).toEqual([7, 7]);
  });
});

describe('卷積與池化', () => {
  it('只有正中間是 1 的 3×3，就是原封不動', () => {
    const x = Float32Array.from({ length: 16 }, (_, i) => i);
    const w = { shape: [1, 1, 3, 3], data: Float32Array.of(0, 0, 0, 0, 1, 0, 0, 0, 0) };
    expect([...conv(x, 4, w, { shape: [1], data: Float32Array.of(0) })]).toEqual([...x]);
    expect([...pool(x, 4)]).toEqual([5, 7, 13, 15]);
  });
  it('全部是 1 的 3×3，角落加到 4 格、中間加到 9 格', () => {
    const w = { shape: [1, 1, 3, 3], data: new Float32Array(9).fill(1) };
    const y = conv(new Float32Array(16).fill(1), 4, w, { shape: [1], data: Float32Array.of(0.5) });
    expect([y[0], y[1], y[5]]).toEqual([4.5, 6.5, 9.5]);
  });
});

describe('05 教錯的考卷', () => {
  const exam = readExam(load('pytorch-wrong-labels.bin'));
  it('錯答案真的都是錯的', () => {
    exam.lie.forEach((d, i) => expect(d).not.toBe(exam.truth[i]));
    expect(Math.max(...exam.images)).toBe(15);
  });
  it('課文講的那幾個數字，跟 PyTorch 印出來的一樣', () => {
    expect(result(exam, 0, 0, 40)).toMatchObject({ fooled: 100, right: 0, train: 1, test: 0.624 });
    expect(result(exam, 0, 0, 5)).toMatchObject({ fooled: 8, right: 77 });
    expect(result(exam, 0.8, 0, 40)).toMatchObject({ fooled: 15, right: 77, test: 0.691 });
    expect(result(exam, 0, 0.01, 40).fooled).toBe(80);
  });
});

describe('08 帶走的模型', () => {
  const shop = readShop(load('pytorch-fashion.bin'));
  const best = (p: number[]) => p.indexOf(Math.max(...p));
  it('每一類挑一件，瀏覽器裡認出來的跟 PyTorch 一樣（含它認錯的那件）', () => {
    expect(shop.clothes.filter((_, i) => i % 3 === 2).map((x) => best(ask(shop, x, true))).join('')).toBe('0123476789');
    expect(Math.max(...ask(shop, shop.clothes[8], true))).toBeCloseTo(0.496, 2);
  });
  it('權重沒載進來，每一類都差不多是一成', () => {
    for (const x of shop.clothes.slice(0, 4)) expect(Math.max(...ask(shop, x, false))).toBeLessThan(0.16);
  });
  it('把套頭衫的兩隻袖子剪掉，它會改口', () => {
    const x = shop.clothes[8].slice();
    expect(best(ask(shop, x, true))).toBe(2);
    for (const cx of [3.5, 24.5]) for (let y = 9; y < 28; y++) tailor(x, cx, y, true, 0);
    expect([0, 6]).toContain(best(ask(shop, x, true)));
  });
});

describe('07 照片牆', () => {
  const wall = readWall(load('pytorch-horse-ship.bin'));
  it('48 匹馬、48 艘船，每張 512 個特徵', () => {
    expect([wall.horses.length, wall.ships.length, wall.trained[0].length]).toEqual([48, 48, 512]);
  });
  it('練過的權重遠比亂數好；有一種配法全對', () => {
    const pairs = Array.from({ length: 8 }, (_, i) => [i * 6, (i * 21) % 48]);
    const mean = (trained: boolean) => pairs.reduce((n, [h, s]) => n + sortWall(wall, trained, h, s).right, 0) / pairs.length;
    expect(mean(true)).toBeGreaterThan(70);
    expect(mean(false)).toBeLessThan(62);
    expect(sortWall(wall, true, 47, 37).right).toBe(94);
  });
  it('照片不會互相蓋到，也不會跑出畫面', () => {
    let bad = 0;
    for (const [w, h] of [[846, 320], [620, 300], [358, 290], [328, 276]]) {
      for (const [trained, a, b] of [[true, 1, 5], [false, 28, 45], [true, 28, 45]] as const) {
        const { lean, taught } = sortWall(wall, trained, a, b);
        const { spots } = seats(w, h, lean, taught);
        spots.forEach((p, i) => {
          if (p.x < -0.01 || p.x + p.s > w + 0.01 || p.y + p.s > h + 0.01) bad++;
          for (const q of spots.slice(i + 1)) {
            if (Math.min(p.x + p.s, q.x + q.s) - Math.max(p.x, q.x) > 0.01 && Math.min(p.y + p.s, q.y + q.s) - Math.max(p.y, q.y) > 0.01) bad++;
          }
        });
      }
    }
    expect(bad).toBe(0);
  });
});

describe('要下載資料的四格，每一句話手機都放得下', () => {
  const cells = { cnn: cnnCell, regularization: regCell, transfer: transferCell, capstone: capstoneCell } as Record<string, CellDef<any>>;
  /** 跟 cells.test.ts 用同一把尺 */
  const width = (s: string) => [...s.replace(/`/g, '')].reduce((n, c) => n + (c > '\u2e7f' ? 1 : 0.56), 0);

  it.each(Object.keys(cells))('%s', async (name) => {
    fakeDom();
    vi.stubGlobal('fetch', async (url: string) => {
      const body = load(url.split('/').at(-1)!);
      return { ok: true, arrayBuffer: async () => body, blob: async () => new Blob([]) };
    });
    vi.stubGlobal('createImageBitmap', async () => ({}));
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const def = cells[name];
    const said = new Set<string>();
    let update: (v: any, changed: string[]) => unknown = () => {};
    const run = (out: any) => ((out.say = (m: string | null) => m && said.add(m)), (update = def.run(out)));
    const live = mountCell(cellRoot(renderCode(def.code, def.params)), { ...def, run }, {});
    await update({ ...live.values }, Object.keys(def.params));
    for (const [key, p] of Object.entries(def.params) as [string, any][]) {
      const all = p.stops ?? p.options ?? [true, false];
      for (const v of all.filter((_: unknown, i: number) => i % Math.ceil(all.length / 5) === 0)) await update({ ...live.values, [key]: v }, [key]);
    }
    live.destroy();
    vi.unstubAllGlobals();
    expect(said.size).toBeGreaterThan(1);
    for (const m of said) expect(width(m), m).toBeLessThanOrEqual(38);
  });
});
