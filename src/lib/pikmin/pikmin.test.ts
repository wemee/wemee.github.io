import { describe, expect, test } from 'vitest';
import { BEDS, emptyBeds, freeBed, freeKind, KEY, LINGER, readBeds, writeBeds } from './beds';
import { calendar, fromHash, popsOf, toHash } from './carry';
import { demoGuests, SCRIPT } from './demo';
import { LAYERS, RULE } from './ground';
import { deepestFor, depthOf, layout, opennessOf, type Guest, type Plan, type Room } from './layout';
import { halfOf, heightOf, SPECIES } from './mushrooms';
import { timeInBytes, timeInName, timeOfShot } from './shot';
import { clock, countdown, digitsFrom, EXTRA, left, parseDigits, popAt, spoken } from './time';

const at = (h: number, m = 0, s = 0, day = 24) => new Date(2026, 3, day, h, m, s).getTime();

/** 舊版 public/tools/pikmin-t3/index.html 的算法，原封不動搬來對照 */
const old = {
  parse(raw: string): number | null {
    const d = raw.trim();
    if (d.length === 0 || d.length > 5 || !/^\d+$/.test(d)) return null;
    let h = 0, m = 0, s = 0;
    if (d.length === 5) { h = +d[0]; m = +d.slice(1, 3); s = +d.slice(3, 5); }
    else if (d.length === 4) { m = +d.slice(0, 2); s = +d.slice(2, 4); }
    else if (d.length === 3) { m = +d[0]; s = +d.slice(1, 3); }
    else s = +d;
    return h * 3600 + m * 60 + s;
  },
  secondsOfDay: (now: number) => { const d = new Date(now); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); },
  save(entries: [string, string | null][], now: number): string {
    return JSON.stringify(Array.from({ length: 12 }, (_, i) => {
      const [title, raw] = entries[i] ?? ['', null];
      return { title, t3: raw === null ? null : old.parse(raw)! + old.secondsOfDay(now) + 300 };
    }));
  },
  /** 舊版重新整理後看得到幾秒的倒數；null 是沒還原 */
  load(raw: string, now: number): (number | null)[] {
    return JSON.parse(raw).map((item: any) => {
      if (item.t3 === null) return null;
      const t1 = item.t3 - 300 - old.secondsOfDay(now);
      return t1 > 0 ? t1 + 300 : null;
    });
  },
};

describe('輸入', () => {
  test('和舊版 1～5 碼的算法完全一樣', () => {
    for (let n = 1; n < 100_000; n += 7) expect(parseDigits(String(n))).toBe(old.parse(String(n)));
  });

  test('多了第 6 碼：打得出 10 小時以上', () => {
    expect(parseDigits('233059')).toBe(23 * 3600 + 30 * 60 + 59);
    expect(parseDigits('')).toBe(0);
  });

  test('貼上的時間認得出來', () => {
    expect(digitsFrom('1:23:45')).toBe('12345');
    expect(digitsFrom(' 23:05 ')).toBe('2305');
    expect(digitsFrom('0:07:09')).toBe('709');
    expect(digitsFrom('1時02分03秒')).toBe('10203');
    expect(digitsFrom('01234')).toBe('1234');
    expect(digitsFrom('公園 1:23')).toBeNull();
    expect(digitsFrom('1234567')).toBeNull();
  });

  test('遊戲剩餘時間加 5 分鐘', () => {
    expect(EXTRA).toBe(300);
    expect(popAt(parseDigits('12345'), at(14, 0, 0))).toBe(at(15, 28, 45));
    expect(popAt(0, at(14))).toBe(at(14, 5));
  });
});

