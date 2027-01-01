/** 流程的純邏輯：重播剪哪裡、講哪幾句，班表、分布、收據 */
import { describe, expect, it, vi } from 'vitest';
import { Act } from './act';
import { createCustomer, HABITS } from './customer';
import { DAYS, luckOf, queueOf, rankOf, rateOf, spread } from './days';
import { CLERKS, FLOORS, gridOf } from './maps';
import { codeOf } from './odds';
import { basket, nemesis, newLedger, note, paid, rowsOf } from './receipt';
import { BACK, CloseCall, cutTape, lineAt, playTime, spans, type Tape } from './replay';
import { RULES, TICKS } from './rules';
import { TastingCore } from './TastingCore';
import type { Clerk, ClerkId, PlayFrame } from './types';
import { CHATTER, told, WHY, HINT, TRICKS } from './words';

/** 讓電腦客人逛到被攔下，交出那條命的每一步 */
function caughtLog(seed: number): PlayFrame[] {
  const core = new TastingCore({ seed });
  const bot = createCustomer(seed + 7, HABITS.novice);
  let log = [core.getState()];
  for (let i = 0; i < 300 * TICKS; i++) {
    const { observation } = core.step(bot.act(core.peek()));
    log.push(observation);
    if (observation.phase === 'caught') return log;
    if (observation.phase === 'cleared') log = [core.next()];
  }
  throw new Error(`seed ${seed} 一直沒被攔下`);
}
const logs = Array.from({ length: 24 }, (_, seed) => caughtLog(seed));

describe('重播', () => {
  it('最後一格是被攔下的那一格，最後一句講攔到你的人，沒有人被講兩次', () => {
    for (const log of logs) {
      const tape = cutTape(log)!;
      expect(tape.frames.at(-1)).toBe(log.at(-1));
      expect(tape.by).toBe(log.at(-1)!.caughtBy);
      expect(tape.lines.at(-1)!.clerk).toBe(tape.by);
      expect(new Set(tape.lines.map((l) => l.clerk)).size).toBe(tape.lines.length);
      expect(tape.frames.length).toBeLessThanOrEqual(BACK * TICKS);
    }
  });

  it('講到某個人的時候，他真的在場，而且在做旁白說的那件事', () => {
    let clear = 0;
    for (const log of logs) {
      const tape = cutTape(log)!;
      clear += Number(tape.clear);
      spans(tape.lines).forEach(([from, to], i) => {
        const { clerk, rule } = tape.lines[i];
        const end = tape.frames.length - 1;
        const then = tape.frames[(Math.floor(from * end) + Math.floor(to * end)) >> 1].clerks.find((c) => c.id === clerk)!;
        if (rule === 'passing') expect(then.mood).toBe('stall');
        else if (tape.clear && i < tape.lines.length - 1) {
          expect(then.mood, `${clerk}`).toBe('work');
          expect(rule).toBe(then.order);
        }
      });
    }
    // 大部分的第一次都要講得清楚，不然最重要的那一分鐘會一直延後
    expect(clear).toBeGreaterThan(logs.length / 2);
  });

  it('包另一頭講得出線從誰身上拉；正式關卡裡都是肉乾姐', () => {
    const pulls = logs.flatMap((log) => cutTape(log)!.lines.filter((l) => l.rule === 'flank'));
    expect(pulls.length).toBeGreaterThan(3);
    for (const line of pulls) {
      expect(line.from).toBe('jerky');
      expect(told(line)).toContain('肉乾姐');
    }
  });

  it('整段不超過 14 秒，每一句都留得夠久', () => {
    for (const log of logs) {
      const tape = cutTape(log)!;
      expect(0.4 + 1.2 + playTime(tape) + 1.2 + 1.5).toBeLessThan(14);
      for (const [from, to] of spans(tape.lines)) expect((to - from) * playTime(tape)).toBeGreaterThan(1.4);
    }
  });

  it('句子照順序講完', () => {
    const tape = cutTape(logs[0])!;
    const heard = Array.from({ length: 101 }, (_, i) => lineAt(tape, i / 100));
    expect(heard[0]).toBe(0);
    expect(heard.at(-1)).toBe(tape.lines.length - 1);
    expect([...heard].sort((a, b) => a - b)).toEqual(heard);
  });
});

