import { clamp, damp } from '@/lib/kit';
import { sound } from '@/lib/kit/sound';
import { split60 } from '@/lib/lab/boosting/cancer';
import { folk } from '@/lib/lab/boosting/folk';
import { accuracy, Booster, Follower, logloss } from '@/lib/lab/boosting/gbdt';
import { INK, mix } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

export const LIMIT = 1000;
/**
 * 學得快的谷底很早就到，後面不用真的種完，不然手機上拖一格要等一下。
 * 每一種設定的谷底都在 18 ÷ 學習率之內（boosting.sim.test.ts 種滿 1000 棵驗過）。
 */
export const enough = (lr: number) => Math.min(LIMIT, Math.round(30 / lr) + 120);

let tables: ReturnType<typeof split60> | undefined;
/** 一種設定的山谷。樹是走到哪裡才種到哪裡，所以拖起來不會卡 */
export class Valley {
  /** 每一棵之後的訓練與驗證 logloss */
  readonly train: Float64Array;
  readonly val: Float64Array;
  /** 種好幾棵了 */
  grown = 0;
  /** 目前種過的裡面，驗證最低的那一棵 */
  bottom = 0;
  private readonly t = (tables ??= split60());
  private readonly model: Booster;
  private readonly check: Follower;

  constructor(lr: number, depth: number) {
    this.model = new Booster(this.t.train, { eta: lr, depth, lambda: 1 });
    this.check = new Follower(this.model, this.t.val);
    this.train = new Float64Array(enough(lr));
    this.val = new Float64Array(enough(lr));
  }
  get ready() {
    return this.grown === this.val.length;
  }
  step() {
    const i = this.grown++;
    this.model.step();
    this.check.catchUp();
    this.train[i] = logloss(this.model.margin, this.t.train.y);
    this.val[i] = logloss(this.check.margin, this.t.val.y);
    if (this.val[i] < this.val[this.bottom]) this.bottom = i;
  }
  /** 種到第 k 棵都算好 */
  reach(k = this.val.length - 1) {
    while (this.grown <= Math.min(k, this.val.length - 1)) this.step();
    return this;
  }
  /** 停在第 best 棵的話，測試準確率多少 */
  test(best: number) {
    const few = new Follower(this.reach(best).model, this.t.test);
    few.catchUp(best + 1);
    return accuracy(few.margin, this.t.test.y);
  }
}
const cache = new Map<string, Valley>();
export function valley(lr: number, depth: number): Valley {
  const key = `${lr},${depth}`;
  if (!cache.has(key)) cache.set(key, new Valley(lr, depth));
  return cache.get(key)!;
}

/** xgboost 的規則：連續 patience 棵都沒有比最低點更低，就停，回到最低點 */
export function earlyStop(val: ArrayLike<number>, patience: number): { best: number; stop: number } {
  let best = 0;
  for (let i = 1; i < val.length; i++) {
    if (val[i] < val[best]) best = i;
    if (i - best >= patience) return { best, stop: i };
  }
  return { best, stop: val.length - 1 };
}

export interface View {
  c: Valley;
  /** 山谷畫在多高：最低點的 logloss，平滑跟著走 */
  low: number;
  patience: number;
  best: number;
  stop: number;
  /** 圖上看到第幾棵 */
  span: number;
  /** 走到第幾棵（小數） */
  pos: number;
  /** out 往前走、back 折返、done 站在旗子旁 */
  phase: 'out' | 'back' | 'done';
  /** 霧還剩多少 0～1 */
  fog: number;
}

/** 學得慢就要看遠一點，耐心多也要留位子給它白走的那一段 */
export const spanFor = (lr: number, patience: number) => clamp(Math.max(30 / lr, 14 / lr + patience * 1.2), 60, enough(lr) - 1);

