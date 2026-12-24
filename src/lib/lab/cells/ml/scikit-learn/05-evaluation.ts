import { damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { axes, SANS, type Ctx } from '@/lib/lab/plot';
import { EXAM } from '@/lib/lab/sklearn/data';
import { createScreen, mark, wide, type Screen } from '@/lib/lab/sklearn/plane';

const P = EXAM.p;
const SICK = EXAM.sick;
const WELL = P.length - SICK;
/** 病人用方的橘色，健康的人用三角的青色 */
const ILL = 2;
const FINE = 1;

export interface Tally {
  caught: number;
  missed: number;
  scared: number;
  fine: number;
  accuracy: number;
}
export function tally(t: number): Tally {
  const caught = P.filter((p, i) => i < SICK && p >= t).length;
  const scared = P.filter((p, i) => i >= SICK && p >= t).length;
  return { caught, scared, missed: SICK - caught, fine: WELL - scared, accuracy: (caught + WELL - scared) / P.length };
}

/** 門檻越低刻度越密，因為大多數人的機率都在 0.1 以下 */
export const TS = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.1, 0.12, 0.14, 0.16, 0.18, 0.2, 0.23, 0.26, 0.3, 0.4, 0.5, 0.7, 0.99];
/** 門檻拉到這裡，病人就抓齊了；再低只會多嚇到人 */
export const ENOUGH = Math.max(...TS.filter((t) => tally(t).caught === SICK));
const X: [number, number] = [0.004, 1];
const SPLIT = 0.36; // 上面那層（病人）佔多高

/** 同一層裡擠在一起的人往上下讓開。回傳 0～1 的高度 */
function swarm(ids: number[], px: (p: number) => number, height: number, gap: number): number[] {
  const put: { x: number; y: number }[] = [];
  return ids.map((i) => {
    const x = px(P[i]);
    for (let n = 0; ; n++) {
      const y = (n % 2 ? -1 : 1) * Math.ceil(n / 2) * gap * 0.5;
      if (Math.abs(y) > height / 2 && n < 400) {
        if (Math.abs(y) > height) return (put.push({ x, y: 0 }), 0);
        continue;
      }
      if (put.every((q) => (q.x - x) ** 2 + (q.y - y) ** 2 > gap * gap)) return (put.push({ x, y }), y);
    }
  });
}

export interface View {
  screen: Screen;
  t: number;
  /** 線現在畫在哪 */
  at: number;
  shown: number;
  /** ROC 走到過哪些門檻 */
  been: Set<number>;
  hot: boolean;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const big = wide(w);
  const side = big ? 218 : 0;
  const head = big ? 0 : 50;
  const ax = axes(ctx, {
    box: [0, head, w - side, h - head],
    x: X,
    y: [0, 1],
    xlog: true,
    yticks: false,
    xticks: big ? [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1] : [0.01, 0.05, 0.2, 1],
    xformat: (n) => String(n),
    xlabel: '模型算的機率：這個人生病',
  });
  const [bx, by, bw, bh] = ax.inner;
  const cut = ax.px(v.at);
  const line = by + bh * SPLIT;
  // 底色是模型的判決，換門檻就是整片重判，所以不用動畫
  v.screen.fit(ax.inner, big ? 9 : 8);
  v.screen.print((x) => [x >= cut ? ILL : FINE, 0.62]);
  ctx.save();
  v.screen.draw(ctx, 0.5);
  ctx.restore();
  ctx.fillStyle = INK.bg;
  ctx.fillRect(bx, line - 3, bw, 6);

  const n = tally(v.t);
  const r = big ? 5 : 4;
  for (const [from, to, top, height, k] of [
    [0, SICK, by, line - by, ILL],
    [SICK, P.length, line, by + bh - line, FINE],
  ] as const) {
    const ids = P.map((_, i) => i).slice(from, to);
    const dy = swarm(ids, ax.px, height - (big ? 26 : 20), r * 2 + 2.5);
    const mid = top + height / 2;
    ids.forEach((i, j) => mark(ctx, ax.px(P[i]), mid + dy[j], k === ILL ? r + 3 : r, k));
  }

