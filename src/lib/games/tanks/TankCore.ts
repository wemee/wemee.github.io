/**
 * 坦克攻堡的規則：純邏輯，不碰畫面。一次 step() 收「所有坦克」這一拍的動作。
 *
 * 公平的關鍵：同一拍裡誰先算都不能有差。所以每一段都是先看完全部、再一起結算，
 * 搶同一格就誰都不准進。測試會把兩隊對調重打一次，結果必須剛好對調。
 */
import { GameCore, type StepResult } from '../core/GameCore';
import { createRng, type Rng } from '@/lib/kit/rng';
import { makeMap, ringOf } from './map';
import { at, Cell, DX, DY, dirToWorld, HOUSE, inside, LAWS, MID, N, RULES, toWorld, type Action, type Law, type LawName, type Teams } from './rules';

export interface Tank {
  id: number;
  team: number;
  /** 隊裡第幾台，0～3，自己的角度從左到右 */
  slot: number;
  /** 現在這格；移動中是「要去的那格」，出發的那格在 fx、fy，兩格都算佔住 */
  x: number;
  y: number;
  fx: number;
  fy: number;
  dir: number;
  /** 以下都是「還剩幾拍」 */
  move: number;
  turn: number;
  reload: number;
  reveal: number;
  /** 無敵。平常都是 0，只有真人剛接手隊友時才有；訓練用的規則沒有這一項 */
  shield: number;
  alive: boolean;
}

export interface Shell { id: number; owner: number; team: number; x: number; y: number; dir: number }
export interface Strike { x: number; y: number; left: number }
export interface Team { x: number; y: number; hp: number; out: boolean }

export type Reason = 'base' | 'tanks' | 'time' | 'both';

export interface BattleState {
  [key: string]: unknown;
  tick: number;
  law: Law;
  teams: Team[];
  tanks: Tank[];
  shells: Shell[];
  strikes: Strike[];
  cells: number[];
  /** 磚牆還能挨幾發 */
  hp: number[];
  over: boolean;
  /** 贏的隊；平手是 null */
  winner: number | null;
  reason: Reason | null;
}

/** 這一拍發生的事，給畫面與音效用，不影響規則 */
export type BattleEvent =
  | { type: 'fire'; tank: number; x: number; y: number; dir: number }
  | { type: 'hit'; what: 'brick' | 'steel' | 'edge' | 'friend' | 'shell' | 'own' | 'block'; x: number; y: number; dir: number }
  | { type: 'kill'; tank: number; x: number; y: number; by: number[] }
  | { type: 'base'; team: number; x: number; y: number; hp: number; by: number[] }
  | { type: 'warn' | 'bomb'; x: number; y: number }
  | { type: 'phase'; phase: 'fast' | 'bomb' }
  | { type: 'out'; team: number }
  | { type: 'end' };

/** 砲彈與炸彈眼中，坦克在哪一格：走過一半才算到了下一格，跟畫面上看到的一致 */
export const bodyOf = (t: Tank): [number, number] => (t.move * 2 > RULES.move ? [t.fx, t.fy] : [t.x, t.y]);

export class TankCore extends GameCore<BattleState, Action[]> {
  readonly teams: Teams;
  readonly law: Law;
  private rng: Rng;
  private state!: BattleState;
  private events: BattleEvent[] = [];
  private nextShell = 0;
  private nextBomb = 0;
  /** 主堡與那圈磚牆：炸不到 */
  private safe = new Set<number>();

  constructor(config: { seed?: number; teams?: Teams; law?: LawName } = {}) {
    super(config);
    this.teams = config.teams ?? 2;
    this.law = LAWS[config.law ?? HOUSE];
    this.rng = createRng(config.seed);
    this.reset();
  }

  override setSeed(seed: number): void {
    this.rng = createRng(seed);
  }

