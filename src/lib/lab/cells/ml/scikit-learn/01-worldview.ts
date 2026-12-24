import { clamp, damp } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { axes, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { IRIS } from '@/lib/lab/sklearn/data';
import { knn, logistic, replay, score, svc, tree, type Model } from '@/lib/lab/sklearn/models';
import { createScreen, css, grip, HUE, mark, TINT, wide, WORD, type Screen } from '@/lib/lab/sklearn/plane';

const { petal, y, train, test } = IRIS;
const X_train = train.map((i) => petal[i]);
const y_train = train.map((i) => y[i]);
const X_test = test.map((i) => petal[i]);
const y_test = test.map((i) => y[i]);

export const WHO = ['knn', 'logreg', 'tree', 'svc'] as const;
type Who = (typeof WHO)[number];
/** 不寫參數，手機的選單才放得下。邏輯迴歸 36 步就收斂，用不到 max_iter=1000；樹的 random_state=42 寫在 note */
const CODE: Record<Who, string> = {
  knn: 'KNeighborsClassifier()',
  logreg: 'LogisticRegression()',
  tree: 'DecisionTreeClassifier()',
  svc: 'SVC()',
};
const SHORT: Record<Who, string> = { knn: 'KNeighbors', logreg: 'Logistic', tree: 'Tree', svc: 'SVC' };
export const SPECIES = ['setosa', 'versicolor', 'virginica'];
const NAME = ['山鳶尾', '變色鳶尾', '北美鳶尾'];

const made = new Map<Who, Model>();
/** fit 過的就留著，換回來不用再算 */
export function fitted(who: Who): Model {
  let m = made.get(who);
  if (!m) made.set(who, (m = { knn: () => knn(X_train, y_train), logreg: () => logistic(X_train, y_train), tree: () => tree(replay(X_train, y_train, IRIS.tree)), svc: () => svc(X_train, y_train) }[who]()));
  return m;
}
export const accuracy = (who: Who) => score(fitted(who), X_test, y_test);

const X: [number, number] = [0.5, 7.4];
const Y: [number, number] = [-0.05, 2.75];

export interface View {
  screen: Screen;
  who: Who;
  /** 拖著的那朵花：花瓣長、寬 */
  flower: { x: number; y: number };
  /** 問過哪幾個模型 */
  asked: Who[];
  hot: boolean;
}

/** 一片花瓣：尖端在 (0, -len) */
function blade(ctx: Ctx, len: number, wide: number) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-wide * 0.35, -len * 0.25, -wide * 0.78, -len * 0.72, 0, -len);
  ctx.bezierCurveTo(wide * 0.78, -len * 0.72, wide * 0.35, -len * 0.25, 0, 0);
}

/** 照真的長寬畫的鳶尾花：三片花瓣是量出來的，後面三片花萼只是陪襯 */
function flower(ctx: Ctx, cx: number, cy: number, cm: number, { x, y: wide }: { x: number; y: number }, k: number) {
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate(((i + 0.5) * Math.PI * 2) / 3);
    blade(ctx, 5.8 * cm, 3 * cm);
    ctx.fillStyle = css(HUE[k], 0.72);
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 3);
    blade(ctx, x * cm, Math.max(1.5, wide * cm));
    ctx.fillStyle = TINT[k];
    ctx.fill();
    ctx.strokeStyle = css(HUE[k]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -cm * 0.3);
    ctx.lineTo(0, -x * cm * 0.82);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = INK.white;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(3, cm * 0.32), 0, 7);
  ctx.fill();
  ctx.restore();
}

