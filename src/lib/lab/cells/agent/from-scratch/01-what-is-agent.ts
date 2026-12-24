import { sound } from '@/lib/kit';
import { INK, mix } from '@/lib/lab/colors';
import { WHO } from '@/lib/lab/agent/ink';
import { readTime, taipeiTime } from '@/lib/lab/agent/tools';
import CLOCK from '@/lib/lab/agent/clock.json';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

/** [溫度, 錄到的回答]。溫度 0 每次都一樣，只存一句 */
const TAPES = CLOCK as [number, string[]][];
const TEMPS = TAPES.map(([t]) => t);

export interface Guess {
  text: string;
  at: { h: number; m: number } | null;
}
/** 問 n 次會拿到哪些回答 */
export function ask(temperature: number, n: number): Guess[] {
  const tape = TAPES.find(([t]) => t === temperature)![1];
  return Array.from({ length: n }, (_, i) => ({ text: tape[i % tape.length], at: readTime(tape[i % tape.length]) }));
}

export interface View {
  guesses: Guess[];
  /** 現在印到第幾句（動畫中會有小數） */
  shown: number;
  /** 你的電腦：HH:MM:SS */
  now: string;
}

const turn = (h: number, m: number) => (((h % 12) + m / 60) / 12) * Math.PI * 2 - Math.PI / 2;

type Hand = [angle: number, length: number];
/** 字在鐘面上（中心 x, y，半寬、半高，都以半徑為 1）被這些指針壓到多長一段 */
const covered = (x: number, y: number, half: number, tall: number, hands: Hand[]) =>
  hands.flatMap(([a, length]) => Array.from({ length: 51 }, (_, i) => [Math.cos(a) * length * (i / 50), Math.sin(a) * length * (i / 50)])).filter(([hx, hy]) => Math.abs(hx - x) < half && Math.abs(hy - y) < tall).length;

