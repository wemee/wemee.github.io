/**
 * 新版下樓梯的規則（純邏輯，沒有 DOM）。一個 core 是一個人在一棟樓裡往下跑。
 * 舊版的 StairsGameCore 和訓練好的模型綁在一起，不能動，所以另開這一份。
 *
 * 鏡頭只看時間往下捲，和人做了什麼無關：兩個 core 用同一棟樓、同步走，畫面永遠對得上。
 */
import { GameCore, type StepResult } from '../core/GameCore';
import { BODY, CAM_START, GAP, GLASS, HELL, OPENING, SHAFT, boardX, boardY, createBuilding, storeyOf, type Board, type Building } from './building';

export { BODY, CAM_START, GLASS };

/** 看得到的高度：上面是玻璃，下面是掉出去 */
export const FIELD = 600;
export const MAX_HP = 10;
/** 身體半寬（撞牆用）與腳的半寬（踩不踩得到用） */
const HALF = 13;
const FOOT = 9;

const RUN = 4.3;
const ACCEL = 0.85;
const GRAVITY = 0.42;
const MAX_FALL = 11;
const BED_JUMP = 8.6;
const BELT = 1.7;
/** 紙箱撐幾步 */
const BOX_STEPS = 24;
const SAFE_STEPS = 55;
/** 頭離玻璃尖這麼近還沒被刺到，落地時算「好險」 */
export const CLOSE = 40;

export const DAMAGE = { glass: 4, cactus: 3, fall: 5 } as const;
export type Cause = keyof typeof DAMAGE;

const SCROLL_START = 1.22;
const SCROLL_GROWTH = 1.105;
const SCROLL_MAX = 4.2;
/** 遮雨棚把人彈多高 */
const AWNING_JUMP = 17;

export type Dir = -1 | 0 | 1;

export interface Runner {
  x: number;
  /** 腳底 */
  y: number;
  vx: number;
  vy: number;
  /** 站在哪一塊上（row 與排內第幾塊），null 是在空中 */
  on: Board | null;
  hp: number;
  /** 還有幾步不會受傷 */
  safe: number;
  /** 正在踩的紙箱還能撐幾步 */
  box: number;
  /** 最後踩到的那一塊（彈在床墊上時也算） */
  last: Board | null;
  /** 不會再接住人的踏板：踩扁的紙箱、被玻璃壓穿的那一塊 */
  gone: Board[];
  /** 踩過最深的一排 */
  deepest: number;
  /** 離開上一塊之後，頭離玻璃尖最近的距離 */
  nearest: number;
  dead: Cause | null;
}

export type StairwellEvent =
  | { type: 'land'; board: Board; speed: number; fresh: boolean; heal: number }
  | { type: 'close'; distance: number }
  | { type: 'hurt'; cause: Cause }
  | { type: 'crush'; board: Board }
  | { type: 'leave'; board: Board }
  | { type: 'awning' }
  | { type: 'storey'; storey: number }
  | { type: 'die'; cause: Cause };

export interface StairwellState extends Runner {
  cam: number;
  t: number;
  storey: number;
}

/** 鏡頭每步往下多少。開場那一砸收回去才開始動，再慢慢起步 */
export function scrollSpeed(cam: number, t: number): number {
  const rows = Math.max(0, (cam - CAM_START) / GAP);
  return Math.min(SCROLL_START * SCROLL_GROWTH ** (rows / 10), SCROLL_MAX) * Math.min(Math.max((t - OPENING.at - OPENING.hold) / 90, 0), 1);
}

export const createRunner = (): Runner => ({
  x: 96,
  y: boardY(0),
  vx: 0,
  vy: 0,
  on: null,
  hp: MAX_HP,
  safe: 0,
  box: 0,
  last: null,
  gone: [],
  deepest: 0,
  nearest: Infinity,
  dead: null,
});

export const cloneRunner = (r: Runner): Runner => ({ ...r, gone: r.gone.slice() });

const supports = (board: Board, x: number, t: number) => {
  const left = boardX(board, t);
  return x > left - FOOT && x < left + board.width + FOOT;
};

