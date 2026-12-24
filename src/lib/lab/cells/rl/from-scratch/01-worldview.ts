import { damp, sound } from '@/lib/kit';
import { createRng, type Rng } from '@/lib/kit/rng';
import { resetPole, stepPole, type Pole } from '@/lib/lab/cartpole';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { MONO, type Ctx } from '@/lib/lab/plot';
import { handOver, steer } from '@/lib/lab/rl/play';
import { between, carAt, drawPole, toppled } from '@/lib/lab/rl/pole';

const FULL = 500;
const WHO = ['random', 'angle', 'both', 'you'] as const;
type Who = (typeof WHO)[number];

/** 看得到 obs、決定往哪邊推：這就是 policy。人玩的那一種在 run 裡 */
export const RULES: Record<Exclude<Who, 'you'>, (obs: Pole, rng: Rng) => 0 | 1> = {
  random: (_, rng) => (rng.chance(0.5) ? 1 : 0),
  angle: (obs) => (obs[2] > 0 ? 1 : 0),
  both: (obs) => (obs[2] + obs[3] > 0 ? 1 : 0),
};
/** 每種規則用到觀察的第幾個數字 */
const LOOKS: Record<Who, number[]> = { random: [], angle: [2], both: [2, 3], you: [] };

/** 讓一種規則玩 rounds 回合，每回合撐幾步 */
export function trial(who: keyof typeof RULES, rounds: number, seed: number): number[] {
  const rng = createRng(seed);
  return Array.from({ length: rounds }, () => {
    let s = resetPole(rng);
    for (let n = 1; ; n++) {
      const { state, over } = stepPole(s, RULES[who](s, rng));
      if (over || n === FULL) return n;
      s = state;
    }
  });
}

/** 亂按 500 回合的成績，10 步一格 */
const CROWD = trial('random', 500, 1);
const BIN = 10;
const BINS = Array.from({ length: FULL / BIN }, (_, i) => CROWD.filter((n) => Math.min(FULL - 1, n) / BIN >= i && Math.min(FULL - 1, n) / BIN < i + 1).length);
export const beats = (steps: number) => Math.round((CROWD.filter((n) => n < steps).length / CROWD.length) * 100);

export interface View {
  who: Who;
  state: Pole;
  steps: number;
  round: number;
  /** 倒了幾秒；還沒倒是 -1 */
  fell: number;
  push: -1 | 0 | 1;
  /** 臉慢慢轉過去 */
  turn: number;
  /** 每個人（或規則）最近幾回合的成績 */
  marks: { who: Who; steps: number; age: number }[];
}

