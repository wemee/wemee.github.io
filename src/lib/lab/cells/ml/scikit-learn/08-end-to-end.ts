import { damp, ease, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num } from '@/lib/lab/live/params';
import { axes, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { STUDY, toss, TRIES, type Coins } from '@/lib/lab/sklearn/coin';
import { knn, type Model, type Pt } from '@/lib/lab/sklearn/models';
import { createScreen, mark, wide, type Screen } from '@/lib/lab/sklearn/plane';

const cache = new Map<number, Coins>();
const coins = (seed: number): Coins => cache.get(seed) ?? (cache.set(seed, toss(seed)), cache.get(seed)!);
/** 正面用圓的藍紫，反面用方的橘 */
const SIDE = [0, 2];
const SPAN: [number, number] = [-2.6, 2.6];

export interface View {
  screen: Screen;
  coins: Coins;
  /** 試到第幾組 */
  n: number;
  /** 正在看第幾組的平面 */
  at: number;
  model: Model;
  open: boolean;
  /** 封條撕開幾成 */
  tear: number;
  shown: number;
}
const modelOf = (c: Coins, at: number) => knn(c.tries[at].X.slice(0, STUDY), c.y.slice(0, STUDY), c.tries[at].k);
const pct = (v: number) => `${Math.round(v * 100)}%`;

export const ask = (v: View, [bx, by, bw, bh]: readonly number[]) => (x: number, y: number) => {
  const p: Pt = [SPAN[0] + ((x - bx) / bw) * (SPAN[1] - SPAN[0]), SPAN[1] - ((y - by) / bh) * (SPAN[1] - SPAN[0])];
  const k = v.model.predict(...p);
  // 兩類的把握是 0.5～1，換算成跟三類一樣的大小
  return [SIDE[k], 1 / 3 + (v.model.sure!(...p) - 0.5) * (4 / 3)] as const;
};

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const big = wide(w);
  const size = big ? Math.min(h, w * 0.38) : 128;
  const box = [0, 0, size, size] as [number, number, number, number];
  const t = v.coins.tries[v.at];
  if (v.screen.fit(box, big ? 9.5 : 7)) v.screen.print(ask(v, box));
  v.screen.draw(ctx, 0.12);
  const px = (x: number) => ((x - SPAN[0]) / (SPAN[1] - SPAN[0])) * size;
  t.X.slice(0, STUDY).forEach(([a, b], i) => {
    if (Math.max(Math.abs(a), Math.abs(b)) < SPAN[1] - 0.12) mark(ctx, px(a), size - px(b), big ? 5 : 3, SIDE[v.coins.y[i]]);
  });
  ctx.textBaseline = 'alphabetic';
  if (big && h - size > 20) {
    ctx.font = `14px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'left';
    ctx.fillText(`第 ${v.at + 1} 組：第 ${t.a} 欄、第 ${t.b} 欄，k=${t.k}`, 0, size + 20);
  }

  const x = big ? size + 36 : size + 18;
  const best = v.coins.tries[v.coins.best[v.n - 1]];
  // 上排：驗證最高分｜信封
  const top = big ? 60 : 44;
  ctx.textAlign = 'left';
  ctx.font = `800 ${big ? 58 : 40}px ${SANS}`;
  ctx.fillStyle = INK.white;
  ctx.fillText(pct(v.shown), x - 3, top - 8);
  ctx.font = `${big ? 15 : 13}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText('驗證分數最高的一組', x, top + 16);

  const env = big ? { x: x + 190, y: 4, w: Math.min(210, w - x - 190), h: 76 } : { x, y: 72, w: w - x, h: 56 };
  envelope(ctx, env, v, best.test, big);

  const y0 = big ? 100 : size + 16;
  const ax = axes(ctx, { box: [big ? x - 10 : 0, y0, big ? w - x + 10 : w, h - y0], x: [0, TRIES + 1], y: [0.2, 0.82], yticks: [0.3, 0.5, 0.7], yformat: pct, xticks: [1, 25, 50, 75, 100], xlabel: '試到第幾組' });
  ax.hline(0.5, { color: INK.faint, width: 1.5, dash: [5, 5] });
  const near = v.coins.tries.slice(0, v.n);
  near.forEach((a, i) => {
    ctx.fillStyle = i === v.at ? INK.white : '#5d8791';
    ctx.beginPath();
    ctx.arc(ax.px(i + 1), ax.py(a.cv), i === v.at ? 6 : big ? 3.4 : 2.6, 0, 7);
    ctx.fill();
  });
  // 目前最高分，像階梯一樣往上爬
  ctx.strokeStyle = INK.cyan;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  near.forEach((_, i) => {
    const y = ax.py(v.coins.tries[v.coins.best[i]].cv);
    if (i) ctx.lineTo(ax.px(i + 0.5), y);
    ctx.lineTo(ax.px(i + 1.5), y);
  });
  ctx.stroke();
  if (v.open) {
    // 掉到這裡
    const drop = ease.outBounce(v.tear);
    const from = ax.py(best.cv);
    const to = ax.py(best.test);
    const bx = ax.px(v.n + 0.5);
    ctx.strokeStyle = INK.red;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx, from);
    ctx.lineTo(bx, from + (to - from) * drop);
    ctx.stroke();
    ctx.fillStyle = INK.red;
    ctx.beginPath();
    ctx.arc(bx, from + (to - from) * drop, 8, 0, 7);
    ctx.fill();
  }
  return ax;
}

