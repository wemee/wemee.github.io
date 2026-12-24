import { INK, TAB } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { frame, sheet, type Mark } from '@/lib/lab/mpl';
import { linspace, MONO, type Ctx } from '@/lib/lab/plot';

const N = 300;
const T = linspace(0, 2 * Math.PI, N);
/** 線最多畫到第幾點：range(1, len(t)) 的最後一個 */
const LAST = N - 1;

export const curve = (a: number) => ({ xs: T.map((t) => Math.sin(a * t)), ys: T.map((t) => Math.sin(2 * t)) });
/** range(1, len(t), step) */
export const frames = (step: number) => Array.from({ length: Math.ceil((N - 1) / step) }, (_, k) => 1 + k * step);

export interface View {
  a: number;
  i: number;
  step: number;
  /** 沒有變數抓著動畫，被 Python 收走了 */
  gone: boolean;
}

const MARKS: Mark[] = [[-1, '−1'], [0, '0'], [1, '1']];

/** 全部的畫格排成幾欄幾列：剛好鋪滿，格子越接近正方形越好 */
export function grid(n: number, w: number, h: number) {
  let best = { cols: 1, rows: n, cw: w, ch: h / n, off: Infinity };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const [cw, ch] = [w / cols, h / rows];
    // 空著的格子也算缺點，不然尾巴會缺一大塊
    const off = Math.abs(Math.log(cw / ch)) + ((cols * rows - n) / (cols * rows)) * 0.8;
    if (off < best.off) best = { cols, rows, cw, ch, off };
  }
  return best;
}
const gapOf = (cw: number, ch: number) => (Math.min(cw, ch) > 40 ? 6 : Math.min(cw, ch) > 20 ? 3 : 1.5);

export function layout(w: number, h: number, step: number) {
  const narrow = w < 560;
  const gap = narrow ? 12 : 24;
  const big = narrow ? Math.min(h, w * 0.6) : Math.min(h, w * 0.46);
  const x = big + gap;
  const n = frames(step).length;
  const { cols, rows, cw, ch } = grid(n, w - x, big);
  // 最右和最下面那排不留縫，跟大圖切齊
  const seam = gapOf(cw, ch);
  return { big, x, cols, rows, n, cw: cw + seam / cols, ch: ch + seam / rows, seam };
}
/** 紙上的這一點是第幾格畫格 */
export function pickFrame(p: { x: number; y: number }, w: number, h: number, step: number): number | null {
  const { x, cw, ch, cols, rows, n } = layout(w, h, step);
  if (p.x < x - 6) return null;
  const c = Math.max(0, Math.min(cols - 1, Math.floor((p.x - x) / cw)));
  const r = Math.max(0, Math.min(rows - 1, Math.floor(p.y / ch)));
  return Math.min(n - 1, r * cols + c);
}

/** 每一張畫格的小圖。只跟曲線和張數有關，畫一次就留著 */
export function contact(ctx: Ctx, w: number, h: number, a: number, step: number) {
  const { x, cw, ch, cols, seam } = layout(w, h, step);
  const { xs, ys } = curve(a);
  const [sw, sh] = [cw - seam, ch - seam];
  const size = Math.min(sw, sh);
  frames(step).forEach((i, k) => {
    const [px, py] = [x + (k % cols) * cw, Math.floor(k / cols) * ch];
    ctx.fillStyle = '#fff';
    ctx.fillRect(px, py, sw, sh);
    ctx.strokeStyle = TAB[3];
    ctx.lineWidth = Math.max(0.7, size / 34);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    // 小圖不必 300 個點都連
    const skip = size < 30 ? 6 : size < 60 ? 3 : 1;
    for (let j = 0; j < i; j += skip) ctx.lineTo(px + sw * (0.5 + xs[j] * 0.4), py + sh * (0.5 - ys[j] * 0.4));
    ctx.lineTo(px + sw * (0.5 + xs[i - 1] * 0.4), py + sh * (0.5 - ys[i - 1] * 0.4));
    ctx.stroke();
  });
}

