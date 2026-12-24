import { clamp, sound } from '@/lib/kit';
import { INK, mix } from '@/lib/lab/colors';
import { fit, WHO, wrap } from '@/lib/lab/agent/ink';
import TAPE from '@/lib/lab/agent/fan.json';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick, snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

interface Tape {
  /** 十張知識卡：畫面上的短名、全文 */
  cards: [string, string][];
  /** 問題，和回答裡要出現哪個字才算對。null＝卡片裡本來就沒有答案 */
  asks: [string, string | null][];
  /** 十張卡、再加上每個問題的 384 維向量，int16 */
  vec: string;
  /** 「第幾題-k-有沒有那句規定」→ 模型的回答 */
  runs: Record<string, string>;
}
const { cards: CARDS, asks: ASKS, vec: VEC, runs: RUNS } = TAPE as unknown as Tape;
const DIM = 384;
export const MAX_K = 5;

const vectors = (() => {
  let all: number[][] | null = null;
  return () => {
    if (all) return all;
    const raw = atob(VEC);
    const bytes = new DataView(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer);
    all = Array.from({ length: raw.length / 2 / DIM }, (_, i) => Array.from({ length: DIM }, (_, j) => bytes.getInt16((i * DIM + j) * 2, true) / 32767));
    return all;
  };
})();

/** kb_vecs @ q：每張卡片跟問題的內積。向量長度都是 1，所以就是餘弦 */
export function scores(ask: number): number[] {
  const all = vectors();
  const q = all[CARDS.length + ask];
  return CARDS.map((_, i) => all[i].reduce((s, x, j) => s + x * q[j], 0));
}
/** np.argsort(-scores) */
export const ranked = (s: number[]) => s.map((_, i) => i).sort((a, b) => s[b] - s[a]);

export type Verdict = 'right' | 'wrong' | 'unknown';
export function judge(answer: string, truth: string | null): Verdict {
  if (truth && answer.replace(/(\d),(?=\d{3})/g, '$1').includes(truth)) return 'right';
  return /不知道|沒有提到|無法|沒有相關/.test(answer) ? 'unknown' : 'wrong';
}

export interface View {
  ask: string;
  truth: string | null;
  scores: number[];
  /** 正在轉到哪個角度（動畫中） */
  angles: number[];
  /** 掃到第幾根射線（動畫中會有小數） */
  sweep: number;
  k: number;
  answer: string;
  /** 回答淡入 0～1 */
  said: number;
}

const angleOf = (s: number) => Math.acos(clamp(s, -1, 1));

/** 扇形的位置，畫圖和拖曳共用 */
export function layout(w: number, h: number) {
  const narrow = w < 600;
  const r = narrow ? Math.min(196, h * 0.66) : Math.min(h - 42, 300);
  return { narrow, r, ox: narrow ? 8 : 14, oy: (narrow ? 26 : 30) + r, labels: narrow ? r + 34 : r + 52 };
}

