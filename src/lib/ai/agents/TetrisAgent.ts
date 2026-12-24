/**
 * 會留溝、會等長條的俄羅斯方塊機器。
 *
 * 往後看幾塊的 beam search（含 Hold），盤面用一列一個整數表示，一次決策約 1～3 毫秒。
 * 舊版只顧著補洞，600 行裡消四行 0 次；這版的評分把「除了一直行以外都填滿的列」當成資產，
 * 平常不愛消單行，堆太高才改成保命。權重是用對局模擬調出來的。
 */
import { AlgorithmAgent, type PredictionResult } from '../core/Agent';
import {
  CELLS,
  HIDDEN,
  kindOf,
  type Cell,
  type Point,
  type TetrisAction,
  type TetrisObservation,
  type TetrominoType,
} from '@/lib/games/TetrisCore';

/** 一個位子：盤面、手上的、Hold、後面的。機器和人都用同一種，才能問「換它坐會怎麼放」 */
export interface Seat {
  board: Cell[][];
  current: TetrominoType;
  hold: TetrominoType | null;
  next: TetrominoType[];
  canHold?: boolean;
  /** 快要頂上來的垃圾列 */
  pending?: number;
}

export interface Placement {
  type: TetrominoType;
  rotation: number;
  x: number;
  cells: Point[];
  useHold: boolean;
  /** 往後看幾塊之後的評分，越大越好 */
  value: number;
}

export interface Features {
  holes: number;
  /** 有洞的列數：洞散在很多列比集中在一列難清 */
  holeRows: number;
  /** 洞上面壓了幾格 */
  cover: number;
  /** 溝以外的表面有多不平 */
  bumps: number;
  /** 溝以外，只有長條填得了的窄縫 */
  slots: number;
  /** 溝旁邊已經滿了、只差長條的列數 */
  ready: number;
  highest: number;
  average: number;
  /** 溝在哪一直行、溝底多高 */
  well: number;
  floor: number;
}

export const WEIGHTS = {
  holes: -5.2,
  holeRows: -4,
  cover: -0.55,
  bumps: -0.62,
  slots: -2.6,
  ready: 2.1,
  average: -0.35,
  danger: -0.55,
  lines: [0, -5, -4, -2.5, 34],
  /** 快頂到了：什麼都好，先消再說 */
  rescue: [0, 4, 11, 19, 40],
};
export type Weights = typeof WEIGHTS;

const popcount = (n: number) => {
  let count = 0;
  for (; n; n &= n - 1) count++;
  return count;
};

export const toBits = (board: Cell[][]) => board.map((row) => row.reduce<number>((bits, c, x) => (kindOf(c) ? bits | (1 << x) : bits), 0));

/** S、Z、I 轉半圈只是位移，不用重算 */
const SPINS: Record<TetrominoType, number> = { I: 2, O: 1, T: 4, S: 2, Z: 2, J: 4, L: 4 };

const heightBuffer: number[] = [];
/** 每一直行多高，寫進共用的陣列省得一直配置 */
function heights(bits: number[], cols: number): number[] {
  for (let x = 0; x < cols; x++) heightBuffer[x] = 0;
  let seen = 0;
  for (let y = 0; y < bits.length; y++) {
    let fresh = bits[y] & ~seen;
    seen |= bits[y];
    while (fresh) {
      const low = fresh & -fresh;
      heightBuffer[31 - Math.clz32(low)] = bits.length - y;
      fresh ^= low;
    }
  }
  return heightBuffer;
}

export function measure(bits: number[], cols: number): Features {
  const full = (1 << cols) - 1;
  const h = heights(bits, cols);
  let seen = 0;
  let holes = 0;
  let holeRows = 0;
  let cover = 0;
  let stacked = 0;
  for (const row of bits) {
    const gaps = popcount(seen & ~row);
    if (gaps) {
      holes += gaps;
      holeRows++;
      cover += Math.min(stacked, 5);
    }
    if (row) stacked++;
    seen |= row;
  }

  // 溝：最低的那一直行；一樣低就選靠邊的，靠邊的溝兩邊比較好填平
  let well = cols - 1;
  for (let x = cols - 2; x >= 0; x--) if (h[x] < h[well] || (h[x] === h[well] && x === 0)) well = x;
  let ready = 0;
  for (let y = bits.length - 1 - h[well]; y >= 0 && bits[y] === (full & ~(1 << well)); y--) ready++;

  let bumps = 0;
  let slots = 0;
  let highest = 0;
  let sum = 0;
  let previous = -1;
  for (let x = 0; x < cols; x++) {
    highest = Math.max(highest, h[x]);
    sum += h[x];
    if (x === well) continue;
    if (previous >= 0) {
      const step = Math.abs(h[x] - h[previous]);
      bumps += step + (step > 2 ? step - 2 : 0);
    }
    const left = x === 0 ? 99 : h[x - 1];
    const right = x === cols - 1 ? 99 : h[x + 1];
    const depth = Math.min(x - 1 === well ? 99 : left, x + 1 === well ? 99 : right) - h[x];
    if (depth >= 3 && depth < 90) slots += depth - 2;
    previous = x;
  }
  return { holes, holeRows, cover, bumps, slots, ready, highest, average: sum / cols, well, floor: h[well] };
}

