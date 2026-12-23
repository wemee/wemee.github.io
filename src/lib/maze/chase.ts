/**
 * 跑給水追（純規則）。蟋蟀在左上角，出口在右下角，水從牠背後灌進來。
 * 水每條路同時走，所以它到出口的時間就是最短路；牠只能選一條，選錯了水會先過岔路口。
 * 操作只有選方向：沿著路自己跑，到岔路才停下來等你選。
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

export const exits = (m: Maze, c: number): Dir[] => DIRS.filter((d) => m.cells[c] & d);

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
  heading: Dir | 0 = 0;
  /** 先按好、還沒用到的方向 */
  want: Dir | 0 = 0;
  time = 0;
  /** 走了幾格（含冤枉路） */
  steps = 0;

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
  get stopped() {
    return this.at === this.to;
  }

  steer(d: Dir): void {
    if (this.state === 'ready') {
      if (!(this.maze.cells[this.at] & d)) return;
      this.state = 'running';
    }
    if (this.state !== 'running') return;
    if (!this.stopped && d === opposite(this.heading as Dir)) {
      // 掉頭馬上生效，不必等走到格子中間
      [this.at, this.to] = [this.to, this.at];
      this.part = 1 - this.part;
      this.heading = d;
      this.want = 0;
      return;
    }
    const ways = exits(this.maze, this.at);
    // 死路底只有一條路出去，按哪個方向都當成要出去
    this.want = this.stopped && ways.length === 1 ? ways[0] : d;
    // 停著就立刻出發，連按兩下時第二下才不會蓋掉第一下
    if (this.stopped) this.leave();
  }

  step(dt: number): void {
    if (this.state !== 'running') return;
    this.time += dt;
    let left = this.tempo.run * dt;
    while (left > 0) {
      if (this.stopped && !this.leave()) break;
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

  /** 站在格子中間，決定往哪走。回傳有沒有出發 */
  private leave(): boolean {
    const ways = exits(this.maze, this.at);
    let d: Dir | 0 = 0;
    if (this.want && ways.includes(this.want)) {
      d = this.want;
      this.want = 0;
    } else if (this.heading && ways.length === 2) {
      d = ways.find((way) => way !== opposite(this.heading as Dir)) ?? 0;
    }
    this.heading = d;
    if (!d) {
      this.want = 0;
      return false;
    }
    this.to = neighbor(this.maze, this.at, d);
    return true;
  }
}
