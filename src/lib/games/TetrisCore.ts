/**
 * 俄羅斯方塊的規則：SRS 旋轉、7-bag、Hold、落地緩衝、消行停頓、垃圾列。
 * 沒有 DOM。時間以 1/60 秒為一格，step('tick') 走一格；其他動作不花時間，可以在同一格連做好幾個。
 *
 * 盤面最上面有 HIDDEN 列是看不到的，方塊從那裡進場、垃圾列把東西頂上去也會先頂到那裡。
 * 對外的 board／y 座標一律包含這幾列，畫面自己扣掉。
 */
import { GameCore, type GameCoreConfig, type GameObservation, type StepResult } from './core/GameCore';

export type TetrominoType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export type TetrisAction =
  | 'left' | 'right' | 'softDrop' | 'hardDrop' | 'rotateCW' | 'rotateCCW' | 'hold' | 'tick';

/** 低 4 位是種類（0 空、1～7 方塊、8 垃圾），高 4 位是和哪一邊連著（上 1 右 2 下 4 左 8），給畫面用 */
export type Cell = number;
export const GARBAGE = 8;
export const kindOf = (cell: Cell) => cell & 15;
export const linksOf = (cell: Cell) => cell >> 4;

export const TETROMINO_TYPES: TetrominoType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
export const TYPE_INDEX: Record<TetrominoType, number> = { I: 1, O: 2, T: 3, S: 4, Z: 5, J: 6, L: 7 };

export const HIDDEN = 4;
export const TICKS = 60;

/** 出生方向的形狀，外框大小就是 SRS 的旋轉中心 */
export const SHAPES: Record<TetrominoType, string[]> = {
  I: ['....', '####', '....', '....'],
  O: ['##', '##'],
  T: ['.#.', '###', '...'],
  S: ['.##', '##.', '...'],
  Z: ['##.', '.##', '...'],
  J: ['#..', '###', '...'],
  L: ['..#', '###', '...'],
};

export type Point = readonly [x: number, y: number];

function rotations(type: TetrominoType): Point[][] {
  const size = SHAPES[type].length;
  let cells: Point[] = SHAPES[type].flatMap((row, y) => [...row].flatMap((c, x): Point[] => (c === '#' ? [[x, y]] : [])));
  return [0, 1, 2, 3].map(() => {
    const now = cells;
    cells = cells.map(([x, y]) => [size - 1 - y, x] as const);
    return now;
  });
}
/** CELLS[種類][方向] → 四格在外框裡的座標 */
export const CELLS = Object.fromEntries(TETROMINO_TYPES.map((t) => [t, rotations(t)])) as Record<TetrominoType, Point[][]>;

// SRS 的踢牆表（y 往下為正，和一般資料上的正負相反）。key 是「從哪個方向轉到哪個方向」
const KICKS_JLSTZ: Record<string, Point[]> = {
  '01': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '10': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '12': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '21': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '23': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '32': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '30': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '03': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};
