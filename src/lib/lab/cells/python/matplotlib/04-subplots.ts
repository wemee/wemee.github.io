import { clamp, damp, sound } from '@/lib/kit';
import { TAB } from '@/lib/lab/colors';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { flag, text } from '@/lib/lab/live/params';
import { frame, grip, isHome, marks, pad, peek, polyline, sheet, thumbTall, untouched, type Mark } from '@/lib/lab/mpl';
import { linspace, MONO, type Box, type Ctx } from '@/lib/lab/plot';

export const ROWS = 2;
export const COLS = 3;

/** 佔哪幾列哪幾欄，頭尾都算 */
export interface Span {
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

class SliceError extends Error {
  constructor(
    readonly type: string,
    message: string,
    readonly say: string,
  ) {
    super(message);
  }
}

/** 一個軸上的索引或切片，照 Python 的規則：負數從後面數，冒號兩邊可以不寫 */
function axis(src: string, size: number, which: number | null): [number, number] {
  const one = /^\s*(-?\d+)\s*$/.exec(src);
  if (one) {
    const k = Number(one[1]);
    const at = k < 0 ? k + size : k;
    if (at < 0 || at >= size) {
      const what = which === null ? 'GridSpec' : `axis ${which}`;
      throw new SliceError('IndexError', `index ${k} is out of bounds for ${what} with size ${size}`, which === null ? `只有 ${size} 格，從 0 數到 ${size - 1}。` : `${which ? '欄' : '列'}只有 ${size} 個，從 0 數到 ${size - 1}。`);
    }
    return [at, at];
  }
  const cut = /^\s*(-?\d+)?\s*:\s*(-?\d+)?\s*(?::\s*(1)?\s*)?$/.exec(src);
  if (!cut) throw new SliceError('SyntaxError', 'invalid syntax', '中括號裡放「列, 欄」。冒號就是到底，例如 `0, :`。');
  const edge = (s: string | undefined, or: number) => (s === undefined ? or : clamp(Number(s) < 0 ? Number(s) + size : Number(s), 0, size));
  const [from, to] = [edge(cut[1], 0), edge(cut[2], size)];
  if (to <= from) throw new SliceError('IndexError', 'GridSpec slice would result in no space allocated for subplot', '這樣切是空的。尾巴那個數字不算進去，`0:1` 只有第 0 個。');
  return [from, to - 1];
}

/** gs[…] 裡的字 → 佔哪幾格。錯的時候丟跟 matplotlib 一樣的錯 */
export function parse(src: string): Span {
  if (!src.trim()) throw new SliceError('SyntaxError', 'invalid syntax', '中括號裡放「列, 欄」，例如 `0, :`。');
  const parts = src.split(/[,，]/);
  if (parts.length === 1) {
    const [a, b] = axis(parts[0], ROWS * COLS, null);
    // 只給一個數字：照讀書的順序一格一格數
    return { r0: Math.floor(a / COLS), r1: Math.floor(b / COLS), c0: a % COLS, c1: b % COLS };
  }
  if (parts.length > 2 || !parts[1].trim()) throw new SliceError('ValueError', 'Unrecognized subplot spec', '要剛好兩個：先列、後欄，中間一個逗號。');
  const [r0, r1] = axis(parts[0], ROWS, 0);
  const [c0, c1] = axis(parts[1], COLS, 1);
  return { r0, r1, c0, c1 };
}

/** 有沒有哪張圖的正上方也是圖。間距不夠的時候，標題就會壓到它的刻度 */
export const stacked = (spans: Span[]) => spans.some((low) => spans.some((up) => up.r1 < low.r0 && up.c0 <= low.c1 && up.c1 >= low.c0));

const slice = (a: number, b: number, size: number) => (a === b ? String(a) : `${a || ''}:${b === size - 1 ? '' : b + 1}`);
/** 佔哪幾格 → 人會怎麼寫 */
export const write = (s: Span) => `${slice(s.r0, s.r1, ROWS)}, ${slice(s.c0, s.c1, COLS)}`;

const words = (a: number, b: number, size: number, name: string) => {
  if (a === 0 && b === size - 1) return `全部的${name}`;
  if (a === b) return `第 ${a} ${name}`;
  return b === size - 1 ? `第 ${a} ${name}到底` : `前 ${b + 1} ${name}`;
};

const cover = (spans: Span[]) => {
  const grid = Array.from({ length: ROWS * COLS }, () => 0);
  for (const s of spans) for (let r = s.r0; r <= s.r1; r++) for (let c = s.c0; c <= s.c1; c++) grid[r * COLS + c]++;
  return { empty: grid.filter((n) => !n).length, clash: grid.some((n) => n > 1) };
};
export { cover };

/**
 * 每一欄、每一列的框在紙上從哪到哪（px）。
 * tidy：constrained_layout 量過字多寬，剛好讓開；不然就是 rcParams 那組固定比例，不管字放不放得下。
 */
export function tracks(w: number, h: number, s: number, tidy: boolean) {
  const make = (from: number, to: number, n: number, gap: number) => {
    const size = (to - from - gap * (n - 1)) / n;
    return Array.from({ length: n }, (_, i) => [from + i * (size + gap), from + i * (size + gap) + size] as [number, number]);
  };
  if (tidy) return { cols: make(s * 2.9, w - s * 1.3, COLS, s * 3.5), rows: make(s * 2.1, h - s * 2.1, ROWS, s * 3.9) };
  const cw = (0.775 * w) / (COLS + 0.2 * (COLS - 1));
  const rh = (0.77 * h) / (ROWS + 0.2 * (ROWS - 1));
  return { cols: make(0.125 * w, 0.9 * w, COLS, cw * 0.2), rows: make(0.12 * h, 0.89 * h, ROWS, rh * 0.2) };
}

const boxOf = (s: Span, t: ReturnType<typeof tracks>): Box => {
  const [x, y] = [t.cols[s.c0][0], t.rows[s.r0][0]];
  return [x, y, t.cols[s.c1][1] - x, t.rows[s.r1][1] - y];
};

const XS = linspace(0, 10, 200);
const SIN = XS.map(Math.sin);
/** np.histogram(np.sin(x), bins=15) */
export const HIST = (() => {
  const [lo, hi] = [Math.min(...SIN), Math.max(...SIN)];
  const counts = new Array<number>(15).fill(0);
  for (const v of SIN) counts[Math.min(14, Math.floor(((v - lo) / (hi - lo)) * 15))]++;
  return { lo, hi, counts };
})();
const NAMES = ['line', 'scatter', 'hist'];
const MARKS: Mark[] = [[-1, '−1'], [0, '0'], [1, '1']];

export interface View {
  boxes: Box[];
  s: number;
  /** 手正抓著哪一張 */
  held: number | null;
  /** 沒人碰的時候，hist 自己往右伸多少 px 又縮回去 */
  tug: number;
}

export const size = (w: number, thumb = false) => (thumb ? 18 : w < 640 ? 11.5 : 13);

export function draw(ctx: Ctx, w: number, h: number, v: View, thumb = false) {
  const { s } = v;
  sheet(ctx, [0, 0, w, h]);
  const boxes = v.boxes.map((b, i): Box => (i === 2 ? [b[0], b[1], b[2] + v.tug, b[3]] : b));
  boxes.forEach((box, i) => {
    const roomy = Math.max(2, Math.floor(box[3] / (s * 2.6)));
    const across = Math.max(2, Math.floor(box[2] / (s * 3.4)));
    const x = i === 2 ? pad(HIST.lo, HIST.hi) : pad(0, 10);
    const y: [number, number] = i === 2 ? [0, Math.max(...HIST.counts) * 1.05] : pad(-1, 1);
    // 後畫的蓋在先畫的上面：Axes 自己有一層白底
    const ax = frame(ctx, { box, x, y, xticks: marks(...x, Math.min(5, across)), yticks: i === 2 ? marks(...y, Math.min(5, roomy)) : MARKS, title: NAMES[i], size: s, face: '#fff' });
    ax.clip(() => {
      if (i === 0) polyline(ctx, XS.map(ax.px), SIN.map(ax.py), { color: TAB[0], width: s * 0.17 });
      else if (i === 1) {
        ctx.fillStyle = TAB[2];
        ctx.beginPath();
        XS.forEach((t, k) => {
          ctx.moveTo(ax.px(t) + s * 0.15, ax.py(SIN[k]));
          ctx.arc(ax.px(t), ax.py(SIN[k]), s * 0.15, 0, 7);
        });
        ctx.fill();
      } else {
        ctx.fillStyle = TAB[1];
        const bin = (HIST.hi - HIST.lo) / 15;
        HIST.counts.forEach((n, k) => ctx.fillRect(ax.px(HIST.lo + k * bin), ax.py(n), ax.px(bin) - ax.px(0) + 0.5, ax.py(0) - ax.py(n)));
      }
    });
    ax.edge();
    if (v.held === i) {
      ctx.strokeStyle = '#0b7a72';
      ctx.lineWidth = 3;
      ctx.strokeRect(...ax.box);
    }
  });
  if (!thumb) boxes.forEach((box) => corner(ctx, box));
}

/** 右下角的把手：拉它就是改切片的尾巴 */
function corner(ctx: Ctx, [x, y, w, h]: Box) {
  const [cx, cy] = [x + w + 4, y + h + 4];
  grip(ctx, () => {
    ctx.moveTo(cx, cy - 19);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx - 19, cy);
    ctx.closePath();
  });
}

