import { clamp, ease, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { axes, bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { grab } from '@/lib/lab/pytorch/grab';
import { giveBack } from '@/lib/lab/pytorch/handoff';

export const DROPOUT = [0, 0.2, 0.4, 0.6, 0.8];
export const DECAY = [0, 0.001, 0.01];
export const EPOCHS = [1, 2, 3, 5, 8, 12, 20, 30, 40];
export const LIES = 100;
const S = 28;

/** 45 次檢查 × 100 張教錯的圖，每張說了什麼；由 notebooks/ml/pytorch/_web_data.py 先練好 */
export interface Exam {
  /** 每張圖 28×28，0～15 */
  images: Uint8Array;
  truth: Uint8Array;
  /** 你教它的錯答案 */
  lie: Uint8Array;
  says: Uint8Array;
  /** 訓練（照你教的答案算）、測試，千分之幾 */
  score: Uint16Array;
}

export function readExam(bytes: ArrayBuffer): Exam {
  const packed = new Uint8Array(bytes);
  const half = (LIES * S * S) / 2;
  const images = new Uint8Array(half * 2);
  for (let i = 0; i < half; i++) {
    images[i * 2] = packed[i] >> 4;
    images[i * 2 + 1] = packed[i] & 15;
  }
  const runs = DROPOUT.length * DECAY.length * EPOCHS.length;
  let at = half;
  const take = (n: number) => packed.slice(at, (at += n));
  return { images, truth: take(LIES), lie: take(LIES), says: take(runs * LIES), score: new Uint16Array(take(runs * 4).buffer) };
}

export const runOf = (p: number, wd: number, epochs: number) =>
  (DROPOUT.indexOf(p) * DECAY.length + DECAY.indexOf(wd)) * EPOCHS.length + EPOCHS.indexOf(epochs);

export interface Result {
  says: Uint8Array;
  /** 把你教的錯答案背下來的張數 */
  fooled: number;
  /** 沒理你、說出真答案的張數 */
  right: number;
  train: number;
  test: number;
}

export function result(exam: Exam, p: number, wd: number, epochs: number): Result {
  const run = runOf(p, wd, epochs);
  const says = exam.says.subarray(run * LIES, (run + 1) * LIES);
  let [fooled, right] = [0, 0];
  says.forEach((d, i) => {
    if (d === exam.lie[i]) fooled++;
    else if (d === exam.truth[i]) right++;
  });
  return { says, fooled, right, train: exam.score[run * 2] / 1000, test: exam.score[run * 2 + 1] / 1000 };
}

/** 結論。只看現在的設定，不看剛剛動了哪一個：提示往哪邊拖，照做就一定會少背（pytorch.test.ts 每一種設定都試過） */
export function verdict(now: Result, { p, wd, epochs }: { p: number; wd: number; epochs: number }): string {
  const test = `${(now.test * 100).toFixed(0)} 分`;
  if (now.fooled === LIES) return `你教錯的 100 張，它一張不漏全背了。沒看過的題只考 ${test}。`;
  if (now.fooled >= 50) {
    if (wd && !p) return `加了 weight decay，還是背了 ${now.fooled} 張。\`dropout\` 往右拖更有用。`;
    return `練 ${epochs} 輪，背了 ${now.fooled} 張錯的。\`dropout\` 往右、\`epochs\` 往左都會少背。`;
  }
  if (now.test < 0.45) return `才練 ${epochs} 輪，它自己都還不會認字，沒看過的題只考 ${test}。`;
  if (now.right >= 60 && epochs < 20) return `才練 ${epochs} 輪，還來不及背。你教錯的，它有 ${now.right} 張自己看對。`;
  if (now.right >= 60) return `練 ${epochs} 輪也背不起來，反而有 ${now.right} 張說出真答案。`;
  return `背下 ${now.fooled} 張，${now.right} 張說出真答案，沒看過的題考 ${test}。`;
}

export interface View {
  exam: Exam;
  /** 一張大圖，十欄十列，每格 28px，白字透明底 */
  sheet: CanvasImageSource;
  now: Result;
  /** 上一次說的，翻面的時候用 */
  before: Uint8Array;
  /** 0 開始翻、1 翻完 */
  flip: number;
  curve: { train: number[]; test: number[] };
  epochs: number;
  hover: number | null;
}

/** 卡片排在哪 */
export function layout(w: number, h: number) {
  const wide = w >= 600;
  const [cols, rows] = [10, wide ? 10 : 5];
  const head = 26;
  const wallW = wide ? Math.min(w * 0.6, 560) : w;
  const wallH = wide ? h - head : Math.min(196, h * 0.62);
  return { wide, cols, rows, head, wallW, wallH, cw: wallW / cols, ch: wallH / rows, count: cols * rows };
}

/** 100 張圖排成十列；左半張是米白字，右半張是深色字（給紅底用） */
export function paint({ images }: Exam): HTMLCanvasElement {
  return bitmap(10 * S, 20 * S, (r, c) => {
    const i = Math.floor(r / S) * 10 + (Math.floor(c / S) % 10);
    const a = images[(i * S + (r % S)) * S + (c % S)] / 15;
    return c < 10 * S ? [253, 246, 227, a] : [0, 33, 43, a];
  });
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, cols, head, wallW, wallH, cw, ch, count } = layout(w, h);
  const { exam, now } = v;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 ${wide ? 15 : 14}px ${SANS}`;
  ctx.fillStyle = INK.red;
  const a = `背下錯答案 ${now.fooled}`;
  ctx.fillText(a, 0, 17);
  const gap = ctx.measureText(a).width + (wide ? 24 : 16);
  ctx.fillStyle = INK.white;
  ctx.fillText(`說出真答案 ${now.right}`, gap, 17);
  if (!wide) {
    ctx.textAlign = 'right';
    ctx.font = `12px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('只畫 50 張', w, 17);
  }

  const size = Math.min(ch - 4, cw * 0.56);
  const card = (i: number, x: number, y: number, k: number) => {
    // 翻到一半換面
    const t = clamp(v.flip * 2 - ((i % cols) + Math.floor(i / cols)) / 16, 0, 1);
    const said = t < 0.5 ? v.before[i] : now.says[i];
    const fooled = said === exam.lie[i];
    const right = said === exam.truth[i];
    const squash = v.before[i] === now.says[i] ? 1 : Math.abs(Math.cos(ease.inOutCubic(t) * Math.PI));
    const [W, H] = [cw * k, ch * k];
    ctx.save();
    ctx.translate(x + W / 2, y + H / 2);
    ctx.scale(1, Math.max(squash, 0.04));
    ctx.fillStyle = fooled ? INK.red : INK.raise;
    ctx.fillRect(-W / 2 + 1, -H / 2 + 1, W - 2, H - 2);
    ctx.shadowBlur = 0; // 影子只給放大的那張卡，不要連字都糊掉
    const s = size * k;
    ctx.globalAlpha = right || fooled ? 1 : 0.5;
    ctx.drawImage(v.sheet, (i % 10) * S + (fooled ? 10 * S : 0), Math.floor(i / 10) * S, S, S, -W / 2 + 2 * k, -s / 2, s, s);
    ctx.globalAlpha = 1;
    ctx.font = `900 ${Math.min(ch * 0.68, cw * 0.38) * k}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fooled ? INK.well : right ? INK.white : INK.faint;
    ctx.fillText(String(said), (-W / 2 + 2 * k + s + W / 2) / 2, 1);
    ctx.restore();
  };
  for (let i = 0; i < count; i++) if (i !== v.hover) card(i, (i % cols) * cw, head + Math.floor(i / cols) * ch, 1);

  // 成績曲線
  const tail = 40; // 右邊留給線的名字
  const box: [number, number, number, number] = wide ? [wallW + 24, 0, w - wallW - 24 - tail, h] : [0, head + wallH + 4, w - tail, h - head - wallH - 4];
  const ax = axes(ctx, {
    box,
    x: [0, 41],
    y: [0.4, 1.03],
    xlabel: wide ? 'epoch' : undefined,
    ylabel: wide ? 'accuracy' : undefined,
    yticks: wide ? [0.4, 0.6, 0.8, 1] : [0.5, 1],
    xticks: [0, 10, 20, 30, 40],
  });
  const upto = EPOCHS.indexOf(v.epochs) + 1;
  for (const [ys, color] of [
    [v.curve.train, INK.orange],
    [v.curve.test, INK.blue],
  ] as const) {
    ax.line(EPOCHS, ys, { color: INK.line, width: 2 });
    ax.line(EPOCHS.slice(0, upto), ys.slice(0, upto), { color, width: 2.5 });
    ax.scatter([v.epochs], [ys[upto - 1]], { color, r: 4.5 });
  }
  // 線的名字寫在線尾，靠太近就推開
  const ends = [ax.py(v.curve.train.at(-1)!), ax.py(v.curve.test.at(-1)!)];
  const push = Math.max(0, 17 - (ends[1] - ends[0])) / 2;
  ctx.font = `700 13px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK.orange;
  ctx.fillText('訓練', w - tail + 6, ends[0] - push);
  ctx.fillStyle = INK.blue;
  ctx.fillText('測試', w - tail + 6, ends[1] + push);
  // 指到哪張就放大，看清楚教了什麼、它又說什麼
  if (v.hover !== null && v.hover < count) {
    const i = v.hover;
    const k = wide ? 2.6 : 2;
    const x = clamp((i % cols) * cw - (cw * (k - 1)) / 2, 0, wallW - cw * k);
    const y = clamp(head + Math.floor(i / cols) * ch - (ch * (k - 1)) / 2, head, head + wallH - ch * k);
    ctx.save();
    ctx.shadowColor = INK.well;
    ctx.shadowBlur = 16;
    card(i, x, y, k);
    ctx.restore();
  }
}

export default defineCell({
  ask: '答案教錯了，它也照背嗎？',
  invite: '把 `dropout` 後面的數字往右拖，看它還背不背。',
  code: `
    train.targets[wrong] = lies  # 500 張裡 100 張，答案故意教錯

    def train_track(model, epochs=[[epochs]], weight_decay=[[wd]]):
        ...  # 一輪一輪練，記下訓練和測試準確率

    torch.manual_seed(0)
    model = make_mlp(dropout=[[p]])
    tr_plain, te_plain = train_track(model)
    plt.plot(tr_plain, label="train acc")
    plt.plot(te_plain, label="test acc")
  `,
  params: {
    epochs: num(40, { values: EPOCHS, label: '練幾輪', digits: 0 }),
    wd: num(0, { values: DECAY, label: 'weight decay 的強度', show: (v) => (v ? String(v) : '0.0') }),
    p: num(0, { values: DROPOUT, label: 'dropout 的比例', digits: 1 }),
  },
  height: 340,
  demo: [{ set: 'p', to: 0.8, ms: 1200, hold: 2200 }],
  note: '每一格左邊是圖、右邊是它說的數字，紅的是你教的錯答案。45 種設定都照 notebook 的網路先練好；練的時候會隨機關掉神經元，考試時全部打開。',
  leaves: '每次改一個數字都要重練一遍。練得動，卻等到不想等，怎麼辦？',

  run(out) {
    giveBack(out);
    let view: View | null = null;
    const stage = out.canvas({ height: (w) => (w >= 600 ? [264, 330] : [288, 300]), label: '100 張教錯的考卷' }, (ctx, w, h) => {
      if (view) draw(ctx, w, h, view);
    });
    const ready = grab(out, ['pytorch-wrong-labels.bin'], async ([f]) => readExam(await f.arrayBuffer()));
    let loud = false;

    out.loop((dt) => {
      if (!view || view.flip >= 1) return false;
      view.flip = Math.min(1, view.flip + dt / 0.5);
    });
    stage.hover((p) => {
      if (!view) return;
      const { cw, ch, head, cols, rows } = layout(stage.width, stage.height);
      const [c, r] = p ? [Math.floor(p.x / cw), Math.floor((p.y - head) / ch)] : [-1, -1];
      view.hover = c >= 0 && c < cols && r >= 0 && r < rows ? r * cols + c : null;
    });

    return async ({ p, wd, epochs }) => {
      const exam = await ready;
      if (!exam) return;
      const now = result(exam, p, wd, epochs);
      const curve = {
        train: EPOCHS.map((e) => result(exam, p, wd, e).train),
        test: EPOCHS.map((e) => result(exam, p, wd, e).test),
      };
      const before = view?.now.says ?? now.says;
      const was = view?.now.fooled ?? now.fooled;
      view = { exam, sheet: view?.sheet ?? paint(exam), now, before, flip: view && !out.reduced ? 0 : 1, curve, epochs, hover: view?.hover ?? null };
      // 背得越多越低沉
      if (loud && was !== now.fooled) sound.pluck(660 * 2 ** (-now.fooled / 50), { gain: 0.16, id: 'fooled', gap: 60 });
      loud = !out.thumb;
      stage.label = `100 張教錯的圖，背下錯答案 ${now.fooled} 張，說出真答案 ${now.right} 張`;
      out.say(verdict(now, { p, wd, epochs }));
    };
  },
});