/** 真的鐘面。綠針是你電腦的時間，紫針每一根都是它說過的一個時間 */
function dial(ctx: Ctx, cx: number, cy: number, r: number, { guesses, shown, now }: View) {
  const out = guesses.slice(0, Math.floor(shown));
  ctx.fillStyle = INK.well;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const big = i % 5 === 0;
    ctx.strokeStyle = big ? INK.faint : INK.line;
    ctx.lineWidth = big ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * (big ? 0.925 : 0.955), cy + Math.sin(a) * r * (big ? 0.925 : 0.955));
    ctx.lineTo(cx + Math.cos(a) * r * 0.985, cy + Math.sin(a) * r * 0.985);
    ctx.stroke();
  }

  // 同一個時間被說了很多次，就長出一疊
  const tally = new Map<string, { a: number; n: number; label: string }>();
  for (const { at } of out) {
    if (!at) continue;
    const label = `${at.h}:${String(at.m).padStart(2, '0')}`;
    const seen = tally.get(label);
    if (seen) seen.n++;
    else tally.set(label, { a: turn(at.h, at.m), n: 1, label });
  }
  const spokes = [...tally.values()];
  for (const { a, n } of spokes) {
    const len = r * 0.8;
    ctx.strokeStyle = WHO.model;
    ctx.globalAlpha = Math.min(1, 0.5 + n * 0.06);
    ctx.lineWidth = Math.min(r * 0.09, 1.4 + n * 0.35);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = WHO.model;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * len, cy + Math.sin(a) * len, Math.min(r * 0.085, 2.6 + n * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }

  const [h, m, s] = now.split(':').map(Number);
  const hour: Hand = [turn(h, m), 0.52];
  const minute: Hand = [(m / 60 + s / 3600) * Math.PI * 2 - Math.PI / 2, 0.86];

  // 只有一種答案時把它寫出來。像印在鐘面上的字：指針從上面走過去，時針、分針壓到了就換個地方寫
  if (spokes.length === 1 && out.length > 0) {
    const { a, label, n } = spokes[0];
    const size = Math.max(15, r * 0.14);
    const text = n > 1 ? `${label} ×${n}` : label;
    ctx.font = `700 ${size}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const half = ctx.measureText(text).width / 2 / r + 0.05;
    const tip = Math.sin(a) * 0.8;
    const cost = ([x, y]: number[]) => covered(x, y, half, 0.12, [hour, minute, [a, 0.8]]);
    const [x, y] = [[0.45, tip - 0.24], [0.45, tip + 0.3], [0, 0.42], [0, -0.42]].reduce((best, p) => (cost(p) < cost(best) ? p : best));
    ctx.fillStyle = WHO.model;
    ctx.fillText(text, cx + x * r, cy + y * r + 1);
  }

  // 真的時間
  const hand = ([a, len]: Hand, back: number, width: number) => {
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * r * back, cy - Math.sin(a) * r * back);
    ctx.lineTo(cx + Math.cos(a) * r * len, cy + Math.sin(a) * r * len);
    ctx.lineCap = 'round';
    // 底下墊一圈暗的，壓在一堆紫針上也看得清楚
    ctx.strokeStyle = INK.well;
    ctx.lineWidth = width + Math.min(5, width * 2);
    ctx.stroke();
    ctx.strokeStyle = WHO.code;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.lineCap = 'butt';
  };
  hand(hour, 0.1, Math.max(5, r * 0.055));
  hand(minute, 0.12, Math.max(3.5, r * 0.034));
  hand([(s / 60) * Math.PI * 2 - Math.PI / 2, 0.92], 0.18, 1.5);
  ctx.fillStyle = WHO.code;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.05, 0, Math.PI * 2);
  ctx.fill();
}

const clip = (ctx: Ctx, text: string, width: number) => {
  if (ctx.measureText(text).width <= width) return text;
  let n = text.length;
  while (n > 1 && ctx.measureText(`${text.slice(0, n)}…`).width > width) n--;
  return `${text.slice(0, n)}…`;
};

export const count = (guesses: Guess[], now: string) => {
  const said = guesses.filter((g) => g.at);
  const [h, m] = now.split(':').map(Number);
  return {
    said: said.length,
    kinds: new Set(said.map((g) => `${g.at!.h}:${g.at!.m}`)).size,
    silent: guesses.length - said.length,
    right: said.filter((g) => g.at!.h === h && g.at!.m === m).length,
  };
};

export function draw(ctx: Ctx, w: number, h: number, view: View) {
  const narrow = w < 600;
  const out = view.guesses.slice(0, Math.floor(view.shown));
  const { said, silent, right } = count(out, view.now);
  // 600～850 寬放不下最大的鐘面加右邊的字，鐘面讓一點
  const r = narrow ? (h - 34) / 2 : Math.min(h / 2 - 1, w * 0.24);
  dial(ctx, r + 1, narrow ? r + 1 : h / 2, r, view);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  if (narrow) {
    const x = r * 2 + 16;
    const row = (y: number, big: string, small: string, color: string) => {
      ctx.fillStyle = color;
      ctx.font = `800 ${big.length > 3 ? 25 : 28}px ${MONO}`;
      ctx.fillText(big, x, y);
      ctx.font = `13px ${SANS}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText(small, x, y + 19);
    };
    const gap = (r * 2 - 40) / 3.1;
    row(24, view.now.slice(0, 5), '你的電腦', WHO.code);
    row(24 + gap, String(said), '說了時間', WHO.model);
    row(24 + gap * 2, String(silent), '說不出來', INK.text);
    row(24 + gap * 3, String(right), '說對', right ? WHO.code : WHO.wrong);
    ctx.font = `15px ${SANS}`;
    ctx.fillStyle = WHO.model;
    if (out.length) ctx.fillText(clip(ctx, `「${out.at(-1)!.text}」`, w), 0, h - 6);
    return;
  }

  const x = r * 2 + Math.min(48, w * 0.055);
  const wide = w - x;
  ctx.font = `800 ${Math.min(52, Math.round(wide * 0.14))}px ${MONO}`;
  ctx.fillStyle = WHO.code;
  ctx.fillText(view.now, x - 3, 44);
  const after = ctx.measureText(view.now).width;
  ctx.font = `16px ${SANS}`;
  ctx.fillStyle = INK.dim;
  const whose = '你的電腦（台北時間）';
  ctx.fillText(ctx.measureText(whose).width <= wide - after - 14 ? whose : '你的電腦', x + after + 14, 43);

  // print() 印出來的，新的在最下面
  const line = 27;
  const top = 74;
  const rows = Math.floor((h - top - 62) / line);
  ctx.font = `17px ${SANS}`;
  out.slice(-rows).forEach((g, i, all) => {
    ctx.fillStyle = mix(INK.violet, INK.bg, Math.min(0.2, (all.length - 1 - i) * 0.04));
    ctx.fillText(clip(ctx, g.text, wide), x, top + (i + 0.72) * line);
  });

  const y = h - 24;
  const totals = [
    [said, wide < 380 ? '說了時間' : '說了一個時間', WHO.model],
    [silent, '說不出來', INK.text],
    [right, '說對', right ? WHO.code : WHO.wrong],
  ] as const;
  const digits = `800 34px ${MONO}`;
  const words = `16px ${SANS}`;
  const size = (font: string, text: string) => ((ctx.font = font), ctx.measureText(text).width);
  // 三組字放不下就一起縮小
  const long = totals.reduce((sum, [n, label]) => sum + size(digits, String(n)) + 8 + size(words, label) + 28, -28);
  ctx.save();
  ctx.translate(x, y + 14);
  ctx.scale(Math.min(1, wide / long), Math.min(1, wide / long));
  let sx = 0;
  for (const [n, label, color] of totals) {
    ctx.font = digits;
    ctx.fillStyle = color;
    ctx.fillText(String(n), sx, 0);
    sx += ctx.measureText(String(n)).width + 8;
    ctx.font = words;
    ctx.fillStyle = INK.dim;
    ctx.fillText(label, sx, -2);
    sx += ctx.measureText(label).width + 28;
  }
  ctx.restore();
}