/** 模型名、它的答案、準確率，一列要這麼寬 */
const ROW = 236;

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const side = wide(w) ? ROW + 34 : 0;
  const foot = side ? 0 : 118;
  const ax = axes(ctx, { box: [0, 0, w - side, h - foot], x: X, y: Y, xlabel: '花瓣長 cm', ylabel: '花瓣寬 cm', yticks: [0, 1, 2] });
  const model = fitted(v.who);
  const ask = (px: number, py: number) => {
    const p = ax.at({ x: px, y: py });
    return [model.predict(p.x, p.y), model.sure ? model.sure(p.x, p.y) : 0.9] as const;
  };
  if (v.screen.fit(ax.inner, side ? 8.5 : 7.5)) v.screen.print(ask);
  v.screen.draw(ctx);
  X_train.forEach(([a, b], i) => mark(ctx, ax.px(a), ax.py(b), side ? 3.6 : 3, y_train[i]));

  const { x, y: b } = v.flower;
  const k = model.predict(x, b);
  mark(ctx, ax.px(x), ax.py(b), 6, k, null, INK.white);
  grip(ctx, ax.px(x), ax.py(b), v.hot ? 15 : 13, v.hot);

  const rows = WHO.map((who) => ({ who, k: v.asked.includes(who) ? fitted(who).predict(x, b) : null }));
  ctx.textBaseline = 'alphabetic';
  if (side) {
    const left = w - side + 34;
    const listTop = h - 92;
    const cm = Math.min(17, (listTop - 54) / 12.8); // 花瓣最長 7 公分往上、花萼 5.8 公分往下，都要放得進去
    flower(ctx, left + (side - 34) / 2, 7 * cm, cm, v.flower, k);
    ctx.textAlign = 'left';
    ctx.font = `700 24px ${MONO}`;
    ctx.fillStyle = WORD[k];
    ctx.fillText(SPECIES[k], left, listTop - 22);
    const after = ctx.measureText(SPECIES[k]).width + 10;
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(NAME[k], left + after, listTop - 23);
    rows.forEach((r, i) => row(ctx, r, left, listTop + 6 + i * 23, side - 34, v.who));
  } else {
    const top = h - foot + 12;
    // 再窄一點的手機，花畫小，右邊那張表才放得完整
    const left = clamp(w - ROW, 88, 122);
    flower(ctx, left * 0.43, top + 56, left / 15.3, v.flower, k);
    ctx.textAlign = 'left';
    ctx.font = `700 19px ${MONO}`;
    ctx.fillStyle = WORD[k];
    ctx.fillText(SPECIES[k], left, top + 15);
    rows.forEach((r, i) => row(ctx, r, left, top + 40 + i * 21, w - left, v.who));
  }
  return ax;
}

