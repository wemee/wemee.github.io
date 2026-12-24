/**
 * 跑給水追（純規則）。蟋蟀在左上角，出口在右下角，水從牠背後灌進來。
 * 水每條路同時走，所以它到出口的時間就是最短路；牠只能選一條，選錯了水會先過岔路口。
 * 操作只有選方向：沿著路自己跑，到岔路才停下來等你選。
 * 按一下（滑一下）只決定一個岔路；明顯按住不放才算「一路往這邊跑」。
 */
import { lerp } from '@/lib/kit/juice';
import type { DiggerId } from './diggers';
import { DIRS, neighbor, opposite, pour, route, type Dir, type Flow, type Maze } from './maze';

export interface Tempo {
  /** 每秒幾格 */
  run: number;
  water: number;
  /** 開跑之後幾秒水才來 */
  delay: number;
}

/** 按住幾秒才算「一路往這邊跑」。人按一下大約 0.07～0.2 秒，跑一格只要 0.11 秒，太短就會替下一個岔路作主 */
export const HOLD = 0.3;
/** 牠自己轉過彎之後這麼久以內，按同一個方向是晚按了那個彎，不是在選下一個岔路 */
const LATE = 0.25;

export const exits = (m: Maze, c: number): Dir[] => DIRS.filter((d) => m.cells[c] & d);
/** 這一格有幾個出口 */
const count = (cell: number) => (cell & 1) + ((cell >> 1) & 1) + ((cell >> 2) & 1) + (cell >> 3);

/** 十關：每種挖法一關，越後面迷宮越大、水越急 */
export const BURROWS: { id: DiggerId; size: number }[] = [
  { id: 'sidewinder', size: 11 },
  { id: 'prim', size: 13 },
  { id: 'eller', size: 13 },
  { id: 'division', size: 15 },
  { id: 'kruskal', size: 15 },
  { id: 'growing', size: 17 },
  { id: 'hunt-kill', size: 17 },
  { id: 'wilson', size: 19 },
  { id: 'aldous', size: 19 },
  { id: 'dfs', size: 21 },
];

/**
 * 水要多快：先估「一路走對」要幾秒（跑步，加上每個岔路想一下），再乘上寬限。
 * 寬限只跟第幾關有關，所以路特別長的 DFS 和岔路特別多的 Prim 一樣公平。
 */
export function tempoFor(m: Maze, start: number, goal: number, level: number): Tempo {
  const flow = pour(m, start);
  const path = route(m, flow, goal);
  const forks = path.slice(0, -1).filter((c) => exits(m, c).length > 2).length;
  const run = Math.max(9, m.w / 2);
  const hard = level / (BURROWS.length - 1);
  const delay = lerp(2.4, 1.2, hard);
  const budget = (path.length / run + forks * 0.45) * lerp(3, 1.25, hard) + 0.6;
  return { run, delay, water: flow.dist[goal] / Math.max(budget - delay, 0.8) };
}

export class Chase {
  readonly flow: Flow;
  state: 'ready' | 'running' | 'escaped' | 'drowned' = 'ready';
  /** 從 at 走向 to，走了幾成；兩個相同就是停著 */
  at: number;
  to: number;
  part = 0;
  /** 正在走的方向；停在岔路時是剛才走過來的方向 */
  heading: Dir | 0 = 0;
  /** 先選好、還沒走到的那個岔路要往哪 */
  want: Dir | 0 = 0;
  time = 0;
  /** 走了幾格（含冤枉路） */
  steps = 0;
  /** 按著的方向，從什麼時候開始按 */
  private held: Dir | 0 = 0;
  private heldSince = 0;
  private turnedAt = -Infinity;

  constructor(readonly maze: Maze, start: number, readonly goal: number, readonly tempo: Tempo) {
    this.flow = pour(maze, start);
    this.at = this.to = start;
  }

  /** 水頭走到第幾步；還沒來是負的 */
  get front() {
    return (this.time - this.tempo.delay) * this.tempo.water;
  }
  /** 蟋蟀離入口幾步（沿著路，連續的） */
  get distance() {
    return lerp(this.flow.dist[this.at], this.flow.dist[this.to], this.part);
  }
  /** 停下來等人選路。剛好踩在路中間那一格上不算 */
  get stopped() {
    return this.at === this.to && !(this.heading && count(this.maze.cells[this.at]) === 2);
  }
  /** 停在岔路時可以選的路，不含來的那一條 */
  get choices(): Dir[] {
    return exits(this.maze, this.at).filter((d) => !this.heading || d !== opposite(this.heading));
  }

  /** 先選好的方向會用在哪個岔路；用不上（牠會先在彎道用掉，或到了那裡走不通）就是 -1 */
  get planned(): number {
    let c = this.to, d = this.heading as Dir;
    for (;;) {
      const ways = exits(this.maze, c).filter((way) => way !== opposite(d));
      if (ways.length !== 1) return ways.includes(this.want as Dir) ? c : -1;
      if (ways[0] !== d && ways[0] === this.want) return -1;
      d = ways[0];
      c = neighbor(this.maze, c, d);
    }
  }

  /** 按鍵按下去 */
  press(d: Dir): void {
    this.steer(d);
    this.held = d;
    this.heldSince = this.time;
  }
  release(d: Dir): void {
    if (this.held === d) this.held = 0;
  }

  /** 選一次方向（滑一下，或按一下） */
  steer(d: Dir): void {
    if (this.state === 'ready') {
      if (!(this.maze.cells[this.at] & d)) return;
      this.state = 'running';
    }
    if (this.state !== 'running') return;
    if (this.stopped) {
      const ways = exits(this.maze, this.at);
      // 死路底只有一條路出去，按哪個方向都當成要出去
      const way = ways.length === 1 ? ways[0] : d;
      if (ways.includes(way)) this.go(way);
    } else if (d === opposite(this.heading as Dir)) {
      // 掉頭馬上生效，不必等走到格子中間
      if (this.at !== this.to) this.part = 1 - this.part;
      [this.at, this.to] = [this.to, this.at];
      this.heading = d;
      this.want = 0;
    } else if (d !== this.heading || this.time - this.turnedAt > LATE) this.want = d;
  }

  step(dt: number): void {
    if (this.state !== 'running') return;
    this.time += dt;
    let left = this.tempo.run * dt;
    while (left > 0) {
      if (this.at === this.to && !this.leave()) break;
      const move = Math.min(left, 1 - this.part);
      this.part += move;
      left -= move;
      if (this.part < 1 - 1e-9) break;
      this.at = this.to;
      this.part = 0;
      this.steps++;
      if (this.at === this.goal) {
        this.state = 'escaped';
        return;
      }
    }
    if (this.front >= this.distance) this.state = 'drowned';
  }

  private go(d: Dir): void {
    this.heading = d;
    this.to = neighbor(this.maze, this.at, d);
  }

  /** 站在格子中間，不等人按就能決定的話就繼續走。回傳有沒有出發 */
  private leave(): boolean {
    if (!this.heading) return false;
    const ways = this.choices;
    if (ways.length === 1) {
      // 只有一條路就沿著走，彎的也會自己轉。先選好的要留給岔路，除非選的就是這個彎
      if (ways[0] !== this.heading) {
        this.turnedAt = this.time;
        if (this.want === ways[0]) this.want = 0;
      }
      this.go(ways[0]);
      return true;
    }
    const long: Dir | 0 = this.held && this.time - this.heldSince >= HOLD ? this.held : 0;
    const d = [this.want, long].find((way) => way && ways.includes(way));
    this.want = 0;
    if (!d) return false;
    this.go(d);
    return true;
  }
}
