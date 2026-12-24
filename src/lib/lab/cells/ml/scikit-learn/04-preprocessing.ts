import { sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { WINE } from '@/lib/lab/sklearn/data';
import { argmax, knn, nearest, score, type Pt } from '@/lib/lab/sklearn/models';
import { css, grip, HUE, mark, TINT, WORD } from '@/lib/lab/sklearn/plane';

const pick = <T>(ids: number[], v: T[]) => ids.map((i) => v[i]);
/** [脯胺酸, 酒精]：一個幾百、一個十幾 */
const both = WINE.proline.map((p, i) => [p, WINE.alcohol[i]] as Pt);
const X_train = pick(WINE.train, both);
const y_train = pick(WINE.train, WINE.y);
const X_test = pick(WINE.test, both);
const y_test = pick(WINE.test, WINE.y);

const stats = ([0, 1] as const).map((k) => {
  const v = X_train.map((p) => p[k]);
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return { mean, std: Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) };
});
/** StandardScaler：只看訓練集算平均與標準差 */
export const scale = ([a, b]: Pt): Pt => [(a - stats[0].mean) / stats[0].std, (b - stats[1].mean) / stats[1].std];

const spaces = { raw: { train: X_train, test: X_test }, scaled: { train: X_train.map(scale), test: X_test.map(scale) } };
const space = (on: boolean) => spaces[on ? 'scaled' : 'raw'];
export const near = (i: number, on: boolean) => nearest(space(on).train, ...space(on).test[i], 5);
export const accuracy = (on: boolean) => score(knn(space(on).train, y_train), space(on).test, y_test);
export const guess = (ids: number[]) => {
  const n = [0, 0, 0];
  ids.forEach((i) => n[y_train[i]]++);
  return argmax(n);
};
const ACC = { true: accuracy(true), false: accuracy(false) };

/** 開了標準化以後，五個鄰居留下幾個。沒換人就沒有紅線，不能提它 */
export const verdict = (kept: number) =>
  kept === 5
    ? '這瓶剛好，兩種量法挑到同樣五個鄰居。換一瓶，多半就不是了。'
    : kept >= 3
      ? `這瓶兩種量法差不多，五個鄰居只換掉 ${5 - kept} 個。換一瓶看看。`
      : kept
        ? `原來的五個鄰居只剩 ${kept} 個。紅線那頭，是只看脯胺酸挑來的。`
        : '五個鄰居全換人了。紅線那頭，是只看脯胺酸挑來的。';

export interface View {
  on: boolean;
  i: number;
  /** 0＝原本的尺度（一條線），1＝標準化（一片） */
  u: number;
  v: number;
}

/** 圖和六瓶酒左右並排。這堂比別堂早並排：疊起來的話，那團酒在平板上只剩手掌大 */
const beside = (w: number) => w >= 540;
/** 六瓶酒的欄位再擠也要這麼寬 */
const PANEL = 290;

/** 兩種尺度各自把點放在哪。橫的直的永遠用同一把尺，因為 KNN 就是這樣量距離的 */
export function layout(w: number, h: number) {
  const big = beside(w);
  const left = big ? Math.max(w * 0.42, Math.min(h * 1.16, w - PANEL)) : 0;
  const size = big ? Math.min(h, left / 1.16) : Math.min(h - 142, w * 0.66);
  const cloud = { cx: big ? size * 0.58 : w * 0.56, cy: big ? h / 2 : size / 2, s: size / 5.1 };
  const rope = { cx: w / 2, cy: big ? h * 0.2 : size * 0.42, s: (w - 26) / (1680 - 278) };
  const mid = (1680 + 278) / 2;
  return {
    big,
    left,
    size,
    rope,
    cloud,
    place(p: Pt, u: number): [number, number] {
      const [a, b] = scale(p);
      const line = [rope.cx + (p[0] - mid) * rope.s, rope.cy - (p[1] - stats[1].mean) * rope.s];
      const spread = [cloud.cx + (a - 0.35) * cloud.s, cloud.cy - (b + 0.05) * cloud.s];
      return [line[0] + (spread[0] - line[0]) * u, line[1] + (spread[1] - line[1]) * u];
    },
  };
}

