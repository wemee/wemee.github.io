/** 一塊地：把「挖到哪、水流到哪」換成 shader 要的時間與步數。 */
import { createRng } from '@/lib/kit/rng';
import { startDig, type DiggerId, type Job } from './diggers';
import { Patch } from './ground';
import { E, S, pour, type Flow, type Maze } from './maze';

export interface StartOptions {
  seed?: number | string;
  newest?: number;
  /** 幾秒挖完；0 是直接給挖好的 */
  seconds?: number;
  /** 一開場就先挖好幾成 */
  ahead?: number;
  /** 直接給挖好的，但從左上角掃出來（猜題用，不能讓人看到怎麼挖的） */
  reveal?: boolean;
}

/** 水頭 t 秒後走到第幾步：慢慢開始，越跑越快。每塊地都用同一條，才比得出誰的路長。 */
export const tide = (t: number, size: number) => ((10 * t + 11 * t * t) * size) / 28;

/** 顏色最深代表幾步：跟著格數走，不跟著演算法走，同樣的顏色才是同樣的步數 */
export const deepest = (size: number) => size * size * 0.42;

/** 單獨走近看一座的時候：最長的路隨邊長變長，遠比格數慢，照格數上色的話開大就一片淺。改成跟著它自己最長的路走 */
export const ownDeepest = (maze: Maze) => Math.min(deepest(maze.w), 4 * pour(maze, pour(maze, 0).far).reach);

/** 圖例上標哪幾個步數：色階是開根號的，擠在一起的跳過 */
export function scaleMarks(deep: number): number[] {
  const marks = [0];
  for (const d of [10, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 9000]) {
    if (d < deep && Math.sqrt(d / deep) - Math.sqrt(marks.at(-1)! / deep) > 0.13) marks.push(d);
  }
  return marks;
}

export class Plot {
  readonly patch = new Patch();
  /** 還沒開始挖之前是空的 */
  job!: Job;
  size = 0;
  /** 走近看這一座的時候，顏色最深代表幾步 */
  deep = 1;
  /** 電腦不放慢、一口氣挖完要幾毫秒 */
  milliseconds = 0;
  flow: Flow | null = null;
  flowing = false;
  private flowTime = 0;
  private seen = new Uint8Array(0);
  private total = 1;
  private rate = 0;
  private owed = 0;

  constructor(readonly id: DiggerId) {}

  get maze(): Maze {
    return this.job.dig.maze;
  }
  get digging() {
    return !!this.job && !this.job.done;
  }
  /** 水走到第幾步（滿了就是最遠那格） */
  get reached() {
    return this.flow ? Math.min(Math.max(Math.floor(this.patch.front), 0), this.flow.reach) : 0;
  }

  start(size: number, now: number, { seed = Math.random() * 2 ** 32, newest, seconds = 0, ahead = 0, reveal = false }: StartOptions = {}) {
    // 先偷跑一次數總步數，才能剛好在指定的秒數挖完
    const rehearsal = startDig(this.id, size, size, { rng: createRng(seed), newest });
    const clock = performance.now();
    rehearsal.advance(Infinity);
    this.milliseconds = performance.now() - clock;
    this.total = rehearsal.dig.steps;
    this.deep = ownDeepest(rehearsal.dig.maze);
    this.job = startDig(this.id, size, size, { rng: createRng(seed), newest });
    this.size = size;
    this.patch.reset(size, size);
    this.patch.pit = this.id === 'division';
    this.seen = new Uint8Array(size * size);
    this.flow = null;
    this.flowing = false;
    this.owed = 0;
    this.rate = seconds ? (this.total * (1 - ahead)) / seconds : 0;
    this.job.advance(seconds ? Math.floor(this.total * ahead) : Infinity);
    this.sync(now - 1);
    if (reveal) {
      const { cell } = this.patch;
      for (let c = 0; c < size * size; c++) for (let k = 0; k < 3; k++) cell[c * 4 + k] &&= Math.sign(cell[c * 4 + k]) * (now + ((c % size) + Math.floor(c / size)) * 0.012);
    }
  }

  finish(now: number) {
    if (this.job.advance(Infinity)) this.sync(now);
  }

  /** 從某一格倒水。原本有水就讓新水蓋過去 */
  pour(source: number, { instant = false } = {}) {
    const wasWet = !!this.flow;
    this.flow = pour(this.maze, source);
    this.patch.setFlow(this.flow, wasWet);
    this.flowTime = 0;
    this.patch.front = instant ? this.flow.reach + 4 : -1;
    this.flowing = !instant;
  }

  dry() {
    this.flow = null;
    this.flowing = false;
    this.patch.setFlow(null);
  }

  /** 回傳這一步剛挖完沒 */
  tick(dt: number, now: number): boolean {
    let finished = false;
    if (this.digging && this.rate) {
      this.owed += this.rate * dt;
      const n = Math.floor(this.owed);
      this.owed -= n;
      if (n) {
        finished = this.job.advance(n);
        this.sync(now);
      }
    }
    if (this.flowing && this.flow) {
      this.flowTime += dt;
      this.patch.front = tide(this.flowTime, this.size);
      if (this.patch.front > this.flow.reach + 4) this.flowing = false;
    }
    return finished;
  }

  /** 和上次比，哪幾格剛挖開、哪幾面牆剛開或剛關 */
  private sync(at: number) {
    const { cells } = this.maze;
    const { mark } = this.job.dig;
    const { cell } = this.patch;
    for (let c = 0; c < cells.length; c++) {
      const i = c * 4;
      const changed = cells[c] ^ this.seen[c];
      if (changed) {
        if (!this.seen[c]) cell[i] = at;
        if (changed & E) cell[i + 1] = cells[c] & E ? at : -at;
        if (changed & S) cell[i + 2] = cells[c] & S ? at : -at;
        this.seen[c] = cells[c];
      }
      cell[i + 3] = mark[c];
    }
    this.patch.dirty = true;
  }
}
