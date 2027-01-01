/** 看節奏與勝算用的：SIM=1 npx vitest run src/lib/games/tasting（單檔 60 秒內）。所有派工單的完整統計見 odds.make.ts */
import { describe, expect, it } from 'vitest';
import { createCustomer, HABITS } from './customer';
import { CLERKS, FLOORS } from './maps';
import { codeOf, dutyOf, tally, type OddsFile } from './odds';
import oddsFile from './odds.json';
import { TICKS } from './rules';
import { TastingCore } from './TastingCore';
import type { Order } from './types';

const odds = oddsFile as OddsFile;
const NAMES: Record<Order, string> = { chase: '盯', ahead: '堵', flank: '包', shy: '閃' };
const say = (code: number) => CLERKS.map((id) => (dutyOf(code)[id] ? NAMES[dutyOf(code)[id]!] : '－')).join('');
const at = (list: number[], p: number) => list[Math.floor(p * (list.length - 1))];
const team = (order: Order) => ({ jerky: order, mochi: order, milk: order, orange: order });
const MIXED = { jerky: 'chase', mochi: 'ahead', milk: 'flank', orange: 'shy' } as const;

describe('第一層撐多久才第一次被攔下', () => {
  /** 清光就上樓接著算，所以撐過第一層的人也有數字 */
  const firstCatch = (who: keyof typeof HABITS, games: number) =>
    Array.from({ length: games }, (_, seed) => {
      const core = new TastingCore({ seed });
      const bot = createCustomer(seed + 1000, HABITS[who]);
      const f = core.peek();
      while (f.phase !== 'caught') {
        core.tick(bot.act(f));
        if (core.peek().phase === 'cleared') core.next();
      }
      return f.tick / TICKS;
    }).sort((a, b) => a - b);

  it.each([['novice', 40, 90], ['clumsy', 20, 60], ['demo', 60, 200]] as const)('%s 的中位數在 %i～%i 秒', (who, low, high) => {
    const secs = firstCatch(who, 400);
    console.log(who, '第一次被攔（秒）10/25/50/75/90%：', [0.1, 0.25, 0.5, 0.75, 0.9].map((p) => at(secs, p).toFixed(0)).join('/'));
    expect(at(secs, 0.5)).toBeGreaterThan(low);
    expect(at(secs, 0.5)).toBeLessThan(high);
  });
});

describe('換你當樓管', () => {
  it('四個都盯著他：比各拿一種更擠成一串，也更常讓他跑掉', () => {
    for (const level of [0, 1, 2]) {
      const same = tally(team('chase'), level, 400, undefined, 50_000);
      const mixed = tally(MIXED, level, 400, undefined, 50_000);
      console.log(FLOORS[level].id, '四個都盯', same, '各拿一種', mixed);
      expect(same.bunched).toBeGreaterThan(mixed.bunched * 1.5);
      expect(mixed.rate).toBeGreaterThan(same.rate);
    }
  });

  it('odds.json 和現在的規則對得上，而且最好、最差的派法換一批 seed 也還是一好一壞', () => {
    odds.floors.forEach((floor, level) => {
      for (const people of [4, 3, 2]) {
        const codes = floor.rate.map((_, code) => code).filter((code) => Object.keys(dutyOf(code)).length === people)
          .sort((a, b) => floor.rate[b] - floor.rate[a] || floor.secs[a] - floor.secs[b]);
        const [best, worst] = [codes[0], codes[codes.length - 1]].map((code) => ({ code, ...tally(dutyOf(code), level, 200, undefined, 90_000) }));
        console.log(FLOORS[level].id, `${people} 人`, [best, worst].map((t) => `${say(t.code)} 存檔 ${floor.rate[t.code]}% 重算 ${(t.rate * 100).toFixed(0)}%／${t.secs.toFixed(0)} 秒`).join('　最差 '));
        // 各 200、400 局，誤差大約 ±7 個百分點；最好最差是挑出來的，會再往中間縮一點
        expect(Math.abs(best.rate * 100 - floor.rate[best.code])).toBeLessThan(13);
        expect(Math.abs(worst.rate * 100 - floor.rate[worst.code])).toBeLessThan(13);
        // 兩個人本來就圍不住（週年慶那層最好的派法也只有一成），只看三、四個人的差距夠不夠大
        expect(best.rate).toBeGreaterThan(people > 2 ? worst.rate + 0.25 : worst.rate);
      }
    });
    expect(codeOf(MIXED)).toBe(1 * 125 + 2 * 25 + 3 * 5 + 4);
  });
});
