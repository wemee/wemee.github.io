/**
 * 兩種代打：亂動的，和照規則打的。之後訓練出來的 AI 也是實作 Driver，換上去就能打。
 */
import type { Rng } from '@/lib/kit/rng';
import { bodyOf, canSee, type BattleState, type Tank } from './TankCore';
import { action, at, Cell, DX, DY, inside, N, RULES, toLocal, dirToWorld, MID, TICKS, type Action, type Teams } from './rules';

export interface Driver {
  act(s: BattleState, id: number): Action;
}

export type BotKind = 'random' | 'rule';

export function createBot(kind: BotKind, rng: Rng): Driver {
  return kind === 'random' ? randomBot(rng) : ruleBot(rng);
}

function randomBot(rng: Rng): Driver {
  let dir: number | null = null;
  let left = 0;
  return {
    act() {
      if (left-- <= 0) {
        dir = rng.chance(0.15) ? null : rng.int(0, 3);
        left = rng.int(4, 24);
      }
      return action(dir, rng.chance(0.06));
    },
  };
}

/** 看到狀況之後，隔幾拍才反應得過來。人大約 5 拍（0.25 秒） */
const REACT = [5, 9] as const;

/** 偶爾恍神，多慢半拍以上 */
const LAPSE = 0.15;
/** 幾秒後往主堡推（先鋒、第二台、第三台），再乘上每台自己的耐性 */
const PUSH = [25, 55, 95];

