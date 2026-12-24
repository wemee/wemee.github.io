import { clamp, ease } from '@/lib/kit/juice';
import { INK, mix } from '@/lib/lab/colors';
import { actor, nameTag, nearest, pack, paint, place, walk, type Actor } from '@/lib/lab/crowd';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num } from '@/lib/lab/live/params';
import { SANS, type Ctx } from '@/lib/lab/plot';
import { steady } from '@/lib/lab/steady';
import { describe, PEOPLE } from '@/lib/lab/titanic';

const N = PEOPLE.length;
const SURVIVED = PEOPLE.filter((p) => p.alive).length;
/** 人群從哪裡開始。上面由上往下三層：大字、「你猜 N%」、兩條線之間的橫線，各佔各的高度 */
const top = (w: number) => (w >= 560 ? 88 : 72);
/** 你猜會活下來的人 */
const GUESSED = mix(INK.bg, INK.cyan, 0.72);
const UNKNOWN = '#2f5f6c';

export interface View {
  crowd: Actor[];
  guess: number;
  /** 對過答案了沒，0～1 */
  told: number;
  pick: Actor | null;
}

/** 同一群人的兩種站法：照名單順序，或活下來的先站 */
const SORTED = [...PEOPLE].sort((a, b) => Number(b.alive) - Number(a.alive)).map((p) => p.i);

