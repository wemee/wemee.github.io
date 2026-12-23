import { damp } from '@/lib/kit/juice';
import { INK } from '@/lib/lab/colors';
import { actor, nameTag, nearest, pack, paint, place, walk, type Actor } from '@/lib/lab/crowd';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { steady } from '@/lib/lab/steady';
import { describe, PEOPLE } from '@/lib/lab/titanic';
import { FOREST } from '@/lib/lab/titanic.forest';

const N = PEOPLE.length;
export const FEATS = ['pclass', 'sex', 'age', 'fare', 'family'] as const;
export type Feats = Record<(typeof FEATS)[number], boolean>;
export const key = (f: Feats) => FEATS.map((n) => (f[n] ? 1 : 0)).join('');
const ALL = '11111';

/** 這個組合對每個人猜得對不對 */
const RIGHT = Object.fromEntries(
  Object.entries(FOREST).map(([k, packed]) => {
    const bytes = atob(packed);
    return [k, PEOPLE.map((p) => ((bytes.charCodeAt(p.i >> 3) >> (7 - (p.i & 7))) & 1) === Number(p.alive))];
  }),
);
export const right = (k: string) => RIGHT[k];
export const score = (k: string) => RIGHT[k].filter(Boolean).length;
/** 31 種組合裡，有幾種猜得中這個人 */
export const HITS = PEOPLE.map((p) => Object.values(RIGHT).filter((r) => r[p.i]).length);
export const NEVER = PEOPLE.filter((p) => !HITS[p.i]);
/** 不看資料，全部猜死 */
export const BASE = PEOPLE.filter((p) => !p.alive).length;
const FULL = score(ALL);

export interface View {
  crowd: Actor[];
  now: string;
  /** 畫面上的人數，正在滾 */
  shown: number;
  /** 圈出一次都沒猜中的人，0～1 */
  ring: number;
  pick: Actor | null;
}

const area = (w: number) => {
  const wide = w >= 560;
  return { wide, top: wide ? 70 : 66, foot: 26 };
};

