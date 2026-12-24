import { beforeEach, describe, expect, test, vi } from 'vitest';
import { parkingFee, stayText } from './fee';
import { latestCar, MAX_RECORDS, parseRecords, placeOf, type ParkingRecord } from './geo';
import { cleanLabel, floorOf } from './label';
import { layoutLabel, type Cell } from './layout';
import { sampleHere } from './locate';
import { createQuick, drove, FINDING_MS, markFinding, plan, REOPEN_MS, type Look } from './quick';
import { bridges, loosePieces } from './stencil';
import { BROKEN_KEY, STORAGE_KEY, changeRecords, loadRecords, patchRecord } from './store';
import { closeness, FIX_LIVES_MS, fixAt } from './trust';
import { arrivedWithin, beepGap, bearing, createWalkHeading, headingFrom, turn, windName, type Fix } from './wayfind';

/** 舊版真的會寫進去的一筆（docs/redesign/invariants.md 2.x 的範例） */
const OLD = { id: '3f0c6c1e-5a55-4d5c-9b0f-0a6c1f1f2b11', lat: 25.033012, lng: 121.565412, accuracy: 12, timestamp: 1766505600000, label: 'B2 A區' };
const HOUR = 3_600_000;

const memory = new Map<string, string>();
beforeEach(() => {
  memory.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('舊資料', () => {
  test('舊版的紀錄讀得到，內容一個字都沒變', () => {
    const older = { ...OLD, id: '1766400000000-123456', timestamp: 1766400000000, label: '' };
    memory.set(STORAGE_KEY, JSON.stringify([OLD, older]));
    expect(loadRecords()).toEqual([OLD, older]);
  });

  test('新的一筆加進來，舊的原封不動，仍然是舊版讀得懂的格式', () => {
    memory.set(STORAGE_KEY, JSON.stringify([OLD]));
    changeRecords((all) => [{ ...OLD, id: 'new', timestamp: OLD.timestamp + 1, label: 'B1 C7' }, ...all]);
    const saved = JSON.parse(memory.get(STORAGE_KEY)!);
    expect(saved[1]).toEqual(OLD);
    for (const key of ['id', 'lat', 'lng', 'accuracy', 'timestamp', 'label']) expect(typeof saved[0][key]).toBe(typeof OLD[key as keyof typeof OLD]);
  });

  test('沒有座標的（地下室）也留得住，座標缺一半的不收', () => {
    const nowhere = { ...OLD, lat: null, lng: null, accuracy: null };
    expect(parseRecords([nowhere])).toEqual([nowhere]);
    expect(placeOf(parseRecords([nowhere])[0])).toBeNull();
    expect(parseRecords([{ ...OLD, lat: null }, { ...OLD, lng: null }])).toEqual([]);
  });

  test('新欄位壞掉只丟那個欄位', () => {
    expect(parseRecords([{ ...OLD, passing: 'x', rate: -3, step: 45 }])).toEqual([OLD]);
    const full = { ...OLD, passing: true, rate: 40, step: 30 };
    expect(parseRecords([full])).toEqual([full]);
  });

  test('讀不懂的內容先備份再說，不會默默蓋掉', () => {
    memory.set(STORAGE_KEY, '[{"id":"壞掉');
    expect(loadRecords()).toEqual([]);
    expect(memory.get(BROKEN_KEY)).toBe('[{"id":"壞掉');
  });

  test('改一筆只改那一筆，上限照舊', () => {
    memory.set(STORAGE_KEY, JSON.stringify(Array.from({ length: MAX_RECORDS }, (_, i) => ({ ...OLD, id: `${i}`, timestamp: i }))));
    patchRecord('5', { label: '改過' });
    expect(loadRecords().filter((r) => r.label === '改過')).toHaveLength(1);
    changeRecords((all) => [{ ...OLD, id: 'new' }, ...all]);
    expect(loadRecords()).toHaveLength(MAX_RECORDS);
    expect(loadRecords()[0].id).toBe('new');
  });

  test('寫不進去會說', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('滿了'); } });
    expect(changeRecords(() => [OLD])).toBeNull();
  });
});