const KICKS_I: Record<string, Point[]> = {
  '01': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '10': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '12': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  '21': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '23': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '32': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '30': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '03': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

export interface ActivePiece {
  type: TetrominoType;
  rotation: number;
  x: number;
  y: number;
}

/** 畫面與聲音要知道的事。每次 step 之後讀 core.events，下一次 step 會清掉 */
export type TetrisEvent =
  | { kind: 'move' }
  | { kind: 'rotate' }
  | { kind: 'land' }
  | { kind: 'hold' }
  | { kind: 'lock'; type: TetrominoType; cells: Point[]; hard: boolean; from: number }
  | { kind: 'clear'; rows: number[]; count: number; spin: boolean; backToBack: boolean; combo: number; perfect: boolean; attack: number }
  | { kind: 'garbage'; rows: number }
  | { kind: 'over' };

/** 每一塊鎖定時的紀錄：同一個盤面、同一塊，之後才能問「換成機器會怎麼放」 */
export interface Decision {
  /** 第幾塊，從 1 開始 */
  index: number;
  board: Cell[][];
  current: TetrominoType;
  hold: TetrominoType | null;
  next: TetrominoType[];
  placed: TetrominoType;
  cells: Point[];
}

export interface TetrisObservation extends GameObservation {
  board: Cell[][];
  cols: number;
  rows: number;
  current: ActivePiece | null;
  ghostY: number;
  next: TetrominoType[];
  hold: TetrominoType | null;
  canHold: boolean;
  score: number;
  level: number;
  lines: number;
  combo: number;
  pending: number;
  gameOver: boolean;
}

export interface TetrisConfig extends GameCoreConfig {
  cols?: number;
  rows?: number;
  startLevel?: number;
  /** 等級由外面決定（對戰時跟著時間走），消行不會升級 */
  fixedLevel?: boolean;
  /** 頭 7 塊照這個順序來，之後才是亂數 */
  opening?: TetrominoType[];
}

export const LIMITS = {
  cols: { min: 6, max: 14, initial: 10 },
  rows: { min: 15, max: 30, initial: 20 },
  level: { min: 1, max: 10, initial: 1 },
} as const;

/** 看得到幾塊後面的 */
export const PREVIEW = 6;
const LOCK_TICKS = 30;
/** 落地後每動一下重新計時，但最多 15 下，不能無限拖 */
const LOCK_RESETS = 15;
const CLEAR_TICKS = [0, 16, 18, 20, 40];
const LINE_SCORE = [0, 100, 300, 500, 800];
const SPIN_SCORE = [400, 800, 1200, 1600];
const LINE_ATTACK = [0, 0, 1, 2, 4];
const SPIN_ATTACK = [0, 2, 4, 6];
/** 一次最多頂上來這麼多列，再多就分批 */
const MAX_RISE = 4;

/** 一格要等幾秒。官方公式，第 1 級 1 秒，第 10 級 0.06 秒 */
export function fallSeconds(level: number): number {
  const n = Math.min(level, 20) - 1;
  return (0.8 - n * 0.007) ** n;
}

class LCG {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0 || 1;
  }
  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 0x100000000;
  }
}

export class TetrisCore extends GameCore<TetrisObservation, TetrisAction> {
  readonly cols: number;
  /** 看得到的列數 */
  readonly rows: number;
  /** 連同上面看不到的 */
  readonly height: number;

  board: Cell[][] = [];
  current: ActivePiece | null = null;
  queue: TetrominoType[] = [];
  hold: TetrominoType | null = null;
  canHold = true;
  score = 0;
  lines = 0;
  level: number;
  combo = -1;
  fours = 0;
  gameOver = false;
  events: TetrisEvent[] = [];
  history: Decision[] = [];
  /** 從紙帶上拿走了幾塊（Hold 會多拿一塊） */
  drawn = 0;
  /** 等著頂上來的垃圾；wait 是還在飛的格數 */
  incoming: { rows: number; hole: number; wait: number }[] = [];
  /** 消行停頓：還剩幾格、哪幾列 */
  clearing: { left: number; total: number; rows: number[] } | null = null;

  private readonly startLevel: number;
  private readonly fixedLevel: boolean;
  private readonly opening: TetrominoType[];
  private rng: LCG;
  private bag: TetrominoType[] = [];
  private gravity = 0;
  private lockLeft = LOCK_TICKS;
  private lockResets = LOCK_RESETS;
  private lowest = 0;
  private lastWasSpin = false;
  private backToBack = false;
  private pendingDecision: Omit<Decision, 'placed' | 'cells'> | null = null;

  constructor(config: TetrisConfig = {}) {
    super(config);
    const clamp = (v: number | undefined, { min, max, initial }: { min: number; max: number; initial: number }) =>
      Math.max(min, Math.min(max, Math.round(v ?? initial)));
    this.cols = clamp(config.cols, LIMITS.cols);
    this.rows = clamp(config.rows, LIMITS.rows);
    this.height = this.rows + HIDDEN;
    this.startLevel = clamp(config.startLevel, { ...LIMITS.level, max: 20 });
    this.fixedLevel = config.fixedLevel ?? false;
    this.opening = config.opening ?? [];
    this.level = this.startLevel;
    this.rng = new LCG(config.seed ?? Date.now());
  }

  override setSeed(seed: number) {
    this.rng = new LCG(seed);
  }

