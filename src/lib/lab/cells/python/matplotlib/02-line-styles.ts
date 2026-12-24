import { clamp, ease, sound } from '@/lib/kit';
import { INK, TAB } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { frame, isHome, legend, pad, peek, polyline, sheet, thumbTall, untouched, type Mark } from '@/lib/lab/mpl';
import { linspace, MONO, type Ctx } from '@/lib/lab/plot';

const TWO_PI = 2 * Math.PI;
const XS = linspace(0, TWO_PI, 200);
const SIN = XS.map(Math.sin);
const COS = XS.map(Math.cos);

const HUES = { blue: TAB[0], orange: TAB[1], green: TAB[2], red: TAB[3], purple: TAB[4], pink: TAB[6] };
type Hue = `tab:${keyof typeof HUES}`;
const NAMES = Object.keys(HUES).map((k) => `tab:${k}` as Hue);
const hex = (name: string) => HUES[name.slice(4) as keyof typeof HUES];

/** Pillow 的 convert("L")：綠色算最重、藍色最輕，0 是黑、255 是白 */
export function gray(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return (r * 19595 + g * 38470 + b * 7471 + 0x8000) >> 16;
}
const tone = (g: number) => `rgb(${g} ${g} ${g})`;

/** 差不到這麼多階，印在紙上就很難分。這條線是我自己抓的 */
export const CLOSE = 25;

export interface Line {
  color: string;
  style: string;
  width: number;
}
export interface View {
  lines: [Line, Line];
  /** 印表機掃到哪了，0～1。左邊已經是黑白 */
  scan: number;
}

const TICKS_Y: Mark[] = [[-1, '−1'], [0, '0'], [1, '1']];

function figure(ctx: Ctx, w: number, h: number, lines: Line[], big: number) {
  const s = Math.max(12, Math.min(15, w / 42)) * big;
  sheet(ctx, [0, 0, w, h]);
  const ax = frame(ctx, { box: [s * 2.6, s * 1.1, w - s * 3.9, h - s * 3.2], x: pad(0, TWO_PI), y: pad(-1, 1), yticks: TICKS_Y, size: s });
  const scale = Math.max(1.25, w / 420) * big;
  ax.clip(() => {
    [SIN, COS].forEach((ys, i) => {
      const { color, style, width } = lines[i];
      polyline(ctx, XS.map(ax.px), ys.map(ax.py), { color, style, width: width * scale });
    });
  });
  ax.edge();
  const items = ['sin(x)', 'cos(x)'].map((text, i) => ({ text, ...lines[i], width: lines[i].width * scale }));
  legend(ctx, { x: ax.box[0] + s * 0.6, y: ax.box[1] + ax.box[3] - s * 0.6 }, items, s);
}