/** 谷底附近放大來看，上面的懸崖壓縮。回傳 0（底）～0.8（崖頂），上面留給站在崖頂的樹人 */
const ZOOM = 0.036;
export const lift = (v: number, low: number) => {
  const d = (v - low) / ZOOM;
  return d <= 1 ? 0.13 + d * 0.47 : 0.6 + 0.2 * (1 - Math.exp(-(d - 1) / 2.4));
};

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 640;
  const foot = h - 24;
  const X = (i: number) => (i / v.span) * w;
  const end = v.c.grown - 1;
  const Y = (value: number) => foot - lift(value, v.low) * (foot - 8);
  /** 地面的高度，兩棵之間用直線連 */
  const ground = (pos: number) => {
    const i = Math.min(end, Math.floor(pos));
    const j = Math.min(end, i + 1);
    return Y(v.c.val[i] + (v.c.val[j] - v.c.val[i]) * (pos - i));
  };
  const far = v.phase === 'out' ? v.pos : v.stop;

  // 夜空
  ctx.fillStyle = '#001f29';
  ctx.fillRect(0, 0, w, foot);
  ctx.fillStyle = '#5b8792';
  for (let i = 0; i < 46; i++) {
    const sx = ((Math.sin(i * 12.9898 + 1) * 43758.5453) % 1 + 1) % 1 * w;
    const sy = ((Math.sin(i * 78.233 + 2) * 12543.123) % 1 + 1) % 1 * h * 0.6;
    // 右上角要放數字，那裡不放星星
    if (sx > w - (wide ? 230 : 150) && sy < (wide ? 190 : 140)) continue;
    ctx.fillRect(sx, sy, i % 5 ? 1.2 : 2, i % 5 ? 1.2 : 2);
  }

  const ridge = (to: number) => {
    ctx.beginPath();
    const last = Math.min(end, Math.ceil(to));
    for (let i = 0; i <= last; i++) ctx.lineTo(X(i), Y(v.c.val[i]));
    return X(last);
  };
  // 山：還沒走到的地方只剩淡淡一片
  let edge = ridge(v.span);
  ctx.lineTo(edge, foot);
  ctx.lineTo(0, foot);
  ctx.closePath();
  ctx.fillStyle = '#0a3a45';
  ctx.fill();
  ridge(v.span);
  ctx.strokeStyle = '#3c7280';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 走過的路是亮的
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, X(far), h);
  ctx.clip();
  edge = ridge(v.span);
  ctx.lineTo(edge, foot);
  ctx.lineTo(0, foot);
  ctx.closePath();
  ctx.fillStyle = '#0f4b52';
  ctx.fill();
  ridge(v.span);
  ctx.strokeStyle = INK.green;
  ctx.lineWidth = wide ? 5 : 4;
  ctx.stroke();
  ctx.restore();

  // 霧：前面有什麼，它現在還不知道
  if (v.fog > 0.01) {
    const x = X(far);
    const fog = ctx.createLinearGradient(x + 6, 0, x + (wide ? 130 : 70), 0);
    fog.addColorStop(0, 'rgba(0,31,41,0)');
    fog.addColorStop(1, 'rgba(0,31,41,1)');
    ctx.globalAlpha = v.fog;
    ctx.fillStyle = fog;
    ctx.fillRect(x, 0, w - x, foot);
    ctx.globalAlpha = 1;
  }

  // 目前最低的地方插著旗子
  let best = 0;
  const seen = Math.min(end, Math.floor(far));
  for (let i = 1; i <= seen; i++) if (v.c.val[i] < v.c.val[best]) best = i;
  const flag = (i: number, color: string, text: string, tall: number) => {
    const x = X(i);
    const y = Y(v.c.val[i]);
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - tall);
    ctx.stroke();
    ctx.font = `700 ${wide ? 15 : 13}px ${SANS}`;
    ctx.textBaseline = 'middle';
    // 靠右邊的時候整面旗子翻過去
    const side = w - x < 30 + ctx.measureText(text).width ? -1 : 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - tall);
    ctx.lineTo(x + side * 20, y - tall + 7);
    ctx.lineTo(x, y - tall + 14);
    ctx.fill();
    ctx.textAlign = side > 0 ? 'left' : 'right';
    ctx.fillText(text, x + side * 26, y - tall + 8);
  };
  const missed = v.fog < 0.5 && v.phase !== 'out' && v.c.bottom !== v.best && v.c.bottom < v.span;
  if (missed) flag(v.c.bottom, INK.cyan, `谷底在第 ${v.c.bottom} 棵`, wide ? 74 : 62);

  const x = X(v.pos);
  const y = ground(v.pos);
  const tall = wide ? 58 : 48;
  const used = v.phase === 'out' ? (v.pos - best) / v.patience : 0;
  if (v.phase === 'done') flag(best, INK.orange, `停在第 ${best} 棵`, tall + 24);
  else if (x - X(best) > tall * 0.4) flag(best, INK.orange, '', wide ? 40 : 34);
  folk(ctx, {
    x: clamp(x, 16, w - 16), y: y + 2, h: tall,
    stride: v.phase === 'done' ? undefined : v.pos * Math.max(0.55, 60 / v.span),
    look: v.phase === 'back' ? -1 : v.phase === 'out' ? 1 : 0,
    mood: v.phase === 'done' ? (v.best === v.c.bottom ? 'happy' : 'calm') : used > 0.45 ? 'worry' : 'calm',
  });
  if (v.phase === 'out' && used > 0.02) {
    // 耐心條：連續幾步沒有更低
    const bw = wide ? 56 : 46;
    const bx = clamp(x - bw / 2, 2, w - bw - 2);
    const by = y - tall - 20;
    ctx.fillStyle = INK.raise;
    ctx.fillRect(bx, by, bw, 7);
    ctx.fillStyle = mix(INK.green, INK.red, used);
    ctx.fillRect(bx, by, bw * clamp(1 - used, 0, 1), 7);
  }

  // 右上：數字。訓練那個永遠在掉，從來不會告訴你該停
  const now = clamp(Math.round(v.phase === 'out' ? v.pos : v.best), 0, end);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK.white;
  ctx.font = `900 ${wide ? 50 : 32}px ${SANS}`;
  const right = w - (wide ? 18 : 10);
  ctx.fillText(String(now), right, wide ? 56 : 38);
  const nw = ctx.measureText(String(now)).width;
  ctx.font = `${wide ? 15 : 13}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText(v.phase === 'out' ? '種到第' : 'best_iteration', right - nw - 10, wide ? 54 : 37);
  ctx.font = `${wide ? 14 : 13}px ${MONO}`;
  const at = wide ? 82 : 60;
  ctx.fillStyle = INK.green;
  ctx.fillText(`驗證 ${v.c.val[now].toFixed(4)}`, right, at);
  ctx.fillStyle = INK.blue;
  ctx.fillText(`訓練 ${v.c.train[now].toFixed(4)}`, right, at + (wide ? 21 : 18));

  // 小圖：兩條誤差的全貌。一條觸底之後回頭，一條永遠在掉
  const cw = wide ? 190 : 118;
  const ch = wide ? 62 : 40;
  const cx = right - cw;
  const cy = at + (wide ? 34 : 28);
  const topValue = v.c.val[0];
  for (const [line, color] of [[v.c.train, INK.blue], [v.c.val, INK.green]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const last = Math.max(1, Math.min(end, Math.floor(far)));
    for (let i = 0; i <= last; i += last > 300 ? 3 : 1) ctx.lineTo(cx + (i / v.span) * cw, cy + ch * (1 - line[i] / topValue));
    ctx.stroke();
  }
  ctx.strokeStyle = INK.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy + ch + 0.5);
  ctx.lineTo(right, cy + ch + 0.5);
  ctx.stroke();

  // 腳下：第幾棵樹
  ctx.font = `12px ${MONO}`;
  ctx.fillStyle = INK.dim;
  ctx.textBaseline = 'top';
  const gap = [10, 20, 50, 100, 200, 250].find((s) => v.span / s <= (wide ? 8 : 5)) ?? 250;
  for (let i = 0; i <= v.span; i += gap) {
    ctx.textAlign = i === 0 ? 'left' : X(i) > w - 20 ? 'right' : 'center';
    ctx.fillText(i === 0 ? '0 棵' : String(i), X(i), foot + 7);
  }
}

/** 走完之後那句話 */
export function remark(lr: number, patience: number, c: Pick<Valley, 'bottom' | 'train'>, best: number, stop: number): string {
  if (best !== c.bottom) return `才 ${patience} 棵沒進步就回頭，停在第 ${best} 棵。真正的谷底還在第 ${c.bottom} 棵。`;
  if (patience >= 50) return `谷底早就過了，它又多種了 ${stop - best} 棵才肯回頭。白做工，不過答案沒錯。`;
  if (lr < 0.1) return `學習率 ${lr}，谷底遠在第 ${best} 棵。每棵只補一點，就要種得更多。`;
  return `忍過前面的小坡，停在第 ${best} 棵，剛好是谷底。訓練誤差到這裡都還在掉。`;
}

export default defineCell({
  ask: '樹越加越多，該停在第幾棵？',
  invite: '把 `early_stopping_rounds` 拖到 1，看它多沒耐心。',
  code: `
    model = XGBClassifier(
        eval_metric="logloss", early_stopping_rounds=[[rounds]], random_state=42,
        n_estimators=1000,
        learning_rate=[[lr]], max_depth=[[depth]],
    )
    model.fit(X_train, y_train, eval_set=[(X_train, y_train), (X_val, y_val)], verbose=False)
    model.best_iteration  # 停在第幾棵
  `,
  params: {
    lr: num(0.1, { values: [0.03, 0.05, 0.1, 0.2, 0.3, 0.5], label: '學習率', show: String }),
    depth: num(3, { min: 2, max: 6, label: '每棵樹最多幾層' }),
    rounds: num(20, { values: [1, 2, 3, 5, 10, 20, 30, 50, 100], label: '連續幾棵沒進步就停' }),
  },
  height: 340,
  demo: [{ set: 'rounds', to: 1, ms: 900, hold: 2600 }],
  note: '山的高度是驗證 logloss，越低越好，瀏覽器當場一棵一棵種出來的，和 notebook 停在同一棵。谷底附近放大畫，左邊的懸崖壓縮過。第一棵是第 0 棵。',
  leaves: '停在哪，它會自己找了。可是還有一大把旋鈕，每一組都試要試到什麼時候？',

  run(out) {
    const still = out.thumb || out.reduced;
    const { lr, depth, rounds } = out.values;
    const view: View = { c: valley(lr, depth).reach(8), low: 0, patience: rounds, best: 0, stop: 0, span: spanFor(lr, rounds), pos: 0, phase: 'out', fog: 1 };
    const stage = out.canvas({ height: (w) => (w >= 640 ? [290, 370] : [260, 350]), label: '驗證誤差是一座山谷' }, (ctx, w, h) => draw(ctx, w, h, view));
    let wantSpan = view.span;
    let steps = 0;
    let told = true;

    /** 走完了才說結論，不然還在霧裡就爆雷 */
    const conclude = () => {
      told = true;
      const { c, best, stop, patience } = view;
      const { lr } = out.values;
      stage.label = `學習率 ${lr}、深度 ${out.values.depth}、耐心 ${patience}：停在第 ${best} 棵，真正的谷底在第 ${c.bottom} 棵`;
      out.say(remark(lr, patience, c, best, stop));
    };
    /** 直接跳到走完的樣子 */
    const skip = () => {
      Object.assign(view, earlyStop(view.c.reach().val, view.patience), { phase: 'done', fog: 0, span: wantSpan });
      view.pos = view.best;
      view.low = view.c.val[view.c.bottom];
    };

    out.loop((dt) => {
      const { c } = view;
      // 每一格畫面種幾棵，一次不超過 6 毫秒
      for (const until = performance.now() + 6; !c.ready && performance.now() < until; ) c.step();
      view.span = damp(view.span, wantSpan, 10, dt);
      if (view.phase === 'out') {
        view.fog = damp(view.fog, 1, 12, dt);
        const i = Math.floor(view.pos);
        // 陡的地方衝下去，平的地方放慢，才看得到它在猶豫
        const steep = i < 6 || c.val[i - 5] - c.val[i] > ZOOM * 0.12;
        view.pos = Math.min(view.pos + (view.span / (steep ? 1.6 : 4.4)) * dt, c.grown - 1);
        // 一格畫面可能走過好幾棵，規則還是要一棵一棵看
        let stop = view.pos >= c.val.length - 1;
        for (let k = i + 1; k <= view.pos; k++) {
          if (c.val[k] < c.val[view.best]) view.best = k;
          else if (k - view.best >= view.patience) {
            view.pos = k;
            stop = true;
          }
        }
        view.low = damp(view.low, c.val[c.bottom], 8, dt);
        if (Math.floor(view.pos / (view.span / 26)) !== steps) {
          steps = Math.floor(view.pos / (view.span / 26));
          sound.noise({ release: 0.03, gain: 0.035, filter: { type: 'lowpass', freq: 700 }, id: 'step' });
        }
        if (stop) {
          view.stop = view.pos;
          view.phase = 'back';
          sound.tone({ freq: 1500, to: 1150, type: 'sine', release: 0.22, gain: 0.07, id: 'whistle' });
        }
        return;
      }
      if (view.phase === 'back') {
        view.pos = Math.max(view.best, view.pos - Math.max(0.25 * view.span, (view.stop - view.best) / 0.7) * dt);
        if (view.pos <= view.best) view.phase = 'done';
      }
      if (!c.ready) return;
      view.fog = damp(view.fog, 0, 4, dt);
      view.low = damp(view.low, c.val[c.bottom], 8, dt);
      if (view.phase !== 'done') return;
      if (!told) {
        conclude();
        if (view.best === c.bottom) sound.chord(['C5', 'E5', 'G5'], { strum: 0.05, gain: 0.06 });
      }
      if (view.fog < 0.01 && Math.abs(view.span - wantSpan) < 0.2 && Math.abs(view.low - c.val[c.bottom]) < 1e-5) return false;
    });

    return (now, changed) => {
      const first = changed.length === 3;
      const c = valley(now.lr, now.depth).reach(8);
      const more = c === view.c && now.rounds > view.patience;
      wantSpan = spanFor(now.lr, now.rounds);
      view.patience = now.rounds;
      if (c !== view.c || first) {
        view.c = c;
        view.span = wantSpan;
        view.low = c.val[c.bottom];
      }
      if (still) {
        skip();
        if (first) out.say(null);
        else conclude();
        return;
      }
      view.phase = 'out';
      // 同一座山、耐心變多：從站著的地方接著走；不然就回起點
      if (!more) Object.assign(view, { pos: 0, best: 0, stop: 0 });
      told = first;
      if (!first) out.say(`連續 ${now.rounds} 棵沒有更低，它就回頭。看它走到哪。`);
    };
  },
});