function ruleBot(rng: Rng): Driver {
  // 個性：有的急、有的沉得住氣
  const patience = rng.range(0.7, 1.4);
  let still = { at: -1, since: 0 };
  let wander = { dir: 0, until: -1 };
  let field: number[] = [];
  let fieldAt = -99;
  let noise: number[] = [];
  let noiseAt = -999;
  let post = { x: 0, y: 0, until: -1 };
  const noticed = new Map<string, number>();

  /** 第一次看到之後要等反應時間；一離開視線就重算 */
  const ready = (s: BattleState, key: string) => {
    if (!noticed.has(key)) noticed.set(key, s.tick + rng.int(...REACT) + (rng.chance(LAPSE) ? rng.int(6, 14) : 0));
    return s.tick >= noticed.get(key)!;
  };

  return {
    act(s, id) {
      const me = s.tanks[id];
      if (!me.alive) return 0;
      const teams = s.teams.length as Teams;
      const [bx, by] = bodyOf(me);
      const seen = new Set<string>();
      const blocked = blockers(s, me);

      // 1. 站在紅圈裡：先跑再說
      if (s.strikes.some((k) => covers(k, me.x, me.y)) && ready(s, 'strike')) {
        const dir = escape(s, me, blocked);
        if (dir !== null) return s.cells[at(me.x + DX[dir], me.y + DY[dir])] === Cell.Brick ? action(face(me, dir), me.dir === dir) : action(dir);
      } else if (!s.strikes.some((k) => covers(k, me.x, me.y))) noticed.delete('strike');

      // 2. 有砲彈飛過來：正對著就對轟抵銷，不然往旁邊閃
      for (const b of s.shells) {
        if (b.team === me.team) continue;
        const gap = along(b.x, b.y, b.dir, bx, by);
        if (gap === null || gap > 9 || !clear(s, b.x, b.y, b.dir, gap)) continue;
        const key = `b${b.id}`;
        seen.add(key);
        if (!ready(s, key)) continue;
        const back = (b.dir + 2) % 4;
        if (me.dir === back && !me.reload) return action(null, true);
        const sides = rng.shuffle([(b.dir + 1) % 4, (b.dir + 3) % 4]).filter((d) => free(s, me, d, blocked));
        if (sides.length) return action(sides.includes(me.dir) ? me.dir : sides[0]);
        return action(face(me, back), me.dir === back);
      }

      // 3. 敵人在直線上
      let foe: { dir: number; gap: number } | null = null;
      for (const t of s.tanks) {
        if (!t.alive || t.team === me.team || !canSee(s, me.team, t)) continue;
        const [x, y] = bodyOf(t);
        for (let dir = 0; dir < 4; dir++) {
          const gap = along(bx, by, dir, x, y);
          if (gap === null || gap > 11 || !clear(s, bx, by, dir, gap) || friendBetween(s, me, dir, gap)) continue;
          const key = `t${t.id}`;
          seen.add(key);
          if (ready(s, key) && (!foe || gap < foe.gap)) foe = { dir, gap };
        }
      }
      for (const key of noticed.keys()) if (key !== 'strike' && !seen.has(key)) noticed.delete(key);
      if (foe && me.reload <= RULES.turn) return action(face(me, foe.dir), me.dir === foe.dir);
      // 還在裝填就別站在對方砲口上
      if (foe && !me.move) {
        const sides = [(foe.dir + 1) % 4, (foe.dir + 3) % 4].filter((d) => free(s, me, d, blocked));
        if (sides.length) return action(sides.includes(me.dir) ? me.dir : rng.pick(sides));
      }

      // 4. 打得到對方主堡（中間只隔磚牆也算）
      const siege = siegeDir(s, me, bx, by);
      const attacking = attacks(s, me, patience);
      if (siege !== null && attacking && !me.move) return action(face(me, siege), me.dir === siege);

      if (me.move) return 0;

      // 太久沒動也沒開砲（互頂、卡牆角）：隨便挑個走得動的方向晃一下，順便換目標
      const here = at(me.x, me.y);
      if (here !== still.at || me.reload) still = { at: here, since: s.tick };
      else if (s.tick - still.since > 70) {
        const ways = [0, 1, 2, 3].filter((d) => free(s, me, d, blocked));
        if (ways.length) wander = { dir: rng.pick(ways), until: s.tick + 14 };
        still.since = s.tick;
        post.until = fieldAt = noiseAt = -999;
      }
      if (s.tick < wander.until) return free(s, me, wander.dir, blocked) ? action(wander.dir) : 0;

      // 5. 移動：進攻的往對方主堡，守家的在家附近巡、有人闖進來就去攔
      if (s.tick - noiseAt > 160) {
        noise = Array.from({ length: N * N }, () => rng.range(0, 1.6));
        noiseAt = s.tick;
      }
      if (s.tick - fieldAt > 8) {
        fieldAt = s.tick;
        let goals: [number, number][];
        if (attacking) goals = siegeSpots(s, me.team);
        else {
          const forward = me.slot === 1 || me.slot === 2;
          const intruder = s.tanks
            .filter((t) => t.alive && t.team !== me.team && canSee(s, me.team, t) && toLocal(teams, me.team, t.x, t.y)[1] > N * 0.55)
            .map((t) => ({ t, far: Math.abs(t.x - me.x) + Math.abs(t.y - me.y) }))
            .sort((a, b) => a.far - b.far)[0]?.t;
          if (s.tick > post.until) {
            const spots: number[] = [];
            for (let i = 0; i < N * N; i++) {
              const [lx, ly] = toLocal(teams, me.team, i % N, Math.floor(i / N));
              if ((forward ? ly >= MID && ly < MID + 4 : ly >= N - 6 && ly < N - 2) && Math.abs(lx - MID) < (forward ? 9 : 6) && s.cells[i] !== Cell.Steel && s.cells[i] !== Cell.Brick) spots.push(i);
            }
            const i = spots.length ? rng.pick(spots) : at(me.x, me.y);
            post = { x: i % N, y: Math.floor(i / N), until: s.tick + rng.int(40, 100) };
          }
          goals = [[at(intruder?.x ?? post.x, intruder?.y ?? post.y), 0]];
        }
        field = flow(s, goals, noise);
      }
      let dir: number | null = null;
      let best = field[at(me.x, me.y)];
      // 照自己隊的方向順序挑，同分時兩隊才不會一邊偏前進、一邊偏後退
      for (let k = 0; k < 4; k++) {
        const d = dirToWorld(teams, me.team, k);
        const x = me.x + DX[d];
        const y = me.y + DY[d];
        if (!inside(x, y) || s.strikes.some((k) => covers(k, x, y))) continue;
        const cost = field[at(x, y)] + (blocked.has(at(x, y)) ? 6 : 0);
        if (cost < best) [best, dir] = [cost, d];
      }
      if (dir === null) return 0;
      const next = at(me.x + DX[dir], me.y + DY[dir]);
      if (s.cells[next] === Cell.Brick) return action(face(me, dir), me.dir === dir);
      // 隊友擋在前面：偶爾換個方向讓路，免得兩台互頂到天荒地老
      if (blocked.has(next)) return rng.chance(0.15) ? action(rng.int(0, 3)) : 0;
      return action(dir);
    },
  };
}

/** 還沒對準就轉過去；對準了就別再往前開 */
const face = (me: Tank, dir: number) => (me.dir === dir ? null : dir);
const covers = (k: { x: number; y: number }, x: number, y: number) => Math.abs(k.x - x) <= 1 && Math.abs(k.y - y) <= 1;

/** 中間兩台先在中場纏鬥，再一台一台往主堡推；第三台晚點出門，最後一台守到轟炸 */
function attacks(s: BattleState, me: Tank, patience: number): boolean {
  if (s.tick >= RULES.bombAt) return true;
  const sec = s.tick / TICKS / patience;
  if (me.slot === 1) return sec > PUSH[0];
  if (me.slot === 2) return sec > PUSH[1];
  if (me.slot === 0) return sec > PUSH[2];
  return !s.tanks.some((t) => t.alive && t.team === me.team && t.slot !== 3);
}

/** 從 (x, y) 往 dir 看，(tx, ty) 在前面幾格；不在這條線上回 null */
function along(x: number, y: number, dir: number, tx: number, ty: number): number | null {
  const gap = (tx - x) * DX[dir] + (ty - y) * DY[dir];
  const side = (tx - x) * DY[dir] + (ty - y) * DX[dir];
  return side === 0 && gap > 0 ? gap : null;
}

