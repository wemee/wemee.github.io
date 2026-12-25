import { describe, expect, it } from 'vitest';
import { Bet, type Noise } from './bet';
import { FAKE, HAMMERS } from './numbers';

function table(calm = false) {
  const said: string[] = [], heard: Noise[] = [];
  const game = new Bet({ say: (s) => said.push(s), play: (n) => heard.push(n), turn: () => {} }, calm);
  /** 跑到某件事發生，回傳花了幾秒 */
  const until = (done: () => boolean, limit = 20) => {
    let s = 0;
    for (; !done(); s += 1 / 60) { if (s > limit) throw new Error(`等太久：${game.phase} ${game.round}`); game.step(1 / 60); }
    return s;
  };
  return { game, said, heard, until };
}

describe('跟費馬賭', () => {
  it('沒人碰：自己演到 17 前面就停，不會把後面演完', () => {
    const { game, said, until } = table();
    expect(until(() => game.waiting)).toBeLessThan(5);
    expect(game.n).toBe(17);
    expect(said.at(-1)).toContain('換你');
    for (let i = 0; i < 1200; i++) game.step(1 / 60);
    expect(game.n).toBe(17);
    expect(game.waiting).toBe(true);
  });

  it.each([true, false])('一路押 %s：前五盞都亮，第六盞亮一下就滅', (on) => {
    const { game, said, heard, until } = table();
    let time = 0;
    for (const n of [17, 257, 65537]) {
      time += until(() => game.waiting && game.n === n);
      game.place(on);
      time += until(() => game.phase === 'lit');
      expect(game.glow).toBe(1);
    }
    time += until(() => game.waiting && game.n === FAKE);
    game.place(on);
    time += until(() => game.phase === 'lit');
    expect(said.at(-1)).toBe('亮了！');
    time += until(() => game.phase === 'out');
    expect(game.glow).toBe(0);
    expect(said.at(-1)).toContain(on ? '騙了你' : '被你說中');
    expect(heard.filter((x) => x === 'lamp')).toHaveLength(6);
    // 手快的人不到二十秒就遇到那一刻
    expect(time).toBeLessThan(20);
  });

  it('還在跑就先押：到了直接走過去；最後一盞不收先押的', () => {
    const { game, until } = table();
    until(() => game.phase === 'lit');
    game.place(true);
    until(() => game.round === 2 && game.phase === 'lit');
    expect(game.bet).toBe(true);
    game.place(false);
    until(() => game.round === 3 && game.phase === 'lit');
    game.place(true);
    until(() => game.round === 4 && game.phase === 'lit');
    expect(game.place(true)).toBe(false);
    until(() => game.waiting && game.n === FAKE);
    for (let i = 0; i < 200; i++) game.step(1 / 60);
    expect(game.waiting).toBe(true);
  });

  function atStone(calm = false) {
    const x = table(calm);
    for (let i = 0; i < 4; i++) { x.until(() => x.game.waiting); x.game.place(true); x.game.step(1 / 60); }
    x.until(() => x.game.phase === 'knock');
    return x;
  }
  it.each([true, false])('十把槌子，只有 641 敲得開（減少動態：%s）', (calm) => {
    const { game, said, until } = atStone(calm);
    for (const p of HAMMERS.slice(0, -1)) {
      expect(game.hit(p)).toBe(true);
      until(() => !game.swing);
      expect(said.at(-1)).toContain(`餘 ${FAKE % p}`);
      expect(game.phase).toBe('knock');
    }
    game.hit(641);
    until(() => game.phase === 'open');
    expect(said.at(-1)).toContain('641 × 6,700,417');
    game.look(); // 剛敲開就連點，不能把石頭收走
    expect(game.phase).toBe('open');
    until(() => game.t > 1);
    game.look();
    expect(game.phase).toBe('after');
    until(() => game.t > 1);
    game.again();
    expect([game.n, game.stone, game.split, game.tried.size]).toEqual([17, 0, 0, 0]);
  });
  it('連點不會白點：上一把先算落下', () => {
    const { game, until } = atStone();
    game.hit(65);
    game.hit(129);
    expect([...game.tried]).toEqual([65]);
    game.hit(641);
    expect(game.hit(193)).toBe(false); // 641 已經敲開了
    expect(game.phase).toBe('open');
    until(() => game.split === 1);
    expect([...game.tried]).toEqual([65, 129, 641]);
  });
  it('第一把就挑 641，有不一樣的話', () => {
    const { game, said, until } = atStone();
    game.hit(641);
    until(() => game.phase === 'open');
    expect(said.at(-1)).toContain('偷看');
  });
});
