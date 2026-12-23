/**
 * 把推理的一步變成鉛筆的三段動作：先圈哪裡、再圈理由、最後才指格子。
 * 這裡只決定「畫什麼、寫什麼」，不管座標；怎麼畫在 components/sudoku/ink.ts。
 */
import { bit, boxOf, candidates, colOf, DIGITS, digitsIn, PEERS, rowOf, stringify, UNITS, unitsOf } from './board';
import { nextMove, type Step } from './logic';

export type Mark =
  | { type: 'loop'; cells: number[] }                    // 紅：圈一整塊
  | { type: 'ring'; cell: number; pen: 'red' | 'blue' }  // 圈一格
  | { type: 'ray'; from: number; to: number }            // 藍：從擋路的數字劃過去
  | { type: 'x'; cell: number }                          // 藍：這格不行
  | { type: 'small'; cell: number; mask: number }        // 在格子裡寫出候選
  | { type: 'strike'; cell: number; mask: number }       // 藍：把候選劃掉
  | { type: 'link'; cells: number[] };                   // 紅：把幾格連起來

export interface Stage {
  text: string;
  marks: Mark[];
  /** 點名：1～9 列出來，已經出現的劃掉 */
  roll?: { gone: number };
}

export interface Hint {
  kind: Step['kind'] | 'mistake' | 'conflict';
  stages: Stage[];
  /** 等你自己填的那格 */
  target?: { cell: number; digit: number };
  /** 看完最後一段才劃掉的候選 */
  cross: { cell: number; mask: number }[];
  /** 寫錯的那格 */
  wrong?: number;
}

const unitName = (u: number) => (u < 9 ? '列' : u < 18 ? '行' : '宮');
const list = (digits: number[], last = '、') =>
  digits.length < 2 ? digits.join('') : `${digits.slice(0, -1).join('、')}${last}${digits.at(-1)}`;

/**
 * 為什麼 cells 都不能放 digit：找最少幾個擋路的數字，從它們劃線過去。
 * 有些格子不是被數字擋，是前面推理時劃掉的，只打叉。
 */
export function blockers(values: readonly number[], digit: number, cells: readonly number[]) {
  const left = new Set(cells);
  const found: { from: number; cells: number[] }[] = [];
  for (;;) {
    let best: { from: number; cells: number[] } | null = null;
    for (let from = 0; from < 81; from++) {
      if (values[from] !== digit) continue;
      for (const u of unitsOf(from)) {
        const hit = [...left].filter((c) => UNITS[u].includes(c));
        if (hit.length > (best?.cells.length ?? 0)) best = { from, cells: hit };
      }
    }
    if (!best) break;
    found.push(best);
    for (const c of best.cells) left.delete(c);
  }
  return { found, crossed: [...left] };
}

/** 藍筆：圈出擋路的數字，劃線到它擋住的格子，再打叉 */
function blockMarks(values: readonly number[], digit: number, cells: readonly number[]): Mark[] {
  const { found, crossed } = blockers(values, digit, cells);
  const marks: Mark[] = [];
  const far = (from: number, c: number) => Math.abs(rowOf(c) - rowOf(from)) + Math.abs(colOf(c) - colOf(from));
  for (const { from, cells: hit } of found) {
    marks.push({ type: 'ring', cell: from, pen: 'blue' });
    const end = hit.reduce((a, b) => (far(from, b) > far(from, a) ? b : a));
    const straight = hit.every((c) => rowOf(c) === rowOf(from)) || hit.every((c) => colOf(c) === colOf(from));
    // 同一宮但不在同一直線上：線會畫得歪歪的看不懂，只打叉
    if (straight) marks.push({ type: 'ray', from, to: end });
    for (const cell of hit) marks.push({ type: 'x', cell });
  }
  for (const cell of crossed) marks.push({ type: 'x', cell });
  return marks;
}

