import { damp } from '@/lib/kit';
import { INK, TAB } from '@/lib/lab/colors';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { num, pick, text } from '@/lib/lab/live/params';
import { axes, linspace, MONO, PAPER, type Box, type Ctx } from '@/lib/lab/plot';

const XS = linspace(0, 2 * Math.PI, 200);
const SIN = XS.map(Math.sin);

/** plt.subplots 預設的邊界與間距（rcParams 的 figure.subplot.*），單位是整張紙的比例 */
const SUB = { left: 0.125, right: 0.9, bottom: 0.11, top: 0.88, wspace: 0.2, hspace: 0.2 };

/** 第 k 格在紙上的位置（比例，y 由上往下），算法和 GridSpec.get_grid_positions 一樣 */
export function cellBox(rows: number, cols: number, k: number, sub = SUB): Box {
  const w = (sub.right - sub.left) / (cols + sub.wspace * (cols - 1));
  const h = (sub.top - sub.bottom) / (rows + sub.hspace * (rows - 1));
  const r = Math.floor(k / cols);
  const c = k % cols;
  return [sub.left + c * w * (1 + sub.wspace), 1 - sub.top + r * h * (1 + sub.hspace), w, h];
}

export interface View {
  /** 英吋，正在滑向目標 */
  fig: { w: number; h: number };
  /** 每一格現在的位置（比例） */
  boxes: Box[];
  plotAt: number;
  titleAt: number;
  title: string;
  /** 指著哪一格 */
  hot: number | null;
}

/** 紙在工作檯上的位置。scale 是一英吋幾 px */
export function paper(w: number, h: number, fig: { w: number; h: number }) {
  // 手機上 9 英吋就佔滿寬度，再寬就整張縮小，跟 notebook 在手機上一樣
  const scale = w >= 720 ? Math.min((w - 8) / 12, (h - 34) / 5) : Math.min((w - 8) / Math.max(9, fig.w), (h - 34) / 5);
  return { scale, x: 0, y: 0, w: fig.w * scale, h: fig.h * scale };
}

/** 字級照比例算在手機上會只剩 5px，所以有下限；字放大了，邊界也要跟著讓 */
export function layout(w: number, h: number, fig: { w: number; h: number }) {
  const p = paper(w, h, fig);
  const pt = Math.max(10, (10 * p.scale) / 72);
  const sub = { ...SUB, top: Math.min(SUB.top, 1 - (pt * 3.3) / p.h), bottom: Math.max(SUB.bottom, (pt * 2) / p.h), hspace: p.scale < 50 ? 0.34 : SUB.hspace };
  return { ...p, pt, sub };
}

/** 預設字型 DejaVu Sans 沒有中文，matplotlib 會印出豆腐。照樣重現 */
const NO_GLYPH = /[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef\u{1f000}-\u{1ffff}]/u;
function label(ctx: Ctx, s: string, cx: number, y: number, size: number) {
  const chars = [...s].map((c) => ({ c, bad: NO_GLYPH.test(c), w: NO_GLYPH.test(c) ? size * 0.6 : ctx.measureText(c).width }));
  let x = cx - chars.reduce((sum, c) => sum + c.w, 0) / 2;
  ctx.textAlign = 'left';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  for (const { c, bad, w } of chars) {
    if (bad) ctx.strokeRect(x + 1, y - size * 0.74, w - 2, size * 0.78);
    else ctx.fillText(c, x, y);
    x += w;
  }
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const p = layout(w, h, v.fig);
  const { pt } = p;
  ctx.fillStyle = '#fff';
  ctx.fillRect(p.x, p.y, p.w, p.h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  ctx.font = `${pt * 1.2}px ${PAPER}`;
  ctx.fillText(`One Figure, ${v.boxes.length} Axes`, p.x + p.w / 2, p.y + pt * 1.1);

  v.boxes.forEach(([bx, by, bw, bh], k) => {
    const x = Math.round(p.x + bx * p.w);
    const y = Math.round(p.y + by * p.h);
    const cw = Math.round(bw * p.w);
    const ch = Math.round(bh * p.h);
    if (v.hot === k) {
      ctx.fillStyle = '#dff1ef';
      ctx.fillRect(x, y, cw, ch);
    }
    const plotted = k === v.plotAt;
    // 刻度數字擠不下就不印；真的 matplotlib 會疊成一團，那是第 04 課的事
    const roomX = cw > pt * 7;
    const roomY = ch > pt * 4;
    frame(ctx, [x, y, cw, ch], pt, plotted ? [0, 2, 4, 6] : roomX && cw > pt * 11 ? [0, 0.5, 1] : [0, 1], plotted ? [-1, 0, 1] : [0, 1], plotted, roomX, roomY);
    if (plotted) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, cw, ch);
      ctx.clip();
      ctx.strokeStyle = TAB[0];
      ctx.lineWidth = Math.max(1.3, (1.5 * p.scale) / 72);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      XS.forEach((t, i) => ctx.lineTo(x + cw * (0.045 + 0.91 * (t / XS[199])), y + ch * (0.5 - 0.455 * SIN[i])));
      ctx.stroke();
      ctx.restore();
    }
    if (v.hot === k) {
      ctx.fillStyle = '#0b7a72';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.min(22, cw / 6)}px ${MONO}`;
      ctx.fillText(`axes[${k}]`, x + cw / 2, y + ch * 0.62);
    }
    if (k === v.titleAt && v.title) {
      ctx.fillStyle = '#000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `${pt * 1.2}px ${PAPER}`;
      label(ctx, v.title, x + cw / 2, y - pt * 0.6, pt * 1.2);
    }
  });

  // 紙角的把手：figsize 也可以直接拉
  const hx = p.x + p.w;
  const hy = p.y + p.h;
  ctx.strokeStyle = INK.touch;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - 16, hy + 4);
  ctx.lineTo(hx + 4, hy + 4);
  ctx.lineTo(hx + 4, hy - 16);
  ctx.stroke();
  ctx.fillStyle = INK.dim;
  ctx.font = `13px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`${v.fig.w.toFixed(1)} × ${v.fig.h.toFixed(1)} 英吋`, p.x, hy + 12);
}

