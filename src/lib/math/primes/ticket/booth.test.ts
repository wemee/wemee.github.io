import { describe, expect, it } from 'vitest';
import { lucasLehmer } from '../../numbers/checks';
import { Booth } from './booth';
import { pack, quick, rowsOf, stepAt } from './lottery';

/** worker 做的事搬到這裡當場算完。slow 的時候永遠不回答 */
function open({ calm = false, slow = false } = {}) {
  const said: string[] = [];
  const game: Booth = new Booth({
    say: (t) => said.push(t),
    play() {},
    ask(p) {
      if (slow && p !== 127) return game.take({ factor: null });
      const factor = quick(p);
      game.take({ factor });
      if (factor) return;
      const all = [...lucasLehmer(p)], rows = rowsOf(p, 256);
      for (let r = 0; r < rows; r++) game.take({ row: pack(all[stepAt(r, rows, p)]!, p) });
      game.take({ prime: all.at(-1) === 0n });
    },
  }, () => 256, () => 0.5, calm);
  const wait = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) game.step(1 / 60); };
  game.push(127);
  return { game, said, wait };
}

describe('機器', () => {
  it('示範那張 127：五秒內整列全暗，大燈亮，不算進你抽的', () => {
    const { game, said, wait } = open();
    wait(5);
    expect(game.now).toMatchObject({ p: 127, state: 'win' });
    expect([game.glow, game.drawn, game.won, game.shown]).toEqual([1, 0, 0, 126]);
    expect(said.at(-1)).toBe('整列全暗，中了！2¹²⁷ − 1\u00a0是質數，39 位。換你抽。');
  });
  it('示範到一半就抽：很快換手，字也跟著換', () => {
    const { game, said, wait } = open();
    wait(1);
    game.hurry = true;
    game.draw(1);
    wait(1.6);
    expect(game.cur).toBe(1);
    expect(said.at(-1)).toMatch(/^抽到|^槓龜|中了！/);
  });
  it('連抽十張：十張都算數，不會重複，最後講總數', () => {
    const { game, said, wait } = open();
    wait(5);
    game.draw(10);
    expect(game.waiting).toBe(10);
    game.draw(3); // 排滿了
    expect(game.waiting).toBe(10);
    wait(40);
    expect(game.busy).toBe(false);
    expect(game.drawn).toBe(10);
    expect(new Set(game.tape.map((t) => t.p)).size).toBe(11);
    expect(said.at(-1)).toMatch(game.won ? /^這十張中了/ : /^十張都槓龜/);
  });
  it('大燈亮之前不說破', () => {
    const { game, said, wait } = open();
    while (game.now?.state !== 'win') wait(1 / 60);
    wait(0.3);
    expect([game.glow, game.now.note, said.length]).toEqual([0, '', 0]);
    wait(0.3);
    expect(game.now.note).toBe('中了，39 位');
  });
  it('連抽完馬上自己填：總數不會蓋掉那一張的結果', () => {
    const { game, said, wait } = open();
    wait(5);
    game.draw(10);
    while (game.waiting || game.now?.state === 'run') wait(1 / 60);
    game.push(521);
    wait(8);
    expect(said.at(-1)).toMatch(/^整列全暗，中了！2⁵²¹/);
  });
  it('自己填的：11 被 23 分掉，4423 中，都不算進抽了幾張', () => {
    const { game, said, wait } = open();
    wait(5);
    game.push(11);
    wait(2);
    expect(said.at(-1)).toBe('槓龜。2¹¹ − 1 ＝ 2047 ＝ 23 × 89，棋盤都不用跑。');
    game.push(4423);
    wait(6);
    expect(said.at(-1)).toBe('整列全暗，中了！2⁴⁴²³ − 1\u00a0是質數，1,332 位，第 20 個梅森質數。');
    expect(game.drawn).toBe(0);
  });
  it('算太久的，再抽一張就丟掉，不算進去', () => {
    const { game, said, wait } = open({ slow: true });
    wait(5);
    game.push(44497);
    wait(4);
    expect(said.at(-1)).toContain('還在算');
    game.push(7);
    wait(1);
    expect(game.tape[1]!.state).toBe('drop');
    expect(game.now!.p).toBe(7);
  });
  it('減少動態效果：答案一到就是結果', () => {
    const { game, wait } = open({ calm: true });
    wait(0.1);
    expect([game.now!.state, game.glow]).toEqual(['win', 1]);
  });
});
