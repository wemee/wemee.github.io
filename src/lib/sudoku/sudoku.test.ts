import { describe as group, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { BANK, daily, dailyLevel, disguise, order, shiftDate } from './bank';
import { candidates, conflicts, digitsIn, parse, UNITS } from './board';
import { dig } from './generate';
import { blockers, describe, hintFor, showpiece } from './hint';
import { deduce, FINDERS, gradeLevel, KINDS, kindsUpTo, nextMove, type Step } from './logic';
import { countSolutions, solve } from './solver';

/* ---- 獨立的裁判：不用引擎的任何推理，只看盤面上的數字，重新數一次理由成不成立 ---- */

const line = (c: number) => ({ r: (c / 9) | 0, k: c % 9, b: ((c / 27) | 0) * 3 + (((c % 9) / 3) | 0) });
const touch = (a: number, b: number) => a !== b && (line(a).r === line(b).r || line(a).k === line(b).k || line(a).b === line(b).b);
const EVERY = Array.from({ length: 81 }, (_, c) => c);
const MEMBERS = Array.from({ length: 27 }, (_, u) => EVERY.filter((c) => [line(c).r, 9 + line(c).k, 18 + line(c).b].includes(u)));
const members = (u: number) => MEMBERS[u];
const TOUCHING = EVERY.map((a) => EVERY.filter((b) => touch(a, b)));
/** 這裡要跑幾十萬次，expect() 太慢 */
const must = (ok: boolean, why = '理由不成立') => {
  if (!ok) throw new Error(why);
};
const same = (a: number[], b: number[]) => {
  const [x, y] = [a, b].map((list) => [...list].sort((m, n) => m - n).join());
  must(x === y, `${x} 不等於 ${y}`);
};

/** 每格還能放什麼，用最笨的方法數 */
function options(values: number[], crossed: number[]) {
  return values.map((v, c) =>
    v ? [] : [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !(crossed[c] & (1 << (d - 1))) && !TOUCHING[c].some((o) => values[o] === d)));
}

function judge(step: Step, values: number[], crossed: number[], solution: number[]) {
  const can = options(values, crossed);
  const spots = (u: number, d: number) => members(u).filter((c) => can[c].includes(d));
  const at = (cells: number[]) => [...new Set(cells.flatMap((c) => can[c]))];
  const { cells, digits, units, place, cross } = step;

  if (place) {
    must(place.digit === solution[place.cell], '填的數字不是答案');
    must(can[place.cell].includes(place.digit));
  } else must(cross.length > 0, '什麼都沒推出來');
  for (const { cell, mask } of cross) for (const d of digitsIn(mask)) {
    must(d !== solution[cell], '把答案劃掉了');
    must(can[cell].includes(d));
  }
  const crossedIn = (allowed: (c: number) => boolean) => must(cross.every((x) => allowed(x.cell)));

  switch (step.kind) {
    case 'full':
      same(members(units[0]).filter((c) => !values[c]), cells);
      break;
    case 'boxHidden': case 'lineHidden':
      same(spots(units[0], digits[0]), cells);
      break;
    case 'naked':
      same(can[cells[0]], digits);
      break;
    case 'pointing': case 'claiming':
      same(spots(units[0], digits[0]), cells);
      must(cells.every((c) => members(units[1]).includes(c)));
      crossedIn((c) => members(units[1]).includes(c) && !cells.includes(c));
      break;
    case 'nakedPair': case 'nakedTriple':
      must(cells.length === (step.kind === 'nakedPair' ? 2 : 3));
      same(at(cells), digits);
      must(digits.length === cells.length);
      crossedIn((c) => members(units[0]).includes(c) && !cells.includes(c));
      break;
    case 'hiddenPair': case 'hiddenTriple':
      must(cells.length === (step.kind === 'hiddenPair' ? 2 : 3));
      must(digits.length === cells.length);
      must(digits.every((d) => spots(units[0], d).every((c) => cells.includes(c))));
      crossedIn((c) => cells.includes(c));
      break;
    case 'xwing':
      for (const base of units.slice(0, 2)) same(spots(base, digits[0]), cells.filter((c) => members(base).includes(c)));
      must(new Set(cells).size === 4);
      same(cells, units.slice(2).flatMap((u) => members(u).filter((c) => cells.includes(c))));
      crossedIn((c) => units.slice(2).some((u) => members(u).includes(c)) && !cells.includes(c));
      break;
    case 'xywing': {
      const [pivot, a, b] = cells;
      const [x, y, z] = digits;
      same(can[pivot], [x, y]);
      same(can[a], [x, z]);
      same(can[b], [y, z]);
      must(touch(pivot, a) && touch(pivot, b));
      crossedIn((c) => touch(c, a) && touch(c, b) && c !== pivot);
      break;
    }
  }
}

/** 畫出來的理由也要成立：每個叉都要有人擋，或是之前真的劃掉過 */
function judgeDrawing(step: Step, values: number[], crossed: number[]) {
  const hint = describe(step, values, candidates(values, crossed));
  must(hint.stages.length === 3);
  must(!hint.stages.some((s) => /undefined|NaN|列列|行行/.test(s.text)), '句子壞了');
  if (['boxHidden', 'lineHidden', 'pointing', 'claiming'].includes(step.kind)) {
    const [d] = step.digits;
    const rest = UNITS[step.units[0]].filter((c) => !values[c] && !step.cells.includes(c));
    const b = blockers(values, d, rest);
    for (const f of b.found) {
      must(values[f.from] === d);
      must(f.cells.every((c) => touch(f.from, c)));
    }
    must(b.crossed.every((c) => !!(crossed[c] & (1 << (d - 1)))), '打了叉卻說不出是誰擋的');
    same([...b.found.flatMap((f) => f.cells), ...b.crossed], rest);
    const crosses = hint.stages[1].marks.flatMap((m) => (m.type === 'x' ? [m.cell] : []));
    same(crosses, rest);
  }
}

/** 照提示從頭按到底，每一步都過裁判 */
function walk(givens: number[], allowed = KINDS) {
  const solution = solve(givens)!;
  const values = givens.slice();
  const crossed = Array(81).fill(0);
  let presses = 0;
  while (values.includes(0)) {
    const chain = nextMove(values, crossed);
    must(!!chain, '提示引擎卡住了');
    const step = chain![0];
    must(allowed.includes(step.kind), `用到了更難的 ${step.kind}`);
    judge(step, values, crossed, solution);
    judgeDrawing(step, values, crossed);
    if (step.place) values[step.place.cell] = step.place.digit;
    for (const { cell, mask } of step.cross) crossed[cell] |= mask;
    if (++presses > 400) throw new Error('按了 400 次還沒完');
  }
  same(values.map((v, c) => c * 10 + v), solution.map((v, c) => c * 10 + v));
  return presses;
}

group('題庫', () => {
  it('400 題全部唯一解、180 度對稱、不重複', () => {
    const all = BANK.flat();
    expect(BANK.map((l) => l.length)).toEqual([100, 100, 100, 100]);
    expect(new Set(all).size).toBe(400);
    for (const text of all) {
      const p = parse(text);
      expect(p).toHaveLength(81);
      expect(countSolutions(p)).toBe(1);
      must(p.every((v, c) => !!v === !!p[80 - c]), '不對稱');
    }
  });

  it('難度名副其實：用到那一級的招就解得完，少一級就解不完', () => {
    BANK.forEach((list, i) => {
      for (const text of list) {
        const p = parse(text);
        expect(deduce(p, kindsUpTo(i + 1)).solved).toBe(true);
        if (i) expect(deduce(p, kindsUpTo(i)).solved).toBe(false);
      }
    });
  }, 60_000);

  it('換裝之後還是同樣難、同樣唯一解、同樣對稱', () => {
    const rng = createRng(20261224);
    for (let n = 0; n < 200; n++) {
      const level = 1 + (n % 4);
      const p = disguise(parse(rng.pick(BANK[level - 1])), rng);
      expect(countSolutions(p)).toBe(1);
      expect(gradeLevel(p)).toBe(level);
      must(p.every((v, c) => !!v === !!p[80 - c]), '不對稱');
    }
  }, 60_000);

  it('每日題：同一天同一題、每天不同、跟著星期變難', () => {
    expect(daily('2026-12-24').givens).toEqual(daily('2026-12-24').givens);
    expect(dailyLevel('2026-12-21')).toBe(1); // 週一
    expect(dailyLevel('2026-12-27')).toBe(4); // 週日
    const days = Array.from({ length: 400 }, (_, i) => daily(shiftDate('2026-12-24', i)));
    expect(new Set(days.map((d) => d.givens.join(''))).size).toBe(400);
    for (const d of days) {
      expect(countSolutions(d.givens)).toBe(1);
      expect(d.givens.filter(Boolean).length).toBeGreaterThan(20);
    }
    expect(order(3, 5).givens).toEqual(order(3, 5).givens);
  }, 60_000);
});

group('提示引擎', () => {
  it('題庫 400 題全部按提示按到底，每一步的數字與理由都過裁判，而且沒用到更高級的招', () => {
    BANK.forEach((list, i) => list.forEach((text) => walk(parse(text), kindsUpTo(i + 1))));
  }, 120_000);

  // 出題慢，平常只抽幾題；改了引擎就跑大的：SUDOKU_FRESH=2000 npx vitest run src/lib/sudoku
  const fresh = Number(process.env.SUDOKU_FRESH ?? 16);
  it(`不在題庫裡、當場亂數出的 ${fresh} 題也一樣`, () => {
    const rng = createRng(`fresh:${fresh}`);
    let n = 0;
    while (n < fresh) {
      const p = dig(1 + (n % 4), rng);
      if (!p) continue;
      expect(countSolutions(p)).toBe(1);
      walk(p);
      n++;
    }
  }, 3_600_000);

  it('玩家自己亂跳著填對了一半，提示還是接得上', () => {
    const rng = createRng('midway');
    for (let n = 0; n < 200; n++) {
      const p = parse(rng.pick(BANK[n % 4]));
      const solution = solve(p)!;
      const values = p.map((v, c) => v || (rng.chance(rng.next()) ? solution[c] : 0));
      if (values.includes(0)) walk(values);
    }
  }, 120_000);

  it('每一種招數單獨拿出來，任何盤面上找到的每一個實例都成立', () => {
    const rng = createRng('kinds');
    const seen = new Map<string, number>();
    for (let n = 0; n < 160; n++) {
      const p = parse(rng.pick(BANK[n % 4]));
      const solution = solve(p)!;
      const values = p.map((v, c) => v || (rng.chance((n % 5) * 0.1) ? solution[c] : 0));
      const crossed = Array(81).fill(0);
      const cand = candidates(values);
      for (const kind of KINDS) {
        for (const step of FINDERS[kind](values, cand)) {
          judge(step, values, crossed, solution);
          judgeDrawing(step, values, crossed);
          seen.set(kind, (seen.get(kind) ?? 0) + 1);
        }
      }
    }
    for (const kind of KINDS) expect(seen.get(kind) ?? 0, kind).toBeGreaterThan(3);
  }, 120_000);

  it('寫錯了先講寫錯的；印刷的數字永遠不會被說錯', () => {
    const rng = createRng('wrong');
    for (let n = 0; n < 300; n++) {
      const p = parse(rng.pick(BANK[n % 4]));
      const solution = solve(p)!;
      const values = p.slice();
      const cell = rng.pick(p.flatMap((v, c) => (v ? [] : [c])));
      values[cell] = (solution[cell] % 9) + 1;
      const hint = hintFor(p, values, Array(81).fill(0), solution)!;
      expect(hint.wrong).toBe(cell);
      expect(hint.kind).toBe(conflicts(values).length ? 'conflict' : 'mistake');
      expect(hint.stages.every((s) => s.text && !s.text.includes('undefined'))).toBe(true);
    }
  });

  it('開場示範：每日題幾乎每天都有線可劃，沒有的那幾天也一定有話說', () => {
    let lines = 0;
    for (let i = 0; i < 400; i++) {
      const p = daily(shiftDate('2026-12-24', i));
      const hint = showpiece(p.givens)!;
      expect(hint, p.date).not.toBeNull();
      if (hint.target) expect(hint.target.digit).toBe(solve(p.givens)![hint.target.cell]);
      if (hint.stages[1].marks.some((m) => m.type === 'ray')) lines++;
    }
    expect(lines).toBeGreaterThan(390);
  }, 60_000);

  it('解題器', () => {
    expect(countSolutions(Array(81).fill(0))).toBe(2);
    expect(countSolutions([5, 5, ...Array(79).fill(0)])).toBe(0);
    expect(deduce(Array(81).fill(0)).solved).toBe(false);
  });
});