  reset(): BattleState {
    const cells = makeMap(this.rng, this.teams, this.law.gate);
    this.currentStep = 0;
    this.nextShell = 0;
    this.nextBomb = RULES.bombAt;
    this.safe.clear();
    const teams: Team[] = [];
    const tanks: Tank[] = [];
    for (let team = 0; team < this.teams; team++) {
      const [x, y] = toWorld(this.teams, team, MID, N - 1);
      teams.push({ x, y, hp: this.law.baseHp, out: false });
      this.safe.add(at(x, y));
      for (const [lx, ly] of ringOf()) this.safe.add(at(...toWorld(this.teams, team, lx, ly)));
      RULES.spawns.forEach((lx, slot) => {
        const [sx, sy] = toWorld(this.teams, team, lx, N - 1);
        tanks.push({
          id: tanks.length, team, slot, x: sx, y: sy, fx: sx, fy: sy, dir: dirToWorld(this.teams, team, 0),
          move: 0, turn: 0, reload: 0, reveal: 0, shield: 0, alive: true,
        });
      });
    }
    this.state = {
      tick: 0, law: this.law, teams, tanks, shells: [], strikes: [], cells,
      hp: cells.map((c) => (c === Cell.Brick ? RULES.brickHp : 0)),
      over: false, winner: null, reason: null,
    };
    return this.state;
  }

  /** 回傳的是活的物件，不要改它；要留存就自己複製 */
  getState(): BattleState {
    return this.state;
  }

  /** 讓這台無敵幾拍 */
  protect(id: number, ticks: number): void {
    this.state.tanks[id].shield = ticks;
  }

  /** 獎勵在訓練那邊算，這裡一律 0 */
  step(actions: Action[]): StepResult<BattleState> {
    const s = this.state;
    this.events = [];
    if (!s.over) {
      s.tick = ++this.currentStep;
      if (s.tick === RULES.fastAt) this.events.push({ type: 'phase', phase: 'fast' });
      if (s.tick === RULES.bombAt) this.events.push({ type: 'phase', phase: 'bomb' });
      this.cool();
      this.drive(actions);
      this.fire(actions);
      this.hitTanks();
      if (s.tick % RULES.shell === 0) this.fly();
      this.bombard();
      this.judge();
    }
    return { observation: s, reward: 0, terminated: s.over, truncated: false, info: { events: this.events } };
  }

  private cool() {
    for (const t of this.state.tanks) {
      if (t.reload) t.reload--;
      if (t.turn) t.turn--;
      if (t.reveal) t.reveal--;
      if (t.shield) t.shield--;
      if (t.move && --t.move === 0) [t.fx, t.fy] = [t.x, t.y];
    }
  }

  private drive(actions: Action[]) {
    const s = this.state;
    const taken = new Set<number>();
    for (const t of s.tanks) if (t.alive) taken.add(at(t.x, t.y)).add(at(t.fx, t.fy));
    const claims = new Map<number, Tank[]>();
    for (const t of s.tanks) {
      const dir = (actions[t.id] >> 1) - 1;
      if (!t.alive || t.move || t.turn || !(dir >= 0)) continue;
      if (dir !== t.dir) {
        t.dir = dir;
        t.turn = RULES.turn;
        continue;
      }
      const x = t.x + DX[dir];
      const y = t.y + DY[dir];
      if (!inside(x, y) || taken.has(at(x, y))) continue;
      const cell = s.cells[at(x, y)];
      if (cell === Cell.Empty || cell === Cell.Grass) claims.set(at(x, y), [...(claims.get(at(x, y)) ?? []), t]);
    }
    for (const list of claims.values()) {
      if (list.length > 1) continue;
      const [t] = list;
      t.x += DX[t.dir];
      t.y += DY[t.dir];
      t.move = RULES.move;
    }
  }

  private fire(actions: Action[]) {
    const s = this.state;
    for (const t of s.tanks) {
      if (!t.alive || t.reload || !(actions[t.id] & 1)) continue;
      const [x, y] = bodyOf(t);
      s.shells.push({ id: this.nextShell++, owner: t.id, team: t.team, x, y, dir: t.dir });
      t.reload = s.tick >= RULES.fastAt ? RULES.reloadFast : RULES.reload;
      t.reveal = RULES.reveal;
      this.events.push({ type: 'fire', tank: t.id, x, y, dir: t.dir });
    }
  }