describe('顯示', () => {
  test('倒數', () => {
    expect(countdown(5025)).toBe('1:23:45');
    expect(countdown(3599.2)).toBe('1:00:00');
    expect(countdown(65)).toBe('1:05');
    expect(countdown(59.5)).toBe('1:00');
    expect(countdown(58.5)).toBe('59');
    expect(countdown(-3)).toBe('0');
  });

  test('時刻寫得出明天', () => {
    expect(clock(at(14, 5, 9), at(9))).toBe('14:05:09');
    expect(clock(at(0, 5, 9, 25), at(23, 50))).toBe('明天 00:05:09');
    expect(clock(at(0, 5, 9, 26), at(23, 50))).toBe('4/26 00:05:09');
    expect(clock(at(23, 59, 0, 23), at(0, 1))).toBe('昨天 23:59:00');
  });

  test('念出來的時間', () => {
    expect(spoken(3900)).toBe('1 小時 5 分');
    expect(spoken(750)).toBe('12 分 30 秒');
    expect(spoken(8.4)).toBe('8 秒');
  });
});

describe('舊存檔 t3calc', () => {
  test('key 沒變', () => expect(KEY).toBe('t3calc'));

  test('舊版存的，新版讀到同一個倒數，名字與順序都在', () => {
    const saved = at(13, 0, 0);
    const raw = old.save([['公園', '12345'], ['', null], ['車站前面', '959'], ['巷口', null]], saved);
    const now = at(13, 2, 0);
    const { beds, guessed } = readBeds(raw, now);
    expect(beds).toHaveLength(BEDS);
    expect(beds.map((b) => b.title).slice(0, 4)).toEqual(['公園', '', '車站前面', '巷口']);
    expect(guessed).toBe(2);
    const before = old.load(raw, now);
    expect(left(beds[0].at!, now)).toBe(before[0]);
    expect(left(beds[2].at!, now)).toBe(before[2]);
    expect(beds[1].at).toBeNull();
    expect(beds[3].at).toBeNull();
  });

  test('一天裡任何時候存、任何時候開：舊版還原得了的，新版都一樣', () => {
    for (let h = 0; h < 24; h += 1) {
      for (const digits of ['30', '1500', '12345', '59999', '99999']) {
        const saved = at(h, 17, 23);
        const raw = old.save([['x', digits]], saved);
        for (const wait of [0, 40, 600, 3000, 20_000]) {
          const now = saved + wait * 1000;
          if (new Date(now).getDate() !== 24) continue;
          const before = old.load(raw, now)[0];
          if (before !== null) expect(left(readBeds(raw, now).beds[0].at!, now)).toBe(before);
        }
      }
    }
  });

  test('最後 5 分鐘重新整理，舊版會消失，新版還在', () => {
    const raw = old.save([['公園', '100']], at(13));
    const now = at(13, 3);
    expect(old.load(raw, now)[0]).toBeNull();
    expect(left(readBeds(raw, now).beds[0].at!, now)).toBe(60 + 300 - 180);
  });

  test('跨午夜：23:50 記的 20 分鐘，00:05 打開還在', () => {
    const raw = old.save([['公園', '2000']], at(23, 50));
    const now = at(0, 5, 0, 25);
    expect(readBeds(raw, now).beds[0].at).toBe(at(0, 15, 0, 25));
  });

  test('早就過了的只留地點', () => {
    const { beds, guessed } = readBeds(old.save([['公園', '30']], at(8)), at(13));
    expect(beds[0]).toMatchObject({ title: '公園', at: null });
    expect(guessed).toBe(1);
  });

  test('新格式寫出去，舊頁面照樣讀得到', () => {
    const now = at(13);
    const beds = emptyBeds();
    beds[4] = { title: '後門', at: at(14, 30), kind: 7 };
    const raw = writeBeds(beds, now);
    expect(JSON.parse(raw)).toHaveLength(12);
    expect(old.load(raw, now)[4]).toBe(90 * 60);
    expect(JSON.parse(raw)[4].title).toBe('後門');
    expect(readBeds(raw, now)).toEqual({ beds, guessed: 0 });
  });

  test('新格式跨過午夜、隔天才開，時刻也不會跑掉', () => {
    const beds = emptyBeds();
    beds[0] = { title: '', at: at(2, 0, 0, 25), kind: 3 };
    const raw = writeBeds(beds, at(22));
    expect(readBeds(raw, at(1, 30, 0, 25)).beds[0].at).toBe(at(2, 0, 0, 25));
  });

  test('冒出來沒拔的留半小時', () => {
    const beds = emptyBeds();
    beds[0].at = at(13);
    const raw = writeBeds(beds, at(12));
    expect(readBeds(raw, at(13) + LINGER * 1000).beds[0].at).toBe(at(13));
    expect(readBeds(raw, at(13) + LINGER * 1000 + 1).beds[0].at).toBeNull();
  });

  test('壞掉的資料不會炸', () => {
    for (const raw of [null, '', '{', '{}', '[1,null,"x",{"title":5,"t3":"abc","kind":99}]', '"x"']) {
      expect(readBeds(raw, at(13)).beds).toEqual(emptyBeds());
    }
  });

  test('空坑與沒人用的菇', () => {
    const beds = emptyBeds();
    beds[0].title = '公園';
    beds[1].at = at(13);
    expect(freeBed(beds)).toBe(2);
    expect(freeKind(beds, 1)).toBe(2);
    beds.forEach((b) => (b.at = at(13)));
    expect(freeBed(beds)).toBe(-1);
    expect(freeKind(beds, 5)).toBe(5);
  });
});