/** 右邊（手機在下面）的灰階尺：兩個顏色印出來各落在哪。還沒印的時候停在兩頭，寫問號 */
function ruler(ctx: Ctx, x: number, y: number, w: number, h: number, v: View) {
  const flat = w > h;
  const on = 0.35 + 0.65 * clamp((v.scan - 0.35) / 0.4, 0, 1);
  const known = v.scan > 0.5;
  // 箭頭從兩頭滑進來，會撞在一起還是各站一邊，用看的就知道
  const slide = ease.outCubic(clamp((v.scan - 0.45) / 0.55, 0, 1));
  const [thick, len] = flat ? [16, w] : [44, h];
  const [bx, by] = flat ? [x, y + (h - thick) / 2] : [x + (w - thick) / 2, y];
  const shade = flat ? ctx.createLinearGradient(bx, 0, bx + len, 0) : ctx.createLinearGradient(0, by + len, 0, by);
  shade.addColorStop(0, '#000');
  shade.addColorStop(1, '#fff');
  ctx.globalAlpha = on;
  ctx.fillStyle = shade;
  if (flat) ctx.fillRect(bx, by, len, thick);
  else ctx.fillRect(bx, by, thick, len);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = INK.line;
  ctx.lineWidth = 1;
  if (flat) ctx.strokeRect(bx + 0.5, by + 0.5, len - 1, thick);
  else ctx.strokeRect(bx + 0.5, by + 0.5, thick, len - 1);
  ctx.globalAlpha = known ? on : 0.75;
  ctx.textBaseline = 'middle';
  v.lines.forEach((line, i) => {
    const g = gray(line.color);
    // 停在兩頭時往內縮一點，字才不會被切掉
    const park = flat ? [246, 9][i] : [238, 28][i];
    const at = park + (g - park) * slide;
    const side = i ? 1 : -1;
    ctx.fillStyle = line.color;
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (flat) {
      const px = bx + (at / 255) * len;
      const py = side < 0 ? by - 1 : by + thick + 1;
      ctx.moveTo(px, py);
      ctx.lineTo(px - 8, py + side * 12);
      ctx.lineTo(px + 8, py + side * 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK.text;
      ctx.font = `700 14px ${MONO}`;
      ctx.textAlign = px > bx + len - 90 ? 'right' : 'left';
      ctx.fillText(`${['sin', 'cos'][i]} ${known ? g : '?'}`, px + (ctx.textAlign === 'right' ? -14 : 14), py + side * 7);
    } else {
      const py = by + len - (at / 255) * len;
      const px = side < 0 ? bx - 2 : bx + thick + 2;
      ctx.moveTo(px, py);
      ctx.lineTo(px + side * 15, py - 10);
      ctx.lineTo(px + side * 15, py + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK.white;
      ctx.textAlign = side < 0 ? 'right' : 'left';
      ctx.font = `700 24px ${MONO}`;
      ctx.fillText(known ? String(g) : '?', px + side * 24, py);
      ctx.fillStyle = INK.dim;
      ctx.font = `14px ${MONO}`;
      ctx.fillText(['sin', 'cos'][i], px + side * 24, py + 22);
    }
  });
  ctx.globalAlpha = 1;
}

export function draw(ctx: Ctx, w: number, h: number, v: View, thumb = false) {
  const wide = w >= 640 && !thumb;
  const pw = thumb ? w : wide ? Math.min(w - 236, h * 1.9) : w;
  const ph = wide || thumb ? h : h - 54;
  const big = thumb ? 1.5 : 1;
  const cut = Math.round(pw * v.scan);
  const half = (from: number, to: number, lines: Line[]) => {
    if (to <= from) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(from, 0, to - from, ph);
    ctx.clip();
    figure(ctx, pw, ph, lines, big);
    ctx.restore();
  };
  half(cut, pw, v.lines);
  half(0, cut, v.lines.map((l) => ({ ...l, color: tone(gray(l.color)) })));
  if (v.scan > 0 && v.scan < 1) {
    // 掃描頭
    const glow = ctx.createLinearGradient(cut - 46, 0, cut, 0);
    glow.addColorStop(0, 'rgb(61 184 174 / 0)');
    glow.addColorStop(1, 'rgb(61 184 174 / 0.4)');
    ctx.fillStyle = glow;
    ctx.fillRect(Math.max(0, cut - 46), 0, Math.min(46, cut), ph);
    ctx.fillStyle = INK.well;
    ctx.fillRect(cut - 3, 0, 7, ph);
    ctx.fillStyle = INK.cyan;
    ctx.fillRect(cut, 0, 1.5, ph);
  }
  if (wide) ruler(ctx, pw + 16, 0, Math.min(230, w - pw - 16), h, v);
  else if (!thumb) ruler(ctx, 0, ph + 8, w, 46, v);
}

const def = defineCell({
  ask: '印成黑白，還分得出誰是誰？',
  invite: '點一下 `"RGB"`，把這張圖送進黑白印表機。',
  code: `
    x = np.linspace(0, 2 * np.pi, 200)
    fig, ax = plt.subplots(figsize=(7, 4))

    ax.plot(x, np.sin(x), color="[[one]]", label="sin(x)")
    ax.plot(x, np.cos(x), color="[[two]]", ls="[[ls]]", lw=[[lw]], label="cos(x)")
    ax.legend()  # 自動依 label 產生圖例

    fig.savefig("fig.png")
    Image.open("fig.png").convert("[[mode]]")
  `,
  params: {
    one: pick('tab:blue', NAMES, { label: 'sin 那條線的顏色' }),
    two: pick('tab:red', NAMES, { label: 'cos 那條線的顏色' }),
    ls: pick('-', ['-', '--', ':', '-.'], { label: 'cos 那條線的線型' }),
    lw: num(2, { min: 1, max: 6, step: 0.5, label: 'cos 那條線的粗細', show: String }),
    mode: pick('RGB', ['RGB', 'L'], { label: '彩色或黑白' }),
  },
  height: 320,
  // 只指給你看要按哪裡，值一個都不動：顏色、線型、粗細都是結論靠的東西。印表機會自己探頭（loop 裡）
  demo: [{ set: 'mode', to: 'RGB', hold: 1300 }],
  note: '灰階照 Pillow 的公式算：紅 × 0.299 ＋ 綠 × 0.587 ＋ 藍 × 0.114，0 是黑、255 是白。差不到 25 階就當作分不出來，這條線是我抓的，印表機和眼睛都會讓它上下跑。',
  leaves: '線畫好看了。可是手上這份資料，真的該畫成線嗎？',

  run(out) {
    const read = (): [Line, Line] => [
      { color: hex(out.values.one), style: '-', width: 2 },
      { color: hex(out.values.two), style: out.values.ls, width: out.values.lw },
    ];
    const view: View = { lines: read(), scan: 0 };
    // 目錄縮圖沒有人會接手，就真的印給他看
    if (out.thumb) def.demo = [{ set: 'mode', to: 'L', hold: 2600 }];
    const home = { ...out.values };
    let raw = 0;
    let waited = 0;
    const stage = out.canvas({ height: (w) => (out.thumb ? thumbTall(out.el) : w < 640 ? [250, 290] : [270, 340]), label: '兩條線' }, (ctx, w, h) => draw(ctx, w, h, view, out.thumb));

    out.loop((dt) => {
      if (untouched(out)) {
        // 沒人按的時候，印表機自己探頭進來掃一點點又退回去
        waited += dt;
        raw = 0.38 * peek(waited);
        view.scan = ease.inOutQuad(raw);
        return;
      }
      const to = out.values.mode === 'L' ? 1 : 0;
      if (raw === to) return false;
      raw = out.reduced ? to : to > raw ? Math.min(1, raw + dt / 0.9) : Math.max(0, raw - dt / 0.5);
      view.scan = ease.inOutQuad(raw);
    });

    return (v, changed) => {
      view.lines = read();
      if (changed.length === 1 && changed[0] === 'mode') sound.noise({ release: v.mode === 'L' ? 0.8 : 0.4, gain: 0.05, filter: { type: 'bandpass', freq: 900, to: 2600, q: 1.5 } });
      const [a, b] = view.lines.map((l) => gray(l.color));
      const gap = Math.abs(a - b);
      stage.label = `sin 是 ${v.one}，cos 是 ${v.two}、線型 ${v.ls}${v.mode === 'L' ? `；印成黑白，灰階是 ${a} 和 ${b}` : ''}`;
      if (isHome(v, home)) out.say(null);
      else if (v.mode === 'L') {
        if (v.ls !== '-') out.say(gap < CLOSE ? '顏色全沒了，一樣認得出誰是 cos。線型不怕黑白，也不怕色盲。' : '顏色和線型都分得開。兩個線索，丟掉一個也沒關係。');
        else if (gap < CLOSE && v.lw >= 4) out.say('顏色沒了，還好 cos 特別粗。只是看的人會以為粗的比較重要。');
        else if (gap < CLOSE) out.say(`灰 ${a} 和灰 ${b}，圖例還在，已經沒用了。把 \`ls\` 的 \`-\` 換成 \`--\` 救它。`);
        else out.say(`灰 ${a} 和灰 ${b}，勉強分得開。可是再多一條線，又要重挑一次顏色。`);
      } else if (v.one === v.two && v.ls === '-') out.say('兩條同一個顏色，不用印就已經分不出來了。');
      else if (changed.includes('ls') && v.ls !== '-') out.say('cos 多了一個不靠顏色的記號。再送印一次看看。');
      else if (changed.includes('lw') && v.lw >= 4) out.say('粗的那條會先被看到。想強調誰，就讓誰粗，別的退到後面。');
      else out.say(null);
    };
  },
});
export default def;