const NAMES = ['位置', '速度', '角度', '角速度'];
const HUE: Record<Who, string> = { random: INK.dim, angle: INK.cyan, both: INK.orange, you: INK.touch };

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 720;
  const small = w < 480;
  const chart = small ? 74 : 86;
  const stageH = h - chart;
  const mine = v.who === 'you';
  const side = wide ? 236 : 0;
  const fell = v.fell >= 0;

  /* 平衡台 */
  // 窄的時候放大，鏡頭跟著車走一半，不然企鵝只剩一點點
  const u = wide ? Math.min((w - side) / 5.25, (stageH - 12) / 1.72) : Math.min(w / 3.3, (stageH - 52) / 1.72);
  const half = (w - side) / 2;
  const cx = half + carAt(v.state[0], u, half, wide ? 1 : 0.5) - v.state[0] * u;
  const floor = stageH - 14;
  const angle = fell && v.steps < FULL ? toppled(v.state[2], v.fell) : v.state[2];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, half * 2, stageH + 4);
  ctx.clip(); // 軌道比舞台長，別伸到右邊那排數字底下
  drawPole(ctx, [v.state[0], v.state[1], angle, v.state[3]], {
    cx,
    floor,
    u,
    cart: mine ? INK.touch : INK.dim,
    pole: fell && v.steps < FULL ? INK.red : INK.orange,
    push: fell ? 0 : v.push,
    pushColor: HUE[v.who],
    pose: {
      turn: v.turn,
      wings: fell ? (v.steps < FULL ? 0.2 : 1.6) : [0.95 - angle * 3, 0.95 + angle * 3],
      eyes: v.who === 'random' ? 'covered' : fell ? (v.steps < FULL ? 'dizzy' : 'happy') : 'open',
      look: 0.6,
    },
  });
  ctx.restore();

  /* 撐了幾步 */
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = fell && v.steps < FULL ? INK.red : INK.white;
  ctx.font = `800 ${wide ? 56 : small ? 34 : 44}px ${MONO}`;
  const big = String(v.steps);
  const by = wide ? 52 : small ? 76 : 88;
  ctx.fillText(big, 0, by);
  const wideBig = ctx.measureText(big).width;
  ctx.font = `${small ? 14 : 17}px ${MONO}`;
  ctx.fillText(fell && v.steps >= FULL ? ' 步，滿分' : ' 步', wideBig, by);

  /* agent 看到的四個數字。沒用到的壓暗 */
  const used = LOOKS[v.who];
  NAMES.forEach((name, i) => {
    const on = mine || used.includes(i);
    const x = wide ? w - side + 34 : (i * w) / 4;
    const y = wide ? 26 + i * 42 : 12;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `${wide ? 14 : 12}px ${MONO}`;
    ctx.fillStyle = on && !mine ? HUE[v.who] : INK.dim;
    ctx.fillText(wide ? `obs[${i}] ${name}` : name, x, y);
    ctx.font = `${on && !mine ? 800 : 400} ${wide ? 17 : 14}px ${MONO}`;
    ctx.fillStyle = on && !mine ? HUE[v.who] : INK.dim;
    const text = (v.state[i] < 0 ? '−' : ' ') + Math.abs(v.state[i]).toFixed(2);
    if (wide) {
      ctx.textAlign = 'right';
      ctx.fillText(text, w - 2, y);
      // 正負往兩邊長的小橫條
      const mid = x + (side - 36) / 2;
      const reach = Math.max(-1, Math.min(1, v.state[i] / [2.4, 2, 0.21, 2][i])) * ((side - 36) / 2);
      ctx.fillStyle = INK.raise;
      ctx.fillRect(x, y + 7, side - 36, 5);
      ctx.fillStyle = on && !mine ? HUE[v.who] : INK.faint;
      ctx.fillRect(Math.min(mid, mid + reach), y + 7, Math.abs(reach), 5);
    } else ctx.fillText(text, x - (v.state[i] < 0 ? 0 : 4), y + 18);
  });

  /* 底下：亂按 500 回合的成績，加上剛剛這幾回合 */
  const x0 = 2;
  const x1 = w - (small ? 14 : 18);
  const base = h - 20;
  const top = h - chart + 14;
  const px = (n: number) => x0 + (n / FULL) * (x1 - x0);
  const most = Math.max(...BINS);
  ctx.fillStyle = '#17606c';
  BINS.forEach((n, i) => n && ctx.fillRect(px(i * BIN), base - (n / most) * (base - top), px(BIN) - x0 - 1, (n / most) * (base - top)));
  ctx.fillStyle = INK.faint;
  ctx.fillRect(x0, base, x1 - x0, 1);
  ctx.font = `12px ${MONO}`;
  ctx.fillStyle = INK.dim;
  ctx.textBaseline = 'top';
  for (const n of [0, 100, 200, 300, 400, 500]) {
    ctx.textAlign = n === 0 ? 'left' : n === FULL ? 'right' : 'center';
    ctx.fillText(String(n), n === FULL ? w - 2 : px(n), base + 6);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(small ? '亂按 500 回合' : '藍的是亂按 500 回合，每回合撐了幾步', px(small ? 84 : 96), top + 8);
  // 同一種人疊成一疊，最新的那顆大一點
  const stack: Record<string, number> = {};
  for (const m of v.marks) {
    const x = px(Math.min(FULL, m.steps));
    const slot = `${Math.round(x / 7)}`;
    const k = (stack[slot] = (stack[slot] ?? -1) + 1);
    const drop = Math.max(0, 1 - m.age * 4);
    ctx.fillStyle = HUE[m.who];
    ctx.beginPath();
    ctx.arc(x, base - 6 - k * 7 - drop * drop * 60, m.age < 0.5 ? 5.5 : 4, 0, Math.PI * 2);
    ctx.fill();
  }
  const latest = v.marks.at(-1);
  if (latest && latest.who !== 'random') {
    ctx.font = `700 13px ${MONO}`;
    ctx.fillStyle = HUE[latest.who];
    const x = px(Math.min(FULL, latest.steps));
    ctx.textAlign = x > w - 60 ? 'right' : 'center';
    ctx.textBaseline = 'alphabetic';
    const slot = stack[`${Math.round(x / 7)}`] ?? 0;
    ctx.fillText(String(latest.steps), x + (x > w - 60 ? 6 : 0), base - 18 - slot * 7);
  }
}

