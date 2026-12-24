import { INK } from '@/lib/lab/colors';
import { VOCAB } from '@/lib/lab/corpus';
import { defineCell } from '@/lib/lab/live/cell';
import { flag, num } from '@/lib/lab/live/params';
import { session } from '@/lib/lab/minigpt';
import { loadPoet } from '@/lib/lab/poet';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

const START = '春';
const FULL = 200;

/** 寫到第幾個字、這一輪讀到哪、真的花了多久 */
export interface Job {
  cache: boolean;
  /** 模型讀過的字：開頭加上它自己寫的 */
  ids: number[];
  /** 正在算第幾列（從 1 開始），這一列已經讀了幾個字 */
  row: number;
  col: number;
  /** 一共讀了幾個字 */
  read: number;
  ms: number;
}

/**
 * 真的在算。use_cache=False：每寫一個字都從第一個字重讀；True：只讀新的那一個。
 * budget 是這次最多算幾毫秒，算不完下次接著算，畫面才不會卡住。算完回傳 true。
 */
export function advance(job: Job, brain: ReturnType<typeof session>, n: number, budget: number, now: () => number): boolean {
  const begin = now();
  while (job.row <= n) {
    if (now() - begin > budget) break;
    if (!job.cache && job.col === 0) brain.clear();
    const at = job.cache ? job.row - 1 : job.col;
    const logits = brain.feed(job.ids[at]);
    job.read++;
    job.col = at + 1;
    if (job.col < job.row) continue;
    // 這一列讀完了：選分數最高的那個字接上去
    let best = 0;
    for (let i = 1; i < logits.length; i++) if (logits[i] > logits[best]) best = i;
    job.ids[job.row] = best;
    job.row++;
    job.col = 0;
  }
  job.ms += now() - begin;
  return job.row > n;
}
export const newJob = (cache: boolean): Job => ({ cache, ids: [VOCAB.indexOf(START)], row: 1, col: 0, read: 0, ms: 0 });

const comma = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',');
const time = (ms: number) => (ms >= 995 ? `${(ms / 1000).toFixed(1)} 秒` : ms >= 9.5 ? `${Math.round(ms)} 毫秒` : `${ms.toFixed(1)} 毫秒`);

export interface View {
  text: string[];
  n: number;
  job: Pick<Job, 'cache' | 'row' | 'col' | 'read' | 'ms'>;
  /** 另一種寫法跑同樣的 n 花了多久，拿來比 */
  other: { read: number; ms: number } | null;
  /** 還沒有模型可以算的時候，圖上寫什麼。null 就是載好了 */
  wait: string | null;
}

export function draw(ctx: Ctx, w: number, h: number, { text, n, job, other, wait }: View) {
  const narrow = w < 600;
  if (wait !== null) {
    ctx.font = `${narrow ? 16 : 24}px ${SANS}`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = INK.text;
    wait.split('\n').forEach((line, i) => ctx.fillText(line, 0, 4 + i * (narrow ? 26 : 38)));
    return;
  }
  const ch = (h - 4) / n;
  // 字扁一點沒關係，三角形要撐滿整張圖，右上角剛好空下來放數字
  const cw = Math.min((w - 2) / n, ch * (narrow ? 1.25 : 2.3));
  const readable = Math.min(cw, ch) >= 9.5;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const size = Math.min(cw * 0.96, ch * 0.98, 30);
  ctx.font = `700 ${size}px ${SANS}`;
  const rows = Math.min(n, job.row);
  for (let r = 1; r <= rows; r++) {
    const y = 2 + (r - 1) * ch;
    const full = r < job.row;
    // 這一列讀了哪些字
    const fresh = full ? r : job.cache ? 0 : job.col;
    if (readable) {
      for (let c = 0; c < (job.cache ? r : fresh); c++) {
        const mine = c === r - 1;
        if (job.cache && !full && mine) continue;
        ctx.fillStyle = mine ? INK.white : job.cache ? '#2a5a66' : INK.red;
        const g = text[c] === '\n' ? '↵' : text[c];
        ctx.fillText(g ?? '', (c + 0.5) * cw, y + ch / 2);
      }
      continue;
    }
    // 字小到讀不到了，一個字就是一點
    ctx.fillStyle = job.cache ? '#0f3f4b' : r % 2 ? '#d4524f' : '#c24a48';
    ctx.fillRect(0, y, (job.cache ? r : fresh) * cw, ch + 0.3);
    if (full) {
      ctx.fillStyle = INK.white;
      ctx.fillRect((r - 1) * cw - Math.max(0, 2.4 - cw), y, Math.max(cw, 2.4), Math.max(ch, 1.6));
    }
  }

  // 右上角：讀了幾個字
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  const big = narrow ? 50 : 104;
  ctx.font = `800 ${big}px ${MONO}`;
  ctx.fillStyle = job.cache ? INK.white : INK.red;
  ctx.fillText(comma(job.read), w, big * 0.76);
  ctx.font = `${narrow ? 14 : 18}px ${SANS}`;
  ctx.fillStyle = INK.text;
  const wrote = Math.min(n, job.row - 1);
  const line = narrow ? 22 : 29;
  let y = big * 0.76 + line * (narrow ? 1.25 : 1.5);
  ctx.fillText(narrow ? `次，寫 ${wrote} 個字` : `次「讀一個字」，寫出 ${wrote} 個字`, w, y);
  y += line;
  ctx.fillText(narrow ? `你的瀏覽器：${time(job.ms)}` : `你的瀏覽器花了 ${time(job.ms)}`, w, y);
  if (other && job.row > n) {
    y += line * 1.2;
    ctx.fillStyle = INK.dim;
    ctx.font = `${narrow ? 13 : 16}px ${SANS}`;
    ctx.fillText(`${job.cache ? '沒有' : '有'} cache：${comma(other.read)} 次`, w, y);
    ctx.fillText(time(other.ms), w, y + line * 0.85);
  }
}

