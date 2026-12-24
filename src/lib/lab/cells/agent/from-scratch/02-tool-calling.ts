import { clamp, ease, sound } from '@/lib/kit';
import { INK, mix } from '@/lib/lab/colors';
import { fit, WHO, wire } from '@/lib/lab/agent/ink';
import TAPE from '@/lib/lab/agent/bell.json';
import { misread, parseAction, taipeiTime } from '@/lib/lab/agent/tools';
import { defineCell } from '@/lib/lab/live/cell';
import { pick, text } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import './phone.css';

const FIRST = 'Action: get_current_time';
const REAL = 'TOOLS[name](**args)';
const FAKES = TAPE.fake as Record<string, string>;
const PATTERN = 'Action:';

/** 正規表示式讀到哪裡：對上的字、抓到的名字；沒對上的話，卡在第幾個字 */
export interface Scan {
  literal: [number, number];
  name: [number, number] | null;
  stuck: number | null;
}
export function scan(line: string): Scan {
  const chars = [...line];
  const hit = /Action:\s*([A-Za-z_][\p{L}\p{N}_]*)/u.exec(line);
  if (hit) {
    const from = [...line.slice(0, hit.index)].length;
    const end = from + [...hit[0]].length;
    return { literal: [from, from + PATTERN.length], name: [end - [...hit[1]].length, end], stuck: null };
  }
  // 找對得最久的那個起點，卡住的地方才會落在真正少掉的那個字
  let best: [number, number] = [0, 0];
  for (let i = 0; i < chars.length; i++) {
    let n = 0;
    while (n < PATTERN.length && chars[i + n] === PATTERN[n]) n++;
    if (n > best[1]) best = [i, n];
  }
  let at = best[0] + best[1];
  if (best[1] === PATTERN.length) while (chars[at] === ' ') at++;
  return { literal: [best[0], best[0] + best[1]], name: null, stuck: at };
}

/** 把錄好的那一句換成現在的秒數。一天 1,440 分鐘各錄了一份 */
export function spoken(clock: string): string {
  const [h, m, s] = clock.slice(11).split(':').map(Number);
  const p = (n: number) => String(n).padStart(2, '0');
  return TAPE.lines[parseInt(TAPE.at.slice((h * 60 + m) * 2, (h * 60 + m) * 2 + 2), 36)]
    .replace('{date}', clock.slice(0, 10))
    .replace('{Y}', clock.slice(0, 4))
    .replace('{M}', String(Number(clock.slice(5, 7))))
    .replace('{D}', String(Number(clock.slice(8, 10))))
    .replace('{HH}', p(h))
    .replace('{h}', String(h % 12 || 12))
    .replace('{H}', String(h))
    .replace('{MM}', p(m))
    .replace('{m}', String(m))
    .replace('{SS}', p(s))
    .replace('{s}', String(s));
}

