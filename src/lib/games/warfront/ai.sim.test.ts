/**
 * 難度用跑的，不用猜的。種子固定，結果每次一樣。
 * 200 局的抽樣誤差大約 ±7 個百分點，門檻都留了這個餘裕；調數值時另外用 600 局、別的種子對過。
 */
import { describe, expect, it } from 'vitest';
import { MINDS, worthRiding, type Level } from './ai';
import { brain, duel, grinding, human, reader, riding, type MakePolicy } from './sim';

const SLOW = 180_000;
/** 第一次玩：兩秒才反應、六成看得懂、不碰朱筆 */
const beginner = human({ lag: 2, sharp: 0.6, grind: 1, brush: false, clicks: 1.4 });
/** 看煙完全用猜的，其他跟第一次玩的人一樣 */
const blind = human({ lag: 2, sharp: 0, grind: 1, brush: false, clicks: 1.4 });
/** 玩過幾局：反應快、八成看得懂、會磨墨會用朱筆 */
const regular = human({ lag: 1.2, sharp: 0.8, grind: 2, brush: true, clicks: 0.9 });

const known = new Map<string, number>();
/** 同一組對局只跑一次 */
const rate = (name: string, who: MakePolicy, level: Level, games = 200): number => {
  const key = `${name} ${level} ${games}`;
  if (!known.has(key)) known.set(key, duel(who, brain(MINDS[level]), games).rate);
  return known.get(key)!;
};

describe('看煙的本事就是輸贏', () => {
  it.each(['rookie', 'veteran'] as const)('對 %s：手速、攢墨都一樣，只差蓋哪方印，看對煙比亂蓋多贏很多', (level) => {
    const hand = { lag: 1, clicks: 0.8, reserve: 2, grind: 0 };
    const [right, random, wrong] = (['right', 'random', 'wrong'] as const).map((pick) => rate(pick, reader(pick, hand), level));
    expect(right - random, `看對 ${right} 亂蓋 ${random}`).toBeGreaterThan(0.25);
    expect(random, `專挑錯的 ${wrong}`).toBeGreaterThan(wrong);
  }, SLOW);

  it('同一個人越看得懂煙，對老將贏得越多', () => {
    const [none, half, all] = [0, 0.5, 1].map((s) => rate(`看懂 ${s}`, human({ lag: 1.2, sharp: s, grind: 0, brush: true, clicks: 0.9 }), 'veteran'));
    expect(half).toBeGreaterThan(none);
    expect(all).toBeGreaterThan(half);
    expect(all - none).toBeGreaterThan(0.25);
  }, SLOW);
});

describe('難度一階一階上去', () => {
  it('第一次玩就贏得了新兵；接著挑戰老將有三四成；看不懂煙就少很多', () => {
    expect(rate('初學', beginner, 'rookie')).toBeGreaterThan(0.65);
    const next = rate('初學', beginner, 'veteran');
    expect(next).toBeGreaterThan(0.27);
    expect(next).toBeLessThan(0.48);
    expect(rate('用猜的', blind, 'veteran')).toBeLessThan(next - 0.1);
  }, SLOW);

  it('玩熟的人：新兵穩贏、老將多半贏、狼主還是很難', () => {
    const [easy, mid, hard] = [rate('玩熟', regular, 'rookie'), rate('玩熟', regular, 'veteran'), rate('玩熟', regular, 'wolf')];
    expect(easy).toBeGreaterThan(0.85);
    expect(mid).toBeGreaterThan(0.55);
    expect(mid).toBeLessThan(easy);
    expect(hard).toBeGreaterThan(0.12);
    expect(hard).toBeLessThan(0.48);
  }, SLOW);
});

describe('照著提示做，不會害到自己', () => {
  it('聽提示派主將：對老將會多贏，對新兵至少不變差', () => {
    expect(rate('初學聽提示', riding(beginner, worthRiding), 'veteran')).toBeGreaterThan(rate('初學', beginner, 'veteran'));
    expect(rate('玩熟聽提示', riding(regular, worthRiding), 'veteran')).toBeGreaterThan(rate('玩熟', regular, 'veteran') - 0.03);
    expect(rate('初學聽提示', riding(beginner, worthRiding), 'rookie')).toBeGreaterThan(rate('初學', beginner, 'rookie') - 0.05);
  }, SLOW);

  it('墨有剩就去磨，不會變差', () => {
    const plain = reader('right', { lag: 1.5, clicks: 1, reserve: 4, grind: 0 });
    expect(rate('攢墨去磨', grinding(plain), 'veteran')).toBeGreaterThan(rate('攢墨', plain, 'veteran') - 0.05);
  }, SLOW);
});