export default defineCell({
  ask: '寫一個字，就要重讀全文嗎？',
  invite: '把 `range` 拖長一點，再把 `use_cache` 點成 True。',
  code: `
    use_cache = [[cache]]
    for _ in range([[n]]):
        if use_cache:
            logits, caches = self(nxt, caches, pos0=pos0)  # 只讀新的那一個字
        else:
            logits, _ = self(idx[:, -self.block_size:])    # 從第一個字重讀
        nxt = logits[:, -1, :].argmax(-1, keepdim=True)
        idx = torch.cat([idx, nxt], dim=1)
  `,
  params: {
    cache: flag(false, { label: '要不要用 KV cache' }),
    n: num(20, { values: [5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 140, 160, 180, FULL], label: '寫幾個字' }),
  },
  height: 320,
  demo: [
    { set: 'n', to: 60, ms: 1500, hold: 1200 },
    { set: 'cache', to: true, hold: 1800 },
  ],
  note: '真的在你的瀏覽器裡跑：第 05 課那隻縮小版的迷你 GPT，每次都選分數最高的字。一列是一輪，紅色是上一輪就算過、又重算一次的字；暗的是直接從記憶體拿的 K 和 V。',
  leaves: '它寫得又快又順了。可是你問它 3 加 4，它會回你什麼？',

  run(out) {
    let brain: ReturnType<typeof session> | null = null;
    let job = newJob(false);
    let n: number = out.values.n;
    const past = new Map<string, { read: number; ms: number; text: string }>();
    let finish: (() => void) | null = null;
    const key = (cache: boolean) => `${cache}/${n}`;
    const view: View = { text: [START], n, job, other: null, wait: '' };
    const stage = out.canvas({ height: (w) => (w < 600 ? [270, 320] : [280, 340]), label: '每一輪讀了哪些字' }, (ctx, w, h) => draw(ctx, w, h, view));

    const report = () => {
      const { read, cache } = job;
      stage.label = `${cache ? '有' : '沒有'} cache，寫 ${n} 個字讀了 ${read} 次，花了 ${time(job.ms)}`;
      const other = past.get(key(!cache));
      const same = other && other.text === view.text.join('');
      if (cache) out.say(same ? `${comma(other.read)} 次變 ${comma(read)} 次，寫出來的字一個都沒變。` : '只讀新的那一個字，舊的直接從記憶體拿。暗的都不用算。');
      else if (n <= 30) out.say(`寫 ${n} 個字，讀了 ${comma(read)} 次。紅的全是上一輪已經算過的。`);
      else out.say(`寫 ${n} 個字，讀了 ${comma(read)} 次。字數變兩倍，工作量變四倍。`);
    };

    const sync = () => {
      view.text = job.ids.map((i) => VOCAB[i]);
      view.n = n;
      view.job = job;
      view.other = past.get(key(!job.cache)) ?? null;
    };
    const work = (model: ReturnType<typeof session>) => {
      const done = advance(job, model, n, out.thumb ? 4 : 11, () => performance.now());
      sync();
      if (!done) return;
      past.set(key(job.cache), { read: job.read, ms: job.ms, text: view.text.slice(0, n + 1).join('') });
      report();
      finish?.();
      finish = null;
      return false;
    };
    // 平常一下就載好，什麼都不用說；等久了才講一聲
    const slow = setTimeout(() => {
      view.wait = '下載模型中…（55 KB）';
      stage.draw();
    }, 400);
    out.signal.addEventListener('abort', () => clearTimeout(slow));

    return async ({ cache, n: want }) => {
      if (!brain) {
        const gpt = await loadPoet(3000).catch(() => null);
        if (out.signal.aborted) return;
        clearTimeout(slow);
        if (!gpt) {
          view.wait = '模型檔沒有下載成功，\n重新整理再試一次。';
          stage.label = view.wait.replace('\n', '');
          return out.say(null);
        }
        view.wait = null;
        if (!brain) {
          const model = (brain = session(gpt));
          // 有模型了才開始轉。先轉的話，它一看沒東西可算就睡著，而叫醒它的正是「算完了」，兩邊會互相等
          out.loop(() => work(model));
        }
      }
      const shrink = want < job.row - 1;
      n = want;
      // 往長拖就接著算；往短拖或換寫法就從頭來
      if (cache !== job.cache || shrink) {
        job = newJob(cache);
        brain.clear();
      }
      sync();
      if (!cache && n > 40) out.say('越寫到後面，每個字要等越久。'); // 還在算，先說這句
      finish?.();
      return new Promise<void>((done) => (finish = done));
    };
  },
});
