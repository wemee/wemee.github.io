/**
 * 訓練出來的 AI：一個腦開全隊。網路形狀與 ml-training/tank-rl/train.py 的 Brain 相同，參數由 export.py 轉好。
 */
import type { Rng } from '@/lib/kit/rng';
import type { Driver } from './bots';
import { flipDir, look, PLANES, RAYS, SELF, W } from './eyes';
import { toLocal, type Action } from './rules';
import type { BattleState } from './TankCore';

const AREA = W * W;
const ACTIONS = 10;
const PATCH = 7;
/** 每 2 拍決定一次，跟訓練時一樣 */
const EVERY = 2;

interface Dense { w: Float32Array; b: Float32Array }

export class Brain {
  private convs: Dense[];
  private whole: Dense;
  private t1: Dense;
  private t2: Dense;
  private actor: Dense;
  /** 估局勢的那一段，只有主要的模型檔有帶 */
  private judge: [Dense, Dense] | null = null;

  /** buffer：前 4 個 uint16 是 卷積寬度、整體寬度、思考寬度、有沒有帶估局勢；後面是半精度參數 */
  constructor(buffer: ArrayBuffer) {
    const [ch, all, wide, judge] = new Uint16Array(buffer, 0, 4);
    const raw = new Uint16Array(buffer, 8);
    let at = 0;
    const take = (n: number) => Float32Array.from(raw.subarray(at, (at += n)), half);
    const dense = (input: number, output: number): Dense => ({ w: take(input * output), b: take(output) });
    this.convs = [dense(PLANES * 9, ch), dense(ch * 9, ch), dense(ch * 9, ch)];
    this.whole = dense(ch * 49, all);
    this.t1 = dense(ch * PATCH * PATCH + all + SELF + RAYS, wide);
    this.t2 = dense(wide, wide);
    this.actor = dense(wide, ACTIONS);
    if (judge) this.judge = [dense(all + wide, 128), dense(128, 1)];
    if (at !== raw.length) throw new Error(`坦克 AI 的參數檔大小不對：要 ${at}，拿到 ${raw.length}`);
  }

  /** 這一隊四台各自 10 個動作的分數（自己的角度，還沒去掉沒用的動作） */
  scores(s: BattleState, team: number): Float32Array[] {
    return this.think(s, team).tanks.map((h) => linear(h, this.actor));
  }

  /** 這一隊覺得局勢多好：大約 -1（要輸了）～1（要贏了）。只用這一隊看得到的東西 */
  mood(s: BattleState, team: number): number {
    if (!this.judge) throw new Error('這個坦克模型沒有帶估局勢的部分');
    const { whole, tanks } = this.think(s, team);
    const input = new Float32Array(whole.length + tanks[0].length);
    input.set(whole);
    s.tanks.filter((t) => t.team === team).forEach((t, i) => {
      if (t.alive) for (let k = 0; k < tanks[i].length; k++) input[whole.length + k] += tanks[i][k] / 4;
    });
    return linear(relu(linear(input, this.judge[0])), this.judge[1])[0];
  }

  private think(s: BattleState, team: number): { whole: Float32Array; tanks: Float32Array<ArrayBuffer>[] } {
    const { board, tanks } = look(s, team);
    // 換成一格一格放，內圈才能連續讀
    let x = new Float32Array(PLANES * AREA);
    for (let p = 0; p < PLANES; p++) for (let i = 0; i < AREA; i++) x[i * PLANES + p] = board[p * AREA + i];
    x = conv(x, this.convs[0], 1);
    x = conv(x, this.convs[1], 2);
    x = conv(x, this.convs[2], 1);
    const ch = this.convs[0].b.length;

    const pooled = new Float32Array(ch * 49);
    for (let y = 0; y < 21; y++) for (let c = 0; c < 21; c++) {
      const from = ((y + 1) * W + c + 1) * ch;
      const cell = Math.floor(y / 3) * 7 + Math.floor(c / 3);
      for (let k = 0; k < ch; k++) pooled[k * 49 + cell] += x[from + k] / 9;
    }
    const whole = relu(linear(pooled, this.whole));
    const hidden = s.tanks.filter((t) => t.team === team).map((t, i) => {
      const [tx, ty] = toLocal(2, team, t.x, t.y);
      const input = new Float32Array(this.t1.w.length / this.t1.b.length);
      for (let dy = 0; dy < PATCH; dy++) for (let dx = 0; dx < PATCH; dx++) {
        const px = tx + 1 + dx - 3;
        const py = ty + 1 + dy - 3;
        if (px < 0 || py < 0 || px >= W || py >= W) continue;
        for (let k = 0; k < ch; k++) input[k * 49 + dy * PATCH + dx] = x[(py * W + px) * ch + k];
      }
      input.set(whole, ch * 49);
      input.set(tanks[i], ch * 49 + whole.length);
      return relu(linear(relu(linear(input, this.t1)), this.t2));
    });
    return { whole, tanks: hidden };
  }
}