  reset(): TetrisObservation {
    this.board = Array.from({ length: this.height }, () => new Array<Cell>(this.cols).fill(0));
    this.bag = [];
    this.queue = [...this.opening];
    this.refill();
    this.hold = null;
    this.canHold = true;
    this.score = this.lines = this.fours = this.drawn = this.currentStep = 0;
    this.level = this.startLevel;
    this.combo = -1;
    this.backToBack = false;
    this.gameOver = false;
    this.incoming = [];
    this.clearing = null;
    this.events = [];
    this.history = [];
    this.spawn(this.draw());
    this.snapshot();
    return this.getState();
  }

  /** 開局先在盤底鋪好幾列，留一條溝 */
  lay(rows: number, hole: number) {
    this.rise(rows, hole);
    this.snapshot();
  }

  /** 對方送來的垃圾。flight 格之後才會生效，這段時間可以用消行抵銷 */
  receive(rows: number, hole: number, flight: number) {
    if (rows > 0) this.incoming.push({ rows, hole, wait: flight });
  }

  get pending(): number {
    return this.incoming.reduce((n, g) => n + g.rows, 0);
  }

  // ── 方塊來源 ──

  private refill() {
    while (this.queue.length < PREVIEW + 1) {
      if (this.bag.length === 0) {
        this.bag = [...TETROMINO_TYPES];
        for (let i = this.bag.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng.next() * (i + 1));
          [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
        }
      }
      this.queue.push(this.bag.pop()!);
    }
  }

  private draw(): TetrominoType {
    const type = this.queue.shift()!;
    this.drawn++;
    this.refill();
    return type;
  }

  private spawn(type: TetrominoType) {
    const size = SHAPES[type].length;
    const piece = { type, rotation: 0, x: Math.floor((this.cols - size) / 2), y: HIDDEN - 2 };
    this.gravity = 0;
    this.lockLeft = LOCK_TICKS;
    this.lockResets = LOCK_RESETS;
    this.lastWasSpin = false;
    this.current = piece;
    if (this.hits(piece)) {
      this.finish();
      return;
    }
    // 進場就先落一格，才看得到自己拿到什麼
    if (!this.hits(piece, 0, 1)) piece.y++;
    this.lowest = piece.y;
  }

  private snapshot() {
    if (!this.current) return;
    this.pendingDecision = {
      index: this.history.length + 1,
      board: this.board.map((r) => [...r]),
      current: this.current.type,
      hold: this.hold,
      next: this.queue.slice(0, PREVIEW),
    };
  }

  // ── 碰撞與移動 ──

  cellsOf(piece: ActivePiece, dy = 0): Point[] {
    return CELLS[piece.type][piece.rotation].map(([x, y]) => [piece.x + x, piece.y + y + dy] as const);
  }

  private filled(x: number, y: number): boolean {
    return x < 0 || x >= this.cols || y >= this.height || (y >= 0 && this.board[y][x] !== 0);
  }

  hits(piece: ActivePiece, dx = 0, dy = 0, rotation = piece.rotation): boolean {
    return CELLS[piece.type][rotation].some(([x, y]) => this.filled(piece.x + x + dx, piece.y + y + dy));
  }

  get grounded(): boolean {
    return !!this.current && this.hits(this.current, 0, 1);
  }

  get ghostY(): number {
    if (!this.current) return 0;
    let dy = 0;
    while (!this.hits(this.current, 0, dy + 1)) dy++;
    return this.current.y + dy;
  }

  /** 落地後還能撐多久，1 是剛落地、0 是要鎖了 */
  get lockRatio(): number {
    return this.lockLeft / LOCK_TICKS;
  }

  /** 移動或旋轉成功之後 */
  private moved() {
    const piece = this.current!;
    if (piece.y > this.lowest) {
      this.lowest = piece.y;
      this.lockResets = LOCK_RESETS;
      this.lockLeft = LOCK_TICKS;
    } else if (this.lockLeft < LOCK_TICKS && this.lockResets > 0) {
      this.lockResets--;
      this.lockLeft = LOCK_TICKS;
    }
  }

  private shift(dx: number) {
    if (this.hits(this.current!, dx)) return;
    this.current!.x += dx;
    this.lastWasSpin = false;
    this.moved();
    this.events.push({ kind: 'move' });
  }

