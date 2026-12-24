/**
 * 共用核心：持珠帳本、狀態、抽籤。沒有畫面也沒有物理，可以在 node 裡空跑。
 * 各機台只寫自己的規則：珠子進了哪個洞會怎樣（land）、抽到的籤什麼時候兌現（play）。
 *
 * 兩種跑法共用同一套規則：
 *   core.shoot()                      直接用機率決定這一發進不進洞（文章裡的寫法、打一整年）
 *   core.launch() → core.land(洞)     珠子真的在釘子間掉，由物理決定進哪個洞（機台畫面）
 */

export type Phase = 'NORMAL' | 'JACKPOT' | 'ST';
export type Port = 'start' | 'tulip' | 'attacker' | 'chucker' | 'belly' | 'v' | 'vMiss';

/** 進洞那一瞬間抽好的東西。後面演什麼、演多久，都改不了它 */
export interface Draw {
  /** 0～65535 之間的一個整數 */
  n: number;
  /** 小於這個數就中 */
  limit: number;
  hit: boolean;
  /** 在哪個狀態抽的。通常時的籤不會拿到連莊區兌現 */
  phase: 'NORMAL' | 'ST';
  /** 中了有幾回合 */
  rounds: number;
  /** 打完進不進連莊區 */
  rush: boolean;
}

export interface MachineSpec {
  id: string;
  name: string;
  startBalls: number;
  insertAmount: number;
}

export interface PachinkoState {
  phase: Phase;
  balls: number;
  invested: number;
  totalLaunched: number;
  /** 這一串連莊中了幾次 */
  consecutiveWins: number;
  round: number;
  totalRounds: number;
  ballsInRound: number;
  /** 連莊區還剩幾轉 */
  stRemaining: number;
  /** 打完這次進不進連莊區 */
  rush: boolean;
  /** V 的門開著，等一顆珠子去賭（混合機） */
  vOpen: boolean;
  /** 這一回合有沒有珠子進 V（羽根機靠它續行） */
  vThisRound: boolean;
  /** 等著過 V 的那張籤 */
  pending: Draw | null;
}

export type PachinkoEvent =
  | 'insert' | 'reset' | 'empty' | 'launch' | 'miss'
  | 'land' | 'spin-miss' | 'jackpot' | 'round' | 'jackpot-end' | 'rush-in' | 'rush-fail'
  | 'v-open' | 'v-hit' | 'v-miss' | 'rush-end';

export interface Machine {
  spec: MachineSpec;
  /** 這個狀態下該瞄的洞，以及抓準力道時一發進洞的機率。釘子要調到和它一致 */
  aim(state: PachinkoState): { port: Port; odds: number };
  /** 珠子進洞：付珠子、需要的話抽一張籤。籤不會自己生效，要等 play */
  land(core: Core, port: Port): Draw | null;
  /** 演完了，兌現那張籤 */
  play(core: Core, draw: Draw): void;
  /** 沒有物理時，用機率走完一發 */
  shoot(core: Core): void;
}

export interface Core {
  readonly spec: MachineSpec;
  readonly machine: Machine;
  readonly state: PachinkoState;
  rng(): number;
  on(listener: (type: PachinkoEvent, state: PachinkoState) => void): void;
  emit(type: PachinkoEvent): void;
  insert(): void;
  reset(): void;
  /** 打出一顆。沒珠子回 false */
  launch(): boolean;
  /** 力道太小、從軌道滾回來的珠子不算打出去 */
  returnBall(): void;
  land(port: Port): Draw | null;
  play(draw: Draw): void;
  /** 打一發並立刻知道結果 */
  shoot(): void;
}

export const RANGE = 65536;
/** 機率 → 中獎範圍的上界。1/99.9 就是 0～655 這 656 個數 */
export const limitOf = (probability: number) => Math.round(probability * RANGE);

export interface WeightedRounds {
  rounds: number;
  weight: number;
}

export function pickRounds(table: WeightedRounds[], r: number): number {
  let left = r * table.reduce((sum, item) => sum + item.weight, 0);
  for (const item of table) {
    left -= item.weight;
    if (left < 0) return item.rounds;
  }
  return table[table.length - 1].rounds;
}

export function draw(
  core: Core,
  phase: Draw['phase'],
  limit: number,
  table: WeightedRounds[],
  rushProb: number,
): Draw {
  const n = Math.floor(core.rng() * RANGE);
  const hit = n < limit;
  // 沒中的籤沒有後續，不必多抽（打一整年時省很多）
  return {
    n, limit, hit, phase,
    rounds: hit ? pickRounds(table, core.rng()) : 0,
    rush: hit && core.rng() < rushProb,
  };
}

/** 開始大當：兩種數字機共用 */
export function openJackpot(core: Core, ticket: Draw) {
  const s = core.state;
  s.phase = 'JACKPOT';
  s.totalRounds = ticket.rounds;
  s.round = 1;
  s.ballsInRound = 0;
  s.rush = ticket.rush;
  s.consecutiveWins++;
  core.emit('jackpot');
}

export function backToNormal(core: Core) {
  const s = core.state;
  s.phase = 'NORMAL';
  s.consecutiveWins = 0;
  s.stRemaining = 0;
}

export function createCore(machine: Machine, rng: () => number = Math.random): Core {
  const { spec } = machine;
  const listeners: Array<(type: PachinkoEvent, state: PachinkoState) => void> = [];

  const fresh = (): PachinkoState => ({
    phase: 'NORMAL',
    balls: spec.startBalls,
    invested: spec.startBalls,
    totalLaunched: 0,
    consecutiveWins: 0,
    round: 0,
    totalRounds: 0,
    ballsInRound: 0,
    stRemaining: 0,
    rush: false,
    vOpen: false,
    vThisRound: false,
    pending: null,
  });
  const state = fresh();

  const core: Core = {
    spec,
    machine,
    state,
    rng,
    on: (listener) => void listeners.push(listener),
    emit(type) {
      for (const listener of listeners) listener(type, state);
    },
    insert() {
      state.balls += spec.insertAmount;
      state.invested += spec.insertAmount;
      core.emit('insert');
    },
    reset() {
      Object.assign(state, fresh());
      core.emit('reset');
    },
    launch() {
      if (state.balls <= 0) {
        core.emit('empty');
        return false;
      }
      state.balls--;
      state.totalLaunched++;
      core.emit('launch');
      return true;
    },
    returnBall() {
      state.balls++;
      state.totalLaunched--;
    },
    land(port) {
      const ticket = machine.land(core, port);
      core.emit('land');
      return ticket;
    },
    play: (ticket) => machine.play(core, ticket),
    shoot() {
      if (core.launch()) machine.shoot(core);
    },
  };
  return core;
}

/** 長期回收率：每打 100 顆，平均拿回幾顆 */
export const returnRate = (s: Pick<PachinkoState, 'balls' | 'invested' | 'totalLaunched'>) =>
  1 + (s.balls - s.invested) / s.totalLaunched;