export function describe(step: Step, values: readonly number[], cand: readonly number[]): Hint {
  const [d] = step.digits;
  const [u] = step.units;
  const here = u === undefined ? '' : `這一${unitName(u)}`;
  const empty = (unit: number) => UNITS[unit].filter((c) => !values[c]);
  const strike: Mark[] = step.cross.map(({ cell, mask }) => ({ type: 'strike', cell, mask }));
  const small = (cells: number[], only = 511): Mark[] => cells.map((cell) => ({ type: 'small', cell, mask: cand[cell] & only }));
  const rings = (cells: number[]): Mark[] => cells.map((cell) => ({ type: 'ring', cell, pen: 'red' }));
  /** 圈一整格：格子裡有小字時用，圓圈會壓到四個角的字 */
  const frames = (cells: number[]): Mark[] => cells.map((cell) => ({ type: 'loop', cells: [cell] }));
  const loop = (...units: number[]): Mark[] => units.map((unit) => ({ type: 'loop', cells: UNITS[unit] }));
  const hint = (stages: Stage[]): Hint => ({ kind: step.kind, stages, target: step.place, cross: step.cross });

  switch (step.kind) {
    case 'full':
      return hint([
        { text: `${here}只差一格就滿了。`, marks: loop(u) },
        { text: '1 到 9 點名，看誰沒來。', marks: [], roll: { gone: 511 & ~bit(d) } },
        { text: `${d} 沒來。寫進去。`, marks: rings(step.cells) },
      ]);

    case 'boxHidden':
    case 'lineHidden':
      return hint([
        { text: `看${here}，還沒有 ${d}。`, marks: loop(u) },
        { text: `別的 ${d} 把這幾格都擋掉了。`, marks: blockMarks(values, d, empty(u).filter((c) => c !== step.cells[0])) },
        { text: `${here}的 ${d}，只剩這格能放。`, marks: rings(step.cells) },
      ]);

    case 'naked': {
      const [cell] = step.cells;
      const seen = DIGITS.flatMap((x) => PEERS[cell].find((p) => values[p] === x) ?? []);
      const erased = 511 & ~bit(d) & ~seen.reduce((m, p) => m | bit(values[p]), 0);
      return hint([
        { text: '這一宮有一格，只剩一個數字能填。', marks: loop(18 + boxOf(cell)) },
        {
          text: `跟它同列、同行、同宮的，一個一個點名。${erased ? `（${list(digitsIn(erased))} 剛剛劃掉了）` : ''}`,
          marks: [...rings([cell]), ...seen.map((p): Mark => ({ type: 'ring', cell: p, pen: 'blue' }))],
          roll: { gone: 511 & ~bit(d) },
        },
        { text: `只有 ${d} 沒被點到。就是 ${d}。`, marks: [] },
      ]);
    }

    case 'pointing':
    case 'claiming': {
      const [from, to] = step.units;
      const those = step.cells.length === 2 ? '兩格' : '三格';
      return hint([
        { text: `看${here}的 ${d}，可以放哪？`, marks: loop(from) },
        {
          text: `只剩這${those}，剛好都在同一${unitName(to)}。`,
          marks: [...blockMarks(values, d, empty(from).filter((c) => !step.cells.includes(c))), ...small(step.cells, bit(d)), { type: 'loop', cells: step.cells }],
        },
        { text: `所以 ${d} 一定在這${those}裡，同一${unitName(to)}的其他格都不是 ${d}。劃掉。`, marks: strike },
      ]);
    }

    case 'nakedPair':
      return hint([
        { text: `看${here}，有兩格長得一樣。`, marks: loop(u) },
        { text: `這兩格都只能是 ${list(step.digits, ' 或 ')}。`, marks: [...small(step.cells), ...frames(step.cells)] },
        { text: `${list(step.digits, ' 跟 ')} 被它們包走了，${here}的其他格就別想了。劃掉。`, marks: strike },
      ]);

    case 'nakedTriple':
      return hint([
        { text: `看${here}，有三格在搶同樣的數字。`, marks: loop(u) },
        { text: `這三格裡，翻來覆去只有 ${list(step.digits)}。`, marks: [...small(step.cells), ...frames(step.cells)] },
        { text: `三個數字剛好分給三格，${here}的其他格沒份。劃掉。`, marks: strike },
      ]);

    case 'hiddenPair':
    case 'hiddenTriple': {
      const n = step.cells.length === 2 ? '兩' : '三';
      const mask = step.digits.reduce((m, x) => m | bit(x), 0);
      const rest = empty(u).filter((c) => !step.cells.includes(c));
      return hint([
        { text: `看${here}的 ${list(step.digits)}。`, marks: loop(u) },
        {
          text: `這${n}個數字，都只剩這${n}格能放。`,
          marks: [...rest.map((cell): Mark => ({ type: 'x', cell })), ...frames(step.cells), ...small(step.cells, mask)],
        },
        { text: `${n}格裝${n}個數字，剛好滿了，別的數字擠不進來。劃掉。`, marks: strike },
      ]);
    }

    case 'xwing': {
      const [a, b, c] = step.units;
      const [base, cover] = [unitName(a), unitName(c)];
      return hint([
        { text: `看這兩${base}的 ${d}。`, marks: loop(a, b) },
        {
          text: `每${base}都只剩兩格能放，而且剛好對齊，排成一個框。`,
          marks: [...small(step.cells, bit(d)), { type: 'link', cells: [step.cells[0], step.cells[1], step.cells[3], step.cells[2], step.cells[0]] }],
        },
        { text: `怎麼放都在四個角上，所以這兩${cover}的其他格都不是 ${d}。劃掉。`, marks: strike },
      ]);
    }

    case 'xywing': {
      const [x, y, z] = step.digits;
      const [pivot, left, right] = step.cells;
      return hint([
        { text: '看這三格，每格都只剩兩個數字。', marks: [...frames(step.cells), ...small(step.cells)] },
        { text: `中間是 ${x}，一邊就得是 ${z}；中間是 ${y}，另一邊就得是 ${z}。`, marks: [{ type: 'link', cells: [left, pivot, right] }] },
        { text: `反正總有一邊是 ${z}。兩邊都管得到的格子，就不會是 ${z}。劃掉。`, marks: strike },
      ]);
    }
  }
}

