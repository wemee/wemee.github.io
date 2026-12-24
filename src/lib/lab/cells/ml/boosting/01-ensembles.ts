import { damp } from '@/lib/kit';
import { sound } from '@/lib/kit/sound';
import { bytes } from '@/lib/lab/boosting/bytes';
import data from '@/lib/lab/boosting/data/forest.json';
import { folk } from '@/lib/lab/boosting/folk';
import { INK, mix } from '@/lib/lab/colors';
import { seats } from '@/lib/lab/home';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { SANS, type Ctx } from '@/lib/lab/plot';

export const TREES = 200;
/** sklearn 的標籤：0 惡性、1 良性 */
export const TRUTH = bytes(data.y);
const FOLD = bytes(data.fold);
const P = TRUTH.length;
export const KINDS = ['惡性', '良性'] as const;
const TINT = [INK.orange, INK.cyan];

export interface Forest {
  /** 第 t 棵樹對第 i 個病人投什麼 */
  vote(t: number, i: number): number;
  /** ones[n][i]：前 n 棵樹有幾棵投良性 */
  ones: Uint8Array[];
}
function unpack(packed: string): Forest {
  const bits = bytes(packed);
  const stride = bits.length / TREES;
  const vote = (t: number, i: number) => (bits[t * stride + (i >> 3)] >> (7 - (i & 7))) & 1;
  const ones = [new Uint8Array(P)];
  for (let t = 0; t < TREES; t++) ones.push(ones[t].map((v, i) => v + vote(t, i)));
  return { vote, ones };
}
export const FORESTS = { mixed: unpack(data.mixed), copied: unpack(data.copied) };

/** 過半數投良性才算良性，平手歸惡性：跟 sklearn 的 predict 一樣 */
export const verdict = (f: Forest, n: number, i: number) => (f.ones[n][i] * 2 > n ? 1 : 0);
export function tally(f: Forest, n: number) {
  const wrong: number[] = [];
  const right = new Float64Array(5);
  const size = new Float64Array(5);
  for (let i = 0; i < P; i++) {
    size[FOLD[i]]++;
    if (verdict(f, n, i) === TRUTH[i]) right[FOLD[i]]++;
    else wrong.push(i);
  }
  // cross_val_score 是五折各算一次準確率再平均，不是 569 人一起算
  return { wrong, score: right.reduce((s, r, k) => s + r / size[k], 0) / 5 };
}
/** 每棵樹自己一個人考，平均錯幾個 */
export const lonely = (f: Forest) => {
  let wrong = 0;
  for (let t = 0; t < TREES; t++) for (let i = 0; i < P; i++) if (f.vote(t, i) !== TRUTH[i]) wrong++;
  return wrong / TREES;
};

/** 兩百棵各看各的一起投也看錯，才算真的難；其他人只是這時候的樹碰巧看錯 */
export const hard = (patient: number) => verdict(FORESTS.mixed, TREES, patient) !== TRUTH[patient];
/** 點了某個病人之後那句話 */
export function about(copy: boolean, n: number, patient: number): string {
  const f = copy ? FORESTS.copied : FORESTS.mixed;
  const yes = f.ones[n][patient];
  const most = Math.max(yes, n - yes);
  const call = verdict(f, n, patient);
  const vote = most * 2 === n ? `${most} 比 ${most} 平手，算成${KINDS[call]}` : `${most} 棵說他是${KINDS[call]}`;
  if (call === TRUTH[patient]) return `${vote}，對了。點紅色的看看是誰難倒${n === 1 ? '它' : '它們'}。`;
  if (copy) {
    const how = n >= 10 && most >= n * 0.9 ? `${most < n ? '幾乎' : ''}全票通過，照樣錯` : `其實是${KINDS[TRUTH[patient]]}`;
    return `${vote}，${how}。${hard(patient) ? '他真的難，各看各的也救不了。' : `${n < TREES ? `${TREES} 棵` : ''}各看各的就對了。`}`;
  }
  const later = n === TREES ? `${TREES} 棵一起投都看錯，他真的難。` : hard(patient) ? `他真的難，加到 ${TREES} 棵也還是錯。` : `加到 ${TREES} 棵，他就被救回來了。`;
  return `${vote}，其實是${KINDS[TRUTH[patient]]}。${later}`;
}
/** 換了設定之後那句話 */
export function remark(copy: boolean, n: number): string {
  const f = copy ? FORESTS.copied : FORESTS.mixed;
  const wrong = tally(f, n).wrong.length;
  if (n === 1) return `只有一棵，它說了算，錯 ${wrong} 個。加到 200 棵試試。`;
  if (copy) return n >= 20 ? `${n} 棵幾乎投同一種票，錯 ${wrong} 個。同一個腦袋複製再多份，還是一個腦袋。` : `看的都一樣，種 ${n} 棵跟種 1 棵差不多，錯 ${wrong} 個。加到 200 棵試試。`;
  if (n === 2) return `兩棵意見不同就算惡性，錯 ${wrong} 個。要多幾棵，錯的票才會互相抵銷。`;
  if (n < TREES) return `${n} 棵一起投，錯 ${wrong} 個。每棵錯在不同的人身上，票才會互相抵銷。`;
  return `單獨一棵平均錯 ${Math.round(lonely(f))} 個，200 棵各看各的，合起來只錯 ${wrong} 個。`;
}

