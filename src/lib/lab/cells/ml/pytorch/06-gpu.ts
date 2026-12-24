import { clamp, sound } from '@/lib/kit';
import { INK, rampRGB } from '@/lib/lab/colors';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { num, pick, snip } from '@/lib/lab/live/params';
import { axes, bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { giveBack } from '@/lib/lab/pytorch/handoff';
import { manualSeed } from '@/lib/lab/torch';

/**
 * 兩個 size×size 的矩陣相乘要多久（毫秒）：06-gpu.ipynb 在一台 M1 的 Mac 上印出來的那張表，原封不動抄過來（pytorch.test.ts 會比對）。
 * lie：不等 GPU 算完就按停，碼表上看到的數字。
 */
export const TIMES: Record<number, { cpu: number; gpu: number; lie: number }> = {
  64: { cpu: 0.002, gpu: 0.188, lie: 0.041 },
  128: { cpu: 0.006, gpu: 0.216, lie: 0.043 },
  256: { cpu: 0.031, gpu: 0.241, lie: 0.042 },
  512: { cpu: 0.231, gpu: 0.501, lie: 0.05 },
  1024: { cpu: 5.125, gpu: 2.353, lie: 0.177 },
  2048: { cpu: 36.832, gpu: 12.797, lie: 0.248 },
  4000: { cpu: 192.346, gpu: 95.631, lie: 0.218 },
};
const SIZES = Object.keys(TIMES).map(Number);
const N = 30;

export const ms = (t: number) => (t >= 100 ? t.toFixed(0) : t >= 10 ? t.toFixed(1) : t >= 1 ? t.toFixed(2) : t.toFixed(3));

/** 快幾倍。差很多的時候，小的那個只剩一位有效數字，就只說大概 */
const times = (a: number, b: number) => (a / b >= 10 ? `約 ${Math.round(a / b / 10) * 10}` : ` ${(a / b).toFixed(1)}`);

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

/**
 * 慢動作：跑到第幾毫秒，在畫面上演幾秒。
 * 拿掉 synchronize() 的重點是「碼表停了、矩陣還空著」，所以那一段自己占三秒，CPU 剩下的快轉帶過。
 */
export function paceOf(size: number, sync: boolean): [until: number, seconds: number][] {
  const { cpu, gpu, lie } = TIMES[size];
  if (sync) return [[finish(size), 2.8]];
  return [[lie, 0.6], [gpu, 3.2], ...(cpu > gpu ? [[cpu, 0.8] as [number, number]] : [])];
}

export function draw(ctx: Ctx, w: number, h: number, { size, sync, t, c }: View) {
  const wide = w >= 600;
  const { cpu, gpu, lie } = TIMES[size];
  const gap = wide ? 26 : 14;
  const side = wide ? Math.min(h - 90, w * 0.27, 246) : Math.min(h - 112, (w - gap) / 2, 168);
  const colW = wide ? side : (w - gap) / 2;
  const said = sync ? gpu : lie;

  interface Lane {
    x: number;
    name: string;
    color: string;
    ramp: 'ember' | 'tide';
    done: number;
    /** 碼表停在幾毫秒 */
    stop: number;
    /** 碼表底下那一行 */
    below: [text: string, color: string] | null;
    order: (r: number, k: number) => number;
  }
  const lane = ({ x, name, color, ramp, done, stop, below, order }: Lane) => {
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
    // 碼表停了可是還沒算完，那個數字就是假的，畫成紅的
    const early = stop < gpu && ramp === 'tide' && !sync;
    ctx.font = `700 ${wide ? 26 : 22}px ${MONO}`;
    ctx.fillStyle = t < stop ? INK.dim : early ? INK.red : INK.white;
    const by = y + side + (wide ? 34 : 28);
    const clock = ms(Math.min(t, stop));
    ctx.fillText(clock, x, by);
    const nw = ctx.measureText(clock).width;
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(early && t >= stop ? ' ms（碼表）' : ' ms', x + nw + 2, by);
    if (!below) return;
    ctx.font = `700 ${wide ? 16 : 14}px ${SANS}`;
    ctx.fillStyle = below[1];
    ctx.fillText(below[0], x, by + (wide ? 24 : 21));
  };

  // CPU：幾個核心分頭算，各從左填到右
  const over = t >= finish(size);
  const win: Lane['below'] = over && gpu < cpu ? [`快${times(cpu, gpu)} 倍`, INK.cyan] : null;
  lane({
    x: 0,
    name: 'CPU',
    color: INK.orange,
    ramp: 'ember',
    done: cpuDone(t, size),
    stop: cpu,
    below: sync && over && cpu < gpu ? [`快${times(gpu, cpu)} 倍`, INK.orange] : null,
    order: (r, k) => ((r % 3) * N + k) / (3 * N),
  });
  lane({
    x: colW + gap,
    name: 'GPU',
    color: INK.cyan,
    ramp: 'tide',
    done: gpuDone(t, size),
    stop: said,
    below: sync ? win : t < lie ? null : t < gpu ? ['碼表停了，還在算', INK.red] : [`真的算完 ${ms(gpu)} ms`, INK.white],
    order: (r, k) => ((r * 389 + k * 211 + r * k * 7) % 997) / 997,
  });

  if (!wide) {
    // 手機放不下曲線，換成一排大小：這個大小誰贏，就是誰的顏色
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const y = 24 + side + 74;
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
      // 最後一個刻度 4000 幾乎貼著右緣，字有一半會伸出去
      box: [left, 0, w - left - 12, h],
      x: [lg(56), lg(4600)],
      y: [-2.9, 2.6],
      xticks: [64, 256, 1024, 4000].map(lg),
      yticks: [-2, -1, 0, 1, 2],
      xlabel: 'size',
      ylabel: 'ms',
      xformat: (v: number) => String(Math.round(10 ** v)),
      yformat: (v: number) => String(Number((10 ** v).toPrecision(1))),
    } as never);
    const xs = SIZES.map(lg);
    const curve = (key: 'cpu' | 'gpu' | 'lie', color: string, dash?: number[]) =>
      ax.line(xs, SIZES.map((n) => lg(TIMES[n][key])), { color, width: 2.5, dash });
    curve('cpu', INK.orange);
    curve('gpu', INK.cyan);
    if (!sync) {
      // 碼表說的那條，和真的那條差多遠
      curve('lie', INK.red, [5, 4]);
      ax.line([lg(size), lg(size)], [lg(lie), lg(gpu)], { color: INK.white, width: 1.5, dash: [2, 3] });
      ax.scatter([lg(size)], [lg(lie)], { color: INK.red, r: 5 });
    }
    ax.scatter([lg(size), lg(size)], [lg(cpu), lg(gpu)], { color: INK.white, r: 5 });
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
  note: '時間是 notebook 在一台 M1 的 Mac 上印出來的，畫面放慢了。換一台電腦數字會變，兩條線交叉這件事不會。',
  leaves: '算力夠了，資料卻只有幾張。沒有幾萬張圖，還教得動嗎？',

  run(out) {
    giveBack(out);
    const c = corner();
    let t = finish(out.values.size);
    let legs: ReturnType<typeof paceOf> = [];
    const stage = out.canvas({ height: (w) => (w >= 600 ? [264, 320] : [250, 290]), label: 'CPU 和 GPU 同時算一個矩陣' }, (ctx, w, h) =>
      draw(ctx, w, h, { size: out.values.size, sync: out.values.sync, t, c }),
    );
    /** 這一段慢動作從第幾毫秒開始 */
    let from = 0;
    let loud = false;
    let marks: { at: number; ring(): void }[] = [];
    out.loop((dt) => {
      if (!legs.length) return false;
      const before = t;
      const [until, seconds] = legs[0];
      t = Math.min(until, t + (dt * (until - from)) / seconds);
      if (loud) for (const m of marks) if (before < m.at && t >= m.at) m.ring();
      if (t >= until) [from] = legs.shift()!;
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
      const still = out.reduced || out.thumb;
      t = still ? finish(size) : 0;
      from = 0;
      legs = still ? [] : paceOf(size, sync);
      marks = [
        { at: cpu, ring: () => sound.pluck(330, { gain: 0.22, id: 'cpu' }) },
        { at: sync ? gpu : lie, ring: () => sound.pluck(660, { gain: 0.22, id: 'gpu' }) },
      ];
      loud = !out.thumb;
      stage.label = `${size}×${size}：CPU ${ms(cpu)} 毫秒，GPU ${ms(gpu)} 毫秒`;
      if (!sync) out.say(`碼表停在 ${ms(lie)} 毫秒，真的算完要 ${ms(gpu)} 毫秒。它只量到「把工作丟過去」。`);
      else if (cpu < gpu) out.say(`${size}×${size} 太小了，GPU 還在準備，CPU 已經算完，快${times(gpu, cpu)} 倍。`);
      else out.say(`${size}×${size}，GPU 快${times(cpu, gpu)} 倍。把數字往左拖，會翻盤。`);
    };
  },
});