describe('那行字', () => {
  test('全形、換行、太長', () => {
    expect(cleanLabel('　Ｂ２\n Ｃ１７ ')).toBe('B2 C17');
    expect(cleanLabel('長'.repeat(80))).toHaveLength(60);
  });
  test('只有開頭的樓層才算樓層', () => {
    expect(['B2 C17', '3F A08', 'RF 1', 'B2', '綠區 B2 3', '3 14'].map(floorOf)).toEqual(['B2', '3F', 'RF', '', '', '']);
  });
});

describe('排字', () => {
  const advance = (ch: string) => (/[\u4e00-\u9fff]/.test(ch) ? 1.09 : ch === '1' ? 0.42 : ch === '-' ? 0.4 : 0.62);
  const labels = ['P', 'B2', 'B2 C17', '12F Z999', 'B2 綠區 3-14', '全聯對面第三根電線桿旁邊', 'HTTPS://EXAMPLE.COM/VERY-LONG-WORD', '停'.repeat(60)];
  const boxes = [{ x: 30, y: 128, w: 330, h: 452 }, { x: 30, y: 90, w: 330, h: 300 }, { x: 232, y: 70, w: 650, h: 485 }, { x: 0, y: 0, w: 96, h: 120 }];

  test.each(labels)('「%s」塞得進任何格子，一個字都不少', (label) => {
    for (const box of boxes) {
      const cells = layoutLabel(label, box, advance);
      expect(cells.map((c) => c.ch).join('')).toBe(label.replace(/\s/g, ''));
      for (const c of cells) {
        expect(c.x).toBeGreaterThanOrEqual(box.x - 0.01);
        expect(c.y).toBeGreaterThanOrEqual(box.y - 0.01);
        expect(c.x + c.w).toBeLessThanOrEqual(box.x + box.w + 0.01);
        expect(c.y + c.h).toBeLessThanOrEqual(box.y + box.h + 0.01);
        // 路面標字可以拉長，不能壓扁
        const stretch = c.h / (c.w / advance(c.ch));
        expect(stretch).toBeGreaterThan(0.85);
        expect(stretch).toBeLessThan(2.06);
      }
    }
  });

  const lines = (cells: Cell[]) => {
    const out: string[] = [];
    for (const c of cells) out[c.line] = (out[c.line] ?? '') + c.ch;
    return out;
  };
  test('直的分兩行、橫的一行，樓層自己一行', () => {
    expect(lines(layoutLabel('B2 C17', boxes[0], advance, 'B2'))).toEqual(['B2', 'C17']);
    expect(lines(layoutLabel('B2 C17', boxes[2], advance, 'B2'))).toEqual(['B2C17']);
    expect(lines(layoutLabel('B2 綠區 3-14', boxes[0], advance, 'B2'))[0]).toBe('B2');
  });
  test('「B2 C17」佔掉格子的大半', () => {
    for (const box of boxes.slice(0, 3)) {
      const cells = layoutLabel('B2 C17', box, advance, 'B2');
      expect(cells.reduce((sum, c) => sum + c.w * c.h, 0) / (box.w * box.h)).toBeGreaterThan(0.6);
    }
  });
});

