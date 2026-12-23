import { clamp, ease, sound } from '@/lib/kit';
import { INK, onRamp, ramp } from '@/lib/lab/colors';
import { CORPUS } from '@/lib/lab/corpus';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { call, num, pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

/** 一個字後面接過誰、各佔幾成，按語料裡出現的順序 */
export interface Next {
  char: string;
  p: number;
  /** 從 0 累加到這裡，轉輪上的位置 */
  from: number;
}

/** bigram 那張表的一列。直接數次數，也就是梯度下降訓練到底會逼近的答案 */
export function followers(text: string): Map<string, Next[]> {
  const count = new Map<string, Map<string, number>>();
  const chars = [...text];
  for (let i = 1; i < chars.length; i++) {
    const row = count.get(chars[i - 1]) ?? new Map<string, number>();
    row.set(chars[i], (row.get(chars[i]) ?? 0) + 1);
    count.set(chars[i - 1], row);
  }
  return new Map(
    [...count].map(([c, row]) => {
      const total = [...row.values()].reduce((a, b) => a + b, 0);
      let from = 0;
      return [
        c,
        [...row].map(([char, n]) => {
          const item = { char, p: n / total, from };
          from += item.p;
          return item;
        }),
      ];
    }),
  );
}

const TABLE = followers(CORPUS);
/** u 落在誰的那一段上，就是誰。torch.multinomial 做的事 */
export const land = (row: Next[], u: number): Next => row.findLast((r) => r.from <= u) ?? row[0];

export interface View {
  poem: string[];
  row: Next[];
  /** 指針現在指著轉輪的哪裡；整數部分是轉了幾圈 */
  at: number;
  /** 剛停下來的那個字，亮多少 */
  lit: number;
  spinning: boolean;
}

/** 換行在 notebook 裡也是一個字，印成符號才看得到 */
const glyphOf = (c: string) => (c === '\n' ? '↵' : c);
/** 轉輪多長：最窄的那段也要放得下一個字 */
export const wheelLength = (row: Next[], w: number) => Math.max(w, 44 / Math.min(...row.map((r) => r.p)));

/** 字少就印大一點，寫多了才縮 */
const SIZES = { wide: [70, 52, 40, 34, 30, 27, 25, 22], narrow: [46, 36, 28, 23, 20, 18] };

export interface Sheet {
  size: number;
  stride: number;
  lineH: number;
  lines: string[][];
}
/** 把詩排進 w × space，整首都要看得到：照 ↵ 換行，縮到最小還是放不下，↵ 就接著印、不另起一行 */
export function layPoem(poem: string[], w: number, space: number, narrow: boolean): Sheet {
  const lay = (size: number, breaks: boolean): Sheet => {
    const stride = size * 1.1;
    const per = Math.floor((w - 4) / stride) - 2; // 留兩格給不能放行首的「。↵」
    const lines: string[][] = [[]];
    for (const c of poem) {
      if (lines.at(-1)!.length >= per && !'，。？\n'.includes(c)) lines.push([]);
      lines.at(-1)!.push(c);
      if (c === '\n' && breaks) lines.push([]);
    }
    if (!lines.at(-1)!.length) lines.pop();
    return { size, stride, lineH: size * 1.38, lines };
  };
  const sizes = SIZES[narrow ? 'narrow' : 'wide'];
  const tries = [true, false].flatMap((breaks) => sizes.map((size) => lay(size, breaks)));
  return tries.find((t) => t.lines.length * t.lineH <= space) ?? tries.at(-1)!;
}

export function draw(ctx: Ctx, w: number, h: number, { poem, row, at, lit, spinning }: View) {
  const narrow = w < 600;
  // 一開始看轉輪，寫長了改看詩：轉輪慢慢讓位
  const long = clamp((poem.length - 12) / 24, 0, 1);
  const reelH = narrow ? 104 - 30 * long : 132 - 66 * long;
  const reelY = h - reelH - (narrow ? 24 : 28);
  const mid = w / 2;

  /* ---------- 上面：寫到現在的詩。模型看得到的只有最後一個字 ---------- */
  const { size, stride, lineH, lines } = layPoem(poem, w, reelY - 22, narrow);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let tail = { x: 0, y: 0 };
  lines.forEach((line, r) =>
    line.forEach((c, i) => {
      const x = (i + 0.5) * stride;
      const y = (r + 0.5) * lineH;
      const last = r === lines.length - 1 && i === line.length - 1;
      if (last) {
        tail = { x, y };
        ctx.fillStyle = INK.white;
        ctx.fillRect(x - stride / 2, y - lineH * 0.45, stride, lineH * 0.9);
      }
      ctx.font = `${last ? 900 : 700} ${size}px ${SANS}`;
      ctx.fillStyle = last ? INK.well : c === '\n' ? INK.faint : INK.dim;
      ctx.fillText(glyphOf(c), x, y + 1);
    }),
  );

  // 從最後一個字接到指針
  const top = tail.y + lineH * 0.45;
  const bend = reelY - 14;
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tail.x, top);
  ctx.lineTo(tail.x, bend);
  ctx.lineTo(mid, bend);
  ctx.lineTo(mid, reelY + 8);
  ctx.stroke();

  /* ---------- 下面：轉輪，一段多寬就是多少機率 ---------- */
  const L = wheelLength(row, w);
  const now = land(row, at - Math.floor(at));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, reelY, w, reelH + 28);
  ctx.clip();
  for (let turn = Math.floor(at - w / L); turn <= Math.floor(at + w / L); turn++) {
    row.forEach((r, i) => {
      const x = mid + (turn + r.from - at) * L;
      const wide = r.p * L;
      if (x > w || x + wide < 0) return;
      const mine = r === now && x <= mid && x + wide > mid;
      const heat = 0.2 + 0.24 * Math.sqrt(r.p) + (i % 2 ? 0.05 : 0);
      ctx.fillStyle = mine && lit > 0 ? INK.white : ramp('dusk', heat);
      ctx.fillRect(x + 1, reelY, Math.max(1, wide - 2), reelH);
      const g = Math.min(narrow ? 58 : 82, wide * 0.82, reelH * 0.68);
      // 字跟著那一段跑，但寬的那段滑出去一半時，字要留在看得到的地方
      const cx = clamp(x + wide / 2, Math.min(x + wide - g * 0.62, g * 0.62), Math.max(x + g * 0.62, w - g * 0.62));
      ctx.font = `900 ${g}px ${SANS}`;
      ctx.fillStyle = mine && lit > 0 ? INK.well : onRamp('dusk', heat);
      ctx.fillText(glyphOf(r.char), cx, reelY + reelH / 2 + 2);
      if (wide > 40 && !spinning) {
        ctx.font = `${narrow ? 12 : 14}px ${MONO}`;
        ctx.fillStyle = mine ? INK.white : INK.dim;
        ctx.fillText(`${Math.round(r.p * 100)}%`, cx, reelY + reelH + (narrow ? 14 : 16));
      }
    });
  }
  ctx.restore();
  ctx.fillStyle = INK.white;
  ctx.beginPath();
  ctx.moveTo(mid - 9, reelY - 1);
  ctx.lineTo(mid + 9, reelY - 1);
  ctx.lineTo(mid, reelY + 13);
  ctx.fill();
}

