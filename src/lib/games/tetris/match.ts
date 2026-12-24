/**
 * 你對機器：兩個盤面、同一袋方塊、互送垃圾列。純規則，沒有畫面。
 * 一次 step() 是 1/60 秒；玩家的動作由外面直接叫 you.act()，機器自己動。
 */
import { createRng, type Rng } from '@/lib/kit/rng';
import { think, towards, type Placement, type ThinkOptions } from '@/lib/ai/agents/TetrisAgent';
import { TetrisCore, TICKS, type TetrisEvent, type TetrominoType } from '../TetrisCore';

export type Side = 'you' | 'machine';
export const other = (side: Side): Side => (side === 'you' ? 'machine' : 'you');

/** 一個會自己打的人（或機器）有多快、多常出錯 */
export interface Skill {
  /** 一塊從出現到放手平均幾格（60 格＝1 秒） */
  pace: number;
  /** 放歪的機率 */
  slip: number;
  /** 卡住發呆的機率，一次兩秒 */
  stall: number;
  think: ThinkOptions;
  hold: boolean;
}

export type Difficulty = 'rusty' | 'oiled' | 'full';
/** 三檔是同一顆腦袋，只差動作多快、手多不穩。勝率用模擬對局量過，見 match.test.ts */
export const DIFFICULTY: Record<Difficulty, Skill> = {
  rusty: { pace: 230, slip: 0.14, stall: 0.08, think: { depth: 1 }, hold: false },
  oiled: { pace: 86, slip: 0.05, stall: 0.01, think: { depth: 2 }, hold: true },
  full: { pace: 44, slip: 0.01, stall: 0, think: { depth: 3 }, hold: true },
};

const STALL_TICKS = 120;

export class Pilot {
  /** 正在想的這塊要放哪，畫面可以拿來畫 */
  plan: Placement | null = null;
  /** 這塊是放歪的／卡住的 */
  slipped = false;
  stalled = false;
  private piece = -1;
  private wait = 0;
  private gap = 4;

  constructor(
    private readonly core: TetrisCore,
    public skill: Skill,
    private readonly rng: Rng,
  ) {}

  update() {
    const { core } = this;
    if (core.gameOver || !core.current) return;
    if (core.history.length !== this.piece) this.look();
    if (--this.wait > 0) return;
    this.wait = this.gap;

    const piece = core.current;
    const action = this.plan ? towards(piece, this.plan) : 'hardDrop';
    const before = `${piece.type}${piece.rotation},${piece.x}`;
    core.act(action);
    // 被擋住轉不動、移不過去：放手，不要卡在那裡抖
    if (action !== 'hardDrop' && core.current && before === `${core.current.type}${core.current.rotation},${core.current.x}`) {
      const kept = core.events;
      core.act('hardDrop');
      core.events.unshift(...kept);
    }
  }

  private look() {
    const { core, skill, rng } = this;
    this.piece = core.history.length;
    const options = think(
      {
        board: core.board,
        current: core.current!.type,
        hold: core.hold,
        next: core.queue,
        canHold: skill.hold && core.canHold,
        pending: core.pending,
      },
      skill.think,
    );
    this.plan = options[0] ?? null;
    this.slipped = this.plan !== null && rng.chance(skill.slip);
    if (this.slipped) this.plan = slip(options, rng);
    this.stalled = rng.chance(skill.stall);

    const total = Math.max(6, skill.pace * rng.range(0.75, 1.25)) + (this.stalled ? STALL_TICKS : 0);
    const steps = this.plan ? 2 + Math.abs(this.plan.x - core.current!.x) + Number(this.plan.useHold) : 1;
    this.gap = Math.max(1, Math.min(9, Math.floor((total * 0.55) / steps)));
    this.wait = Math.max(1, Math.round(total - this.gap * steps));
  }
}

/** 多半是手滑偏一格，偶爾是真的看錯 */
function slip(options: Placement[], rng: Rng): Placement {
  const best = options[0];
  if (rng.chance(0.7)) {
    const beside = options.filter((o) => o.type === best.type && o.rotation === best.rotation && Math.abs(o.x - best.x) === 1);
    if (beside.length) return rng.pick(beside);
  }
  return options[Math.min(options.length - 1, rng.int(2, 7))];
}

export interface MatchEvent {
  side: Side;
  event: TetrisEvent | { kind: 'send'; rows: number; attack: number };
}

