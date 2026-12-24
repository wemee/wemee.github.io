/** 生成式影像八堂：每一格算的東西，跟課文寫的數字、跟 PyTorch 印出來的數字對得上。 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { layout as layout01, mixIn, travel } from '../cells/diffusion/from-scratch/01-worldview';
import { angle, bars, flakes, layout as layout02, ROUND, SEEN, stepAt, visible } from '../cells/diffusion/from-scratch/02-forward-diffusion';
import { ALPHABARS as COARSE, guess, START } from '../cells/diffusion/from-scratch/03-denoising-unet';
import { logits } from '../cells/diffusion/from-scratch/05-text-conditioning';
import { src, STYLE, WHERE, WHO } from '../cells/diffusion/from-scratch/06-stable-diffusion';
import { SMILE, img2img, layout as layout07, left as draftLeft, rasterize } from '../cells/diffusion/from-scratch/07-control';
import { digitsOf, layout as layout08, seedOf, STEPS } from '../cells/diffusion/from-scratch/08-project';
import { softmax } from '../torch';
import { loadConv3 } from './conv3';
import { unpackMnist } from './digits';
import { FACE_RADIUS, miss, sample, sequence, start } from './face';
import LOSS from './loss.json';
import { alike, pct, qSample, snow } from './paint';
import { codeCells } from '../notebook';
import { ALPHABARS, walk } from './sample';
import { buildUNet, PIXELS, type UNet } from './unet';

const PUBLIC = 'public/lab/diffusion/from-scratch';
const read = (name: string) => new Uint8Array(readFileSync(`${PUBLIC}/${name}`));
const digits = unpackMnist(read('mnist-100.bin'));
const net = buildUNet(read('unet.bin').slice().buffer);
const run = (w: ReturnType<typeof walk>) => {
  while (!w.done) w.step();
  return w.x;
};

describe('01 世界觀', () => {
  it('s = 1 時底下真的什麼都沒有，s = 0 就是原圖', () => {
    const noise = snow('a');
    expect([...mixIn(digits[0].x, noise, 1)]).toEqual([...noise]);
    expect([...mixIn(digits[0].x, noise, 0)]).toEqual([...digits[0].x]);
  });

  it('順序跟 torchvision 的 MNIST 一樣，值在 [-1, 1]', () => {
    expect(digits.slice(0, 10).map((d) => d.label)).toEqual([5, 0, 4, 1, 9, 2, 1, 3, 1, 4]);
    expect(digits).toHaveLength(100);
    expect(digits.every(({ x }) => x.every((v) => Math.abs(v) <= 1))).toBe(true);
  });

  it('手機上在雪花上拖，從頭到尾至少 250px：認得出來的那一段才不會一下就拖過頭', () => {
    expect(travel(layout01(358, 320).size)).toBeGreaterThanOrEqual(250);
  });
});

describe('02 加噪', () => {
  const left = (ab: Float64Array) => Math.sqrt(ab.at(-1)!);

  it('走到底剩多少原圖，跟 PyTorch 算的一樣', () => {
    expect(left(bars(200, false))).toBeCloseTo(0.36357, 4);
    expect(left(bars(200, true))).toBeCloseTo(0.005506, 5);
    expect(pct(left(bars(1000, false)))).toBe('0.6%');
    expect((angle(bars(200, false).at(-1)!) * 180) / Math.PI).toBeCloseTo(68.7, 1);
  });

  it('Stable Diffusion 走完一千步還剩 6.8%', () => {
    // scaled_linear：√β 從 √0.00085 線性走到 √0.012
    let ab = 1;
    for (let t = 0; t < 1000; t++) ab *= 1 - (Math.sqrt(0.00085) + ((Math.sqrt(0.012) - Math.sqrt(0.00085)) * t) / 999) ** 2;
    expect(Math.sqrt(ab)).toBeCloseTo(0.068, 3);
  });

  it('一步一步加，跟一條公式直接算，是同一個分布', () => {
    const T = 200;
    const ab = bars(T, false);
    let keep = 1;
    let variance = 0;
    for (let t = 0; t < T; t++) {
      const beta = 1e-4 + ((0.02 - 1e-4) * t) / (T - 1);
      keep *= Math.sqrt(1 - beta);
      variance = variance * (1 - beta) + beta;
      expect(keep).toBeCloseTo(Math.sqrt(ab[t]), 10);
      expect(variance).toBeCloseTo(1 - ab[t], 10);
    }
  });

  it('少了那一行，瞇起眼睛圈圈還在；補上就不見了。不是只有預設那片雪花才這樣', () => {
    const x0 = digits[ROUND].x;
    const last = (again: number, fix: boolean) => visible(qSample(x0, bars(200, fix)[199], flakes(again)), x0);
    expect(digits[ROUND].label).toBe(0);
    expect(last(0, false)).toBeGreaterThan(0.75);
    expect(Math.abs(last(0, true))).toBeLessThan(0.3);
    const tries = Array.from({ length: 20 }, (_, k) => k);
    expect(tries.filter((k) => last(k, false) >= SEEN).length).toBeGreaterThanOrEqual(18);
    expect(tries.filter((k) => last(k, true) >= SEEN)).toEqual([]);
  });

  it('兩張圖一樣大，跟右邊那條弧不會疊在一起', () => {
    for (const [w, h] of [[847, 312], [700, 280], [620, 270], [560, 290], [358, 306], [358, 272], [328, 272]]) {
      const { bx, by, size, ox, oy, r, end } = layout02(w, h);
      expect(Math.max(bx, 0) + size, `${w}×${h}`).toBeLessThan(ox - end / 2);
      expect(by + size + 16).toBeLessThanOrEqual(h);
      expect(ox + r + 10 + end).toBeLessThanOrEqual(w);
      expect(oy - r - end - 16).toBeGreaterThanOrEqual(0);
      expect(oy + 11 + 17).toBeLessThanOrEqual(h);
    }
  });

  it('換了 T，把手停在同一個比例', () => {
    expect([stepAt(0, 200), stepAt(1, 200), stepAt(1, 1000)]).toEqual([0, 199, 999]);
  });
});

describe('03 去噪', () => {
  it('雜訊猜得完全正確，就還原出原圖，loss 是 0', () => {
    const noise = snow('b');
    const perfect = { params: 0, predict: () => noise } as unknown as UNet;
    const x = digits[3].x;
    const { x0, loss } = guess(perfect, qSample(x, COARSE[150], noise), noise, 150);
    expect(loss).toBe(0);
    expect(alike(x0, x)).toBeCloseTo(1, 6);
  });

  it('加噪的排程跟那本 notebook 一模一樣', () => {
    const code = codeCells('diffusion/from-scratch/03-denoising-unet.ipynb').join('\n');
    const T = Number(/^T = (\d+)/m.exec(code)![1]);
    const [, from, to] = /^betas = torch\.linspace\(([\d.e-]+), ([\d.e-]+), T/m.exec(code)!.map(Number);
    const [, times] = /^betas = betas \* (\d+) \/ T/m.exec(code)!.map(Number);
    let keep = 1;
    const theirs = Array.from({ length: T }, (_, t) => (keep *= 1 - ((from + ((to - from) * t) / (T - 1)) * times) / T));
    expect(COARSE).toHaveLength(T);
    theirs.forEach((v, t) => expect(COARSE[t]).toBeCloseTo(v, 12));
    // 跟第 02 堂補上那一行的結果也要一樣
    bars(200, true).forEach((v, t) => expect(COARSE[t]).toBeCloseTo(v, 12));
    expect(pct(Math.sqrt(COARSE[199]))).toBe('0.6%');
    expect(1 / Math.sqrt(COARSE[199])).toBeCloseTo(181.6, 0);
  });

  it('預設那張：底下有字就猜得出大概；沒有字，loss 就高很多', () => {
    const noise = snow('unet/12/0');
    const real = guess(net, qSample(digits[12].x, COARSE[START], noise), noise, START);
    expect(digits[12].label).toBe(3);
    expect(alike(real.x0, digits[12].x)).toBeGreaterThan(0.8);
    expect(real.loss).toBeLessThan(0.03);
    expect(guess(net, noise, noise, START).loss).toBeGreaterThan(real.loss * 2);
  });

  it('越往 199 拖越猜不到：走到底，一張也認不出來', () => {
    const like = (i: number, t: number) => {
      const noise = snow(`unet/${i}/0`);
      return alike(guess(net, qSample(digits[i].x, COARSE[t], noise), noise, t).x0, digits[i].x);
    };
    const some = [0, 1, 2, 3, 12, 25];
    expect(some.filter((i) => like(i, 199) > 0.8)).toEqual([]);
    const mean = [START, 130, 199].map((t) => some.reduce((sum, i) => sum + like(i, t), 0) / some.length);
    mean.forEach((v, k) => k && expect(v).toBeLessThan(mean[k - 1] - 0.05));
  });

  it('雜訊越多，loss 越低', () => {
    LOSS.loss.forEach((v, k) => k && expect(v).toBeLessThanOrEqual(LOSS.loss[k - 1]));
    expect(LOSS.t.at(-1)).toBe(199);
  });
});

describe('04 取樣', () => {
  const from = start(80);
  const far = (a: Float64Array, b: Float64Array) => {
    let sum = 0;
    for (let k = 0; k < a.length; k += 2) sum += Math.hypot(a[k] - b[k], a[k + 1] - b[k + 1]);
    return sum / (a.length / 2) / FACE_RADIUS;
  };
  const full = sample(from, 200, false);

  it('走的站跟 torch.linspace(T - 1, 0, steps).long() 一樣', () => {
    expect(sequence(5)).toEqual([199, 149, 99, 49, 0]);
    expect(sequence(20).slice(0, 4)).toEqual([199, 188, 178, 167]);
  });

  it('不抖：20 步的落點跟 200 步差不多，2 步就垮了', () => {
    expect(far(sample(from, 20, false), full)).toBeLessThan(0.06);
    expect(far(sample(from, 2, false), full)).toBeGreaterThan(0.5);
    expect(miss(sample(from, 2, false))).toBeGreaterThan(miss(full) * 8);
  });

  it('抖：同一片雪花每次落在別的地方，但都落在臉上', () => {
    const a = sample(from, 100, true, 'a');
    const b = sample(from, 100, true, 'b');
    expect(far(a, b)).toBeGreaterThan(0.5);
    expect(miss(a)).toBeLessThan(0.06);
  });
});

describe('05 CLIP', () => {
  const ask = (note: string, third = 'car') => softmax(logits(note, ['cat', 'dog', third])).map((p) => Math.round(p * 1000) / 10);

  it('課文寫的那幾個數字', () => {
    expect(logits('', ['cat', 'dog', 'car'])).toEqual([28.31, 24, 20.49]);
    expect(ask('')[0]).toBe(98.6);
    expect(ask('dog')[1]).toBe(80.2);
  });

  it('寫中文它看不懂；寫 not a cat 反而更像貓；三句都沒有 pizza，它還是硬選了貓', () => {
    expect(ask('狗')[0]).toBeGreaterThan(95);
    expect(logits('not a cat', ['cat'])[0]).toBeGreaterThan(logits('', ['cat'])[0]);
    expect(ask('pizza')[0]).toBeGreaterThan(90);
    expect(ask('pizza', 'pizza')[2]).toBeGreaterThan(85);
  });

  it('每張紙條的圖都在', () => {
    for (let k = 0; k < 6; k++) expect(existsSync(`${PUBLIC}/clip/cat-${k}.webp`)).toBe(true);
  });
});

describe('06 sd-turbo', () => {
  it('每一種說法、每個種子都有圖和底稿，一張不超過 150KB', () => {
    for (const seed of ['0', '1']) {
      for (const who of WHO) for (const where of WHERE) for (const style of STYLE) for (const latent of [false, true]) {
        const file = `public${src({ who, where, style, seed }, latent)}`;
        expect(existsSync(file), file).toBe(true);
        expect(statSync(file).size).toBeLessThan(150 * 1024);
      }
    }
  });

  it('底稿比大圖少 48 倍', () => {
    expect((512 * 512 * 3) / (64 * 64 * 4)).toBe(48);
  });
});

describe('07 img2img', () => {
  const init = rasterize(SMILE);

  it('strength 就是走最後幾成的步數', () => {
    for (const s of [0.1, 0.3, 0.6, 1]) expect(img2img(net, init, snow('n'), 8, s).steps).toBe(Math.round(s * 10));
  });

  it('0.4 還留得住草稿，0.7 起剩不到一成：那句話就是照這個說的', () => {
    expect([0.4, 0.7, 0.9].map((s) => pct(draftLeft(s)))).toEqual(['43%', '8.5%', '1.6%']);
  });

  it('改一點點還是原來那張；全改就跟草稿無關', () => {
    expect(alike(run(img2img(net, init, snow('n'), 1, 0.1)), init)).toBeGreaterThan(0.9);
    const blank = new Float32Array(PIXELS).fill(-1);
    expect(Math.sqrt(ALPHABARS[999])).toBeLessThan(0.007);
    expect(alike(qSample(init, ALPHABARS[999], snow('n')), qSample(blank, ALPHABARS[999], snow('n')))).toBeGreaterThan(0.999);
  });
});

describe('07 排版', () => {
  it('「擦掉」那一行在畫板底下，有一個手指高，碰不到下面那排小圖', () => {
    for (const [w, h] of [[847, 380], [700, 320], [358, 268], [358, 256], [328, 256]]) {
      const { size, strip } = layout07(w, h);
      expect(strip.y - size, `${w}×${h}`).toBeGreaterThanOrEqual(43.9);
      expect(size).toBeGreaterThan(140);
    }
  });
});

describe('08 寫數字', () => {
  it('只挑出數字；同一個種子永遠是同一片雪花', () => {
    expect(digitsOf('2026/12/24 生日')).toEqual([2, 0, 2, 6, 1, 2, 2, 4]);
    expect([...snow(seedOf(7, 0, 1))]).toEqual([...snow(seedOf(7, 0, 1))]);
    expect([...snow(seedOf(7, 0, 1))]).not.toEqual([...snow(seedOf(7, 1, 1))]);
  });

  it('叫它寫 1，寫出來的就像 1', () => {
    const written = run(walk(net, snow(seedOf(7, 0, 0)), { steps: STEPS, digit: 1 }));
    // 前 100 張裡，每個數字的平均長相
    const means = Array.from({ length: 10 }, (_, n) => {
      const own = digits.filter((d) => d.label === n);
      return Float32Array.from({ length: PIXELS }, (_, i) => own.reduce((sum, d) => sum + d.x[i], 0) / own.length);
    });
    const scores = means.map((m) => alike(written, m));
    expect(scores.indexOf(Math.max(...scores))).toBe(1);
  });
});

it('WebAssembly 的卷積跟照定義寫的迴圈算出一樣的東西', () => {
  const [cin, cout, n] = [2, 3, 8];
  const s = n + 2;
  const x = new Float32Array(cin * s * s);
  for (let c = 0; c < cin; c++) for (let y = 1; y <= n; y++) for (let k = 1; k <= n; k++) x[c * s * s + y * s + k] = Math.sin(c * 31 + y * 7 + k);
  const w = Float32Array.from({ length: cin * cout * 9 }, (_, i) => Math.cos(i * 1.7));
  const got = loadConv3()!(x, w, cin, cout, n);
  for (let o = 0; o < cout; o++) {
    for (let y = 1; y <= n; y++) {
      for (let k = 1; k <= n; k++) {
        let sum = 0;
        for (let c = 0; c < cin; c++) for (let j = 0; j < 9; j++) sum += w[(o * cin + c) * 9 + j] * x[c * s * s + (y - 1 + Math.floor(j / 3)) * s + k - 1 + (j % 3)];
        expect(got[o * s * s + y * s + k]).toBeCloseTo(sum, 4);
      }
    }
  }
});

describe('08 排版', () => {
  it('手機打生日會折成兩行，字才夠大；桌機一行寫完', () => {
    expect(layout08(358, 290, 1, 8)).toMatchObject({ per: 4, lines: 2 });
    expect(layout08(358, 290, 2, 4).per).toBe(4);
    expect(layout08(847, 300, 2, 8)).toMatchObject({ per: 8, lines: 1 });
  });

  it('不管幾張幾個字，都不會超出畫布', () => {
    for (const [w, h] of [[847, 300], [358, 260]]) {
      for (let n = 1; n <= 6; n++) {
        for (let len = 1; len <= 8; len++) {
          const { at, cell } = layout08(w, h, n, len);
          for (let copy = 0; copy < n; copy++) {
            for (let k = 0; k < len; k++) {
              const [x, y] = at(copy, k);
              expect(x).toBeGreaterThan(-0.01);
              expect(y).toBeGreaterThan(-0.01);
              expect(x + cell).toBeLessThan(w + 0.01);
              expect(y + cell).toBeLessThan(h + 0.01);
            }
          }
        }
      }
    }
  });
});
