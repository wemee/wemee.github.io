/**
 * 會講道理的求解器：只用人用得出來的招數，每一步都說得出理由。
 * 不知道標準答案，也不猜；提示、難度分級、出題都靠它。
 */
import { ALL, bit, candidates, count, digitsIn, DIGITS, PEERS, sees, UNITS, unitsOf } from './board';

export type Kind =
  | 'full' | 'boxHidden'
  | 'lineHidden' | 'naked'
  | 'pointing' | 'claiming' | 'nakedPair' | 'hiddenPair'
  | 'nakedTriple' | 'hiddenTriple' | 'xwing' | 'xywing';

export interface Step {
  kind: Kind;
  /** 該看哪裡：列、行、宮的編號 */
  units: number[];
  /** 理由的主角。xywing 的第一格是中間那格 */
  cells: number[];
  digits: number[];
  /** 填得出來的那一格；沒有的話，這一步只是劃掉候選 */
  place?: { cell: number; digit: number };
  /** 被證明不可能的候選 */
  cross: { cell: number; mask: number }[];
}

/** 第 n 級用得到的招數，前面級的也都能用 */
export const LEVELS: Kind[][] = [
  ['full', 'boxHidden'],
  ['lineHidden', 'naked'],
  ['pointing', 'claiming', 'nakedPair', 'hiddenPair'],
  ['nakedTriple', 'hiddenTriple', 'xwing', 'xywing'],
];
export const KINDS = LEVELS.flat();
export const kindsUpTo = (level: number) => LEVELS.slice(0, level).flat();
export const levelOf = (kind: Kind) => LEVELS.findIndex((kinds) => kinds.includes(kind)) + 1;

const placing = (kind: Kind, units: number[], cell: number, digit: number): Step => ({
  kind, units, cells: [cell], digits: [digit], place: { cell, digit }, cross: [],
});

/** 從這些格子劃掉 mask 裡的候選，本來就沒有的不列 */
const crossing = (cells: Iterable<number>, mask: number, cand: readonly number[]) =>
  Array.from(cells, (cell) => ({ cell, mask: cand[cell] & mask })).filter((x) => x.mask);

function* combos<T>(items: readonly T[], size: number, from = 0): Generator<T[]> {
  if (!size) return yield [];
  for (let i = from; i <= items.length - size; i++) {
    for (const rest of combos(items, size - 1, i + 1)) yield [items[i], ...rest];
  }
}
const union = (masks: number[]) => masks.reduce((a, b) => a | b, 0);

type Finder = (values: readonly number[], cand: readonly number[]) => Generator<Step>;

const hidden = (kind: Kind, units: number[]): Finder =>
  function* (values, cand) {
    for (const u of units) {
      for (const d of DIGITS) {
        const spots = UNITS[u].filter((c) => cand[c] & bit(d));
        if (spots.length === 1) yield placing(kind, [u], spots[0], d);
      }
    }
  };

const nakedSet = (kind: Kind, size: number): Finder =>
  function* (_values, cand) {
    for (let u = 0; u < 27; u++) {
      const open = UNITS[u].filter((c) => cand[c]);
      if (open.length <= size) continue;
      for (const cells of combos(open.filter((c) => count(cand[c]) <= size), size)) {
        const mask = union(cells.map((c) => cand[c]));
        if (count(mask) !== size) continue;
        const cross = crossing(open.filter((c) => !cells.includes(c)), mask, cand);
        if (cross.length) yield { kind, units: [u], cells, digits: digitsIn(mask), cross };
      }
    }
  };

const hiddenSet = (kind: Kind, size: number): Finder =>
  function* (_values, cand) {
    for (let u = 0; u < 27; u++) {
      const open = UNITS[u].filter((c) => cand[c]);
      if (open.length <= size) continue;
      const spots = (d: number) => open.filter((c) => cand[c] & bit(d));
      const rare = DIGITS.filter((d) => spots(d).length > 0 && spots(d).length <= size);
      for (const digits of combos(rare, size)) {
        const cells = open.filter((c) => digits.some((d) => cand[c] & bit(d)));
        if (cells.length !== size) continue;
        const cross = crossing(cells, ALL & ~union(digits.map(bit)), cand);
        if (cross.length) yield { kind, units: [u], cells, digits, cross };
      }
    }
  };

