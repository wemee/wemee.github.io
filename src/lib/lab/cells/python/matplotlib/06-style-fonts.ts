import { clamp, sound } from '@/lib/kit';
import { defineCell } from '@/lib/lab/live/cell';
import { pick, snip, text } from '@/lib/lab/live/params';
import { frame, isHome, NO_GLYPH, polyline, tofu, thumbTall, type Mark } from '@/lib/lab/mpl';
import { PAPER, SANS, ticks, type Ctx } from '@/lib/lab/plot';

/** 從 plt.style.library 抄的，只留這張圖用得到的。沒寫的就是預設值 */
interface Look {
  page: string;
  face: string;
  edge: string | null;
  ink: string;
  label: string;
  grid: { color: string; width: number; dash?: number[] } | null;
  line: string;
  width: number;
  title: number;
  tick: number;
  /** 這個樣式自己帶了 font.sans-serif，會蓋掉你設的 */
  font?: true;
}
export const LOOKS: Record<string, Look> = {
  default: { page: '#fff', face: '#fff', edge: '#000', ink: '#000', label: '#000', grid: null, line: '#1f77b4', width: 1.5, title: 1.2, tick: 3.5 },
  ggplot: { page: '#fff', face: '#e5e5e5', edge: null, ink: '#000', label: '#555', grid: { color: '#fff', width: 0.8 }, line: '#e24a33', width: 1.5, title: 1.44, tick: 3.5 },
  bmh: { page: '#fff', face: '#eee', edge: '#bcbcbc', ink: '#000', label: '#000', grid: { color: '#b2b2b2', width: 0.5, dash: [3.7, 1.6] }, line: '#348abd', width: 2, title: 1.44, tick: -3.5 },
  fivethirtyeight: { page: '#f0f0f0', face: '#f0f0f0', edge: null, ink: '#000', label: '#000', grid: { color: '#cbcbcb', width: 1 }, line: '#008fd5', width: 4, title: 1.44, tick: 0 },
  dark_background: { page: '#000', face: '#000', edge: '#fff', ink: '#fff', label: '#fff', grid: null, line: '#8dd3c7', width: 1.5, title: 1.2, tick: 3.5 },
  'seaborn-v0_8': { page: '#fff', face: '#eaeaf2', edge: null, ink: '#262626', label: '#262626', grid: { color: '#fff', width: 1 }, line: '#4c72b0', width: 1.75, title: 1.2, tick: 0, font: true },
};
const STYLES = Object.keys(LOOKS) as (keyof typeof LOOKS)[];

const YS = [10, 25, 18, 30];
const EMOJI = /[\u{1f000}-\u{1ffff}]/u;

/** 這個字印得出來嗎。cjk：現在用的字型是不是有中文的那套 */
export const missing = (c: string, cjk: boolean) => (cjk ? EMOJI.test(c) : NO_GLYPH.test(c));
/** 樣式後套，它自己有字型清單的話，前面設的就不算數了 */
export const hasFont = (font: boolean, style: string) => font && !LOOKS[style].font;

export interface View {
  title: string;
  style: string;
  /** 翻到第幾個字了。大於總字數就是全部翻完 */
  turn: number;
  /** 從哪一套翻到哪一套 */
  from: boolean;
  to: boolean;
}

const LABELS = { y: '營收（萬元）', x: '月份' };
export const total = (v: View) => [...v.title].length + [...LABELS.y].length + [...LABELS.x].length;

