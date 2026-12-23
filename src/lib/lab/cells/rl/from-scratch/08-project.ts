import { clamp, damp, sound } from '@/lib/kit';
import { createRng } from '@/lib/kit/rng';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num } from '@/lib/lab/live/params';
import { axes, MONO, SANS, type Box, type Ctx } from '@/lib/lab/plot';
import { act, policyFor, type Eyes } from '@/lib/lab/rl/catch';
import { drawCourt, Match } from '@/lib/lab/rl/court';
import { steer } from '@/lib/lab/rl/play';
import { Trainee } from '@/lib/lab/rl/trainee';

const ALL: Eyes = { paddle: true, x: true, y: true };
/** 你的成績算最近這幾顆 */
const RECENT = 12;
/** 每秒練幾步。跟 SB3 在一般電腦上的速度差不多 */
const PACE = 1500;

export interface View {
  you: Match;
  it: Match;
  mine: boolean;
  /** 每 2048 步量一次：它長期接得到幾成 */
  curve: number[];
  /** 量的當下你的成績；還沒玩是 null */
  yours: (number | null)[];
  steps: number;
  total: number;
  turns: [number, number];
  /** 超過你的那一點 */
  passed: number | null;
}

export const hitRate = (got: boolean[], recent = RECENT) => {
  const last = got.slice(-recent);
  return last.length ? last.filter(Boolean).length / last.length : 0;
};

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 720;
  const chart: Box = wide ? [w * 0.66 + 10, 0, w * 0.34 - 14, h] : [0, h - 92, w - 4, 92];
  const field = wide ? w * 0.63 : w;
  const cw = (field - (wide ? 22 : 14)) / 2;
  const top = 34;
  const ch = (wide ? h : h - 104) - top;
  const boxes: Box[] = [
    [0, top, cw, ch],
    [field - cw, top, cw, ch],
  ];
  const hue = v.mine ? INK.touch : INK.dim;
  [v.you, v.it].forEach((m, i) => {
    const [x] = boxes[i];
    const color = i ? INK.orange : hue;
    drawCourt(ctx, boxes[i], m, { basket: color, turn: v.turns[i], pose: !i && !v.mine ? { eyes: 'covered' } : undefined });
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    ctx.font = `700 ${wide ? 18 : 15}px ${SANS}`;
    ctx.fillText(i ? '它' : v.mine ? '你' : '亂按', x, 22);
    ctx.textAlign = 'right';
    ctx.font = `800 ${wide ? 26 : 19}px ${MONO}`;
    ctx.fillText(`${m.got.filter(Boolean).length}/${m.got.length}`, x + cw, 23);
  });

  /* 它的學習曲線，和你那條線 */
  const [bx, by, bw, bh] = chart;
  const max = Math.max(v.total, 2048);
  const ax = axes(ctx, {
    box: [bx, by + (wide ? 30 : 4), bw, bh - (wide ? 30 : 4)],
    x: [0, max],
    y: [0, 1.06],
    yticks: wide ? [0, 0.5, 1] : [0, 1],
    yformat: (y) => `${y * 100}%`,
    xticks: [0, max / 2, max],
    xformat: (x) => (x ? `${x / 1000}k` : '0'),
    xlabel: wide ? 'total_timesteps' : undefined,
  });
  if (wide) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `15px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('接得到幾成', bx, 21);
    ctx.textAlign = 'right';
    ctx.font = `15px ${MONO}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(`${v.steps.toLocaleString('en-US')} 步`, w, 21);
  }
  const xs = v.curve.map((_, i) => Math.min(max, i * 2048));
  const mine = v.yours.map((y, i) => [xs[i], y] as const).filter((p): p is [number, number] => p[1] !== null);
  if (mine.length) {
    ax.line(mine.map((p) => p[0]), mine.map((p) => p[1]), { color: hue, width: 2.5 });
    ax.scatter([mine.at(-1)![0]], [mine.at(-1)![1]], { color: hue, r: 4 });
  }
  ax.line(xs, v.curve, { color: INK.orange, width: 3 });
  ax.scatter([xs.at(-1)!], [v.curve.at(-1)!], { color: INK.orange, r: 5 });
  if (v.passed !== null) {
    const x = Math.min(max, v.passed * 2048);
    ax.vline(x, { color: INK.white, dash: [3, 4] });
  }
}

