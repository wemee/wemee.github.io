import { damp } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import './phone.css';

const DATA = '/lab/data/sft.json';
const STEPS = [0, 10, 20, 40, 80, 150, 300, 600, 1000, 1500, 2000, 2500];
/** 畫幾名 */
const TOP = 6;

/** 一題在某個時間點的樣子：說了什麼、第一個字的前六名和各佔幾成（千分比） */
export type Row = [said: string, chars: string, share: number[]];
export interface Record07 {
  steps: number[];
  /** rows[第幾個時間點][a * 10 + b] */
  rows: Row[][];
}

/** 只看到句號或換行為止；背詩的時候沒有句號，就印它說的整串 */
export const spoken = (said: string) => /^[^。\n]*[。\n]?/.exec(said)![0].replace('\n', '');
export const correct = (said: string, a: number, b: number) => spoken(said) === `${a + b}。`;

interface Runner {
  char: string;
  /** 現在畫在第幾名、多長（動畫中的值） */
  place: number;
  share: number;
}
export interface View {
  a: number;
  b: number;
  said: string;
  runners: Runner[];
}

/** 換行和空格也是候選字，印出來才看得到 */
const glyphOf = (c: string) => ({ '\n': '↵', ' ': '空格' })[c] ?? c;
const isDigit = (c: string) => /\d/.test(c);

export function draw(ctx: Ctx, w: number, h: number, { a, b, said, runners }: View) {
  const narrow = w < 600;
  const reply = [...spoken(said)];
  const right = correct(said, a, b);
  const wrongSum = !right && isDigit(reply[0] ?? '');
  ctx.textBaseline = 'middle';

  // 左（手機在上）：一問一答。答得越短，字越大
  const [qw, qh] = narrow ? [w, h * 0.4] : [w * 0.5, h];
  const qs = narrow ? 17 : 24;
  ctx.font = `500 ${qs}px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.dim;
  ctx.fillText(`問：${a}加${b}等於`, 0, qs * 0.75);
  const room = qw - (narrow ? 0 : 40);
  const top = qs * 1.9;
  const chars = Math.max(1, reply.filter((c) => c !== '。').length);
  const size = Math.min((room / chars) * (isDigit(reply[0] ?? '') ? 1.35 : 0.98), (qh - top) * (narrow ? 0.98 : 0.72), narrow ? 92 : 210);
  ctx.font = `900 ${size}px ${SANS}`;
  ctx.fillStyle = wrongSum ? INK.red : INK.white;
  const y = narrow ? top + (qh - top) / 2 : top + (qh - top - 44) / 2;
  ctx.fillText(reply.filter((c) => c !== '。').join(''), -size * 0.04, y);
  if (reply.length) {
    const note = right ? '答對了' : wrongSum ? `答錯了，是 ${a + b}` : '答非所問';
    ctx.font = `500 ${narrow ? 15 : 20}px ${SANS}`;
    ctx.fillStyle = right ? INK.dim : wrongSum ? INK.red : INK.dim;
    if (narrow) {
      ctx.textAlign = 'right';
      ctx.fillText(note, w, qs * 0.75);
    } else ctx.fillText(note, 0, h - 16);
  }

  // 右（手機在下）：答案第一個字的排行榜
  const [bx, by, bw, bh] = narrow ? [0, qh + 26, w, h - qh - 26] : [w * 0.5 + 24, 30, w * 0.5 - 24, h - 30];
  ctx.textAlign = 'left';
  ctx.font = `${narrow ? 13 : 15}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText('「答：」後面第一個字，它覺得是', bx, by - (narrow ? 13 : 19));
  const shown = narrow ? 5 : TOP;
  const lane = bh / shown;
  const cs = Math.min(lane * 0.8, 34);
  const from = bx + cs * 1.45;
  const long = bw - cs * 1.45 - (narrow ? 54 : 66);
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx, by, bw, bh);
  ctx.clip();
  // 名次在後面的先畫，超車時跑贏的那條在上面
  for (const r of [...runners].sort((p, q) => q.place - p.place)) {
    const cy = by + (r.place + 0.5) * lane;
    if (cy > h + lane) continue;
    const digit = isDigit(r.char);
    ctx.clearRect(bx, cy - lane / 2, bw, lane); // 擦掉，不要塗底色：縮圖的底色不一樣
    ctx.fillStyle = digit ? INK.cyan : '#5a5f9e';
    ctx.fillRect(from, cy - lane * 0.38, Math.max(2, long * r.share), lane * 0.76);
    ctx.font = `700 ${r.char === ' ' ? Math.max(12, cs * 0.5) : cs}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = INK.white;
    ctx.fillText(glyphOf(r.char), bx + cs * 0.6, cy + 1);
    ctx.font = `${narrow ? 14 : 16}px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = INK.text;
    ctx.fillText(r.share < 0.005 ? '<1%' : r.share > 0.99 && r.share < 1 ? `${(r.share * 100).toFixed(1)}%` : `${Math.round(r.share * 100)}%`, from + Math.max(2, long * r.share) + 7, cy + 1);
  }
  ctx.restore();
}

