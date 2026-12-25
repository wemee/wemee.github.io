/**
 * 強化學習練出來的那一個（畫面上叫「小孩」）。訓練在 ml-training/stairwell-rl，這裡只負責照著走。
 * 它只看得到畫面上有的東西。see() 的順序與換算要和訓練時的 Stairwell.observe() 一模一樣，差一格就會變笨。
 */
import { ROOF_Y, GAP, boardX, boardY } from './building';
import { BODY, CLOSE, FIELD, GLASS, MAX_HP, scrollSpeed, type Dir, type StairwellCore } from './StairwellCore';

/** 訓練完匯出的檔案 */
export interface BrainFile {
  sizes: number[];
  /** 每幾步決定一次方向 */
  repeat: number;
  /** 往下看幾排 */
  look: number;
  cheat: boolean;
  /** base64 的 float32，每層先 weight（輸出 × 輸入）再 bias */
  weights: string;
}

export class Brain {
  readonly repeat: number;
  readonly look: number;
  private layers: { weight: Float32Array; bias: Float32Array; out: Float32Array }[] = [];

  constructor(file: BrainFile) {
    if (file.cheat) throw new Error('這是會偷看畫面外的版本，網頁沒有準備它要的輸入');
    this.repeat = file.repeat;
    this.look = file.look;
    const all = new Float32Array(Uint8Array.from(atob(file.weights), (c) => c.charCodeAt(0)).buffer);
    let at = 0;
    const take = (n: number) => all.subarray(at, (at += n));
    for (let i = 1; i < file.sizes.length; i++) {
      const [from, to] = [file.sizes[i - 1], file.sizes[i]];
      this.layers.push({ weight: take(from * to), bias: take(to), out: new Float32Array(to) });
    }
    if (at !== all.length) throw new Error('模型檔的大小不對');
  }

  /** 左、不動、右，選最有把握的 */
  choose(input: Float32Array): Dir {
    let from = input;
    this.layers.forEach(({ weight, bias, out }, n) => {
      for (let i = 0; i < out.length; i++) {
        let sum = bias[i];
        for (let j = 0, k = i * from.length; j < from.length; j++) sum += weight[k + j] * from[j];
        out[i] = n < this.layers.length - 1 && sum < 0 ? 0 : sum;
      }
      from = out;
    });
    return (from.indexOf(Math.max(...from)) - 1) as Dir;
  }
}

let loading: Promise<Brain> | null = null;
export function loadBrain(): Promise<Brain> {
  return (loading ??= fetch('/models/stairs/stairwell_ai.json').then(async (response) => {
    if (!response.ok) throw new Error(`模型載不到：${response.status}`);
    return new Brain(await response.json());
  }));
}

/** 它這一刻看到的東西 */
export function see({ you, building, cam, t }: StairwellCore, look: number): Float32Array {
  const sag = building.sag(t);
  const here = Math.floor((you.y - ROOF_Y) / GAP + 1e-9);
  const seen = [
    you.x / 200 - 1,
    you.vx / 4.3,
    you.vy / 11,
    you.on ? 1 : 0,
    you.on?.kind === 'box' ? you.box / 24 : 0,
    you.hp / MAX_HP,
    you.safe / 55,
    (boardY(here + 1) - you.y) / GAP,
    (you.y - cam) / FIELD,
    (you.y - BODY - (cam + GLASS + sag)) / 300,
    sag / 150,
    building.rumble(t),
    scrollSpeed(cam, t + 1) / 4.2,
    you.nearest < CLOSE ? 1 : 0,
  ];
  for (let row = here; row <= here + look; row++) {
    for (let i = 0; i < 2; i++) {
      const board = row >= 0 && boardY(row) < cam + FIELD ? building.row(row)[i] : undefined;
      if (!board || you.gone.includes(board)) {
        seen.push(0, 0, 0, 0, 0, 0, 0, 0, 0);
        continue;
      }
      const left = boardX(board, t);
      const is = (kind: string) => (board.kind === kind ? 1 : 0);
      seen.push(
        1,
        (left - you.x) / 200,
        (left + board.width - you.x) / 200,
        left - boardX(board, t - 1),
        is('treadmill') * board.dir,
        is('bed'),
        is('box'),
        is('cactus'),
        is('lift'),
      );
    }
  }
  return Float32Array.from(seen);
}

export class Learner {
  private dir: Dir = 0;

  constructor(
    private core: StairwellCore,
    private brain: Brain,
  ) {}

  /** 這一步要往哪邊。每一步叫一次 */
  next(): Dir {
    if (this.core.t % this.brain.repeat === 0) this.dir = this.brain.choose(see(this.core, this.brain.look));
    return this.dir;
  }
}
