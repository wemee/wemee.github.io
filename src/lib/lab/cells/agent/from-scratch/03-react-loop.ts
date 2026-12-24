import { clamp, ease, sound } from '@/lib/kit';
import { INK, mix } from '@/lib/lab/colors';
import { fit, WHO, wire, wrap } from '@/lib/lab/agent/ink';
import RUNS from '@/lib/lab/agent/react.json';
import { calculator, parseAction } from '@/lib/lab/agent/tools';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick, snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import './phone.css';

/** 錄好的：同一題，截斷與不截斷各跑一次，模型每一輪吐了什麼 */
interface Tape {
  q: string;
  /** 正確答案的算式，驗算用 */
  truth: string;
  cut: string[];
  raw: string[];
}
const TAPES = RUNS as Tape[];
const QUESTIONS = TAPES.map((t) => t.q);

/** 一輪：模型寫了什麼，你的電腦回了什麼 */
export interface Turn {
  thoughts: string[];
  /** 它寫出來的動作，例如 65*7 */
  calls: string[];
  /** 它自己編的「觀察」：那一行本來該由你的電腦寫 */
  fake: string | null;
  /** 你的電腦真的跑出來的結果。null＝沒有跑 */
  obs: string | null;
  final: string | null;
}
export interface Rally {
  turns: Turn[];
  /** 迴圈怎麼結束的：答了，還是撞到 max_steps */
  answer: string | null;
}

/** 照 notebook 的 run_react 走一遍。模型的話是錄好的，工具是當場跑的 */
export function runReact(tape: Tape, cut: boolean, maxSteps: number): Rally {
  const turns: Turn[] = [];
  for (const said of (cut ? tape.cut : tape.raw).slice(0, maxSteps)) {
    const thoughts = [...said.matchAll(/Thought:\s*(.+)/g)].map((m) => m[1].trim());
    const calls = [...said.matchAll(/Action Input:\s*(\{.*\})/g)].map((m) => String(parseAction(`Action: x\nAction Input: ${m[1]}`).args.expression ?? ''));
    const final = /Final Answer:\s*([^]*)$/.exec(said)?.[1].trim() ?? null;
    const { args } = parseAction(said);
    const fake = /Observation:\s*(.+)/.exec(said)?.[1].trim() ?? null;
    turns.push({ thoughts, calls, fake, obs: final === null ? calculator(String(args.expression ?? '')) : null, final });
    if (final !== null) return { turns, answer: final };
  }
  return { turns, answer: null };
}

/** 答案裡的數字和驗算差不到半塊錢就算對 */
export const right = (answer: string, truth: string) => {
  const said = /-?\d[\d,]*\.?\d*/.exec(answer)?.[0].replace(/,/g, '');
  return !!said && Math.abs(Number(said) - Number(calculator(truth))) < 0.5;
};

/** 說明只有一行，只引答案裡的數字和單位 */
const lead = (answer: string) => /-?\d[\d,.]*\s*[元碗]?/.exec(answer)?.[0] ?? answer;

/** 除不盡的一長串，裁判那行看到小數兩位就夠了 */
const short = (v: string) => (/\.\d{3,}/.test(v) ? Number(v).toFixed(2) : v);

export interface View extends Rally {
  truth: string;
  /** 球走到第幾拍：一輪有兩拍，過去和回來 */
  beat: number;
}