  // 四格的人數：這四個數字就是混淆矩陣
  const cell = (label: string, count: number, right: boolean, top: number, color: string) => {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = right ? 'right' : 'left';
    const x = right ? bx + bw - 10 : bx + 10;
    ctx.lineJoin = 'round';
    const write = (text: string, tx: number, ty: number) => {
      ctx.strokeStyle = INK.bg;
      ctx.lineWidth = 7;
      ctx.strokeText(text, tx, ty);
      ctx.fillStyle = color;
      ctx.fillText(text, tx, ty);
    };
    ctx.font = `800 ${big ? 34 : 28}px ${SANS}`;
    write(String(count), x, top + (big ? 40 : 34));
    ctx.font = `700 ${big ? 15 : 13}px ${SANS}`;
    write(label, x, top + (big ? 60 : 51));
  };
  cell('漏掉', n.missed, false, by, n.missed ? INK.red : INK.white);
  cell('抓到', n.caught, true, by, INK.white);
  cell('沒事', n.fine, false, line, INK.white);
  cell('嚇到', n.scared, true, line, n.scared ? INK.red : INK.white);

  // 門檻：整條都能抓
  ctx.strokeStyle = INK.well;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(cut, by);
  ctx.lineTo(cut, by + bh);
  ctx.stroke();
  ctx.strokeStyle = INK.touch;
  ctx.lineWidth = v.hot ? 5 : 3.5;
  ctx.stroke();
  ctx.fillStyle = INK.touch;
  ctx.beginPath();
  ctx.roundRect(cut - 9, line - 20, 18, 40, 5);
  ctx.fill();
  ctx.strokeStyle = INK.well;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const d of [-3, 3]) {
    ctx.moveTo(cut + d, line - 9);
    ctx.lineTo(cut + d, line + 9);
  }
  ctx.stroke();

  const acc = `${Math.round(v.shown * 100)}%`;
  ctx.textBaseline = 'alphabetic';
  if (!big) {
    ctx.textAlign = 'left';
    ctx.font = `800 36px ${SANS}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(acc, 0, 36);
    const after = ctx.measureText(acc).width + 8;
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('準確率', after, 34);
    ctx.textAlign = 'right';
    ctx.font = `800 36px ${SANS}`;
    ctx.fillStyle = n.caught ? INK.white : INK.red;
    ctx.fillText(`${n.caught}/${SICK}`, w, 36);
    const back = ctx.measureText(`${n.caught}/${SICK}`).width + 8;
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('抓到病人', w - back, 34);
    return ax;
  }
  const x = w - side + 30;
  ctx.textAlign = 'left';
  ctx.font = `800 56px ${SANS}`;
  ctx.fillStyle = INK.white;
  ctx.fillText(acc, x - 3, by + 46);
  ctx.font = `15px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText('準確率', x, by + 70);

  // precision：往左拉到底，換這個數字很難看
  const called = n.caught + n.scared;
  ctx.fillText(called ? `叫回來 ${called} 人，${Math.round((n.caught / called) * 100)}% 有病` : '沒有叫任何人回來', x, by + 94);

  // ROC：這條線走到哪，曲線就長到哪
  const top = by + 108;
  const roc = axes(ctx, { box: [x - 16, top, side - 14, h - top], x: [-0.03, 1], y: [0, 1.05], xticks: [0, 1], yticks: [0, 1], xlabel: '嚇到幾成', ylabel: '抓到幾成' });
  const spot = (t: number) => {
    const c = tally(t);
    return [c.scared / WELL, c.caught / SICK] as const;
  };
  roc.line([0, 1], [0, 1], { color: INK.line, width: 1.5, dash: [4, 4] });
  const walked = [...new Set(P)].sort((a, b) => b - a).filter((t) => t >= Math.min(...v.been));
  const path = [[0, 0] as const, ...walked.map(spot)];
  // 階梯：先往上再往右
  roc.line(path.map((p) => p[0]), path.map((p) => p[1]), { color: INK.white, width: 2.5 });
  const here = spot(v.t);
  ctx.fillStyle = INK.white;
  ctx.beginPath();
  ctx.arc(roc.px(here[0]), roc.py(here[1]), 6, 0, 7);
  ctx.fill();
  return ax;
}

