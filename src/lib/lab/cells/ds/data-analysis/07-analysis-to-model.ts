import { clamp } from '@/lib/kit/juice';
import { INK } from '@/lib/lab/colors';
import { chase } from '@/lib/kit';
import { actor, figure, nameTag, nearest, pack, paint, place, walk, type Actor } from '@/lib/lab/crowd';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { steady } from '@/lib/lab/steady';
import { describe, familySize, MEDIAN_AGE, PEOPLE, type Passenger } from '@/lib/lab/titanic';

/** notebook 裡 LogisticRegression(max_iter=1000) 學到的：712 個人，random_state=42。數字由 gen_ds_cells.py 算，測試會對 */
export const MODEL = {
  features: ['pclass', 'sex', 'age', 'fare', 'family_size'],
  coef: [-1.0470561643349343, 2.629447521638412, -0.03788985802122338, 0.003361501250520377, -0.18948023700192584],
  intercept: 2.2126640927671652,
  /** 訓練資料的平均乘客 */
  mean: [2.308988764044944, 0.3553370786516854, 29.459859550561795, 31.819826264044945, 1.8834269662921348],
} as const;

export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
export const predict = (x: ArrayLike<number>) => sigmoid(MODEL.coef.reduce((sum, c, i) => sum + c * x[i], MODEL.intercept));
export const row = (p: Passenger) => [p.pclass, p.sex === 'female' ? 1 : 0, p.age ?? MEDIAN_AGE, p.fare, familySize(p)];

/** 從平均的乘客出發，一欄一欄換成你的值，機率怎麼走 */
export function steps(x: ArrayLike<number>): { from: number; to: number }[] {
  let z = MODEL.coef.reduce((sum, c, i) => sum + c * MODEL.mean[i], MODEL.intercept);
  return MODEL.coef.map((c, i) => {
    const from = sigmoid(z);
    z += c * (x[i] - MODEL.mean[i]);
    return { from, to: sigmoid(z) };
  });
}