interface Node {
  bits: number[];
  hold: TetrominoType | null;
  /** 下一塊是 next[at] */
  at: number;
  gained: number;
  root: number;
  value: number;
}

export interface ThinkOptions {
  /** 往後看幾塊（含手上這塊） */
  depth?: number;
  beam?: number;
  weights?: Weights;
}

function grade(bits: number[], cols: number, rows: number, pending: number, w: Weights): number {
  const f = measure(bits, cols);
  const over = Math.max(0, f.highest + pending - rows * 0.6);
  return (
    w.holes * f.holes + w.holeRows * f.holeRows + w.cover * f.cover + w.bumps * f.bumps + w.slots * f.slots +
    w.ready * Math.min(f.ready, 6) + w.average * f.average + w.danger * over * over
  );
}

/** 從正上方直直放下去；放不下（整塊都在天花板上面）回 null */
function drop(bits: number[], cells: Point[], cols: number, h: number[]) {
  let y = Infinity;
  for (const [cx, cy] of cells) y = Math.min(y, bits.length - h[cx] - 1 - cy);
  if (cells.every(([, cy]) => y + cy < HIDDEN)) return null;
  const full = (1 << cols) - 1;
  const out = bits.slice();
  for (const [cx, cy] of cells) if (y + cy >= 0) out[y + cy] |= 1 << cx;
  const lines = sweep(out, full);
  return { bits: out, lines, y };
}

function sweep(bits: number[], full: number): number {
  let lines = 0;
  for (let y = 0; y < bits.length; y++) {
    if (bits[y] !== full) continue;
    bits.splice(y, 1);
    bits.unshift(0);
    lines++;
  }
  return lines;
}

/** 某一塊所有直直放得下去的位置 */
function* spots(type: TetrominoType, cols: number) {
  for (let rotation = 0; rotation < SPINS[type]; rotation++) {
    const cells = CELLS[type][rotation];
    const min = Math.min(...cells.map(([x]) => x));
    const max = Math.max(...cells.map(([x]) => x));
    for (let x = -min; x < cols - max; x++) yield { rotation, x, cells: cells.map(([cx, cy]) => [cx + x, cy] as const) };
  }
}
const spotCache = new Map<string, ReturnType<typeof listSpots>>();
const listSpots = (type: TetrominoType, cols: number) => [...spots(type, cols)];
function allSpots(type: TetrominoType, cols: number) {
  const key = type + cols;
  let list = spotCache.get(key);
  if (!list) spotCache.set(key, (list = listSpots(type, cols)));
  return list;
}

const lineValue = (lines: number, bits: number[], cols: number, rows: number, pending: number, w: Weights) => {
  if (!lines) return 0;
  const h = heights(bits, cols);
  let highest = 0;
  for (let x = 0; x < cols; x++) highest = Math.max(highest, h[x]);
  return (highest + lines + pending > rows * 0.6 ? w.rescue : w.lines)[lines];
};

