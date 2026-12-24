import { clamp, damp, ease, sound } from '@/lib/kit';
import { INK, TAB } from '@/lib/lab/colors';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { num, pick, text } from '@/lib/lab/live/params';
import { isHome, NO_GLYPH, thumbTall } from '@/lib/lab/mpl';
import { linspace, MONO, PAPER, type Box, type Ctx } from '@/lib/lab/plot';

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
  /** 切成幾列，也是用滑的。列越多，紙至少要越高 */
  rows: number;
  /** 每一格現在的位置（比例） */
  boxes: Box[];
  plotAt: number;
  titleAt: number;
  title: string;
  /** 指著哪一格 */
  hot: number | null;
  /** 正抓著紙角：紙放不下會整張縮小，這時讓它靠著紙角縮，把手才不會從手指底下跑掉（px） */
  slide?: { x: number; y: number };
  /** 標題正從哪裡飛過來：起點（紙上的中心點與基線）和走了多少 0～1 */
  fly?: { x: number; y: number; t: number } | null;
}

/** 開場那張 9 英吋寬的紙，一英吋印幾 px：桌機佔 Out 的九成，旁邊留一點，紙角才有地方往外拉 */
const roomy = (w: number) => ((w < 640 ? 1 : 0.9) * (w - 8)) / 9;

/** 紙在工作檯上的位置。scale 是一英吋幾 px，pt 是 10pt 的字印多大 */
export function paper(w: number, h: number, { fig, rows, slide = { x: 0, y: 0 } }: Pick<View, 'fig' | 'rows' | 'slide'>) {
  // 紙拉大到放不下，就整張縮小，跟 notebook 一樣
  const scale = Math.min(roomy(w), (w - 8) / fig.w, (h - 34) / fig.h);
  // 紙至少要幾個字高：上下邊界 5.6，每一格 1.6，列距是格子的 1.2 倍（margins 的上限）
  const lines = 5.6 + 1.6 * (rows + 1.2 * (rows - 1));
  // 照比例桌機只有 12px、手機剩 5px：放大一點，再給下限。手機切三列放不下，字才再小一點
  const pt = Math.min(Math.max(clamp(w / 30, 10, 12), scale * 0.17), (h - 34) / lines);
  // 字有下限，紙就不能無限扁。到了下限還是讓它隨英吋數長一點，不然拖紙的高度會像壞掉
  const least = pt * lines + (fig.h - 2.5) * scale * 0.4;
  return { scale, ...slide, w: fig.w * scale, h: Math.max(fig.h * scale, Math.min(least, h - 34)), pt };
}

/** 畫布的高度 [最矮, 最高]：剛好放得下開場那張紙和底下的尺寸，再高只是留白 */
export function bench(w: number): [number, number] {
  const most = Math.min(330, Math.round(roomy(w) * 3.5 + 42));
  return [Math.min(280, most), most];
}

/** 字放大了，邊界和列距也要跟著讓，標題才不會壓到上一排的框 */
export function margins({ h, pt }: ReturnType<typeof paper>, rows: number): typeof SUB {
  const top = Math.min(SUB.top, 1 - (pt * 3.6) / h);
  const bottom = Math.max(SUB.bottom, (pt * 2) / h);
  const gap = pt * 2.1;
  const room = (top - bottom) * h - gap * (rows - 1);
  return { ...SUB, top, bottom, hspace: Math.min(1.2, Math.max(SUB.hspace, (gap * rows) / Math.max(1, room))) };
}

type Measure = (text: string, size: number) => number;
/** 一個字一個字排：[字, 寬, 是不是豆腐] */
const glyphs = (s: string, size: number, measure: Measure) =>
  [...s].map((c) => ({ c, bad: NO_GLYPH.test(c), w: NO_GLYPH.test(c) ? size * 0.6 : measure(c, size) }));

/** 紙上的一段字。x 是左邊、y 是基線，w 是寬 */
export interface Word {
  text: string;
  x: number;
  y: number;
  w: number;
  size: number;
}
export interface Tick {
  /** 刻度線的位置：x 軸的在框底下，y 軸的在框左邊 */
  x: number;
  y: number;
  axis: 'x' | 'y';
  word: Word;
}

/** 數字沒有往下伸的筆畫，逗號和括號有 */
export const rectOf = ({ text, x, y, w, size }: Word): Box => [x, y - size * 0.76, w, size * (/^[−\d.]+$/.test(text) ? 0.76 : 0.98)];
const hits = ([ax, ay, aw, ah]: Box, [bx, by, bw, bh]: Box, pad = 1) => ax < bx + bw + pad && bx < ax + aw + pad && ay < by + bh + pad && by < ay + ah + pad;