function clear(s: BattleState, x: number, y: number, dir: number, gap: number): boolean {
  for (let i = 1; i < gap; i++) {
    const cell = s.cells[at(x + DX[dir] * i, y + DY[dir] * i)];
    if (cell !== Cell.Empty && cell !== Cell.Grass) return false;
  }
  return true;
}

function friendBetween(s: BattleState, me: Tank, dir: number, gap: number): boolean {
  const [x, y] = bodyOf(me);
  return s.tanks.some((t) => {
    if (!t.alive || t === me || t.team !== me.team) return false;
    const far = along(x, y, dir, ...bodyOf(t));
    return far !== null && far < gap;
  });
}

function blockers(s: BattleState, me: Tank): Set<number> {
  const out = new Set<number>();
  for (const t of s.tanks) if (t.alive && t !== me) out.add(at(t.x, t.y)).add(at(t.fx, t.fy));
  return out;
}

function free(s: BattleState, me: Tank, dir: number, blocked: Set<number>): boolean {
  const x = me.x + DX[dir];
  const y = me.y + DY[dir];
  if (!inside(x, y) || blocked.has(at(x, y))) return false;
  const cell = s.cells[at(x, y)];
  return cell === Cell.Empty || cell === Cell.Grass;
}

/** 走最少步離開所有紅圈的第一步 */
function escape(s: BattleState, me: Tank, blocked: Set<number>): number | null {
  const teams = s.teams.length as Teams;
  const start = at(me.x, me.y);
  const first = new Map<number, number>([[start, -1]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % N;
    const y = Math.floor(i / N);
    if (!s.strikes.some((k) => covers(k, x, y))) return i === start ? null : first.get(i)!;
    for (let k = 0; k < 4; k++) {
      const d = dirToWorld(teams, me.team, k);
      const nx = x + DX[d];
      const ny = y + DY[d];
      const n = at(nx, ny);
      if (!inside(nx, ny) || first.has(n) || blocked.has(n)) continue;
      if (s.cells[n] === Cell.Steel || s.cells[n] === Cell.Base || s.cells[n] === Cell.Brick) continue;
      first.set(n, i === start ? d : first.get(i)!);
      queue.push(n);
    }
  }
  return null;
}

const SIEGE_RANGE = 7;

function siegeDir(s: BattleState, me: Tank, x: number, y: number): number | null {
  for (const [team, base] of s.teams.entries()) {
    if (team === me.team || base.out) continue;
    for (let dir = 0; dir < 4; dir++) {
      const gap = along(x, y, dir, base.x, base.y);
      if (gap === null || gap > SIEGE_RANGE || friendBetween(s, me, dir, gap)) continue;
      let steel = false;
      for (let i = 1; i < gap; i++) steel ||= s.cells[at(x + DX[dir] * i, y + DY[dir] * i)] === Cell.Steel;
      if (!steel) return dir;
    }
  }
  return null;
}

/** 打得到對方主堡的位置，隔越多磚越不划算 */
function siegeSpots(s: BattleState, team: number): [number, number][] {
  const spots: [number, number][] = [];
  for (const [i, base] of s.teams.entries()) {
    if (i === team || base.out) continue;
    for (let dir = 0; dir < 4; dir++) {
      let bricks = 0;
      for (let far = 1; far <= SIEGE_RANGE; far++) {
        const x = base.x + DX[dir] * far;
        const y = base.y + DY[dir] * far;
        if (!inside(x, y) || s.cells[at(x, y)] === Cell.Steel) break;
        if (s.cells[at(x, y)] === Cell.Brick) bricks += s.hp[at(x, y)];
        else spots.push([at(x, y), bricks * 3]);
      }
    }
  }
  return spots;
}

/** 每一格走到目標要多久（磚牆要先打掉，所以比較貴） */
function flow(s: BattleState, goals: [number, number][], noise: number[]): number[] {
  const cost = new Array<number>(N * N).fill(Infinity);
  const heap: [number, number][] = [];
  const push = (i: number, c: number) => {
    if (c >= cost[i]) return;
    cost[i] = c;
    let k = heap.push([c, i]) - 1;
    while (k && heap[(k - 1) >> 1][0] > heap[k][0]) {
      const p = (k - 1) >> 1;
      [heap[k], heap[p]] = [heap[p], heap[k]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ; ) {
        let c = 2 * k + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[k][0] <= heap[c][0]) break;
        [heap[k], heap[c]] = [heap[c], heap[k]];
        k = c;
      }
    }
    return top;
  };
  for (const [i, c] of goals) push(i, c);
  while (heap.length) {
    const [c, i] = pop();
    if (c > cost[i]) continue;
    // 從目標往回推：離開 i 這格要付的，是「走進 i」的代價
    const enter = c + 1 + noise[i] + (s.cells[i] === Cell.Brick ? s.hp[i] * 4 : 0);
    for (let d = 0; d < 4; d++) {
      const x = (i % N) + DX[d];
      const y = Math.floor(i / N) + DY[d];
      if (!inside(x, y)) continue;
      const cell = s.cells[at(x, y)];
      if (cell !== Cell.Steel && cell !== Cell.Base) push(at(x, y), enter);
    }
  }
  return cost;
}