/** 沒畫東西的格子，matplotlib 預設就是 0～1 的空框 */
function frame(ctx: Ctx, [x, y, w, h]: Box, pt: number, tx: number[], ty: number[], plotted: boolean, roomX: boolean, roomY: boolean) {
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  const fx = (v: number) => x + w * (plotted ? 0.045 + (0.91 * v) / (2 * Math.PI) : v);
  const fy = (v: number) => y + h * (plotted ? 0.5 - 0.455 * v : 1 - v);
  ctx.beginPath();
  for (const v of tx) (ctx.moveTo(fx(v) + 0.5, y + h), ctx.lineTo(fx(v) + 0.5, y + h + pt * 0.35));
  for (const v of ty) (ctx.moveTo(x, fy(v) + 0.5), ctx.lineTo(x - pt * 0.35, fy(v) + 0.5));
  ctx.stroke();
  ctx.fillStyle = '#000';
  ctx.font = `${pt}px ${PAPER}`;
  if (roomX) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const v of tx) ctx.fillText(plotted ? String(v) : v.toFixed(1), fx(v), y + h + pt * 0.6);
  }
  if (roomY) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const v of ty) ctx.fillText(plotted ? String(v).replace('-', '−') : v.toFixed(1), x - pt * 0.6, fy(v));
  }
}