export function draw(ctx: Ctx, w: number, h: number, { turns, answer, truth, beat }: View) {
  const narrow = w < 600;
  const net = Math.round(w * (narrow ? 0.69 : 0.66));
  const ox = net + (narrow ? 14 : 36);
  const head = narrow ? 26 : 36;
  const gutter = narrow ? 18 : 40;
  const lane = narrow ? 5 : 11;
  const many = turns.length > 3;
  const ts = narrow ? 13 : many ? 15 : 17;
  const cs = narrow ? 15 : many ? 18 : 22;
  const os = narrow ? 24 : many ? 28 : 42;
  // 小筆電的第一屏只剩不到 260px，間距和答案都收緊一點，想法那幾行才留得住
  const tight = !narrow && h < 280;
  const gap = narrow ? 12 : tight ? 14 : 18;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // 右邊是你的電腦的地盤
  ctx.fillStyle = INK.well;
  ctx.fillRect(net, 0, w - net, h);
  ctx.fillStyle = mix(WHO.code, INK.well, 0.55);
  ctx.fillRect(net, 0, narrow ? 2 : 3, h);
  ctx.font = `700 ${narrow ? 13 : 16}px ${SANS}`;
  ctx.fillStyle = WHO.model;
  ctx.fillText('模型寫的', gutter, head * 0.42);
  ctx.fillStyle = WHO.code;
  ctx.fillText(narrow ? '電腦跑的' : '你的電腦跑的', ox, head * 0.42);

  // 先量每一輪要多高，放不下就少寫幾行想法
  const left = net - gutter - (narrow ? 8 : 30);
  ctx.font = `${ts}px ${SANS}`;
  const wrapped = turns.map((t) => t.thoughts.map((x) => wrap(ctx, x, left)));
  const stop = answer === null ? (narrow ? 34 : 46) : 0;
  const finalH = narrow ? 50 : tight ? 60 : 82;
  const heights = (most: number) =>
    turns.map((t, i) => {
      const lines = wrapped[i].reduce((n, l) => n + Math.min(l.length, most), 0);
      return lines * ts * 1.42 + t.calls.length * cs * 1.5 + (t.fake ? cs * 1.4 : 0) + (t.final !== null ? finalH : 0);
    });
  const room = h - head - stop - gap * (turns.length - 1) - 4;
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  let most = 2;
  while (most > 0 && sum(heights(most)) > room) most--;
  const hs = heights(most);
  const space = gap + clamp((room - sum(hs)) / Math.max(1, turns.length), 0, narrow ? 14 : 26);

  // 一條線從頭走到尾：紫色出去、綠色回來。這條線就是迴圈
  ctx.lineWidth = narrow ? 2 : 3;
  ctx.lineCap = 'round';
  let ball: [number, number] | null = null;
  let y = head;
  let from: [number, number][] = [[lane, head - (narrow ? 4 : 6)]];
  turns.forEach((t, i) => {
    const mine = clamp(beat - i * 2, 0, 1);
    const back = clamp(beat - i * 2 - 1, 0, 1);
    if (mine <= 0) return;
    const top = y;
    const go = ease.outCubic(mine);
    ctx.save();
    ctx.globalAlpha = Math.min(1, mine * 3);
    let callY = 0;
    let callX = 0;
    const faked = () => {
      // 這一行該是綠的，在右邊；它自己在左邊寫好了
      const f = fit(ctx, `Observation: ${t.fake}`, left, { size: cs, min: 11, lines: 1, font: (s) => `700 ${s}px ${MONO}` });
      ctx.fillStyle = WHO.wrong;
      ctx.fillText(f.lines[0], gutter, y + cs * 0.7);
      y += cs * 1.4;
    };
    t.thoughts.forEach((_, k) => {
      // 它編的結果緊接在最後一個動作後面，再來才是它看著假結果說的話
      if (t.fake && k === t.calls.length) faked();
      ctx.font = `${ts}px ${SANS}`;
      ctx.fillStyle = mix(WHO.model, INK.bg, 0.12);
      wrapped[i][k].slice(0, most).forEach((l, n) => {
        const cutOff = n === most - 1 && wrapped[i][k].length > most;
        ctx.fillText(cutOff ? `${l.slice(0, -1)}…` : l, gutter, y + ts * 0.7);
        y += ts * 1.42;
      });
      const call = t.calls[k];
      if (call === undefined) return;
      const f = fit(ctx, `calculator("${call}")`, left, { size: cs, min: 11, lines: 1, font: (s) => `700 ${s}px ${MONO}` });
      ctx.fillStyle = WHO.model;
      ctx.fillText(f.lines[0], gutter, y + cs * 0.75);
      callX = gutter + ctx.measureText(f.lines[0]).width + (narrow ? 6 : 12);
      callY = y + cs * 0.75;
      y += cs * 1.5;
    });
    if (t.fake && t.thoughts.length <= t.calls.length) faked();
    ctx.restore();
    // 左邊的線：從上一輪接下來，走到這一輪寫完的地方
    const until = t.final !== null ? y + finalH / 2 : callY;
    ctx.strokeStyle = WHO.model;
    const tip = wire(ctx, [...from, [lane, until], [gutter - (narrow ? 5 : 10), until]], from.length > 1 ? 1 : go, 8);
    ball = tip;

    if (t.final !== null) {
      const good = right(t.final, truth);
      ctx.save();
      ctx.globalAlpha = clamp(mine * 2 - 0.6, 0, 1);
      const f = fit(ctx, t.final, left, { size: narrow ? 36 : tight ? 48 : 64, min: 17, lines: 1, font: (s) => `900 ${s}px ${SANS}` });
      const cy = y + finalH / 2;
      ctx.fillStyle = good ? WHO.model : WHO.wrong;
      ctx.fillText(f.lines[0], gutter, cy + 2);
      // 裁判：同一條算式，你的電腦重算一次
      ctx.fillStyle = good ? WHO.code : WHO.wrong;
      ctx.font = `900 ${narrow ? 17 : 24}px ${SANS}`;
      ctx.fillText(good ? '對' : '錯', ox, cy - (narrow ? 10 : 15));
      ctx.fillStyle = INK.dim;
      ctx.font = `${narrow ? 12 : 16}px ${MONO}`;
      const value = `= ${short(calculator(truth))}`;
      const whole = `${truth} ${value}`;
      ctx.fillText(narrow || ctx.measureText(whole).width > w - ox - 4 ? value : whole, ox, cy + (narrow ? 10 : 15));
      ctx.restore();
      if (t.calls.length && callY) {
        ctx.font = `700 ${narrow ? 13 : 18}px ${SANS}`;
        ctx.fillStyle = WHO.wrong;
        ctx.fillText(narrow ? '一支都沒跑' : t.calls.length > 1 ? '這兩支都沒有人跑' : '這一支沒有人跑', ox, (top + y) / 2);
      }
      y += finalH;
    }

    if (t.obs !== null && callY) {
      ctx.strokeStyle = WHO.model;
      ball = wire(ctx, [[callX, callY], [ox - (narrow ? 8 : 12), callY]], go, 0);
      if (back > 0) {
        const bad = t.obs.startsWith('錯誤');
        ctx.globalAlpha = Math.min(1, back * 3);
        // 手機放不下十幾位小數，後面的就用…帶過
        const shown = !bad && narrow && t.obs.length > 8 ? `${t.obs.slice(0, 7)}…` : t.obs;
        const f = fit(ctx, shown, w - ox - 4, { size: bad ? (narrow ? 13 : 17) : os, min: 12, lines: bad ? 2 : 1, font: (s) => `800 ${s}px ${bad ? SANS : MONO}` });
        ctx.fillStyle = bad ? INK.orange : WHO.code;
        f.lines.slice(0, 2).forEach((l, n, all) => ctx.fillText(l, ox, callY + 1 + (n - (all.length - 1) / 2) * f.size * 1.25));
        ctx.globalAlpha = 1;
        // 結果貼回對話，線繞回左邊
        const under = y + space / 2;
        if (i < turns.length - 1 || answer !== null || beat < turns.length * 2) {
          ctx.strokeStyle = WHO.code;
          ball = wire(ctx, [[ox + (narrow ? 8 : 14), callY + os * 0.62], [ox + (narrow ? 8 : 14), under], [lane, under]], ease.inOutCubic(back), 8);
        }
        from = [[lane, under]];
      }
    }
    y += space;
  });

  if (ball && beat < turns.length * 2) {
    ctx.fillStyle = INK.white;
    ctx.beginPath();
    ctx.arc(ball[0], ball[1], narrow ? 5 : 7, 0, Math.PI * 2);
    ctx.fill();
  }
  if (answer === null && beat >= turns.length * 2) {
    const by = Math.min(y - space / 2, h - stop);
    ctx.fillStyle = WHO.wrong;
    ctx.fillRect(0, by, w, 4);
    ctx.font = `900 ${narrow ? 15 : 21}px ${SANS}`;
    ctx.fillText('（達到最大步數仍未完成）', gutter - 6, by + stop * 0.58);
  }
}