/** 某個單位裡，d 只剩同時屬於另一個單位的格子 → 另一個單位的其他格劃掉 d */
const locked = (kind: Kind, from: number[], toward: (unit: number) => boolean): Finder =>
  function* (_values, cand) {
    for (const u of from) {
      for (const d of DIGITS) {
        const cells = UNITS[u].filter((c) => cand[c] & bit(d));
        if (cells.length < 2 || cells.length > 3) continue;
        for (const other of unitsOf(cells[0]).filter(toward)) {
          if (!cells.every((c) => UNITS[other].includes(c))) continue;
          const cross = crossing(UNITS[other].filter((c) => !cells.includes(c)), bit(d), cand);
          if (cross.length) yield { kind, units: [u, other], cells, digits: [d], cross };
        }
      }
    }
  };

const LINES = Array.from({ length: 18 }, (_, u) => u);
const BOXES = Array.from({ length: 9 }, (_, b) => 18 + b);

export const FINDERS: Record<Kind, Finder> = {
  *full(values, cand) {
    for (const u of [...BOXES, ...LINES]) {
      const open = UNITS[u].filter((c) => !values[c]);
      if (open.length === 1 && count(cand[open[0]]) === 1) yield placing('full', [u], open[0], digitsIn(cand[open[0]])[0]);
    }
  },
  boxHidden: hidden('boxHidden', BOXES),
  lineHidden: hidden('lineHidden', LINES),
  *naked(_values, cand) {
    for (let c = 0; c < 81; c++) if (count(cand[c]) === 1) yield placing('naked', unitsOf(c), c, digitsIn(cand[c])[0]);
  },
  pointing: locked('pointing', BOXES, (u) => u < 18),
  claiming: locked('claiming', LINES, (u) => u >= 18),
  nakedPair: nakedSet('nakedPair', 2),
  hiddenPair: hiddenSet('hiddenPair', 2),
  nakedTriple: nakedSet('nakedTriple', 3),
  hiddenTriple: hiddenSet('hiddenTriple', 3),
  *xwing(_values, cand) {
    for (const [base, cover] of [[0, 9], [9, 0]]) {
      for (const d of DIGITS) {
        // 每條線上 d 的位置（0～8），只留剛好兩個的
        const spots = Array.from({ length: 9 }, (_, i) =>
          UNITS[base + i].flatMap((c, k) => (cand[c] & bit(d) ? [k] : [])));
        for (const [a, b] of combos(Array.from({ length: 9 }, (_, i) => i).filter((i) => spots[i].length === 2), 2)) {
          if (spots[a].join() !== spots[b].join()) continue;
          const cells = [a, b].flatMap((i) => spots[a].map((k) => UNITS[base + i][k]));
          const covers = spots[a].map((k) => cover + k);
          const cross = crossing(covers.flatMap((u) => UNITS[u]).filter((c) => !cells.includes(c)), bit(d), cand);
          if (cross.length) yield { kind: 'xwing', units: [base + a, base + b, ...covers], cells, digits: [d], cross };
        }
      }
    }
  },
  *xywing(_values, cand) {
    for (let pivot = 0; pivot < 81; pivot++) {
      if (count(cand[pivot]) !== 2) continue;
      const wings = PEERS[pivot].filter((c) => count(cand[c]) === 2 && count(cand[c] & cand[pivot]) === 1);
      for (const [a, b] of combos(wings, 2)) {
        const shared = cand[a] & cand[b] & ~cand[pivot];
        // 兩翼要各拿走中間那格的一個候選，而且剩下的是同一個
        if (count(shared) !== 1 || (cand[a] | cand[b] | cand[pivot]) !== (shared | cand[pivot]) || cand[a] === cand[b]) continue;
        const cross = crossing(PEERS[a].filter((c) => c !== pivot && sees(c, b)), shared, cand);
        if (cross.length) {
          const digits = [...digitsIn(cand[pivot] & cand[a]), ...digitsIn(cand[pivot] & cand[b]), ...digitsIn(shared)];
          yield { kind: 'xywing', units: [], cells: [pivot, a, b], digits, cross };
        }
      }
    }
  },
};