export interface View {
  line: string;
  scan: Scan;
  name: string | null;
  /** 工具回來的字。null＝沒有呼叫成功 */
  observation: string | null;
  /** 那是你自己寫的，不是時鐘給的 */
  fake: boolean;
  final: string;
  /** 時鐘是對的，它唸錯了 */
  wrong: boolean;
  /** 讀帶頭走到第幾個字 */
  head: number;
  /** 讀完之後的動作，0～3：線接過去、時鐘亮、模型回答 */
  after: number;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const narrow = w < 600;
  const chars = [...v.line];
  const cell = Math.min(narrow ? 20 : 36, (w - (narrow ? 8 : 24)) / Math.max(narrow ? 22 : 24, chars.length));
  const tapeH = narrow ? 52 : 78;
  const x0 = narrow ? 4 : 12;
  const read = Math.min(chars.length, Math.floor(v.head));
  const done = v.head >= chars.length;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  // 紙帶：一格一個字，上下兩排齒孔
  ctx.fillStyle = INK.raise;
  ctx.fillRect(0, 0, w, tapeH);
  ctx.fillStyle = INK.bg;
  for (let x = x0 + cell / 2; x < w; x += cell) {
    for (const y of [narrow ? 5 : 8, tapeH - (narrow ? 5 : 8)]) {
      ctx.beginPath();
      ctx.arc(x, y, narrow ? 1.6 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const { literal, name, stuck } = v.scan;
  ctx.font = `700 ${Math.min(cell * 1.45, narrow ? 21 : 34)}px ${MONO}`;
  chars.forEach((c, i) => {
    const seen = i < read;
    const inName = !!name && i >= name[0] && i < name[1];
    const inLit = i >= literal[0] && i < literal[1];
    if (seen && (inName || inLit)) {
      ctx.fillStyle = inName ? WHO.code : mix(WHO.code, INK.raise, 0.68);
      ctx.fillRect(x0 + i * cell, tapeH * 0.2, cell + 0.5, tapeH * 0.6);
    }
    if (done && i === stuck) {
      ctx.fillStyle = WHO.wrong;
      ctx.fillRect(x0 + i * cell, tapeH * 0.2, cell, tapeH * 0.6);
    }
    ctx.fillStyle = seen && inName ? '#000' : done && i === stuck ? '#000' : seen && inLit ? INK.white : WHO.model;
    ctx.fillText(c, x0 + (i + 0.5) * cell, tapeH / 2 + 1);
  });
  // 讀帶頭
  if (!done) {
    ctx.fillStyle = INK.white;
    ctx.fillRect(x0 + v.head * cell - 1.5, 0, 3, tapeH);
  }

  // 下半：左邊是模型的話，右邊是你的電腦
  const net = Math.round(w * (narrow ? 0.46 : 0.5));
  const top = tapeH + (narrow ? 26 : 36);
  const boxH = h - top;
  ctx.fillStyle = INK.well;
  ctx.fillRect(net, top, w - net, boxH);
  ctx.fillStyle = mix(WHO.code, INK.well, 0.55);
  ctx.fillRect(net, top, narrow ? 2 : 3, boxH);
  const pad = narrow ? 12 : 30;
  ctx.textAlign = 'left';
  ctx.font = `700 ${narrow ? 13 : 16}px ${SANS}`;
  ctx.fillStyle = WHO.model;
  ctx.fillText('模型最後說', 0, top + (narrow ? 12 : 16));
  ctx.fillStyle = v.fake ? WHO.you : WHO.code;
  ctx.fillText(v.fake ? '你寫給它的' : '你的電腦', net + pad, top + (narrow ? 12 : 16));

  const cy = top + (narrow ? 28 : 40) + (boxH - (narrow ? 28 : 40)) / 2;
  const [t1, t2, t3] = [clamp(v.after, 0, 1), clamp(v.after - 1, 0, 1), clamp(v.after - 2, 0, 1)];
  ctx.lineWidth = narrow ? 2.5 : 4;
  ctx.lineCap = 'round';

  const dark = mix(INK.faint, INK.well, 0.45);
  const digits = (value: string, color: string) => {
    // 日期小、時間大；別的東西就整句一樣大
    const [, date, clock] = /^(\d{4}-\d\d-\d\d) (.+)$/.exec(value) ?? [null, '', value];
    const f = fit(ctx, clock!, w - net - pad * 2, { size: narrow ? 38 : 74, min: 18, lines: 1, font: (s) => `800 ${s}px ${MONO}` });
    ctx.fillStyle = color;
    ctx.fillText(f.lines[0], net + pad, cy);
    if (date) {
      ctx.font = `${narrow ? 14 : 20}px ${MONO}`;
      ctx.fillText(date, net + pad + 2, cy - f.size * 0.82);
    }
    return f.size;
  };

  if (v.observation !== null && name) {
    // 名字抓到了，線就接下去
    const nx = clamp(x0 + ((name[0] + name[1]) / 2) * cell, net + pad + 10, w - 20);
    ctx.strokeStyle = WHO.code;
    if (t1 > 0) wire(ctx, [[x0 + ((name[0] + name[1]) / 2) * cell, tapeH + 2], [x0 + ((name[0] + name[1]) / 2) * cell, tapeH + (narrow ? 13 : 18)], [nx, tapeH + (narrow ? 13 : 18)], [nx, top - 3]], ease.outCubic(t1), 8);
    const size = t2 > 0 ? digits(v.observation, mix(v.fake ? WHO.you : WHO.code, INK.well, 1 - t2)) : digits('--:--:--', dark);
    if (t2 >= 1) {
      ctx.strokeStyle = v.fake ? WHO.you : WHO.code;
      const under = Math.min(h - 4, cy + size * 0.78);
      wire(ctx, [[net + pad + 6, under], [net - (narrow ? 8 : 20), under]], ease.outCubic(t3), 0);
    }
    if (t3 > 0.2) {
      ctx.globalAlpha = clamp((t3 - 0.2) * 2, 0, 1);
      const f = fit(ctx, v.final, net - (narrow ? 12 : 40), { size: narrow ? 24 : 46, min: 15, lines: narrow ? 4 : 3, font: (s) => `900 ${s}px ${SANS}` });
      ctx.fillStyle = v.wrong ? WHO.wrong : WHO.model;
      f.lines.forEach((l, i) => ctx.fillText(l, 0, cy + (i - (f.lines.length - 1) / 2) * f.size * 1.32));
      ctx.globalAlpha = 1;
    }
    return;
  }

  digits('--:--:--', dark);
  if (!done || t1 <= 0) return;
  ctx.fillStyle = WHO.wrong;
  ctx.font = `700 ${narrow ? 13 : 17}px ${SANS}`;
  const at = stuck ?? name![0];
  const why = name ? `TOOLS 裡沒有 ${v.name}` : stuck! < chars.length ? `讀到這裡對不上` : '讀完了，沒找到工具名';
  const tw = ctx.measureText(why).width;
  const ax = x0 + (Math.min(at, chars.length) + 0.5) * cell;
  ctx.fillRect(ax - 1.5, tapeH, 3, narrow ? 6 : 9);
  ctx.fillText(why, clamp(ax - tw / 2, 0, w - tw), tapeH + (narrow ? 14 : 20));
  // 沒呼叫成，那行字就只是一句話
  const f = fit(ctx, v.line || '（什麼都沒說）', net - (narrow ? 12 : 40), { size: narrow ? 20 : 34, min: 14, lines: 3, font: (s) => `700 ${s}px ${MONO}` });
  ctx.fillStyle = WHO.model;
  f.lines.forEach((l, i) => ctx.fillText(l, 0, cy + (i - (f.lines.length - 1) / 2) * f.size * 1.35));
}

export default defineCell({
  ask: '它真的自己去看鐘了嗎？',
  invite: '點 `Action:` 那串字，刪掉冒號，看時鐘還亮不亮。',
  code: `
    text = "[[reply]]"  # 模型吐出來的，就只是字
    m_name = re.search(r"Action:\\s*([A-Za-z_]\\w*)", text)
    name, args = (m_name.group(1), {}) if m_name else (None, None)
    if name in TOOLS:
        observation = [[obs]]  # 步驟 3：真的執行
        messages += [{"role": "user", "content": f"Observation: {observation}"}]
        final = chat(messages)  # 步驟 4：餵回拿最終答案
  `,
  params: {
    reply: text(FIRST, { label: '模型吐出來的那行字', max: 40 }),
    obs: pick(REAL, [REAL, ...Object.keys(FAKES).map((k) => `"${k}"`)], { label: '交給模型的結果' }),
  },
  height: 320,
  demo: [{ set: 'obs', to: '"42"', hold: 2600 }],
  note: '正規表示式和時鐘都在你的瀏覽器裡跑。模型的話是先錄好的（Qwen2.5-1.5B-Instruct）：一天 1,440 分鐘各錄一句，只把秒數和日期換成你的；簡體字和大陸用語換成了台灣的。',
  leaves: '查一次就夠的題目它會了。要先查、再算、再回答的呢？',

  run(out) {
    const make = ({ reply, obs }: { reply: string; obs: string }): View => {
      const { name } = parseAction(reply);
      const fake = obs !== REAL;
      const observation = name === 'get_current_time' ? (fake ? obs.slice(1, -1) : taipeiTime()) : null;
      const final = observation === null ? '' : fake ? FAKES[observation] : spoken(observation);
      return {
        line: reply,
        scan: scan(reply),
        name,
        observation,
        fake,
        final,
        wrong: observation !== null && !fake && misread(final, observation),
        head: 999,
        after: 3,
      };
    };
    let view = make(out.values);
    const stage = out.canvas({ height: (w) => (w < 600 ? [270, 310] : [280, 340]), label: '讀帶機' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      const n = [...view.line].length;
      if (view.head < n) {
        const was = Math.floor(view.head);
        view.head = Math.min(n, view.head + dt * 60);
        if (Math.floor(view.head) > was) sound.click({ id: 'tape', gap: 30, gain: 0.03, freq: 1400 });
        return;
      }
      if (view.after >= 3) return false;
      const was = view.after;
      view.after = Math.min(3, view.after + dt * 3.6);
      if (was < 1 && view.after >= 1) {
        // 時鐘真的響一聲；沒接上就悶一下
        if (view.observation !== null) sound.pluck('E5', { gain: 0.12 });
        else sound.thud({ freq: 110, gain: 0.12 });
      }
    });

    let first = true;
    return (v, changed) => {
      view = make(v);
      if (!first && !out.reduced) Object.assign(view, changed.includes('reply') ? { head: Math.max(0, view.scan.literal[0]), after: 0 } : { after: 1 });
      first = false;
      const { name, observation, fake, final, wrong } = view;
      stage.label = observation === null ? `「${v.reply}」沒有叫到任何工具` : `get_current_time 回傳 ${observation}，模型說：${final}`;
      if (observation === null) out.say(name ? `格式對了，可是工具表裡沒有 \`${name}\`。什麼都不會發生。` : '這就只是一句話。它沒有按到任何按鈕。');
      else if (fake) out.say(observation === '42' ? '你說 42，它就說 42 點。它看不到鐘，只看得到你貼的字。' : `你貼「${observation}」，它就照著接。它看不到鐘。`);
      else out.say(wrong ? '時鐘給對了，是它唸錯。它不會回頭檢查。' : null);
    };
  },
});