export const PROBA = PEOPLE.map((p) => predict(row(p)));
/** 全船照模型給的機率排隊，最沒希望的站最左邊 */
export const LINE = [...PEOPLE].sort((a, b) => PROBA[a.i] - PROBA[b.i]);
const LADDER = LINE.map((p) => PROBA[p.i]);
/** 這個機率排在隊伍的哪裡，0～1。同分的站在一起，取中間 */
export function rank(p: number): number {
  const below = (test: (q: number) => boolean) => {
    let [lo, hi] = [0, LADDER.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (test(LADDER[mid])) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return (below((q) => q < p - 1e-9) + below((q) => q <= p + 1e-9)) / 2 / LADDER.length;
}
/** 隊伍裡離你最近的 40 個人 */
export function mates(p: number): Passenger[] {
  const at = Math.round(rank(p) * LINE.length);
  const from = clamp(at - 20, 0, LINE.length - 40);
  return LINE.slice(from, from + 40);
}

export interface View {
  crowd: Actor[];
  x: number[];
  /** 你現在的機率，正在走 */
  at: number;
  steps: { from: number; to: number }[];
  pick: Actor | null;
  hot: number;
}

const area = (w: number, h: number) => {
  const wide = w >= 640;
  const row = wide ? 21 : 16;
  const head = wide ? 58 : 46;
  return { wide, row, falls: head, base: h - 24, sky: head + row * 5, top: head + row * 5 + (wide ? 58 : 42) };
};

export function arrange(v: View, w: number, h: number) {
  const { top, base } = area(w, h);
  place(LINE.map((p) => v.crowd[p.i]), { ...pack(LINE.length, w, base - top), width: w, height: base - top }, 0, top);
}

const pct = (p: number) => `${Math.round(p * 100)}%`;

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, row: line, falls, base, sky, top } = area(w, h);
  const px = (p: number) => rank(p) * w;
  const size = wide ? 13 : 12;

  paint(ctx, v.crowd);

  // 模型只在這條線上做決定
  const cut = Math.round(px(0.5)) + 0.5;
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cut, top - 6);
  ctx.lineTo(cut, base + 4);
  ctx.stroke();

  // 每一欄推了你多少
  ctx.textBaseline = 'middle';
  ctx.font = `${size}px ${MONO}`;
  v.steps.forEach((s, k) => {
    const y = falls + (k + 0.5) * line;
    const [a, b] = [px(s.from), px(s.to)];
    const color = s.to >= s.from ? INK.green : INK.orange;
    if (v.hot === k) {
      ctx.fillStyle = INK.raise;
      ctx.fillRect(0, y - line / 2, w, line);
    }
    ctx.strokeStyle = INK.faint;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(b, y);
    ctx.lineTo(b, y + line);
    ctx.stroke();
    ctx.fillStyle = color;
    const thick = wide ? 11 : 8;
    const tip = Math.sign(b - a) * Math.min(Math.abs(b - a), 7);
    ctx.beginPath();
    ctx.moveTo(a, y - thick / 2);
    ctx.lineTo(b - tip, y - thick / 2);
    ctx.lineTo(b, y);
    ctx.lineTo(b - tip, y + thick / 2);
    ctx.lineTo(a, y + thick / 2);
    ctx.fill();
    // 欄位名寫在比較空的那一邊
    const text = `${MODEL.features[k]}=${v.x[k]}`;
    const right = Math.max(a, b) + 10 + ctx.measureText(text).width < w;
    ctx.textAlign = right ? 'left' : 'right';
    ctx.fillStyle = v.hot === k ? INK.white : INK.text;
    ctx.fillText(text, right ? Math.max(a, b) + 9 : Math.min(a, b) - 9, y);
  });

  // 你
  const x = clamp(px(v.at), 14, w - 14);
  const feet = top - 3;
  const tall = wide ? 46 : 34;
  ctx.strokeStyle = INK.cyan;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(px(v.steps[4].to), sky);
  ctx.lineTo(x, feet - tall - 3);
  ctx.stroke();
  ctx.beginPath();
  figure(ctx, x, feet, tall, v.x[2] < 16 ? 'child' : v.x[1] ? 'woman' : 'man');
  ctx.fillStyle = INK.cyan;
  ctx.fill();
  ctx.strokeStyle = INK.bg;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.cyan;
  const big = wide ? 46 : 34;
  ctx.font = `900 ${big}px ${SANS}`;
  ctx.fillText(pct(v.at), 0, big * 0.84);
  const after = ctx.measureText(pct(v.at)).width + 12;
  ctx.font = `700 ${wide ? 17 : 14}px ${SANS}`;
  ctx.fillText('你活下來的機率', after, big * 0.84);
  ctx.textAlign = 'right';
  ctx.fillStyle = INK.white;
  ctx.fillText(v.at >= 0.5 ? '模型猜：活' : '模型猜：死', w, big * 0.84);

  // 排在這裡的人，模型給幾成
  ctx.font = `${size}px ${MONO}`;
  ctx.textBaseline = 'top';
  for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    ctx.textAlign = 'center';
    ctx.fillStyle = t === 0.5 ? INK.white : INK.dim;
    ctx.fillText(pct(t), px(t), base + 8);
  }
  if (v.pick) {
    const p = v.pick.p;
    nameTag(ctx, w, h, v.pick, [...describe(p).slice(0, 2), `模型給 ${pct(PROBA[p.i])}，${describe(p)[2]}`]);
  }
}

/** 0～100 一格 1 英鎊，再上去一格 10 英鎊 */
const FARES = [...Array.from({ length: 101 }, (_, i) => i), ...Array.from({ length: 42 }, (_, i) => 110 + i * 10)];
const NAMES = ['pclass', 'sex', 'age', 'fare', 'family'] as const;