export function stand(crowd: Actor[], w: number, h: number, sorted: boolean) {
  const block = pack(N, w, h - top(w));
  place(sorted ? SORTED.map((i) => crowd[i]) : crowd, { ...block, width: w, height: h - top(w) }, 0, top(w));
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { guess, told } = v;
  paint(ctx, v.crowd);
  const wide = w >= 560;
  const gx = clamp(guess * w, 1.5, w - 1.5);
  const tx = (SURVIVED / N) * w;

  // 左上角最大的字：對答案以前是你的猜測，之後是真的
  const big = wide ? 46 : 34;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const headline = (value: string, note: string, color: string, alpha: number) => {
    if (alpha <= 0.02) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.font = `900 ${big}px ${SANS}`;
    ctx.fillText(value, 0, big * 0.82);
    const x = ctx.measureText(value).width + 12;
    ctx.font = `700 ${wide ? 17 : 14}px ${SANS}`;
    ctx.fillText(note, x, big * 0.82);
    ctx.globalAlpha = 1;
  };
  headline(`${Math.round(guess * 100)}%`, `你猜 ${Math.round(guess * N)} 個人活下來`, INK.cyan, 1 - told);
  headline('38.4%', `${SURVIVED} 個人活下來`, INK.white, told);

  // 你和答案差多少：一條橫線從答案量到你猜的地方
  const y = top(w) - 12;
  if (told > 0.02) {
    ctx.globalAlpha = told;
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, y - 6);
    ctx.lineTo(tx, h);
    ctx.stroke();
    ctx.strokeStyle = INK.cyan;
    ctx.beginPath();
    ctx.moveTo(tx, y);
    ctx.lineTo(gx, y);
    ctx.stroke();
    ctx.fillStyle = INK.cyan;
    ctx.font = `700 14px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = `你猜 ${Math.round(guess * 100)}%`;
    const half = ctx.measureText(text).width / 2;
    ctx.fillText(text, clamp(gx, half, w - half), y - 19);
    ctx.globalAlpha = 1;
  }

  // 可以直接拖的那條線
  ctx.strokeStyle = INK.touch;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(gx, y);
  ctx.lineTo(gx, h);
  ctx.stroke();
  // 猜 0 或 1 的時候，把手還是整個留在畫面裡
  const kx = clamp(gx, 12, w - 12);
  ctx.fillStyle = INK.touch;
  ctx.beginPath();
  ctx.moveTo(kx - 12, y);
  ctx.lineTo(kx - 6, y - 8);
  ctx.lineTo(kx + 6, y - 8);
  ctx.lineTo(kx + 12, y);
  ctx.lineTo(kx + 6, y + 8);
  ctx.lineTo(kx - 6, y + 8);
  ctx.fill();
  if (v.pick) nameTag(ctx, w, h, v.pick, describe(v.pick.p).slice(0, told > 0.5 ? 3 : 2));
}

export default defineCell({
  ask: '鐵達尼號的乘客，幾成活了下來？',
  invite: '先拖 `guess` 猜一個數字，再按 `mean()` 對答案。',
  code: `
    guess = [[guess]]  # 先猜：活下來的人佔幾成？

    df = sns.load_dataset("titanic")
    print(f"整體生還率:{[[check|df['survived'].mean()]]:.1%}")
    print(f"總人數:{len(df)},生還:{df['survived'].sum()} 人")
  `,
  params: {
    guess: num(0.5, { min: 0, max: 1, step: 0.01, label: '你猜的生還比例' }),
    check: call({ label: '對答案：算出整體生還率' }),
  },
  height: 380,
  // 示範只猜，不能把答案演出來
  demo: [
    { set: 'guess', to: 0.78, ms: 1000, hold: 350 },
    { set: 'guess', to: 0.22, ms: 1300, hold: 500 },
  ],
  note: '資料是 seaborn 內建的 titanic，一人一列。船上不只這些人，這 891 位是留在教學資料裡的乘客。',
  leaves: '名單到手了。可是裡面有 177 個人沒寫年齡，還有一百多列長得一模一樣，怎麼辦？',

  run(out) {
    steady(out);
    const crowd = PEOPLE.map(actor);
    const view: View = { crowd, guess: 0.5, told: out.thumb ? 1 : 0, pick: null };
    let since = 0;
    let revealed = out.thumb;
    let size = '';
    /** 點過的人：手指放開、滑鼠離開，名牌都還留著 */
    let kept: Actor | null = null;
    let held = false;

    const arrange = () => {
      const sorted = revealed && since > 1.1;
      const now = `${stage.width}x${stage.height}${sorted}`;
      if (now === size) return;
      size = now;
      stand(crowd, stage.width, stage.height, sorted);
    };
    const stage = out.canvas({ height: out.thumb ? 410 : [250, 420], label: '891 位乘客' }, (ctx, w, h) => {
      arrange();
      draw(ctx, w, h, view);
    });

    const color = () => {
      const guessed = Math.round(view.guess * N);
      crowd.forEach((a, k) => {
        a.glow = revealed && a.p.alive ? 1 : 0;
        a.tint = revealed ? null : k < guessed ? GUESSED : UNKNOWN;
      });
    };
    out.loop((dt) => {
      if (revealed) since += out.reduced ? 9 : dt;
      view.told = revealed ? ease.outCubic(clamp((since - 0.5) / 0.5, 0, 1)) : 0;
      arrange();
      if (!walk(crowd, dt, out.reduced) && (!revealed || since > 1.6)) return false;
    });

    stage.drag({
      start: (p) => (held = Math.abs(p.x - view.guess * stage.width) < 26),
      move: (p) => out.set('guess', p.x / stage.width),
      end: () => (held = false),
    });
    stage.hover((p) => {
      const near = held || (p && Math.abs(p.x - view.guess * stage.width) < 20);
      view.pick = p ? (near ? null : nearest(crowd, p)) : kept;
      stage.canvas.style.cursor = near ? 'ew-resize' : '';
      out.light(near ? 'guess' : null);
    });
    stage.tap(() => (kept = view.pick));

    return ({ guess, check }, changed) => {
      view.guess = guess;
      if (check > 0 !== revealed && !out.thumb) {
        revealed = check > 0;
        since = 0;
        // 亮燈有先有後，看得出是一個一個人
        crowd.forEach((a) => (a.lit = 0));
      }
      color();
      const k = Math.round(guess * N);
      const gap = k - SURVIVED;
      stage.label = revealed ? `891 個人裡活下來 342 個，佔 38.4%。你猜 ${Math.round(guess * 100)}%` : `891 個人，你猜 ${k} 個活下來`;
      if (!revealed) out.say(null);
      else if (changed.includes('guess') && changed.length === 1) out.say('看過答案才改，不算。按「復原」可以重猜。');
      else if (Math.abs(gap) <= 13) out.say('很準。38.4% 就是基準線，以後說誰活得多、誰活得少，都跟它比。');
      else out.say(`你${gap > 0 ? '多' : '少'}猜了 ${Math.abs(gap)} 個人。這 38.4% 是基準線，後面都跟它比。`);
    };
  },
});
