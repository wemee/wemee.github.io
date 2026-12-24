import { damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { axes, SANS, type Ctx } from '@/lib/lab/plot';
import { coast, trace } from '@/lib/lab/sklearn/coast';
import { IRIS } from '@/lib/lab/sklearn/data';
import { knn, score } from '@/lib/lab/sklearn/models';
import { css, grip, HUE, keepIn, mark, TINT, wide } from '@/lib/lab/sklearn/plane';

const X_train = IRIS.train.map((i) => IRIS.sepal[i]);
const y_train = IRIS.train.map((i) => IRIS.y[i]);
const X_test = IRIS.test.map((i) => IRIS.sepal[i]);
const y_test = IRIS.test.map((i) => IRIS.y[i]);
const N = X_train.length;

const X: [number, number] = [4.05, 8.15];
const Y: [number, number] = [1.85, 4.6];
export const KS = [1, 3, 5, 7, 9, 11, 15, 21, 31, 51, 75, N];

/** 平面切成很多小格，每格先把 112 朵花由近到遠排好；之後換 k、換標籤只要重數前 k 個 */
export interface Sea {
  cols: number;
  rows: number;
  order: Uint8Array;
}
export function survey(cols: number, rows: number, [x0, x1] = X, [y0, y1] = Y): Sea {
  const order = new Uint8Array(cols * rows * N);
  const far = new Float64Array(N);
  for (let r = 0, base = 0; r < rows; r++) {
    const y = y1 - ((r + 0.5) / rows) * (y1 - y0);
    for (let c = 0; c < cols; c++, base += N) {
      const x = x0 + ((c + 0.5) / cols) * (x1 - x0);
      for (let i = 0; i < N; i++) {
        const d = (X_train[i][0] - x) ** 2 + (X_train[i][1] - y) ** 2;
        let at = i;
        while (at > 0 && far[at - 1] >= d) {
          far[at] = far[at - 1];
          order[base + at] = order[base + at - 1];
          at--;
        }
        far[at] = d;
        order[base + at] = i;
      }
    }
  }
  return { cols, rows, order };
}

/** 每一格看最近的 k 朵，票數一樣給編號小的 */
export function rule({ cols, rows, order }: Sea, y: ArrayLike<number>, k: number): Uint8Array {
  const out = new Uint8Array(cols * rows);
  for (let p = 0, base = 0; p < out.length; p++, base += N) {
    let [a, b, c] = [0, 0, 0];
    for (let i = 0; i < k; i++) {
      const who = y[order[base + i]];
      if (who === 0) a++;
      else if (who === 1) b++;
      else c++;
    }
    out[p] = a >= b && a >= c ? 0 : b >= c ? 1 : 2;
  }
  return out;
}

const wrongly = (i: number, label: number) => y_train.map((v, n) => (n === i ? label : v));
export const accuracy = (i: number, label: number, k: number) => score(knn(X_train, wrongly(i, label), k), X_test, y_test);

export interface View {
  i: number;
  wrong: number;
  k: number;
  hot: number | null;
  /** 畫出來的數字，滑過去的 */
  stolen: number;
}
interface Chart {
  key: string;
  /** 三塊地、和被騙走的那塊，各是幾圈海岸線 */
  land: [number, number][][][];
  loot: [number, number][][];
  share: number;
}

export function createChart() {
  let sea: Sea | null = null;
  let size = '';
  let last: Chart | null = null;
  /** 換了標籤或 k 才重畫地圖 */
  const redraw = ({ i, wrong, k }: Pick<View, 'i' | 'wrong' | 'k'>, sea: Sea): Chart => {
    const { cols, rows } = sea;
    const key = `${i}/${wrong}/${k}`;
    if (last?.key === key) return last;
    const now = rule(sea, wrongly(i, wrong), k);
    const honest = rule(sea, y_train, k);
    const taken = now.map((c, p) => Number(c !== honest[p]));
    last = { key, land: [0, 1, 2].map((c) => coast(now, cols, rows, c)), loot: coast(taken, cols, rows, 1), share: taken.reduce((a, b) => a + b, 0) / taken.length };
    return last;
  };
  const chart = {
    share: 0,
    /** 畫之前就要知道騙走多少，那句話才跟數字說同一件事。還沒量過海就沒有答案 */
    measure: (v: Pick<View, 'i' | 'wrong' | 'k'>): number | null => (sea ? redraw(v, sea).share : null),
    draw(ctx: Ctx, w: number, h: number, v: View) {
      const side = wide(w) ? 210 : 0;
      const foot = side ? 0 : 62;
      const ax = axes(ctx, { box: [0, 0, w - side, h - foot], x: X, y: Y, xlabel: '花萼長 cm', ylabel: '花萼寬 cm', yticks: [2, 3, 4] });
      const [bx, by, bw, bh] = ax.inner;
      const cell = side ? 3 : 2.5;
      const cols = Math.ceil(bw / cell);
      const rows = Math.ceil(bh / cell);
      if (size !== `${cols}/${rows}`) {
        size = `${cols}/${rows}`;
        sea = survey(cols, rows);
        last = null;
      }
      const map = redraw(v, sea!);
      chart.share = map.share;

      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, bw, bh);
      ctx.clip();
      map.land.forEach((land, k) => {
        ctx.fillStyle = css(HUE[k], 0.62);
        trace(ctx, land, bx, by, cell);
        ctx.fill();
        // 老地圖的畫法：沿著岸往內描幾圈，越裡面越淡
        ctx.save();
        ctx.clip();
        for (const [far, dim] of [[17, 0.5], [10, 0.34], [4.5, 0.12]] as const) {
          ctx.strokeStyle = css(HUE[k], dim);
          ctx.lineWidth = far * 2 + 1.4;
          ctx.stroke();
          ctx.strokeStyle = css(HUE[k], 0.62);
          ctx.lineWidth = far * 2 - 1.4;
          ctx.stroke();
        }
        ctx.strokeStyle = css(HUE[k]);
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();
      });
      // 被騙走的地：實心、白邊
      ctx.fillStyle = css(HUE[v.wrong]);
      trace(ctx, map.loot, bx, by, cell);
      ctx.fill();
      ctx.strokeStyle = INK.white;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      const r = side ? 3.8 : 3.2;
      X_train.forEach(([a, b], n) => n !== v.i && mark(ctx, ax.px(a), ax.py(b), n === v.hot ? r + 2.5 : r, y_train[n]));

      // 貼錯的那朵：插一支旗
      const [fx, fy] = [ax.px(X_train[v.i][0]), ax.py(X_train[v.i][1])];
      const flip = fx > bx + bw - 44 ? -1 : 1;
      ctx.strokeStyle = INK.well;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx, fy - 36);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(fx, fy - 37);
      ctx.lineTo(fx + 25 * flip, fy - 29);
      ctx.lineTo(fx, fy - 20);
      ctx.closePath();
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = TINT[v.wrong];
      ctx.fill();
      ctx.strokeStyle = INK.white;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx, fy - 36);
      ctx.stroke();
      mark(ctx, fx, fy, r + 1, v.wrong);
      grip(ctx, fx, fy, 12);

      const share = `${(v.stolen * 100).toFixed(1)}%`;
      const right = `${(accuracy(v.i, v.wrong, v.k) * 100).toFixed(1)}%`;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      if (side) {
        const x = w - side + 28;
        ctx.fillStyle = INK.white;
        ctx.font = `800 52px ${SANS}`;
        ctx.fillText(share, x - 2, by + 46);
        ctx.font = `15px ${SANS}`;
        ctx.fillStyle = INK.dim;
        ctx.fillText('的平面，被一張', x, by + 74);
        ctx.fillText('貼錯的標籤騙走', x, by + 95);
        ctx.font = `700 26px ${SANS}`;
        ctx.fillStyle = INK.text;
        ctx.fillText(right, x, by + bh - 26);
        ctx.font = `15px ${SANS}`;
        ctx.fillStyle = INK.dim;
        ctx.fillText('沒看過的花，猜對', x, by + bh - 2);
      } else {
        ctx.fillStyle = INK.white;
        ctx.font = `800 34px ${SANS}`;
        ctx.fillText(share, 0, h - 22);
        ctx.font = `700 22px ${SANS}`;
        ctx.fillStyle = INK.text;
        ctx.fillText(right, w * 0.56, h - 24);
        ctx.font = `13px ${SANS}`;
        ctx.fillStyle = INK.dim;
        ctx.fillText('的平面被騙走', 0, h - 3);
        ctx.fillText('沒看過的花，猜對', w * 0.56, h - 3);
      }
      return ax;
    },
  };
  return chart;
}