describe('字模的橋', () => {
  /** # 是挖掉的字 */
  const stencil = (rows: string[], zoom = 6) => {
    const w = rows[0].length * zoom, h = rows.length * zoom;
    const alpha = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rows[(y / zoom) | 0][(x / zoom) | 0] === '#') alpha[y * w + x] = 255;
    return { alpha, w, h };
  };
  const shapes = {
    口: ['.......', '.#####.', '.#...#.', '.#...#.', '.#####.', '.......'],
    日: ['.......', '.#####.', '.#...#.', '.#####.', '.#...#.', '.#####.', '.......'],
    回: ['.........', '.#######.', '.#.....#.', '.#.###.#.', '.#.#.#.#.', '.#.###.#.', '.#.....#.', '.#######.', '.........'],
    彎: ['........', '.######.', '.#....#.', '.#.##.#.', '.#.##.#.', '.#.####.', '.###....', '........'],
  };
  test.each(Object.entries(shapes))('%s 原本會掉一塊，切了橋就是一整片', (_, rows) => {
    const { alpha, w, h } = stencil(rows);
    expect(loosePieces(alpha, w, h).length).toBeGreaterThan(0);
    for (const both of [true, false]) {
      const plate = alpha.slice();
      for (const c of bridges(alpha, w, h, 3, both)) for (let y = c.y; y < c.y + c.h; y++) plate.fill(0, y * w + c.x, y * w + c.x + c.w);
      expect(loosePieces(plate, w, h)).toEqual([]);
      // 橋很細，字還看得懂
      const cutAway = alpha.filter((v, i) => v && !plate[i]).length / alpha.filter(Boolean).length;
      expect(cutAway).toBeLessThan(0.12);
    }
  });
  test('沒有洞的字不動它', () => {
    const { alpha, w, h } = stencil(['.....', '.###.', '...#.', '...#.', '.....']);
    expect(bridges(alpha, w, h, 3)).toEqual([]);
  });
});

describe('走回去', () => {
  const here = { lat: 25.033, lng: 121.5654 };
  test('方位：北東南西', () => {
    expect(bearing(here, { ...here, lat: 25.034 })).toBeCloseTo(0, 3);
    expect(bearing(here, { ...here, lng: 121.5664 })).toBeCloseTo(90, 2);
    expect(bearing(here, { ...here, lat: 25.032 })).toBeCloseTo(180, 3);
    expect(bearing(here, { ...here, lng: 121.5644 })).toBeCloseTo(270, 2);
    expect([0, 44, 91, 182, 315, 359].map(windName)).toEqual(['北', '東北', '東', '南', '西北', '北']);
  });
  test('轉最短的那邊', () => {
    expect(turn(350, 10)).toBe(20);
    expect(turn(10, 350)).toBe(-20);
    expect(Math.abs(turn(0, 180))).toBe(180);
  });
  test('手機平放、斜拿、立起來，朝向都一樣', () => {
    for (const alpha of [0, 30, 135, 270]) for (const beta of [0, 20, 45, 70, 90]) {
      expect(Math.abs(turn(headingFrom(alpha, beta, 0), 360 - alpha))).toBeLessThan(0.001);
    }
  });
  test('倒車雷達越近越密，不會倒過來', () => {
    let last = Infinity;
    for (let m = 200; m >= 0; m -= 2) { const gap = beepGap(m); expect(gap).toBeLessThanOrEqual(last); last = gap; }
    expect(beepGap(200)).toBe(1500);
    expect(beepGap(0)).toBe(120);
    expect(beepGap(20)).toBeLessThan(beepGap(40) * 0.75);
  });
  test('到了的範圍跟著誤差走，但不會誇張', () => {
    expect(arrivedWithin(5, 5)).toBe(8);
    expect(arrivedWithin(10, 20)).toBeCloseTo(14);
    expect(arrivedWithin(200, 5)).toBe(20);
  });
  test('原地飄移不會讓箭頭亂轉，真的走了才算', () => {
    const walk = createWalkHeading();
    expect(walk({ ...here, accuracy: 10 })).toBeNull();
    expect(walk({ lat: here.lat + 0.00003, lng: here.lng, accuracy: 10 })).toBeNull();
    expect(walk({ lat: here.lat + 0.0002, lng: here.lng, accuracy: 10 })).toBeCloseTo(0, 1);
  });
});