/** 刻度由密到疏。真的 matplotlib 不管撞不撞都照印 */
const TICKS = {
  plotX: [[0, 2, 4, 6], [0, 5], []],
  plotY: [[-1, 0, 1], [-1, 1], []],
  empty: [[0, 0.5, 1], [0, 1], []],
};

/**
 * 紙上所有的字放哪。先放標題，刻度再找空位：會撞到標題、別人的框或別的刻度，就整組換疏一點的，還是撞就不印。
 * 空的格子一起換，免得有的三個數字、有的兩個。
 */
export function arrange(w: number, h: number, v: View, measure: Measure) {
  const p = paper(w, h, v);
  const { pt } = p;
  const frames = v.boxes.map(([bx, by, bw, bh]) => [p.x + bx * p.w, p.y + by * p.h, bw * p.w, bh * p.h].map(Math.round) as unknown as Box);
  const put = (text: string, size: number, y: number, at: number, align: number): Word => {
    const wide = glyphs(text, size, measure).reduce((sum, g) => sum + g.w, 0);
    return { text, size, y, w: wide, x: at - wide * align };
  };

  const suptitle = put(`One Figure, ${v.boxes.length} Axes`, pt * 1.2, p.y + pt * 1.5, p.x + p.w / 2, 0.5);
  const on = frames[v.titleAt];
  const title = on && v.title ? put(v.title, pt * 1.2, on[1] - pt * 0.6, on[0] + on[2] / 2, 0.5) : null;
  const taken: Box[] = [rectOf(suptitle), ...(title ? [rectOf(title)] : [])];
  const ticks: Tick[] = [];

  const settle = (axis: 'x' | 'y', cells: number[], levels: number[][], plotted: boolean) => {
    for (const level of levels) {
      const group = cells.flatMap((k) => {
        const [x, y, cw, ch] = frames[k];
        return level.map((t): Tick => {
          const text = plotted ? String(t).replace('-', '−') : t.toFixed(1);
          if (axis === 'x') {
            const at = x + cw * (plotted ? 0.045 + (0.91 * t) / (2 * Math.PI) : t);
            return { axis, x: at, y: y + ch, word: put(text, pt, y + ch + pt * 1.4, at, 0.5) };
          }
          const at = y + ch * (plotted ? 0.5 - 0.455 * t : 1 - t);
          return { axis, x, y: at, word: put(text, pt, at + pt * 0.36, x - pt * 0.6, 1) };
        });
      });
      const boxes = group.map((g) => rectOf(g.word));
      const clash = boxes.some(
        (a, i) => a[0] < p.x || a[0] + a[2] > p.x + p.w || a[1] + a[3] > p.y + p.h || frames.some((b) => hits(a, b, 1)) || taken.some((b) => hits(a, b, 0)) || boxes.some((b, j) => j > i && hits(a, b, 2)),
      );
      if (clash) continue;
      ticks.push(...group);
      taken.push(...boxes);
      return;
    }
  };
  const empty = frames.map((_, k) => k).filter((k) => k !== v.plotAt);
  if (frames[v.plotAt]) {
    settle('y', [v.plotAt], TICKS.plotY, true);
    settle('x', [v.plotAt], TICKS.plotX, true);
  }
  settle('y', empty, TICKS.empty, false);
  settle('x', empty, TICKS.empty, false);
  return { ...p, frames, suptitle, title, ticks };
}