/** 這朵花問過誰、誰說什麼 */
function row(ctx: Ctx, { who, k }: { who: Who; k: number | null }, x: number, y: number, w: number, now: Who) {
  const on = who === now;
  ctx.font = `${on ? '700 ' : ''}13px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = on ? INK.white : INK.dim;
  ctx.fillText(SHORT[who], x, y);
  if (k === null) return ctx.fillText('還沒問', x + 92, y);
  mark(ctx, x + 97, y - 4.5, 4.5, k, null);
  ctx.fillStyle = WORD[k];
  ctx.fillText(SPECIES[k], x + 108, y);
  if (w < ROW) return;
  ctx.textAlign = 'right';
  ctx.fillStyle = on ? INK.white : INK.dim;
  ctx.fillText(`${(accuracy(who) * 100).toFixed(1)}%`, x + w, y);
}

export default defineCell({
  ask: '換一顆腦袋，要改幾行程式？',
  invite: '點 `KNeighborsClassifier()`，換一個模型看看。',
  code: `
    model = [[who]]

    model.fit(X_train, y_train)
    y_pred = model.predict(X_test)
    accuracy = model.score(X_test, y_test)

    model.predict([[ [[len]], [[wid]] ]])  # 再拿一朵新的花問它
  `,
  params: {
    who: pick('knn', WHO, { label: '哪一個模型', show: (o) => CODE[o] }),
    len: num(5, { min: 1, max: 7, step: 0.1, label: '新花的花瓣長，公分' }),
    wid: num(1.6, { min: 0.1, max: 2.5, step: 0.1, label: '新花的花瓣寬，公分' }),
  },
  height: 320,
  demo: [
    { set: 'who', to: 'logreg', hold: 900 },
    { set: 'who', to: 'tree', hold: 900 },
  ],
  note: '每顆網點都拿去問過模型一次：顏色是它的答案，大小是它的把握（predict_proba）。SVC 預設不給機率，所以印得一樣大。百分比是測試集 38 朵的準確率。為了畫在平面上，這裡只用花瓣的長和寬；notebook 用全部四個特徵。決策樹遇到一樣好的兩刀會隨機挑一刀，這裡固定用 random_state=42。',
  leaves: '每個模型切出來的線都不一樣，那條線到底是怎麼來的？',

  run(out) {
    const view: View = { screen: createScreen(), who: out.values.who, flower: { x: out.values.len, y: out.values.wid }, asked: [out.values.who], hot: false };
    let dragging = false;
    let ax: ReturnType<typeof draw> | undefined;
    const stage = out.canvas({ height: (w) => (wide(w) ? [270, 340] : [330, 400]), label: '花瓣平面，底色是模型的答案' }, (ctx, w, h) => (ax = draw(ctx, w, h, view)));

    out.loop((dt) => {
      let moving = view.screen.step(dt);
      for (const [k, to] of [['x', out.values.len], ['y', out.values.wid]] as const) {
        const next = out.reduced || dragging ? to : damp(view.flower[k], to, 20, dt);
        if (Math.abs(next - to) > 0.002) moving = true;
        view.flower[k] = Math.abs(next - to) > 0.002 ? next : to;
      }
      if (!moving) return false;
    });

    const over = (p: { x: number; y: number }, reach = 30) => !!ax && Math.hypot(p.x - ax.px(view.flower.x), p.y - ax.py(view.flower.y)) < reach;
    const go = (p: { x: number; y: number }) => {
      if (!ax) return;
      const at = ax.at(p);
      out.set('len', clamp(at.x, 1, 7));
      out.set('wid', clamp(at.y, 0.1, 2.5));
    };
    stage.drag({ start: (p) => (dragging = over(p)), move: go, end: () => (dragging = false) });
    stage.tap((p) => ax?.has(p) && go(p));
    stage.hover((p) => {
      view.hot = !!p && over(p, 22);
      stage.canvas.style.cursor = view.hot ? 'grab' : p && ax?.has(p) ? 'crosshair' : '';
      if (p) out.light(view.hot ? 'len' : null);
    });

    return (v, changed) => {
      const swapped = view.who !== v.who;
      view.who = v.who;
      if (!view.asked.includes(v.who)) view.asked.push(v.who);
      if (swapped && ax) {
        const m = fitted(v.who);
        const [bx, by] = ax.inner;
        view.screen.print(
          (px, py) => {
            const p = ax!.at({ x: px, y: py });
            return [m.predict(p.x, p.y), m.sure ? m.sure(p.x, p.y) : 0.9];
          },
          out.reduced ? null : { x: bx, y: by },
        );
      }
      const said = view.asked.map((who) => fitted(who).predict(v.len, v.wid));
      const kinds = new Set(said).size;
      stage.label = `${CODE[v.who]} 切出來的平面。花瓣 ${v.len} × ${v.wid} 公分，它說是 ${SPECIES[fitted(v.who).predict(v.len, v.wid)]}`;

      if (view.asked.length === WHO.length) {
        out.say(kinds > 1 ? '四個都問過了，同一朵花答案不一樣。要換誰，就改第一行。' : '這朵花四個都答一樣。拖到兩色交界，它們就吵起來了。');
      } else if (view.asked.length > 1) {
        out.say(kinds > 1 ? '同一朵花，換個模型就換答案。改了幾行？一行。' : '整片重印，程式只改了第一行，下面一個字都沒動。');
      } else if (changed.includes('len') || changed.includes('wid')) {
        out.say(`它說這朵是 ${SPECIES[said[0]]}。換一個模型，問同一朵花。`);
      } else out.say(null);
    };
  },
});