/** 一支酒瓶，cx 是中線、y 是瓶底 */
function bottle(ctx: Ctx, cx: number, y: number, h: number, k: number, own = false) {
  const w = h * 0.3;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, y);
  ctx.lineTo(cx - w / 2, y - h * 0.52);
  ctx.quadraticCurveTo(cx - w / 2, y - h * 0.66, cx - w * 0.17, y - h * 0.72);
  ctx.lineTo(cx - w * 0.17, y - h);
  ctx.lineTo(cx + w * 0.17, y - h);
  ctx.lineTo(cx + w * 0.17, y - h * 0.72);
  ctx.quadraticCurveTo(cx + w / 2, y - h * 0.66, cx + w / 2, y - h * 0.52);
  ctx.lineTo(cx + w / 2, y);
  ctx.closePath();
  ctx.fillStyle = css(HUE[k]);
  ctx.fill();
  ctx.fillStyle = own ? INK.touch : TINT[k];
  ctx.fillRect(cx - w / 2, y - h * 0.4, w, h * 0.24);
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const at = layout(w, h);
  const now = near(v.i, v.on);
  const old = near(v.i, false);
  const me = at.place(X_test[v.i], v.u);
  const pos = X_train.map((p) => at.place(p, v.u));

  // 選鄰居的圈圈：同一把尺，所以真的是圓的
  const far = Math.hypot(pos[now[4]][0] - me[0], pos[now[4]][1] - me[1]);
  const settled = Math.abs(v.u - Number(v.on)) < 0.02;

  const thread = (i: number, color: string, width: number, dash: number[] = []) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(...me);
    ctx.lineTo(...pos[i]);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const r = at.big ? 4.6 : 3.8;
  if (!v.on && v.u < 0.3) {
    // 那條線有多扁，量給你看
    ctx.strokeStyle = INK.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(at.rope.cx - w / 2 + 6, at.rope.cy + 0.5);
    ctx.lineTo(at.rope.cx + w / 2 - 6, at.rope.cy + 0.5);
    ctx.stroke();
  }
  if (v.on) old.filter((i) => !now.includes(i)).forEach((i) => thread(i, INK.red, 2, [5, 5]));
  pos.forEach(([x, y], i) => !now.includes(i) && mark(ctx, x, y, r, y_train[i]));
  now.forEach((i) => thread(i, INK.white, 2.5));
  now.forEach((i) => mark(ctx, ...pos[i], r + 2, y_train[i], INK.white));
  if (settled && v.on) {
    ctx.strokeStyle = INK.faint;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(...me, far + r + 5, 0, 7);
    ctx.stroke();
  }
  dot(ctx, ...me);
  grip(ctx, ...me, 11);

  words(ctx, h, v.u, at);
  panel(ctx, w, h, v, at, now);
  return { at, me };
}

const span = (k: 0 | 1, d: number) => {
  const col = X_train.map((p) => p[k]);
  return `${Math.min(...col).toFixed(d)} 到 ${Math.max(...col).toFixed(d)}`;
};
/** 兩軸是什麼。塌成一條線的時候，把兩邊的範圍寫出來 */
function words(ctx: Ctx, h: number, u: number, { big, left, rope, cloud, size }: ReturnType<typeof layout>) {
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `${left > 300 ? 15 : 14}px ${SANS}`;
  ctx.fillStyle = INK.text;
  const top = rope.cy + (big ? 58 : 44);
  const gap = big ? 25 : 22;
  ctx.globalAlpha = Math.max(0, 1 - u * 5);
  ctx.fillText(`左右：脯胺酸，${span(0, 0)}`, 0, top);
  ctx.fillText(`上下：酒精，${span(1, 1)}`, 0, top + gap);
  ctx.fillStyle = INK.dim;
  ctx.fillText('同一把尺量，酒精就只剩這條線的粗細。', 0, top + gap * (big ? 2.4 : 2.1));
  ctx.globalAlpha = Math.max(0, u * 5 - 4);
  ctx.textAlign = 'right';
  ctx.fillText('脯胺酸 →', cloud.cx + size * 0.52, (big ? h : size) - 6);
  ctx.textAlign = 'left';
  if (big) ctx.fillText('↑ 酒精', 0, 18);
  ctx.restore();
}

