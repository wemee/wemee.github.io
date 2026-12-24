import { damp } from '@/lib/kit';
import { TAB } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { comma, frame, isHome, pad, polyline, sheet, thumbTall, type Mark } from '@/lib/lab/mpl';
import { PAPER, ticks, type Ctx } from '@/lib/lab/plot';

/** x = np.arange(1, stop)，y = base ** x */
export const series = (stop: number, base: number) => Array.from({ length: stop - 1 }, (_, i) => ({ x: i + 1, y: base ** (i + 1) }));
/** 第一個超過最高點一成的日子：x[np.argmax(y > y.max() * 0.1)] */
export const takeOff = (pts: { x: number; y: number }[]) => pts.find((p) => p.y > pts[pts.length - 1].y * 0.1)!.x;

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const power = (e: number) => `10${[...String(e)].map((d) => SUP[Number(d)]).join('')}`;

export interface View {
  /** 都是連續的，拖的時候軸才會滑過去 */
  stop: number;
  base: number;
  /** 0 是等距、1 是對數 */
  log: number;
  day: number;
  hot: number | null;
}

export function draw(ctx: Ctx, w: number, h: number, v: View, thumb = false) {
  const s = thumb ? 19 : w < 640 ? 12 : 14;
  const { log } = v;
  sheet(ctx, [0, 0, w, h]);
  const last = v.stop - 1;
  const max = v.base ** last;
  const [lo, hi] = pad(v.base, max);
  const [la, lb] = pad(Math.log10(v.base), Math.log10(max));
  /** 資料 → 框裡的高度 0～1。兩把尺之間直接內插，切換時每個點走自己的路 */
  const at = (y: number) => (1 - log) * ((y - lo) / (hi - lo)) + log * (y > 0 ? (Math.log10(y) - la) / (lb - la) : -1);

  const box: [number, number, number, number] = [s * 5, s * 1.8, w - s * 6.3, h - s * 3.8];
  const lin = ticks(lo, hi, Math.max(3, Math.floor(box[3] / (s * 3))));
  // 數字太大時 matplotlib 把 1e6 這種倍數提到軸的上面
  const exp = max >= 1e6 ? Math.floor(Math.log10(lin[lin.length - 1] || 1)) : 0;
  const digits = Math.max(0, ...lin.map((y) => (String(Number((y / 10 ** exp).toFixed(6))).split('.')[1] ?? '').length));
  const decades = Math.floor(lb) - Math.ceil(la) + 1;
  const stride = Math.max(1, Math.ceil(decades / Math.max(3, Math.floor(box[3] / (s * 2.2)))));
  const yticks: Mark[] = [];
  // 舊的刻度先淡掉，新的才出來，不然中途會疊字
  const [old, fresh] = [1 - 2.2 * log, 2.2 * log - 1.2];
  if (old > 0) for (const y of lin) yticks.push([at(y), (y / 10 ** exp).toFixed(digits), old]);
  if (fresh > 0) for (let e = Math.ceil(la); e <= lb; e++) if (e % stride === 0) yticks.push([at(10 ** e), power(e), fresh]);
  const step = last > 20 ? 5 : last > 10 ? 2 : 1;
  const xticks: Mark[] = Array.from({ length: Math.floor(last / step) }, (_, i) => [(i + 1) * step, String((i + 1) * step)]);

  const ax = frame(ctx, { box, x: pad(1, last), y: [0, 1], xticks, yticks, size: s });
  ctx.font = `${s}px ${PAPER}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (exp && old > 0) {
    ctx.globalAlpha = old;
    ctx.fillStyle = '#000';
    ctx.fillText(`1e${exp}`, ax.box[0], ax.box[1] - s * 0.4);
    ctx.globalAlpha = 1;
  }
  // 對數軸的小刻度：2、3、4……越往上越擠
  if (fresh > 0 && decades <= 7) {
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 0.8;
    ctx.globalAlpha = fresh;
    ctx.beginPath();
    for (let e = Math.floor(la); e <= lb; e++) {
      for (let m = 2; m < 10; m++) {
        const f = at(m * 10 ** e);
        if (f < 0 || f > 1) continue;
        ctx.moveTo(ax.box[0], ax.py(f));
        ctx.lineTo(ax.box[0] - s * 0.2, ax.py(f));
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const pts = series(Math.floor(v.stop + 1e-6), v.base);
  const xs = [...pts.map((p) => p.x), last].map(ax.px);
  const ys = [...pts.map((p) => p.y), max].map((y) => ax.py(at(y)));
  ax.clip(() => {
    const dx = ax.px(v.day);
    polyline(ctx, [dx, dx], [ax.box[1], ax.box[1] + ax.box[3]], { color: '#000', width: 1.3, style: '--' });
    polyline(ctx, xs, ys, { color: TAB[0], width: s * 0.16 });
  });
  ctx.fillStyle = TAB[0];
  xs.forEach((x, i) => {
    ctx.beginPath();
    ctx.arc(x, ys[i], s * 0.32, 0, 7);
    ctx.fill();
  });
  ax.edge();

  const text = `day ${Math.round(v.day)}`;
  const flip = v.day < last * 0.35;
  ctx.fillStyle = '#000';
  ctx.textAlign = flip ? 'left' : 'right';
  ctx.fillText(text, ax.px(v.day) + (flip ? s * 0.6 : -s * 0.6), ax.box[1] + s * 1.6);

  const hot = v.hot === null ? null : pts[Math.max(0, Math.min(pts.length - 1, v.hot))];
  if (hot) {
    const [x, y] = [ax.px(hot.x), ax.py(at(hot.y))];
    const label = `${comma(hot.y, hot.y < 100 && hot.y % 1 ? 1 : 0)}`;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, s * 0.6, 0, 7);
    ctx.stroke();
    ctx.font = `700 ${s}px ${PAPER}`;
    const tw = ctx.measureText(label).width;
    const tx = Math.min(Math.max(x, ax.box[0] + tw / 2 + 8), ax.box[0] + ax.box[2] - tw / 2 - 8);
    const ty = y - s > ax.box[1] + s * 1.4 ? y - s * 1.1 : y + s * 1.9;
    ctx.fillStyle = 'rgb(255 255 255 / 0.9)';
    ctx.fillRect(tx - tw / 2 - 4, ty - s, tw + 8, s * 1.35);
    ctx.fillStyle = TAB[0];
    ctx.textAlign = 'center';
    ctx.fillText(label, tx, ty);
  }
  return ax;
}

export default defineCell({
  ask: '它是從第幾天開始失控的？',
  // 不寫死第幾天：示範和拖過之後，虛線都不在第 7 天
  invite: '虛線標出失控的那天。把 `arange` 的黃字往右拖，多看幾天。',
  code: `
    x = np.arange(1, [[stop]])
    y = [[base]] ** x  # 指數成長
    day = x[np.argmax(y > y.max() * 0.1)]  # 第一個超過一成的

    fig, ax = plt.subplots(figsize=(7, 4))
    ax.plot(x, y, marker="o", color="tab:blue")
    ax.axvline(day, ls="--", color="k")
    ax.set_yscale("[[scale]]")
    plt.show()
  `,
  params: {
    stop: num(11, { min: 6, max: 31, label: '看到哪一天為止（不含）' }),
    base: num(2, { min: 1.2, max: 3, step: 0.1, label: '每天變成前一天的幾倍' }),
    scale: pick('linear', ['linear', 'log'], { label: 'y 軸用哪一種尺' }),
  },
  height: 330,
  demo: [{ set: 'stop', to: 15, ms: 1300, hold: 900 }],
  note: '「失控」我用最簡單的算法：第一個超過最高點一成的日子。虛線旁邊的 day 是我加上去的字，matplotlib 只會畫線。',
  leaves: '軸都對了。但只要標題打中文，圖上就會冒出一排方塊？',

  run(out) {
    const home = { ...out.values };
    const goal = () => ({ stop: out.values.stop, base: out.values.base, log: out.values.scale === 'log' ? 1 : 0, day: takeOff(series(out.values.stop, out.values.base)) });
    const view: View = { ...goal(), hot: null };
    let ax: ReturnType<typeof draw>;
    const stage = out.canvas({ height: (w) => (out.thumb ? thumbTall(out.el) : w < 640 ? [260, 300] : [262, 350]), label: '指數成長' }, (ctx, w, h) => {
      ax = draw(ctx, w, h, view, out.thumb);
    });
    out.loop((dt) => {
      const to = goal();
      let gap = 0;
      for (const [k, rate] of [['stop', 16], ['base', 16], ['log', 7], ['day', 14]] as const) {
        view[k] = damp(view[k], to[k], out.reduced ? 1e3 : rate, dt);
        if (Math.abs(view[k] - to[k]) < 0.002) view[k] = to[k];
        gap += Math.abs(view[k] - to[k]);
      }
      if (!gap) return false;
    });
    stage.hover((p) => {
      view.hot = p && p.x > ax.box[0] - 10 ? Math.round(((p.x - ax.px(1)) / (ax.px(2) - ax.px(1)))) : null;
    });

    return (v, changed) => {
      const pts = series(v.stop, v.base);
      const day = takeOff(pts);
      const last = v.stop - 1;
      stage.label = `每天乘 ${v.base}，畫到第 ${last} 天，${v.scale === 'log' ? '對數' : '等距'}的 y 軸，虛線在第 ${day} 天`;
      if (v.scale === 'log') {
        if (changed.includes('base') && changed.length === 1) out.say(`每天乘 ${v.base}，還是直線，只是斜率不一樣。`);
        else out.say(`一條直線，沒有哪一天特別。每天都是乘 ${v.base}，從第 1 天就是了。`);
      } else if (isHome(v, home)) out.say(null);
      else if (changed.includes('scale')) out.say(`換回等距的尺，它又說是第 ${day} 天。資料沒變，是尺讓它看起來有起飛。`);
      else if (changed.includes('base') || v.stop === home.stop) {
        out.say(v.base < 1.5 && v.stop <= home.stop ? `每天只多 ${Math.round((v.base - 1) * 100)}%，看起來還好？把天數往右拖就知道。` : `換成乘 ${v.base}，虛線在第 ${day} 天。乘多少都有一天看起來像起飛。`);
      } else if (v.stop > home.stop && v.base === home.base) out.say(`現在變成第 ${day} 天，剛才的第 7 天平了。把 \`linear\` 點成 \`log\` 看看。`);
      else out.say(`看到第 ${last} 天，就說是第 ${day} 天。它跟著你停的地方走。`);
    };
  },
});
