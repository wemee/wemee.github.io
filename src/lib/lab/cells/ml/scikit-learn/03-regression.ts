import { clamp, damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { axes, dot, SANS, type Ctx } from '@/lib/lab/plot';
import { CURVE } from '@/lib/lab/sklearn/data';
import { polyfit, r2 } from '@/lib/lab/sklearn/models';

const at = (ids: number[]) => ({ x: ids.map((i) => CURVE.x[i]), y: ids.map((i) => CURVE.y[i]) });
export const SEEN = at(CURVE.train);
export const NEW = at(CURVE.x.map((_, i) => i).filter((i) => !CURVE.train.includes(i)));
const MOST = SEEN.x.length - 1;

export interface Fit {
  f: (x: number) => number;
  seen: number;
  fresh: number;
}
/** 一到九次，開頁時一次算完 */
export const FITS: Fit[] = Array.from({ length: MOST }, (_, k) => {
  const f = polyfit(SEEN.x, SEEN.y, k + 1, [0, 10]);
  return { f, seen: r2(SEEN.y, SEEN.x.map(f)), fresh: r2(NEW.y, NEW.x.map(f)) };
});

const N = 180;
const XS = Array.from({ length: N + 1 }, (_, i) => (i / N) * 10);
const Y: [number, number] = [-11, 40];
/** 第 i 個新點什麼時候落下來，左邊的先 */
const LATE = NEW.x.map((x) => x * 0.035);

export interface View {
  degree: number;
  peek: boolean;
  /** 線現在的高度與速度：每一點都是一根彈簧，換次數的時候會甩 */
  y: Float64Array;
  v: Float64Array;
  /** 沒看過的點落下來幾秒了 */
  fall: number;
  seen: number;
  fresh: number;
  /** 走過哪幾次 */
  been: Set<number>;
}
export const calm = (degree: number, peek = false): View => ({
  degree,
  peek,
  y: Float64Array.from(XS, FITS[degree - 1].f),
  v: new Float64Array(N + 1),
  fall: peek ? 9 : 0,
  seen: FITS[degree - 1].seen,
  fresh: FITS[degree - 1].fresh,
  been: new Set([degree]),
});

export const wide = (w: number) => w >= 620;
const C_SEEN = INK.cyan;
const C_NEW = INK.orange;
const minus = (v: number, d = 2) => v.toFixed(d).replace('-', '−');

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const side = wide(w) ? 236 : 0;
  const foot = side ? 0 : 64;
  const ax = axes(ctx, { box: [0, 0, w - side, h - foot], x: [0, 10], y: Y, yticks: [0, 20, 40], xticks: [0, 2, 4, 6, 8, 10] });
  const height = (x: number) => {
    const i = clamp((x / 10) * N, 0, N - 1e-6);
    const k = Math.floor(i);
    return v.y[k] + (v.y[k + 1] - v.y[k]) * (i - k);
  };
  const [bx, by, bw, bh] = ax.inner;

  // 殘差：每一點離線多遠
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx, by - 4, bw + 6, bh + 4);
  ctx.clip();
  const sticks = (xs: number[], ys: number[], color: string, on: (i: number) => number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    xs.forEach((x, i) => {
      const grow = on(i);
      if (grow <= 0) return;
      ctx.beginPath();
      ctx.moveTo(ax.px(x), ax.py(ys[i]));
      ctx.lineTo(ax.px(x), ax.py(ys[i] + (height(x) - ys[i]) * grow));
      ctx.stroke();
    });
  };
  if (v.peek) sticks(NEW.x, NEW.y, C_NEW, (i) => clamp((v.fall - LATE[i] - 0.45) * 4, 0, 1));
  sticks(SEEN.x, SEEN.y, C_SEEN, () => 1);

  ctx.lineJoin = 'round';
  for (const [color, width] of [[INK.bg, 11], [INK.white, 5]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    XS.forEach((x, i) => ctx.lineTo(ax.px(x), ax.py(v.y[i])));
    ctx.stroke();
  }

  if (v.peek) {
    NEW.x.forEach((x, i) => {
      const t = clamp((v.fall - LATE[i]) / 0.5, 0, 1);
      if (!t) return;
      // 掉下來彈一下
      const bounce = t < 0.7 ? (t / 0.7) ** 2 : 1 - Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.06;
      const y = by - 12 + (ax.py(NEW.y[i]) - by + 12) * bounce;
      dot(ctx, ax.px(x), y, side ? 4.2 : 3.4, 'o', C_NEW, INK.bg);
    });
  }
  ctx.restore();
  SEEN.x.forEach((x, i) => dot(ctx, ax.px(x), ax.py(SEEN.y[i]), side ? 8 : 6.5, 'o', C_SEEN, INK.bg));

  const score = (label: string, value: string, color: string, x: number, y: number, size: number) => {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `15px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(label, x, y);
    ctx.font = `800 ${size}px ${SANS}`;
    ctx.fillStyle = color;
    ctx.fillText(value, x - 2, y + size * 0.98);
  };
  const fresh = v.peek ? minus(v.fresh) : '？';
  if (!side) {
    score(`看過的 ${SEEN.x.length} 筆`, minus(v.seen), C_SEEN, 4, h - foot + 26, 34);
    score(`沒看過的 ${NEW.x.length} 筆`, fresh, v.peek ? C_NEW : INK.faint, w * 0.5, h - foot + 26, 34);
    return ax;
  }
  const x = w - side + 34;
  score(`看過的 ${SEEN.x.length} 筆，R²`, minus(v.seen), C_SEEN, x, 18, 50);
  score(`沒看過的 ${NEW.x.length} 筆，R²`, fresh, v.peek ? C_NEW : INK.faint, x, 104, 50);

  // 走過的每一次，兩個分數各是多少
  const top = 184;
  const small = axes(ctx, { box: [x - 8, top, side - 26, h - top], x: [0.6, MOST + 0.4], y: [-1.5, 1.1], xticks: [1, 3, 5, 7, 9], yticks: [-1, 0, 1], xlabel: 'degree' });
  const all = FITS.map((_, i) => i + 1).filter((d) => v.been.has(d));
  for (const [key, color] of [['fresh', C_NEW], ['seen', C_SEEN]] as const) {
    if (key === 'fresh' && !v.peek) continue;
    const ys = FITS.map((f, i) => (v.been.has(i + 1) ? f[key] : NaN));
    small.line(FITS.map((_, i) => i + 1), ys, { color, width: 2 });
    small.scatter(all, all.map((d) => FITS[d - 1][key]), { color, r: (i) => (all[i] === v.degree ? 5.5 : 3) });
  }
  return ax;
}

export default defineCell({
  ask: '分數越高，就猜得越準嗎？',
  invite: '把 `PolynomialFeatures` 的數字一路往右拖，看線和分數。',
  code: `
    poly = make_pipeline(StandardScaler(), PolynomialFeatures([[degree]]), LinearRegression())
    poly.fit(X, y_curve)   # 只給它看 10 筆
    plt.plot(xs, poly.predict(xs), color="red", lw=2, label="degree-2 fit")

    print(f"多項式擬合 R²: {poly.score(X, y_curve):.3f}")
    [[peek|print(f"沒看過的 R²: {poly.score(X_new, y_new):.3f}")]]
  `,
  params: {
    degree: num(2, { min: 1, max: MOST, label: '多項式幾次' }),
    peek: snip(false, { label: '拿沒看過的 70 筆來打分數' }),
  },
  height: 330,
  demo: [{ set: 'degree', to: 9, ms: 2200, hold: 1100 }],
  note: '資料照 notebook 的種子造的：一條二次曲線加雜訊，共 80 筆。這裡只拿 10 筆去 fit，另外 70 筆藏起來。先標準化，是因為 x 的九次方大到會算不準。',
  leaves: '管線裡多塞了一個 StandardScaler()，它到底做了什麼？',

  run(out) {
    const view = calm(out.values.degree, out.values.peek);
    const stage = out.canvas({ height: (w) => (wide(w) ? [290, 350] : [290, 380]), label: '多項式迴歸' }, (ctx, w, h) => draw(ctx, w, h, view));
    out.loop((dt) => {
      const to = FITS[view.degree - 1];
      let busy = 0;
      if (out.reduced) view.y = Float64Array.from(XS, to.f);
      else {
        for (let i = 0; i <= N; i++) {
          const gap = to.f(XS[i]) - view.y[i];
          // 右邊的彈簧軟一點，看起來像從左邊甩過去
          view.v[i] += (gap * (420 - i * 1.3) - view.v[i] * 17) * dt;
          view.y[i] += view.v[i] * dt;
          busy = Math.max(busy, Math.abs(gap), Math.abs(view.v[i]) / 20);
        }
      }
      if (view.peek) view.fall += out.reduced ? 9 : dt;
      view.seen = out.reduced ? to.seen : damp(view.seen, to.seen, 16, dt);
      view.fresh = out.reduced ? to.fresh : damp(view.fresh, to.fresh, 12, dt);
      const still = busy < 0.02 && Math.abs(view.seen - to.seen) + Math.abs(view.fresh - to.fresh) < 0.002;
      if (still) ({ seen: view.seen, fresh: view.fresh } = to);
      if (still && (!view.peek || view.fall > 1.4)) return false;
    });

    return (v, changed) => {
      const { seen, fresh } = FITS[v.degree - 1];
      if (v.peek && !view.peek) {
        view.fall = 0;
        view.fresh = 1;
        sound.noise({ release: 0.35, gain: 0.05, filter: { freq: 1800, to: 700 }, id: 'rain' });
      }
      view.degree = v.degree;
      view.peek = v.peek;
      view.been.add(v.degree);
      stage.label = `${v.degree} 次多項式，看過的 R² 是 ${seen.toFixed(2)}${v.peek ? `，沒看過的是 ${fresh.toFixed(2)}` : ''}`;

      if (v.peek) {
        if (fresh < 0) out.say(`看過的 ${minus(seen)}，沒看過的 ${minus(fresh)}。負的：比每題都猜平均還爛。`);
        else if (v.degree === 2) out.say(`2 次考得最好：${minus(fresh)}。資料本來就是二次的，再彎都是在描雜訊。`);
        else if (v.degree === 1) out.say('直線太硬，兩邊都考不好。這叫 underfitting。');
        else out.say(`看過的 ${minus(seen)}，沒看過的 ${minus(fresh)}。兩個分數越離越遠。`);
      } else if (v.degree === MOST) out.say('滿分，線穿過每一點。把最後一行點亮，換沒看過的來考。');
      else if (changed.includes('degree') && v.degree > 4) out.say(`R² ${minus(seen)}，又更高了。這條線，你敢拿來猜新的 x 嗎？`);
      else if (changed.includes('degree')) out.say(`R² ${minus(seen)}。再多給它幾次方，看會怎樣。`);
      else out.say(null);
    };
  },
});