/** 輪流上場的病人：意見最分歧的，和兩百棵一起錯的 */
export const QUEUE = (() => {
  const split = (i: number) => Math.abs(FORESTS.mixed.ones[TREES][i] / TREES - 0.5);
  const agree = (i: number) => Math.abs(FORESTS.copied.ones[TREES][i] / TREES - 0.5);
  const all = Array.from({ length: P }, (_, i) => i);
  const drama = all.filter((i) => verdict(FORESTS.mixed, TREES, i) === TRUTH[i] && verdict(FORESTS.copied, TREES, i) !== TRUTH[i]);
  return drama.sort((a, b) => split(a) - agree(a) - (split(b) - agree(b))).slice(0, 12);
})();

interface Voter {
  x: number;
  y: number;
  h: number;
  /** 樹冠現在的顏色 0 惡性～1 良性 */
  hue: number;
  /** 手舉多高、剛換票時跳一下 */
  hop: number;
  wait: number;
}
export interface View {
  voters: Voter[];
  forest: Forest;
  patient: number;
  wrong: Set<number>;
  score: number;
  dots: { x: number; y: number; r: number }[];
}

export function layout(w: number, h: number) {
  const wide = w >= 640;
  const bar = 26;
  if (wide) {
    const fw = Math.round(w * 0.6);
    return { wide, bar, forest: [0, bar + 6, fw, h - bar - 8], side: [fw + 36, 0, w - fw - 36, h] };
  }
  const gh = Math.min(112, h * 0.38);
  const forestH = h - gh - 52 - bar - 6;
  return { wide, bar, forest: [0, bar + 4, w, forestH], side: [0, h - gh - 48, w, gh + 48] };
}

/** 569 個病人排成一塊點陣 */
export function field(w: number, h: number) {
  let best = { r: 0, cols: 1 };
  for (let cols = 10; cols <= 80; cols++) {
    const pitch = Math.min(w / cols, h / Math.ceil(P / cols));
    if (pitch > best.r) best = { r: pitch, cols };
  }
  return Array.from({ length: P }, (_, i) => ({ x: ((i % best.cols) + 0.5) * best.r, y: (Math.floor(i / best.cols) + 0.5) * best.r, r: best.r * 0.36 }));
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, bar, forest, side } = layout(w, h);
  const n = v.voters.length;
  const truth = TRUTH[v.patient];
  const yes = v.forest.ones[n][v.patient];

  // 票數條：中線就是半數
  const fw = forest[2];
  const cut = (fw * (n - yes)) / n;
  ctx.fillStyle = TINT[0];
  ctx.fillRect(0, 0, cut, 6);
  ctx.fillStyle = TINT[1];
  ctx.fillRect(cut, 0, fw - cut, 6);
  ctx.fillStyle = INK.white;
  ctx.fillRect(fw / 2 - 1, -1, 2, 10);
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${wide ? 15 : 13}px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = TINT[0];
  ctx.fillText(`惡性 ${n - yes} 票`, 0, bar);
  ctx.textAlign = 'right';
  ctx.fillStyle = TINT[1];
  ctx.fillText(`良性 ${yes} 票`, fw, bar);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK.text;
  ctx.font = `${wide ? 14 : 13}px ${SANS}`;
  ctx.fillText(`第 ${v.patient + 1} 位病人，其實是${KINDS[truth]}`, fw / 2, bar);

  v.voters.forEach((t, k) => {
    const lift = Math.sin(Math.min(1, t.hop) * Math.PI) * t.h * 0.16;
    folk(ctx, {
      x: t.x, y: t.y - lift, h: t.h, kind: (k * 7) % 4,
      color: mix(TINT[0], TINT[1], t.hue), edge: INK.bg, up: t.hop, mood: 'calm',
    });
  });

  const [x, y, sw, sh] = side;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.white;
  const big = wide ? 64 : 38;
  ctx.font = `900 ${big}px ${SANS}`;
  const pct = `${(v.score * 100).toFixed(1)}`;
  const base = y + (wide ? 54 : 34);
  ctx.fillText(pct, x - 2, base);
  const pw = ctx.measureText(pct).width;
  ctx.font = `900 ${big * 0.46}px ${SANS}`;
  ctx.fillText('%', x + pw + 3, base);
  ctx.font = `700 ${wide ? 16 : 14}px ${SANS}`;
  ctx.fillStyle = INK.red;
  const note = `569 人裡看錯 ${v.wrong.size} 個`;
  if (wide) ctx.fillText(note, x, base + 28);
  else {
    ctx.textAlign = 'right';
    ctx.fillText(note, x + sw, base);
  }

  const top = base + (wide ? 44 : 14);
  v.dots = field(sw, sh - (top - y)).map((d) => ({ x: d.x + x, y: d.y + top, r: d.r }));
  v.dots.forEach((d, i) => {
    const bad = v.wrong.has(i);
    ctx.fillStyle = bad ? INK.red : '#2c5d69';
    ctx.beginPath();
    ctx.arc(d.x, d.y, bad ? d.r * 1.35 : d.r, 0, Math.PI * 2);
    ctx.fill();
  });
  const me = v.dots[v.patient];
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(me.x, me.y, me.r + 4, 0, Math.PI * 2);
  ctx.stroke();
}

