import { clamp, ease, sound } from '@/lib/kit';
import { INK, mix } from '@/lib/lab/colors';
import { fit, WHO, wrap } from '@/lib/lab/agent/ink';
import TAPE from '@/lib/lab/agent/switchboard.json';
import { calculator, lastNumber, route } from '@/lib/lab/agent/tools';
import { defineCell } from '@/lib/lab/live/cell';
import { pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

/** 錄好的：兩張名牌各有四種寫法，每種搭配把每一題都問過一遍 */
interface Tape {
  desc: string[];
  q: { ask: string; truth: string }[];
  /** 「第幾種計算機說明＋第幾種數字數說明」→ 每一題叫了誰、最後怎麼答 */
  runs: Record<string, { calls: [string, Record<string, unknown>][]; answer: string | null }[]>;
}
const { desc: DESC, q: ASKS, runs: RUNS } = TAPE as unknown as Tape;
export const TOOLS = ['get_current_time', 'calculator', 'word_count'];

export interface Call {
  tool: number;
  obs: string;
  ok: boolean;
}
export interface Line {
  ask: string;
  calls: Call[];
  answer: string | null;
  right: boolean;
}

/** 照 notebook 的 run_agent：叫哪支、給什麼參數是錄好的，工具是當場跑的 */
export function connect(calc: string, wc: string): Line[] {
  return RUNS[`${DESC.indexOf(calc)}${DESC.indexOf(wc)}`].map(({ calls, answer }, i) => ({
    ask: ASKS[i].ask,
    calls: calls.map(([name, args]) => {
      const obs = route(name, args);
      return { tool: TOOLS.indexOf(name), obs, ok: !/^(參數)?錯誤|^沒有名為/.test(obs) };
    }),
    answer,
    right: answer !== null && lastNumber(answer) === Number(calculator(ASKS[i].truth)),
  }));
}

export interface View {
  lines: Line[];
  desc: string[];
  /** 接到第幾條線（動畫中會有小數） */
  plugged: number;
}

export function draw(ctx: Ctx, w: number, h: number, { lines, desc, plugged }: View) {
  const narrow = w < 600;
  const jack = Math.round(w * 0.495);
  const tx = Math.round(w * (narrow ? 0.63 : 0.68));
  const boxGap = narrow ? 8 : 12;
  const boxH = (h - boxGap * 2) / 3;
  const port = (tool: number): [number, number] => [tx, tool * (boxH + boxGap) + boxH / 2];
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // 右邊三支工具。名牌上的字就是模型看得到的全部
  TOOLS.forEach((name, t) => {
    const y = t * (boxH + boxGap);
    const live = lines.some((l, i) => l.calls.some((c) => c.tool === t && c.ok) && plugged > i + 0.6);
    ctx.fillStyle = INK.well;
    ctx.fillRect(tx, y, w - tx, boxH);
    ctx.fillStyle = live ? WHO.code : INK.faint;
    ctx.fillRect(tx, y, narrow ? 3 : 5, boxH);
    const px = tx + (narrow ? 10 : 26);
    const room = w - px - (narrow ? 5 : 10);
    const f = fit(ctx, name, room, { size: narrow ? 14 : 22, min: 12, lines: 1, font: (s) => `800 ${s}px ${MONO}` });
    const ds = narrow ? 12 : 15;
    ctx.font = `${ds}px ${SANS}`;
    const body = wrap(ctx, desc[t] || '（空白）', room).slice(0, narrow ? 4 : 3);
    const tall = f.size * 1.35 + body.length * ds * 1.35;
    const top = y + (boxH - tall) / 2;
    ctx.fillStyle = desc[t] ? WHO.you : INK.orange;
    body.forEach((l, i) => ctx.fillText(l, px, top + f.size * 1.45 + (i + 0.5) * ds * 1.35));
    ctx.font = `800 ${f.size}px ${MONO}`;
    ctx.fillStyle = live ? WHO.code : INK.dim;
    ctx.fillText(name, px, top + f.size * 0.6);
  });

  // 題目折成兩行的那一列高一點，答案才不會黏上去
  const size = narrow ? 12 : 14.5;
  const lead = size * 1.25;
  const room = jack - (narrow ? 14 : 26);
  ctx.font = `${size}px ${SANS}`;
  const asked = lines.map((l) => {
    const all = wrap(ctx, l.ask, room);
    return all.length > 2 ? [all[0], `${all[1].slice(0, -1)}…`] : all;
  });
  const each = (h - asked.flat().length * lead) / lines.length;
  let below = 0;
  lines.forEach((l, i) => {
    const y = below;
    const rowH = each + asked[i].length * lead;
    below += rowH;
    const t = clamp(plugged - i, 0, 1);
    ctx.font = `${size}px ${SANS}`;
    ctx.fillStyle = WHO.you;
    asked[i].forEach((s, k) => ctx.fillText(s, 0, y + (k + 0.58) * lead + (narrow ? 0 : 3)));
    const used = asked[i].length * lead + (narrow ? 3 : 7);
    if (i) {
      ctx.fillStyle = INK.line;
      ctx.fillRect(0, y - (narrow ? 2 : 3), jack - (narrow ? 14 : 30), 1);
    }
    const cy = y + rowH / 2;

    // 每通電話一條線：打不通的留下一小段斷線，最後那條才算數
    const n = l.calls.length;
    const done = t * Math.max(1, n);
    ctx.lineCap = 'round';
    if (!n) {
      // 沒打給任何人，插頭垂在那裡
      const drop = (narrow ? 20 : 30) * ease.outCubic(t);
      ctx.strokeStyle = WHO.wrong;
      ctx.lineWidth = narrow ? 3 : 4.5;
      if (t > 0) {
        ctx.beginPath();
        ctx.moveTo(jack, cy);
        ctx.bezierCurveTo(jack + drop * 0.9, cy - 2, jack + drop, cy + drop * 0.2, jack + drop, cy + drop * 0.7);
        ctx.stroke();
        ctx.fillStyle = WHO.wrong;
        ctx.fillRect(jack + drop - (narrow ? 4 : 6), cy + drop * 0.7, narrow ? 8 : 12, narrow ? 9 : 14);
      }
    }
    l.calls.forEach((c, k) => {
      const go = ease.inOutCubic(clamp(done - k, 0, 1));
      if (go <= 0) return;
      const [px, py0] = port(c.tool);
      const py = py0 + ((i + 0.5) / lines.length - 0.5) * boxH * 0.72;
      const sag = (narrow ? 14 : 30) + Math.abs(px - jack) * 0.06;
      const last = k === n - 1;
      ctx.strokeStyle = c.ok ? WHO.model : mix(INK.orange, INK.bg, last ? 0 : 0.35);
      ctx.lineWidth = narrow ? 3 : 4.5;
      ctx.beginPath();
      const steps = 26;
      let end: [number, number] = [jack, cy];
      for (let s = 0; s <= steps * go; s++) {
        const u = s / steps;
        end = [jack + (px - jack) * u, cy + (py - cy) * ease.inOutQuad(u) + sag * 4 * u * (1 - u) * 0.5];
        if (s) ctx.lineTo(...end);
        else ctx.moveTo(...end);
      }
      ctx.stroke();
      const r = narrow ? 5 : 8;
      ctx.fillStyle = c.ok ? WHO.model : INK.orange;
      ctx.beginPath();
      ctx.arc(...end, r, 0, Math.PI * 2);
      ctx.fill();
      if (go >= 1 && !c.ok) {
        // 接到了，可是它聽不懂
        ctx.strokeStyle = INK.well;
        ctx.lineWidth = narrow ? 2 : 3;
        ctx.beginPath();
        ctx.moveTo(end[0] - r * 0.45, end[1] - r * 0.45);
        ctx.lineTo(end[0] + r * 0.45, end[1] + r * 0.45);
        ctx.moveTo(end[0] + r * 0.45, end[1] - r * 0.45);
        ctx.lineTo(end[0] - r * 0.45, end[1] + r * 0.45);
        ctx.stroke();
      }
    });
    ctx.fillStyle = INK.white;
    ctx.beginPath();
    ctx.arc(jack, cy, narrow ? 4.5 : 7, 0, Math.PI * 2);
    ctx.fill();

    if (t < 1) return;
    // 短的放大，一行放不下才縮成兩行
    const left = rowH - used - (narrow ? 5 : 9);
    const font = (px: number) => `800 ${px}px ${SANS}`;
    const text = l.answer ?? '（達到最大步數仍未完成）';
    const big = fit(ctx, text, room, { size: narrow ? 21 : 32, min: narrow ? 15 : 19, lines: 1, font });
    const f = big.lines.length === 1 ? big : fit(ctx, text, room, { size: Math.min(narrow ? 16 : 18, Math.floor(left / 2.4)), min: 12, lines: 2, font });
    ctx.fillStyle = l.right ? WHO.model : WHO.wrong;
    const mid = y + used + left / 2;
    f.lines.slice(0, 2).forEach((line, k, all) => ctx.fillText(k === 1 && f.lines.length > 2 ? `${line.slice(0, -1)}…` : line, 0, mid + (k - (all.length - 1) / 2) * f.size * 1.2));
  });
}

const NAMES = { label: '名牌上寫什麼', show: (v: string) => v || '（空白）' };

export default defineCell({
  ask: '它怎麼知道該打給誰？',
  invite: '把 `calculator` 的說明換成「查詢天氣。」',
  code: `
    REACT_SYSTEM = """…可用工具：
    - calculator：[[calc]]
    - word_count：[[wc]]"""
    reply = one_step(chat(messages, max_new_tokens=256))
    name, args = parse_action(reply)
    obs = "（沒解析到 Action）" if name is None else route(name, args)
  `,
  params: { calc: pick(DESC[0], DESC, NAMES), wc: pick(DESC[1], DESC, NAMES) },
  height: 310,
  demo: [{ set: 'calc', to: DESC[2], hold: 2600 }],
  note: '每種寫法都讓 Qwen2.5-1.5B-Instruct 在 Mac 上真的跑過，先錄好再播放，簡體字和大陸用語換成了台灣的。工具的結果是你的瀏覽器剛剛算的。它也看得到 get_current_time 的說明，程式碼裡省略了。',
  leaves: '每一題它都當成第一次見到你。怎麼讓它記得？',

  run(out) {
    const make = ({ calc, wc }: { calc: string; wc: string }): View => ({ lines: connect(calc, wc), desc: ['回傳現在台北時間，無參數。', calc, wc], plugged: 99 });
    let view = make(out.values);
    // 圖高只在開頁時算一次；手機把兩張說明對調，程式碼會多折一行，先把那一行的位子留下來
    const stage = out.canvas({ height: (w) => (w < 600 ? [262, innerHeight < 880 ? 280 : 330] : [290, 340]), label: '電話總機' }, (ctx, w, h) => draw(ctx, w, h, view));
    out.loop((dt) => {
      const n = view.lines.length;
      if (view.plugged >= n) return false;
      const was = Math.floor(view.plugged);
      view.plugged = out.reduced ? n : Math.min(n, view.plugged + dt * 3.2);
      if (Math.floor(view.plugged) > was) {
        const l = view.lines[was];
        if (l.calls.at(-1)?.ok) sound.click({ id: 'plug', gain: 0.07, freq: 1100 });
        else sound.thud({ freq: 120, gain: 0.1 });
      }
    });
    let first = true;
    return (v) => {
      view = make(v);
      if (!first) view.plugged = 0;
      first = false;
      const bad = view.lines.filter((l) => !l.right).length;
      const clock = view.lines.some((l) => l.calls.some((c) => c.tool === 0));
      const failed = view.lines.reduce((n, l) => n + l.calls.filter((c) => !c.ok).length, 0);
      stage.label = `${view.lines.length} 題打給三支工具，答錯 ${bad} 題，打不通 ${failed} 次`;
      if (!bad) out.say(v.calc === DESC[0] && v.wc === DESC[1] ? null : '說明亂寫，這幾題還是答對了。換別張名牌試試。');
      else {
        const lost = bad === view.lines.length ? `${bad} 題全錯` : `${view.lines.length} 題錯了 ${bad} 題`;
        // 手機上要一行寫完：這時程式碼會多折一行，再多一行圖就掉出第一屏
        out.say(clock ? `它改問時鐘交差，${lost}。` : `只換了名牌，${lost}。`);
      }
    };
  },
});