  private rotate(turn: 1 | 3) {
    const piece = this.current!;
    if (piece.type === 'O') return;
    const to = (piece.rotation + turn) % 4;
    const table = piece.type === 'I' ? KICKS_I : KICKS_JLSTZ;
    for (const [dx, dy] of table[`${piece.rotation}${to}`]) {
      if (this.hits(piece, dx, dy, to)) continue;
      piece.rotation = to;
      piece.x += dx;
      piece.y += dy;
      this.lastWasSpin = true;
      this.moved();
      this.events.push({ kind: 'rotate' });
      return;
    }
  }

  private fall(): boolean {
    if (this.hits(this.current!, 0, 1)) return false;
    this.current!.y++;
    this.gravity = 0;
    this.lastWasSpin = false;
    this.moved();
    if (this.grounded) this.events.push({ kind: 'land' });
    return true;
  }

  private swap() {
    if (!this.canHold) return;
    const type = this.current!.type;
    const back = this.hold;
    this.hold = type;
    this.canHold = false;
    this.events.push({ kind: 'hold' });
    this.spawn(back ?? this.draw());
  }

  // ── 鎖定、消行、垃圾 ──

  private lock(hard: boolean, from: number) {
    const piece = this.current!;
    const cells = this.cellsOf(piece);
    const spin = this.isSpin();
    const has = (x: number, y: number) => cells.some(([a, b]) => a === x && b === y);
    for (const [x, y] of cells) {
      if (y < 0) continue;
      const links = Number(has(x, y - 1)) | (Number(has(x + 1, y)) << 1) | (Number(has(x, y + 1)) << 2) | (Number(has(x - 1, y)) << 3);
      this.board[y][x] = TYPE_INDEX[piece.type] | (links << 4);
    }
    this.history.push({ ...this.pendingDecision!, placed: piece.type, cells });
    this.current = null;
    this.events.push({ kind: 'lock', type: piece.type, cells, hard, from });

    // 整塊都在看不到的地方就頂死了
    if (cells.every(([, y]) => y < HIDDEN)) {
      this.finish();
      return;
    }

    const rows: number[] = [];
    for (let y = 0; y < this.height; y++) if (this.board[y].every((c) => c !== 0)) rows.push(y);
    const count = rows.length;

    if (count === 0) {
      this.combo = -1;
      if (spin) this.score += SPIN_SCORE[0] * this.level;
      this.takeGarbage();
      this.nextPiece();
      return;
    }

    this.combo++;
    const hardClear = count === 4 || spin;
    const chained = hardClear && this.backToBack;
    this.backToBack = hardClear;
    this.lines += count;
    if (count === 4) this.fours++;
    this.clearing = { left: CLEAR_TICKS[count], total: CLEAR_TICKS[count], rows };

    const perfect = this.board.every((row, y) => rows.includes(y) || row.every((c) => c === 0));
    let points = spin ? SPIN_SCORE[count] : LINE_SCORE[count];
    if (chained) points *= 1.5;
    this.score += (points + 50 * this.combo + (perfect ? 4000 : 0)) * this.level;

    let attack = (spin ? SPIN_ATTACK : LINE_ATTACK)[count];
    if (chained) attack++;
    attack += Math.min(Math.floor(this.combo / 2), 4);
    if (perfect) attack += 6;
    this.events.push({ kind: 'clear', rows, count, spin, backToBack: chained, combo: this.combo, perfect, attack });
  }

  /** T 轉進去：最後一個動作是旋轉，而且中心的四個角有三個被佔住 */
  private isSpin(): boolean {
    const piece = this.current!;
    if (piece.type !== 'T' || !this.lastWasSpin) return false;
    const corners = [[0, 0], [2, 0], [0, 2], [2, 2]].filter(([x, y]) => this.filled(piece.x + x, piece.y + y));
    return corners.length >= 3;
  }

  private collapse(rows: number[]) {
    for (const y of rows) {
      // 上下兩列原本連著的方塊被切斷了
      if (y > 0) this.board[y - 1] = this.board[y - 1].map((c) => c & ~(4 << 4));
      if (y + 1 < this.height) this.board[y + 1] = this.board[y + 1].map((c) => c & ~(1 << 4));
    }
    const kept = this.board.filter((_, y) => !rows.includes(y));
    this.board = [...rows.map(() => new Array<Cell>(this.cols).fill(0)), ...kept];
    if (!this.fixedLevel) this.level = Math.min(this.startLevel + Math.floor(this.lines / 10), 20);
  }