export function draw(ctx: Ctx, w: number, h: number, v: View, thumb = false) {
  const measure: Measure = (text, size) => {
    ctx.font = `${size}px ${PAPER}`;
    return ctx.measureText(text).width;
  };
  const p = arrange(w, h, v, measure);
  const { pt } = p;
  const write = (word: Word) => {
    let x = word.x;
    ctx.font = `${word.size}px ${PAPER}`;
    ctx.fillStyle = ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // 沒有豆腐就整段一起印，字距才對
    if (!NO_GLYPH.test(word.text)) return ctx.fillText(word.text, x, word.y);
    for (const { c, bad, w: wide } of glyphs(word.text, word.size, measure)) {
      if (bad) ctx.strokeRect(x + 1, word.y - word.size * 0.74, wide - 2, word.size * 0.78);
      else ctx.fillText(c, x, word.y);
      x += wide;
    }
  };

  ctx.fillStyle = '#fff';
  ctx.fillRect(p.x, p.y, p.w, p.h);
  write(p.suptitle);

  p.frames.forEach(([x, y, cw, ch], k) => {
    if (v.hot === k) {
      ctx.fillStyle = '#dff1ef';
      ctx.fillRect(x, y, cw, ch);
    }
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cw, ch);
    if (k === v.plotAt) {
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
  });

  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const { axis, x, y } of p.ticks) {
    const [tx, ty] = [Math.round(x) + 0.5, Math.round(y) + 0.5];
    ctx.moveTo(tx, ty);
    ctx.lineTo(axis === 'x' ? tx : tx - pt * 0.35, axis === 'x' ? ty + pt * 0.35 : ty);
  }
  ctx.stroke();
  p.ticks.forEach((t) => write(t.word));
  if (p.title && v.fly) {
    const { x, y, t } = v.fly;
    const k = ease.inOutCubic(t);
    const [mx, my] = [p.title.x + p.title.w / 2, p.title.y];
    // 原本的位置留一條虛線，看得出是搬走了
    ctx.strokeStyle = '#888';
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(Math.round(x - p.title.w / 2) - 3.5, Math.round(y - p.title.size) - 0.5, p.title.w + 7, p.title.size * 1.4);
    ctx.setLineDash([]);
    const word = { ...p.title, x: x + (mx - x) * k - p.title.w / 2, y: y + (my - y) * k + Math.sin(Math.PI * k) * pt * 3.4 };
    ctx.fillStyle = 'rgb(255 255 255 / 0.9)';
    ctx.fillRect(...rectOf(word));
    write(word);
  } else if (p.title) write(p.title);

  if (thumb) return p;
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
  return p;
}