/** 現在該提示什麼。寫錯了先講寫錯的，不然後面的道理全是歪的 */
export function hintFor(
  givens: readonly number[],
  values: readonly number[],
  crossed: readonly number[],
  solution: readonly number[],
): Hint | null {
  const wrong = values.findIndex((v, c) => v && v !== solution[c]);
  if (wrong >= 0) {
    const clash = PEERS[wrong].find((p) => values[p] === values[wrong]);
    const v = values[wrong];
    const box: Mark[] = [{ type: 'loop', cells: UNITS[18 + boxOf(wrong)] }];
    const it: Mark[] = [{ type: 'ring', cell: wrong, pen: 'red' }];
    if (clash !== undefined) {
      const where = rowOf(clash) === rowOf(wrong) ? '列' : colOf(clash) === colOf(wrong) ? '行' : '宮';
      return {
        kind: 'conflict', cross: [], wrong,
        stages: [
          { text: '先等一下，這一宮怪怪的。', marks: box },
          { text: `同一${where}有兩個 ${v}。${givens[clash] ? '印上去的不會錯，錯的是你。' : ''}`, marks: [...it, { type: 'ring', cell: clash, pen: 'blue' }] },
        ],
      };
    }
    return {
      kind: 'mistake', cross: [], wrong,
      stages: [
        { text: '先等一下，這一宮有個數字不對。', marks: box },
        { text: `這個 ${v}。現在看起來沒事，照它推下去會走到死路。擦掉吧。`, marks: it },
      ],
    };
  }
  const chain = nextMove(values, crossed);
  return chain && describe(chain[0], values, candidates(values, crossed));
}

/** 開場示範用：挑一個最上鏡的宮內唯一——擋路的線要多，畫面才看得懂在幹嘛 */
export function showpiece(givens: readonly number[]): Hint | null {
  const cand = candidates(givens);
  let best: { score: number; hint: Hint } | null = null;
  for (let u = 18; u < 27; u++) {
    for (const d of DIGITS) {
      const spots = UNITS[u].filter((c) => cand[c] & bit(d));
      if (spots.length !== 1) continue;
      const open = UNITS[u].filter((c) => !givens[c] && c !== spots[0]);
      const { found } = blockers(givens, d, open);
      // 三條線、四個叉最剛好；再多就等太久
      const score = 20 - Math.abs(found.length - 3) * 3 - Math.abs(open.length - 4) * 2;
      if (open.length < 2 || score <= (best?.score ?? 0)) continue;
      const step: Step = { kind: 'boxHidden', units: [u], cells: [spots[0]], digits: [d], place: { cell: spots[0], digit: d }, cross: [] };
      best = { score, hint: describe(step, givens, cand) };
    }
  }
  if (best) return best.hint;
  const chain = nextMove(givens);
  return chain && describe(chain[0], givens, cand);
}

/** 給螢幕報讀器的位置說明，畫面上是用圈的 */
export const placeName = (cell: number) => `第 ${rowOf(cell) + 1} 列第 ${colOf(cell) + 1} 行`;
export const regionName = (cells: readonly number[]) => {
  const u = UNITS.findIndex((unit) => stringify(unit) === stringify(cells));
  return u < 0 ? cells.map(placeName).join('、') : u < 18 ? `第 ${(u % 9) + 1} ${unitName(u)}` : `第 ${u - 17} 宮`;
};