export function draw(ctx: Ctx, w: number, h: number, v: View, thumb = false) {
  const s = thumb ? 20 : w < 640 ? 13 : 15;
  const look = LOOKS[v.style];
  // 標題故意印大一點：這一格看的就是字
  const big = s * look.title * (thumb ? 1.5 : 1.35);
  ctx.fillStyle = look.page;
  ctx.fillRect(0, 0, w, h);

  /** 字一個一個翻。order 是第幾個開始，標題先、再來是兩個軸 */
  const write = (str: string, x: number, y: number, size: number, color: string, order: number) => {
    const chars = [...str];
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const set = (cjk: boolean) => (ctx.font = `${size}px ${cjk ? SANS : PAPER}`);
    const cells = chars.map((c, i) => {
      const k = clamp(v.turn - order - i, 0, 1);
      const cjk = k > 0.5 ? v.to : v.from;
      const bad = missing(c, cjk);
      set(cjk);
      return { c, cjk, bad, turn: Math.abs(1 - 2 * k), w: bad ? size * 0.62 : ctx.measureText(c).width };
    });
    let at = x - cells.reduce((sum, c) => sum + c.w, 0) / 2;
    for (const c of cells) {
      ctx.save();
      ctx.translate(at + c.w / 2, 0);
      if (v.from !== v.to && NO_GLYPH.test(c.c)) ctx.scale(Math.max(0.05, c.turn), 1);
      if (c.bad) tofu(ctx, -c.w / 2, y, size, c.w);
      else {
        set(c.cjk);
        ctx.fillText(c.c, -c.w / 2, y);
      }
      ctx.restore();
      at += c.w;
    }
  };

  const box: [number, number, number, number] = [s * 4.2, big * 1.9, w - s * 6, h - big * 1.9 - s * 3.9];
  // 最小的資料是 10，matplotlib 留 5% 就從 9 開始
  const [lo, hi] = [9, 31];
  const yt = ticks(lo, hi, Math.max(3, Math.floor(box[3] / (s * 2.6))));
  const xt = [1, 1.5, 2, 2.5, 3, 3.5, 4].filter((x) => w > 420 || x % 1 === 0);
  const none: Mark[] = [];
  const ax = frame(ctx, { box, x: [0.85, 4.15], y: [lo, hi], xticks: none, yticks: none, size: s, face: look.face });
  if (look.grid) {
    ctx.strokeStyle = look.grid.color;
    ctx.lineWidth = Math.max(1, look.grid.width * 1.3);
    ctx.setLineDash(look.grid.dash ?? []);
    ctx.beginPath();
    for (const x of xt) {
      ctx.moveTo(Math.round(ax.px(x)) + 0.5, ax.box[1]);
      ctx.lineTo(Math.round(ax.px(x)) + 0.5, ax.box[1] + ax.box[3]);
    }
    for (const y of yt) {
      ctx.moveTo(ax.box[0], Math.round(ax.py(y)) + 0.5);
      ctx.lineTo(ax.box[0] + ax.box[2], Math.round(ax.py(y)) + 0.5);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const tick = (look.tick * s) / 10;
  ctx.fillStyle = ctx.strokeStyle = look.label;
  ctx.font = `${s}px ${v.turn > total(v) / 2 ? (v.to ? SANS : PAPER) : v.from ? SANS : PAPER}`;
  ctx.lineWidth = 1;
  ctx.textBaseline = 'alphabetic';
  ctx.beginPath();
  for (const x of xt) {
    const px = Math.round(ax.px(x)) + 0.5;
    ctx.textAlign = 'center';
    ctx.fillText(x.toFixed(w > 420 ? 1 : 0), px, ax.box[1] + ax.box[3] + s * 1.6);
    ctx.moveTo(px, ax.box[1] + ax.box[3]);
    ctx.lineTo(px, ax.box[1] + ax.box[3] + tick);
  }
  for (const y of yt) {
    const py = Math.round(ax.py(y)) + 0.5;
    ctx.textAlign = 'right';
    ctx.fillText(String(y), ax.box[0] - s * 0.65, py + s * 0.36);
    ctx.moveTo(ax.box[0], py);
    ctx.lineTo(ax.box[0] - tick, py);
  }
  if (tick) ctx.stroke();
  const pt = Math.max(1.25, s / 10.5);
  polyline(ctx, YS.map((_, i) => ax.px(i + 1)), YS.map(ax.py), { color: look.line, width: look.width * pt });
  ctx.fillStyle = look.line;
  YS.forEach((y, i) => {
    ctx.beginPath();
    ctx.arc(ax.px(i + 1), ax.py(y), 3.4 * pt, 0, 7);
    ctx.fill();
  });
  if (look.edge) ax.edge(look.edge);

  const n = [...v.title].length;
  write(v.title, ax.box[0] + ax.box[2] / 2, ax.box[1] - big * 0.55, big, look.ink, 0);
  ctx.save();
  ctx.translate(s * 1.5, ax.box[1] + ax.box[3] / 2);
  ctx.rotate(-Math.PI / 2);
  write(LABELS.y, 0, 0, s * 1.05, look.label, n);
  ctx.restore();
  write(LABELS.x, ax.box[0] + ax.box[2] / 2, ax.box[1] + ax.box[3] + s * 3.1, s * 1.05, look.label, n + [...LABELS.y].length);
}

export default defineCell({
  ask: '中文為什麼變成一排方塊？',
  invite: '把標題改成你的名字，再點亮 `rcParams` 那一行。',
  code: `
    chosen = "Noto Sans CJK JP"  # 名字寫 JP，繁體字也有
    [[font|plt.rcParams["font.family"] = chosen]]

    with plt.style.context("[[style]]"):
        fig, ax = plt.subplots()
        ax.plot([1, 2, 3, 4], [10, 25, 18, 30], marker="o")
        ax.set_title("[[title]]")
        ax.set_xlabel("月份")
        ax.set_ylabel("營收（萬元）")
  `,
  params: {
    font: snip(false, { label: '把預設字型換成有中文的那套' }),
    style: pick('ggplot', STYLES as [string, ...string[]], { label: '套用哪一套樣式' }),
    title: text('每月銷售額', { label: '標題', max: 10 }),
  },
  height: 320,
  demo: [
    { set: 'style', to: 'dark_background', hold: 800 },
    { set: 'style', to: 'fivethirtyeight', hold: 800 },
    { set: 'style', to: 'bmh', hold: 800 },
  ],
  note: '瀏覽器遇到沒有的字會自動換一套字型，matplotlib 不會，所以這些方塊是我照它的樣子畫的。Colab 沒有這套字型，要先裝，指令在下面。樣式的顏色和線粗抄自 plt.style.library，字放大了一點。',
  leaves: '圖會講中文了。可是它還是不會動？',

  run(out) {
    const v0 = { ...out.values };
    const ok = hasFont(v0.font, v0.style);
    const view: View = { title: v0.title, style: v0.style, from: ok, to: ok, turn: 99 };
    const stage = out.canvas({ height: (w) => (out.thumb ? thumbTall(out.el) : w < 640 ? [250, 300] : [270, 340]), label: '每月銷售額' }, (ctx, w, h) => draw(ctx, w, h, view, out.thumb));
    let heard = 0;
    out.loop((dt) => {
      const end = total(view) + 1;
      if (view.turn >= end) {
        view.from = view.to;
        return false;
      }
      view.turn = out.reduced ? end : view.turn + dt * 13;
      // 每翻過一個字響一聲，越翻越高
      const k = Math.floor(view.turn);
      if (k !== heard && k <= [...view.title].length) sound.pluck(view.to ? 392 * 2 ** (k / 12) : 392 / 2 ** (k / 12), { gain: 0.1, id: 'lab-flip' });
      heard = k;
    });

    return (v, changed) => {
      const now = hasFont(v.font, v.style);
      if (now !== view.to) Object.assign(view, { from: view.to, to: now, turn: 0 });
      view.title = v.title;
      view.style = v.style;
      const bad = [...v.title].filter((c) => missing(c, now)).length;
      stage.label = `${v.style} 樣式的折線圖，標題「${v.title}」有 ${bad} 個字變成方塊`;
      const cjk = NO_GLYPH.test(v.title);
      if (changed.length === 1 && changed[0] === 'font' && !v.font) out.say('又變回方塊。那行一拿掉，用的就是預設的 DejaVu Sans，裡面沒有中文。');
      else if (isHome(v, v0)) out.say(null);
      else if (v.font && !now) out.say('又變回豆腐。這套樣式自己帶字型清單，蓋掉上面那行。把那行搬進 `with` 裡就好。');
      else if (now) {
        if (bad) out.say('中文好了，表情符號還是方塊。這套字型裡一樣沒有它。');
        else if (changed.includes('style') && !changed.includes('font')) out.say(`${v.style} 沒有碰字型，中文還在。換成 \`seaborn-v0_8\` 試試。`);
        else if (changed.includes('title')) out.say(cjk ? '這套字型都有這些字。想看它出錯，貼一個表情符號進去。' : '英文本來就沒事。看軸上的字，中文也都在。');
        else out.say('字回來了。資料沒變、程式沒錯，只是換了一套有這些字的字型。');
      } else if (changed.includes('title')) out.say(cjk ? '方塊不是亂碼。是字型在說：這個字我沒有。' : '英文沒事。預設的 DejaVu Sans 有英文，只是沒有中文。');
      else if (changed.includes('style')) out.say('整張圖換了衣服，方塊還是方塊。樣式不會幫你找字型。');
      else out.say(null);
    };
  },
});