/** share：這張標籤真的騙走多少平面。同一個 k，有的花騙得到、有的騙不到，不能一句話帶過 */
export function verdict(k: number, share: number): string {
  const lost = `${(share * 100).toFixed(1)}%`;
  if (k === 1) {
    if (share >= 0.01) return '只問一個鄰居，鄰居說錯，整塊地就跟著錯。';
    if (lost === '0.0%') return '這朵旁邊擠滿了花，標籤貼錯也騙不到地。挑一朵站得開的。';
    return `這朵旁邊擠滿了花，它管的地很小，只騙走 ${lost}。挑一朵站得開的。`;
  }
  if (k <= 5) return share >= 0.01 ? `問 ${k} 個，還騙得走 ${lost}。再往右拖。` : `問 ${k} 個，一個人說謊就快騙不動了。再往右拖。`;
  if (k <= 31) return share >= 0.01 ? `問 ${k} 個還是被騙走 ${lost}：那一帶的票數本來就很接近。` : `問 ${k} 個，一張貼錯的標籤幾乎沒有用，岸也變平了。`;
  if (share >= 0.02) return `問到 ${k} 個，票數快打平，一張錯標籤又翻掉 ${lost}，猜對的也變少。`;
  return `問到 ${k} 個，連該有的彎都磨掉了，猜對的反而變少。`;
}

