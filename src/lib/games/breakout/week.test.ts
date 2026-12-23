import { describe, expect, it } from 'vitest';
import { WEEKS, clock, dayName, dayOf, monthName, newTrip, paceOf, readTrip, replyTo, stopwatch, underway, weekendHours, weekendVerdict } from './week';

describe('一週', () => {
  it('每週六關，最後一關是週末', () => {
    for (const week of WEEKS) {
      expect(week).toHaveLength(6);
      expect(week[0].word).toBe('星期一');
      expect(week[5].twist).toBe('weekend');
    }
    expect(dayOf(7, 1)).toBe(WEEKS[1][1]);
  });
  it('越後面越快，但有上限', () => {
    expect(paceOf(0)).toBe(1);
    expect(paceOf(50)).toBeCloseTo(1.3);
  });
  it('週末用磚換算小時', () => {
    expect(weekendHours(150, 150)).toBe(48);
    expect(weekendHours(75, 150)).toBe(24);
    expect(weekendHours(0, 150)).toBe(0);
    for (const h of [0, 5, 20, 40, 48]) expect(weekendVerdict(h, false)).toBeTruthy();
  });
  it('打到一半存起來，讀回來是同一天、同樣的特休', () => {
    const friday = { week: 2, day: 4, lives: 1, broken: 812, seconds: 203.5, helped: true };
    expect(readTrip(JSON.parse(JSON.stringify(friday)))).toEqual(friday);
    expect(underway(friday)).toBe(true);
    expect([dayName(4), dayName(5)]).toEqual(['星期五', '週末']);
  });
  it('沒存過、存壞了、被改過，都從星期一開始', () => {
    const good = { week: 0, day: 4, lives: 2, broken: 10, seconds: 5, helped: false };
    const bad = [undefined, null, 7, 'x', {}, [], { ...good, day: 6 }, { ...good, lives: 0 }, { ...good, lives: 99 }, { ...good, week: -1 }, { ...good, day: 1.5 }, { ...good, seconds: null }];
    for (const raw of bad) expect(readTrip(raw)).toEqual(newTrip());
    expect(underway(newTrip())).toBe(false);
  });
  it('回嘴與報時', () => {
    expect(replyTo('加班')).toEqual({ open: '「加班」砌好了。', done: '「加班」沒了。' });
    expect(replyTo('期末報告').done).toContain('還是要交');
    expect(clock(38.4)).toBe('38 秒');
    expect(clock(75)).toBe('1 分 15 秒');
    // 跑馬錶寫 0:38，結果就不能說 39 秒
    expect(clock(38.95)).toBe('38 秒');
    expect(clock(59.7)).toBe('59 秒');
    expect(stopwatch(75.9)).toBe('1:15');
    expect(monthName(12)).toBe('十二');
  });
});