/** greedy：每次都挑最有把握的；不然照機率抽，跟訓練時一樣 */
export function brainDriver(brain: Brain, rng: Rng, greedy = false): Driver {
  const plans: { tick: number; acts: Action[] }[] = [];
  return {
    act(s, id) {
      const { team, slot } = s.tanks[id];
      const now = s.tick - (s.tick % EVERY);
      // 中途接手的第一拍可能是奇數拍，直接用當下的狀態想
      if (plans[team]?.tick !== now) plans[team] = { tick: now, acts: decide(brain, s, team, rng, greedy) };
      return plans[team].acts[slot];
    },
  };
}

function decide(brain: Brain, s: BattleState, team: number, rng: Rng, greedy: boolean): Action[] {
  const scores = brain.scores(s, team);
  return s.tanks.filter((t) => t.team === team).map((t, i) => {
    if (!t.alive) return 0;
    let pick = 0;
    let best = -Infinity;
    for (let a = 0; a < ACTIONS; a++) {
      // 還在裝填就別考慮開砲，走到一半就別考慮轉彎
      if ((a & 1 && t.reload > 2) || (a > 1 && (t.move > 2 || t.turn > 2))) continue;
      const score = scores[i][a] - (greedy ? 0 : Math.log(-Math.log(1 - rng.next())));
      if (score > best) [best, pick] = [score, a];
    }
    const dir = (pick >> 1) - 1;
    return dir < 0 ? pick : (flipDir(team, dir) + 1) * 2 + (pick & 1);
  });
}

/** 3×3 卷積加 relu。每一格收集周圍 9 格裡不是 0 的輸入，再一起加 */
function conv(x: Float32Array, { w, b }: Dense, gap: number): Float32Array<ArrayBuffer> {
  const output = b.length;
  const input = w.length / output / 9;
  const out = new Float32Array(AREA * output);
  for (let y = 0; y < W; y++) for (let c = 0; c < W; c++) {
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const iy = y + (Math.floor(k / 3) - 1) * gap;
      const ic = c + ((k % 3) - 1) * gap;
      if (iy < 0 || ic < 0 || iy >= W || ic >= W) continue;
      for (let i = 0, from = (iy * W + ic) * input; i < input; i++) {
        const v = x[from + i];
        if (!v) continue;
        values[n] = v;
        rows[n++] = (i * 9 + k) * output;
      }
    }
    const to = (y * W + c) * output;
    out.set(b, to);
    addRows(out, to, output, w, n);
  }
  return relu(out);
}

/** 參數照「每個輸入一排」存，輸入是 0 就整排跳過 */
function linear(x: Float32Array, { w, b }: Dense): Float32Array<ArrayBuffer> {
  const out = Float32Array.from(b);
  let n = 0;
  for (let i = 0; i < x.length; i++) {
    if (!x[i]) continue;
    values[n] = x[i];
    rows[n++] = i * out.length;
  }
  addRows(out, 0, out.length, w, n);
  return out;
}

/** 不是 0 的輸入，和它的參數從哪裡開始 */
const values = new Float32Array(4096);
const rows = new Int32Array(4096);

/** out[to…] 加上前 n 排參數乘以各自的輸入。一次加八排，少讀寫 out，比一排一排加快一倍多 */
function addRows(out: Float32Array, to: number, size: number, w: Float32Array, n: number) {
  let i = 0;
  for (; i + 8 <= n; i += 8) {
    const v0 = values[i], v1 = values[i + 1], v2 = values[i + 2], v3 = values[i + 3];
    const v4 = values[i + 4], v5 = values[i + 5], v6 = values[i + 6], v7 = values[i + 7];
    const r0 = rows[i], r1 = rows[i + 1], r2 = rows[i + 2], r3 = rows[i + 3];
    const r4 = rows[i + 4], r5 = rows[i + 5], r6 = rows[i + 6], r7 = rows[i + 7];
    for (let o = 0; o < size; o++)
      out[to + o] += v0 * w[r0 + o] + v1 * w[r1 + o] + v2 * w[r2 + o] + v3 * w[r3 + o]
        + v4 * w[r4 + o] + v5 * w[r5 + o] + v6 * w[r6 + o] + v7 * w[r7 + o];
  }
  for (; i < n; i++) for (let o = 0, v = values[i], r = rows[i]; o < size; o++) out[to + o] += v * w[r + o];
}

function relu(x: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] = 0;
  return x;
}

function half(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 31;
  const f = h & 1023;
  return sign * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024));
}
