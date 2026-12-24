/** 一局數獨的狀態與存檔。兩個網址（報紙、剪下來的那塊）共用同一份。 */
import { createStore } from '@/lib/kit/store';
import type { Puzzle } from './bank';
import { bit, conflicts, count, parse, PEERS, stringify, UNITS } from './board';
import { solve } from './solver';

/** 存檔裡的一局。題目整份存著，以後換題庫也不會弄丟寫到一半的 */
export interface Saved {
  id: string;
  level: number;
  date?: string;
  givens: string;
  values: string;
  notes: number[];
  crossed: number[];
  seconds: number;
  asks: number;
  done?: boolean;
}

export class Game {
  readonly id: string;
  readonly level: number;
  readonly date?: string;
  readonly givens: number[];
  readonly solution: number[];
  values: number[];
  notes: number[] = Array(81).fill(0);
  /** 鉛筆證明過不可能的候選。只會變多，復原也不會退掉，因為道理不會變 */
  crossed: number[] = Array(81).fill(0);
  seconds = 0;
  asks = 0;
  done = false;
  private past: { values: number[]; notes: number[] }[] = [];

  constructor(puzzle: Puzzle) {
    this.id = puzzle.id;
    this.level = puzzle.level;
    this.date = puzzle.date;
    this.givens = puzzle.givens;
    this.values = puzzle.givens.slice();
    this.solution = solve(puzzle.givens)!;
  }

  static restore(s: Saved): Game {
    const game = new Game({ id: s.id, level: s.level, date: s.date, givens: parse(s.givens) });
    Object.assign(game, {
      values: parse(s.values), notes: s.notes, crossed: s.crossed, seconds: s.seconds, asks: s.asks, done: !!s.done,
    });
    return game;
  }

  save(): Saved {
    const { id, level, date, notes, crossed, seconds, asks, done } = this;
    return { id, level, date, givens: stringify(this.givens), values: stringify(this.values), notes, crossed, seconds, asks, done };
  }

  private remember() {
    this.past.push({ values: this.values.slice(), notes: this.notes.slice() });
    if (this.past.length > 300) this.past.shift();
  }

  /** 印上去的不能改，寫完的也不用再改 */
  locked = (cell: number) => this.done || !!this.givens[cell];

  /** 寫大字。同一個數字再寫一次就是擦掉。順手把管得到的小字擦乾淨 */
  write(cell: number, digit: number): boolean {
    if (this.locked(cell)) return false;
    if (this.values[cell] === digit) return this.erase(cell);
    this.remember();
    this.values[cell] = digit;
    this.notes[cell] = 0;
    for (const p of PEERS[cell]) this.notes[p] &= ~bit(digit);
    return true;
  }

  /** 記小字，再記一次就擦掉 */
  note(cell: number, digit: number): boolean {
    if (this.locked(cell) || this.values[cell]) return false;
    this.remember();
    this.notes[cell] ^= bit(digit);
    return true;
  }

  erase(cell: number): boolean {
    if (this.locked(cell) || (!this.values[cell] && !this.notes[cell])) return false;
    this.remember();
    this.values[cell] = 0;
    this.notes[cell] = 0;
    return true;
  }

  get canUndo() {
    return !this.done && this.past.length > 0;
  }

  undo(): boolean {
    if (this.done) return false;
    const last = this.past.pop();
    if (!last) return false;
    Object.assign(this, last);
    return true;
  }

  cross(list: readonly { cell: number; mask: number }[]) {
    this.crossed = this.crossed.slice();
    for (const { cell, mask } of list) {
      this.crossed[cell] |= mask;
      this.notes[cell] &= ~mask;
    }
  }

  get full() {
    return !this.values.includes(0);
  }
  get solved() {
    return this.values.every((v, c) => v === this.solution[c]);
  }
  /** 有沒有動過筆 */
  get touched() {
    return this.values.some((v, c) => v !== this.givens[c]) || this.notes.some(Boolean);
  }
  get conflicts() {
    return conflicts(this.values);
  }
  left = (digit: number) => Math.max(0, 9 - this.values.filter((v) => v === digit).length);
  /** 這格所在、剛好填滿又不重複的列、行、宮 */
  finishedUnits(cell: number) {
    return UNITS.filter((u) => u.includes(cell) && count(u.reduce((m, c) => (this.values[c] ? m | bit(this.values[c]) : m), 0)) === 9);
  }
}

export interface Result {
  id: string;
  level: number;
  seconds: number;
  asks: number;
}

export interface Shelf {
  current?: string;
  games: Saved[];
  results: Result[];
}

export const shelf = createStore<Shelf>({ key: 'wemee:sudoku', version: 1, fallback: { games: [], results: [] } });

/** 沒寫完的留 30 局，寫完的只留最近幾局（要看號外、看自己的字） */
export function keep(s: Shelf, game: Game): Shelf {
  const others = s.games.filter((g) => g.id !== game.id);
  const open = others.filter((g) => !g.done).slice(-29);
  const done = others.filter((g) => g.done).slice(-5);
  return { ...s, current: game.id, games: [...done, ...open, game.save()] };
}

export const addResult = (s: Shelf, r: Result): Shelf => ({
  ...s,
  results: [...s.results.filter((x) => x.id !== r.id), r].slice(-400),
});

/** 某一級最快的一次，沒問過鉛筆的優先 */
export function best(s: Shelf, level: number): Result | undefined {
  return s.results
    .filter((r) => r.level === level)
    .sort((a, b) => Number(a.asks > 0) - Number(b.asks > 0) || a.seconds - b.seconds)[0];
}