describe('差一點', () => {
  const gapAt = (f: PlayFrame, id: ClerkId) => {
    const c = f.clerks.find((x) => x.id === id)!;
    return Math.hypot(c.x - f.shopper.x, c.y - f.shopper.y);
  };
  /** 電腦客人逛到 B1 清光，沿路記最驚險的那一次 */
  function stroll(seed: number): { tape: Tape | null; gaps: number[] } {
    const core = new TastingCore({ seed });
    const bot = createCustomer(seed + 7, HABITS.novice);
    const close = new CloseCall();
    const gaps: number[] = [];
    let log = [core.getState()];
    while (!core.done) {
      const { observation } = core.step(bot.act(core.peek()));
      log.push(observation);
      if (log.length > (BACK + 1) * TICKS) log.shift();
      const before = close.tape;
      close.watch(log);
      if (close.tape && close.tape !== before) gaps.push(gapAt(close.tape.frames[close.tape.moment], close.tape.by));
      if (observation.phase === 'cleared') break;
      if (observation.phase === 'caught') log = [core.next()];
    }
    return { tape: close.tape, gaps };
  }
  const strolls = Array.from({ length: 16 }, (_, seed) => stroll(seed));
  const tapes = strolls.flatMap((s) => (s.tape ? [s.tape] : []));

  it('多數局都挑得出來，而且一定講得出兩個人以上', () => {
    expect(tapes.length).toBeGreaterThan(12);
    for (const tape of tapes) {
      expect(tape.clear).toBe(true);
      expect(tape.lines.filter((l) => l.rule !== 'passing').length).toBeGreaterThan(1);
      expect(tape.lines.at(-1)).toMatchObject({ clerk: tape.by });
      expect(tape.lines.at(-1)!.rule).not.toBe('passing');
    }
  });

  it('那一刻他真的在追、真的很近，之後你真的跑掉了', () => {
    for (const { frames, moment, by } of tapes) {
      const then = frames[moment];
      expect(then.haggle).toBe(0);
      expect(then.resting).toBe(false);
      expect(then.clerks.find((c) => c.id === by)!.mood).toBe('work');
      expect(gapAt(then, by)).toBeLessThan(2.5);
      expect(gapAt(then, by)).toBeGreaterThanOrEqual(RULES.touch);
      const tail = frames.slice(moment);
      expect(tail.length).toBe(0.8 * TICKS + 1);
      for (const f of tail) expect([f.phase, f.haggle, f.caughtBy]).toEqual(['play', 0, null]);
      expect(gapAt(tail.at(-1)!, by)).toBeGreaterThan(gapAt(then, by));
    }
  });

  it('一路只換成更近的那一次', () => {
    for (const { gaps } of strolls) expect(gaps).toEqual([...new Set(gaps)].sort((a, b) => b - a));
    expect(strolls.some(({ gaps }) => gaps.length > 2)).toBe(true);
  });

  it('整段一樣不超過 14 秒，每一句都唸得完；只留一段，不會越玩越吃記憶體', () => {
    for (const tape of tapes) {
      expect(0.4 + 1.2 + playTime(tape) + 1.2 + 1.5).toBeLessThan(14);
      for (const [from, to] of spans(tape.lines)) expect((to - from) * playTime(tape)).toBeGreaterThan(1.4);
      expect(tape.frames.length).toBeLessThanOrEqual((BACK + 0.8) * TICKS);
    }
  });
});

describe('演出被打斷', () => {
  it('跳過會把剩下的等待都走完，下一段照常演', async () => {
    const act = new Act();
    const seen: number[] = [];
    const end = vi.fn();
    const show = (async () => {
      act.scene();
      await act.wait(5, (k) => seen.push(k));
      await act.wait(5);
      end();
      act.scene();
      await act.wait(1);
      end();
    })();
    act.update(1);
    act.skip();
    await new Promise((r) => setTimeout(r));
    expect(seen.at(-1)).toBe(1);
    expect(end).toHaveBeenCalledTimes(1);
    act.rush();
    await show;
    expect(end).toHaveBeenCalledTimes(2);
  });
});