const dot = (ctx: Ctx, x: number, y: number) => {
  ctx.fillStyle = INK.white;
  ctx.beginPath();
  ctx.arc(x, y, 6, 0, 7);
  ctx.fill();
};

/** 六瓶排開：你的，和它挑的五瓶。兩個欄位的數字並排，看得出它到底在比什麼 */
function panel(ctx: Ctx, w: number, h: number, v: View, { big, left }: ReturnType<typeof layout>, ids: number[]) {
  const span = w - left;
  const roomy = span >= 400;
  const top = big ? h * 0.33 : h - 136;
  const label = roomy ? 58 : 44;
  const own = roomy ? 66 : 50;
  const step = (span - label - own - 14) / 5;
  const tall = big ? Math.min(74, h * 0.23) : 46;
  const base = top + tall;
  const lines = big ? [base + 28, base + 52] : [base + 20, base + 38];
  ctx.textBaseline = 'alphabetic';
  const columns = [{ p: X_test[v.i], k: y_test[v.i], x: left + label + own / 2 }, ...ids.map((i, n) => ({ p: X_train[i], k: y_train[i], x: left + label + own + 14 + step * (n + 0.5) }))];
  ctx.font = `${roomy ? 14 : 13}px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.dim;
  ctx.fillText('酒精', left, lines[0]);
  ctx.fillText('脯胺酸', left, lines[1]);
  columns.forEach(({ p, k, x }, n) => {
    bottle(ctx, x, base, tall, k, !n);
    ctx.textAlign = 'center';
    [p[1].toFixed(1), String(p[0])].forEach((text, row) => {
      // 跟你的那瓶差超過半個標準差，就標出來
      const off = n > 0 && Math.abs(scale(p)[1 - row] - scale(columns[0].p)[1 - row]) > 0.75;
      ctx.font = `${n && !off ? '' : '700 '}${roomy ? 15 : 13}px ${MONO}`;
      ctx.fillStyle = off ? INK.red : n ? INK.text : INK.white;
      ctx.fillText(text, x, lines[row]);
    });
  });
  const said = guess(ids);
  const right = said === y_test[v.i];
  const names = ['甲', '乙', '丙'];
  ctx.textAlign = 'left';
  const vote = (y: number) => {
    const lead = roomy ? '最近的五瓶投票：' : '五瓶投票：';
    ctx.font = `${roomy ? 15 : 14}px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(lead, left, y);
    const after = left + ctx.measureText(lead).width;
    ctx.font = `700 ${roomy ? 15 : 14}px ${SANS}`;
    ctx.fillStyle = WORD[said];
    ctx.fillText(`${names[said]}種`, after, y);
    ctx.fillStyle = right ? INK.green : INK.red;
    ctx.fillText(right ? '猜對了' : `猜錯，它是${names[y_test[v.i]]}種`, big ? left : after + 38, big ? y + 24 : y);
  };
  const acc = `${(ACC[`${v.on}`] * 100).toFixed(1)}%`;
  ctx.fillStyle = INK.white;
  if (big) {
    vote(base + 92);
    ctx.textAlign = 'right';
    ctx.font = `800 ${roomy ? 54 : 44}px ${SANS}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(acc, w, base + 122);
    const wideAcc = ctx.measureText(acc).width;
    ctx.fillStyle = INK.dim;
    if (!roomy) {
      ctx.font = `13px ${SANS}`;
      ctx.fillText('45 瓶考下來', w, base + 80);
      return;
    }
    ctx.font = `15px ${SANS}`;
    ctx.fillText('45 瓶', w - wideAcc - 12, base + 98);
    ctx.fillText('考下來', w - wideAcc - 12, base + 119);
    return;
  }
  vote(h - 8);
  ctx.font = `800 34px ${SANS}`;
  ctx.fillStyle = INK.white;
  ctx.fillText(acc, -1, 30);
  ctx.font = `13px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText('45 瓶考下來', 0, 50);
}

