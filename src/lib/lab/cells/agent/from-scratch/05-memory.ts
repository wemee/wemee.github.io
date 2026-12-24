import { clamp, sound } from '@/lib/kit';
import { INK, mix } from '@/lib/lab/colors';
import { fit, WHO, wrap } from '@/lib/lab/agent/ink';
import TAPE from '@/lib/lab/agent/scroll.json';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick, snip } from '@/lib/lab/live/params';
import { SANS, type Ctx } from '@/lib/lab/plot';
import './phone.css';

interface Tape {
  /** 聊過的話，一來一往 */
  history: { role: 'user' | 'assistant'; content: string }[];
  /** 問題、答案裡要有哪個字才算記得、那件事寫在第幾則 */
  asks: { q: string; want: string; from: number }[];
  /** 逐字留 n 則時，更早的被摘要成什麼 */
  summary: Record<string, string>;
  /** 「第幾題-n-有沒有摘要」→ 回答 */
  runs: Record<string, string>;
}
const { history: TALK, asks: ASKS, summary: SUMMARY, runs: RUNS } = TAPE as unknown as Tape;
const KEEPS = Object.keys(SUMMARY).map(Number).sort((a, b) => a - b);
const ALL = TALK.length;
const CHARS = TALK.map((m) => [...m.content].length);
export const TOTAL = CHARS.reduce((a, b) => a + b);
/** 線停在第幾則上面，下面那幾則一共幾個字。線在動的時候，切到的那一則按比例算 */
export const sentChars = (line: number) => Math.round(CHARS.reduce((sum, c, i) => sum + c * clamp(i + 1 - line, 0, 1), 0));

export interface View {
  keep: number;
  /** 線現在在第幾則上面（動畫中會有小數） */
  line: number;
  summary: string | null;
  ask: string;
  answer: string;
  knows: boolean;
  /** 那件事寫在第幾則 */
  from: number;
  said: number;
}

export function remember(ask: string, keep: number, sum: boolean): View {
  const i = ASKS.findIndex((a) => a.q === ask);
  const { want, from } = ASKS[i];
  const summary = sum && SUMMARY[keep] ? SUMMARY[keep] : null;
  const answer = RUNS[`${i}-${keep}-${summary ? 1 : 0}`];
  return { keep, line: ALL - keep, summary, ask, answer, knows: new RegExp(want).test(answer), from, said: 1 };
}

