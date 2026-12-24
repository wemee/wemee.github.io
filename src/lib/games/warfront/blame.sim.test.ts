/**
 * 檢討要和真的打完的仗對得起來。假人有什麼毛病是我們給的，檢討就該講那個毛病，不能拿別的來冤枉他。
 * 手寫的帳本（talk.test.ts）驗不到「帳記錯了」，所以這裡每一局都從頭打到尾。
 */
import { describe, expect, it } from 'vitest';
import { MINDS, type Level } from './ai';
import { ANSWER, READ, type WarCore } from './core';
import { brain, human, play, reader, type MakePolicy } from './sim';
import { review } from './talk';

const SLOW = 180_000;
const GAMES = 40;
/** 看得懂煙的人。reserve 是攢到幾滴才主動出兵，也就是手邊留幾滴等煙 */
const right = (lag: number, reserve: number, clicks = 0.4) => reader('right', { lag, clicks, reserve, grind: 0 });

function battles(who: MakePolicy, level: Level) {
  const all: WarCore[] = [];
  for (let i = 0; i < GAMES; i++) all.push(play(who, brain(MINDS[level]), i).core);
  const lost = all.filter((c) => c.winner === 1).map((c) => review(c, level).why);
  const calls = all.flatMap((c) => c.armies[0].calls);
  return { lost, calls, wrong: calls.filter((c) => c.answer && c.answer !== ANSWER[c.kind]).length };
}
const share = (list: string[], what: RegExp) => list.filter((s) => what.test(s)).length / list.length;

describe('輸了以後說的是真的原因', () => {
  it.each(['veteran', 'wolf'] as const)('對 %s：0.6 秒就看對、但有墨就花光的人。說他墨用光了，絕不說他手慢或看錯', (level) => {
    const { lost, wrong } = battles(right(0.6, 1), level);
    expect(lost.length).toBeGreaterThan(8);
    expect(wrong).toBe(0);
    expect(share(lost, /秒才蓋印|看錯|沒回它/), lost.join('\n')).toBe(0);
    expect(share(lost, /墨用光了，手邊沒留一滴/), lost.join('\n')).toBeGreaterThan(0.9);
  }, SLOW);

  it.each(['veteran', 'wolf'] as const)('對 %s：0.8 秒看對、手邊也留著墨的人。三種都不能說', (level) => {
    const { lost, calls, wrong } = battles(right(0.8, 3, 0.6), level);
    expect(lost.length).toBeGreaterThan(5);
    expect(wrong / calls.length).toBeLessThan(0.01);
    expect(share(lost, /秒才蓋印|看錯|沒回它|墨用光/), lost.join('\n')).toBe(0);
  }, SLOW);

  it('真的慢五秒的人，才說他慢；說出來的秒數只算有墨的時候，不會比他實際的更慢', () => {
    const { lost } = battles(right(5, 3), 'wolf');
    expect(share(lost, /秒才蓋印/), lost.join('\n')).toBeGreaterThan(0.7);
    for (const s of lost) for (const [, n] of s.matchAll(/通常要 ([\d.]+) 秒/g)) expect(Number(n), s).toBeLessThan(5 - READ.clear + 0.2);
  }, SLOW);

  it('專挑錯的、亂蓋的人，說他看錯', () => {
    for (const pick of ['wrong', 'random'] as const) {
      const { lost } = battles(reader(pick, { lag: 1, clicks: 0.8, reserve: 2, grind: 0 }), 'veteran');
      expect(share(lost, /看錯/), `${pick}\n${lost.join('\n')}`).toBeGreaterThan(0.6);
    }
  }, SLOW);

  it('一般人全部看對，一次都不會被記成看錯', () => {
    const { calls, wrong } = battles(human({ lag: 1.2, sharp: 1, grind: 0, brush: true, clicks: 0.9 }), 'veteran');
    expect(wrong / calls.length).toBeLessThan(0.02);
  }, SLOW);
});