/** 把一個人往前推一步。t、cam 是這一步「之後」的時間與鏡頭；AI 預想未來時用的是同一份 */
export function advance(
  r: Runner,
  dir: Dir,
  building: Building,
  cam: number,
  t: number,
  emit?: (event: StairwellEvent) => void,
): void {
  if (r.dead) return;
  if (r.safe > 0) r.safe--;

  const hurt = (cause: Cause) => {
    r.hp = Math.max(0, r.hp - DAMAGE[cause]);
    r.safe = SAFE_STEPS;
    emit?.({ type: 'hurt', cause });
    if (r.hp === 0) {
      r.dead = cause;
      emit?.({ type: 'die', cause });
    }
  };

  // ── 左右 ──
  const want = dir * RUN - r.vx;
  r.vx += Math.min(Math.max(want, -ACCEL), ACCEL);
  let x = r.x + r.vx;
  if (r.on?.kind === 'treadmill') x += r.on.dir * BELT;
  if (r.on?.kind === 'lift') x += boardX(r.on, t) - boardX(r.on, t - 1);
  if (x < HALF || x > SHAFT - HALF) {
    x = Math.min(Math.max(x, HALF), SHAFT - HALF);
    r.vx = 0;
  }
  r.x = x;

  // ── 上下 ──
  if (r.on) {
    const board = r.on;
    if (board.kind === 'box' && --r.box <= 0) {
      r.gone.push(board);
      r.on = null;
      emit?.({ type: 'crush', board });
    } else if (!supports(board, x, t)) {
      r.on = null;
      emit?.({ type: 'leave', board });
    }
  }
  if (!r.on) {
    const before = r.y;
    r.vy = Math.min(r.vy + GRAVITY, MAX_FALL);
    r.y += r.vy;
    if (r.vy > 0) {
      const first = Math.max(0, Math.ceil((before - boardY(0)) / GAP - 1e-9));
      const last = Math.floor((r.y - boardY(0)) / GAP);
      for (let n = first; n <= last && !r.on; n++) {
        const board = building.row(n).find((b) => !r.gone.includes(b) && supports(b, x, t));
        if (board) land(r, board, hurt, emit);
        if (r.dead) return;
      }
    }
  }

  // ── 天花板 ──
  const gap = r.y - BODY - (cam + GLASS + building.sag(t));
  if (gap < 0) {
    r.nearest = Infinity;
    // 不管有沒有扣血都會被壓下去，穿過腳下這一塊；不然會卡在板子和玻璃中間
    if (r.last && !r.gone.includes(r.last)) r.gone.push(r.last);
    r.on = null;
    r.vy = Math.max(r.vy, 2.5);
    if (r.safe === 0) hurt('glass');
  } else if (r.safe === 0) {
    r.nearest = Math.min(r.nearest, gap);
  }
  if (r.dead) return;

  // ── 掉出畫面：樓下的遮雨棚會接一次，血不夠就接不住 ──
  if (r.y > cam + FIELD + 14 && r.vy > 0) {
    if (r.hp > DAMAGE.fall) {
      hurt('fall');
      r.y = cam + FIELD + 14;
      r.vy = -AWNING_JUMP;
      r.on = null;
      r.nearest = Infinity;
      emit?.({ type: 'awning' });
    } else {
      r.hp = 0;
      r.dead = 'fall';
      emit?.({ type: 'die', cause: 'fall' });
    }
  }
  if (r.gone.length > 6) r.gone.shift();
}

function land(r: Runner, board: Board, hurt: (cause: Cause) => void, emit?: (event: StairwellEvent) => void) {
  const speed = r.vy;
  const fresh = board.row > r.deepest;
  const close = fresh && r.nearest < CLOSE;
  const before = storeyOf(r.deepest);
  r.y = board.y;
  r.vy = 0;
  r.last = board;
  if (fresh) r.deepest = board.row;

  let heal = 0;
  if (fresh && board.kind !== 'cactus') heal = 1;
  if (close) heal++;
  r.hp = Math.min(MAX_HP, r.hp + heal);
  // 垃圾倒掉了，一身輕：不要讓人在慶祝的時候死掉
  if (before < HELL && storeyOf(r.deepest) >= HELL) r.hp = MAX_HP;
  emit?.({ type: 'land', board, speed, fresh, heal });
  if (close) emit?.({ type: 'close', distance: r.nearest });
  if (storeyOf(r.deepest) > before) emit?.({ type: 'storey', storey: storeyOf(r.deepest) });
  r.nearest = Infinity;

  if (board.kind === 'cactus' && r.safe === 0) hurt('cactus');
  if (board.kind === 'bed') {
    r.vy = -BED_JUMP;
  } else {
    r.on = board;
    r.box = BOX_STEPS;
  }
}

export class StairwellCore extends GameCore<StairwellState, Dir> {
  building: Building;
  you = createRunner();
  cam = CAM_START;
  t = 0;
  /** 這一步發生的事，給畫面與聲音用 */
  events: StairwellEvent[] = [];

  constructor(building: Building | number = 0) {
    super();
    this.building = typeof building === 'number' ? createBuilding(building) : building;
    this.reset();
  }

  setSeed(seed: number): void {
    this.building = createBuilding(seed);
  }

  reset(): StairwellState {
    this.you = createRunner();
    this.you.on = this.you.last = this.building.row(0)[0];
    this.cam = CAM_START;
    this.t = 0;
    this.events = [];
    return this.getState();
  }

  step(dir: Dir): StepResult<StairwellState> {
    this.events = [];
    const before = this.you.deepest;
    if (!this.you.dead) {
      this.t++;
      this.cam += scrollSpeed(this.cam, this.t);
      advance(this.you, dir, this.building, this.cam, this.t, (event) => this.events.push(event));
    }
    return {
      observation: this.getState(),
      reward: this.you.deepest - before,
      terminated: this.you.dead !== null,
      truncated: false,
    };
  }

  /** 人出局之後鏡頭自己往下走。pace 是 1 的時候，和還活著的人走的 step() 完全同步 */
  scroll(pace = 1): void {
    this.t++;
    this.cam += scrollSpeed(this.cam, this.t) * pace;
  }

  get storey(): number {
    return storeyOf(this.you.deepest);
  }

  getState(): StairwellState {
    return { ...this.you, cam: this.cam, t: this.t, storey: this.storey };
  }
}