describe('班表', () => {
  it('第一天四個都盯著他是很差的派法，第三天全部盯著他也是最差的', () => {
    const [one, , three] = DAYS;
    const day1 = spread(one.orders, one.level, one.deck);
    expect(day1).toHaveLength(256);
    expect(rankOf(day1, rateOf(one.orders, one.level))).toBeGreaterThan(200);
    const day3 = spread(three.orders, three.level, three.deck);
    expect(day3).toHaveLength(16);
    expect(rankOf(day3, rateOf(three.orders, three.level))).toBe(16);
    // 兩個膽小的反而最會圍
    const best = day3.reduce((a, b) => (b.rate > a.rate ? b : a));
    expect(best.code).toBe(codeOf({ jerky: 'shy', mochi: 'shy', milk: 'chase', orange: 'chase' }));
  });
  it('第二天少一個人，64 種裡超過七成的不到十分之一', () => {
    const two = DAYS[1];
    const all = spread(two.orders, two.level, two.deck);
    expect(all).toHaveLength(64);
    expect(all.filter((x) => x.rate > 70).length).toBeLessThan(6.4);
    expect(two.orders.orange).toBeUndefined();
    // 一開始給的派法不是答案
    expect(rankOf(all, rateOf(two.orders, two.level))).toBeGreaterThan(3);
  });
  it('運氣好壞分開講', () => {
    expect([luckOf(true, 20), luckOf(false, 20), luckOf(true, 85), luckOf(false, 85), luckOf(true, 50)]).toEqual(['lucky', 'hopeless', 'solid', 'unlucky', 'even']);
  });
  it('四個都盯著他，開店之後常常看得到三個人排隊；堵前面的不會', () => {
    const grid = gridOf(FLOORS[0]);
    const lined = (order: 'chase' | 'ahead') => Array.from({ length: 12 }, (_, seed) => {
      const core = new TastingCore({ seed, level: 0, duty: Object.fromEntries(CLERKS.map((id) => [id, order])) });
      const bot = createCustomer(seed * 7919 + 13, HABITS.duty);
      let run = 0;
      while (!core.done) {
        core.tick(bot.act(core.peek()));
        run = queueOf(core.getState(), grid) >= 3 ? run + 1 : Math.max(0, run - 2);
        if (run > 1.5 * TICKS) return 1;
      }
      return 0;
    }).reduce<number>((a, b) => a + b, 0);
    expect(lined('chase')).toBeGreaterThan(8);
    expect(lined('ahead')).toBeLessThan(lined('chase'));
  });
  it('面對面走過來的不算排隊', () => {
    const clerk = (id: ClerkId, x: number, dir: 1 | 3): Clerk => ({ id, x, y: 7, dir, order: 'chase', mood: 'work', target: { x: 9, y: 7 }, via: null, path: [x + (dir === 3 ? 1 : -1), x + (dir === 3 ? 2 : -2)].map((p) => ({ x: p, y: 7 })) });
    const frame = (clerks: Clerk[]) => ({ ...logs[0][0], clerks });
    const grid = gridOf(FLOORS[0]);
    expect(queueOf(frame([clerk('jerky', 5, 3), clerk('mochi', 4, 3), clerk('milk', 3, 3)]), grid)).toBe(3);
    expect(queueOf(frame([clerk('jerky', 5, 3), clerk('mochi', 6, 1)]), grid)).toBe(1);
  });
});

describe('收據', () => {
  it('買了什麼、誰最常攔到你、付多少，跟發生過的事一致', () => {
    const book = newLedger();
    const at = { x: 1, y: 1 };
    for (const clerk of ['milk', 'orange', 'orange'] as const) note(book, { type: 'caught', at, clerk });
    note(book, { type: 'eat', at });
    note(book, { type: 'special', at, kind: 0, points: 30 });
    note(book, { type: 'deal', at, clerk: 'mochi', count: 1 });
    book.score = 51;
    expect(nemesis(book)).toEqual({ clerk: 'orange', times: 2 });
    expect(basket(book).map((b) => [b.clerk, b.count, b.money])).toEqual([['milk', 1, 100], ['orange', 2, 200]]);
    expect(paid(book)).toBe(300);
    const rows = rowsOf(book, { value: 99, isNew: false });
    expect(rows[0]).toMatchObject({ count: '2 口', money: '0' });
    expect(rows.find((r) => r.kind === 'big')!.money).toBe('51');
    expect(rows.at(-1)!.count).toBe('99');
  });
  it('一樣多次就算最後攔到你的那個', () => {
    const book = { ...newLedger(), bought: ['jerky', 'mochi', 'milk'] as ClerkId[] };
    expect(nemesis(book)!.clerk).toBe('milk');
    const row = rowsOf(book, { value: 0, isNew: true }).find((r) => r.count === '鮮乳哥')!;
    expect(row.name).toBe('最後攔到你');
  });
});

describe('台詞', () => {
  it('每人 6～10 句，泡泡放得下；四招都有提示和理由', () => {
    for (const id of CLERKS) {
      expect(CHATTER[id].length).toBeGreaterThanOrEqual(6);
      expect(CHATTER[id].length).toBeLessThanOrEqual(10);
      for (const line of CHATTER[id]) expect(line.length, line).toBeLessThanOrEqual(13);
    }
    for (const id of TRICKS) expect(HINT[id] && WHY[id]).toBeTruthy();
  });
});