describe('截圖時間', () => {
  test('檔名', () => {
    const want = at(13, 15, 2);
    for (const name of [
      'Screenshot_20260424-131502.png',
      'Screenshot_20260424_131502_Pikmin Bloom.jpg',
      'Screenshot_2026-04-24-13-15-02-881_com.nianticlabs.pikmin.jpg',
      'Screenshot_20260424131502.png',
      '截圖 2026-04-24 下午1.15.02.png',
      'Screenshot 2026-04-24 at 1.15.02 PM.png',
      'Screenshot 2026-04-24 at 1.15.02\u202fPM.png',
      '截圖 2026-04-24 13.15.02.png',
    ]) expect(timeInName(name), name).toBe(want);
    expect(timeInName('Screenshot 2026-04-24 at 12.05.00 AM.png')).toBe(at(0, 5));
    expect(timeInName('IMG_0412.PNG')).toBeNull();
    expect(timeInName('99999999999999999.png')).toBeNull();
  });

  test('檔頭', () => {
    const bytes = (s: string) => new TextEncoder().encode(s);
    expect(timeInBytes(bytes('\x89PNG....eXIfMM\0*....2026:04:24 13:15:02\0....'))).toBe(at(13, 15, 2));
    expect(timeInBytes(bytes('<photoshop:DateCreated>2026-04-24T13:15:02</photoshop:DateCreated>'))).toBe(at(13, 15, 2));
    expect(timeInBytes(bytes('photoshop:DateCreated="2026-04-24T13:15:02+08:00"'))).toBe(at(13, 15, 2));
    expect(timeInBytes(bytes('nothing here'))).toBeNull();
  });

  test('先信檔名，再信檔頭；剛剛才產生的修改時間不算數', async () => {
    const now = at(13, 20);
    const file = (name: string, body: string, lastModified: number) => new File([body], name, { lastModified });
    expect(await timeOfShot(file('IMG_1.PNG', '2026:04:24 13:15:02\0', now), now)).toBe(at(13, 15, 2));
    expect(await timeOfShot(file('IMG_1.PNG', 'x', at(13, 10)), now)).toBe(at(13, 10));
    expect(await timeOfShot(file('IMG_1.PNG', 'x', now - 500), now)).toBeNull();
    expect(await timeOfShot(file('Screenshot_20200101-000000.png', 'x', now), now)).toBeNull();
  });
});