  /** 砲彈和坦克在同一格：打中敵人就炸，打中隊友只是被擋下來 */
  private hitTanks() {
    const s = this.state;
    const spent = new Set<Shell>();
    for (const t of s.tanks) {
      if (!t.alive) continue;
      const [x, y] = bodyOf(t);
      const inCell = s.shells.filter((b) => b.x === x && b.y === y && b.owner !== t.id);
      if (!inCell.length) continue;
      for (const b of inCell) spent.add(b);
      const hostile = inCell.filter((b) => b.team !== t.team);
      if (hostile.length && t.shield) this.events.push({ type: 'hit', what: 'block', x, y, dir: hostile[0].dir });
      else if (hostile.length) this.kill(t, hostile.map((b) => b.owner));
      else this.events.push({ type: 'hit', what: 'friend', x, y, dir: inCell[0].dir });
    }
    this.remove(spent);
  }

  private fly() {
    const s = this.state;
    const spent = new Set<Shell>();
    const clash = (x: number, y: number, dir: number) => this.events.push({ type: 'hit', what: 'shell', x, y, dir });

    // 迎面對射、剛好交換位置的，也算撞上
    const from = new Map<number, Shell[]>();
    for (const b of s.shells) from.set(at(b.x, b.y), [...(from.get(at(b.x, b.y)) ?? []), b]);
    for (const b of s.shells) {
      const x = b.x + DX[b.dir];
      const y = b.y + DY[b.dir];
      if (!inside(x, y)) continue;
      if (from.get(at(x, y))?.some((o) => o.team !== b.team && o.dir === (b.dir + 2) % 4)) {
        spent.add(b);
        clash((b.x + x) / 2, (b.y + y) / 2, b.dir);
      }
    }
    this.remove(spent);

    const wall = new Map<number, number>();
    const siege = new Map<number, number[]>();
    for (const b of s.shells) {
      const { dir } = b;
      const x = (b.x += DX[dir]);
      const y = (b.y += DY[dir]);
      const cell = inside(x, y) ? s.cells[at(x, y)] : -1;
      if (cell === Cell.Empty || cell === Cell.Grass) continue;
      spent.add(b);
      if (cell === Cell.Brick) {
        wall.set(at(x, y), (wall.get(at(x, y)) ?? 0) + 1);
        this.events.push({ type: 'hit', what: 'brick', x, y, dir });
      } else if (cell === Cell.Base) {
        const team = s.teams.findIndex((t) => t.x === x && t.y === y);
        if (team === b.team || s.teams[team].out || !s.law.siege) this.events.push({ type: 'hit', what: 'own', x, y, dir });
        else siege.set(team, [...(siege.get(team) ?? []), b.owner]);
      } else this.events.push({ type: 'hit', what: cell < 0 ? 'edge' : 'steel', x, y, dir });
    }
    this.remove(spent);
    for (const [i, hits] of wall) {
      s.hp[i] = Math.max(s.hp[i] - hits, 0);
      if (!s.hp[i]) s.cells[i] = Cell.Empty;
    }
    for (const [team, by] of siege) {
      const t = s.teams[team];
      t.hp = Math.max(t.hp - by.length, 0);
      this.events.push({ type: 'base', team, x: t.x, y: t.y, hp: t.hp, by });
    }

    this.hitTanks();

    const meet = new Map<number, Shell[]>();
    for (const b of s.shells) meet.set(at(b.x, b.y), [...(meet.get(at(b.x, b.y)) ?? []), b]);
    for (const list of meet.values()) {
      if (!list.some((b) => b.team !== list[0].team)) continue;
      for (const b of list) spent.add(b);
      clash(list[0].x, list[0].y, list[0].dir);
    }
    this.remove(spent);
  }

