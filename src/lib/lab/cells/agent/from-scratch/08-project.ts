import { clamp, ease, sound } from '@/lib/kit';
import { INK, mix } from '@/lib/lab/colors';
import { fit, WHO, wrap } from '@/lib/lab/agent/ink';
import TAPE from '@/lib/lab/agent/exam.json';
import { calculator, lastNumber } from '@/lib/lab/agent/tools';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick, snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

interface Tape {
  models: string[];
  /** 題目、手機上的短題目、正確答案的算式 */
  exam: { q: string; short: string; truth: string }[];
  /** 「第幾個模型-有沒有查資料-有沒有計算機」→ 十題的過程：[叫誰, 給什麼, 拿到什麼] */
  runs: Record<string, { steps: [string, string, string][]; answer: string | null }[]>;
}
const { models: MODELS, exam: EXAM, runs: RUNS } = TAPE as unknown as Tape;
export const TOTAL = EXAM.length;

/** 答案裡最後一個數字，是正解四捨五入來的就給分（寫 5 或 5.03 都行，5.04 不行；差超過 1% 也不行） */
export const pass = (answer: string | null, truth: string) => {
  const said = answer === null ? null : lastNumber(answer);
  if (said === null) return false;
  const off = Math.abs(said - Number(calculator(truth)));
  const places = String(said).split('.')[1]?.length ?? 0;
  return off <= 0.5 * 10 ** -places + 1e-9 && off <= Math.abs(Number(calculator(truth))) * 0.01;
};
/** 印在解答上的數字，小數兩位 */
export const key = (truth: string) => String(Number(Number(calculator(truth)).toFixed(2)));
export interface Row {
  steps: [string, string, string][];
  answer: string | null;
  ok: boolean;
}
export const sit = (model: string, search: boolean, calc: boolean): Row[] =>
  RUNS[`${MODELS.indexOf(model)}-${search ? 1 : 0}-${calc ? 1 : 0}`].map((r, i) => ({ ...r, ok: pass(r.answer, EXAM[i].truth) }));

/** 叫了哪幾支工具，連叫同一支就寫幾次 */
export const trail = (steps: Row['steps']) => {
  const runs: [string, number][] = [];
  for (const [tool] of steps) {
    const name = tool || '沒照格式寫';
    if (runs.at(-1)?.[0] === name) runs.at(-1)![1]++;
    else runs.push([name, 1]);
  }
  return runs.map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(' → ');
};
/** 考幾分，滿分 100 */
export const points = (model: string, search: boolean, calc: boolean) => sit(model, search, calc).filter((r) => r.ok).length * (100 / TOTAL);

export interface View {
  model: string;
  rows: Row[];
  /** 攤開哪一題的過程 */
  open: number;
  /** 改到第幾題（動畫中會有小數） */
  marked: number;
}

const PEN = '#c4302b';
const BLACK = '#2b3a40';

export function layout(w: number, h: number) {
  const narrow = w < 600;
  const head = narrow ? 34 : 54;
  const wide = narrow ? w : Math.round(w * 0.55);
  const paper = narrow ? Math.round(h * 0.74) : h;
  return { narrow, head, wide, paper, row: (paper - head - (narrow ? 4 : 8)) / TOTAL };
}