describe('停車費', () => {
  test('每小時 40、半小時一跳', () => {
    const at = (minutes: number) => parkingFee(minutes * 60_000, 40, 30);
    expect([0, 1, 60, 61, 90, 91, 192].map((m) => at(m).now)).toEqual([40, 40, 40, 60, 60, 80, 140]);
    expect(at(192)).toEqual({ now: 140, left: 18 * 60_000, next: 160 });
  });
  test('一小時一跳', () => {
    const at = (minutes: number) => parkingFee(minutes * 60_000, 60, 60).now;
    expect([5, 60, 61, 120, 121].map(at)).toEqual([60, 60, 120, 120, 180]);
  });
  test('停多久', () => {
    expect(stayText(30_000)).toBe('不到 1 分鐘');
    expect(stayText(12 * 60_000)).toBe('12 分鐘');
    expect(stayText(3 * HOUR + 12 * 60_000)).toBe('3 小時 12 分');
    expect(stayText(50 * HOUR)).toBe('2 天 2 小時');
  });
});

describe('抓位置', () => {
  /** 假的 GPS：按順序送，last 是最後一次 getCurrentPosition 的回答 */
  function fakeGps(cached?: number) {
    let ok: PositionCallback, bad: PositionErrorCallback;
    const at = (accuracy: number) => ({ coords: { latitude: 25, longitude: 121, accuracy }, timestamp: 0 }) as GeolocationPosition;
    const geo = {
      watchPosition: (a: PositionCallback, b: PositionErrorCallback) => { ok = a; bad = b; return 7; },
      clearWatch: vi.fn(),
      getCurrentPosition: (a: PositionCallback) => { if (cached) a(at(cached)); },
    } as unknown as Geolocation;
    return { geo, send: (accuracy: number) => ok(at(accuracy)), fail: (code: number) => bad({ code, PERMISSION_DENIED: 1 } as GeolocationPositionError) };
  }
  const run = (gps: ReturnType<typeof fakeGps>) => {
    const got: number[] = [], ends: unknown[] = [];
    sampleHere({ geo: gps.geo, onBetter: (f) => got.push(f.accuracy), onEnd: (p) => ends.push(p) });
    return { got, ends };
  };
  beforeEach(() => { vi.useFakeTimers(); return () => vi.useRealTimers(); });

  test('只留更準的，夠準就提早收工', () => {
    const gps = fakeGps();
    const { got, ends } = run(gps);
    for (const a of [80, 120, 30, 9, 4]) gps.send(a);
    expect(got).toEqual([80, 30, 9]);
    expect(ends).toEqual([null]);
    expect(gps.geo.clearWatch).toHaveBeenCalledWith(7);
  });
  test('5 秒到了就用手上最好的', () => {
    const gps = fakeGps();
    const { got, ends } = run(gps);
    gps.send(45);
    vi.advanceTimersByTime(4900);
    expect(ends).toEqual([]);
    vi.advanceTimersByTime(200);
    expect([got, ends]).toEqual([[45], [null]]);
  });
  test('冷開機：5 秒還沒有就繼續等，第一筆來了就收', () => {
    const gps = fakeGps();
    const { got, ends } = run(gps);
    vi.advanceTimersByTime(14_000);
    expect(ends).toEqual([]);
    gps.send(60);
    expect([got, ends]).toEqual([[60], [null]]);
  });
  test('等不到新的，就接受半分鐘內的舊座標', () => {
    const { got, ends } = run(fakeGps(35));
    vi.advanceTimersByTime(5100);
    expect([got, ends]).toEqual([[35], [null]]);
  });
  test('先來一筆一分鐘前很準的，再來一筆現在很不準的：信現在的', () => {
    vi.setSystemTime(OLD.timestamp);
    let ok!: PositionCallback;
    const geo = { watchPosition: (a: PositionCallback) => { ok = a; return 7; }, clearWatch() {}, getCurrentPosition() {} } as unknown as Geolocation;
    const got: number[] = [], ends: unknown[] = [];
    sampleHere({ geo, onBetter: (f) => got.push(f.accuracy), onEnd: (p) => ends.push(p) });
    const send = (accuracy: number, age: number) => ok({ coords: { latitude: 25, longitude: 121, accuracy }, timestamp: Date.now() - age } as GeolocationPosition);
    send(6, 60_000);
    expect(ends).toEqual([]);
    send(400, 0);
    send(5, 60_000);
    vi.advanceTimersByTime(5100);
    // 6 公尺＋車又開了 50 秒
    expect([got, ends]).toEqual([[406, 400], [null]]);
  });
  test('不給權限、收不到、根本沒有 GPS', () => {
    const a = fakeGps(), b = fakeGps();
    const denied = run(a), lost = run(b);
    a.fail(1); b.fail(2);
    // 收不到可能只是剛醒來，時間到了還是沒有才算
    expect([denied.ends, lost.ends]).toEqual([['denied'], []]);
    vi.advanceTimersByTime(5100);
    b.fail(2);
    expect(lost.ends).toEqual(['nosignal']);
    const ends: unknown[] = [];
    sampleHere({ geo: null as unknown as Geolocation, onBetter() {}, onEnd: (p) => ends.push(p) });
    expect(ends).toEqual(['unsupported']);
  });
});