export default defineCell({
  ask: '你下的指令，畫到哪一格去了？',
  invite: '點一下 `axes[0].set_title`，看標題跑到哪一格去。',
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
  height: 340,
  // 只切格子，線和標題都留在 axes[0]：提示請你點的就是它。
  // 切列不切欄：欄那個數字在窄手機上貼著右邊，假手指往右拖會把頁面撐寬
  demo: [
    { set: 'rows', to: 2, ms: 700, hold: 1500 },
    { set: 'rows', to: 1, ms: 500, hold: 900 },
  ],
  note: '圖是瀏覽器照 matplotlib 的預設邊界重畫的，字放大了一點，列距也跟著多讓一點。手機上切三列時，紙也會撐高一點才放得下。真的 matplotlib 切成兩列以上，標題會壓到上一排的刻度；這裡會撞到的刻度就不印。怎麼讓它自己讓開，是第 04 課的事。',
  leaves: '格子會切了。可是格子裡那條線，怎麼讓它好看一點？',

  run(out) {
    const home = { ...out.values };
    const n = home.rows * home.cols;
    const view: View = {
      fig: { w: 9, h: 3.5 },
      rows: out.values.rows,
      boxes: Array.from({ length: n }, (_, k) => cellBox(out.values.rows, out.values.cols, k)),
      plotAt: 0,
      titleAt: 0,
      title: '',
      hot: null,
    };
    /** 標題停在哪，下次搬家就從哪起飛 */
    let landed: { x: number; y: number } | null = null;
    const stage = out.canvas(
      {
        height: (w) => (out.thumb ? thumbTall(out.el) : bench(w)),
        label: '一張紙和上面的格子',
      },
      (ctx, w, h) => {
        // 目錄裡的縮圖：紙放大置中，不然右邊空一塊
        if (out.thumb) {
          const at = paper(w, h, view);
          const k = Math.min(w / at.w, h / at.h) * 0.94;
          ctx.translate((w - at.w * k) / 2 - at.x * k, (h - at.h * k) / 2 - at.y * k);
          ctx.scale(k, k);
        }
        const { title } = draw(ctx, w, h, view, out.thumb);
        if (title && !view.fly) landed = { x: title.x + title.w / 2, y: title.y };
      },
    );

    /** 抓著紙角：從幾英吋開始，往外拉一英吋要幾 px */
    let from = { w: 0, h: 0, x: 1, y: 1, scale: 1 };
    let held = false;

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
      view.rows = go(view.rows, rows);
      if (view.slide) {
        const now = paper(stage.width, stage.height, { fig: view.fig, rows: view.rows });
        const { x, y } = view.slide;
        const to = (size: number, small: number, room: number) => (held ? clamp(size * from.scale - small, 0, Math.max(0, room - small)) : 0);
        view.slide = { x: go(x, to(view.fig.w, now.w, stage.width - 8)), y: go(y, to(view.fig.h, now.h, stage.height - 34)) };
        if (!held && view.slide.x < 0.5 && view.slide.y < 0.5) view.slide = undefined;
      }
      const sub = margins(paper(stage.width, stage.height, { fig: { w, h }, rows }), rows);
      view.boxes.forEach((box, i) => {
        const to = cellBox(rows, cols, i, sub);
        for (let c = 0; c < 4; c++) box[c] = go(box[c], to[c]);
      });
      if (view.fly && (view.fly.t += dt / 0.65) >= 1) {
        view.fly = null;
        sound.thud({ gain: 0.12 });
      }
      if (gap < 0.0005 && !view.fly) return false;
    });

    const cellAt = (p: { x: number; y: number }) => {
      const at = paper(stage.width, stage.height, view);
      const u = (p.x - at.x) / at.w;
      const v = (p.y - at.y) / at.h;
      const k = view.boxes.findIndex(([x, y, w, h]) => u >= x && u <= x + w && v >= y && v <= y + h);
      return k < 0 ? null : k;
    };
    const onCorner = (p: { x: number; y: number }) => {
      const at = paper(stage.width, stage.height, view);
      return Math.hypot(p.x - at.x - at.w, p.y - at.y - at.h) < 30;
    };
    stage.drag({
      start: (p) => {
        const { scale } = paper(stage.width, stage.height, view);
        const { w, h } = out.values;
        const { clientX, clientY } = p.event;
        // 紙角離螢幕邊緣不遠：剩下的路壓縮一下，不然永遠拉不到最大
        const pace = (left: number, room: number) => clamp((room - 10) / Math.max(left, 0.5), 8, scale);
        from = { w, h, scale, x: pace(12 - w, document.documentElement.clientWidth - clientX), y: pace(5 - h, innerHeight - clientY) };
        held = onCorner(p);
        if (held) view.slide ??= { x: 0, y: 0 };
        return held;
      },
      end: () => (held = false),
      move: (p) => {
        const [dx, dy] = [p.x - p.startX, p.y - p.startY];
        out.set('w', from.w + dx / (dx > 0 ? from.x : from.scale));
        out.set('h', from.h + dy / (dy > 0 ? from.y : from.scale));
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
      if (v.i >= count) {
        throw new PyError(
          'IndexError',
          `index ${v.i} is out of bounds for axis 0 with size ${count}`,
          '.plot(',
          `紙上只有 ${count} 格，從 0 數到 ${count - 1}，沒有 \`axes[${v.i}]\` 這一格。`,
        );
      }
      view.plotAt = v.i;
      const titleAt = v.who === 'ax' ? v.i : count - 1;
      if (changed.includes('who') && titleAt !== view.titleAt && landed && v.title && !out.reduced) view.fly = { ...landed, t: 0 };
      view.titleAt = titleAt;
      view.title = v.title;
      stage.label = `一張 ${v.w}×${v.h} 英吋的紙，切成 ${v.rows} 列 ${v.cols} 欄，線畫在第 ${v.i} 格，標題在第 ${view.titleAt} 格`;

      if (isHome(v, home)) out.say(null);
      else if (NO_GLYPH.test(v.title)) out.say('中文變豆腐了？不是你的錯，matplotlib 預設字型沒有中文。第 06 課會修好它。');
      else if (v.who === 'plt') {
        out.say(
          view.titleAt === v.i
            ? '看起來一樣？剛好而已。`plt.title` 沒說給誰，就落在最後一格。把線換一格看看。'
            : `標題跑到 \`axes[${count - 1}]\` 去了。\`plt.title\` 沒說要給誰，就給最後切出來的那格。`,
        );
      } else if (changed.some((c) => c === 'w' || c === 'h')) out.say('紙變大變小，格子還是那幾格。Figure 是紙，Axes 是紙上的框，兩件事。');
      else if (changed.includes('i')) out.say(`\`axes[${v.i}]\` 指到哪，線就畫到哪。圖上的格子也可以直接點。`);
      else if (changed.some((c) => c === 'rows' || c === 'cols')) out.say(`一張紙，${count} 個框。每個框都是一個 Axes，各畫各的。`);
      else out.say(null);
    };
  },
});
