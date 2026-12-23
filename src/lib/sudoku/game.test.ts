import { beforeEach, describe, expect, it } from 'vitest';
import { daily, order } from './bank';
import { addResult, best, Game, keep, shelf } from './game';

const start = () => new Game(daily('2026-12-24'));
const gaps = (g: Game) => g.givens.flatMap((v, c) => (v ? [] : [c]));

describe('一局數獨', () => {
  it('印上去的改不了，寫同一個數字等於擦掉', () => {
    const g = start();
    const printed = g.givens.findIndex(Boolean);
    expect(g.write(printed, 5)).toBe(false);
    const [cell] = gaps(g);
    expect(g.write(cell, 4)).toBe(true);
    expect(g.values[cell]).toBe(4);
    g.write(cell, 4);
    expect(g.values[cell]).toBe(0);
  });

  it('寫下大字會擦掉同列同行同宮的小字，復原會一起回來', () => {
    const g = start();
    const [a, b] = gaps(g).filter((c) => c < 9);
    g.note(a, 3);
    g.note(a, 7);
    g.note(b, 3);
    expect(g.notes[a]).toBe(0b1000100);
    g.write(b, 3);
    expect(g.notes[a]).toBe(0b1000000);
    g.undo();
    expect(g.values[b]).toBe(0);
    expect(g.notes[a]).toBe(0b1000100);
    expect(g.notes[b]).toBe(0b100);
    g.undo(); g.undo(); g.undo();
    expect(g.touched).toBe(false);
    expect(g.undo()).toBe(false);
  });

  it('劃掉的候選不會被復原退掉', () => {
    const g = start();
    const [cell] = gaps(g);
    g.note(cell, 2);
    g.cross([{ cell, mask: 0b10 }]);
    expect(g.notes[cell]).toBe(0);
    g.undo();
    expect(g.crossed[cell]).toBe(0b10);
  });

  it('全部填對才算完成；填滿但有錯不算', () => {
    const g = start();
    const cells = gaps(g);
    for (const c of cells) g.write(c, g.solution[c]);
    expect(g.full && g.solved).toBe(true);
    g.write(cells[0], (g.solution[cells[0]] % 9) + 1);
    expect(g.full).toBe(true);
    expect(g.solved).toBe(false);
    expect(g.conflicts.length).toBeGreaterThan(0);
  });
});

describe('存檔', () => {
  beforeEach(() => localStorage.removeItem('wemee:sudoku'));

  it('存了再讀，一格不差', () => {
    const g = start();
    const [a, b] = gaps(g);
    g.write(a, g.solution[a]);
    g.note(b, 9);
    g.cross([{ cell: b, mask: 1 }]);
    g.seconds = 83;
    g.asks = 2;
    shelf.save(keep(shelf.load(), g));
    const back = shelf.load();
    expect(back.current).toBe(g.id);
    const h = Game.restore(back.games.find((x) => x.id === back.current)!);
    expect(h.save()).toEqual(g.save());
    expect(h.solution).toEqual(g.solution);
  });

  it('同一局只存一份；沒寫完的最多留 30 局', () => {
    let s = shelf.load();
    for (let i = 0; i < 50; i++) s = keep(s, new Game(order(1 + (i % 4), i)));
    s = keep(s, new Game(order(1, 48)));
    expect(s.games).toHaveLength(30);
    expect(new Set(s.games.map((g) => g.id)).size).toBe(30);
    expect(JSON.stringify(s).length).toBeLessThan(40_000);
  });

  it('最快紀錄：自己解的排在問過鉛筆的前面', () => {
    let s = shelf.load();
    s = addResult(s, { id: 'a', level: 2, seconds: 100, asks: 3 });
    s = addResult(s, { id: 'b', level: 2, seconds: 300, asks: 0 });
    s = addResult(s, { id: 'c', level: 2, seconds: 250, asks: 0 });
    expect(best(s, 2)?.id).toBe('c');
    expect(best(s, 1)).toBeUndefined();
  });
});