export function draw(ctx: Ctx, w: number, h: number, v: View, strip: (ctx: Ctx) => void) {
  const { big, x, cw, ch, cols, rows, seam } = layout(w, h, v.step);
  const s = big < 250 ? 11.5 : 13;
  const { xs, ys } = curve(v.a);
  sheet(ctx, [0, 0, big, big]);
  const ax = frame(ctx, { box: [s * 2.6, s * 1.1, big - s * 3.7, big - s * 3.1], x: [-1.2, 1.2], y: [-1.2, 1.2], xticks: MARKS, yticks: MARKS, size: s });
  if (!v.gone) {
    const i = Math.max(1, Math.min(LAST, v.i));
    ctx.strokeStyle = TAB[3];
    ctx.lineWidth = Math.max(2, big / 130);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    for (let j = 0; j < i; j++) ctx.lineTo(ax.px(xs[j]), ax.py(ys[j]));
    ctx.stroke();
    ctx.fillStyle = TAB[3];
    ctx.beginPath();
    ctx.arc(ax.px(xs[i - 1]), ax.py(ys[i - 1]), Math.max(4, big / 58), 0, 7);
    ctx.fill();
  }
  ax.edge();
  if (v.gone) return;

  strip(ctx);
  // 播過的亮著，還沒播的壓暗
  const k = Math.floor((v.i - 1) / v.step);
  const [c, r] = [k % cols, Math.floor(k / cols)];
  ctx.fillStyle = 'rgb(0 43 54 / 0.62)';
  ctx.fillRect(x + (c + 1) * cw, r * ch, (cols - c - 1) * cw, ch);
  ctx.fillRect(x, (r + 1) * ch, cols * cw, (rows - r - 1) * ch);
  // 正在播的這一張
  ctx.strokeStyle = INK.touch;
  const fat = Math.min(cw, ch) > 24 ? 4 : 3;
  ctx.lineWidth = fat;
  // 框畫在格子裡面，靠邊的格子才不會被畫布切掉
  ctx.strokeRect(x + c * cw + fat / 2, r * ch + fat / 2, cw - seam - fat, ch - seam - fat);
}

const STOPPED = '時間停了。動的只有這個數字，每一張都是拿它重新給一次資料。';