export default defineCell({
  ask: '貼錯一張標籤，騙得走多少地？',
  invite: '點別朵花，它的標籤就被貼錯。再把 `n_neighbors` 往右拖。',
  code: `
    y_train[[[i]]] = [[wrong]]  # 有人把這朵花的標籤貼錯了

    model = KNeighborsClassifier(n_neighbors=[[k]]).fit(X_train, y_train)
    Z = model.predict(np.c_[xx.ravel(), yy.ravel()]).reshape(xx.shape)
    ax.contourf(xx, yy, Z, alpha=0.3, cmap="viridis")
  `,
  params: {
    i: num(84, { min: 0, max: N - 1, label: '貼錯第幾朵花' }),
    wrong: num(0, { min: 0, max: 2, label: '貼成哪一種：0 山鳶尾、1 變色鳶尾、2 北美鳶尾' }),
    k: num(1, { values: KS, label: '看幾個鄰居' }),
  },
  height: 320,
  demo: [
    { set: 'k', to: 9, ms: 1500, hold: 900 },
    { set: 'k', to: 1, ms: 900, hold: 500 },
  ],
  note: '用花萼的長和寬，三種花混得比較兇，邊界比較好看；notebook 用的是花瓣。實心那塊是「標籤貼對」和「貼錯」兩次預測不一樣的地方。',
  leaves: '分得出是哪一種了。如果要猜的不是種類，是一個數字呢？',

  run(out) {
    keepIn(out);
    const chart = createChart();
    const view: View = { ...out.values, hot: null, stolen: 0 };
    let ax: ReturnType<typeof chart.draw> | undefined;
    const stage = out.canvas({ height: (w) => (wide(w) ? [280, 340] : [280, 360]), label: '花萼平面上的決策邊界' }, (ctx, w, h) => {
      ax = chart.draw(ctx, w, h, view);
      if (out.reduced) view.stolen = chart.share;
    });
    out.loop((dt) => {
      const gap = chart.share - view.stolen;
      view.stolen = Math.abs(gap) < 0.0004 ? chart.share : damp(view.stolen, chart.share, 16, dt);
      if (view.stolen === chart.share) return false;
    });

    const pick = (p: { x: number; y: number }, reach: number): number | null => {
      if (!ax) return null;
      let best: number | null = null;
      let least = reach;
      X_train.forEach(([a, b], n) => {
        const d = Math.hypot(ax!.px(a) - p.x, ax!.py(b) - p.y);
        if (d < least) [best, least] = [n, d];
      });
      return best;
    };
    const plant = (n: number | null) => {
      if (n === null || n === out.values.i) return;
      // 貼成它本來的答案就不叫貼錯
      if (y_train[n] === out.values.wrong) out.set('wrong', (out.values.wrong + (y_train[n] ? 2 : 1)) % 3);
      out.set('i', n);
      sound.pluck(['C4', 'E4', 'G4'][out.values.wrong], { gain: 0.12, id: 'plant' });
    };
    let dragging = false;
    stage.drag({
      start: (p) => (dragging = !!ax && Math.hypot(p.x - ax.px(X_train[view.i][0]), p.y - ax.py(X_train[view.i][1])) < 26),
      move: (p) => plant(pick(p, 60)),
      end: () => (dragging = false),
    });
    stage.tap((p) => !dragging && plant(pick(p, 28)));
    stage.hover((p) => {
      view.hot = p && pick(p, 16);
      stage.canvas.style.cursor = view.hot === null ? '' : view.hot === view.i ? 'grab' : 'pointer';
      out.light(view.hot === view.i ? 'i' : null);
    });

    return (v) => {
      Object.assign(view, v);
      const honest = y_train[v.i] === v.wrong;
      stage.label = `k = ${v.k}，第 ${v.i} 朵花的標籤${honest ? '沒貼錯' : '貼錯'}，準確率 ${(accuracy(v.i, v.wrong, v.k) * 100).toFixed(1)}%`;
      if (v.k >= N) out.say(`${N} 朵全都問，票數永遠一樣：不管哪朵花，答案都是同一種。`);
      else if (honest) out.say('這是它本來的種類，沒有貼錯，一塊地都沒騙到。');
      else {
        const share = chart.measure(v);
        out.say(share === null ? null : verdict(v.k, share));
      }
    };
  },
});