describe('帶出去', () => {
  const now = at(13);
  const beds = emptyBeds();
  beds[0] = { title: '公園；旁邊, 的「大樹」~.#&', at: at(14, 30), kind: 11 };
  beds[3] = { title: '', at: at(13, 40), kind: 2 };
  beds[5] = { title: '冒完了', at: at(12, 50), kind: 1 };
  const pops = popsOf(beds, (b) => b.title || '金針菇', now);

  test('只帶還沒冒的，照時間排', () => expect(pops.map((p) => p.at)).toEqual([at(13, 40), at(14, 30)]));

  test('連結來回不變', () => {
    expect(fromHash(toHash(pops))).toEqual(pops);
    expect(new URL(`https://wemee.github.io/tools/pikmin-t3/${toHash(pops)}`).pathname).toBe('/tools/pikmin-t3/');
    expect(fromHash('#k=')).toEqual([]);
    expect(fromHash('#k=garbage//')).toEqual([]);
    expect(fromHash(`#k=${(at(14) / 1000).toString(36)}.1.%E5%85`)).toEqual([{ at: at(14), kind: 1, name: '' }]);
  });

  test('行事曆檔', () => {
    const ics = calendar(pops, now);
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(4);
    expect(ics).toContain('DTSTART:20260424T');
    expect(ics.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    const start = /DTSTART:(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/.exec(ics)!.slice(1).map(Number);
    expect(Date.UTC(start[0], start[1] - 1, start[2], start[3], start[4], start[5])).toBe(at(13, 40));
  });
});

describe('深度就是時間', () => {
  test('剩越久越深，地面是 0、最深是 1', () => {
    const deepest = deepestFor([9000]);
    let last = -1;
    for (let s = 0; s <= deepest; s += 37) {
      const d = depthOf(s, deepest);
      expect(d).toBeGreaterThan(last);
      last = d;
    }
    expect(depthOf(-20, 9000)).toBe(0);
    expect(depthOf(deepest, deepest)).toBeCloseTo(1);
  });

  test('越靠近地面長得越大', () => {
    for (let s = 0; s < 7200; s += 60) expect(opennessOf(s)).toBeGreaterThanOrEqual(opennessOf(s + 60));
    expect(opennessOf(0)).toBe(1);
    expect(opennessOf(7200)).toBe(0);
  });

  test('十二種菇都有名字和高度', () => {
    expect(new Set(SPECIES.map((s) => s.name)).size).toBe(BEDS);
    SPECIES.forEach((_, k) => {
      expect(heightOf(k, 1)).toBeGreaterThan(70);
      expect(heightOf(k, 0)).toBeLessThan(heightOf(k, 1));
    });
  });
});

describe('誰站在哪裡', () => {
  const screens: Record<string, Partial<Room>> = {
    手機: { width: 390, height: 792, covered: 64 },
    手機開鍵盤: { width: 390, height: 792, covered: 390 },
    手機開鍵盤還有地名: { width: 390, height: 792, covered: 436 },
    Safari開鍵盤: { width: 390, height: 612, covered: 286 },
    SE開鍵盤: { width: 375, height: 501, covered: 275 },
    小手機: { width: 320, height: 516, covered: 64 },
    橫著拿: { width: 504, height: 338, covered: 0 },
    平板: { width: 768, height: 972, covered: 64 },
    桌機: { width: 895, height: 748, covered: 0, wide: true },
    桌機有提示: { width: 895, height: 748, covered: 65, wide: true },
    大螢幕: { width: 1500, height: 1028, covered: 0, wide: true },
  };
  const room = (screen: string, more: Partial<Room> = {}): Room => ({
    width: 0, height: 0, covered: 0, wide: false, stars: [], columns: new Map(),
    words: screens[screen].wide ? { right: 600, bottom: 250 } : { right: 230, bottom: 140 },
    tools: { left: screens[screen].width! - (screens[screen].wide ? 190 : 126), bottom: screens[screen].wide ? 64 : 52 }, rule: false,
    ...screens[screen], ...more,
  });
  const guests = (...lefts: number[]): Guest[] => lefts.map((left, id) => ({ id, kind: (id * 5) % 12, left }));

  interface Box { id: number; what: string; x0: number; x1: number; y0: number; y1: number }
  /** 每朵的身體，和寫著名字、時間的字，實際佔到哪裡（名字當成四個字） */
  const boxes = (all: Guest[], plan: Plan, wide: boolean): Box[] =>
    all.flatMap(({ id, left: s }) => {
      const p = plan.spots.get(id)!;
      if (p.zone === 'below') return [];
      const top = p.zone === 'stand' ? p.y - p.tall : p.y - p.tall / 2;
      const body = { id, what: '菇', x0: p.x - p.half * 0.94, x1: p.x + p.half * 0.94, y0: top + 2, y1: top + p.tall - 2 };
      const digits = [...countdown(s)].reduce((sum, c) => sum + (c === ':' ? 0.277 : 0.6), 0);
      const lead = id === all.filter((g) => g.left > 0).sort((a, b) => a.left - b.left)[0]?.id && s < 3600;
      const size = lead ? plan.type.lead : plan.type.num;
      if (p.label === 'side') return [body, { id, what: '字', x0: p.text, x1: p.text + Math.max(digits * size, Math.min(p.room, plan.type.name * 4)), y0: p.y - size / 2 - plan.type.name * 1.2, y1: p.y + size * 0.4 }];
      if (p.label === 'under') return [body, { id, what: '字', x0: p.x - p.room / 2, x1: p.x + p.room / 2, y0: top + p.tall + 2, y1: top + p.tall + (wide ? 44 : 38) }];
      return [body];
    });
  const hits = (list: Box[]) =>
    list.flatMap((a, i) => list.slice(i + 1).filter((b) => a.id !== b.id && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1).map((b) => `${a.id}${a.what}×${b.id}${b.what}`));

  /** 固定的亂數，錯了重跑得出來 */
  const dice = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const crowd = (seed: number, n: number): Guest[] => {
    const roll = dice(seed + 1);
    return guests(...Array.from({ length: n }, () => Math.round([90, 900, 4000, 30_000][Math.floor(roll() * 4)] * roll()) + 61));
  };

  test('剛好剩 5、15、30 分、1、3、10 小時，就落在那條線上', () => {
    for (const screen of Object.keys(screens)) {
      LAYERS.forEach(({ at: s }, i) => {
        for (const others of [[], [700], [400, 2000, 9000]]) {
          const plan = layout(guests(s, ...others), room(screen));
          const spot = plan.spots.get(0)!;
          if (spot.zone === 'soil') expect(Math.abs(spot.y - plan.lines[i]), `${screen} ${LAYERS[i].label}`).toBeLessThan(0.5);
        }
      });
    }
  });

  test('再擠也一樣：每朵都在它該在的兩條線中間，越早冒的越高，跨欄也是', () => {
    const wrong: string[] = [];
    for (const screen of Object.keys(screens)) {
      for (let seed = 0; seed < 48; seed++) {
        const all = crowd(seed, 2 + (seed % 11));
        const plan = layout(all, room(screen));
        const seen = all.filter((g) => plan.spots.get(g.id)!.zone === 'soil').sort((a, b) => a.left - b.left);
        if (plan.lines.some((y, i) => i && y <= plan.lines[i - 1])) wrong.push(`${screen} #${seed} 線的順序反了`);
        seen.forEach((g, i) => {
          const { y } = plan.spots.get(g.id)!;
          LAYERS.forEach(({ at: s }, k) => {
            // 同一秒的兩朵不可能疊在一起，後面那朵會低一點，不算
            if (seen.some((o) => o !== g && o.left === g.left)) return;
            if (g.left < s ? y > plan.lines[k] + 0.5 : y < plan.lines[k] - 0.5) wrong.push(`${screen} #${seed} ${g.left} 秒的在 ${LAYERS[k].label} 的另一邊`);
          });
          if (i && g.left > seen[i - 1].left && y <= plan.spots.get(seen[i - 1].id)!.y) wrong.push(`${screen} #${seed} ${g.left} 秒的比先冒的還高`);
        });
        // 最上面那朵就是下一朵，連頭頂都是
        const head = (g: Guest) => plan.spots.get(g.id)!.y - plan.spots.get(g.id)!.tall / 2;
        if (seen.some((g) => head(g) < head(seen[0]) - 4)) wrong.push(`${screen} #${seed} 下一朵的頭不是最高的`);
      }
    }
    expect(wrong).toEqual([]);
  });

  test('菇和字都不互疊，也不超出畫面', () => {
    const wrong: string[] = [];
    for (const screen of Object.keys(screens)) {
      for (let seed = 0; seed < 48; seed++) {
        const all = crowd(seed, 1 + (seed % 12));
        const r = room(screen);
        const plan = layout(all, r);
        const list = boxes(all, plan, r.wide);
        for (const hit of hits(list)) wrong.push(`${screen} #${seed} ${hit}：${all.map((g) => g.left)}`);
        for (const b of list) if (b.y1 > plan.limit + 1 || b.y0 < plan.ground || b.x1 > r.width) wrong.push(`${screen} #${seed} ${b.id}${b.what}超出去`);
      }
    }
    expect(wrong).toEqual([]);
  });

  test('手機和桌機 12 朵都放得下；開著鍵盤放不下的有報數', () => {
    for (let seed = 0; seed < 40; seed++) {
      const all = crowd(seed, 12);
      for (const screen of ['手機', '平板', '桌機', '大螢幕']) expect(layout(all, room(screen)).below, screen).toBe(0);
      const plan = layout(all, room('手機開鍵盤'));
      expect(plan.below).toBe(all.filter((g) => plan.spots.get(g.id)!.zone === 'below').length);
      expect(12 - plan.below).toBeGreaterThanOrEqual(4);
      // 留在畫面上的一定是最快冒的
      const shown = all.filter((g) => plan.spots.get(g.id)!.zone === 'soil').map((g) => g.left);
      const hidden = all.filter((g) => plan.spots.get(g.id)!.zone === 'below').map((g) => g.left);
      expect(Math.max(...shown)).toBeLessThanOrEqual(Math.min(...hidden));
    }
  });

  /** 手機真正看得到的高度（扣掉 Safari 的網址列、頁面頂端那條）和鍵盤多高 */
  const views: [string, number, number, number, boolean?][] = [
    ['iPhone SE', 375, 501, 275], ['360×640', 360, 588, 280], ['iPhone 15', 393, 607, 285], ['iPhone 14', 390, 612, 286], ['iPhone 16 Pro', 402, 629, 292],
    ['384×700', 384, 648, 293], ['iPhone 14 Plus', 430, 687, 307], ['Android', 412, 728, 317], ['iPhone 16 Pro Max', 440, 711, 312], ['390×844', 390, 792, 340],
    ['橫著拿', 504, 290, 0], ['平板', 768, 972, 357], ['小筆電', 684, 648, 0, true], ['1280×800', 895, 748, 0, true], ['1920×1080', 1500, 1028, 0, true],
  ];

  test('一打開的示範，從頭到尾：5 分鐘那條線上的字不被壓到，菇都看得到，冒出來不頂到大字和按鈕', () => {
    const wrong: string[] = [];
    for (const [name, width, height, covered, wide = false] of views) {
      const across = covered === 0;
      for (let round = 0; round < 6; round++) {
        const columns = new Map<number, number>();
        const said = new Set<boolean>();
        for (let t = 0; t < SCRIPT.end; t += 0.15) {
          const all = demoGuests(t, round, across);
          const stars = all.filter((g) => g.left <= 0).map((g) => g.id);
          const r = room(wide ? '桌機' : '手機', { width, height, covered, columns, stars, rule: true, words: wide ? { right: 460, bottom: 240 } : { right: across ? 226 : 16 + width * 0.114 * 4, bottom: across ? 105 : 125 }, tools: { left: width - (wide ? 190 : 126), bottom: wide ? 64 : 52 } });
          const plan = layout(all, r);
          for (const [id, spot] of plan.spots) if (spot.column !== undefined) columns.set(id, spot.column);
          const list = boxes(all, plan, wide);
          const at = `${name} 第 ${round} 圈 ${t.toFixed(2)} 秒`;
          said.add(plan.rule);
          // 尺上的字：手機 12px 從 8 開始，桌機 14px 從 40 開始
          const em = plan.rule ? [...RULE].reduce((sum, c) => sum + (/[ -~]/.test(c) ? 0.6 : 1), 0) : 2.4;
          const line = { id: -1, what: '規則', x0: wide ? 40 : 8, x1: wide ? 40 + em * 14 : 8 + em * 12, y0: plan.lines[0] - 7, y1: plan.lines[0] + 8 };
          for (const hit of hits([...list, line])) wrong.push(`${at}：${hit}`);
          if (plan.limit - plan.ground < (stars.length ? 48 : 84)) wrong.push(`${at}：土只剩 ${Math.round(plan.limit - plan.ground)}`);
          for (const g of all) {
            const spot = plan.spots.get(g.id)!;
            if (spot.zone === 'below' && !stars.length) wrong.push(`${at}：${g.id} 看不到`);
            if (g.left > 0) continue;
            const top = plan.ground - (heightOf(g.kind, 1) * spot.hero) / 100;
            const half = (halfOf(g.kind, 1) * spot.hero) / 100;
            if (spot.hero < (across && !wide ? 60 : 80)) wrong.push(`${at}：衝出來只有 ${Math.round(spot.hero)}`);
            if (spot.x + half > r.tools.left && top < r.tools.bottom) wrong.push(`${at}：頂到右上角的按鈕`);
            if (spot.x - half < r.words.right && top < r.words.bottom) wrong.push(`${at}：蓋到「冒出來了」`);
          }
        }
        // 字不要演到一半換來換去
        if (said.size > 1) wrong.push(`${name} 第 ${round} 圈 規則換了寫法`);
      }
    }
    expect([...new Set(wrong.map((w) => w.replace(/ [\d.]+ 秒/, '')))]).toEqual([]);
  });

  test('一朵剛冒、一朵在頂、一朵還在等：從頭到尾三朵的名字都看得到', () => {
    const wrong: string[] = [];
    for (const screen of ['手機', 'Safari開鍵盤', 'SE開鍵盤', '小手機', '橫著拿', '桌機', '大螢幕']) {
      for (const gaps of [[25, 25], [8, 30], [2, 2], [3, 40], [0, 0], [7, 7]]) {
        for (let t = -70; t < 60; t += 1) {
          const all = guests(-t, gaps[0] - t, gaps[0] + gaps[1] - t);
          const out = all.filter((g) => g.left <= 0).reverse();
          const stars = out.filter((g) => g.left > -6).map((g) => g.id);
          const r = room(screen, { stars });
          const plan = layout(all, r);
          for (const hit of hits(boxes(all, plan, r.wide))) wrong.push(`${screen} 差 ${gaps} 秒，t=${t}：${hit}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test('站在地上的不會頂到天空的字', () => {
    for (const screen of Object.keys(screens)) {
      const all = guests(-1000, -700, -100, 4951, 5000);
      const plan = layout(all, room(screen));
      for (const g of all.slice(0, 3)) {
        const spot = plan.spots.get(g.id)!;
        expect(spot.tall, screen).toBeLessThan(plan.row);
        expect(spot.x - spot.half).toBeGreaterThan(0);
        expect(spot.x + spot.half).toBeLessThan(screens[screen].width!);
      }
    }
  });

  test('剛冒的那朵再大，頭也不會蓋到「冒出來了」', () => {
    for (const screen of Object.keys(screens)) {
      for (let kind = 0; kind < 12; kind++) {
        for (const others of [[], [-90], [-90, -200], [4]]) {
          const r = room(screen, { stars: [0] });
          if (r.wide) r.words = { right: 460, bottom: 240 };
          const plan = layout([{ id: 0, kind, left: -1 }, ...others.map((left, i) => ({ id: i + 1, kind: 0, left })), { id: 9, kind: 1, left: 900 }], r);
          const spot = plan.spots.get(0)!;
          for (const size of [spot.size, spot.hero]) {
            const beside = spot.x - (halfOf(kind, 1) * size) / 100 >= r.words.right;
            // 天空很矮的時候，至少要跟旁邊站著的一樣大，才看得出是誰
            if (!beside && size > (r.wide ? 113 : 60)) expect(plan.ground - (heightOf(kind, 1) * size) / 100, `${screen} ${SPECIES[kind].name}`).toBeGreaterThanOrEqual(r.words.bottom);
          }
        }
      }
    }
  });

  test('沒必要就不換欄：新來的不會把別人擠走', () => {
    const columns = new Map([[0, 0], [1, 1]]);
    const plan = layout([{ id: 0, kind: 0, left: 1500 }, { id: 1, kind: 3, left: 3000 }, { id: 2, kind: 5, left: 1400 }], room('手機', { columns }));
    expect(plan.spots.get(0)!.column).toBe(0);
    expect(plan.spots.get(1)!.column).toBe(1);
  });
});