export default defineCell({
  ask: '動畫裡，到底是什麼在動？',
  invite: '`set_data` 那行有個數字一直在跑。抓住它，往回拖。',
  code: `
    t = np.linspace(0, 2 * np.pi, 300)
    xs, ys = np.sin([[a]] * t), np.sin(2 * t)
    line, = ax.plot([], [], color="tab:red", lw=2)  # 一開始是空的

    def update(i):
        line.set_data(xs[:[[i]]], ys[:[[i]]])
        return line,

    [[keep|ani = ]]FuncAnimation(fig, update, frames=range(1, len(t), [[step]]), interval=[[ms]])
    plt.show()
  `,
  params: {
    a: num(3, { min: 1, max: 9, label: '左右擺得多快' }),
    i: num(1, { min: 1, max: LAST, label: '現在畫到第幾點', show: String }),
    keep: snip(true, { label: '把動畫存進變數' }),
    step: num(4, { values: [1, 2, 4, 8, 15, 30, 50], label: '每張往前跳幾點' }),
    ms: num(40, { values: [20, 30, 40, 60, 80, 100, 150, 200, 300, 400, 600], label: '每張停多久，毫秒' }),
  },
  height: 330,
  // step 和 interval 在行尾，假游標往右拖會把頁面撐寬；a 在哪種寬度都靠左邊
  demo: [{ set: 'a', to: 5, ms: 900, hold: 1100 }, { set: 'a', to: 2, ms: 1100, hold: 1100 }],
  note: '程式碼裡的 i 換成了它當下的值，真的程式就寫 i。右邊是這支動畫的每一張，一張不少；notebook 裡是 range(1, len(t))，一次走一點，共 299 張。',
  leaves: '圖會動了。可是手上如果是五百筆訂單，要從哪裡畫起？',

  run(out) {
    const cell = out.el.closest('.cell');
    const slots = [...(cell?.querySelectorAll<HTMLElement>('[data-slot="i"]') ?? [])];
    // 數字的位數一直變，寬度先留好，後面的字才不會跟著抖
    for (const el of slots) el.style.minWidth = '3ch';
    const view: View = { a: out.values.a, i: 1, step: out.values.step, gone: false };
    let clock = 0;
    /** 有人動過 i 之後先停一下，讓他看清楚 */
    let rest = 0;
    let paused = false;

    const cache = document.createElement('canvas');
    let made = '';
    const strip = (ctx: Ctx, w: number, h: number) => {
      const scale = Math.max(1, ctx.getTransform?.()?.a || 1);
      const key = [w, h, view.a, view.step, scale].join();
      if (made !== key) {
        made = key;
        cache.width = Math.ceil(w * scale);
        cache.height = Math.ceil(h * scale);
        const g = cache.getContext('2d')!;
        g.scale(scale, scale);
        contact(g, w, h, view.a, view.step);
      }
      ctx.drawImage(cache, 0, 0, w, h);
    };
    const tall = (w: number): [number, number] | number => (out.thumb ? 400 : w < 560 ? Math.round(w * 0.6) : [250, 350]);
    const stage = out.canvas({ height: tall, label: '一條正在被畫出來的曲線，和它的每一張畫格' }, (ctx, w, h) => {
      // 縮圖沒有程式碼可看，整張拉高一點就好
      draw(ctx, w, h, view, (g) => strip(g, w, h));
    });

    /** 每一幀把 i 印到程式碼上。不能用 out.set：那是「使用者改了值」，會出聲、會算一次執行 */
    const print = () => {
      const now = String(view.i);
      for (const el of slots) if (el.textContent !== now) el.textContent = now;
    };
    const show = (i: number) => {
      view.i = i;
      print();
    };
    /** 有人要碰程式碼了：值先對到眼前這一張，抓住數字才會從這裡接著拖 */
    const sync = () => {
      out.values.i = view.i;
      print();
    };
    const code = cell?.querySelector('.code');
    for (const type of ['pointerdown', 'keydown']) {
      const touched = (e: Event) => {
        const el = (e.target as Element).closest<HTMLElement>('[data-slot]');
        // 按在字外面一點點也算抓到，那時候 target 不是數字本身
        if (!el || slots.includes(el)) sync();
      };
      code?.addEventListener(type, touched, { capture: true, signal: out.signal });
    }
    const held = () => slots.some((el) => el.hasAttribute('data-held'));

    /** 從頭播。減少動態的話不播，直接停在最後一張 */
    const start = () => {
      clock = rest = 0;
      show(out.reduced ? frames(out.values.step).at(-1)! : 1);
    };
    start();
    out.loop((dt) => {
      if (view.gone || out.reduced) return false;
      // 抓住的那一下就說：剛好抓在第一張的話，往回拖是拖不動的
      if (held()) return out.say(STOPPED);
      if (paused) return;
      print();
      if (rest > 0) return void (rest -= dt);
      clock += dt * 1000;
      const { ms, step } = out.values;
      const n = Math.floor(clock / ms);
      if (!n) return;
      clock -= n * ms;
      const count = frames(step).length;
      const k = Math.floor((view.i - 1) / step);
      // 播完最後一張停一下再重來，不然看不到完整的曲線
      if (k + n >= count && k < count - 1) {
        show(1 + (count - 1) * step);
        rest = 0.7;
      } else show(1 + ((k + n) % count) * step);
    });

    const jump = (p: { x: number; y: number }) => {
      const k = pickFrame(p, stage.width, stage.height, out.values.step);
      if (k === null) return false;
      sync();
      out.set('i', 1 + k * out.values.step);
      return true;
    };
    let scrub = false;
    stage.drag({
      start: (p) => (scrub = !view.gone && pickFrame(p, stage.width, stage.height, out.values.step) !== null) && (paused = true) && jump(p),
      move: jump,
      end: () => (paused = scrub = false),
    });
    stage.hover((p) => {
      const on = !!p && !view.gone && pickFrame(p, stage.width, stage.height, out.values.step) !== null;
      stage.canvas.style.cursor = on ? 'pointer' : '';
      out.light(on ? 'i' : null);
    });

    return (v, changed) => {
      view.gone = !v.keep;
      view.a = v.a;
      view.step = v.step;
      const count = frames(v.step).length;
      const one = changed.length === 1 ? changed[0] : null;
      if (one === 'i') {
        view.i = v.i;
        rest = 0.9;
      } else if (changed.length > 1) {
        start(); // 復原
      }
      if (one === 'keep') start();
      if (one === 'a' || one === 'step') show(Math.min(view.i, 1 + (count - 1) * v.step));
      stage.label = view.gone ? '一張空的圖，動畫沒有開始' : `紅線正在畫出一條曲線，共 ${count} 張，每張 ${v.ms} 毫秒`;
      if (view.gone) out.say('不動了。沒有變數抓著這支動畫，Python 就把它當垃圾收走。點回來它才活著。');
      else if (one === 'i') out.say(STOPPED);
      else if (one === 'step') out.say(v.step === 1 ? '299 張，一次走一點。順，但是檔案也最大。' : `一次跳 ${v.step} 點，整支動畫剩 ${count} 張。${count <= 20 ? '再把 `interval` 拉長看看。' : ''}`);
      else if (one === 'ms') out.say(v.ms >= 150 ? `一秒 ${Number((1000 / v.ms).toFixed(1))} 張，看得出是一張一張翻的。` : `一秒 ${Math.round(1000 / v.ms)} 張，眼睛自己把它連起來了。`);
      else if (one === 'keep') out.say('又活了。記得把動畫存進變數，名字叫什麼都可以。');
      else if (one === 'a') out.say('換了一條曲線，`update` 一個字都不用改。');
      else out.say(null);
    };
  },
});
