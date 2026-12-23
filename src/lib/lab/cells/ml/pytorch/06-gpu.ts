import { clamp, sound } from '@/lib/kit';
import { INK, rampRGB } from '@/lib/lab/colors';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { num, pick, snip } from '@/lib/lab/live/params';
import { axes, bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { manualSeed } from '@/lib/lab/torch';

/**
 * 兩個 size×size 的矩陣相乘要多久（毫秒）。在一台 Apple M5 的 Mac 上量的，重複很多次取最短的一次。
 * lie：不等 GPU 算完就按停，碼表上看到的數字。產生：notebooks/ml/pytorch/_web_data.py
 */
export const TIMES: Record<number, { cpu: number; gpu: number; lie: number }> = {
  64: { cpu: 0.003, gpu: 0.189, lie: 0.051 },
  128: { cpu: 0.0113, gpu: 0.189, lie: 0.051 },
  256: { cpu: 0.0504, gpu: 0.227, lie: 0.055 },
  512: { cpu: 0.386, gpu: 0.297, lie: 0.056 },
  1024: { cpu: 3.28, gpu: 0.889, lie: 0.069 },
  2048: { cpu: 38.1, gpu: 6.58, lie: 0.25 },
  4000: { cpu: 191, gpu: 42.9, lie: 0.248 },
  6000: { cpu: 2190, gpu: 194, lie: 0.288 },
};
const SIZES = Object.keys(TIMES).map(Number);
const N = 30;
/** 慢動作：比較慢的那一邊，在畫面上走幾秒 */
const SHOW = 2.8;

export const ms = (t: number) => (t >= 100 ? t.toFixed(0) : t >= 10 ? t.toFixed(1) : t >= 1 ? t.toFixed(2) : t.toFixed(3));

export interface View {
  size: number;
  sync: boolean;
  /** 比賽開始後過了多少毫秒（真的時間，不是慢動作的） */
  t: number;
  /** 答案矩陣 c 的一角，-1～1 */
  c: ArrayLike<number>;
}

/** 算完了多少，0～1 */
const cpuDone = (t: number, size: number) => clamp(t / TIMES[size].cpu, 0, 1);
/** GPU 前面有一段在發動，之後整片一起算 */
const START = TIMES[64].gpu;
const gpuDone = (t: number, size: number) => {
  const { gpu } = TIMES[size];
  const start = Math.min(START, gpu * 0.9);
  return clamp((t - start) / (gpu - start), 0, 1);
};
export const finish = (size: number) => Math.max(TIMES[size].cpu, TIMES[size].gpu);

export function draw(ctx: Ctx, w: number, h: number, { size, sync, t, c }: View) {
  const wide = w >= 600;
  const { cpu, gpu, lie } = TIMES[size];
  const gap = wide ? 26 : 14;
  const s = wide ? Math.min(h - 74, w * 0.27) : (w - gap) / 2;
  const side = Math.min(s, wide ? 246 : 168);
  const colW = wide ? side : s;

  const panel = (x: number, name: string, color: string, done: number, clock: number, stopped: boolean, order: (r: number, k: number) => number, ramp: 'ember' | 'tide') => {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = `700 ${wide ? 15 : 14}px ${SANS}`;
    ctx.fillStyle = color;
    ctx.fillText(name, x, 15);
    const y = 24;
    ctx.fillStyle = INK.well;
    ctx.fillRect(x, y, colW, side);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      bitmap(N, N, (r, k) => (order(r, k) < done || done >= 1 ? [...rampRGB(ramp, 0.42 + c[r * N + k] * 0.4), 1] : [0, 0, 0, 0])),
      x,
      y,
      colW,
      side,
    );
    ctx.restore();
    ctx.strokeStyle = done >= 1 ? color : INK.line;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, colW - 2, side - 2);
    ctx.font = `700 ${wide ? 26 : 22}px ${MONO}`;
    ctx.fillStyle = stopped ? INK.white : INK.dim;
    const by = y + side + (wide ? 34 : 29);
    ctx.fillText(ms(clock), x, by);
    const nw = ctx.measureText(ms(clock)).width;
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(' ms', x + nw + 2, by);
  };

  // CPU：十個核心，一人顧三列，從左填到右
  panel(0, 'CPU', INK.orange, cpuDone(t, size), Math.min(t, cpu), t >= cpu, (r, k) => ((r % 3) * N + k) / (3 * N), 'ember');
  const said = sync ? gpu : lie;
  panel(colW + gap, 'GPU', INK.cyan, gpuDone(t, size), Math.min(t, said), t >= said, (r, k) => ((r * 389 + k * 211 + r * k * 7) % 997) / 997, 'tide');

  if (!sync && t >= lie && gpuDone(t, size) < 1) {
    // 碼表停了，矩陣還是空的
    ctx.fillStyle = INK.red;
    ctx.font = `700 ${wide ? 15 : 13}px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText('碼表停了，還在算', colW * 2 + gap, 15);
  }

  if (!wide) {
    // 手機放不下曲線，換成一排大小：這個大小誰贏，就是誰的顏色
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const y = 24 + side + 56;
    const each = w / SIZES.length;
    SIZES.forEach((n, i) => {
      const color = TIMES[n].cpu < TIMES[n].gpu ? INK.orange : INK.cyan;
      const x = each * (i + 0.5);
      if (n === size) {
        ctx.fillStyle = color;
        ctx.fillRect(x - each / 2 + 1, y - 12, each - 2, 24);
      }
      ctx.font = `700 13px ${MONO}`;
      ctx.fillStyle = n === size ? INK.well : color;
      ctx.fillText(String(n), x, y + 1);
    });
  } else {
    const left = colW * 2 + gap * 2 + 14;
    const lg = Math.log10;
    const ax = axes(ctx, {
      box: [left, 0, w - left, h],
      x: [lg(56), lg(7000)],
      y: [-2.6, 3.2],
      xticks: [64, 256, 1024, 4000].map(lg),
      yticks: [-2, -1, 0, 1, 2, 3],
      xlabel: 'size',
      ylabel: 'ms',
      xformat: (v: number) => String(Math.round(10 ** v)),
      yformat: (v: number) => String(Number((10 ** v).toPrecision(1))),
    } as never);
    const xs = SIZES.map(lg);
    ax.line(xs, SIZES.map((n) => lg(TIMES[n].cpu)), { color: INK.orange, width: 2.5 });
    ax.line(xs, SIZES.map((n) => lg(sync ? TIMES[n].gpu : TIMES[n].lie)), { color: sync ? INK.cyan : INK.red, width: 2.5, dash: sync ? undefined : [5, 4] });
    ax.scatter([lg(size), lg(size)], [lg(cpu), lg(said)], { color: INK.white, r: 5 });
  }
}

/** 真的把兩個亂數矩陣乘起來，畫面上那一角的顏色就是它 */
export function corner(): Float64Array {
  const rng = manualSeed(0);
  const [a, b] = [rng.randn(N, N).data, rng.randn(N, N).data];
  const c = new Float64Array(N * N);
  for (let r = 0; r < N; r++) for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) c[r * N + k] += (a[r * N + i] * b[i * N + k]) / N ** 0.5;
  return c.map((v) => clamp(v / 2, -1, 1));
}

export default defineCell({
  ask: 'GPU 一定比較快嗎？',
  invite: '把 `4000` 往左拖到底，兩邊再比一次。',
  code: `
    def bench(dev, size=[[size]]):
        a = torch.randn(size, size, device=dev)
        b = torch.randn(size, size, device=[[where]])
        t = time.perf_counter()
        c = a @ b
        [[sync|if dev == "mps": torch.mps.synchronize()]]  # 等 GPU 真的算完
        return time.perf_counter() - t

    print(bench("cpu"), bench("mps"))
  `,
  params: {
    size: num(4000, { values: SIZES, label: '矩陣的邊長', digits: 0 }),
    where: pick('dev', ['dev', '"cpu"'], { label: '第二個矩陣放在哪個裝置' }),
    sync: snip(true, { label: '等 GPU 算完再按碼表' }),
  },
  height: 320,
  demo: [{ set: 'size', to: 64, ms: 900, hold: 2600 }],
  note: '時間是在一台 Apple M5 的 Mac 上先量好的，每種大小重複很多次取最短的一次；畫面放慢了。換一台電腦數字會變，兩條線交叉這件事不會。',
  leaves: '算力夠了，資料卻只有幾張。沒有幾萬張圖，還教得動嗎？',

  run(out) {
    const c = corner();
    let t = finish(out.values.size);
    let speed = 0;
    const stage = out.canvas({ height: (w) => (w >= 600 ? [264, 320] : [250, 290]), label: 'CPU 和 GPU 同時算一個矩陣' }, (ctx, w, h) =>
      draw(ctx, w, h, { size: out.values.size, sync: out.values.sync, t, c }),
    );
    let loud = false;
    let marks: { at: number; ring(): void }[] = [];
    out.loop((dt) => {
      if (speed === 0) return false;
      const before = t;
      t = Math.min(t + dt * speed, finish(out.values.size));
      if (loud) for (const m of marks) if (before < m.at && t >= m.at) m.ring();
      if (t >= finish(out.values.size)) speed = 0;
    });

    return ({ size, sync, where }) => {
      if (where !== 'dev') {
        throw new PyError(
          'RuntimeError',
          "Tensor for argument #2 'mat2' is on CPU, but expected it to be on GPU (while checking arguments for mm)",
          'c = a @ b',
          'CPU 那次沒事，GPU 那次就壞了：兩個矩陣要在同一個裝置上才能乘。',
        );
      }
      const { cpu, gpu, lie } = TIMES[size];
      const total = finish(size);
      t = out.reduced || out.thumb ? total : 0;
      speed = out.reduced || out.thumb ? 0 : total / SHOW;
      marks = [
        { at: cpu, ring: () => sound.pluck({ freq: 330, gain: 0.22, id: 'cpu' }) },
        { at: sync ? gpu : lie, ring: () => sound.pluck({ freq: 660, gain: 0.22, id: 'gpu' }) },
      ];
      loud = !out.thumb;
      stage.label = `${size}×${size}：CPU ${ms(cpu)} 毫秒，GPU ${ms(gpu)} 毫秒`;
      const times = (a: number, b: number) => (a / b >= 10 ? (a / b).toFixed(0) : (a / b).toFixed(1));
      if (!sync) out.say(`碼表說 GPU 只要 ${ms(lie)} 毫秒。它只是把工作丟過去，根本還沒算完。`);
      else if (cpu < gpu) out.say(`${size}×${size} 太小了，GPU 還在準備，CPU 已經算完，快 ${times(gpu, cpu)} 倍。`);
      else out.say(`${size}×${size}，GPU 快 ${times(cpu, gpu)} 倍。把數字往左拖，會翻盤。`);
    };
  },
});
