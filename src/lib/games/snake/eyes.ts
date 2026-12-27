/**
 * 「看牠眼中的世界」：訓練出來的模型每一步只收到 28 個數字，這裡把那 28 個數字畫出來。
 * 輸入格式與規則見 docs/redesign/invariants.md 2.3；每走一步只能問一次，不然飢餓值會算錯。
 */
import { LidarExtractor, SnakeAI, type SnakeGameState } from '@/lib/games/SnakeAI';
import { SIZE, xOf, yOf, type Board, type Dir } from './board';
import type { Ctx } from './floor';

/** 關燈那條的腦袋。怎麼練、怎麼轉成 .bin：ml-training/snake-eyes/ */
export const WEIGHTS_URL = '/models/snake/dark.bin';

/** 半精度的 .bin 轉成一般數字 */
export function unpack(data: ArrayBuffer): Float32Array {
  return Float32Array.from(new Uint16Array(data), (h) => {
    const e = (h >> 10) & 31;
    const f = h & 1023;
    return (h & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : (2 ** -14 * f) / 1024);
  });
}

export async function fetchModel(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`下載模型失敗：${res.status}`);
  return res.arrayBuffer();
}

/** 記得上次看到什麼，畫面才不用再問一次 */
class Eyes extends LidarExtractor {
  seen: number[] = [];
  extract(state: SnakeGameState) {
    return (this.seen = super.extract(state));
  }
}

const stateOf = (board: Board): SnakeGameState => ({
  snake: board.body().map((c) => [xOf(c), yOf(c)]),
  food: [xOf(board.food), yOf(board.food)],
  direction: board.dir,
  gridWidth: SIZE,
  gridHeight: SIZE,
});

export class Net {
  private readonly eyes = new Eyes();
  readonly ai = new SnakeAI({ extractor: this.eyes });

  load = async () => {
    if (!this.ai.isLoaded()) this.wake(await fetchModel(WEIGHTS_URL));
  };
  /** 把 .bin 排成 SnakeAI 認得的樣子 */
  wake(data: ArrayBuffer) {
    const flat = unpack(data);
    const weights: Record<string, number[][] | number[]> = {};
    let at = 0;
    const take = (n: number) => [...flat.subarray(at, (at += n))];
    [[28, 256], [256, 256], [256, 4]].forEach(([from, to], i) => {
      weights[`q_net.${i * 2}.weight`] = Array.from({ length: to }, () => take(from));
      weights[`q_net.${i * 2}.bias`] = take(to);
    });
    if (at !== flat.length) throw new Error('模型檔的大小不對');
    Object.assign(this.ai, { weights, loaded: true });
  }
  reset() {
    this.ai.reset();
    this.ai.lastScores = [];
  }
  get seen() {
    return this.eyes.seen;
  }
  /** 讓模型決定 */
  decide(board: Board): Dir {
    const s = stateOf(board);
    return this.ai.predict(s.snake, s.food, s.direction, SIZE, SIZE) as Dir;
  }
  /** 人在開，模型只負責看 */
  look(board: Board) {
    this.eyes.extract(stateOf(board));
    this.ai.lastScores = [];
  }
}

/** 和 LidarExtractor 的八個方向同一個順序：上、下、左、右、左上、右上、左下、右下 */
const RAYS = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];

/**
 * 黑暗中的盤面，座標一格＝1。(hx, hy) 是畫面上的頭，cell 是模型做決定時頭所在的格子。
 * 只用 seen 裡的數字畫，不偷看盤面。
 */
export function drawEyes(ctx: Ctx, seen: readonly number[], cell: number, hx: number, hy: number, time: number) {
  if (seen.length < 28) return;
  const cx = xOf(cell) + 0.5;
  const cy = yOf(cell) + 0.5;
  ctx.save();
  ctx.lineCap = 'round';
  // 牠知道水果在哪個方向、多遠（第 27、28 個數字），但不知道中間隔著什麼
  const fx = cx + seen[26] * SIZE;
  const fy = cy + seen[27] * SIZE;
  const pulse = 0.5 + 0.5 * Math.sin(time * 5);
  ctx.strokeStyle = 'rgba(255,176,46,.55)';
  ctx.lineWidth = 0.045;
  ctx.setLineDash([0.02, 0.2]);
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(fx, fy);
  ctx.stroke();
  ctx.setLineDash([]);
  const glow = ctx.createRadialGradient(fx, fy, 0, fx, fy, 0.9 + pulse * 0.2);
  glow.addColorStop(0, 'rgba(255,190,60,.85)');
  glow.addColorStop(0.3, 'rgba(255,150,40,.35)');
  glow.addColorStop(1, 'rgba(255,150,40,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(fx - 1.2, fy - 1.2, 2.4, 2.4);

  RAYS.forEach(([dx, dy], i) => {
    const steps = Math.round(seen[i] * SIZE);
    const wall = seen[8 + i] === 1;
    const food = seen[16 + i] === 1;
    // 撞到的那一格；牆在盤面外，光停在邊上
    const ex = cx + dx * (wall ? steps - 0.5 : steps);
    const ey = cy + dy * (wall ? steps - 0.5 : steps);
    const len = Math.hypot(ex - hx, ey - hy) || 1;
    const px = (-(ey - hy) / len) * 0.5;
    const py = ((ex - hx) / len) * 0.5;
    const tint = food ? '255,190,70' : wall ? '236,226,200' : '130,215,70';
    const beam = ctx.createLinearGradient(hx, hy, ex, ey);
    beam.addColorStop(0, `rgba(${tint},.5)`);
    beam.addColorStop(1, `rgba(${tint},.12)`);
    ctx.fillStyle = beam;
    const wide = 0.16 + 0.055 * len;
    ctx.beginPath();
    ctx.moveTo(hx + px * 0.16, hy + py * 0.16);
    ctx.lineTo(ex + px * wide * 2, ey + py * wide * 2);
    ctx.lineTo(ex - px * wide * 2, ey - py * wide * 2);
    ctx.lineTo(hx - px * 0.16, hy - py * 0.16);
    ctx.fill();
    ctx.strokeStyle = `rgba(${tint},.75)`;
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    if (wall) {
      ctx.strokeStyle = 'rgba(244,236,214,.95)';
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      if (dx) {
        ctx.moveTo(ex, ey - 0.26);
        ctx.lineTo(ex, ey + 0.26);
      }
      if (dy) {
        ctx.moveTo(ex - 0.26, ey);
        ctx.lineTo(ex + 0.26, ey);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(120,205,60,.92)';
      ctx.beginPath();
      ctx.arc(ex, ey, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(220,250,160,.9)';
      ctx.beginPath();
      ctx.arc(ex + 0.07, ey - 0.09, 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.restore();
}
