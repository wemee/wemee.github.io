/** 看節奏與勝算用的：SIM=1 npx vitest run src/lib/games/tasting（單檔 60 秒內）。所有派工單的完整統計見 odds.make.ts */
import { describe, expect, it } from 'vitest';
import { createCustomer, HABITS, type Habit } from './customer';
import { CLERKS, FLOORS } from './maps';
import { codeOf, dutyOf, tally, type OddsFile } from './odds';
import oddsFile from './odds.json';
import { BACK, CloseCall, cutTape, type Tape } from './replay';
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

describe('沒被攔過的人看得到「差一點」', () => {
  /** 逛到 B1 清光；中途被攔而且重播講得清楚的，已經看過了，不算 */
  const first = (who: Habit, seed: number): { tape: Tape | null; gap: number } | null => {
    const core = new TastingCore({ seed });
    const bot = createCustomer(seed + 1000, who);
    const close = new CloseCall();
    let log = [core.getState()];
    for (let bought = 0; ; ) {
      const { observation } = core.step(bot.act(core.peek()));
      log.push(observation);
      if (log.length > (BACK + 1) * TICKS) log.shift();
      close.watch(log);
      if (observation.phase === 'cleared') {
        const t = close.tape;
        const f = t?.frames[t.moment];
        const c = f?.clerks.find((x) => x.id === t!.by);
        return { tape: t, gap: f ? Math.hypot(c!.x - f.shopper.x, c!.y - f.shopper.y) : 0 };
      }
      if (observation.caughtBy) {
        if (cutTape(log)!.clear || ++bought > 1 || core.done) return null;
        log = [core.next()];
      }
    }
  };
  // 手比電腦客人穩、反應也快的老手
  const careful: Habit = { lag: 0.1, horizon: 14, margin: 1.4, greed: 0, greedFor: [0, 0], slip: 0, whim: 0.5 };

  it.each([['第一次玩', HABITS.novice, 600], ['自己演的', HABITS.demo, 400], ['老手', careful, 400]] as const)('%s', (name, who, games) => {
    const clean = Array.from({ length: games }, (_, seed) => first(who, seed)).filter((x) => x !== null);
    const shown = clean.filter((x) => x.tape);
    const gaps = shown.map((x) => x.gap).sort((a, b) => a - b);
    const cast = shown.map((x) => x.tape!.lines.length);
    console.log(name, `${games} 局，B1 清光而且還沒看過的 ${clean.length} 局，放得出來 ${shown.length}（${((shown.length / clean.length) * 100).toFixed(0)}%），最近那一刻離幾格 10/50/90%：${[0.1, 0.5, 0.9].map((p) => at(gaps, p)?.toFixed(2)).join('/')}，講得到 2/3/4 個人：${[2, 3, 4].map((n) => cast.filter((c) => c === n).length).join('/')}，差點抓到你的是 ${CLERKS.map((id) => `${id} ${shown.filter((x) => x.tape!.by === id).length}`).join('、')}`);
    expect(shown.length / clean.length).toBeGreaterThan(0.8);
  });
});
