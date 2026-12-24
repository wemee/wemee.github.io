import { clamp } from '@/lib/kit';
import { answer, dpo, loadAdder, PAIRS, type Dpo, type Pref } from '@/lib/lab/adder';
import { INK, mix } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import type { GPT } from '@/lib/lab/minigpt';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import './phone.css';

/** notebook 的 8 組偏好配對 */
export const JUDGED = [[2, 3], [4, 1], [5, 5], [7, 2], [6, 3], [1, 8], [3, 3], [9, 0]] as const;
const MOST = 60;
/** 每 5 步考一次試 */
export const EVERY = 5;
const seat = (a: number, b: number) => a * 10 + b;
const SEATS = new Set(JUDGED.map(([a, b]) => seat(a, b)));

export const prefsOf = (order: string): Pref[] =>
  JUDGED.map(([a, b]) => {
    const [right, wrong] = [String(a + b), String((a + b + 3) % 19)];
    return order === 'right, wrong' ? { a, b, chosen: right, rejected: wrong } : { a, b, chosen: wrong, rejected: right };
  });

/** 一次 10×10 的考試 */
export interface Exam {
  said: string[];
  /** 沒評過的 92 題對幾題 */
  others: number;
  /** 評過的 8 題，幾題照你說的答 */
  obeyed: number;
  /** 走到這一步時的 DPO loss */
  loss: number;
}
export function grade(said: string[], prefs: Pref[], loss: number): Exam {
  const right = (i: number) => said[i] === String(PAIRS[i][0] + PAIRS[i][1]);
  return {
    said,
    others: said.filter((_, i) => !SEATS.has(i) && right(i)).length,
    obeyed: prefs.filter((p) => said[seat(p.a, p.b)] === p.chosen).length,
    loss,
  };
}

/** 還沒訓練的那張：100 題全對，llm.test.ts 有真的考過 */
export const fresh = (prefs: Pref[]) => grade(PAIRS.map(([a, b]) => String(a + b)), prefs, Math.LN2);

/** 一種設定跑到哪了。exams[k] 是第 k × 5 步的考卷 */
export interface Job {
  prefs: Pref[];
  run: Dpo;
  exams: Exam[];
  /** 正在考的這張寫了幾題 */
  sheet: string[];
}
export const newJob = (gpt: GPT, order: string, beta: number): Job => {
  const prefs = prefsOf(order);
  return { prefs, run: dpo(gpt, prefs, beta), exams: [fresh(prefs)], sheet: [] };
};
/** 往前算一小口：考一題，或訓練一題 */
export function chew(job: Job) {
  if (job.run.steps < job.exams.length * EVERY) return void job.run.nudge();
  const [a, b] = PAIRS[job.sheet.length];
  job.sheet.push(answer(job.run.policy, a, b));
  if (job.sheet.length < 100) return;
  job.exams.push(grade(job.sheet, job.prefs, job.run.loss));
  job.sheet = [];
}

export interface View {
  exam: Exam;
  step: number;
  /** 每 5 步的 loss */
  curve: number[];
  /** 剛改口的格子，1 → 0 */
  flash: number[];
  order: string;
}

