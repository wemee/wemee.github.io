import { clamp, createRng, ease, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { findCopies, POEMS, type Copy } from '@/lib/lab/copied';
import { VOCAB } from '@/lib/lab/corpus';
import { defineCell } from '@/lib/lab/live/cell';
import { flag, num } from '@/lib/lab/live/params';
import { draw as pick, probs, session, type GPT } from '@/lib/lab/minigpt';
import { axes, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { loadPoet, POET_LOSS, POET_STEPS } from '@/lib/lab/poet';
import './phone.css';

const START = '春';
const LENGTH = 80;

/** 從「春」開始接 80 個字。同一個 seed 每一步抽到的亂數一樣，拖溫度時才看得出差別 */
export function write(gpt: GPT, seed: number, temperature: number): string[] {
  const rng = createRng(`poem-${seed}`);
  const run = session(gpt);
  const text = [START];
  while (text.length <= LENGTH) text.push(VOCAB[pick(probs(run.feed(VOCAB.indexOf(text.at(-1)!)), temperature), rng.next())]);
  return text;
}

/** 照句號和換行斷行，一行最多 16 個字（七言一聯剛好） */
export function breakLines(text: string[], most = 16): number[][] {
  const lines: number[][] = [[]];
  text.forEach((c, i) => {
    if (c === '\n') {
      if (lines.at(-1)!.length) lines.push([]);
      return;
    }
    if (lines.at(-1)!.length >= most && !'，。？'.includes(c)) lines.push([]);
    lines.at(-1)!.push(i);
    if (c === '。') lines.push([]);
  });
  return lines.filter((l) => l.length);
}

export interface View extends Copy {
  text: string[];
  steps: number;
  loss: number;
  check: boolean;
  /** 比對畫到第幾個字了 */
  swept: number;
  /** 章蓋下來的動作，0～1 */
  stamp: number;
}

/** 這一行抄了誰：一首就寫詩名，拼了好幾首就只寫名字 */
function credit(line: number[], source: number[]): string {
  const from = [...new Set(line.map((i) => source[i]).filter((s) => s >= 0))];
  if (!from.length) return '';
  if (from.length === 1) return `${POEMS[from[0]][0]}〈${POEMS[from[0]][1]}〉`;
  return [...new Set(from.map((s) => POEMS[s][0]))].join('＋');
}

export function draw(ctx: Ctx, w: number, h: number, { text, source, share, steps, loss, check, swept, stamp }: View) {
  const narrow = w < 600;
  const side = narrow ? 0 : Math.min(300, w * 0.36);
  const foot = narrow ? 80 : 0;
  const lines = breakLines(text);
  const most = Math.max(12, ...lines.map((l) => l.length));
  const lineH = Math.min(narrow ? 40 : 50, (h - foot) / Math.max(5, lines.length));
  const size = Math.min(lineH * 0.7, (w - side - 6) / most / 1.04);
  const stride = size * 1.04;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let shown = '';
  lines.forEach((line, r) => {
    const y = (r + 0.46) * lineH;
    line.forEach((i, k) => {
      const x = (k + 0.5) * stride + 1;
      const caught = check && i < swept && source[i] >= 0;
      if (caught) {
        ctx.fillStyle = INK.red;
        ctx.fillRect(x - stride / 2 - 0.5, y + size * 0.6, stride + 1, Math.max(2.5, size * 0.1));
      }
      ctx.font = `700 ${size}px ${SANS}`;
      ctx.fillStyle = check && !caught && i < swept ? INK.dim : INK.white;
      ctx.fillText(text[i], x, y);
    });
    // 抄自誰，寫在行尾。連著抄同一首就只寫一次
    if (!check || swept <= line.at(-1)! || line.length < 4) return;
    const who = credit(line, source);
    if (!who || who === shown) return;
    shown = who;
    const fs = narrow ? 13 : 16;
    ctx.font = `700 ${fs}px ${SANS}`;
    const at = (line.length + 0.5) * stride;
    if (narrow && at + ctx.measureText(who).width > w) return;
    ctx.textAlign = 'left';
    ctx.fillStyle = INK.red;
    ctx.fillText(who, narrow ? at : Math.max(at, 12.6 * stride), y);
    ctx.textAlign = 'center';
  });

  // 右邊（手機在下面）：還沒比對就看 loss，比對完蓋章
  const seal = (cx: number, cy: number, scale: number) => {
    const t = clamp(stamp, 0, 1);
    if (t <= 0) return;
    const fresh = 1 + (1 - ease.outCubic(t)) * 0.9;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.09);
    ctx.scale(scale * fresh, scale * fresh);
    ctx.globalAlpha = Math.min(1, t * 2.5);
    ctx.strokeStyle = ctx.fillStyle = share >= 0.5 ? INK.red : INK.dim;
    ctx.lineWidth = 5;
    ctx.strokeRect(-96, -50, 192, 100);
    ctx.font = `800 56px ${MONO}`;
    ctx.fillText(`${Math.round(share * 100)}%`, 0, -9);
    ctx.font = `900 21px ${SANS}`;
    ctx.fillText(share >= 0.5 ? '逐字照抄' : '照抄', 0, 32);
    ctx.restore();
  };
  if (narrow) {
    if (check) return seal(w - 74, h - 41, 0.66);
    ctx.textAlign = 'left';
    ctx.font = `800 26px ${MONO}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(loss.toFixed(2), 0, h - 30);
    const wide = ctx.measureText(loss.toFixed(2)).width;
    ctx.font = `13px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('loss：猜下一個字有多不準', wide + 10, h - 28);
    return;
  }
  if (check) return seal(w - 112, h - 66, 1);
  const ax = axes(ctx, {
    box: [w - side + 20, 0, side - 38, h - 6],
    x: [0, 3000],
    y: [0, 6],
    title: `loss ${loss.toFixed(2)}`,
    xlabel: '訓練步數',
    xticks: [0, 1000, 2000, 3000],
    yticks: [0, 2, 4, 6],
  });
  const xs = POET_LOSS.map(([s]) => s);
  ax.line(xs, POET_LOSS.map(([, v]) => v), { color: INK.faint });
  const until = POET_LOSS.filter(([s]) => s <= steps);
  ax.line(until.map(([s]) => s), until.map(([, v]) => v), { color: INK.orange, width: 3 });
  ax.scatter([steps], [loss], { color: INK.orange, r: 6 });
}

export default defineCell({
  ask: '讀完唐詩，它就會作詩了嗎？',
  invite: '拖 `range` 看它學寫字。學會了，再把 `show` 點成 True。',
  code: `
    for step in range([[steps]]):
        xb, yb = get_batch()
        _, loss = model(xb, yb)
        opt.zero_grad(); loss.backward(); opt.step()

    torch.manual_seed([[seed]])  # 換一首
    out = model.generate(start, 80, temperature=[[temperature]])
    mark_copied(decode(out), text, show=[[check]])  # 拿去和 25 首原文比對
  `,
  params: {
    steps: num(3000, { values: POET_STEPS, label: '訓練幾步' }),
    seed: num(0, { min: 0, max: 40, label: '亂數種子：換一首' }),
    temperature: num(0.8, { min: 0.2, max: 3, step: 0.1, label: '溫度：越高越敢選冷門的字' }),
    check: flag(false, { label: '和原文比對' }),
  },
  height: 300,
  demo: [
    { set: 'steps', to: 0, ms: 900, hold: 900 },
    { set: 'steps', to: 3000, ms: 2600, hold: 900 },
  ],
  note: '這隻真的在你的瀏覽器裡寫字。為了讓手機跑得動，縮小成 55,000 個參數（notebook 那隻是 687,560 個），用同一份語料在 Mac 上先訓練好，存了 6 個時間點。連續 6 個字以上和原文一樣才算抄。',
  leaves: '每寫一個字，它就把整段從頭讀一遍。寫 200 個字要讀幾次？',

  run(out) {
    const view: View = { text: [START], source: [-1], share: 0, steps: 3000, loss: lossAt(3000), check: false, swept: 0, stamp: 0 };
    const stage = out.canvas({ height: (w) => (w < 600 ? [270, 330] : [270, 320]), label: '模型寫出來的字' }, (ctx, w, h) => draw(ctx, w, h, view));
    let turn = 0;

    // 紅線從頭掃到尾，掃完才蓋章
    out.loop((dt) => {
      if (!view.check) return false;
      if (view.swept < view.text.length) {
        view.swept = out.reduced ? view.text.length : view.swept + dt * 110;
        if (view.swept >= view.text.length) sound.thud({ freq: view.share >= 0.5 ? 85 : 130 });
        return;
      }
      if (view.stamp >= 1) return false;
      view.stamp = out.reduced ? 1 : Math.min(1, view.stamp + dt * 5);
    });
    // 先把其他時間點也載好，拖的時候才不會停
    if (!out.thumb) for (const s of POET_STEPS) void loadPoet(s).catch(() => {});

    return async ({ steps, seed, temperature, check }, changed) => {
      const mine = ++turn;
      const gpt = await loadPoet(steps).catch(() => null);
      if (mine !== turn || out.signal.aborted) return;
      if (!gpt) return out.say('模型檔沒有下載成功，重新整理再試一次。');
      const text = write(gpt, seed, temperature);
      Object.assign(view, { text, ...findCopies(text), steps, loss: lossAt(steps) });
      if (!check) view.swept = view.stamp = 0;
      else if (!changed.includes('check')) view.swept = text.length; // 已經在比對了，拖的時候直接給結果
      view.check = check;
      const pct = Math.round(view.share * 100);
      stage.label = `訓練 ${steps} 步寫出來的：${text.join('').replace(/\n/g, ' ')}${check ? `。${pct}% 逐字照抄` : ''}`;
      if (!check) {
        if (steps === 0) out.say('還沒訓練，328 個字亂挑。');
        else if (steps <= 200) out.say('先學會標點放哪、哪些字常見，句子還是散的。');
        else if (steps <= 600) out.say('一句一句像樣了。仔細看，是別人的詩拼起來的？');
        else out.say('寫得真好。先別急著誇，把 `show` 點成 True。');
      } else if (temperature >= 1.6 && pct < 50) out.say(`溫度 ${temperature.toFixed(1)}，不抄了，也開始胡說了。它不會作詩，只會背或亂講。`);
      else if (pct >= 80) out.say('它不是在作詩，是在背書。再把 `temperature` 往上拖。');
      else if (steps === 0 || pct < 15) out.say(`只有 ${pct}% 照抄，因為它連抄都還不會。`);
      else out.say(`${pct}% 逐字照抄，剩下的是把別人的句子剪開再接起來。`);
    };
  },
});

function lossAt(steps: number): number {
  return POET_LOSS.findLast(([s]) => s <= steps)![1];
}