const FULL = 60;
export default defineCell({
  ask: '只記得前一個字，寫得出詩嗎？',
  invite: '按 `torch.multinomial`，轉到哪個字就接哪個字。',
  code: `
    idx = torch.tensor([[stoi["[[start]]"]]])
    for _ in range([[n]]):                           # 寫幾個字
        logits, _ = self(idx)
        probs = F.softmax(logits[:, -1, :], dim=-1)  # 只看最後一個字
        idx = torch.cat([idx, [[pull|torch.multinomial(probs, 1)]] ], dim=1)
    print(decode(idx[0].tolist()))
  `,
  params: {
    start: pick('春', ['春', '月', '人', '山', '花', '貓'], { label: '第一個字' }),
    n: num(0, { min: 0, max: FULL, label: '接幾個字' }),
    pull: call({ label: '抽下一個字' }),
  },
  height: 320,
  demo: [
    { set: 'n', to: 1, ms: 60, hold: 1300 },
    { set: 'n', to: 2, ms: 60, hold: 1300 },
    { set: 'n', to: 14, ms: 1500, hold: 1600 },
  ],
  note: 'notebook 是用梯度下降把這張表訓練出來的；這裡直接數 25 首唐詩裡誰接在誰後面，訓練到底就會逼近這個答案。標點和換行（↵）也算一個字。',
  leaves: '它只看得見前一個字。要怎麼讓它回頭看整句？',

  run(out) {
    const view: View = { poem: [out.values.start], row: TABLE.get(out.values.start)!, at: 0.42, lit: 0, spinning: false };
    let spin: { from: number; to: number; t: number; dur: number; rest: number } | null = null;
    let last: Next | null = null;
    let want = 0;
    /** 寫滿了還在按 */
    let over = false;
    const stage = out.canvas({ height: (w) => (w < 600 ? [270, 330] : [270, 340]), label: '接到現在的字，和下一個字的轉輪' }, (ctx, w, h) => draw(ctx, w, h, view));

    const report = () => {
      const poem = view.poem;
      stage.label = `寫到現在：${poem.join('').replace(/\n/g, '，換行，')}。下一個字可能是 ${view.row.map((r) => `${glyphOf(r.char)} ${Math.round(r.p * 100)}%`).join('、')}`;
      if (over && poem.length > FULL) return out.say(`寫滿 ${FULL} 個字了。把 \`range\` 拖回 0 再來一首。`);
      if (poem.length < 2 || !last) return out.say(null);
      const before = glyphOf(poem.at(-2)!);
      if (poem.length > 16) out.say('遠遠看像詩，唸起來狗屁不通。它每一步都忘了前面寫過什麼。');
      else if (last.p === 1) out.say(`25 首詩裡「${before}」後面只出現過「${glyphOf(last.char)}」，不用抽，一定是它。`);
      else out.say(`「${before}」後面有 ${TABLE.get(poem.at(-2)!)!.length} 種接法，轉到「${glyphOf(last.char)}」。越寬的越容易中。`);
    };
    const take = (next: Next) => {
      last = next;
      view.poem.push(next.char);
      view.row = TABLE.get(next.char)!;
      view.at = Math.random();
      report();
    };

    let quiet = 0;
    out.loop((dt) => {
      const left = want + 1 - view.poem.length;
      if (!spin) {
        if (left <= 0) return false;
        if (out.reduced || out.thumb) return void take(land(view.row, Math.random()));
        // 只差一個字就慢慢轉給你看；一次要很多字就快轉
        const slow = left === 1;
        const only = view.row.length === 1;
        const far = only ? 0 : Math.ceil((stage.width * (slow ? 2.2 : 0.6)) / wheelLength(view.row, stage.width));
        spin = {
          from: view.at,
          to: Math.floor(view.at) + far + Math.random(),
          t: 0,
          dur: (slow ? 0.95 : clamp(0.9 / left, 0.02, 0.35)) * (only ? 0.4 : 1),
          rest: slow ? 0.4 : 0,
        };
      }
      const s = spin;
      const under = () => land(view.row, view.at - Math.floor(view.at));
      if (s.t < 1) {
        const before = under();
        s.t = Math.min(1, s.t + dt / s.dur);
        view.at = s.from + (s.to - s.from) * ease.outCubic(s.t);
        view.spinning = s.t < 1;
        quiet -= dt;
        if (under() !== before && quiet <= 0) {
          quiet = 0.03;
          sound.tone({ freq: 700, type: 'square', attack: 0.001, release: 0.018, gain: 0.03, id: 'reel' });
        }
        if (s.t < 1) return;
        if (s.rest) sound.tone({ freq: 300, to: 180, type: 'triangle', attack: 0.002, release: 0.14, gain: 0.12, id: 'reel-stop' });
      }
      // 停下來先亮一下，看清楚是誰，再接到詩後面
      s.rest -= dt;
      view.lit = s.rest > 0 ? 1 : 0;
      if (s.rest > 0) return;
      spin = null;
      take(under());
    });
    stage.tap(() => {
      if (want < FULL) return out.set('n', want + 1);
      over = true;
      report();
    });
    stage.canvas.style.cursor = 'pointer';

    return ({ start, n, pull }, changed) => {
      const row = TABLE.get(start);
      if (!row) throw new PyError('KeyError', `'${start}'`, 'stoi', `它只讀過 25 首唐詩，裡面沒有「${start}」，連編號都查不到。`);
      const pulled = changed.includes('pull') && pull > 0;
      // 程式碼上的數字跟著抽過的次數走，印出來的永遠是這幾行算的
      if (pulled && want < FULL && changed.length === 1) return out.set('n', want + 1);
      over = pulled && n >= FULL;
      if (start !== view.poem[0] || n + 1 < view.poem.length) {
        spin = null;
        view.spinning = false;
        view.poem = start === view.poem[0] ? view.poem.slice(0, n + 1) : [start];
        view.row = TABLE.get(view.poem.at(-1)!)!;
        view.lit = 0;
        last = null;
        if (view.poem.length > 1) last = TABLE.get(view.poem.at(-2)!)!.find((r) => r.char === view.poem.at(-1))!;
      }
      want = n;
      report();
    };
  },
});