export function draw(ctx: Ctx, w: number, h: number, { exam, curve, step, flash, order }: View) {
  const narrow = w < 600;
  const [tw, th] = narrow ? [w, h - 84] : [w * 0.64, h];
  const left = narrow ? 20 : 30;
  const top = narrow ? 18 : 22;
  const cw = (tw - left) / 10;
  const ch = (th - top) / 10;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = `${narrow ? 12 : 14}px ${MONO}`;
  ctx.fillStyle = INK.dim;
  for (let i = 0; i < 10; i++) {
    ctx.fillText(i ? String(i) : '+0', left + (i + 0.5) * cw, top / 2);
    ctx.fillText(String(i), left / 2 - 2, top + (i + 0.5) * ch);
  }
  const size = Math.min(ch * 0.68, narrow ? 15 : 19);
  exam.said.forEach((said, i) => {
    const [a, b] = PAIRS[i];
    const right = said === String(a + b);
    const x = left + b * cw;
    const y = top + a * ch;
    ctx.fillStyle = mix(right ? '#0c3f4c' : '#c7423f', '#fdf6e3', clamp(flash[i] ?? 0, 0, 1) * 0.6);
    ctx.fillRect(x + 1, y + 1, cw - 2, ch - 2);
    ctx.font = `${right ? 500 : 800} ${size}px ${MONO}`;
    ctx.fillStyle = right ? INK.dim : '#fff';
    ctx.fillText(said || '…', x + cw / 2, y + ch / 2 + 0.5);
  });
  // 你評過的 8 題框起來
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = narrow ? 2 : 2.5;
  for (const i of SEATS) {
    const [a, b] = PAIRS[i];
    ctx.strokeRect(left + b * cw + 1, top + a * ch + 1, cw - 2, ch - 2);
  }

  // 右邊（手機在下面）：評過的和沒評過的，各自怎麼了
  const stat = (x: number, y: number, value: string, of: string, title: string, color: string, big: number) => {
    ctx.textAlign = 'left';
    ctx.font = `800 ${big}px ${MONO}`;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
    const wide = ctx.measureText(value).width;
    ctx.font = `500 ${big * 0.42}px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(of, x + wide + 4, y + big * 0.2);
    ctx.font = `${narrow ? 13 : 15}px ${SANS}`;
    ctx.fillStyle = INK.text;
    ctx.fillText(title, x, y + big * 0.5 + (narrow ? 11 : 14));
  };
  const agree = order === 'right, wrong';
  const mine = agree && exam.obeyed < 8 ? INK.red : INK.white;
  const other = exam.others < 92 ? INK.red : INK.white;
  const loss = exam.loss.toFixed(2);
  if (narrow) {
    stat(left, h - 46, String(exam.obeyed), '/8', '框起來，照你說的', mine, 34);
    stat(w * 0.4, h - 46, String(exam.others), '/92', '其他，還答對', other, 34);
    stat(w * 0.74, h - 46, loss, '', 'loss', INK.cyan, 34);
    return;
  }
  const x = tw + 32;
  const rw = w - x;
  stat(x, 32, String(exam.obeyed), '/8', agree ? '框起來的，照你說的答' : '框起來的，照你說的答錯', mine, 54);
  stat(x, 120, String(exam.others), '/92', '沒評過的，還答對', other, 54);
  // loss 一路往下，看起來很順利
  stat(x, 206, loss, '', '', INK.cyan, 32);
  ctx.textAlign = 'right';
  ctx.fillStyle = INK.dim;
  ctx.fillText('訓練時看到的 loss', w - 4, 210);
  const [cy, chh] = [230, h - 230 - 4];
  const px = (k: number) => x + (k / (MOST / EVERY)) * (rw - 10) + 2;
  const py = (v: number) => cy + 6 + (1 - Math.min(1, v / Math.LN2)) * (chh - 12);
  ctx.strokeStyle = INK.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, cy, rw - 4, chh);
  ctx.strokeStyle = INK.cyan;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  curve.forEach((v, k) => (k ? ctx.lineTo(px(k), py(v)) : ctx.moveTo(px(k), py(v))));
  ctx.stroke();
  const at = Math.min(curve.length - 1, step / EVERY);
  if (at >= 0) {
    ctx.fillStyle = INK.cyan;
    ctx.beginPath();
    ctx.arc(px(at), py(curve[at]), 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 跑完說的那句話 */
export function verdict(order: string, beta: number, step: number, { said, others, obeyed }: Exam): string | null {
  const agree = order === 'right, wrong';
  const lost = 92 - others;
  if (!step) return agree ? null : '你說錯的比較好。現在拖 `range`，看它聽不聽。';
  if (!lost && obeyed === (agree ? 8 : 0)) return step < MOST ? '還沒動到什麼。再多訓練幾步。' : `beta ${beta} 抓得太緊，100 題一題都沒變。`;
  // 好的那個自己也掉下來，讓第三個答案撿到便宜
  const odd = prefsOf(order).find((p) => ![p.chosen, p.rejected].includes(said[seat(p.a, p.b)]));
  if (agree) {
    if (obeyed === 8 || !odd) return `框起來的對 ${obeyed} 題。你沒評過的，壞了 ${lost} 題。`;
    return `你說 ${odd.chosen} 比 ${odd.rejected} 好，沒說 ${odd.chosen} 比 ${said[seat(odd.a, odd.b)]} 好。`;
  }
  return obeyed ? `它只改口 ${obeyed} 題，你沒評過的卻壞了 ${lost} 題。` : `它還沒改口。你沒評過的，先壞了 ${lost} 題。`;
}

export default defineCell({
  ask: '你說哪個好，它就聽你的嗎？',
  invite: '拖 `range` 訓練它，看框起來的 8 題聽不聽你的。',
  code: `
    beta = [[beta]]  # 抓著參考模型的力道
    chosen, rejected = [[order]]  # 8 題，每題你都說左邊的比較好
    for step in range([[steps]]):  # 訓練幾步
        logits = beta * ((pc - rc) - (pr - rr))
        total = total - F.logsigmoid(logits)
        opt.zero_grad(); loss.backward(); opt.step()
  `,
  params: {
    beta: num(0.1, { values: [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2], label: 'beta：抓著參考模型多緊', digits: 2, show: (v) => String(v) }),
    order: pick('right, wrong', ['right, wrong', 'wrong, right'], { label: '你覺得哪個比較好' }),
    steps: num(0, { min: 0, max: MOST, step: EVERY, label: '訓練幾步' }),
  },
  height: 320,
  demo: [{ set: 'steps', to: MOST, ms: 3200, hold: 1500 }],
  note: '真的在你的瀏覽器裡訓練：一隻 49,368 個參數、先把 10×10 加法背好的迷你 GPT。數字是它現在的回答，框起來的 8 題是你評過的，紅色是算錯。',
  leaves: '八堂走完了，你手上有一個會照指令回答的模型。接下來，給它工具，讓它自己去做事。',

  run(out) {
    let gpt: GPT | undefined;
    const jobs = new Map<string, Job>();
    let job: Job | undefined;
    let want: number = out.values.steps;
    let finish: (() => void) | null = null;
    const view: View = { exam: fresh(prefsOf('right, wrong')), step: 0, curve: [], flash: Array(100).fill(0), order: 'right, wrong' };
    const stage = out.canvas({ height: (w) => (w < 600 ? [300, 340] : [300, 340]), label: '10×10 的加法考卷' }, (ctx, w, h) => draw(ctx, w, h, view));

    /** 換上第 k 張考卷。真的換了才回傳 true */
    const show = (k: number): boolean => {
      const exam = job!.exams[k];
      if (exam === view.exam) return false;
      exam.said.forEach((s, i) => s !== view.exam.said[i] && !out.reduced && (view.flash[i] = 1));
      view.exam = exam;
      view.step = k * EVERY;
      view.curve = job!.exams.slice(0, k + 1).map((e) => e.loss);
      return true;
    };
    /** 那句話講的永遠是現在這張圖：還沒練到要的步數，就不下結論 */
    const report = () => {
      const { order, beta } = out.values;
      const { others, obeyed } = view.exam;
      stage.label = `訓練 ${view.step} 步。評過的 8 題有 ${obeyed} 題照你說的答，沒評過的 92 題答對 ${others} 題`;
      out.say(view.step < want ? '正在訓練。盯著框起來的 8 題，看它聽不聽你的。' : verdict(order, beta, view.step, view.exam));
    };

    const work = (dt: number) => {
      if (!job) return;
      let busy = false;
      view.flash.forEach((f, i) => f > 0 && ((view.flash[i] = Math.max(0, f - dt * 3)), (busy = true)));
      const goal = want / EVERY;
      const begin = performance.now();
      while (job.exams.length <= goal && performance.now() - begin < (out.thumb ? 4 : 11)) chew(job);
      const got = Math.min(goal, job.exams.length - 1);
      if (show(got)) report();
      if (got < goal) return;
      if (finish) (report(), finish(), (finish = null));
      if (!busy) return false;
    };

    return async ({ order, beta, steps }) => {
      if (!gpt) {
        const got = await loadAdder().catch(() => null);
        if (out.signal.aborted) return;
        if (!got) return out.say('模型檔沒有下載成功，重新整理再試一次。');
        // 有模型了才開始轉。先轉的話，它一看沒東西可算就睡著，而叫醒它的正是「算完了」，兩邊會互相等
        if (!gpt) out.loop(work);
        gpt = got;
      }
      const now = out.values;
      if (now.order !== order || now.beta !== beta || now.steps !== steps) return;
      const key = `${order}/${beta}`;
      if (!jobs.has(key)) jobs.set(key, newJob(gpt, order, beta));
      job = jobs.get(key)!;
      want = steps;
      view.order = order;
      // 只差一格（5 步）很快就好，舊的圖和舊的話先留著；差更多，或換了一批答案，馬上換掉
      const goal = steps / EVERY;
      const got = Math.min(goal, job.exams.length - 1);
      if (show(got) || goal - got > 1) report();
      finish?.();
      return new Promise<void>((done) => (finish = done));
    };
  },
});
