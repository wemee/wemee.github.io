import { damp, ease, sound } from '@/lib/kit';
import { createRng } from '@/lib/kit/rng';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num } from '@/lib/lab/live/params';
import { MONO, SANS, type Box, type Ctx } from '@/lib/lab/plot';
import { penguin } from '@/lib/lab/rl/penguin';
import { undoDemo } from '@/lib/lab/rl/play';
import { diary, perform, probs, reinforce, remark, TRICKS } from '@/lib/lab/rl/tricks';

export interface View {
  /** 正在滑向目標的機率 */
  p: number[];
  /** 這回合要做的把戲、做到第幾個、演到哪 */
  acts: number[];
  at: number;
  t: number;
  /** 演完了，在等你 */
  waiting: boolean;
  /** 剛給的分數與過了幾秒 */
  reward: 1 | -1 | 0;
  since: number;
  /** 滑鼠在哪顆按鈕上 */
  hot: 1 | -1 | 0;
  clock: number;
}

/** 兩顆按鈕在畫布上的位置，點的時候也問它 */
export function layout(w: number, h: number) {
  const wide = w >= 600;
  const stageW = wide ? Math.min(400, w * 0.44) : w;
  const bh = 48;
  const gap = 10;
  const by = h - bh - 1;
  const bw = (stageW - gap) / 2;
  const no: Box = [0, by, bw, bh];
  const yes: Box = [bw + gap, by, bw, bh];
  const stage: Box = [0, 0, wide ? stageW : w * 0.44, by - 10];
  const bars: Box = wide ? [stageW + 44, 0, w - stageW - 44, h] : [w * 0.44 + 10, 0, w * 0.56 - 10, by - 10];
  return { wide, no, yes, stage, bars };
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, no, yes, stage, bars } = layout(w, h);
  const [sx, sy, sw, sh] = stage;
  const cx = sx + sw / 2;
  const floor = sy + sh - 10;
  const size = Math.min(sh * 0.56, sw * 0.52);

  /* 舞台：一盞燈、一塊地板 */
  const light = ctx.createLinearGradient(0, 0, 0, floor);
  light.addColorStop(0, 'rgb(253 246 227 / 0.15)');
  light.addColorStop(1, 'rgb(253 246 227 / 0.05)');
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(cx - sw * 0.07, 0);
  ctx.lineTo(cx + sw * 0.07, 0);
  ctx.lineTo(cx + sw * 0.46, floor);
  ctx.lineTo(cx - sw * 0.46, floor);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0f4a57';
  ctx.beginPath();
  ctx.ellipse(cx, floor, sw * 0.46, Math.min(16, sh * 0.06), 0, 0, Math.PI * 2);
  ctx.fill();

  const k = v.acts[v.at] ?? 0;
  const act = v.waiting ? perform(k, 0) : perform(k, v.t);
  const got = v.reward && v.since < 0.8;
  const pose = { ...act.pose };
  if (v.waiting) Object.assign(pose, { look: 0.5, wings: 0.12 });
  if (got) {
    const hop = Math.sin(Math.min(1, v.since / 0.5) * Math.PI);
    Object.assign(pose, v.reward > 0 ? { eyes: 'happy', wings: 1.4 * hop, beak: v.since < 0.3 ? 1 : 0, turn: 0 } : { eyes: 'shut', wings: 0, squash: 0.45 * hop, look: -0.8 });
  }
  const blink = !got && v.waiting && v.clock % 2.6 < 0.12;
  if (blink) pose.eyes = 'shut';
  ctx.fillStyle = 'rgb(0 13 18 / 0.35)';
  ctx.beginPath();
  ctx.ellipse(cx + act.dx * size * 0.2, floor, size * (0.36 + act.dy * 0.2), size * 0.06, 0, 0, Math.PI * 2);
  ctx.fill();
  penguin(ctx, cx + act.dx * size, floor + act.dy * size, size, pose);

  /* 這回合做了什麼 */
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const many = v.acts.length > 1;
  const line = wide ? (many ? 26 : 34) : many ? 21 : 24;
  ctx.font = `900 ${wide ? (many ? 18 : 26) : many ? 15 : 20}px ${SANS}`;
  v.acts.forEach((a, i) => {
    const seen = i <= v.at || v.waiting;
    ctx.fillStyle = v.waiting || i === v.at ? INK.white : i < v.at ? INK.dim : INK.faint;
    ctx.fillText(seen ? TRICKS[a] : '…', 0, line * (i + 1) - (many ? 4 : 6));
  });

  /* 丟過來的魚，或一個叉 */
  ctx.textAlign = 'center';
  if (got) {
    const t = Math.min(1, v.since / 0.42);
    ctx.font = `800 ${wide ? 30 : 24}px ${MONO}`;
    ctx.globalAlpha = 1 - ease.inQuad(Math.min(1, v.since / 0.8));
    ctx.fillStyle = v.reward > 0 ? INK.green : INK.red;
    ctx.fillText(v.reward > 0 ? '+1' : '−1', cx + size * 0.62, floor - size * 0.9 - t * 22);
    ctx.globalAlpha = 1;
  }

  /* 按鈕 */
  for (const [box, text, r] of [[no, '不要這個', -1], [yes, '好！再來', 1]] as const) {
    const [x, y, bw, bh] = box;
    const on = v.hot === r || (v.reward === r && v.since < 0.18);
    const call = v.waiting && !on ? 0.5 + 0.5 * Math.sin(v.clock * 5) : 0;
    ctx.fillStyle = on ? INK.touch : INK.raise;
    ctx.fillRect(x, y, bw, bh);
    ctx.strokeStyle = INK.touch;
    ctx.lineWidth = 2 + call;
    ctx.strokeRect(x + 1, y + 1, bw - 2, bh - 2);
    ctx.fillStyle = on ? INK.well : INK.touch;
    ctx.font = `700 ${wide ? 18 : 16}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + bw / 2, y + bh / 2 + 1);
  }

  /* 策略：四條機率 */
  const [x0, y0, bw, bh] = bars;
  const row = bh / 4;
  const face = wide ? Math.min(62, row * 0.78) : 0;
  const left = x0 + (wide ? face + 16 : 0);
  const now = v.waiting ? v.acts : v.acts.slice(0, v.at + 1);
  v.p.forEach((p, i) => {
    const y = y0 + i * row;
    const on = now.includes(i);
    if (wide) {
      const mini = perform(i, [0.5, 0.11, 0.5, 0.54][i]);
      penguin(ctx, x0 + face / 2 + mini.dx * face * 0.5, y + row * 0.5 + face * 0.46 + mini.dy * face * 0.3, face * 0.86, mini.pose);
    }
    const full = x0 + bw - left - (wide ? 4 : 0);
    const thick = wide ? Math.min(26, row * 0.34) : 14;
    const ty = y + row * 0.5 + (wide ? 6 : 8);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = `${on ? 700 : 400} ${wide ? 17 : 14}px ${SANS}`;
    ctx.fillStyle = on ? INK.white : INK.dim;
    ctx.fillText(TRICKS[i], left, ty - 7);
    ctx.textAlign = 'right';
    ctx.font = `${on ? 800 : 400} ${wide ? 20 : 15}px ${MONO}`;
    ctx.fillText(p < 0.0995 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`, left + full, ty - 6);
    ctx.fillStyle = INK.raise;
    ctx.fillRect(left, ty, full, thick);
    ctx.fillStyle = on ? INK.orange : '#a5613f';
    ctx.fillRect(left, ty, Math.max(2, full * p), thick);
  });
}