export default defineCell({
  ask: '它從亂按開始練，多久贏過你？',
  invite: '按左右鍵接水果，或按住圖的左半邊、右半邊。它正在練。',
  code: `
    env = CatchEnv(grid_size=[[grid]])
    model = PPO("MlpPolicy", env, verbose=0)
    [[go|model.learn]](total_timesteps=[[total]])
    while not done:
        action, _ = model.predict(obs, deterministic=True)
        obs, r, term, trunc, _ = env.step(int(action))
  `,
  params: {
    grid: num(5, { values: [3, 5, 7], label: '場地幾格寬、幾格高' }),
    go: call({ label: '從零開始重新訓練' }),
    total: num(40000, { values: [4000, 10000, 20000, 40000, 80000], label: '總共練幾步', show: (v) => v.toLocaleString('en-US').replace(',', '_') }),
  },
  height: 330,
  demo: [],
  note: '右邊的企鵝是真的在你的瀏覽器裡從零訓練，演算法是 PPO，步驟照 stable-baselines3；為了跑得動，網路從 64 個神經元縮成 16 個，學習率從 0.0003 調成 0.001。每 2,048 步更新一次，曲線是更新後的精確成績。兩邊的水果一模一樣。',
  leaves: '八堂課走完了。同一套做法換一個大一點的遊戲，就是遊戲區那些 AI。',

  run(out) {
    let seed = 1;
    const make = (grid: number) => ({ you: new Match(grid, createRng(100 + seed)), it: new Match(grid, createRng(100 + seed)) });
    const view: View = { ...make(5), mine: false, curve: [0], yours: [null], steps: 0, total: 40000, turns: [0, 0], passed: null };
    const dice = createRng(9);
    const perfect = policyFor(ALL);
    let pupil = new Trainee(5, seed);
    let clock = 0;
    let quiet = 0;
    let tapped: number | null = null;
    let budget = 0;
    let joining = false;
    let first = true;

    const restart = (grid = out.values.grid) => {
      seed++;
      pupil = new Trainee(grid, seed);
      Object.assign(view, make(grid), { curve: [pupil.rate()], yours: [view.mine ? null : 1 / grid], steps: 0, passed: null });
      budget = 0;
      clock = -0.5;
    };
    const stage = out.canvas({ height: (w) => (w < 480 ? [300, 340] : [300, 400]), label: '接水果對決' }, (ctx, w, h) => draw(ctx, w, h, view));
    const hand = steer(
      out,
      stage,
      () => {
        quiet = 0;
        if (view.mine) return;
        view.mine = joining = true;
        out.set('go', out.values.go + 1); // 你一上場，它也從零開始練
      },
      { press: (dir) => (tapped = dir + 1) },
    );
    if (out.thumb) {
      view.curve = [0.2, 0.2, 0.31, 0.42, 0.6, 0.72, 0.9, 1];
      view.yours = view.curve.map(() => 0.2);
      view.steps = 14336;
      view.you.got = [false, true, false, false, false];
      view.it.got = [true, true, true, true, true];
    } else restart(5);

    const report = () => {
      const k = view.curve.length - 1;
      const own = view.mine ? hitRate(view.you.got) : 1 / view.you.grid;
      view.yours[k] = view.mine && view.you.got.length < 3 ? null : own;
      const it = view.curve[k];
      const pct = Math.round(it * 100);
      if (view.passed === null && it > own && (view.mine ? view.you.got.length >= 6 : it > 0.5)) {
        view.passed = k;
        if (view.mine) {
          sound.chord(['C5', 'G4'], { strum: 0.12, gain: 0.07 });
          out.say(`練了 ${view.steps.toLocaleString('en-US')} 步，它超過你了。沒有人教過它怎麼接。`);
        }
      } else if (view.passed !== null && it < own - 0.05) view.passed = null;
      stage.label = `接水果對決。它練了 ${view.steps} 步，接得到 ${pct}%；${view.mine ? '你' : '亂按的那隻'}最近接到 ${Math.round(own * 100)}%`;
    };

    out.loop((dt) => {
      /* 訓練：每一格只借幾毫秒，畫面才不會卡 */
      if (!out.thumb && view.steps < view.total) {
        budget = Math.min(budget + dt * PACE, 6000);
        const end = performance.now() + 5;
        while (budget >= 2048 && performance.now() < end) {
          if (!pupil.work()) continue;
          budget -= 2048;
          view.steps = Math.min(view.total, pupil.steps);
          view.curve.push(pupil.rate());
          view.yours.push(null);
          report();
          if (view.steps >= view.total) {
            const it = Math.round(view.curve.at(-1)! * 100);
            if (view.mine) out.say(`練完了。它接得到 ${it}%，你最近 ${RECENT} 顆接到 ${Math.round(hitRate(view.you.got) * 100)}%。`);
            else out.say(`練完 ${view.total.toLocaleString('en-US')} 步，它接得到 ${it}%。換你試試？`);
            break;
          }
        }
      }

      /* 兩邊一起走，水果才會同步 */
      const { you, it, mine } = view;
      const span = out.reduced ? 0.01 : mine ? 0.2 : 0.14;
      for (const m of [you, it]) m.tick(dt, span);
      view.turns = view.turns.map((t, i) => damp(t, clamp([you, it][i].lean, -1, 1) * 0.8, 12, dt)) as [number, number];
      if (mine) {
        quiet = hand.dir ? 0 : quiet + dt;
        if (quiet > 14) {
          // 你走開了，換回亂按的那隻，成績重新算
          view.mine = false;
          you.got = [];
          it.got = [];
          view.yours = view.yours.map(() => null);
        }
      }
      clock += dt;
      if (you.landed || it.landed) {
        if (you.landed && you.since === 0 && mine) {
          if (you.landed > 0) sound.tone({ freq: 660, to: 880, release: 0.07, gain: 0.05 });
          else sound.thud({ freq: 80, gain: 0.5 });
        }
        if (you.since > (mine ? 0.34 : 0.3)) {
          you.next();
          it.next();
          clock = 0;
        }
        return;
      }
      if (!you.still || clock < (mine ? 0.36 : 0.18)) return;
      clock = 0;
      const a = mine ? (hand.dir ? hand.dir + 1 : (tapped ?? 1)) : dice.int(0, 2);
      tapped = null;
      const b = out.thumb ? act(perfect, ALL, it.g) : pupil.best(it.g);
      you.step(a);
      it.step(b);
    });

    return ({ grid, total }, changed) => {
      view.total = total;
      if (first) {
        first = false; // 剛打開：上面已經開始練了
      } else if (changed.includes('go') || changed.includes('grid')) {
        if (!out.values.go) view.mine = false;
        restart(grid);
        if (changed.includes('grid')) out.say(grid === 7 ? '七格寬，水果要六步才落地，獎勵更久才來一次，它要練更久。' : null);
        else if (joining) out.say('換你。它也從零開始練，現在只會亂跑。');
        else out.say(out.values.go ? '忘光了，從亂跑重新開始。每次學的路都不太一樣。' : null);
        joining = false;
      } else if (changed.includes('total')) {
        if (total < view.steps) restart(grid);
        out.say(total <= 4000 ? '四千步只更新兩次，它才剛抓到一點方向。' : null);
      }
    };
  },
});
