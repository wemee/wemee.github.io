import { damp } from '@/lib/kit';
import { CYCLE, INK, inkOn } from '@/lib/lab/colors';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { num, text } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import './phone.css';

/** 合併樹上的一個點。葉子是一個字，其他的是兩個 token 黏起來的 */
export interface Node {
  text: string;
  /** 蓋住第幾個字到第幾個字（不含） */
  from: number;
  to: number;
  /** 掛在樹上的位置：幾個字寬 */
  at: number;
  depth: number;
  kids?: [Node, Node];
  /** 第幾次合併黏的，從 1 數；葉子是 0 */
  step: number;
}
export interface Merge {
  text: string;
  pair: [string, string];
  freq: number;
}

/**
 * notebook 那個迴圈。most_common(1) 遇到同票，拿最先數到的那一對，Map 的順序剛好一樣。
 * 沒有下一對可以數的時候停下來，done 會小於 steps。
 */
export function bpe(source: string, steps: number): { tokens: Node[]; merges: Merge[] } {
  let tokens: Node[] = [...source].map((c, i) => ({ text: c, from: i, to: i + 1, at: i + 0.5, depth: 0, step: 0 }));
  const merges: Merge[] = [];
  while (merges.length < steps && tokens.length > 1) {
    const pairs = new Map<string, { pair: [string, string]; n: number }>();
    for (let i = 1; i < tokens.length; i++) {
      const pair: [string, string] = [tokens[i - 1].text, tokens[i].text];
      const key = pair.join('\0');
      const seen = pairs.get(key);
      if (seen) seen.n++;
      else pairs.set(key, { pair, n: 1 });
    }
    let best = { pair: ['', ''] as [string, string], n: 0 };
    for (const p of pairs.values()) if (p.n > best.n) best = p;
    const [a, b] = best.pair;
    merges.push({ text: a + b, pair: best.pair, freq: best.n });
    const next: Node[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const [l, r] = [tokens[i], tokens[i + 1]];
      if (l.text === a && r?.text === b) {
        next.push({ text: a + b, from: l.from, to: r.to, at: (l.at + r.at) / 2, depth: 1 + Math.max(l.depth, r.depth), kids: [l, r], step: merges.length });
        i++;
      } else next.push(l);
    }
    tokens = next;
  }
  return { tokens, merges };
}

/** 詞表：先是照順序排好的字，後面接一個一個黏出來的 token */
export const vocabulary = (source: string, merges: Merge[]) => [...[...new Set(source)].sort(), ...merges.map((m) => m.text)];

const PLAIN = '#0f4350';
const colorOf = (step: number) => (step ? CYCLE[(step - 1) % CYCLE.length] : PLAIN);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export interface View {
  source: string;
  tokens: Node[];
  merges: Merge[];
  /** 第 i 個字和前一個字中間的縫，0 是黏死、1 是分開。正在滑向目標 */
  gaps: number[];
  /** 樹長到第幾次合併，小數是正在長 */
  grown: number;
}