/** 所有放法，照評分從好到壞。第一個就是它會選的 */
export function think(seat: Seat, { depth = 3, beam = 10, weights = WEIGHTS }: ThinkOptions = {}): Placement[] {
  const cols = seat.board[0].length;
  const rows = seat.board.length - HIDDEN;
  const pending = seat.pending ?? 0;
  const options: Placement[] = [];
  let layer: Node[] = [];

  const expand = (node: Node, type: TetrominoType, hold: TetrominoType | null, at: number, into: Node[], useHold: boolean) => {
    const h = heights(node.bits, cols).slice(0, cols);
    for (const spot of allSpots(type, cols)) {
      const landed = drop(node.bits, spot.cells, cols, h);
      if (!landed) continue;
      const gained = node.gained + lineValue(landed.lines, landed.bits, cols, rows, pending, weights);
      const value = gained + grade(landed.bits, cols, rows, pending, weights);
      let root = node.root;
      if (root < 0) {
        root = options.length;
        const cells = spot.cells.map(([x, y]) => [x, y + landed.y] as const);
        options.push({ type, rotation: spot.rotation, x: spot.x, cells, useHold, value });
      }
      into.push({ bits: landed.bits, hold, at, gained, root, value });
    }
  };
  const grow = (node: Node, type: TetrominoType, canHold: boolean, into: Node[]) => {
    expand(node, type, node.hold, node.at, into, false);
    if (!canHold) return;
    const other = node.hold ?? seat.next[node.at];
    if (other && other !== type) expand(node, other, type, node.hold ? node.at : node.at + 1, into, true);
  };

  const start: Node = { bits: toBits(seat.board), hold: seat.hold, at: 0, gained: 0, root: -1, value: 0 };
  grow(start, seat.current, seat.canHold ?? true, layer);
  const shallow = options.map((o) => o.value);

  for (let ply = 1; ply < depth; ply++) {
    layer.sort((a, b) => b.value - a.value);
    const next: Node[] = [];
    for (const node of layer.slice(0, beam)) {
      const type = seat.next[node.at];
      if (type) grow({ ...node, at: node.at + 1 }, type, true, next);
    }
    if (!next.length) break;
    layer = next;
    // 沒有被往下看的放法留著淺層的分數，但要排在看過的後面
    for (const [i, value] of shallow.entries()) options[i].value = value - 1000;
    for (const node of layer) options[node.root].value = Math.max(options[node.root].value, node.value);
  }
  return options.sort((a, b) => b.value - a.value);
}

/** 替一個已經放好的位置打分，和 think 的 value 可以直接比 */
export function judge(seat: Seat, cells: Point[], placed: TetrominoType, options: ThinkOptions = {}): number {
  const { depth = 3, beam = 10, weights = WEIGHTS } = options;
  const cols = seat.board[0].length;
  const rows = seat.board.length - HIDDEN;
  const bits = toBits(seat.board);
  for (const [x, y] of cells) if (y >= 0) bits[y] |= 1 << x;
  const lines = sweep(bits, (1 << cols) - 1);
  const pending = seat.pending ?? 0;
  const gained = lineValue(lines, bits, cols, rows, pending, weights);
  const swapped = placed !== seat.current;
  const hold = swapped ? seat.current : seat.hold;
  const at = swapped && !seat.hold ? 1 : 0;
  if (depth <= 1 || !seat.next[at]) return gained + grade(bits, cols, rows, pending, weights);
  const board = bits.map((row) => Array.from({ length: cols }, (_, x) => (row >> x) & 1));
  const rest = think({ board, current: seat.next[at], hold, next: seat.next.slice(at + 1), pending }, { ...options, depth: depth - 1 });
  return rest.length ? gained + rest[0].value : -9999;
}

export class TetrisAgent extends AlgorithmAgent<TetrisObservation, TetrisAction> {
  constructor(private readonly options: ThinkOptions = {}) {
    super({ cacheKey: 'tetris-ai-2ply-hold-v1' });
  }

  /** 這塊要放哪裡 */
  plan(obs: Pick<TetrisObservation, 'board' | 'current' | 'hold' | 'next' | 'canHold' | 'pending'>): Placement | null {
    if (!obs.current) return null;
    return think({ ...obs, current: obs.current.type }, { ...this.options })[0] ?? null;
  }

  /** 朝那個位置走一步 */
  step(obs: TetrisObservation): TetrisAction {
    if (obs.gameOver || !obs.current) return 'tick';
    const plan = this.plan(obs);
    return plan ? towards(obs.current, plan) : 'hardDrop';
  }

  async predict(obs: TetrisObservation): Promise<PredictionResult<TetrisAction>> {
    return { action: this.step(obs) };
  }
}

/** 從現在的樣子到目標還差哪一個動作；到了就放手 */
export function towards(piece: { type: TetrominoType; rotation: number; x: number }, plan: Placement): TetrisAction {
  if (plan.useHold && piece.type !== plan.type) return 'hold';
  if (piece.rotation !== plan.rotation) return (plan.rotation - piece.rotation + 4) % 4 === 3 ? 'rotateCCW' : 'rotateCW';
  if (piece.x !== plan.x) return piece.x < plan.x ? 'right' : 'left';
  return 'hardDrop';
}