export function layout(w: number, h: number) {
  const narrow = w < 600;
  const row = narrow ? Math.min(15.5, (h * 0.6) / ALL) : (h - 4) / ALL;
  return { narrow, row, wide: narrow ? w : Math.round(w * 0.53), top: 2 };
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { narrow, row, wide, top } = layout(w, h);
  const cut = top + v.line * row;
  const end = top + ALL * row;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // 亮著的這一塊，就是這次真的寄給模型的字
  ctx.fillStyle = INK.raise;
  ctx.fillRect(0, cut, wide, end - cut);
  const size = narrow ? 12 : Math.min(16, row * 0.66);
  ctx.font = `${size}px ${SANS}`;
  const room = wide - (narrow ? 26 : 44);
  TALK.forEach((m, i) => {
    const y = top + (i + 0.5) * row;
    const sent = i + 0.5 > v.line;
    const mine = m.role === 'user';
    const x = mine ? (narrow ? 6 : 12) : narrow ? 18 : 34;
    ctx.font = `${mine && sent ? 700 : 400} ${size}px ${SANS}`;
    const first = wrap(ctx, m.content.replace(/\s+/g, ' '), room - (mine ? 0 : 12));
    const text = first.length > 1 ? `${first[0].slice(0, -1)}…` : first[0];
    ctx.fillStyle = sent ? (mine ? WHO.you : WHO.model) : INK.dim;
    ctx.fillText(text, x, y + 1);
    if (!sent) {
      ctx.fillStyle = INK.faint;
      ctx.fillRect(x, y, ctx.measureText(text).width, 1);
    }
    if (i === v.from) {
      // 答案寫在這一則
      ctx.fillStyle = sent ? WHO.code : WHO.wrong;
      ctx.fillRect(0, y - row * 0.36, narrow ? 3 : 5, row * 0.72);
    }
  });

  // 可以拖的那條線
  ctx.fillStyle = INK.touch;
  ctx.fillRect(0, cut - 1.25, wide, 2.5);
  const hx = wide - (narrow ? 14 : 20);
  ctx.beginPath();
  ctx.arc(hx, clamp(cut, 9, h - 9), narrow ? 8 : 9, 0, Math.PI * 2);
  ctx.fill();

  const x = narrow ? 0 : wide + 36;
  const right = narrow ? w : w - x;
  let y = narrow ? end + 9 : 4;
  let floor = narrow ? h : end - 40;
  // 摘要也是寄出去的字，只是模型自己寫的。手機放在最底下：開關摘要時，答案待在同一個地方才好比較
  if (v.summary) {
    const s = narrow ? 12 : 15;
    ctx.font = `${s}px ${SANS}`;
    const whole = wrap(ctx, `先前對話摘要：${v.summary}`, right - (narrow ? 12 : 24));
    const lines = whole.slice(0, narrow ? 3 : 7);
    if (lines.length < whole.length) lines.push(`${lines.pop()!.slice(0, -1)}…`);
    const tall = lines.length * s * 1.4 + (narrow ? 8 : 18);
    const by = narrow ? h - tall : y;
    ctx.fillStyle = INK.raise;
    ctx.fillRect(x, by, right, tall);
    ctx.fillStyle = mix(WHO.model, INK.bg, 0.08);
    lines.forEach((l, i) => ctx.fillText(l, x + (narrow ? 6 : 12), by + (narrow ? 4 : 9) + (i + 0.5) * s * 1.4));
    if (narrow) floor = by - 2;
    else y += tall + 16;
  }
  // 記得越多，每問一次就要寄越多字
  const raw = sentChars(v.line);
  const extra = v.summary ? [...v.summary].length : 0;
  const sent = `寄出 ${raw}${extra ? '' : ' 字'}`;
  const plus = extra ? `＋摘要 ${extra} 字` : '';
  const bar = narrow ? 0 : 10;
  if (narrow) {
    ctx.font = `12px ${SANS}`;
    const wide = ctx.measureText(plus).width;
    ctx.fillStyle = INK.dim;
    ctx.fillText(sent, w - wide - ctx.measureText(sent).width, y + 9);
    ctx.fillStyle = WHO.model;
    ctx.fillText(plus, w - wide, y + 9);
  } else {
    const by = end - bar;
    ctx.fillStyle = INK.raise;
    ctx.fillRect(x, by, right, bar);
    const px = right / TOTAL;
    ctx.fillStyle = mix(WHO.you, INK.bg, 0.3);
    ctx.fillRect(x, by, raw * px, bar);
    ctx.fillStyle = WHO.model;
    ctx.fillRect(x + raw * px + 2, by, Math.max(0, extra * px - 2), bar);
    ctx.font = `15px ${SANS}`;
    ctx.fillStyle = WHO.you;
    ctx.fillText(sent, x, by - 15);
    const after = x + ctx.measureText(sent).width;
    ctx.fillStyle = WHO.model;
    ctx.fillText(plus, after, by - 15);
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'right';
    ctx.fillText(`全部 ${TOTAL} 字`, x + right, by - 15);
    ctx.textAlign = 'left';
  }
  const s = narrow ? 13 : 18;
  ctx.font = `700 ${s}px ${SANS}`;
  ctx.fillStyle = WHO.you;
  ctx.fillText(v.ask, x, y + s * 0.7);
  y += s * 1.7;
  ctx.globalAlpha = v.said;
  const left = Math.max(30, floor - y - 4);
  const f = fit(ctx, v.answer, right, { size: narrow ? 24 : 42, min: narrow ? 13 : 15, height: left, font: (px) => `900 ${px}px ${SANS}` });
  ctx.fillStyle = v.knows ? WHO.model : WHO.wrong;
  f.lines.forEach((l, i) => ctx.fillText(l, x, y + (i + 0.5) * f.size * 1.3));
  ctx.globalAlpha = 1;
}