describe('能不能說得這麼肯定', () => {
  const fix: Fix = { lat: 25.033, lng: 121.5654, accuracy: 8, at: 1_000_000 };

  test('越晚量到的，離車越遠；太晚的不算', () => {
    expect(fixAt(fix, fix.at)).toEqual(fix);
    expect(fixAt(fix, fix.at - 4_000)!.accuracy).toBe(8);
    expect(fixAt(fix, fix.at - 15_000)!.accuracy).toBe(23);
    expect(fixAt(fix, fix.at - FIX_LIVES_MS - 1)).toBeNull();
  });

  test('誤差超過 50 公尺，站在那個點上也不說「就在旁邊」', () => {
    expect(closeness(3, 8, 8)).toBe('here');
    expect(closeness(135, 8, 9)).toBe('away');
    for (const [car, me] of [[1500, 8], [8, 1500], [51, 5]]) expect(closeness(0, car, me)).toBe('around');
    expect(closeness(800, 1500, 8)).toBe('around');
    expect(closeness(2400, 1500, 8)).toBe('away');
  });
});

describe('打開就記', () => {
  const COMPANY = { latitude: 25.033, longitude: 121.5654 }, CINEMA = { latitude: 25.05, longitude: 121.52 };
  let world: { at: { latitude: number; longitude: number; accuracy: number } | null; age: number; code: number; after: number };
  /** at 是 null 就是收不到；每 after 毫秒送一次 */
  const geo = {
    watchPosition(ok: PositionCallback, bad: PositionErrorCallback) {
      return setInterval(() => (world.at ? ok({ coords: world.at, timestamp: Date.now() - world.age } as GeolocationPosition) : bad({ code: world.code, PERMISSION_DENIED: 1 } as GeolocationPositionError)), world.after);
    },
    clearWatch: (id: number) => clearInterval(id),
    getCurrentPosition() {},
  } as unknown as Geolocation;
  let look: Look;
  let page: ReturnType<typeof createQuick>;
  /** 從我的最愛點進來：全新的一頁 */
  const visit = (wait = 3000) => {
    page?.quit();
    page = createQuick((l) => { look = l; }, geo);
    page.open();
    vi.advanceTimersByTime(wait);
  };
  const later = (ms: number) => { page.quit(); vi.advanceTimersByTime(ms); };
  const cars = () => loadRecords().filter((r) => !r.passing);

  beforeEach(() => {
    world = { at: { ...COMPANY, accuracy: 9 }, age: 0, code: 2, after: 1000 };
    page = undefined as never;
    vi.useFakeTimers({ now: OLD.timestamp });
    return () => vi.useRealTimers();
  });

  test('第一次來不自動記，按過一次以後打開就記；有舊紀錄的人第一次打開就記', () => {
    visit();
    expect([look.mode, cars().length]).toEqual(['first', 0]);
    page.park();
    vi.advanceTimersByTime(3000);
    expect(look).toMatchObject({ mode: 'saved', improving: false });
    later(9 * HOUR);
    visit();
    expect([look.mode, cars().length]).toEqual(['saved', 2]);

    memory.clear();
    memory.set(STORAGE_KEY, JSON.stringify([{ ...OLD, timestamp: OLD.timestamp - HOUR }]));
    visit();
    expect(cars()).toHaveLength(2);
  });

  test('公司 → 電影院 → 找車：看到的是電影院，不是找車的地方', () => {
    memory.set('wemee:parking:auto', 'true');
    visit(); later(9 * HOUR);
    world.at = { ...CINEMA, accuracy: 12 };
    visit(20_000); later(3 * HOUR);
    world.at = { latitude: 25.06, longitude: 121.53, accuracy: 9 };
    visit();
    expect(look.car).toMatchObject({ lat: CINEMA.latitude, accuracy: 12 });
    page.find();
    expect(latestCar(loadRecords())).toMatchObject({ lat: CINEMA.latitude });
    // 弄錯了還找得回來，而且只留最近一筆
    expect(loadRecords().filter((r) => r.passing)).toHaveLength(1);
    later(HOUR); visit(); page.find();
    expect(loadRecords().filter((r) => r.passing)).toHaveLength(1);
    expect(cars()).toHaveLength(2);
  });

  test('只有剛剛那一筆的時候按找車，它就是車', () => {
    memory.set('wemee:parking:auto', 'true');
    visit(); page.find();
    expect(cars()).toHaveLength(1);
  });

  test('找車途中又打開，不會記成停車', () => {
    memory.set('wemee:parking:auto', 'true');
    visit(); later(HOUR); visit(); page.find();
    later(2 * 60_000); visit();
    expect([look.mode, cars().length]).toEqual(['finding', 1]);
    later(FINDING_MS); visit();
    expect([look.mode, cars().length]).toEqual(['saved', 2]);
  });

  test('數字變小就更新存檔，15 秒後不再動；存的和畫面上寫的一樣', () => {
    memory.set('wemee:parking:auto', 'true');
    world.at = { ...COMPANY, accuracy: 80 };
    visit(1500);
    expect([look.record!.accuracy, look.improving, cars()[0].accuracy]).toEqual([80, true, 80]);
    world.at = { ...COMPANY, accuracy: 20 };
    vi.advanceTimersByTime(2000);
    expect([look.record!.accuracy, cars()[0].accuracy]).toEqual([20, 20]);
    vi.advanceTimersByTime(20_000);
    expect(look.improving).toBe(false);
    world.at = { ...CINEMA, accuracy: 5 };
    vi.advanceTimersByTime(20_000);
    expect(cars()[0]).toMatchObject({ lat: COMPANY.latitude, accuracy: 20 });
  });

  test('走遠了才變準的，不拿來當車的位置', () => {
    memory.set('wemee:parking:auto', 'true');
    world.at = { ...COMPANY, accuracy: 14 };
    visit(11_000);
    world.at = { ...CINEMA, accuracy: 11 };
    vi.advanceTimersByTime(3000);
    expect(cars()[0]).toMatchObject({ lat: COMPANY.latitude, accuracy: 14 });
  });

  test('馬路上量的舊座標：不會說很準', () => {
    memory.set('wemee:parking:auto', 'true');
    world = { ...world, at: { ...COMPANY, accuracy: 5 }, age: 60_000 };
    visit(1500);
    expect(look.record!.accuracy).toBe(405);
  });

  test('按完馬上收進口袋，三小時後在別的地方醒來：不會補進早上那筆', () => {
    memory.set('wemee:parking:auto', 'true');
    world.after = 3000;
    visit(1500);
    expect([look.mode, cars()[0].lat]).toEqual(['seeking', null]);
    later(3 * HOUR);
    world.at = { ...CINEMA, accuracy: 9 };
    page.open();
    vi.advanceTimersByTime(4000);
    expect(cars().map((r) => r.lat)).toEqual([CINEMA.latitude, null]);
  });

  test('太快關掉、馬上再打開：換掉那筆空的，不會留兩筆', () => {
    memory.set('wemee:parking:auto', 'true');
    world.after = 3000;
    visit(1500); later(20_000); visit(4000);
    expect(cars().map((r) => r.lat)).toEqual([COMPANY.latitude]);
  });

  test('幾分鐘後再打開只是看一眼；但如果已經開到別的地方，就是新的', () => {
    memory.set('wemee:parking:auto', 'true');
    visit(); later(3 * 60_000);
    world.at = { latitude: COMPANY.latitude + 0.002, longitude: COMPANY.longitude, accuracy: 9 };
    visit();
    expect(look).toMatchObject({ mode: 'saved', earlier: true });
    expect(cars()).toHaveLength(1);
    later(2 * 60_000);
    world.at = { ...CINEMA, accuracy: 9 };
    visit(8000);
    expect(look.earlier).toBe(false);
    expect(cars().map((r) => r.lat)).toEqual([CINEMA.latitude, COMPANY.latitude]);
  });

  test('地下室：沒有座標也留著時間，寫了字就算記到', () => {
    memory.set('wemee:parking:auto', 'true');
    world.at = null;
    visit(2000);
    expect(look).toMatchObject({ mode: 'lost', trouble: 'nosignal' });
    page.write('B2 C17');
    expect(cars()[0]).toMatchObject({ lat: null, label: 'B2 C17' });
    later(60_000); visit(2000);
    expect(cars()).toHaveLength(1);
    world.code = 1;
    later(HOUR); visit(2000);
    expect(look.trouble).toBe('denied');
  });

  test('暫時收不到不放棄：剛醒來先報錯、中途斷一下，後面更準的都還收得到', () => {
    memory.set('wemee:parking:auto', 'true');
    world.at = null;
    visit(1200);
    expect(look).toMatchObject({ mode: 'lost', improving: true });
    world.at = { ...COMPANY, accuracy: 64 };
    vi.advanceTimersByTime(2500);
    expect(look).toMatchObject({ mode: 'saved', trouble: null });
    world.at = null;
    vi.advanceTimersByTime(1000);
    world.at = { ...COMPANY, accuracy: 9 };
    vi.advanceTimersByTime(3000);
    // 第 6 秒才拿到的，可能走了幾步，多算 2 公尺
    expect([look.record!.accuracy, look.improving]).toEqual([11, false]);
    expect(cars()).toHaveLength(1);
  });

  test('一直收不到，十幾秒後就停', () => {
    memory.set('wemee:parking:auto', 'true');
    world.at = null;
    visit(20_000);
    expect(look).toMatchObject({ mode: 'lost', improving: false, trouble: 'nosignal' });
    expect(vi.getTimerCount()).toBe(0);
  });

  test('存不進去要說', () => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'wemee:parking:auto' ? 'true' : null), setItem: () => { throw new Error('滿了'); } });
    visit();
    expect(look.stored).toBe(false);
  });

  test('時鐘被調回去：當作新的，不會卡住', () => {
    const latest: ParkingRecord = { ...OLD };
    const at = (ms: number) => plan(latest, OLD.timestamp + ms, { auto: true, findingAt: 0 });
    expect([at(-HOUR), at(0), at(REOPEN_MS - 1), at(REOPEN_MS)]).toEqual(['new', 'keep', 'keep', 'new']);
    memory.set('wemee:parking:auto', 'true');
    markFinding(OLD.timestamp + HOUR);
    visit();
    expect(look.mode).toBe('saved');
  });

  test('走路走不到的距離才算開過來', () => {
    const at = (north: number, seconds: number, accuracy = 8): Fix => ({ lat: OLD.lat + north / 111_195, lng: OLD.lng, accuracy, at: OLD.timestamp + seconds * 1000 });
    expect(drove(OLD, at(400, 300))).toBe(false);
    expect(drove(OLD, at(2500, 300))).toBe(true);
    expect(drove(OLD, at(2500, 300, 3000))).toBe(false);
    expect(drove({ ...OLD, lat: null, lng: null }, at(2500, 300))).toBe(false);
  });
});