  /** 送出攻擊之前先抵銷正要進來的，回傳還剩多少可以送 */
  cancel(attack: number): number {
    while (attack > 0 && this.incoming.length > 0) {
      const first = this.incoming[0];
      const eaten = Math.min(first.rows, attack);
      first.rows -= eaten;
      attack -= eaten;
      if (first.rows === 0) this.incoming.shift();
    }
    return attack;
  }

  private takeGarbage() {
    let room = MAX_RISE;
    while (room > 0 && this.incoming.length > 0 && this.incoming[0].wait <= 0) {
      const first = this.incoming[0];
      const rows = Math.min(first.rows, room);
      first.rows -= rows;
      room -= rows;
      if (first.rows === 0) this.incoming.shift();
      this.rise(rows, first.hole);
    }
    if (room < MAX_RISE) this.events.push({ kind: 'garbage', rows: MAX_RISE - room });
  }

  private rise(rows: number, hole: number) {
    const line = (first: boolean, last: boolean) =>
      Array.from({ length: this.cols }, (_, x): Cell => {
        if (x === hole) return 0;
        const links = Number(!first) | (Number(x + 1 < this.cols && x + 1 !== hole) << 1) | (Number(!last) << 2) | (Number(x > 0 && x - 1 !== hole) << 3);
        return GARBAGE | (links << 4);
      });
    const pushedOut = this.board.slice(0, rows).some((row) => row.some((c) => c !== 0));
    this.board = [...this.board.slice(rows), ...Array.from({ length: rows }, (_, i) => line(i === 0, i === rows - 1))];
    if (pushedOut) this.finish();
  }

  private nextPiece() {
    if (this.gameOver) return;
    this.canHold = true;
    this.spawn(this.draw());
    this.snapshot();
  }

  private finish() {
    if (this.gameOver) return;
    this.gameOver = true;
    this.events.push({ kind: 'over' });
  }

  // ── 對外 ──

  step(action: TetrisAction): StepResult<TetrisObservation> {
    const before = this.score;
    this.act(action);
    return { observation: this.getState(), reward: this.score - before, terminated: this.gameOver, truncated: false };
  }

  /** 和 step 一樣，只是不複製整個盤面；畫面與模擬每秒叫幾百次，用這個 */
  act(action: TetrisAction): void {
    this.events = [];
    if (this.gameOver) return;
    if (action === 'tick') {
      this.tick();
      return;
    }
    const piece = this.current;
    if (!piece) return;
    switch (action) {
      case 'left': this.shift(-1); break;
      case 'right': this.shift(1); break;
      case 'rotateCW': this.rotate(1); break;
      case 'rotateCCW': this.rotate(3); break;
      case 'hold': this.swap(); break;
      case 'softDrop':
        if (this.fall()) this.score++;
        break;
      case 'hardDrop': {
        const from = piece.y;
        const to = this.ghostY;
        if (to > from) this.lastWasSpin = false;
        piece.y = to;
        this.score += (to - from) * 2;
        this.lock(true, from);
        break;
      }
    }
  }

  private tick() {
    this.currentStep++;
    for (const g of this.incoming) g.wait--;
    if (this.clearing) {
      if (--this.clearing.left > 0) return;
      const { rows } = this.clearing;
      this.clearing = null;
      this.collapse(rows);
      this.nextPiece();
      return;
    }
    if (!this.current) return;
    if (this.grounded) {
      this.gravity = 0;
      if (--this.lockLeft <= 0) this.lock(false, this.current.y);
      return;
    }
    this.gravity += 1 / (fallSeconds(this.level) * TICKS);
    while (this.gravity >= 1) {
      const left = this.gravity - 1;
      if (!this.fall()) break;
      this.gravity = left;
    }
  }

  getState(): TetrisObservation {
    return {
      board: this.board.map((r) => r.map(kindOf)),
      cols: this.cols,
      rows: this.rows,
      current: this.current && { ...this.current },
      ghostY: this.ghostY,
      next: this.queue.slice(0, PREVIEW),
      hold: this.hold,
      canHold: this.canHold,
      score: this.score,
      level: this.level,
      lines: this.lines,
      combo: Math.max(0, this.combo),
      pending: this.pending,
      gameOver: this.gameOver,
    };
  }
}