/** 紅筆的勾和叉，一筆一筆畫 */
function mark(ctx: Ctx, x: number, y: number, r: number, ok: boolean, t: number) {
  ctx.strokeStyle = PEN;
  ctx.lineWidth = Math.max(2, r * 0.28);
  ctx.lineCap = 'round';
  ctx.beginPath();
  const line = (ax: number, ay: number, bx: number, by: number, part: number) => {
    if (part <= 0) return;
    ctx.moveTo(x + ax * r, y + ay * r);
    ctx.lineTo(x + (ax + (bx - ax) * Math.min(1, part)) * r, y + (ay + (by - ay) * Math.min(1, part)) * r);
  };
  if (ok) {
    line(-0.8, 0, -0.2, 0.7, t * 3);
    line(-0.2, 0.7, 1, -0.9, (t - 0.33) * 1.5);
  } else {
    line(-0.7, -0.7, 0.7, 0.7, t * 2);
    line(0.7, -0.7, -0.7, 0.7, (t - 0.5) * 2);
  }
  ctx.stroke();
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { narrow, head, wide, paper, row } = layout(w, h);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // 考卷
  ctx.fillStyle = INK.white;
  ctx.fillRect(0, 0, wide, paper);
  const pad = narrow ? 8 : 16;
  ctx.fillStyle = BLACK;
  ctx.font = `700 ${narrow ? 14 : 18}px ${SANS}`;
  ctx.fillText('姓名', pad, head * 0.52);
  const nx = pad + (narrow ? 36 : 48);
  ctx.font = `700 ${narrow ? 14 : 20}px ${MONO}`;
  ctx.fillText(v.model, nx, head * 0.52);
  ctx.fillStyle = mix(BLACK, INK.white, 0.6);
  ctx.fillRect(nx - 4, head * 0.52 + (narrow ? 10 : 15), wide - nx - (narrow ? 86 : 150), 1);

  const done = Math.floor(v.marked);
  const score = v.rows.slice(0, done).filter((r) => r.ok).length * (100 / TOTAL);
  const ss = narrow ? 28 : 46;
  const sy = narrow ? 14 : 23;
  ctx.fillStyle = PEN;
  ctx.font = `900 ${ss}px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(String(score), wide - (narrow ? 12 : 26), sy);
  const sw = ctx.measureText(String(score)).width;
  ctx.textAlign = 'left';
  if (v.marked >= TOTAL) for (const k of [0, 1]) ctx.fillRect(wide - (narrow ? 14 : 30) - sw, sy + ss * 0.44 + k * (narrow ? 3 : 5), sw + (narrow ? 6 : 10), narrow ? 1.2 : 2);

  const size = narrow ? 12.5 : Math.min(16, row * 0.58);
  const ax = Math.round(wide * (narrow ? 0.6 : 0.64));
  v.rows.forEach((r, i) => {
    const y = head + i * row;
    const cy = y + row / 2;
    if (i === v.open) {
      ctx.fillStyle = mix(WHO.model, INK.white, 0.72);
      ctx.fillRect(0, y, wide, row);
    }
    ctx.fillStyle = mix(BLACK, INK.white, 0.82);
    ctx.fillRect(pad, y, wide - pad * 2, 1);
    ctx.font = `${size}px ${SANS}`;
    ctx.fillStyle = BLACK;
    ctx.fillText(`${i + 1}. ${EXAM[i].short}`, pad, cy + 1);
    const t = clamp(v.marked - i, 0, 1);
    // 只抄答案裡的那個數字，整句在右邊看
    const n = r.answer === null ? '沒寫完' : lastNumber(r.answer) === null ? '寫不出來' : String(Number(lastNumber(r.answer)!.toFixed(3)));
    ctx.font = `800 ${size * 1.08}px ${n.length && /\d/.test(n) ? MONO : SANS}`;
    ctx.fillStyle = '#4a4fb3';
    ctx.fillText(n, ax, cy + 1);
    if (t > 0) mark(ctx, wide - (narrow ? 22 : 36), cy, Math.min(narrow ? 7 : 10, row * 0.36), r.ok, ease.outQuad(t));
  });

  // 那一題是怎麼做的
  const r = v.rows[v.open];
  const x = narrow ? 0 : wide + 32;
  const room = w - x;
  let y = narrow ? paper + 8 : 2;
  const base = narrow ? 13 : 16;
  ctx.font = `700 ${base}px ${SANS}`;
  ctx.fillStyle = WHO.you;
  const q = wrap(ctx, `${v.open + 1}. ${EXAM[v.open].q}`, room).slice(0, narrow ? 1 : 2);
  q.forEach((l, i) => ctx.fillText(l, x, y + (i + 0.6) * base * 1.35));
  y += q.length * base * 1.35 + (narrow ? 2 : 10);
  if (narrow) {
    // 手機只放得下兩行：叫了誰、最後說什麼
    ctx.font = `12px ${MONO}`;
    ctx.fillStyle = WHO.code;
    const path = trail(r.steps) || '沒有用工具';
    ctx.fillText(wrap(ctx, path, room)[0], x, y + 8);
    y += 18;
    const f = fit(ctx, r.answer ?? '五步用完，還沒交卷', room, { size: 16, min: 12, lines: 1, font: (s) => `800 ${s}px ${SANS}` });
    ctx.fillStyle = r.ok ? WHO.model : WHO.wrong;
    const said = f.lines.length > 1 ? `${f.lines[0].slice(0, -1)}…` : f.lines[0];
    ctx.fillText(said, x, y + 9);
    if (!r.ok && v.marked >= TOTAL) {
      ctx.font = `12px ${SANS}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText(`正解 ${key(EXAM[v.open].truth)}`, x, y + 28);
    }
    return;
  }
  const answerH = r.ok ? 72 : 96;
  const each = Math.min(64, (h - y - answerH) / Math.max(1, r.steps.length));
  const big = each >= 46;
  r.steps.forEach(([tool, input, got], i) => {
    const top = y + i * each;
    const call = fit(ctx, tool ? `${tool}(${input ? `"${input}"` : ''})` : '沒有照格式寫', room, { size: 16, min: 11, lines: 1, font: (s) => `700 ${s}px ${MONO}` });
    ctx.fillStyle = WHO.model;
    ctx.fillText(call.lines[0], x, top + (big ? 14 : each * 0.28));
    ctx.font = `${big ? 15 : 13}px ${SANS}`;
    ctx.fillStyle = /錯誤|沒有名為|沒解析到/.test(got) ? INK.orange : WHO.code;
    const back = wrap(ctx, got, room - 18);
    const show = big && back.length > 1 && each >= 60 ? back.slice(0, 2) : back.slice(0, 1);
    show.forEach((l, k) => ctx.fillText(k === show.length - 1 && back.length > show.length ? `${l.slice(0, -1)}…` : l, x + 18, top + (big ? 35 + k * 19 : each * 0.72)));
  });
  if (!r.steps.length) {
    ctx.font = `15px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('沒有用任何工具', x, y + 12);
  }
  const ay = y + Math.max(1, r.steps.length) * each;
  const f = fit(ctx, r.answer ?? '五步用完，還沒交卷', room, { size: 26, min: 15, lines: 2, font: (s) => `800 ${s}px ${SANS}` });
  ctx.fillStyle = r.ok ? WHO.model : WHO.wrong;
  const top = Math.min(ay, h - answerH) + 4;
  f.lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, x, top + (i + 0.5) * f.size * 1.3));
  if (r.ok || v.marked < TOTAL) return;
  ctx.font = `15px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText(`正解 ${key(EXAM[v.open].truth)}`, x, top + f.lines.length * f.size * 1.3 + 14);
}