/** 測試集：一個貼著封條的信封，撕了就貼不回去 */
function envelope(ctx: Ctx, e: { x: number; y: number; w: number; h: number }, v: View, test: number, big: boolean) {
  ctx.save();
  ctx.fillStyle = INK.raise;
  ctx.fillRect(e.x, e.y, e.w, e.h);
  ctx.strokeStyle = INK.faint;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(e.x, e.y, e.w, e.h);
  ctx.textBaseline = 'middle';
  if (v.tear > 0.25) {
    ctx.globalAlpha = Math.min(1, (v.tear - 0.25) * 3);
    ctx.textAlign = 'center';
    ctx.font = `800 ${big ? 44 : 30}px ${SANS}`;
    ctx.fillStyle = INK.red;
    ctx.fillText(pct(test), e.x + e.w / 2, e.y + (big ? 31 : 21));
    ctx.font = `13px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('沒看過的 50 人', e.x + e.w / 2, e.y + (big ? 61 : 43));
    ctx.globalAlpha = 1;
  }
  if (v.tear < 1) {
    // 封條從中間裂開，往兩邊掀
    ctx.beginPath();
    ctx.rect(e.x, e.y, e.w, e.h);
    ctx.clip();
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(e.x + e.w / 2 + dir * v.tear * e.w * 0.62, e.y + e.h / 2);
      ctx.rotate(-0.12 + dir * v.tear * 0.5);
      ctx.beginPath();
      // 鋸齒狀的裂口
      const half = e.w * 0.62;
      const tall = big ? 17 : 14;
      ctx.moveTo(dir * half, -tall);
      for (let i = 0; i <= 6; i++) ctx.lineTo((i % 2 ? 5 : -5), -tall + (i * tall) / 3);
      ctx.lineTo(dir * half, tall);
      ctx.closePath();
      ctx.fillStyle = INK.red;
      ctx.fill();
      ctx.clip();
      ctx.font = `700 ${big ? 15 : 13}px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText('測試集・先不要拆', 0, 1);
      ctx.restore();
    }
  }
  ctx.restore();
}