/** 拖的時候在圖中間寫出它現在的切片 */
export function tag(ctx: Ctx, [x, y, w, h]: Box, label: string) {
  ctx.font = `700 16px ${MONO}`;
  const tw = ctx.measureText(label).width + 20;
  ctx.fillStyle = '#0b7a72';
  ctx.fillRect(x + w / 2 - tw / 2, y + h / 2 - 15, tw, 30);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
}

const KEYS = ['top', 'bl', 'br'] as const;

const def = defineCell({
  ask: '右下角空了一格，怎麼補滿？',
  invite: '抓住 hist 右下角的黃色把手，把它拉寬一格。',
  code: `
    fig = plt.figure(figsize=(8, 6), constrained_layout=[[tidy]])
    gs = fig.add_gridspec(2, 3)  # 想像成 2 列 3 欄的格子

    ax_top = fig.add_subplot(gs[[[top]]])
    ax_top.set_title("line")
    ax_bl = fig.add_subplot(gs[[[bl]]])
    ax_bl.set_title("scatter")
    ax_br = fig.add_subplot(gs[[[br]]])
    ax_br.set_title("hist")
    plt.show()
  `,
  params: {
    tidy: flag(true, { label: 'constrained_layout：自動排好間距' }),
    top: text('0, :', { label: '折線圖佔哪幾格，先列後欄', max: 9 }),
    bl: text('1, 0', { label: '散佈圖佔哪幾格，先列後欄', max: 9 }),
    br: text('1, 1', { label: '直方圖佔哪幾格，先列後欄', max: 9 }),
  },
  height: 330,
  // 只指給你看哪個字管 hist，值一個都不動：三張圖搬了家，那個洞就不是原來的洞。hist 會自己往右伸（loop 裡）
  demo: [{ set: 'br', to: '1, 1', hold: 1300 }],
  note: '抓圖的中間是搬家，抓黃色的角是改大小；gs 裡的字也可以直接打。constrained_layout 真的會量每個字多寬再算，這裡用差不多的邊距代替。紙本來是 8×6 英吋，壓扁了才放得進來。',
  leaves: '版面排好了。可是第一張圖裡的線，前面那段怎麼看都是平的？',

  run(out) {
    const read = () => KEYS.map((k) => parse(out.values[k]));
    // 目錄縮圖沒有人會接手，就真的補滿給他看
    if (out.thumb) def.demo = [{ set: 'br', to: '1, 1:', hold: 2000 }];
    const home = { ...out.values };
    let spans = read();
    const view: View = { boxes: [], s: size(760, out.thumb), held: null, tug: 0 };
    let moved = -1;
    let waited = 0;
    const place = (w: number, h: number) => {
      const t = tracks(w, h, view.s, out.values.tidy);
      return spans.map((s) => boxOf(s, t));
    };
    let last = '';
    const stage = out.canvas({ height: (w) => (out.thumb ? thumbTall(out.el) : w < 640 ? [225, 310] : [255, 350]), label: '三張圖的版面' }, (ctx, w, h) => {
      view.s = size(w, out.thumb);
      // 換了尺寸就直接到位，不要從舊的地方滑過來
      if (last !== `${w}×${h}`) view.boxes = place(w, h);
      last = `${w}×${h}`;
      draw(ctx, w, h, view, out.thumb);
      if (view.held !== null) tag(ctx, view.boxes[view.held], `gs[${out.values[KEYS[view.held]]}]`);
    });
    out.loop((dt) => {
      const alone = untouched(out);
      if (alone) view.tug = 26 * peek((waited += dt));
      else view.tug = view.tug < 0.3 ? 0 : damp(view.tug, 0, 16, dt);
      let gap = view.tug;
      place(stage.width, stage.height).forEach((to, i) => {
        view.boxes[i] ??= [...to];
        to.forEach((v, k) => {
          view.boxes[i][k] = damp(view.boxes[i][k], v, out.reduced ? 1e3 : 16, dt);
          gap = Math.max(gap, Math.abs(view.boxes[i][k] - v));
        });
      });
      if (gap < 0.2 && !alone) return false;
    });

    const near = (list: [number, number][], p: number) => {
      let best = 0;
      list.forEach(([a, b], i) => Math.abs((a + b) / 2 - p) < Math.abs((list[best][0] + list[best][1]) / 2 - p) && (best = i));
      return best;
    };
    /** 抓到哪一張：先看角，再看身體；疊在一起時上面那張優先 */
    const find = (p: { x: number; y: number }, touch: boolean) => {
      for (let i = 2; i >= 0; i--) {
        const [x, y, w, h] = view.boxes[i];
        const over = p.x - (x + w - 4);
        // hist 正在往右伸的時候，伸出去的和原來的位置都算抓到
        const dx = i === 2 ? over - clamp(over, 0, view.tug) : over;
        if (Math.hypot(dx, p.y - (y + h - 4)) < (touch ? 30 : 22)) return { i, corner: true };
      }
      for (let i = 2; i >= 0; i--) {
        const [x, y, w, h] = view.boxes[i];
        if (p.x > x && p.x < x + w && p.y > y - 16 && p.y < y + h) return { i, corner: false };
      }
      return null;
    };
    let grab: { i: number; corner: boolean; from: Span; r: number; c: number } | null = null;
    stage.drag({
      start: (p) => {
        const hit = find(p, p.event.pointerType !== 'mouse');
        if (!hit) return false;
        const t = tracks(stage.width, stage.height, view.s, out.values.tidy);
        grab = { ...hit, from: spans[hit.i], r: near(t.rows, p.y), c: near(t.cols, p.x) };
        view.held = hit.i;
        return true;
      },
      move: (p) => {
        if (!grab) return;
        const t = tracks(stage.width, stage.height, view.s, out.values.tidy);
        const [r, c] = [near(t.rows, p.y), near(t.cols, p.x)];
        const { from } = grab;
        let to: Span;
        if (grab.corner) to = { ...from, r1: Math.max(from.r0, r), c1: Math.max(from.c0, c) };
        else {
          const dr = clamp(r - grab.r, -from.r0, ROWS - 1 - from.r1);
          const dc = clamp(c - grab.c, -from.c0, COLS - 1 - from.c1);
          to = { r0: from.r0 + dr, r1: from.r1 + dr, c0: from.c0 + dc, c1: from.c1 + dc };
        }
        const src = write(to);
        if (src === out.values[KEYS[grab.i]]) return;
        out.set(KEYS[grab.i], src);
        sound.click({ gain: 0.12 });
      },
      end: () => {
        grab = null;
        view.held = null;
      },
    });
    stage.hover((p) => {
      if (view.held !== null) return;
      const hit = p && find(p, false);
      stage.canvas.style.cursor = !hit ? '' : hit.corner ? 'nwse-resize' : 'move';
      out.light(hit ? KEYS[hit.i] : null);
    });

    return (v, changed) => {
      try {
        spans = read();
      } catch (e) {
        if (!(e instanceof SliceError)) throw e;
        const bad = KEYS.find((k) => {
          try {
            return void parse(v[k]);
          } catch {
            return true;
          }
        })!;
        throw new PyError(e.type, e.message, `ax_${bad} = `, e.say);
      }
      const { empty, clash } = cover(spans);
      const touched = KEYS.findIndex((k) => changed.includes(k));
      if (touched >= 0) moved = touched;
      stage.label = `2 列 3 欄的紙：折線圖佔 gs[${v.top}]，散佈圖佔 gs[${v.bl}]，直方圖佔 gs[${v.br}]，空著 ${empty} 格`;
      if (changed.length === 1 && changed[0] === 'tidy') {
        if (v.tidy) out.say('它量過每個標題和刻度有多大，才決定框要退多少。');
        else out.say(stacked(spans) ? '標題壓到上一排的刻度了。matplotlib 預設只管比例，不管字放不放得下。' : '間距變回固定的比例。現在剛好沒撞到，換一種排法就難說了。');
      } else if (isHome(v, home)) out.say(null);
      else if (clash) out.say('兩張疊在一起了。GridSpec 只管位置，不會攔你，後畫的蓋住先畫的。');
      else if (moved >= 0) {
        const s = spans[moved];
        const says = `\`gs[${v[KEYS[moved]]}]\`：${words(s.r0, s.r1, ROWS, '列')}、${words(s.c0, s.c1, COLS, '欄')}`;
        out.say(empty ? `${says}。還空 ${empty} 格。` : `${says}。六格剛好鋪滿。`);
      } else out.say(null);
    };
  },
});
export default def;