export default defineCell({
  ask: '剛剛才講過，它怎麼就忘了？',
  invite: `把 \`${ALL}\` 往左拖，看它忘了什麼。`,
  code: `
    mem.history = mem.history[-[[keep]]:]  # 只留最近幾則

    def messages(self):  # 每問一次，就寄這些給模型
        sys = self.system
        [[sum|if self.summary: sys += "\\n\\n先前對話摘要：" + self.summary]]
        return [{"role": "system", "content": sys}] + self.history

    say("[[ask]]")
  `,
  params: {
    keep: num(ALL, { values: KEEPS, label: '最近幾則一字不漏地留著' }),
    sum: snip(false, { label: '把更早的對話摘要成幾句，一起寄出去' }),
    ask: pick(ASKS[0].q, ASKS.map((a) => a.q), { label: '你問它什麼' }),
  },
  height: 320,
  demo: [{ set: 'keep', to: KEEPS[1], ms: 1300, hold: 2200 }],
  note: '對話、摘要和回答都是 Qwen2.5-1.5B-Instruct 在 Mac 上真的寫的，先錄好再播放，簡體字和大陸用語換成了台灣的。',
  leaves: '記憶裡沒有的事，它要去哪裡查？',

  run(out) {
    let view = remember(out.values.ask, out.values.keep, out.values.sum);
    let goal = ALL - out.values.keep;
    const stage = out.canvas({ height: (w) => (w < 600 ? [280, 330] : [280, 340]), label: '寄給模型的對話' }, (ctx, w, h) => draw(ctx, w, h, view));
    out.loop((dt) => {
      const d = out.reduced ? 1 : 1 - Math.exp(-dt * 16);
      view.line += (goal - view.line) * d;
      view.said = Math.min(1, view.said + (out.reduced ? 1 : dt * 4));
      if (Math.abs(goal - view.line) < 0.01 && view.said >= 1) {
        view.line = goal;
        return false;
      }
    });
    const at = (y: number) => {
      const { row, top } = layout(stage.width, stage.height);
      const n = ALL - (y - top) / row;
      return KEEPS.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
    };
    stage.drag({
      start: ({ x, y }) => {
        const { row, top, wide } = layout(stage.width, stage.height);
        return x < wide + 10 && Math.abs(y - (top + view.line * row)) < 24 ? undefined : false;
      },
      move: ({ y }) => out.set('keep', at(y)),
    });

    return (v, changed) => {
      const { line, answer } = view;
      view = remember(v.ask, v.keep, v.sum);
      goal = view.line;
      view.line = line;
      if (view.answer !== answer) view.said = 0;
      if (changed.length === 1 && changed[0] === 'keep') sound.click({ id: 'cut', gain: 0.05, freq: 500 + v.keep * 60 });
      const lost = view.from < ALL - v.keep;
      stage.label = `寄出最近 ${v.keep} 則${view.summary ? '和一段摘要' : ''}。問：${v.ask} 它答：${view.answer}`;
      if (!lost) out.say(view.knows ? (v.keep === ALL ? null : '那句話還在寄出去的範圍裡，所以它答得出來。') : '那句話明明寄出去了，它還是答不好。小模型就是這樣。');
      else if (view.answer.includes('公園')) out.say('你沒有說過公園。是它自己加的，摘要當成真的留了下來。');
      else if (!view.summary) out.say(view.knows ? '那句話沒寄出去，它碰巧猜對了。' : '那句話沒有寄出去。它不是忘了，是根本沒看到。');
      else out.say(view.knows ? '原話不在了，摘要裡還有，所以它答得出來。' : '摘要把這件事漏掉了。省下來的字，就是忘掉的事。');
    };
  },
});
