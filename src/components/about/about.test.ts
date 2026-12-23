import { describe, expect, it } from 'vitest';
import { works } from '@/data/works';
import { createRng } from '@/lib/kit/rng';
import { GEARS, STRINGS, VIOLIN, gearAt, stringAt, stringOffset, strum, zoneAt, type Zone } from './anatomy';
import { LIMIT, LINES, Mood } from './mood';
import { short, span, stack, zh } from './tower';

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
    const zones = Object.keys(LINES) as Zone[];
    const runs = Array.from({ length: 500 }, () => untilFlip(() => rng.pick(zones), rng.range(0.25, 1.1)));
    expect(Math.min(...runs)).toBeGreaterThanOrEqual(6);
    expect(Math.max(...runs)).toBeLessThanOrEqual(20);
  });

  it('慢慢戳不會翻臉', () => {
    expect(untilFlip(() => 'nose', 4)).toBe(Infinity);
  });

  it('翻臉前一定先警告', () => {
    for (const zone of Object.keys(LINES) as Zone[]) {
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

  it('轉琴頭會走音，聽你撥四下他就調回來', () => {
    const mood = new Mood();
    mood.poke('peg');
    expect(mood.flat).toBeGreaterThan(0);
    expect([0, 1, 2, 3].map((i) => mood.pluck(i))).toEqual(['', '', '', '走音了。你轉的。']);
    expect(mood.flat).toBe(0);
    expect([0, 1, 2, 3].map((i) => mood.pluck(i)).at(-1)).toBe('音是準的。');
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
  // 每一點都是看著原圖量的。戳到的跟他說的對不上，整個笑話就垮了
  const POINTS: Partial<Record<Zone, [number, number][]>> = {
    nose: [[508, 470], [508, 415], [470, 470], [545, 470]],
    lens: [[432, 398], [585, 398], [366, 392], [652, 392], [509, 388]],
    brow: [[508, 300], [490, 270], [520, 340], [500, 365]],
    cheek: [[430, 490], [590, 490], [450, 480], [566, 480], [410, 470], [620, 470]],
    mouth: [[512, 532], [480, 540], [545, 545]],
    beard: [[510, 590], [510, 508], [400, 550], [612, 552], [470, 600]],
    ear: [[345, 400], [362, 460], [660, 445]],
    hair: [[400, 120], [260, 300], [300, 430], [720, 470], [560, 150], [500, 215]],
    neck: [[510, 690], [440, 630], [510, 655], [580, 640]],
    gear: [[425, 285], [565, 255], [610, 307], [688, 385], [118, 750], [240, 580], [455, 700], [893, 806]],
    tune: [[700, 133], [712, 85], [618, 240], [745, 255], [690, 330]],
    violin: [[880, 600], [740, 520], [790, 690], [815, 440], [725, 560], [890, 600], [740, 560], [930, 500], [760, 850]],
    string: [[770, 620], [820, 545], [920, 380], [955, 330]],
    peg: [[995, 260], [950, 277], [975, 247], [1040, 225], [1033, 310]],
    belly: [[512, 815], [380, 840], [650, 830]],
    plate: [[512, 910], [512, 970], [230, 960], [800, 960]],
    coat: [[280, 780], [640, 740], [380, 620], [690, 800], [870, 720]],
  };

  it.each(Object.entries(POINTS))('%s 的每一點都認得出來', (zone, points) => {
    for (const [x, y] of points) expect([x, y, zoneAt(x, y)]).toEqual([x, y, zone]);
  });

  it('臉和琴裡面找不到一點會被說成頭髮或衣服', () => {
    const wrong: string[] = [];
    const check = (x: number, y: number) => {
      const zone = zoneAt(x, y);
      if (zone === 'hair' || zone === 'coat') wrong.push(`${x},${y} ${zone}`);
    };
    for (let y = 245; y <= 620; y += 5) {
      for (let x = 385; x <= 635; x += 5) if (((x - 510) / 125) ** 2 + ((y - 435) / 185) ** 2 < 1) check(x, y);
    }
    const { ax, ay, ux, uy } = VIOLIN;
    // 琴頸窄、琴身寬，琴身左下角壓在吊帶底下
    for (let t = -40; t <= 600; t += 10) {
      const [left, right] = t < 40 ? [50, 90] : t < 200 ? [-20, 70] : t < 270 ? [-20, 100] : [-20, 35];
      for (let d = left; d <= right; d += 5) check(ax + ux * t - uy * d, ay + uy * t + ux * d);
    }
    expect(wrong).toEqual([]);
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

describe('刷弦', () => {
  const p = (x: number, y: number) => ({ x, y });

  it('從琴的哪裡起手都刷得到四根，方向對', () => {
    expect(strum(p(725, 560), p(860, 640))).toEqual([0, 1, 2, 3]);
    expect(strum(p(740, 560), p(850, 640))).toEqual([0, 1, 2, 3]);
    expect(strum(p(890, 600), p(760, 560))).toEqual([3, 2, 1, 0]);
  });

  it('一次跳很遠跟慢慢滑，響的一樣', () => {
    const [a, b] = [p(725, 560), p(860, 640)];
    const slow: number[] = [];
    for (let i = 0; i < 200; i++) {
      const at = (k: number) => p(a.x + ((b.x - a.x) * k) / 200, a.y + ((b.y - a.y) * k) / 200);
      slow.push(...strum(at(i), at(i + 1)));
    }
    expect(slow).toEqual(strum(a, b));
  });

  it('從弦的外面繞過去不會響', () => {
    expect(strum(p(960, 240), p(1040, 300))).toEqual([]);
    expect(strum(p(640, 740), p(760, 860))).toEqual([]);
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

  it('每塊課的磚都寫得出短課名，同一區不重複', () => {
    for (const { lessons } of tiers.flatMap((t) => t.bricks)) {
      const names = lessons.map((l) => short(l.title));
      expect(new Set(names).size).toBe(lessons.length);
      for (const name of names) expect(name).toMatch(/^.{1,9}$/);
    }
  });

  it('中文數字與間隔', () => {
    expect([1, 10, 11, 20, 32, 99].map(zh)).toEqual(['一', '十', '十一', '二十', '三十二', '九十九']);
    expect(span('2014-12', '2025-05')).toBe('十年五個月');
    expect(span('2025-12', '2026-02')).toBe('兩個月');
  });
});