/** 這個門檻值不值得。兩頭都要說不行：太高一個都抓不到，太低等於沒篩 */
export function verdict(t: number): string {
  const n = tally(t);
  const acc = `${Math.round(n.accuracy * 100)}%`;
  const called = n.caught + n.scared;
  if (n.scared > WELL * 0.9) return `幾乎全部叫回來，跟全部說沒病一樣沒用：${called} 個裡只有 ${n.caught} 個有病。`;
  if (t < ENOUGH) return `${ENOUGH} 就抓齊了。再往左只會多嚇到人：叫回來 ${called} 個，只有 ${n.caught} 個有病。`;
  if (n.caught === SICK) return `5 個都抓到了，代價是嚇到 ${n.scared} 個人。準確率掉到 ${acc}，卻比較有用。`;
  if (n.caught) return `準確率掉到 ${acc}，可是抓到 ${n.caught} 個。該不該再往左，看你比較怕哪一種錯。`;
  return n.scared ? `先嚇到 ${n.scared} 個健康的人，病人還沒抓到。再往左。` : `全部說沒病也有 ${acc}。它一個病人都沒抓到。`;
}

export default defineCell({
  ask: '準確率 95%，抓到幾個病人？',
  invite: '把 `0.50` 往左拖，或直接拖圖上那條黃線。',
  code: `
    model.fit(X_train, y_train)
    y_proba = model.predict_proba(X_test)[:, 1]
    y_pred = y_proba >= [[t]]   # 多可疑，才叫他回來複檢

    print(classification_report(y_test, y_pred, target_names=data.target_names))
  `,
  params: {
    t: num(0.5, { values: TS, digits: 2, label: '判定門檻' }),
  },
  height: 340,
  demo: [{ set: 't', to: 0.05, ms: 2200, hold: 1200 }],
  note: '100 個人都取自 notebook 那份乳癌資料，刻意抽成 5 個惡性、95 個良性，1 代表惡性。模型是真的邏輯迴歸，但只給它看紋理和對稱性兩個很弱的特徵；用全部 30 個特徵的話，這題太簡單，看不出取捨。',
  leaves: '有答案才能對答案。如果資料根本沒有標籤呢？',

  run(out) {
    const view: View = { screen: createScreen(), t: out.values.t, at: out.values.t, shown: tally(out.values.t).accuracy, been: new Set([out.values.t]), hot: false };
    let ax: ReturnType<typeof draw> | undefined;
    const stage = out.canvas({ height: (w) => (wide(w) ? [300, 370] : [330, 420]), label: '100 個人與判定門檻' }, (ctx, w, h) => (ax = draw(ctx, w, h, view)));
    out.loop((dt) => {
      const k = out.reduced ? 1e3 : 26;
      // 對數軸上滑過去
      view.at = Math.exp(damp(Math.log(view.at), Math.log(view.t), k, dt));
      const to = tally(view.t).accuracy;
      view.shown = damp(view.shown, to, k, dt);
      if (Math.abs(view.at / view.t - 1) < 0.002 && Math.abs(view.shown - to) < 0.002) {
        view.at = view.t;
        view.shown = to;
        return false;
      }
    });
    const on = (p: { x: number; y: number }, reach: number) => !!ax && Math.abs(p.x - ax.px(view.at)) < reach && p.y > ax.inner[1] - 8;
    stage.drag({ start: (p) => on(p, 30), move: (p) => ax && out.set('t', Math.max(0.01, ax.at(p).x)) });
    stage.hover((p) => {
      view.hot = !!p && on(p, 16);
      stage.canvas.style.cursor = view.hot ? 'ew-resize' : '';
      out.light(view.hot ? 't' : null);
    });

    return (v, changed) => {
      const before = tally(view.t);
      const n = tally(v.t);
      if (changed.length === 1 && n.caught > before.caught) sound.chord(['E5', 'B5'], { gain: 0.09, release: 0.35, id: 'caught' });
      else if (n.scared > before.scared && n.caught === before.caught) sound.tone({ freq: 150, type: 'square', release: 0.05, gain: 0.03, id: 'scared' });
      view.t = v.t;
      view.been.add(v.t);
      stage.label = `門檻 ${v.t}：抓到 ${n.caught} 個病人，漏掉 ${n.missed} 個，嚇到 ${n.scared} 個健康的人，準確率 ${Math.round(n.accuracy * 100)}%`;
      out.say(n.caught || changed.includes('t') ? verdict(v.t) : null);
    };
  },
});