export default defineCell({
  ask: '只換一顆腦，會差幾分？',
  invite: '把 `1.5B` 換成別的大小，看它考幾分。',
  code: `
    MODEL_ID = "Qwen/Qwen2.5-[[model]]-Instruct"
    TOOLS = {"get_current_time": get_current_time[[calc|, "calculator": calculator]]}
    [[search|TOOLS["retrieve"] = retrieve]]

    answers = [run_react(q) for q in EXAM]  # 同一張考卷，十題
    print(answers[[[open]]])
  `,
  params: {
    model: pick(MODELS[1], MODELS, { label: '模型有幾個參數' }),
    calc: snip(true, { label: '給它計算機' }),
    search: snip(true, { label: '讓它查知識庫' }),
    open: num(0, { min: 0, max: TOTAL - 1, label: '攤開第幾題' }),
  },
  height: 380,
  demo: [{ set: 'model', to: MODELS[2], hold: 2600 }],
  note: '三個模型都在 Mac 上考過，先錄好再播放，簡體字和大陸用語換成了台灣的。0.5B 和 1.5B 是原版，3B 是 4-bit 版。答案是正解四捨五入來的就給分。',
  leaves: '',

  run(out) {
    const { model, search, calc, open } = out.values;
    const view: View = { model: '', rows: sit(model, search, calc), open, marked: TOTAL };
    const stage = out.canvas({ height: (w) => (w < 600 ? [300, 372] : [310, 390]), label: '考卷' }, (ctx, w, h) => draw(ctx, w, h, view));
    out.loop((dt) => {
      if (view.marked >= TOTAL) return false;
      const was = Math.floor(view.marked);
      view.marked = out.reduced ? TOTAL : Math.min(TOTAL, view.marked + dt * 9);
      if (Math.floor(view.marked) > was) sound.click({ id: 'pen', gain: 0.05, freq: view.rows[was].ok ? 1300 : 500 });
    });
    stage.tap(({ x, y }) => {
      const { head, wide, row, paper } = layout(stage.width, stage.height);
      const i = Math.floor((y - head) / row);
      if (x <= wide && y < paper && i >= 0 && i < TOTAL) out.set('open', i);
    });
    stage.canvas.style.cursor = 'pointer';

    let first = true;
    return (v, changed) => {
      view.model = `Qwen2.5-${v.model}`;
      view.rows = sit(v.model, v.search, v.calc);
      view.open = v.open;
      if (!first && changed.some((c) => c !== 'open')) view.marked = 0;
      first = false;
      const score = points(v.model, v.search, v.calc);
      stage.label = `${view.model} 考了 ${score} 分。第 ${v.open + 1} 題它答：${view.rows[v.open].answer ?? '沒寫完'}`;
      if (changed.length === 1 && changed[0] === 'open') return;
      const full = points(v.model, true, true);
      const rare = sit(v.model, true, true).filter((r) => r.steps.length).length <= TOTAL / 4;
      const given = view.rows.filter((r) => r.answer !== null).length;
      if (!full && given) out.say(`${score} 分。十題只交了 ${given} 題，還都答錯。`);
      else if (!full) out.say(`${score} 分。${v.calc ? '計算機算對了，它也' : '它還是'}不會照格式交卷。`);
      else if (v.search && v.calc) out.say(v.model === MODELS[1] ? null : `程式一行都沒改，只換了模型：${score} 分。`);
      else if (!v.search && !v.calc) out.say(rare ? `兩支工具都收走，還有 ${score} 分。它本來就很少用。` : `兩支工具都收走，剩 ${score} 分。那 ${full} 分全靠工具。`);
      else if (score > full) out.say(`${v.calc ? '不能查資料' : '不給計算機'}，反而多了 ${score - full} 分。只差一題，可能是運氣。`);
      else out.say(`${v.calc ? '不能查資料' : '不給計算機'}，剩 ${score} 分。`);
    };
  },
});