  private bombard() {
    const s = this.state;
    if (s.tick >= this.nextBomb) {
      const [slow, quick] = RULES.bombEvery;
      const t = (s.tick - RULES.bombAt) / (RULES.endAt - RULES.bombAt);
      this.nextBomb = s.tick + Math.round(slow + (quick - slow) * t);
      const x = this.rng.int(0, N - 1);
      const y = this.rng.int(0, N - 1);
      const spots = new Set<number>();
      for (let team = 0; team < this.teams; team++) spots.add(at(...toWorld(this.teams, team, x, y)));
      for (const i of spots) {
        const spot = { x: i % N, y: Math.floor(i / N) };
        s.strikes.push({ ...spot, left: RULES.bombWarn });
        this.events.push({ type: 'warn', ...spot });
      }
    }
    const landed = s.strikes.filter((k) => --k.left <= 0);
    if (!landed.length) return;
    s.strikes = s.strikes.filter((k) => k.left > 0);
    for (const k of landed) {
      this.events.push({ type: 'bomb', x: k.x, y: k.y });
      for (let y = k.y - 1; y <= k.y + 1; y++) for (let x = k.x - 1; x <= k.x + 1; x++) {
        const i = at(x, y);
        if (!inside(x, y) || this.safe.has(i) || s.cells[i] === Cell.Steel) continue;
        s.cells[i] = Cell.Empty;
        s.hp[i] = 0;
      }
    }
    for (const t of s.tanks) {
      const [x, y] = bodyOf(t);
      if (t.alive && !t.shield && landed.some((k) => Math.abs(k.x - x) <= 1 && Math.abs(k.y - y) <= 1)) this.kill(t, []);
    }
  }

  private judge() {
    const s = this.state;
    const alive = s.teams.map((_, team) => s.tanks.filter((t) => t.alive && t.team === team).length);
    const before = s.teams.flatMap((t, i) => (t.out ? [] : [i]));
    const fallen = before.filter((i) => s.teams[i].hp === 0 || alive[i] === 0);
    for (const i of fallen) {
      s.teams[i].out = true;
      this.events.push({ type: 'out', team: i });
    }
    const left = before.filter((i) => !s.teams[i].out);
    const byBase = fallen.some((i) => s.teams[i].hp === 0);

    if (left.length === 1) this.end(left[0], byBase ? 'base' : 'tanks');
    // 同一拍一起倒，或時間到：先比主堡血量，再比剩幾台，都一樣就平手
    else if (left.length === 0) this.end(this.compare(before, alive), 'both');
    else if (s.tick >= RULES.endAt) this.end(this.compare(left, alive), 'time');

    // 主堡沒了，那一隊剩下的坦克也一起報廢（比完存活數才清）
    for (const i of fallen) for (const t of s.tanks) if (t.team === i && t.alive) this.kill(t, []);
  }

  private compare(teams: number[], alive: number[]): number | null {
    const score = (i: number) => this.state.teams[i].hp * 100 + alive[i];
    const top = Math.max(...teams.map(score));
    const best = teams.filter((i) => score(i) === top);
    return best.length === 1 ? best[0] : null;
  }

  private end(winner: number | null, reason: Reason) {
    Object.assign(this.state, { over: true, winner, reason });
    this.events.push({ type: 'end' });
  }

  private kill(t: Tank, by: number[]) {
    const [x, y] = bodyOf(t);
    t.alive = false;
    this.events.push({ type: 'kill', tank: t.id, x, y, by });
  }

  private remove(spent: Set<Shell>) {
    if (spent.size) this.state.shells = this.state.shells.filter((b) => !spent.has(b));
    spent.clear();
  }
}

/** 這一隊看不看得到這台：草叢裡的要靠很近、或它剛開過砲 */
export function canSee(s: BattleState, team: number, t: Tank): boolean {
  if (t.team === team || t.reveal) return true;
  const [x, y] = bodyOf(t);
  if (s.cells[at(x, y)] !== Cell.Grass) return true;
  return s.tanks.some(
    (o) => o.alive && o.team === team && Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) <= RULES.sight,
  );
}