/** 掃描線現在的角度：停在第 k 根和第 k+1 根中間 */
export function edge(angles: number[], order: number[], sweep: number) {
  const at = (i: number) => (i < 0 ? 0 : i >= order.length ? angles[order.at(-1)!] + 0.1 : angles[order[i]]);
  const mid = (k: number) => (k <= 0 ? at(0) * 0.5 : (at(k - 1) + at(k)) / 2);
  const lo = Math.floor(sweep);
  return mid(lo) + (mid(Math.min(order.length, lo + 1)) - mid(lo)) * (sweep - lo);
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { narrow, r, ox, oy, labels } = layout(w, h);
  const order = ranked(v.scores);
  const tip = (a: number, len = r): [number, number] => [ox + Math.sin(a) * len, oy - Math.cos(a) * len];
  const cut = edge(v.angles, order, v.sweep);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // 掃過的扇形
  ctx.fillStyle = mix(WHO.code, INK.bg, 0.82);
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.arc(ox, oy, r, -Math.PI / 2, -Math.PI / 2 + cut);
  ctx.fill();
  ctx.strokeStyle = INK.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ox, oy, r, -Math.PI / 2, 0.02);
  ctx.stroke();

  // 名字排成一欄，靠近自己射線的高度，太擠就往下推
  const row = narrow ? 17 : 23;
  const ys: number[] = [];
  order.forEach((c, i) => (ys[i] = Math.max(tip(v.angles[c])[1], i ? ys[i - 1] + row : row / 2)));
  const over = ys.at(-1)! - (oy + (narrow ? 2 : 4));
  if (over > 0) for (let i = ys.length - 1, limit = oy + (narrow ? 2 : 4); i >= 0; i--, limit -= row) ys[i] = Math.min(ys[i], limit);
  order.forEach((c, i) => {
    const held = i < v.k;
    const [x, y] = tip(v.angles[c]);
    ctx.strokeStyle = held ? WHO.code : INK.faint;
    ctx.lineWidth = held ? (narrow ? 2.5 : 4) : narrow ? 1.2 : 1.6;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 4, y);
    ctx.lineTo(labels - (narrow ? 12 : 20), ys[i]);
    ctx.lineTo(labels - (narrow ? 5 : 8), ys[i]);
    ctx.stroke();
    ctx.fillStyle = held ? WHO.code : INK.faint;
    ctx.beginPath();
    ctx.arc(x, y, held ? (narrow ? 4 : 6) : 3, 0, Math.PI * 2);
    ctx.fill();
    const size = narrow ? 13 : 16;
    ctx.font = `${held ? 800 : 400} ${size}px ${SANS}`;
    ctx.fillStyle = held ? WHO.code : INK.dim;
    ctx.fillText(CARDS[c][0], labels, ys[i] + 1);
    ctx.font = `${held ? 700 : 400} ${narrow ? 12 : 15}px ${MONO}`;
    ctx.fillText(v.scores[c].toFixed(2), labels + (narrow ? 60 : 84), ys[i] + 1);
    if (v.truth && CARDS[c][1].includes(v.truth)) {
      ctx.fillStyle = WHO.you;
      ctx.font = `700 ${narrow ? 12 : 14}px ${SANS}`;
      ctx.fillText(narrow ? '◀' : '◀ 答案', labels + (narrow ? 92 : 124), ys[i] + 1);
    }
  });

  // 問題自己是正上方那根
  ctx.strokeStyle = WHO.you;
  ctx.lineWidth = narrow ? 2.5 : 4;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox, oy - r - (narrow ? 6 : 8));
  ctx.stroke();
  ctx.fillStyle = WHO.you;
  ctx.font = `700 ${narrow ? 13 : 16}px ${SANS}`;
  ctx.fillText('問題', ox + (narrow ? 7 : 10), oy - r - (narrow ? 8 : 10));

  // 可以拖的掃描線
  const [ex, ey] = tip(cut, r + (narrow ? 4 : 6));
  ctx.strokeStyle = INK.touch;
  ctx.lineWidth = narrow ? 2 : 2.5;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.fillStyle = INK.touch;
  ctx.beginPath();
  ctx.arc(ex, ey, narrow ? 8 : 9, 0, Math.PI * 2);
  ctx.fill();

  // 右邊（手機在下面）：問題、回答
  const ink = { right: WHO.model, wrong: WHO.wrong, unknown: INK.text }[judge(v.answer, v.truth)];
  if (narrow) {
    const top = oy + 14;
    const f = fit(ctx, v.answer, w, { size: 21, min: 14, lines: 2, font: (s) => `800 ${s}px ${SANS}` });
    ctx.globalAlpha = v.said;
    ctx.fillStyle = ink;
    f.lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, 0, top + (i + 0.6) * f.size * 1.28));
    ctx.globalAlpha = 1;
    return;
  }
  const x = labels + 196;
  const room = w - x;
  ctx.font = `17px ${SANS}`;
  ctx.fillStyle = WHO.you;
  const q = wrap(ctx, v.ask, room);
  q.forEach((l, i) => ctx.fillText(l, x, 14 + i * 24));
  // 最底下是真的塞進提示裡的那幾條資料
  const docs = order.slice(0, v.k);
  const line = 21;
  const bottom = h - docs.length * line - 4;
  ctx.font = `14px ${SANS}`;
  ctx.fillStyle = WHO.code;
  docs.forEach((c, i) => {
    const text = `[${i + 1}] ${CARDS[c][1]}`;
    let n = text.length;
    while (n > 4 && ctx.measureText(`${text.slice(0, n)}…`).width > room) n--;
    ctx.fillText(n < text.length ? `${text.slice(0, n)}…` : text, x, bottom + (i + 0.5) * line);
  });
  const top = 14 + q.length * 24 + 10;
  ctx.globalAlpha = v.said;
  const f = fit(ctx, v.answer, room, { size: 34, min: 17, height: bottom - top, font: (s) => `800 ${s}px ${SANS}` });
  ctx.fillStyle = ink;
  f.lines.forEach((l, i) => ctx.fillText(l, x, top + (i + 0.5) * f.size * 1.32));
  ctx.globalAlpha = 1;
}