/** 猜對的站左邊，猜錯的站右邊，越難猜的越靠右 */
export function arrange(v: View, w: number, h: number) {
  const { top, foot } = area(w);
  const ok = RIGHT[v.now];
  const line = [...PEOPLE.filter((p) => ok[p.i]), ...PEOPLE.filter((p) => !ok[p.i]).sort((a, b) => HITS[b.i] - HITS[a.i] || a.i - b.i)];
  const height = h - top - foot;
  place(line.map((p) => v.crowd[p.i]), { ...pack(N, w, height), width: w, height }, 0, top);
  for (const a of v.crowd) a.tint = ok[a.p.i] ? null : INK.orange;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, top, foot } = area(w);
  const base = h - foot;
  const px = (n: number) => (n / N) * w;
  paint(ctx, v.crowd);

  // 猜對和猜錯的分界
  const x = px(v.shown);
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, top - 6);
  ctx.lineTo(x, base);
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  const big = wide ? 44 : w < 350 ? 28 : 32;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.white;
  ctx.font = `900 ${big}px ${SANS}`;
  const text = `猜對 ${Math.round(v.shown)} 人`;
  ctx.fillText(text, 0, big * 0.86);
  const after = ctx.measureText(text).width + 14;
  ctx.font = `700 ${wide ? 17 : 14}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText(`${((v.shown / N) * 100).toFixed(1)}%`, after, big * 0.86);
  ctx.textAlign = 'right';
  ctx.fillStyle = INK.orange;
  ctx.fillText(`猜錯 ${N - Math.round(v.shown)} 人`, w, big * 0.86);

  // 兩個可以比的數字：不看資料，和五欄都用
  ctx.font = `${wide ? 13 : 12}px ${MONO}`;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1.5;
  for (const [n, name, align] of [[BASE, `全部猜死 ${BASE}`, 'right'], [FULL, `${wide ? '五欄都用' : '五欄'} ${FULL}`, 'left']] as const) {
    ctx.strokeStyle = INK.dim;
    ctx.beginPath();
    ctx.moveTo(px(n), base);
    ctx.lineTo(px(n), base + 19);
    ctx.stroke();
    ctx.textAlign = align;
    ctx.fillStyle = INK.dim;
    ctx.fillText(name, px(n) + (align === 'right' ? -6 : 6), base + 14);
  }

  if (v.ring > 0.02) {
    const them = NEVER.map((p) => v.crowd[p.i]);
    const left = Math.min(...them.map((a) => a.x - a.h * 0.36));
    ctx.globalAlpha = v.ring;
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 2;
    ctx.strokeRect(left - 1, top - 4, w - left, base - top + 6);
    ctx.font = `700 13px ${SANS}`;
    ctx.fillStyle = INK.white;
    ctx.textAlign = 'right';
    ctx.fillText(`這 ${NEVER.length} 人，怎麼拿都猜錯`, w, top - 18);
    ctx.globalAlpha = 1;
  }
  if (v.pick) nameTag(ctx, w, h, v.pick, [...describe(v.pick.p), `31 種拿法，猜中他 ${HITS[v.pick.p.i]} 次`]);
}

export default defineCell({
  ask: '重要度第一名的欄位，拿掉會怎樣？',
  invite: '森林說票價最重要。點一下 `"fare"`，把它拿掉。',
  code: `
    model = RandomForestClassifier(n_estimators=200, random_state=42)
    feats = [[[pclass|"pclass",]] [[sex|"sex",]] [[age|"age",]] [[fare|"fare",]] [[family|"family_size"]] ]
    pred = cross_val_predict(model, d[feats], d["survived"], cv=5)
    print("猜對", (pred == d["survived"]).sum(), "人")
  `,
  params: {
    pclass: snip(true, { label: '用艙等' }),
    sex: snip(true, { label: '用性別' }),
    age: snip(true, { label: '用年齡' }),
    fare: snip(true, { label: '用票價' }),
    family: snip(true, { label: '用家庭人數' }),
  },
  height: 400,
  demo: [{ set: 'sex', to: false, ms: 300, hold: 2400 }],
  note: '31 種組合都用 scikit-learn 1.10 先算好，每個人都由沒看過他的那片森林來猜（5 折交叉驗證）。左邊亮暗是活與沒活，橘色是猜錯的人，越難猜的站越右邊。',
  leaves: '分析交出去了。那麼模型裡面是怎麼學的？下一站自己訓練一個。',

  run(out) {
    steady(out);
    const crowd = PEOPLE.map(actor);
    const view: View = { crowd, now: ALL, shown: FULL, ring: 0, pick: null };
    let size = '';
    /** 點過的人：手指放開、滑鼠離開，名牌都還留著 */
    let kept: Actor | null = null;
    const tried = new Set<string>();
    let found = false;
    const lay = () => {
      const now = `${stage.width}x${stage.height}${view.now}`;
      if (now === size) return;
      size = now;
      arrange(view, stage.width, stage.height);
    };
    const stage = out.canvas({ height: out.thumb ? 410 : [270, 420], label: '猜對與猜錯的人' }, (ctx, w, h) => {
      lay();
      draw(ctx, w, h, view);
    });
    out.loop((dt) => {
      lay();
      const k = out.reduced ? 1e3 : 7;
      const to = score(view.now);
      view.shown = damp(view.shown, to, k, dt);
      view.ring = damp(view.ring, found ? 1 : 0, k, dt);
      if (!walk(crowd, dt, out.reduced) && Math.abs(view.shown - to) < 0.2 && Math.abs(view.ring - Number(found)) < 0.02) {
        view.shown = to;
        return false;
      }
    });
    stage.hover((p) => {
      view.pick = p ? nearest(crowd, p, 9) : kept;
    });
    stage.tap(() => (kept = view.pick));

    return (feats: Feats, changed) => {
      const k = key(feats);
      if (k === '00000') throw new PyError('ValueError', 'at least one array or dtype is required', 'd[feats]', '一欄都不給，模型就沒有東西可以看。');
      if (!out.thumb && changed.length) tried.add(view.now).add(k);
      view.now = k;
      view.pick = kept = null;
      const got = score(k);
      const gap = got - FULL;
      stage.label = `用 ${k.replaceAll('0', '').length} 個欄位，猜對 ${got} 人，猜錯 ${N - got} 人`;
      if (k === '11101') out.say('只少猜對 7 個人。重要度第一名，拿掉幾乎沒差。再拿掉別欄比比看。');
      else if (k === '10111') out.say('少猜對 125 個人。真的少不了的是性別，它的重要度只排第二。');
      else if (k === '01000') out.say('只留性別就猜對 701 人。另外四欄加起來，也才多 27 個。');
      else if (k === '01111') out.say('還多猜對 1 個人。艙等要說的事，票價和年齡已經幫它說了。');
      else if (got < BASE) out.say(`猜對 ${got} 人，比閉著眼睛全部猜死還差。森林把雜訊也背起來了。`);
      else if (!found && tried.size >= 5) {
        // 框和這句話一起出現，只說一次。之後每一下都回答「這樣拿，少猜對幾個」
        found = true;
        out.say('框起來的 23 個人，31 種拿法全都猜錯：都是獨自上船，活下來的男人。');
      } else if (k === ALL) out.say('五欄都用，猜對 728 人。拿掉一欄試試。');
      else out.say(gap ? `猜對 ${got} 人，比五欄都用${gap > 0 ? '多' : '少'}猜對 ${Math.abs(gap)} 個。` : '跟五欄都用一樣，猜對 728 人。');
    };
  },
});