export default defineCell({
  ask: '明明有兩個欄位，它怎麼只看一個？',
  invite: '點一下 `("scaler", StandardScaler())`，看那條線。',
  code: `
    pipe = Pipeline([
        [[on|("scaler", StandardScaler()),]]
        ("knn", KNeighborsClassifier()),
    ])
    pipe.fit(X_train, y_train)   # scaler 只在 train 上 fit，自動防洩漏
    pipe.predict(X_test[[ [[i]] ]])  # 換一瓶問
  `,
  params: {
    on: snip(false, { label: '標準化' }),
    i: num(19, { min: 0, max: X_test.length - 1, label: '第幾瓶測試的酒' }),
  },
  height: 330,
  demo: [{ set: 'on', to: true, hold: 1800 }],
  note: '每一點是一瓶酒，左右是脯胺酸、上下是酒精，橫的直的用同一把尺量，因為 KNN 算距離就是這樣算的。notebook 用全部 13 個欄位（77.8% → 93.3%），這裡只留兩個才畫得出來。',
  leaves: '84.4% 聽起來不錯。可是準確率這個數字，本身會不會騙人？',

  run(out) {
    const view: View = { ...out.values, u: Number(out.values.on), v: 0 };
    let made: ReturnType<typeof draw> | undefined;
    const stage = out.canvas({ height: (w) => (beside(w) ? [300, 350] : [330, 400]), label: '133 瓶酒' }, (ctx, w, h) => (made = draw(ctx, w, h, view)));
    out.loop((dt) => {
      const to = Number(view.on);
      if (out.reduced) view.u = to;
      const gap = to - view.u;
      // 散開時慢慢散，收回來像繃緊的弦，會抖
      view.v += (gap * (view.on ? 60 : 210) - view.v * (view.on ? 12 : 9)) * dt;
      view.u += view.v * dt;
      if (Math.abs(gap) < 0.0006 && Math.abs(view.v) < 0.004) {
        view.u = to;
        view.v = 0;
        return false;
      }
    });

    const closest = (p: { x: number; y: number }, reach: number) => {
      if (!made) return null;
      let best: number | null = null;
      let least = reach;
      X_test.forEach((q, n) => {
        const [x, y] = made!.at.place(q, view.u);
        const d = Math.hypot(x - p.x, y - p.y);
        if (d < least) [best, least] = [n, d];
      });
      return best;
    };
    let dragging = false;
    stage.drag({
      start: (p) => (dragging = !!made && Math.hypot(p.x - made.me[0], p.y - made.me[1]) < 28),
      move: (p) => {
        const n = closest(p, 90);
        if (n !== null) out.set('i', n);
      },
      end: () => (dragging = false),
    });
    stage.tap((p) => {
      const n = dragging ? null : closest(p, 40);
      if (n !== null) out.set('i', n);
    });
    stage.hover((p) => {
      const hot = !!p && !!made && Math.hypot(p.x - made.me[0], p.y - made.me[1]) < 24;
      stage.canvas.style.cursor = hot ? 'grab' : '';
      out.light(hot ? 'i' : null);
    });

    return (v, changed) => {
      if (v.on !== view.on && changed.includes('on')) {
        if (v.on) ['C4', 'G4', 'C5', 'E5'].forEach((n, i) => sound.pluck(n, { gain: 0.1, delay: i * 0.05 }));
        else sound.pluck('A2', { gain: 0.22 });
      }
      view.on = v.on;
      view.i = v.i;
      const now = near(v.i, v.on);
      const kept = now.filter((n) => near(v.i, false).includes(n)).length;
      stage.label = `${v.on ? '標準化之後，酒散成一片' : '沒有標準化，133 瓶酒擠成一條線'}。第 ${v.i} 瓶的五個鄰居猜它是第 ${guess(now) + 1} 種`;
      if (v.on) out.say(verdict(kept));
      else if (changed.includes('on')) out.say('又塌回一條線。在它眼裡，酒精差 1 度，就跟脯胺酸差 1 一樣。');
      else if (changed.includes('i')) out.say('鄰居的脯胺酸都差不多，酒精隨便。它只看得到橫的。');
      else out.say(null);
    };
  },
});