export default defineCell({
  ask: '換成你上船，模型給你幾成？',
  invite: '點一下 `sex=0`，讓它變成 1，其他一個字都不改。',
  code: `
    df["sex"] = df["sex"].map({"male": 0, "female": 1})
    model.fit(X_train, y_train)  # 邏輯迴歸，看過 712 個人
    you = dict(pclass=[[pclass]], sex=[[sex]], age=[[age]], fare=[[fare]], family_size=[[family]])
    model.predict_proba(pd.DataFrame([you]))[0, 1]
  `,
  params: {
    pclass: num(3, { min: 1, max: 3, label: '艙等' }),
    sex: pick('0', ['0', '1'], { label: '性別，0 是男、1 是女' }),
    age: num(28, { min: 0, max: 80, label: '年齡' }),
    fare: num(8, { values: FARES, label: '票價，英鎊' }),
    family: num(1, { min: 1, max: 11, label: '同行的家人，含自己' }),
  },
  height: 420,
  demo: [{ set: 'sex', to: '1', ms: 500, hold: 2400 }],
  note: '係數就是 notebook 那個模型學到的。全船照模型給的機率由低排到高，亮著的是真的活下來的人。箭頭從平均的乘客出發，換欄位的先後會影響每一段的長短。點一個人，就變成他。',
  leaves: '五個欄位，八成準。可是這五個，真的都有用嗎？',

  run(out) {
    steady(out);
    const crowd = PEOPLE.map(actor);
    const x0 = NAMES.map((n) => Number(out.values[n]));
    const view: View = { crowd, x: x0, at: predict(x0), steps: steps(x0), pick: null, hot: -1 };
    let size = '';
    let became: Passenger | null = null;
    let before = view.at;
    const lay = () => {
      const now = `${stage.width}x${stage.height}`;
      if (now === size) return;
      size = now;
      arrange(view, stage.width, stage.height);
    };
    const stage = out.canvas({ height: out.thumb ? 410 : [300, 440], label: '你在 891 個人裡的位置' }, (ctx, w, h) => {
      lay();
      draw(ctx, w, h, view);
    });
    out.loop((dt) => {
      lay();
      const k = out.reduced ? 1e3 : 8;
      let there = true;
      const go = (a: number, b: number) => {
        const next = chase(a, b, k, dt, 0.0005);
        there &&= next === b;
        return next;
      };
      view.at = go(view.at, predict(view.x));
      steps(view.x).forEach((s, i) => (view.steps[i] = { from: go(view.steps[i].from, s.from), to: go(view.steps[i].to, s.to) }));
      if (!walk(crowd, dt, out.reduced) && there) return false;
    });

    stage.hover((p) => {
      const { falls, row: line } = area(stage.width, stage.height);
      const k = p ? Math.floor((p.y - falls) / line) : -1;
      view.hot = k >= 0 && k < 5 ? k : -1;
      view.pick = p && view.hot < 0 ? nearest(crowd, p, 8) : null;
      stage.canvas.style.cursor = view.pick ? 'pointer' : '';
      out.light(view.hot < 0 ? null : NAMES[view.hot]);
    });
    stage.tap((p) => {
      const hit = nearest(crowd, p, 12);
      if (!hit) return;
      became = hit.p;
      const next = row(hit.p);
      NAMES.forEach((n, i) => out.set(n, n === 'sex' ? (next[i] ? '1' : '0') : next[i]));
      tell([]);
    });

    const tell = (changed: string[]) => {
      const p = predict(view.x);
      const [pclass, sex, , fare] = view.x;
      const saved = mates(p).filter((m) => m.alive).length;
      // 只有性別跟一開始不同：不管是一步到位還是繞回來的，都是同一個發現
      const onlySex = sex === 1 && x0.every((v, i) => i === 1 || v === view.x[i]);
      if (onlySex) before = predict(x0);
      if (became) out.say(`你成了 df.iloc[${became.i}]。模型給 ${pct(PROBA[became.i])}，${describe(became)[2]}。`);
      else if (onlySex || changed.join() === 'sex') out.say(`只改一個數字，${pct(before)} 變成 ${pct(p)}。這就是係數 ${sex ? '+' : ''}2.63 的份量。`);
      else if (changed.join() === 'fare' && fare >= 100 && pclass > 1) out.say(`票價貴了 ${fare - 8} 英鎊，只到 ${pct(p)}。艙等已經說過的事，票價就沒得說了。`);
      else out.say(`模型給你 ${pct(p)}。隊伍裡離你最近的 40 個人，真的活下來 ${saved} 個。`);
    };

    return (v, changed) => {
      const next = NAMES.map((n) => Number(v[n]));
      if (became && row(became).some((r, i) => Math.abs(r - next[i]) > 5.1)) became = null;
      before = predict(view.x);
      view.x = next;
      const p = predict(next);
      stage.label = `模型給你 ${pct(p)} 的生還機率，猜你${p >= 0.5 ? '活下來' : '沒活下來'}`;
      tell(changed);
    };
  },
});
