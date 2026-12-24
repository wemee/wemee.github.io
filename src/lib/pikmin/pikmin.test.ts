import { describe, expect, test } from 'vitest';
import { BEDS, emptyBeds, freeBed, freeKind, KEY, LINGER, readBeds, writeBeds } from './beds';
import { calendar, fromHash, popsOf, toHash } from './carry';
import { arrange, deepestFor, depthOf, opennessOf, type Land } from './ground';
import { heightOf, SPECIES } from './mushrooms';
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
  const land: Land = { width: 390, height: 700, ground: 230, deepest: deepestFor([9000]), floor: 640 };

  test('剩越久越深，地面是 0、最深是 1，最遠的那朵不會掉出畫面', () => {
    let last = -1;
    for (let s = 0; s <= land.deepest; s += 37) {
      const d = depthOf(s, land.deepest);
      expect(d).toBeGreaterThan(last);
      last = d;
    }
    expect(depthOf(0, 9000)).toBe(0);
    expect(depthOf(-20, 9000)).toBe(0);
    expect(depthOf(land.deepest, land.deepest)).toBeCloseTo(1);
    for (const far of [0, 60, 3600, 40_000, 360_000]) expect(depthOf(far, deepestFor([far]))).toBeLessThan(1);
  });

  test('越靠近地面長得越大', () => {
    for (let s = 0; s < 7200; s += 60) expect(opennessOf(s)).toBeGreaterThanOrEqual(opennessOf(s + 60));
    expect(opennessOf(0)).toBe(1);
    expect(opennessOf(7200)).toBe(0);
  });

  test('先後順序看得出來：同一欄裡先冒的一定在上面，而且字不會疊到', () => {
    const slots = Array.from({ length: 12 }, (_, id) => ({ id, left: 600 + ((id * 977) % 12) * 40 }));
    const spots = arrange(slots, land, 2, 54);
    for (const a of slots) {
      for (const b of slots) {
        const [pa, pb] = [spots.get(a.id)!, spots.get(b.id)!];
        if (a.id !== b.id && pa.column === pb.column) {
          expect(Math.abs(pa.y - pb.y)).toBeGreaterThanOrEqual(54);
          expect(pa.y < pb.y).toBe(a.left < b.left);
        }
      }
    }
  });

  test('擠得下就不會有誰掉到畫面外面，真的擠不下也不會鑽出地面', () => {
    const slots = Array.from({ length: 12 }, (_, id) => ({ id, left: 8000 + id * 60 }));
    for (const { y } of arrange(slots, land, 2, 54).values()) expect(y).toBeLessThanOrEqual(land.floor);
    for (const { y } of arrange(slots, { ...land, floor: 320 }, 2, 54).values()) expect(y).toBeGreaterThanOrEqual(land.ground);
  });

  test('新來的不會把別人擠走，已經分好欄的不換欄', () => {
    const before = arrange([{ id: 1, left: 1500 }], land, 2, 54);
    const after = arrange([{ id: 1, left: 1500, column: before.get(1)!.column }, { id: 2, left: 1400 }], land, 2, 54);
    expect(after.get(1)).toEqual(before.get(1));
    expect(after.get(2)!.column).not.toBe(after.get(1)!.column);
  });

  test('十二種菇都有名字和高度', () => {
    expect(new Set(SPECIES.map((s) => s.name)).size).toBe(BEDS);
    SPECIES.forEach((_, k) => {
      expect(heightOf(k, 1)).toBeGreaterThan(70);
      expect(heightOf(k, 0)).toBeLessThan(heightOf(k, 1));
    });
  });
});