export default defineCell({
  ask: '丟銅板的答案，也能考到七成？',
  invite: '把 `:1` 拖到 100，讓它一組一組試，留最高分的。',
  code: `
    y = np.random.default_rng([[seed]]).integers(0, 2, 100)
    grid = GridSearchCV(pipe, param_grid[:[[n]]], cv=5)  # 試幾組
    grid.fit(X_train, y_train)  # 它不知道答案是丟銅板丟的

    best = grid.best_estimator_
    y_pred = best.predict(X_test)
    [[open|accuracy_score(y_test, y_pred)]]  # 拆封條
  `,
  params: {
    seed: num(8, { min: 0, max: 30, label: '換一批銅板' }),
    n: num(1, { min: 1, max: TRIES, label: '試幾組設定' }),
    open: call({ label: '拆開測試集' }),
  },
  height: 330,
  demo: [{ set: 'n', to: 100, ms: 3600, hold: 900 }],
  note: '100 個人、12 欄亂數，50 人拿來學、50 人封起來。每一組設定是挑兩欄加上看幾個鄰居，分數是瀏覽器當場做的 5 折交叉驗證；銅板也是瀏覽器丟的，跟 NumPy 的亂數不同。31 批全拆開，平均是驗證 71%、測試 50%。',

  run(out) {
    const c = coins(out.values.seed);
    const view: View = { screen: createScreen(), coins: c, n: 1, at: 0, model: modelOf(c, 0), open: false, tear: 0, shown: c.tries[0].cv };
    let ax: ReturnType<typeof draw> | undefined;
    const stage = out.canvas({ height: (w) => (wide(w) ? [290, 350] : [320, 400]), label: '一百組設定的驗證分數' }, (ctx, w, h) => (ax = draw(ctx, w, h, view)));
    out.loop((dt) => {
      let busy = view.screen.step(dt);
      const to = view.coins.tries[view.coins.best[view.n - 1]].cv;
      view.shown = out.reduced || Math.abs(view.shown - to) < 0.003 ? to : damp(view.shown, to, 14, dt);
      if (view.shown !== to) busy = true;
      if (view.open && view.tear < 1) {
        view.tear = out.reduced ? 1 : Math.min(1, view.tear + dt * 1.7);
        busy = true;
      }
      if (!busy) return false;
    });
    /** 換成看第 at 組的平面 */
    const show = (at: number, instant: boolean) => {
      if (at === view.at) return;
      view.at = at;
      view.model = modelOf(view.coins, at);
      const size = wide(stage.width) ? Math.min(stage.height, stage.width * 0.38) : 128;
      view.screen.print(ask(view, [0, 0, size, size]), instant || out.reduced ? null : { x: size / 2, y: size / 2 });
    };
    stage.hover((p) => {
      if (!p || !ax || !ax.has(p)) return show(view.coins.best[view.n - 1], true);
      show(Math.max(0, Math.min(view.n - 1, Math.round(ax.at(p).x) - 1)), true);
    });

    return (v, changed) => {
      if (changed.includes('seed')) {
        view.coins = coins(v.seed);
        view.at = -1;
        view.shown = view.coins.tries[view.coins.best[v.n - 1]].cv;
      }
      const before = view.coins.best[view.n - 1];
      view.n = v.n;
      const best = view.coins.best[v.n - 1];
      // 拖的時候一組一組閃過去，停在最高分的那組
      show(changed.includes('n') && best !== v.n - 1 && v.n < TRIES && changed.length === 1 ? v.n - 1 : best, true);
      if (changed.includes('n') && changed.length === 1 && best > before) sound.pluck('E5', { gain: 0.09, id: 'best' });
      const opened = v.open > 0;
      if (opened && !view.open) {
        view.tear = 0;
        sound.noise({ release: 0.28, gain: 0.12, filter: { type: 'bandpass', freq: 900, to: 4200, q: 0.8 } });
        sound.tone({ freq: 220, to: 98, delay: 0.28, release: 0.5, type: 'triangle', gain: 0.12 });
      }
      view.open = opened;
      if (!opened) view.tear = 0;

      const { cv, test } = view.coins.tries[best];
      stage.label = `試了 ${v.n} 組，驗證最高 ${pct(cv)}${opened ? `，測試集 ${pct(test)}` : ''}`;
      if (opened) {
        if (test >= 0.6) out.say(`這批剛好也有 ${pct(test)}，還是運氣。換 \`default_rng\` 的數字，多拆幾次看看。`);
        else if (v.n < 20) out.say(`測試集 ${pct(test)}。答案是銅板丟的，本來就只有五成。`);
        else if (cv - test < 0.08) out.say(`驗證 ${pct(cv)}，測試 ${pct(test)}，差不多都是亂猜。換 \`default_rng\` 的數字再試一批。`);
        else out.say(`${pct(cv)} 打回 ${pct(test)}。挑最高分這個動作，挑到的是運氣。`);
      } else if (v.n >= 60) out.say(`試了 ${v.n} 組，最高 ${pct(cv)}。答案明明是亂的。按最後一行，拆封條。`);
      else if (changed.includes('n') && v.n > 1) {
        const more = view.coins.tries[view.coins.best[TRIES - 1]].cv > cv;
        out.say(`試了 ${v.n} 組，最高 ${pct(cv)}。${more ? '再多試幾組，還會更高。' : '繼續拖，把一百組都試完。'}`);
      }
      else if (changed.includes('seed') && changed.length === 1) out.say('換了一批銅板，重丟的，跟剛才那批沒有關係。');
      else out.say(null);
    };
  },
});