export default defineCell({
  ask: '一直亂按，桿子能撐多久？',
  invite: '換你推推看：按左右鍵，或按住圖的左半邊、右半邊。',
  code: `
    env = gym.make("CartPole-v1")
    obs, info = env.reset(seed=[[seed]])
    while True:
        action = [[who]]
        obs, reward, terminated, truncated, info = env.step(action)
        total_reward += reward
        if terminated or truncated:
            break
  `,
  params: {
    seed: num(0, { min: 0, max: 20, label: '亂數種子' }),
    who: pick('random', WHO, {
      label: '誰來決定往哪邊推',
      show: (o) => ({ random: 'env.action_space.sample()', angle: 'int(obs[2] > 0)', both: 'int(obs[2] + obs[3] > 0)', you: 'you(obs)' })[o],
    }),
  },
  height: 330,
  demo: [
    { set: 'who', to: 'angle', hold: 2000 },
    { set: 'who', to: 'both', hold: 5200 },
  ],
  note: '車子和桿子照 gymnasium 的 CartPole-v1 一步一步算，一步是 0.02 秒。換你推的時候放慢成三分之一，一樣是每一步都非推不可，沒有「不推」這個選項；手沒按著時，它照你上一次的方向推。',
  leaves: '那行規則是人想出來的。沒人教它的話，它自己學得會嗎？',

  run(out) {
    let rng = createRng(out.values.seed);
    const view: View = { who: 'random', state: resetPole(rng), steps: 0, round: 1, fell: -1, push: 0, turn: 0, marks: [] };
    let last: Pole = view.state;
    let next: Pole = view.state;
    let owed = 0;
    let held: 0 | 1 = 1;
    let said: string | null = null;

    const stage = out.canvas({ height: [270, 400], label: '頂著桿子的企鵝' }, (ctx, w, h) => draw(ctx, w, h, view));
    const hand = steer(out, stage, () => {
      if (out.values.who !== 'you') out.set('who', 'you');
    });

    const reset = () => {
      last = next = view.state = resetPole(rng);
      Object.assign(view, { steps: 0, fell: -1, push: 0 });
      owed = view.who === 'you' ? -0.7 : 0; // 你需要一點時間把手放好
    };
    const finish = () => {
      view.fell = 0;
      view.marks = [...view.marks.filter((m) => m.who !== 'random' || view.who === 'random'), { who: view.who, steps: view.steps, age: 0 }].slice(-26);
      if (view.who === 'you') {
        const pct = beats(view.steps);
        sound.thud({ freq: view.steps < FULL ? 80 : 220 });
        said = pct >= 95 ? `${view.steps} 步！亂按 500 回合沒幾次比得上。再看看那行規則。` : `你撐了 ${view.steps} 步，贏過 ${pct}% 的亂按。再一次？`;
      } else if (view.who === 'angle') said = '往倒的那邊推，平均 42 步。它不知道桿子轉得多快。';
      out.say(said);
    };

    out.loop((dt) => {
      view.marks.forEach((m) => (m.age += dt));
      if (view.fell >= 0) {
        view.fell += dt;
        const rest = view.who === 'random' ? 0.55 : view.who === 'you' ? 1.1 : 1.3;
        if (view.fell > rest) {
          view.round++;
          reset();
        }
        return;
      }
      const mine = view.who === 'you';
      // 會撐很久的就慢慢加快，不用真的等十秒
      const speed = mine ? 17 : out.reduced ? 25 : 50 * Math.min(4, 1 + Math.max(0, view.steps - 90) / 60);
      owed += dt * speed;
      if (mine && hand.dir) held = hand.dir > 0 ? 1 : 0;
      while (owed >= 1 && view.fell < 0) {
        owed--;
        const a = mine ? held : RULES[view.who as keyof typeof RULES](next, rng);
        const r = stepPole(next, a);
        last = next;
        next = r.state;
        view.push = a ? 1 : -1;
        view.steps++;
        if (view.who === 'both' && view.steps === 120) out.say((said = '多看一個數字，平均 485 步。這行規則還是人想出來的。'));
        if (r.over || view.steps >= FULL) finish();
      }
      view.state = between(last, next, view.fell >= 0 ? 1 : Math.max(0, Math.min(1, owed)));
      view.turn = damp(view.turn, view.push * 0.75, mine ? 9 : 5, dt);
    });

    return ({ seed, who }, changed) => {
      if (changed.includes('who') || changed.includes('seed')) {
        rng = createRng(seed);
        view.who = who;
        said = null;
        reset();
        if (who === 'you') handOver(out, stage);
      }
      stage.label = `企鵝頂著桿子，現在${{ random: '亂按', angle: '只看角度', both: '看角度和角速度', you: '是你在推，按左右鍵' }[who]}`;
      out.say(said);
    };
  },
});