export function draw(ctx: Ctx, w: number, h: number, { source, tokens, merges, gaps, grown }: View) {
  const chars = [...source];
  const n = chars.length;
  const narrow = w < 600;
  ctx.textBaseline = 'alphabetic';

  // 上面那行：剩幾個 token
  const head = narrow ? 34 : 44;
  ctx.textAlign = 'left';
  ctx.font = `800 ${narrow ? 30 : 42}px ${MONO}`;
  ctx.fillStyle = INK.white;
  const count = String(tokens.length);
  ctx.fillText(count, 0, head - 6);
  const cx = ctx.measureText(count).width;
  ctx.font = `${narrow ? 14 : 16}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText(` 個 token，原本 ${n} 個字`, cx + 6, head - 6);
  const last = merges.at(-1);
  if (last) {
    ctx.textAlign = 'right';
    const tail = `出現 ${last.freq} 次`;
    ctx.fillText(narrow ? `×${last.freq}` : tail, w, head - 6);
    const tw = ctx.measureText(narrow ? `×${last.freq}` : tail).width;
    ctx.fillStyle = colorOf(merges.length);
    ctx.font = `700 ${narrow ? 15 : 18}px ${SANS}`;
    const name = last.text.length > (narrow ? 5 : 11) ? `…${last.text.slice(narrow ? -4 : -10)}` : last.text;
    ctx.fillText(name, w - tw - 8, head - 6);
  }
  if (!n) return;

  // 一列放幾個字：手機折成兩、三列
  const rows = narrow ? Math.max(1, Math.ceil(n / 10)) : 1;
  const per = Math.ceil(n / rows);
  const cw = Math.min(64, w / per);
  const rowH = (h - head - 8) / rows;
  const tile = Math.min(cw * 1.02, narrow ? 40 : 54);
  const glyph = Math.min(cw * 0.66, tile * 0.7);
  const idSize = narrow ? 12 : 13;
  const top = (r: number) => head + 10 + r * rowH;
  const roof = (r: number) => top(r) + tile + idSize + 12; // 樹從編號下面開始掛
  const rowOf = (at: number) => Math.min(rows - 1, Math.floor(at / per));
  const px = (at: number, r = rowOf(at)) => (at - r * per) * cw;
  // 樹有多深就把每一層壓到剛好放得下
  const deepest = Math.max(1, ...tokens.map((t) => t.depth));
  const level = Math.min(narrow ? 22 : 58, (rowH - tile - idSize - 26) / deepest);
  const vocab = vocabulary(source, merges);

  // 一塊一塊的字。同一種 token 同一個顏色
  for (const t of tokens) {
    const hue = colorOf(t.step);
    for (let r = rowOf(t.from); r <= rowOf(t.to - 1); r++) {
      const a = Math.max(t.from, r * per);
      const b = Math.min(t.to, (r + 1) * per);
      const cut = 2.5;
      const x0 = px(a, r) + (a === t.from ? cut * (gaps[a] ?? 1) : -4);
      const x1 = px(b, r) - (b === t.to ? cut * (gaps[b] ?? 1) : -4);
      ctx.fillStyle = hue;
      ctx.fillRect(x0, top(r), x1 - x0, tile);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = t.step ? inkOn(rgb(hue)) : INK.text;
    ctx.font = `${t.step ? 900 : 700} ${glyph}px ${SANS}`;
    for (let i = t.from; i < t.to; i++) ctx.fillText(chars[i], px(i + 0.5), top(rowOf(i + 0.5)) + tile / 2 + 1);
    ctx.font = `${idSize}px ${MONO}`;
    ctx.fillStyle = t.step ? hue : INK.dim;
    const mid = (t.from + Math.min(t.to, (rowOf(t.from) + 1) * per)) / 2;
    ctx.fillText(String(vocab.indexOf(t.text)), px(mid, rowOf(t.from)), top(rowOf(t.from)) + tile + idSize * 0.5 + 7);
  }

  // 底下的樹：誰跟誰黏、第幾次黏的
  const y = (node: Node, r: number) => roof(r) + node.depth * level;
  const hang = (node: Node) => {
    if (!node.kids) return;
    node.kids.forEach(hang);
    const fresh = Math.max(0, Math.min(1, grown - node.step + 1));
    if (fresh <= 0) return;
    const [a, b] = node.kids;
    const [ra, rb] = [rowOf(a.at), rowOf(b.at)];
    ctx.strokeStyle = colorOf(node.step);
    ctx.lineWidth = narrow ? 2 : 2.5;
    ctx.beginPath();
    for (const [kid, r, side] of [[a, ra, 1], [b, rb, -1]] as const) {
      const from = kid.kids ? y(kid, r) : roof(r) - 4;
      const to = from + (y(node, r) - from) * fresh;
      const x = px(kid.at, r);
      ctx.moveTo(x, from);
      ctx.lineTo(x, to);
      if (fresh < 1) continue;
      // 橫的那一劃：兩個孩子在不同列，就各自畫到紙邊
      const until = ra === rb ? px(node.at, r) : side > 0 ? per * cw : 0;
      ctx.lineTo(until, to);
    }
    ctx.stroke();
  };
  tokens.forEach(hang);
}

export default defineCell({
  ask: '它怎麼知道「葡萄」是一個詞？',
  invite: '把 `range` 裡的數字往右拖，看哪些字先黏在一起。',
  code: `
    tokens = list("[[text]]")
    for step in range([[n]]):                     # 黏幾次
        pairs = Counter(zip(tokens, tokens[1:]))  # 每一對鄰居各出現幾次
        best, freq = pairs.most_common(1)[0]      # 最常見的那一對
        merged = "".join(best)
        tokens = merge(tokens, best, merged)      # 全部黏起來
    print(len(tokens), tokens)
  `,
  params: {
    text: text('吃葡萄不吐葡萄皮，不吃葡萄倒吐葡萄皮', { label: '要拿來斷詞的句子', max: 24 }),
    n: num(3, { min: 0, max: 11, label: '合併幾次' }),
  },
  height: 300,
  demo: [
    { set: 'n', to: 0, ms: 500, hold: 500 },
    { set: 'n', to: 4, ms: 2000, hold: 1500 },
  ],
  note: 'merge() 是 notebook 裡那段 while 迴圈，寫成一行。字下面的數字是它在詞表裡的編號，模型收到的只有這個。這裡只拿你打的這一句來數；真的 GPT 是先拿幾百 GB 的文字數好幾萬次合併，之後每句話都照同一張表黏。',
  leaves: '字都變成編號了。那語言模型拿到一串編號，到底在做什麼？',

  run(out) {
    const start = bpe(out.values.text, out.values.n);
    const view: View = { source: out.values.text, ...start, gaps: [], grown: start.merges.length };
    const goal = () => {
      const open = Array(view.source.length + 1).fill(0);
      view.tokens.forEach((t) => (open[t.from] = open[t.to] = 1));
      return open as number[];
    };
    view.gaps = goal();
    const stage = out.canvas({ height: (w) => (w < 600 ? [270, 330] : [260, 340]), label: '一句話切成的 token' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      const to = goal();
      let moving = false;
      const go = (a: number, b: number, rate: number) => {
        const v = out.reduced || Math.abs(a - b) < 0.004 ? b : damp(a, b, rate, dt);
        if (v !== b) moving = true;
        return v;
      };
      view.gaps = to.map((b, i) => go(view.gaps[i] ?? 1, b, 16));
      view.grown = go(Math.min(view.grown, view.merges.length), view.merges.length, 12);
      if (!moving) return false;
    });

    return ({ text, n }, changed) => {
      const source = [...text].join('');
      const { tokens, merges } = bpe(source, n);
      if (merges.length < n) {
        throw new PyError(
          'IndexError',
          'list index out of range',
          'most_common',
          tokens.length ? '整句已經黏成一個 token，沒有下一對可以數了。' : '一個字都沒有，沒得數。',
        );
      }
      if (changed.includes('text')) view.grown = merges.length;
      Object.assign(view, { source, tokens, merges });
      stage.label = `${[...source].length} 個字，合併 ${n} 次之後剩 ${tokens.length} 個 token：${tokens.map((t) => t.text).join('、')}`;

      const last = merges.at(-1);
      if (!last) out.say(`還沒合併，一個字一個 token，總共 ${tokens.length} 個。`);
      else if (tokens.length === 1) out.say('整句黏成一個 token。省是省了，換一句話它就完全用不上。');
      else if (last.freq === 1) out.say('剩下的每一對都只出現過一次，再黏下去只是照順序亂黏。');
      else if (n === 1) out.say(`「${last.pair[0]}」後面 ${last.freq} 次都接「${last.pair[1]}」，先黏。沒人教過它這是一個詞。`);
      else out.say(`${[...source].length} 個字剩 ${tokens.length} 個 token。它不認識字，只是一直數誰跟誰最常黏在一起。`);
    };
  },
});