export interface MatchOptions {
  seed: number;
  difficulty: Difficulty | Skill;
  /** 有給就是由程式代打（自動示範、模擬對局） */
  demo?: Skill;
}

const COLS = 10;
/** 開局盤底鋪好的列數：長條一來就有得消 */
export const OPENING_ROWS = 4;
/** 送出去的垃圾要飛 0.7 秒，對方看得到、來得及抵銷 */
const FLIGHT = 42;
/** 每隔幾秒升一級，保證一局會結束 */
export const LEVEL_SECONDS = 22;

export class TetrisMatch {
  readonly you: TetrisCore;
  readonly machine: TetrisCore;
  readonly sent = { you: 0, machine: 0 };
  readonly hole: number;
  readonly pilot: Pilot;
  demo: Pilot | null;
  /** 這一邊先停著不動：示範時讓長條懸在溝上面，等人來放 */
  frozen: Side | null = null;
  private events: MatchEvent[] = [];
  ticks = 0;
  winner: Side | null = null;
  private readonly rng: Rng;
  private lastHole: number;

  constructor({ seed, difficulty, demo }: MatchOptions) {
    this.rng = createRng(seed);
    const opening = openingBag(this.rng);
    const make = () => new TetrisCore({ seed, fixedLevel: true, opening });
    this.you = make();
    this.machine = make();
    // 溝不開在最邊邊，兩側都看得到牆，才認得出是一條溝
    this.hole = this.lastHole = this.rng.int(1, COLS - 2);
    for (const core of [this.you, this.machine]) {
      core.reset();
      core.lay(OPENING_ROWS, this.hole);
    }
    this.pilot = new Pilot(this.machine, typeof difficulty === 'string' ? DIFFICULTY[difficulty] : difficulty, createRng(seed + 1));
    this.demo = demo ? new Pilot(this.you, demo, createRng(seed + 2)) : null;
  }

  core(side: Side) {
    return side === 'you' ? this.you : this.machine;
  }

  get seconds() {
    return this.ticks / TICKS;
  }

  get level() {
    return Math.min(20, 1 + Math.floor(this.seconds / LEVEL_SECONDS));
  }

  /** 把盤面吐出來的事件接進對戰：消行變成攻擊，頂到天花板就分出勝負 */
  private absorb(side: Side) {
    const core = this.core(side);
    const events = core.events;
    core.events = [];
    for (const event of events) {
      this.events.push({ side, event });
      if (event.kind === 'clear') {
        const rows = core.cancel(event.attack);
        if (rows > 0) {
          this.core(other(side)).receive(rows, this.nextHole(), FLIGHT);
          this.sent[side] += rows;
        }
        if (event.attack > 0) this.events.push({ side, event: { kind: 'send', rows, attack: event.attack } });
      }
      if (event.kind === 'over') this.winner ??= other(side);
    }
  }

  act(side: Side, action: Parameters<TetrisCore['act']>[0]) {
    if (this.winner) return;
    this.core(side).act(action);
    this.absorb(side);
  }

  /** 上次拿過之後發生的事 */
  drain(): MatchEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  step() {
    if (this.winner) return;
    this.ticks++;
    this.you.level = this.machine.level = this.level;
    for (const [side, pilot] of [['you', this.demo], ['machine', this.pilot]] as const) {
      if (side === this.frozen) continue;
      if (pilot) {
        pilot.update();
        this.absorb(side);
      }
      this.act(side, 'tick');
    }
  }

  /** 每一批垃圾的溝都換地方，但同一批在同一直行：等於又送對方一條溝 */
  private nextHole(): number {
    let hole = this.rng.int(0, COLS - 2);
    if (hole >= this.lastHole) hole++;
    return (this.lastHole = hole);
  }
}

/** 頭一袋的順序：不用 S、Z 開場，長條排在第 4～6 塊，讓人忍得到 */
function openingBag(rng: Rng): TetrominoType[] {
  const rest = rng.shuffle<TetrominoType>(['O', 'T', 'S', 'Z', 'J', 'L']);
  const calm = rest.findIndex((t) => t !== 'S' && t !== 'Z');
  [rest[0], rest[calm]] = [rest[calm], rest[0]];
  rest.splice(rng.int(3, 5), 0, 'I');
  return rest;
}