export default defineCell({
  ask: '答案明明在卡片裡，它怎麼會不知道？',
  invite: '圖上的黃線往下掃，`k` 會變大。掃到幾張它才答對？',
  code: `
    q = "[[ask]]"
    scores = kb_vecs @ embedder.encode([q], normalize_embeddings=True)[0]
    top = np.argsort(-scores)[:[[k]]]  # 角度最小的 k 張
    ctx = "\\n".join(f"[{i+1}] {d}" for i, d in enumerate([KB[i] for i in top]))
    prompt = f"""只根據以下資料，用一句完整的話回答問題，句尾標注用了哪一條資料，例如「小明今年 10 歲 [2]。」
    [[idk|若資料中沒有答案，就說不知道。]]
    資料：
    {ctx}
    問題：{q}"""
    print("【有 RAG】", chat([{"role": "user", "content": prompt}]))
  `,
  params: {
    ask: pick(ASKS[0][0], ASKS.map(([q]) => q), { label: '問題' }),
    k: num(2, { min: 0, max: MAX_K, label: '拿幾張卡片給模型看' }),
    idk: snip(true, { label: '規定：沒有答案就說不知道' }),
  },
  height: 320,
  demo: [{ set: 'k', to: 3, ms: 900, hold: 2200 }],
  note: '每根射線的角度，就是那張卡片和問題的向量夾角，在你的瀏覽器裡算。向量（paraphrase-multilingual-MiniLM-L12-v2）和回答（Qwen2.5-1.5B-Instruct）是在 Mac 上先錄好的。',
  leaves: '查資料會了，算數也會了。一件要拆成好幾步的事呢？',

  run(out) {
    const at = (ask: string) => ASKS.findIndex(([q]) => q === ask);
    const make = ({ ask, k, idk }: { ask: string; k: number; idk: boolean }): View => {
      const i = at(ask);
      const s = scores(i);
      return { ask, truth: ASKS[i][1], scores: s, angles: s.map(angleOf), sweep: k, k, answer: RUNS[`${i}-${k}-${idk ? 1 : 0}`], said: 1 };
    };
    let goal = make(out.values);
    let view = { ...goal, angles: [...goal.angles] };
    const stage = out.canvas({ height: (w) => (w < 600 ? [280, 320] : [300, 340]), label: '問題和十張卡片的夾角' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      const d = out.reduced ? 1 : 1 - Math.exp(-dt * 11);
      let far = Math.abs(goal.k - view.sweep) + (1 - view.said);
      view.sweep += (goal.k - view.sweep) * d;
      view.said = Math.min(1, view.said + (out.reduced ? 1 : dt * 4));
      goal.angles.forEach((a, i) => {
        far += Math.abs(a - view.angles[i]);
        view.angles[i] += (a - view.angles[i]) * d;
      });
      if (far < 0.002) {
        view = { ...goal, angles: [...goal.angles] };
        return false;
      }
    });

    const near = (x: number, y: number) => {
      const { ox, oy, r } = layout(stage.width, stage.height);
      const order = ranked(goal.scores);
      const a = Math.atan2(x - ox, oy - y);
      let best = 0;
      for (let k = 1; k <= MAX_K; k++) if (Math.abs(edge(goal.angles, order, k) - a) < Math.abs(edge(goal.angles, order, best) - a)) best = k;
      return { k: best, off: Math.abs(edge(view.angles, order, view.sweep) - a) * r, dist: Math.hypot(x - ox, y - oy), r };
    };
    stage.drag({
      start: ({ x, y }) => {
        const n = near(x, y);
        return n.dist > n.r * 0.35 && n.dist < n.r + 30 && n.off < 34 ? undefined : false;
      },
      move: ({ x, y }) => out.set('k', near(x, y).k),
    });

    return (v, changed) => {
      goal = make(v);
      if (changed.includes('ask') && changed.length === 1) view = { ...goal, angles: view.angles, sweep: view.sweep, said: 0 };
      else view = { ...goal, angles: view.angles, sweep: view.sweep, said: view.answer === goal.answer ? view.said : 0 };
      if (changed.length === 1 && changed[0] === 'k') sound.click({ id: 'sweep', gain: 0.05, freq: 700 + v.k * 120 });
      const order = ranked(goal.scores);
      const verdict = judge(goal.answer, goal.truth);
      const place = goal.truth ? order.findIndex((c) => CARDS[c][1].includes(goal.truth!)) + 1 : 0;
      stage.label = `${v.ask} 拿了 ${v.k} 張卡片，模型說：${goal.answer}`;
      if (!goal.truth) {
        if (verdict === 'unknown') out.say('十張卡片都沒寫這件事，它照規定說不知道。');
        else out.say(v.idk ? '十張卡片都沒寫。規定要說不知道，它還是編了一個。' : '十張卡片都沒寫這件事，它自己編了一個。');
      } else if (v.k < place) {
        if (verdict === 'right') out.say('沒拿到卡片，它憑記憶答對了。這次運氣好。');
        else if (verdict === 'unknown') out.say(`有答案的那張排第 ${place}，你只拿了 ${v.k} 張。`);
        else out.say(/\[\d\]/.test(goal.answer) && !v.k ? '一張卡片都沒給，它連出處 [1] 都編好了。' : `有答案的那張排第 ${place}，沒拿到。它還是答得很肯定。`);
      } else if (verdict !== 'right') out.say('卡片拿到了，它還是答錯。');
      else out.say(place > 1 ? `有答案的那張排第 ${place}。拿到了，才答得出來。` : '有答案的那張就排第 1，拿一張就夠。');
    };
  },
});
