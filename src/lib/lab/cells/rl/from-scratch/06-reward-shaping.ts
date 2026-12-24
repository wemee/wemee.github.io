import { damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { drive, GOAL, height, LEFT, LIMIT, RIGHT, shaping, stepCar, unfold, type Car, type Policy, type Reward } from '@/lib/lab/rl/hill';
import { penguin, type Pose } from '@/lib/lab/rl/penguin';
import { PLANS } from '@/lib/lab/rl/plans';
import { steer } from '@/lib/lab/rl/play';

export const BONUS = [0, 0.5, 1, 1.5, 2, 3, 5, 10, 20];

/**
 * 這種獎勵底下的最佳策略。只看「比上一步近多少」時，乘幾倍都不會改變最佳策略（Ng 等人 1999），
 * 所以那一邊全部用沒有中途獎勵的那份；hill.sim.test.ts 重算過。
 */
export const policyFor = ({ bonus, diff }: Reward): Policy => unfold(PLANS[diff ? 0 : bonus]);

/** 兩種走法各拿幾分：爬到旗子，和爬到旗子前面就停住。它會挑哪一種，看 own */
export function compare(reward: Reward) {
  const own = drive(policyFor(reward), reward);
  const climb = own.reached ? own : drive(unfold(PLANS[0]), reward);
  const stay = own.reached ? drive(unfold(PLANS[2]), reward) : own;
  return { own, climb, stay };
}

export interface View {
  car: Car;
  steps: number;
  score: number;
  /** 兩種走法整回合的總分 */
  climb: number;
  stay: number;
  reached: boolean;
  /** 踩哪邊 */
  gas: -1 | 0 | 1;
  mine: boolean;
  /** 還沒結束是 -1 */
  ended: number;
  coins: { x: number; y: number; age: number; value: number }[];
  t: number;
  pose: Pose;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 720;
  const small = w < 480;
  const hillW = wide ? w - 270 : w;
  const top = wide ? 6 : 46;
  const size = small ? 42 : 62;
  const px = (p: number) => ((p - LEFT) / (RIGHT - LEFT)) * hillW;
  const low = h - 16;
  const high = top + size * 1.72;
  const py = (p: number) => low - ((height(p) - 0.1) / 0.9) * (low - high);

  /* 山 */
  const ground = () => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i <= 90; i++) {
      const p = LEFT + (i / 90) * (RIGHT - LEFT);
      ctx.lineTo(px(p), py(p));
    }
    ctx.lineTo(hillW, h);
    ctx.closePath();
  };
  ground();
  ctx.fillStyle = '#0a4450';
  ctx.fill();
  // 等高的條紋，越高越亮
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#0e5260';
  for (let k = 0; k < 9; k += 2) ctx.fillRect(0, high + ((low - high) * k) / 9, hillW, (low - high) / 9);
  ctx.restore();
  ctx.beginPath();
  for (let i = 0; i <= 90; i++) {
    const p = LEFT + (i / 90) * (RIGHT - LEFT);
    ctx.lineTo(px(p), py(p));
  }
  ctx.strokeStyle = INK.cyan;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();

  /* 旗子 */
  const fx = px(GOAL);
  const fy = py(GOAL);
  const tall = size * 1.45;
  ctx.fillStyle = INK.white;
  ctx.fillRect(fx - 1.5, fy - tall, 3, tall);
  ctx.fillStyle = v.reached ? INK.green : INK.red;
  const wave = Math.sin(v.t * 5) * 2.5;
  ctx.beginPath();
  const cloth = Math.min(size * 0.62, w - fx - 3); // 手機上旗子右邊很窄
  ctx.moveTo(fx + 1.5, fy - tall);
  ctx.quadraticCurveTo(fx + cloth / 2, fy - tall + wave, fx + cloth, fy - tall + size * 0.2);
  ctx.quadraticCurveTo(fx + cloth / 2, fy - tall + size * 0.3 - wave, fx + 1.5, fy - tall + size * 0.42);
  ctx.fill();

  /* 車 */
  // 越靠近旗子，畫的位置越往後讓：position 指的是車頭，停在旗子前面才看得出來是停在前面
  const half = ((size * 0.5) / hillW) * (RIGHT - LEFT);
  const p = v.car[0] - half * Math.max(0, Math.min(1, v.car[0] / GOAL));
  const e = 0.012;
  const slope = Math.atan2(py(p + e) - py(p - e), px(p + e) - px(p - e));
  ctx.save();
  ctx.translate(px(p), py(p) - 1.5);
  ctx.rotate(slope);
  const r = size * 0.15;
  // 引擎往哪邊出力
  if (v.gas) {
    ctx.fillStyle = v.mine ? INK.touch : INK.orange;
    for (let k = 0; k < 3; k++) {
      const q = (v.t * 5 + k / 3) % 1;
      ctx.globalAlpha = 1 - q;
      ctx.beginPath();
      ctx.arc(-v.gas * size * (0.5 + q * 0.5), -r * 1.4 - q * 3, 2 + q * size * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  penguin(ctx, 0, -r * 1.5, size * 0.95, v.pose);
  ctx.fillStyle = v.mine ? INK.touch : INK.dim;
  ctx.beginPath();
  ctx.roundRect(-size * 0.46, -r * 2.7, size * 0.92, r * 1.9, r * 0.6);
  ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#04222b';
    ctx.beginPath();
    ctx.arc(side * size * 0.27, -r, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK.dim;
    ctx.beginPath();
    ctx.arc(side * size * 0.27, -r, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  /* 每一步拿到的分數飄上來 */
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of v.coins) {
    const k = c.age / 0.9;
    ctx.globalAlpha = Math.max(0, 1 - k * k);
    ctx.fillStyle = c.value > 0 ? INK.green : INK.red;
    ctx.font = `800 ${small ? 13 : 15}px ${MONO}`;
    ctx.fillText(`${c.value > 0 ? '+' : '−'}${Math.abs(c.value).toFixed(1)}`, Math.max(20, px(c.x) - size * (1.3 + k * 0.4)), py(c.x) - size * (0.5 + k * 0.95));
  }
  ctx.globalAlpha = 1;

  /* 兩種走法的總分 */
  const most = Math.max(110, Math.abs(v.climb), Math.abs(v.stay));
  const rows = [
    { name: '爬到旗子', value: v.climb, on: v.climb >= v.stay },
    { name: '停在旗子前面', value: v.stay, on: v.stay > v.climb },
  ];
  const num = (n: number) => `${n <= -0.5 ? '−' : ''}${Math.abs(Math.round(n))}`;
  const [x, bw, thick] = wide ? [hillW + 34, w - hillW - 34, 22] : [106, w - 106 - 50, 14];
  const zero = x + bw * 0.5;
  rows.forEach((row, i) => {
    const y = wide ? 54 + i * 84 : 15 + i * 23;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = row.on ? INK.white : INK.dim;
    ctx.font = `${row.on ? 700 : 400} ${wide ? 17 : 14}px ${SANS}`;
    ctx.fillText(row.name, wide ? x : 0, y);
    ctx.textAlign = 'right';
    ctx.font = `${row.on ? 800 : 400} ${wide ? 24 : 15}px ${MONO}`;
    ctx.fillText(num(row.value), w, y);
    const by = wide ? y + 12 : y - 12;
    ctx.fillStyle = INK.raise;
    ctx.fillRect(x, by, bw, thick);
    const len = Math.max(-1, Math.min(1, row.value / most)) * bw * 0.5;
    ctx.fillStyle = row.on ? INK.orange : INK.faint;
    ctx.fillRect(Math.min(zero, zero + len), by, Math.abs(len), thick);
    ctx.fillStyle = INK.white;
    ctx.fillRect(zero - 0.5, by - 3, 1, thick + 6);
  });
  ctx.textAlign = 'left';
  const status = v.reached ? `${v.steps} 步，到了` : v.steps >= LIMIT ? `${LIMIT} 步，時間到` : `第 ${v.steps} 步`;
  if (!wide) {
    ctx.fillStyle = v.reached ? INK.green : INK.dim;
    ctx.font = `13px ${MONO}`;
    ctx.fillText(`${status}　${num(v.score)} 分`, 0, 66);
    return;
  }
  ctx.font = `15px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText('一回合總共拿到', x, 18);
  if (v.reached) ctx.fillStyle = INK.green;
  ctx.fillText(status, x, 226);
  ctx.fillStyle = INK.white;
  ctx.font = `800 42px ${MONO}`;
  ctx.fillText(num(v.score), x, 270);
  const at = ctx.measureText(num(v.score)).width + 10;
  ctx.font = `15px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText('分', x + at, 270);
}

export default defineCell({
  ask: '獎勵多給一點，它會更努力嗎？',
  invite: '把 `1.0` 拖到 1.5 以上，看它到了旗子前面怎麼做。',
  code: `
    def step(self, action):  # gym.Wrapper 裡的
        before = self.unwrapped.state[0]
        obs, reward, terminated, truncated, info = self.env.step(action)
        position, velocity = obs
        shaping = [[bonus]] * ([[how]])
        return obs, reward + shaping, terminated, truncated, info
  `,
  params: {
    bonus: num(1, { values: BONUS, label: '中途獎勵乘幾倍', show: (v) => v.toFixed(1) }),
    how: pick('near', ['near', 'diff'], {
      label: '中途獎勵怎麼算',
      show: (o) => (o === 'near' ? 'position + 0.5' : 'gamma * position - before'),
    }),
  },
  height: 340,
  demo: [{ set: 'bonus', to: 2, ms: 900, hold: 5200 }],
  note: '山和車照 gymnasium 的 MountainCar-v0。企鵝開的是每種獎勵底下的最佳策略，用價值迭代先算好（折扣 0.99），所以沒有學不會的問題：它就是故意不進去。右邊的總分是 200 步裡實際加起來的。',
  leaves: '改別人的環境改夠了。要是你想教它玩你自己做的遊戲呢？',

  run(out) {
    const view: View = { car: [-0.5, 0], steps: 0, score: 0, climb: 0, stay: 0, reached: false, gas: 0, mine: false, ended: -1, coins: [], t: 0, pose: {} };
    let reward: Reward = { bonus: 1, diff: false };
    let policy = policyFor(reward);
    let next: Car = view.car;
    let last: Car = view.car;
    let owed = 0;
    let turn = 0;
    let quiet = 0;
    const stage = out.canvas({ height: [270, 400], label: '山谷裡的企鵝' }, (ctx, w, h) => draw(ctx, w, h, view));
    const hand = steer(out, stage, () => {
      quiet = 0;
      if (view.mine) return;
      view.mine = true;
      reset();
      out.say('換你開。引擎推不上去，要先往左退，再衝過來。');
    });

    const reset = () => {
      last = next = view.car = [-0.5, 0];
      Object.assign(view, { steps: 0, score: 0, reached: false, ended: -1, gas: 0, coins: [] });
      owed = 0;
    };
    const verdict = () => {
      const { own, climb, stay } = compare(reward);
      if (reward.diff) {
        return reward.bonus >= 1.5
          ? `只給「進步」的分，乘 ${reward.bonus} 倍也一樣 ${own.steps} 步登頂：待在原地沒有分。`
          : '只給「比上一步近」的分。把倍數拉高，看它還會不會停下來。';
      }
      if (!own.reached) return `停在旗子前拿 ${Math.round(stay.score)} 分，走進去只有 ${Math.round(climb.score)}。它一點都沒錯。`;
      return reward.bonus ? `${own.steps} 步爬到旗子。獎勵多一點，它還是會進去。再往上拖。` : null;
    };

    out.loop((dt) => {
      view.t += dt;
      view.coins.forEach((c) => (c.age += dt));
      view.coins = view.coins.filter((c) => c.age < 0.9);
      if (view.ended >= 0) {
        view.ended += dt;
        const hop = view.reached ? Math.abs(Math.sin(view.ended * 9)) : 0;
        view.pose = view.reached ? { eyes: 'happy', wings: 0.8 + hop * 0.8 } : { turn: 0, eyes: 'open', look: 0.3 };
        if (view.ended > (view.mine ? 1.6 : 1.3)) reset();
        return;
      }
      if (view.mine) {
        quiet = hand.dir ? 0 : quiet + dt;
        if (quiet > 6) {
          view.mine = false; // 你走開了，換回它開
          out.say(verdict());
          reset();
        }
      }
      owed += dt * (out.reduced ? 30 : view.mine ? 45 : 50);
      while (owed >= 1 && view.ended < 0) {
        owed--;
        const a = view.mine ? hand.dir + 1 : policy(next);
        const r = stepCar(next, a);
        const got = -1 + shaping(next[0], r.state[0], reward);
        last = next;
        next = r.state;
        view.gas = (a - 1) as -1 | 0 | 1;
        view.score += got;
        view.steps++;
        if (view.steps % 20 === 0) view.coins.push({ x: next[0], y: 0, age: 0, value: got });
        if (r.over || view.steps >= LIMIT) {
          view.reached = r.over;
          view.ended = 0;
          if (view.mine) {
            if (r.over) sound.chord(['C5', 'E5', 'G5'], { strum: 0.06, gain: 0.07 });
            else sound.thud({ freq: 90 });
            out.say(r.over ? `你 ${view.steps} 步就上去了。算過的最佳開法是 ${drive(unfold(PLANS[0]), reward).steps} 步。` : '200 步到了，還沒上去。先往左邊退高一點再衝。');
          }
        }
      }
      const k = Math.max(0, Math.min(1, view.ended >= 0 ? 1 : owed));
      view.car = [last[0] + (next[0] - last[0]) * k, next[1]];
      // 停在門口的時候轉過來看你
      const loiter = !view.mine && !reward.diff && view.steps > 95 && Math.abs(next[1]) < 0.004 && next[0] > 0.4;
      turn = damp(turn, loiter ? 0 : Math.max(-1, Math.min(1, next[1] * 60)) * 0.9, 8, dt);
      view.pose = loiter ? { turn, eyes: view.t % 2 < 1.3 ? 'happy' : 'open', wings: [0.1, 1 + 0.4 * Math.sin(view.t * 9)] } : { turn, look: 0.4, wings: 0.3 + Math.abs(next[1]) * 10, eyes: Math.abs(next[1]) > 0.045 ? 'wide' : 'open' };
    });

    return ({ bonus, how }) => {
      reward = { bonus, diff: how === 'diff' };
      policy = policyFor(reward);
      const { own, climb, stay } = compare(reward);
      Object.assign(view, { climb: climb.score, stay: stay.score, mine: false });
      stage.label = `中途獎勵 ${bonus} 倍，企鵝${own.reached ? `${own.steps} 步爬到旗子` : '停在旗子前面不進去'}，總分 ${Math.round(own.score)}；直接登頂是 ${Math.round(climb.score)}`;
      reset();
      out.say(verdict());
    };
  },
});