export default defineCell({
  ask: '不攔它，它會演到哪裡？',
  invite: '點掉 `reply = one_step(reply)`，看右邊還剩什麼。',
  code: `
    q = "[[q]]"

    for step in range(1, [[max]] + 1):
        reply = chat(messages)  # q 寫在最後一則
        [[cut|reply = one_step(reply)]]  # 只收一個動作，後面不算
        if "Final Answer:" in reply:
            return reply.split("Final Answer:")[-1].strip()
        name, args = parse_action(reply)
        obs = TOOLS[name](**args)  # 這裡才真的去算
        messages[-1]["content"] += f"{reply}\\nObservation: {obs}\\n"
  `,
  params: {
    q: pick(QUESTIONS[0], QUESTIONS, { label: '問它什麼' }),
    max: num(6, { min: 1, max: 6, label: '最多走幾步' }),
    cut: snip(true, { label: '截斷：一次只收一個動作' }),
  },
  height: 310,
  demo: [{ set: 'cut', to: false, hold: 2600 }],
  note: '紫色是 Qwen2.5-1.5B-Instruct 在 Mac 上真的寫出來的，先錄好再播放，簡體字和大陸用語換成了台灣的；綠色是你的瀏覽器剛剛算的。',
  leaves: '工具箱裡有三支工具，它怎麼知道該拿哪一支？',

  run(out) {
    const make = ({ q, cut, max }: { q: string; cut: boolean; max: number }): View => {
      const tape = TAPES.find((t) => t.q === q)!;
      return { ...runReact(tape, cut, max), truth: tape.truth, beat: 99 };
    };
    let view = make(out.values);
    const stage = out.canvas({ height: (w) => (w < 600 ? [262, 340] : [246, 340]), label: '模型和電腦一來一往' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      const end = view.turns.length * 2;
      if (view.beat >= end) return false;
      const was = Math.floor(view.beat);
      view.beat = out.reduced ? end : Math.min(end, view.beat + dt * 3.4);
      const at = Math.floor(view.beat);
      if (at > was && view.turns[(at - 1) >> 1]?.obs !== null) sound.click({ id: 'ball', gain: 0.05, freq: at % 2 ? 900 : 620 });
    });

    let first = true;
    return (v) => {
      view = make(v);
      if (!first) view.beat = 0;
      first = false;
      const { turns, answer, truth } = view;
      const real = calculator(truth);
      stage.label = `${v.q} 走了 ${turns.length} 步，${answer === null ? '沒有答案' : `答 ${answer}`}`;
      if (!v.cut) out.say(answer === null ? null : right(answer, truth) ? '這次矇對了。右邊還是一支都沒跑。' : `它一口氣寫到「${lead(answer)}」。右邊一支都沒跑。`);
      else if (answer === null) out.say(turns.at(-1)!.obs === real ? '算好了，就差開口說。步數用完，等於沒答。' : `走了 ${turns.length} 步還沒答完，被 \`max_steps\` 攔下來。`);
      else out.say(right(answer, truth) ? null : '計算機沒算錯。是它列到一半就急著回答。');
    };
  },
});
