import { clamp, ease, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { fit, WHO, wire, wrap } from '@/lib/lab/agent/ink';
import TAPE from '@/lib/lab/agent/relay.json';
import { calculator, lastNumber, route } from '@/lib/lab/agent/tools';
import { defineCell } from '@/lib/lab/live/cell';
import { pick, snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

interface Tape {
  task: string;
  /** planner 拆出來的步驟 */
  plan: string[];
  /** 每一步做完應該是多少，算式 */
  truth: string[];
  /** 「有沒有交接＋有沒有附上整件任務」→ 每位 executor 叫了哪些工具、交出什麼，還有最後的彙整 */
  runs: Record<string, { did: { calls: [string, Record<string, unknown>][]; result: string }[]; final: string }>;
}
const TAPES = TAPE as unknown as Tape[];
/** 錄音那一刻的時鐘。有人答非所問去看時間，後面就會用到它 */
const CLOCK = '2026-12-24 14:05:33';

export interface Leg {
  step: string;
  /** 它手上有什麼：上一位交過來的東西。null＝什麼都沒拿到 */
  baton: string | null;
  /** brief：手機寫不下整個呼叫，計算機就只寫算式 */
  calls: { text: string; brief: string; obs: string }[];
  result: string;
  ok: boolean;
}
export interface Relay {
  legs: Leg[];
  final: string;
  ok: boolean;
  /** 第 1 位交出來的，就已經是整件任務的正解 */
  early: boolean;
  /** 整件任務的正解，小數兩位 */
  truth: string;
}

export const near = (said: string, truth: string) => {
  const n = lastNumber(said.replace(/\d{4}-\d\d-\d\d( \d\d:\d\d(:\d\d)?)?/g, ''));
  return n !== null && Math.abs(n - Number(calculator(truth))) < 0.006 && !/\d{4}-\d\d-\d\d/.test(said);
};
/** 一句話裡最值得帶走的那個數字；沒有數字就整句 */
export const gist = (said: string) => {
  if (/\d{4}-\d\d-\d\d/.test(said)) return said.split('=').at(-1)!.trim();
  const n = lastNumber(said);
  return n === null ? said : String(Number(n.toFixed(2)));
};

export function relay(task: string, known: boolean, whole: boolean): Relay {
  const t = TAPES.find((x) => x.task === task)!;
  const run = t.runs[`${known ? 1 : 0}${whole ? 1 : 0}`];
  const legs = run.did.map((d, i): Leg => ({
    step: t.plan[i],
    baton: i && known ? gist(run.did[i - 1].result) : null,
    calls: d.calls.map(([name, args]) => {
      const [input] = Object.values(args);
      const text = `${name}(${input === undefined ? '' : `"${input}"`})`;
      return { text, brief: name === 'calculator' ? String(input) : text, obs: name === 'get_current_time' ? CLOCK : route(name, args) };
    }),
    result: d.result,
    ok: near(d.result, t.truth[i]),
  }));
  const last = t.truth.at(-1)!;
  return { legs, final: run.final, ok: near(run.final, last), early: near(run.did[0].result, last), truth: String(Number(Number(calculator(last)).toFixed(2))) };
}

/** 手機的交接線在房間的這個位置往下走，字寫到它前面為止 */
const TURN = 0.57;

export interface View extends Relay {
  /** 跑到第幾棒（動畫中會有小數），最後一拍是彙整 */
  at: number;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const narrow = w < 600;
  const n = v.legs.length;
  const foot = narrow ? 44 : 62;
  const gap = narrow ? 12 : 44;
  const roomW = narrow ? w : (w - gap * (n - 1)) / n;
  const roomH = narrow ? (h - foot - gap * n) / n : h - foot - 14;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const pad = narrow ? 10 : 18;
  const room = roomW - pad * 2;
  const at = (i: number): [number, number] => (narrow ? [0, i * (roomH + gap)] : [i * (roomW + gap), 0]);
  /** 房間裡第二行：前面傳來什麼 */
  const slot = narrow ? 32 : 54;
  const cut = (text: string, width: number) => {
    let n = text.length;
    while (n > 1 && ctx.measureText(n < text.length ? `${text.slice(0, n)}…` : text).width > width) n--;
    return n < text.length ? `${text.slice(0, n)}…` : text;
  };

  const bigW = narrow ? Math.round(room * 0.4) : room;
  const handed = v.legs.map((leg) => {
    const f = fit(ctx, gist(leg.result), bigW, { size: narrow ? 28 : 46, min: 12, height: narrow ? 40 : 58, font: (s) => `900 ${s}px ${SANS}` });
    ctx.font = `900 ${f.size}px ${SANS}`;
    return { ...f, wide: Math.max(...f.lines.map((l) => ctx.measureText(l).width)) };
  });
  const got = (leg: Leg) => (leg.baton === null ? '沒收到前面的結果' : `前面的結果：${leg.baton}`);

  // 一位 executor 一間房，看不到隔壁
  v.legs.forEach((leg, i) => {
    const [x, y] = at(i);
    ctx.fillStyle = INK.well;
    ctx.fillRect(x, y, roomW, roomH);
    ctx.fillStyle = INK.line;
    ctx.fillRect(x, y, roomW, narrow ? 2 : 3);
  });

  v.legs.forEach((leg, i) => {
    const [x, y] = at(i);
    const t = clamp(v.at - i, 0, 1);
    const showAll = v.at >= n;

    ctx.textAlign = 'left';
    const ts = narrow ? 13 : 17;
    const f1 = fit(ctx, `${i + 1}. ${leg.step}`, room, { size: ts, min: narrow ? 12 : 13, lines: 1, font: (s) => `700 ${s}px ${SANS}` });
    ctx.fillStyle = WHO.model;
    ctx.fillText(f1.lines[0], x + pad, y + (narrow ? 15 : 26));

    // 上一位做完的數字：有交接就穿過牆進來，沒有就停在牆外
    if (i > 0 && (showAll || t > 0)) {
      const go = showAll ? 1 : ease.inOutCubic(clamp(t * 2.6, 0, 1));
      const [px, py] = at(i - 1);
      const has = leg.baton !== null;
      const words = `700 ${narrow ? 12 : 16}px ${SANS}`;
      ctx.font = words;
      const said = cut(got(leg), room);
      const long = ctx.measureText(said).width;
      const { wide } = handed[i - 1];
      ctx.lineWidth = narrow ? 2.5 : 4;
      ctx.lineCap = 'round';
      ctx.strokeStyle = v.legs[i - 1].ok ? WHO.model : WHO.wrong;
      if (narrow) {
        const wx = x + roomW * TURN;
        const end = has ? y + slot : y - gap / 2 - 3;
        const pts: [number, number][] = [[Math.max(wx + 10, x + roomW - pad - wide - 8), py + roomH - 20], [wx, py + roomH - 20], [wx, end]];
        if (has) pts.push([x + pad + long + 7, end]);
        wire(ctx, pts, go, 6);
      } else {
        const wx = x - gap / 2;
        const from = py + roomH - 36;
        const start: [number, number] = [Math.min(px + pad + wide + 12, px + roomW), from];
        const pts: [number, number][] = has ? [start, [wx, from], [wx, y + slot], [x + pad - 6, y + slot]] : [start, [wx - 9, from]];
        wire(ctx, pts, go, 10);
      }
      if (!has) {
        ctx.fillStyle = WHO.wrong;
        if (narrow) ctx.fillRect(x + roomW * TURN - 30, y - gap / 2 - 1.5, 60, 3);
        else ctx.fillRect(x - gap / 2 - 2, py + roomH - 78, 4, 84);
      }
      if (go >= 1) {
        ctx.font = words;
        ctx.fillStyle = has ? WHO.you : WHO.wrong;
        ctx.fillText(said, x + pad, y + slot);
      }
    }
    if (t < 0.5 && !showAll) return;

    // 它做了什麼
    if (narrow) {
      const last = leg.calls.at(-1);
      ctx.font = `12px ${last ? MONO : SANS}`;
      ctx.fillStyle = last ? WHO.model : INK.dim;
      ctx.fillText(last ? cut(last.brief, (i < n - 1 ? roomW * TURN - 8 : roomW - pad - handed[i].wide - 12) - pad) : '沒有用工具', x + pad, y + (i ? 51 : 36));
    } else {
      let cy = y + (i ? 84 : 56);
      ctx.font = `14px ${MONO}`;
      const did = leg.calls.map((c) => ({ ...c, lines: wrap(ctx, c.text, room) }));
      const tall = () => did.reduce((sum, c) => sum + c.lines.length * 18 + 26, 0);
      // 不可以貼到底下的大字：放不下就只留最後幾次，還是放不下就把呼叫收成一行
      const big = handed[i];
      const limit = y + roomH - 36 - (big.lines.length * big.size * 1.2) / 2 - 10;
      while (did.length > 1 && cy + tall() - 17 > limit) did.shift();
      ctx.font = `14px ${MONO}`;
      if (cy + tall() - 17 > limit) for (const c of did) c.lines = [cut(c.text, room)];
      for (const c of did) {
        ctx.font = `14px ${MONO}`;
        ctx.fillStyle = WHO.model;
        c.lines.forEach((l, k) => ctx.fillText(l, x + pad, cy + k * 18));
        cy += c.lines.length * 18 + 1;
        const bad = /^(參數)?錯誤/.test(c.obs);
        ctx.font = `14px ${bad ? SANS : MONO}`;
        ctx.fillStyle = bad ? INK.orange : WHO.code;
        ctx.fillText(cut(bad ? '錯誤：只接受數字' : c.obs, room - 16), x + pad + 16, cy);
        cy += 25;
      }
      if (!leg.calls.length) {
        ctx.font = `14px ${SANS}`;
        ctx.fillStyle = INK.dim;
        ctx.fillText('沒有用工具，自己心算', x + pad, cy);
      }
    }

    // 它交出來的
    if (t < 0.8 && !showAll) return;
    ctx.fillStyle = leg.ok ? WHO.model : WHO.wrong;
    const f = handed[i];
    ctx.font = `900 ${f.size}px ${SANS}`;
    ctx.textAlign = narrow ? 'right' : 'left';
    f.lines.forEach((l, k, all) => ctx.fillText(l, narrow ? x + roomW - pad : x + pad, y + roomH - (narrow ? 20 : 36) + (k - (all.length - 1) / 2) * f.size * 1.2));
    ctx.textAlign = 'left';
  });

  if (v.at <= n) return;
  ctx.globalAlpha = clamp(v.at - n, 0, 1);
  const fy = h - foot / 2 + (narrow ? 2 : 6);
  const real = `正解 ${v.truth}`;
  ctx.font = `${narrow ? 13 : 16}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.textAlign = 'right';
  ctx.fillText(real, w - (narrow ? 2 : 18), fy);
  const side = ctx.measureText(real).width + (narrow ? 14 : 44);
  ctx.textAlign = 'left';
  const f = fit(ctx, v.final, w - side - (narrow ? 0 : 18), { size: narrow ? 20 : 34, min: 13, lines: 1, font: (s) => `900 ${s}px ${SANS}` });
  ctx.fillStyle = v.ok ? WHO.model : WHO.wrong;
  ctx.fillText(f.lines[0], narrow ? 0 : 18, fy);
  ctx.globalAlpha = 1;
}

export default defineCell({
  ask: '計畫沒錯，怎麼算成這樣？',
  invite: '點回 `if results:` 那一行，把前面的結果交給下一位。',
  code: `
    steps, results = plan(task), []
    for i, s in enumerate(steps, 1):
        ask = s  # 每一步都是一段新的對話
        [[whole|ask += f"\\n（整件任務是：{task}）"]]
        [[known|if results: ask += "\\n前面的結果：\\n" + "\\n".join(results)]]
        r = run_react(ask)
        results.append(f"步驟{i}（{s}）→ {r}")
    orchestrate("[[task]]")
  `,
  params: {
    task: pick(TAPES[0].task, TAPES.map((t) => t.task), { label: '交代什麼任務' }),
    whole: snip(false, { label: '把整件任務也寫給每一位' }),
    known: snip(false, { label: '把前面的結果交給下一位' }),
  },
  height: 320,
  demo: [{ set: 'known', to: true, hold: 2600 }],
  note: '計畫、每一步和彙整都是 Qwen2.5-1.5B-Instruct 在 Mac 上真的寫的，先錄好再播放，簡體字和大陸用語換成了台灣的；計算機的結果是你的瀏覽器剛剛算的。',
  leaves: '零件都有了。全部裝在一起，它能考幾分？',

  run(out) {
    const { task, known, whole } = out.values;
    let view: View = { ...relay(task, known, whole), at: 99 };
    const stage = out.canvas({ height: (w) => (w < 600 ? [275, 340] : [280, 340]), label: '一位接一位' }, (ctx, w, h) => draw(ctx, w, h, view));
    out.loop((dt) => {
      const end = view.legs.length + 1;
      if (view.at >= end) return false;
      const was = Math.floor(view.at);
      view.at = out.reduced ? end : Math.min(end, view.at + dt * 1.15);
      if (Math.floor(view.at) > was && was < view.legs.length) {
        if (view.legs[was].ok) sound.pluck(['C5', 'E5', 'G5', 'C6'][was], { gain: 0.1 });
        else sound.thud({ freq: 110, gain: 0.12 });
      }
    });
    let first = true;
    return (v) => {
      view = { ...relay(v.task, v.known, v.whole), at: first ? 99 : 0 };
      first = false;
      const bad = view.legs.findIndex((l) => !l.ok) + 1;
      stage.label = `${v.task}。${view.legs.map((l, i) => `第 ${i + 1} 步交出 ${gist(l.result)}`).join('，')}。最後：${view.final}`;
      if (v.whole && view.early) out.say(v.known ? '第 1 位看到整件事，順手全做完了。後面的人又做一次。' : '每一位都看得到整件事，就每一位都從頭做到尾。');
      else if (v.whole) out.say(v.known ? '第 1 位想一次算完，卻少了括號。後面的人又照著再做一次。' : '每一位都想一次算完，每一位都少了同一組括號。');
      else if (v.known) out.say(view.ok ? '同樣的計畫、同樣的模型，多傳一句話就對了。' : `結果傳到了，第 ${bad} 位還是沒把事情做完。`);
      else out.say(`第 ${bad} 位只看到「${view.legs[bad - 1].step}」，只好自己找一個數字。`);
    };
  },
});