export default defineCell({
  ask: '你下的指令，畫到哪一格去了？',
  code: `
    fig, axes = plt.subplots([[rows]], [[cols]], figsize=([[w]], [[h]]))
    axes = np.ravel(axes)  # 攤成一排，從 0 開始數

    axes[[[i]]].plot(x, np.sin(x), color="tab:blue")
    [[who]]("[[title]]")
    fig.suptitle(f"One Figure, {len(axes)} Axes")
    plt.show()
  `,
  params: {
    rows: num(1, { min: 1, max: 3, label: '幾列' }),
    cols: num(2, { min: 1, max: 5, label: '幾欄' }),
    w: num(9, { min: 5, max: 12, step: 0.5, label: '紙的寬度，英吋', show: String }),
    h: num(3.5, { min: 2.5, max: 5, step: 0.5, label: '紙的高度，英吋', show: String }),
    i: num(0, { min: 0, max: 14, label: '畫在第幾格' }),
    who: pick('ax', ['ax', 'plt'], {
      label: '用誰來設標題',
      show: (o, all) => (o === 'ax' ? `axes[${all.i}].set_title` : 'plt.title'),
    }),
    title: text('sin(x)', { label: '標題文字', max: 14 }),
  },
  height: 344,
  demo: [
    { set: 'cols', to: 3, ms: 700, hold: 350 },
    { set: 'rows', to: 2, ms: 500, hold: 500 },
    { set: 'i', to: 4, ms: 1300, hold: 1200 },
  ],
  note: '圖是瀏覽器照 matplotlib 的預設邊界重畫的。真的 matplotlib 格子切太多時，刻度數字會疊在一起，這裡擠不下的先不印。',
  leaves: '格子會切了。可是格子裡那條線，怎麼讓它好看一點？',

  run(out) {
    const n = out.values.rows * out.values.cols;
    const view: View = {
      fig: { w: 9, h: 3.5 },
      boxes: Array.from({ length: n }, (_, k) => cellBox(out.values.rows, out.values.cols, k)),
      plotAt: 0,
      titleAt: 0,
      title: '',
      hot: null,
    };
    const stage = out.canvas(
      { height: (w) => (w >= 720 ? 344 : Math.round((w / 9) * 5 + 34)), label: '一張紙和上面的格子' },
      (ctx, w, h) => {
        // 目錄裡的縮圖：紙放大置中，不然右邊空一塊
        if (out.thumb) {
          const at = paper(w, h, view.fig);
          const k = Math.min(w / at.w, h / at.h) * 0.94;
          ctx.translate((w - at.w * k) / 2 - at.x * k, (h - at.h * k) / 2 - at.y * k);
          ctx.scale(k, k);
        }
        draw(ctx, w, h, view);
      },
    );

    out.loop((dt) => {
      const { rows, cols, w, h } = out.values;
      const k = out.reduced ? 1e3 : 18;
      let gap = 0;
      const go = (a: number, b: number) => {
        gap = Math.max(gap, Math.abs(a - b));
        return damp(a, b, k, dt);
      };
      view.fig.w = go(view.fig.w, w);
      view.fig.h = go(view.fig.h, h);
      view.boxes.forEach((box, i) => {
        const to = cellBox(rows, cols, i, layout(stage.width, stage.height, { w, h }).sub);
        for (let c = 0; c < 4; c++) box[c] = go(box[c], to[c]);
      });
      if (gap < 0.0005) return false;
    });

    const cellAt = (p: { x: number; y: number }) => {
      const at = paper(stage.width, stage.height, view.fig);
      const u = (p.x - at.x) / at.w;
      const v = (p.y - at.y) / at.h;
      const k = view.boxes.findIndex(([x, y, w, h]) => u >= x && u <= x + w && v >= y && v <= y + h);
      return k < 0 ? null : k;
    };
    const onCorner = (p: { x: number; y: number }) => {
      const at = paper(stage.width, stage.height, view.fig);
      return Math.hypot(p.x - at.x - at.w, p.y - at.y - at.h) < 30;
    };
    let from = { w: 0, h: 0 };
    stage.drag({
      start: (p) => {
        from = { w: out.values.w, h: out.values.h };
        return onCorner(p);
      },
      move: (p) => {
        const { scale } = paper(stage.width, stage.height, view.fig);
        out.set('w', from.w + (p.x - p.startX) / scale);
        out.set('h', from.h + (p.y - p.startY) / scale);
      },
    });
    stage.hover((p) => {
      view.hot = p && !onCorner(p) ? cellAt(p) : null;
      stage.canvas.style.cursor = p && onCorner(p) ? 'nwse-resize' : view.hot === null ? '' : 'pointer';
      out.light(view.hot === null ? null : 'i');
    });
    stage.tap((p) => {
      const k = cellAt(p);
      if (k !== null) out.set('i', k);
    });

    return (v, changed) => {
      const count = v.rows * v.cols;
      // 新長出來的格子從最後一格的位置分出來
      while (view.boxes.length < count) view.boxes.push([...(view.boxes.at(-1) ?? cellBox(1, 1, 0))] as Box);
      view.boxes.length = count;
      if (v.i >= count) throw new PyError('IndexError', `index ${v.i} is out of bounds for axis 0 with size ${count}`, '.plot(');
      view.plotAt = v.i;
      view.titleAt = v.who === 'ax' ? v.i : count - 1;
      view.title = v.title;
      stage.label = `一張 ${v.w}×${v.h} 英吋的紙，切成 ${v.rows} 列 ${v.cols} 欄，線畫在第 ${v.i} 格，標題在第 ${view.titleAt} 格`;

      if (NO_GLYPH.test(v.title)) out.say('中文變豆腐了？不是你的錯，matplotlib 預設的字型沒有中文。第 06 課專門處理這件事。');
      else if (v.who === 'plt') {
        out.say(
          view.titleAt === v.i
            ? '看起來一樣？只是剛好。`plt.title` 沒說要給誰，matplotlib 就塞給最後一格。把線換到別格看看。'
            : `標題跑到 axes[${count - 1}] 去了。\`plt.title\` 沒說要給誰，matplotlib 就塞給「現在的」那格，也就是最後切出來的。`,
        );
      } else if (changed.some((c) => c === 'w' || c === 'h')) out.say('紙變大變小，格子還是那幾格。Figure 是紙，Axes 是紙上的框，兩件事。');
      else if (changed.includes('i')) out.say(`\`axes[${v.i}]\` 指到哪，線就畫到哪。圖上的格子也可以直接點。`);
      else if (changed.some((c) => c === 'rows' || c === 'cols')) out.say(`一張紙，${count} 個框。每個框都是一個 Axes，各畫各的。`);
      else out.say(null);
    };
  },
});
