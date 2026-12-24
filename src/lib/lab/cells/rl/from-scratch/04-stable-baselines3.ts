import { damp } from '@/lib/kit';
import { createRng } from '@/lib/kit/rng';
import { resetPole, stepPole, type Pole } from '@/lib/lab/cartpole';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { axes, MONO, SANS, type Box, type Ctx } from '@/lib/lab/plot';
import { loadNets, type PoleNet } from '@/lib/lab/rl/nets';
import { undoDemo } from '@/lib/lab/rl/play';
import { between, carAt, drawPole, REACH, toppled } from '@/lib/lab/rl/pole';

/** 存檔的步數。PPO 一次收 2,048 步，所以寫 30_000 其實會練到 30,720 */
export const STOPS = [0, 2000, 4000, 8000, 12000, 16000, 20000, 30000, 40000, 50000, 60000];
export type Algo = 'PPO' | 'DQN';
export const ALGOS: Algo[] = ['PPO', 'DQN'];
/** 每個存檔玩 200 回合，平均撐幾步。rl.sim.test.ts 重算過 */
export const SCORES: Record<Algo, number[]> = {
  PPO: [9, 148, 372, 373, 437, 472, 500, 500, 500, 500, 500],
  DQN: [9, 9, 10, 9, 10, 9, 10, 97, 224, 216, 234],
};
const FULL = 500;
const CREW = 20;
/** 排成兩排，或三排交錯；哪一種能把企鵝畫得比較大就用哪一種 */
const ROWS = [[10, 10], [7, 6, 7]];
const HUE: Record<Algo, string> = { PPO: INK.orange, DQN: INK.blue };

export interface Mate {
  last: Pole;
  next: Pole;
  state: Pole;
  steps: number;
  fell: number;
  push: -1 | 1;
  turn: number;
}

export interface View {
  algo: Algo;
  at: number;
  crew: Mate[];
  steps: number;
}

/** 每隻車子離自己的位子最多幾公尺；兩個位子至少、至多隔幾公尺 */
const ROAM = 0.25;
const GAP = [0.86, 1.2];

