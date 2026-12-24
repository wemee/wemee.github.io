import { describe, expect, it } from 'vitest';
import { ANSWER, KINDS, WarCore, type Call, type Kind } from './core';
import { LINE, misread, review } from './talk';

const call = (o: Partial<Call> = {}): Call => ({ t: 10, kind: 'horse', by: 1, answer: 'shield', took: 0.8, dry: 0, tied: 0, spare: 6, size: 1, sent: 1, ...o });

/** 一局輸掉的仗，細節自己填 */
function lost(set: (core: WarCore) => void): string {
  const core = new WarCore();
  core.t = 150;
  core.winner = 1;
  set(core);
  return review(core, 'veteran').why;
}

describe('台詞', () => {
  it('一句最多 18 個字，手機最窄也只有一行', () => {
    for (const text of [...Object.values(LINE), ...KINDS.map(misread)]) expect([...text].length, text).toBeLessThanOrEqual(18);
  });
});

describe('結算檢討只講量到的事', () => {
  const quick = Array.from({ length: 17 }, (_, i) => call({ t: 5 + i * 8, by: i }));

  it('不到一秒就回、全部看對、沒磨墨：說的是磨墨，不是手慢', () => {
    const why = lost((c) => {
      c.armies[0].calls = quick;
      c.armies[0].stamped = { shield: 8, bow: 5, horse: 6 };
      c.armies[1].stamped = { shield: 10, bow: 9, horse: 8 };
      c.armies[1].grind = 2;
    });
    expect(why).toContain('磨墨 2 次');
    expect(why).toContain('沒磨墨');
    expect(why).not.toMatch(/秒才蓋|慢/);
  });

  it('真的量到反應慢，才說慢，而且講幾秒', () => {
    expect(lost((c) => (c.armies[0].calls = quick.map((k) => ({ ...k, took: 4.6 }))))).toContain('通常要 4.6 秒才蓋印');
    expect(lost((c) => (c.armies[0].calls = quick))).not.toContain('才蓋印');
  });

  it('看錯、沒回、只回領頭、燒到自己人、墨流掉、主將死在外面，各說各的', () => {
    expect(lost((c) => (c.armies[0].calls = quick.map((k, i) => (i < 8 ? { ...k, answer: 'bow' as const } : k))))).toContain('該蓋盾');
    expect(lost((c) => (c.armies[0].calls = quick.map((k, i) => (i < 8 ? { ...k, answer: null, took: 7 } : k))))).toContain('有 8 次煙亮了，手上有墨');
    expect(lost((c) => (c.armies[0].calls = quick.map((k, i) => (i < 8 ? { ...k, took: 0.2, dry: 4 } : k))))).toContain('有 8 次煙亮了，墨用光了，手邊沒留一滴');
    expect(lost((c) => (c.armies[0].calls = quick.map((k, i) => (i < 8 ? { ...k, took: 0.2, tied: 4 } : k))))).toContain('有 8 次煙亮了，你正在磨墨');
    expect(lost((c) => (c.armies[0].calls = quick.map((k) => ({ ...k, size: 4 }))))).toContain('領頭');
    expect(lost((c) => (c.armies[0].burnt = 700))).toContain('燒到自己人');
    expect(lost((c) => (c.armies[0].spilt = 6))).toContain('流掉 6 滴');
    expect(lost((c) => { c.armies[0].rode = 47; c.why = 'general'; })).toContain('0 分 47 秒');
  });

  it('看錯幾次就說幾次；沒有哪一種特別常錯，就不說「最常」', () => {
    const say = (...kinds: Kind[]) => lost((c) => (c.armies[0].calls = [...quick, ...kinds.map((kind, i) => call({ kind, by: 50 + i, answer: kind }))]));
    expect(say('bow')).toBe('有一次看錯：煙寫「弓」該蓋騎。');
    expect(say('bow', 'horse')).toBe('看錯 2 次：「弓」該蓋騎，「騎」該蓋盾。');
    expect(say('bow', 'bow')).toBe('看錯 2 次，都錯在煙寫「弓」，該蓋騎。');
    expect(say('bow', 'bow', 'horse')).toBe('看錯 3 次，最常錯在煙寫「弓」，該蓋騎。');
  });

  it('什麼都沒做錯就老實說差一點，不硬掰', () => {
    expect(lost((c) => { c.armies[0].calls = quick; c.armies[1].keep = 210; })).toBe('就差一點，對面的城只剩 3 筆。');
  });

  it('識破幾次照實數', () => {
    const core = new WarCore();
    core.t = 100;
    core.winner = 0;
    core.armies[0].calls = [call(), call({ by: 2, answer: 'horse' }), call({ by: 3, kind: 'bow', answer: ANSWER.bow })];
    const r = review(core, 'rookie');
    expect(r.read).toBe('煙說了 3 次，你識破 2 次，省下 2 滴墨。');
    expect(r.why).toBe('');
  });
});