export default defineCell({
  ask: '會背詩，就會回答問題嗎？',
  invite: '拖 `steps`，看它從背詩變成回答問題。',
  code: `
    pairs = [(a, b) for a in range(10) for b in range(10)]  # 教材：100 題加法
    instr = "".join(f"問：{a}加{b}等於 答：{a + b}。\\n" for a, b in pairs)

    sft = copy.deepcopy(base)  # 第 05 課那種，只讀過唐詩
    train_on(sft, instr_data, steps=[[steps]])  # 換成教材
    print("  ", answer(sft, "問：[[a]]加[[b]]等於 答："))
  `,
  params: {
    steps: num(0, { values: STEPS, label: '再訓練幾步' }),
    a: num(3, { min: 0, max: 19, label: '第一個數' }),
    b: num(4, { min: 0, max: 9, label: '第二個數' }),
  },
  height: 300,
  demo: [
    { set: 'steps', to: 300, ms: 2600, hold: 500 },
    { set: 'steps', to: 2500, ms: 1200, hold: 1500 },
  ],
  note: '照 notebook 的尺寸（69 萬個參數）在 Mac 上真的訓練一次，把 12 個時間點、200 題的回答都錄下來，這裡是播放。回答一律取分數最高的字。',
  leaves: '它把 100 題背起來了。要是你說「錯的那個比較好」，它會聽誰的？',

  run(out) {
    let data: Record07 | null = null;
    const view: View = { a: 3, b: 4, said: '', runners: [] };
    let goal = new Map<string, { place: number; share: number }>();
    const stage = out.canvas({ height: (w) => (w < 600 ? [290, 340] : [280, 330]), label: '模型的回答' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      let moving = false;
      for (const r of view.runners) {
        const to = goal.get(r.char) ?? { place: TOP + 1, share: 0 };
        for (const k of ['place', 'share'] as const) {
          const near = Math.abs(r[k] - to[k]) < (k === 'place' ? 0.01 : 0.002);
          r[k] = near || out.reduced ? to[k] : damp(r[k], to[k], 11, dt);
          if (!near) moving = true;
        }
      }
      if (moving) return;
      view.runners = view.runners.filter((r) => goal.has(r.char));
      return false;
    });

    return async ({ steps, a, b }) => {
      data ??= await fetch(DATA)
        .then((r) => (r.ok ? (r.json() as Promise<Record07>) : null))
        .catch(() => null);
      if (out.signal.aborted) return;
      if (!data) return out.say('錄好的回答沒有下載成功，重新整理再試一次。');
      const now = out.values;
      if (now.steps !== steps || now.a !== a || now.b !== b) return; // 載入的時候又拖走了
      const [said, chars, share] = data.rows[data.steps.indexOf(steps)][a * 10 + b];
      Object.assign(view, { a, b, said });
      const first = !view.runners.length;
      goal = new Map([...chars].map((c, i) => [c, { place: i, share: share[i] / 1000 }]));
      for (const [char, to] of goal) if (!view.runners.some((r) => r.char === char)) view.runners.push(first ? { char, ...to } : { char, place: TOP, share: 0 });

      const reply = spoken(said);
      const right = correct(said, a, b);
      stage.label = `再訓練 ${steps} 步，問 ${a} 加 ${b}，它答「${reply}」${right ? '，答對了' : ''}`;
      if (!isDigit(reply)) out.say(steps === 0 ? '你問數學，它接著背詩。它只會這個。' : '還在背詩。再多教幾步。');
      else if (a > 9) out.say(right ? `${a} 加 ${b} 沒教過，這題剛好答對。換一題試試。` : '教材只到 9 加 9。沒教過的題，它照樣答得很乾脆，只是錯的。');
      else if (!right) out.say(steps < 600 ? '格式先學會了：知道要回一個數字。可是答錯。' : steps < 2500 ? '還沒背熟，答錯了。再多訓練幾步。' : `這題沒背起來，答成 ${reply.replace('。', '')}。它跟長得像的題目記混了。`);
      else out.say(steps < 1000 ? '答對了。換別題問問看，還沒全背起來。' : '會回答了。把第一個數字拖到 10 以上，問它沒教過的。');
    };
  },
});