const SECONDS = 1.15;

export default defineCell({
  ask: '獎勵由你發，它會變成什麼樣？',
  invite: '挑一個動作只誇它，其他都按「不要」，按個十幾下。',
  code: `
    opt = torch.optim.SGD([theta], lr=[[lr]])
    for t in range([[steps]]):  # 做幾個動作才問你
        a = dist.sample()    # 取樣動作
        log_probs.append(dist.log_prob(a))
    rewards.append([[yes|+1]])   # 好！再來
    rewards.append([[no|-1]])   # 不要這個
    loss = -(torch.stack(log_probs) * returns).sum()
    opt.zero_grad(); loss.backward(); opt.step()
  `,
  params: {
    lr: num(0.6, { values: [0.1, 0.2, 0.4, 0.6, 1, 2], label: '學習率', show: (v) => v.toFixed(1) }),
    steps: num(1, { min: 1, max: 4, label: '做幾個動作才給一次分數' }),
    yes: call({ label: '好，給 1 分' }),
    no: call({ label: '不要，扣 1 分' }),
  },
  height: 340,
  demo: [
    { set: 'yes', to: 1, hold: 1500 },
    { set: 'no', to: 1, hold: 1500 },
    { set: 'yes', to: 2, hold: 1200 },
  ],
  note: 'notebook 的策略是一個看狀態的小網路，跑完一整回合才更新一次。這裡沒有狀態，策略就是四個分數過 softmax，更新的算式是同一條；它用 Adam，這裡用最單純的 SGD，報酬也沒有標準化。你不按，就是 0 分，什麼都不會改。',
  leaves: '有你盯著，它學得很快。真的環境要是一直不給好臉色呢？',

  run(out) {
    let theta = [0, 0, 0, 0];
    const rng = createRng(out.thumb ? 3 : undefined);
    const view: View = { p: probs(theta), acts: [0], at: 0, t: 0, waiting: false, reward: 0, since: 9, hot: 0, clock: 0 };
    let idle = 0;
    let locked = 0;
    let book = diary();
    const stage = out.canvas({ height: (w) => (w < 600 ? [270, 330] : [300, 400]), label: '表演的企鵝和它的策略' }, (ctx, w, h) => draw(ctx, w, h, view));

    // 圖上那隻現在在做什麼：報讀器只聽得到這句，換一個動作就要換一句，不然會誇錯
    const describe = () => {
      const p = probs(theta);
      const acts = (view.waiting ? view.acts : [view.acts[view.at]]).map((a) => TRICKS[a]).join('、');
      stage.label = `企鵝${view.waiting ? `做完${acts}，等你給分` : `在表演${acts}`}。策略：${TRICKS.map((t, i) => `${t} ${Math.round(p[i] * 100)}%`).join('、')}`;
    };
    // 用鍵盤（或報讀器）按的人要先聽完它做了什麼，多等一下再換下一個
    const patience = () => (document.activeElement?.matches('.code :focus-visible') ? 8 : 1.8);

    const pull = () => {
      const p = probs(theta);
      view.acts = Array.from({ length: out.values.steps }, () => {
        let u = rng.next();
        const k = p.findIndex((q) => (u -= q) < 0);
        return k < 0 ? 3 : k;
      });
      Object.assign(view, { at: 0, t: 0, waiting: false });
      idle = 0;
      describe();
    };
    const forget = () => {
      theta = [0, 0, 0, 0];
      book = diary();
    };
    pull();
    undoDemo(out, forget); // 示範按的那幾下不算你的

    const judge = (r: 1 | -1) => {
      // 還沒做完的不算：只有已經做出來的動作拿得到分數
      const done = view.waiting ? view.acts : view.acts.slice(0, view.at + 1);
      const before = probs(theta);
      theta = reinforce(theta, done, r, out.values.lr);
      const after = probs(theta);
      Object.assign(view, { reward: r, since: 0 });
      locked = 0.55;
      if (r > 0) sound.chord(['C5', 'G5'], { strum: 0.05, gain: 0.06 });
      else sound.tone({ freq: 190, to: 130, type: 'triangle', release: 0.14, gain: 0.08 });

      out.say(remark(book, { done, reward: r, lr: out.values.lr, before, after }));
      describe();
    };

    out.loop((dt) => {
      view.clock += dt;
      view.since += dt;
      const goal = probs(theta);
      view.p = view.p.map((p, i) => (out.reduced ? goal[i] : damp(p, goal[i], 9, dt)));
      if (locked > 0) {
        locked -= dt;
        if (locked <= 0) pull();
        return;
      }
      if (view.waiting) {
        idle += dt;
        if (idle > patience()) pull(); // 沒人理它，自己再做一個
        return;
      }
      view.t += dt / SECONDS;
      if (view.t < 1) return;
      view.t = 0;
      if (view.at < view.acts.length - 1) view.at++;
      else view.waiting = true;
      describe();
    });

    const at = (p: { x: number; y: number }): 1 | -1 | 0 => {
      const { yes, no } = layout(stage.width, stage.height);
      const hit = ([x, y, w, h]: Box) => p.x >= x && p.x <= x + w && p.y >= y - 4 && p.y <= y + h + 6;
      return hit(yes) ? 1 : hit(no) ? -1 : 0;
    };
    stage.hover((p) => {
      view.hot = p ? at(p) : 0;
      stage.canvas.style.cursor = view.hot ? 'pointer' : '';
    });
    stage.tap((p) => {
      const r = at(p);
      if (r > 0) out.set('yes', out.values.yes + 1);
      if (r < 0) out.set('no', out.values.no + 1);
    });

    let last = { yes: 0, no: 0 };
    return (v, changed) => {
      if (v.yes < last.yes || v.no < last.no) {
        // 復原：分數全部收回來
        forget();
        out.say(null);
        pull();
      } else if (v.yes > last.yes) judge(1);
      else if (v.no > last.no) judge(-1);
      last = { yes: v.yes, no: v.no };
      if (changed.includes('steps')) pull();
    };
  },
});
