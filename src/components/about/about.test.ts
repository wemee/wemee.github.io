import { describe, expect, it } from 'vitest';
import { works } from '@/data/works';
import { createRng } from '@/lib/kit/rng';
import { GEARS, STRINGS, VIOLIN, gearAt, stringAt, stringOffset, zoneAt, type Zone } from './anatomy';
import { LIMIT, Mood } from './mood';
import { span, stack, zh } from './tower';

/** 一直戳到翻臉，回傳戳了幾下；戳不到就回 Infinity */
function untilFlip(zone: () => Zone, gap: number, max = 200) {
  const mood = new Mood();
  for (let n = 1; n <= max; n++) {
    mood.poke(zone());
    if (mood.turned) return n;
    mood.update(gap);
  }
  return Infinity;
}

describe('脾氣', () => {
  it('連戳鼻子八下翻臉，肚子更快', () => {
    expect(untilFlip(() => 'nose', 0.4)).toBe(8);
    expect(untilFlip(() => 'belly', 0.4)).toBe(6);
  });

  it('到處亂戳，十幾下內一定看得到翻臉', () => {
    const rng = createRng(7);
    const zones: Zone[] = ['nose', 'lens', 'beard', 'hair', 'gear', 'belly', 'plate', 'coat'];
    const runs = Array.from({ length: 500 }, () => untilFlip(() => rng.pick(zones), rng.range(0.25, 1.1)));
    expect(Math.min(...runs)).toBeGreaterThanOrEqual(6);
    expect(Math.max(...runs)).toBeLessThanOrEqual(20);
  });

  it('慢慢戳不會翻臉', () => {
    expect(untilFlip(() => 'nose', 4)).toBe(Infinity);
  });

  it('翻臉前一定先警告', () => {
    for (const zone of ['nose', 'belly', 'lens', 'plate'] as Zone[]) {
      const mood = new Mood();
      const said: string[] = [];
      while (!mood.turned) said.push(mood.poke(zone));
      expect(said).toContain('再戳，我要翻臉了。');
    }
  });

  it('撥琴會消氣，GDAE 照順序撥他會誇', () => {
    const mood = new Mood();
    while (mood.level !== 'steaming') mood.poke('nose');
    const said = Array.from({ length: 8 }, (_, i) => mood.pluck(i % 4));
    expect(mood.level).toBe('calm');
    expect(said).toContain('好一點了。');
    expect(said[3]).toBe('音是準的。');
  });

  it('翻臉之後只有道歉有用', () => {
    const mood = new Mood();
    while (!mood.turned) mood.poke('nose');
    mood.pluck(0);
    mood.update(60);
    expect(mood.turned).toBe(true);
    expect(mood.anger).toBe(LIMIT);
    expect(mood.sorry()).toBe('算了。');
    expect(mood.level).toBe('calm');
    while (!mood.turned) mood.poke('nose');
    expect(mood.sorry()).toBe('下不為例。');
  });

  it('示範用的手套戳再多下也不會惹毛他', () => {
    const mood = new Mood();
    for (let i = 0; i < 50; i++) mood.poke('nose', true);
    expect(mood.level).toBe('calm');
    expect(mood.pokes).toBe(0);
  });
});

describe('解剖圖', () => {
  it('五官與零件都在該在的地方', () => {
    expect(zoneAt(508, 470)).toBe('nose');
    expect(zoneAt(432, 398)).toBe('lens');
    expect(zoneAt(585, 398)).toBe('lens');
    expect(zoneAt(510, 590)).toBe('beard');
    expect(zoneAt(400, 120)).toBe('hair');
    expect(zoneAt(512, 815)).toBe('belly');
    expect(zoneAt(512, 910)).toBe('plate');
    expect(zoneAt(280, 780)).toBe('coat');
  });

  it('每顆齒輪都戳得到，被外套擋住的那一半不算', () => {
    expect(gearAt(110, 750)).toBe(0);
    expect(gearAt(240, 580)).toBe(1);
    expect(gearAt(GEARS[2].cx + 30, GEARS[2].cy)).toBe(2);
    expect(gearAt(GEARS[3].cx, GEARS[3].cy)).toBe(3);
    expect(gearAt(GEARS[4].cx, GEARS[4].cy)).toBe(4);
    expect(gearAt(270, 750)).toBe(null);
    expect(gearAt(290, 680)).toBe(null);
  });

  it('從左撥到右會依序碰到 G D A E', () => {
    const { ax, ay, ux, uy } = VIOLIN;
    for (const t of [110, 250, 420]) {
      const hit: number[] = [];
      for (let d = -45; d <= 45; d++) {
        const s = stringAt(ax + ux * t - uy * d, ay + uy * t + ux * d);
        if (s !== null && s !== hit.at(-1)) hit.push(s);
      }
      expect(hit).toEqual([0, 1, 2, 3]);
      // 正中弦心一定是那一根
      STRINGS.forEach((_, i) => {
        const d = stringOffset(i, t);
        expect(stringAt(ax + ux * t - uy * d, ay + uy * t + ux * d)).toBe(i);
      });
    }
  });
});

describe('塔', () => {
  const tiers = stack(works);

  it('每件作品剛好砌一次', () => {
    const laid = tiers.flatMap((t) => t.bricks.flatMap((b) => [b.work.id, ...b.lessons.map((l) => l.id)]));
    expect(laid.toSorted()).toEqual(works.map((w) => w.id).toSorted());
    expect(tiers.reduce((n, t) => n + t.count, 0)).toBe(works.length);
  });

  it('新的在上面', () => {
    const order = tiers.map((t) => t.since);
    expect(order).toEqual(order.toSorted().reverse());
  });

  it('中文數字與間隔', () => {
    expect([1, 10, 11, 20, 32, 99].map(zh)).toEqual(['一', '十', '十一', '二十', '三十二', '九十九']);
    expect(span('2014-12', '2025-05')).toBe('十年五個月');
    expect(span('2025-12', '2026-02')).toBe('兩個月');
  });
});