/** 越好懂的排越前面：先挑空格少的單位，一眼就數得完 */
const effort = (values: readonly number[], s: Step) => {
  if (s.kind === 'naked') return 0;
  return s.units.length ? UNITS[s.units[0]].filter((c) => !values[c]).length : 0;
};

export function findStep(values: readonly number[], cand: readonly number[], kinds: readonly Kind[]): Step | null {
  for (const kind of kinds) {
    let best: Step | null = null;
    for (const s of FINDERS[kind](values, cand)) if (!best || effort(values, s) < effort(values, best)) best = s;
    if (best) return best;
  }
  return null;
}

function apply(step: Step, values: number[], cand: number[]) {
  if (step.place) {
    const { cell, digit } = step.place;
    values[cell] = digit;
    cand[cell] = 0;
    for (const p of PEERS[cell]) cand[p] &= ~bit(digit);
  }
  for (const { cell, mask } of step.cross) cand[cell] &= ~mask;
}

export interface Grade {
  solved: boolean;
  values: number[];
  steps: Step[];
}

/** 從頭推到底，或推不動為止 */
export function deduce(puzzle: readonly number[], kinds: readonly Kind[] = KINDS): Grade {
  const values = puzzle.slice();
  const cand = candidates(values);
  const steps: Step[] = [];
  for (let step; (step = findStep(values, cand, kinds)); ) {
    apply(step, values, cand);
    steps.push(step);
  }
  return { solved: values.every(Boolean), values, steps };
}

/** 需要第幾級的招數才解得完；用上全部的招也不行就回 0 */
export function gradeLevel(puzzle: readonly number[]): number {
  for (let level = 1; level <= LEVELS.length; level++) if (deduce(puzzle, kindsUpTo(level)).solved) return level;
  return 0;
}

/** 這一步在現在的盤面上還成立嗎，成立就回傳重新算過的那一步（能劃掉的可能變多） */
function again(step: Step, values: readonly number[], cand: readonly number[]): Step | null {
  for (const s of FINDERS[step.kind](values, cand)) {
    if (s.units.join() === step.units.join() && s.cells.join() === step.cells.join() && s.digits.join() === step.digits.join()) return s;
  }
  return null;
}

/**
 * 通往下一個能填的格子，最短的一串理由：前面幾步劃掉候選，最後一步填得出來。
 * 用不到的劃掉會先拿掉，免得鉛筆講一堆跟這格無關的事。
 */
export function nextMove(values: readonly number[], crossed?: readonly number[]): Step[] | null {
  const start = candidates(values, crossed);
  const singles: Kind[] = ['full', 'boxHidden', 'lineHidden', 'naked'];
  const others = KINDS.filter((k) => !singles.includes(k));
  let chain: Step[] = [];
  const cand = start.slice();
  for (;;) {
    const single = findStep(values, cand, singles);
    if (single) {
      chain.push(single);
      break;
    }
    const step = findStep(values, cand, others);
    if (!step) return null;
    apply(step, [], cand);
    chain.push(step);
  }
  for (let i = chain.length - 2; i >= 0; i--) {
    const cand = start.slice();
    const kept: Step[] = [];
    for (const old of chain.filter((_, k) => k !== i)) {
      const s = again(old, values, cand);
      if (!s) break;
      apply(s, [], cand);
      kept.push(s);
    }
    if (kept.length === chain.length - 1) chain = kept;
  }
  return chain;
}