/** 二十個位子：u 是一公尺幾 px。靠邊的那隻往外倒，桿子也要放得下 */
export function seats(w: number, h: number) {
  const wide = w >= 720;
  const fw = w - (wide ? 268 : 0);
  const top = wide ? 0 : 56;
  const edge = ROAM + REACH;
  const [u, rows] = ROWS.map((r) => [Math.min(fw / ((r[0] - 1) * GAP[0] + 2 * edge), (h - top) / (r.length * 1.66)), r] as const).reduce((a, b) => (b[0] > a[0] ? b : a));
  const gap = Math.min(GAP[1] * u, (fw - 2 * edge * u) / (rows[0] - 1));
  const back = top + u * 1.68;
  const front = h - 5;
  const spots = rows.flatMap((n, r) =>
    Array.from({ length: n }, (_, c) => ({ x: fw / 2 + (c - (n - 1) / 2) * gap, y: back + ((front - back) * r) / (rows.length - 1) })),
  );
  return { wide, fw, u, spots };
}
/** 坐在 spot 的那隻，車子中間畫在哪裡 */
export const seatAt = (spot: { x: number }, x: number, u: number) => spot.x + carAt(x, u, (ROAM + REACH) * u, 0.18);

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const small = w < 480;
  const { wide, fw, u, spots } = seats(w, h);
  const up = v.crew.filter((m) => m.fell < 0 || m.steps >= FULL).length;

  ctx.fillStyle = INK.line;
  for (const y of new Set(spots.map((s) => s.y))) ctx.fillRect(0, y, fw, 2);
  v.crew.forEach((m, i) => {
    const done = m.steps >= FULL;
    const down = m.fell >= 0 && !done;
    const angle = down ? toppled(m.state[2], m.fell) : m.state[2];
    drawPole(ctx, [m.state[0], m.state[1], angle, m.state[3]], {
      cx: seatAt(spots[i], m.state[0], u) - m.state[0] * u,
      floor: spots[i].y,
      u,
      bare: true,
      cart: down ? INK.faint : INK.dim,
      pole: down ? INK.red : HUE[v.algo],
      pose: { turn: down ? 0 : m.turn, wings: down ? 0.15 : done ? 1.5 : [0.9 - angle * 3, 0.9 + angle * 3], eyes: down ? 'dizzy' : done ? 'happy' : 'open', look: 0.6 },
    });
  });

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const score = SCORES[v.algo][v.at];
  if (!wide) {
    ctx.fillStyle = up ? INK.white : INK.red;
    ctx.font = `800 ${small ? 26 : 34}px ${MONO}`;
    const big = String(up);
    ctx.fillText(big, 0, small ? 24 : 32);
    const at = ctx.measureText(big).width + 7;
    ctx.fillStyle = INK.dim;
    ctx.font = `14px ${SANS}`;
    ctx.fillText('隻還站著', at, small ? 23 : 30);
    ctx.textAlign = 'right';
    ctx.fillText(`${v.algo} 平均撐 ${score} 步`, w, small ? 23 : 30);
    // 長條：這個存檔的平均分數
    const y = small ? 34 : 42;
    ctx.fillStyle = INK.raise;
    ctx.fillRect(0, y, w, 6);
    ctx.fillStyle = HUE[v.algo];
    ctx.fillRect(0, y, (w * score) / FULL, 6);
    return;
  }

  const x = fw + 30;
  ctx.fillStyle = up ? INK.white : INK.red;
  ctx.font = `800 56px ${MONO}`;
  ctx.fillText(String(up), x, 48);
  const at = ctx.measureText(String(up)).width + 10;
  ctx.font = `16px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText(`隻還站著，第 ${v.steps} 步`, x + at, 46);
  const box: Box = [x - 6, 78, w - x - 2, h - 78];
  const ax = axes(ctx, {
    box,
    x: [0, 60000],
    y: [0, 530],
    yticks: [0, 250, 500],
    xticks: [0, 30000, 60000],
    xformat: (n) => (n ? `${n / 1000}k` : '0'),
    xlabel: 'total_timesteps',
  });
  for (const a of [...ALGOS].sort((p) => (p === v.algo ? 1 : -1))) {
    const on = a === v.algo;
    ax.line(STOPS, SCORES[a], { color: on ? HUE[a] : INK.faint, width: on ? 3 : 2 });
  }
  ax.vline(STOPS[v.at], { color: INK.dim, dash: [3, 4] });
  ax.scatter([STOPS[v.at]], [score], { color: HUE[v.algo], r: 6 });
}

export default defineCell({
  ask: '只換一個名字，結果會一樣嗎？',
  invite: '把 `PPO` 點成 DQN，其他一個字都不改。',
  code: `
    env = gym.make("CartPole-v1")
    model = [[algo]]("MlpPolicy", env, verbose=0)
    model.learn(total_timesteps=[[total]])
    for _ in range(20):  # 二十隻一起上場
        while not done:
            action, _ = model.predict(obs, deterministic=True)
            obs, r, terminated, truncated, _ = env.step(int(action))
  `,
  params: {
    algo: pick('PPO', ALGOS, { label: '用哪個演算法' }),
    total: num(30000, { values: STOPS, label: '總共練幾步', show: (v) => (v ? `${v / 1000}_000` : '0') }),
  },
  height: 340,
  demo: [{ set: 'algo', to: 'DQN', hold: 3200 }],
  note: '兩份網路是用 stable-baselines3 的預設值實際練出來的，在 11 個時間點各存一份，這裡直接拿來玩。平均步數是每份玩 200 回合算的。兩個演算法各練過三個種子：PPO 三次都在三萬步滿分，DQN 放上來的是三次裡最好的那次。PPO 一次收 2,048 步，所以 30_000 其實練到 30,720。',
  leaves: 'PPO 是「策略梯度」這一家的。它到底改了什麼，才學得這麼快？',

  run(out) {
    const rng = createRng(3);
    const mate = (): Mate => {
      const state = resetPole(rng);
      return { last: state, next: state, state, steps: 0, fell: -1, push: 1, turn: 0 };
    };
    const view: View = { algo: 'PPO', at: STOPS.indexOf(30000), crew: Array.from({ length: CREW }, mate), steps: 0 };
    const nets: Partial<Record<Algo, PoleNet[]>> = {};
    let owed = 0;
    let rest = 0;
    const stage = out.canvas({ height: (w) => (w < 480 ? [260, 340] : [280, 400]), label: '二十隻企鵝' }, (ctx, w, h) => draw(ctx, w, h, view));

    undoDemo(out, () => out.set('algo', 'PPO'));

    const reset = () => {
      view.crew = view.crew.map(mate);
      view.steps = 0;
      owed = -0.4 * 50;
      rest = 0;
    };

    out.loop((dt) => {
      const net = nets[view.algo]?.[view.at];
      if (!net) return;
      const alive = view.crew.filter((m) => m.fell < 0);
      for (const m of view.crew) if (m.fell >= 0) m.fell += dt;
      if (!alive.length) {
        rest += dt;
        if (rest > 1.6) reset();
        return;
      }
      owed += dt * (out.reduced ? 25 : 50 * Math.min(4, 1 + Math.max(0, view.steps - 60) / 60));
      while (owed >= 1) {
        owed--;
        view.steps++;
        for (const m of alive) {
          if (m.fell >= 0) continue;
          const a = net.act(m.next);
          const r = stepPole(m.next, a);
          m.last = m.next;
          m.next = r.state;
          m.push = a ? 1 : -1;
          if (++m.steps >= FULL || r.over) m.fell = 0;
        }
      }
      for (const m of view.crew) {
        m.state = between(m.last, m.next, m.fell >= 0 ? 1 : Math.max(0, Math.min(1, owed)));
        m.turn = damp(m.turn, m.push * 0.75, 5, dt);
      }
    });

    return async ({ algo, total }, changed) => {
      view.algo = algo;
      view.at = STOPS.indexOf(total);
      const score = SCORES[algo][view.at];
      const other = SCORES[algo === 'PPO' ? 'DQN' : 'PPO'][view.at];
      stage.label = `${algo} 練 ${total} 步之後，二十隻企鵝平均撐 ${score} 步`;
      if (changed.length) reset();
      const steps = total.toLocaleString('en-US');
      if (!total) out.say('還沒練，網路的權重是亂數。');
      else if (algo === 'DQN' && score < 30) out.say(`同樣 ${steps} 步，DQN 平均只撐 ${score} 步，PPO 是 ${other}。名字一換差這麼多。`);
      else if (algo === 'DQN') out.say(`DQN 平均 ${score} 步，PPO 早就 ${other} 了。它在這題學得慢。`);
      else out.say(score === FULL ? `PPO 練 ${steps} 步，平均 ${score} 步，每一隻都滿分。` : `PPO 練 ${steps} 步，平均 ${score} 步，還撐不滿。`);
      if (!nets[algo]) {
        const got = await (algo === 'PPO' ? loadNets('/lab/data/rl-ppo.bin', 'tanh', out.signal) : loadNets('/lab/data/rl-sb3-dqn.bin', 'relu', out.signal));
        if (got) nets[algo] = got;
        else if (!out.signal.aborted) out.say('網路檔沒有下載成功，重新整理再試一次。');
      }
    };
  },
});