export default defineCell({
  ask: '沒有時鐘，它怎麼報時？',
  invite: '把 `temperature` 往右拖，再問它一百次。',
  code: `
    def chat(messages, temperature=[[temperature]]):  # 節錄怎麼挑字的那幾行
        if temperature > 0:  # 照機率抽一個字
            gen.update(do_sample=True, temperature=temperature, top_p=0.9)
        else:  # 每次都挑最有把握的字
            gen.update(do_sample=False)

    for _ in range([[n]]):
        print(chat([{"role": "user", "content": "現在台北時間幾點幾分？請只回答時間。"}]))
  `,
  params: {
    temperature: num(0, { values: TEMPS, digits: 1, label: '溫度：越高越敢選沒把握的字' }),
    n: num(100, { values: [1, 2, 3, 5, 10, 20, 30, 50, 70, 100], label: '問幾次' }),
  },
  height: 330,
  demo: [{ set: 'temperature', to: 1, ms: 1300, hold: 2200 }],
  note: '綠色的時間是你電腦上的時鐘。紫色的是 Qwen2.5-1.5B-Instruct 真的說過的話：在 Mac 上每個溫度問了一百次，先錄好再播放，簡體字和大陸用語換成了台灣的。',
  leaves: '它沒有時鐘。那給它一個，它就會自己去看嗎？',

  run(out) {
    const view: View = { guesses: ask(0, 100), shown: 100, now: taipeiTime().slice(11) };
    const stage = out.canvas({ height: (w) => (w < 600 ? [270, 320] : [270, 340]), label: '一個時鐘' }, (ctx, w, h) => {
      view.now = taipeiTime().slice(11);
      draw(ctx, w, h, view);
    });
    // 秒針每秒走一格就好，不必一直重畫
    const tick = setInterval(() => stage.draw(), 1000);
    out.signal.addEventListener('abort', () => clearInterval(tick));

    out.loop((dt) => {
      if (view.shown >= view.guesses.length) return false;
      const was = Math.floor(view.shown);
      view.shown = out.reduced || out.thumb ? view.guesses.length : Math.min(view.guesses.length, view.shown + dt * (8 + view.guesses.length * 0.9));
      if (Math.floor(view.shown) > was) sound.click({ id: 'ask', gap: 45, gain: 0.03 });
    });

    return ({ temperature, n }, changed) => {
      view.guesses = ask(temperature, n);
      if (changed.includes('temperature')) view.shown = Math.min(view.shown, 0);
      else view.shown = Math.min(view.shown, n);
      const { said, kinds, silent } = count(view.guesses, view.now);
      stage.label = `時鐘上，綠針是你電腦的時間；問 Qwen ${n} 次，${said} 次說了時間，一共 ${kinds} 種，${silent} 次說不出來`;
      if (temperature === 0) out.say(n === 1 ? '它說 14:30。再多問幾次看看。' : `問 ${n} 次，${n} 次都說 14:30。它是一只停住的鐘。`);
      else if (n < 20) out.say('每次說的都不一樣，語氣倒是都很肯定。');
      else out.say(`${n} 次說出 ${kinds} 種時間，還有 ${silent} 次說不出來。沒有一次是看過鐘才說的。`);
    };
  },
});