export default defineCell({
  ask: '兩百棵樹投票，一定比較準嗎？',
  invite: '點亮那段暗掉的設定，讓每棵樹看的都一樣。',
  code: `
    X, y = load_breast_cancer(return_X_y=True)
    m = RandomForestClassifier(n_estimators=[[n]], random_state=0,
        [[copy|max_features=None, bootstrap=False]])
    s = cross_val_score(m, X, y, cv=5)
  `,
  params: {
    n: num(200, { values: [1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 75, 100, 150, 200], label: '種幾棵樹來投票' }),
    copy: snip(false, { label: '每棵樹都看同一份資料、同樣的特徵' }),
  },
  height: 330,
  demo: [{ set: 'copy', to: true, hold: 2400 }],
  note: '這些票是真的：先在 Mac 上用 scikit-learn 照 notebook 的設定種好兩座森林，五折交叉驗證，每位病人都由沒看過他的樹來投。',
  leaves: '各自投票，救得了亂猜，救不了大家一起看錯。要是後面的樹專門盯著前面的錯呢？',

  run(out) {
    let at = 0;
    let picked = false;
    const view: View = { voters: [], forest: FORESTS.mixed, patient: QUEUE[0], wrong: new Set(), score: 0, dots: [] };
    const stage = out.canvas({ height: [300, 370], label: '一群樹投票' }, (ctx, w, h) => draw(ctx, w, h, view));
    const place = () => {
      const [x, y, w, h] = layout(stage.width, stage.height).forest;
      return seats(view.voters.length, w, h).map((s) => ({ x: s.x + x, y: s.y + y, h: s.h }));
    };
    /** 換一位病人或換一座森林：從左到右一棵一棵改票 */
    const poll = () => view.voters.forEach((v) => (v.wait = out.reduced ? 0 : (v.x / Math.max(1, stage.width)) * 0.45 + 0.01));

    let clock = 0;
    out.loop((dt) => {
      const spots = place();
      view.voters.forEach((v, t) => {
        const s = spots[t];
        if (!v.h) Object.assign(v, s);
        const k = out.reduced ? 1e3 : 16;
        v.x = damp(v.x, s.x, k, dt);
        v.y = damp(v.y, s.y, k, dt);
        v.h = damp(v.h, s.h, k, dt);
        const want = view.forest.vote(t, view.patient);
        if (v.wait > 0) {
          if ((v.wait -= dt) <= 0) v.hop = 0.001;
          return;
        }
        v.hue = damp(v.hue, want, out.reduced ? 1e3 : 18, dt);
        if (v.hop > 0) v.hop = v.hop >= 1 ? 0 : v.hop + dt * 4;
      });
      if (out.reduced) return false;
      // 沒人點病人的話，每隔一陣子換下一位
      if ((clock += dt) > (picked ? 1e9 : 2.6)) {
        clock = 0;
        at = (at + 1) % QUEUE.length;
        view.patient = QUEUE[at];
        poll();
      }
    });

    const who = (p: { x: number; y: number }) => {
      let best = { d: 16, i: -1 };
      view.dots.forEach((d, i) => {
        const far = Math.hypot(d.x - p.x, d.y - p.y);
        if (far < best.d) best = { d: far, i };
      });
      return best.i;
    };
    stage.tap((p) => {
      const i = who(p);
      if (i < 0) return;
      picked = true;
      view.patient = i;
      poll();
      rustle();
      out.say(about(out.values.copy, out.values.n, i));
      out.ran();
    });
    stage.hover((p) => {
      stage.canvas.style.cursor = p && who(p) >= 0 ? 'pointer' : '';
    });
    const rustle = () => sound.noise({ release: 0.16, gain: 0.07, filter: { freq: 5200, to: 2400 }, id: 'rustle' });

    return ({ n: size, copy }, changed) => {
      view.forest = copy ? FORESTS.copied : FORESTS.mixed;
      while (view.voters.length < size) view.voters.push({ x: 0, y: 0, h: 0, hue: view.forest.vote(view.voters.length, view.patient), hop: 0, wait: 0 });
      view.voters.length = size;
      const { wrong, score } = tally(view.forest, size);
      view.wrong = new Set(wrong);
      view.score = score;
      if (changed.includes('copy') && changed.length === 1) {
        poll();
        clock = 0;
        rustle();
      }
      stage.label = `${size} 棵樹投票，準確率 ${(score * 100).toFixed(1)}%，看錯 ${wrong.length} 個`;
      out.say(changed.includes('copy') || changed.includes('n') ? remark(copy, size) : null);
    };
  },
});
