import { beforeEach, describe, expect, test, vi } from 'vitest';
import { parkingFee, stayText } from './fee';
import { MAX_RECORDS, parkedNow, parseRecords, placeOf, type ParkingRecord } from './geo';
import { cleanLabel, dialLabel, emptyDial, parseDial } from './label';
import { layoutLabel, type Cell } from './layout';
import { sampleHere } from './locate';
import { createSpotter } from './spotter';
import { bridges, loosePieces } from './stencil';
import { BROKEN_KEY, STORAGE_KEY, changeRecords, loadRecords, patchRecord } from './store';
import { closeness, FIX_LIVES_MS, fixAt, lastLabel, maybeMoved } from './trust';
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
    changeRecords((all) => [{ ...OLD, id: 'new', timestamp: OLD.timestamp + 1, label: 'B1 C7', leftAt: null }, ...all]);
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
    expect(parseRecords([{ ...OLD, leftAt: 'x', rate: -3, step: 45, photo: 'yes' }])).toEqual([OLD]);
    const full = { ...OLD, leftAt: null, rate: 40, step: 30, photo: true };
    expect(parseRecords([full])).toEqual([full]);
  });

  test('讀不懂的內容先備份再說，不會默默蓋掉', () => {
    memory.set(STORAGE_KEY, '[{"id":"壞掉');
    expect(loadRecords()).toEqual([]);
    expect(memory.get(BROKEN_KEY)).toBe('[{"id":"壞掉');
  });

  test('改一筆只改那一筆，上限照舊', () => {
    memory.set(STORAGE_KEY, JSON.stringify(Array.from({ length: MAX_RECORDS }, (_, i) => ({ ...OLD, id: `${i}`, timestamp: i }))));
    patchRecord('5', { leftAt: 99 });
    expect(loadRecords().filter((r) => r.leftAt)).toHaveLength(1);
    changeRecords((all) => [{ ...OLD, id: 'new' }, ...all]);
    expect(loadRecords()).toHaveLength(MAX_RECORDS);
    expect(loadRecords()[0].id).toBe('new');
  });

  test('寫不進去會說', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('滿了'); } });
    expect(changeRecords(() => [OLD])).toBeNull();
  });
});

describe('現在停著哪一筆', () => {
  const r = (patch: Partial<ParkingRecord>) => ({ ...OLD, ...patch });
  test('新版的停到按「開走了」為止，舊版的一週內算還在', () => {
    const now = OLD.timestamp + 30 * 24 * HOUR;
    expect(parkedNow([r({ leftAt: null })], now)?.id).toBe(OLD.id);
    expect(parkedNow([r({ leftAt: now - 5 })], now)).toBeNull();
    expect(parkedNow([r({})], now)).toBeNull();
    expect(parkedNow([r({})], OLD.timestamp + 3 * HOUR)?.id).toBe(OLD.id);
    expect(parkedNow([], now)).toBeNull();
  });
  test('最新的開走了，更早的不會冒出來', () => {
    expect(parkedNow([r({ id: 'a', leftAt: null }), r({ id: 'b', timestamp: OLD.timestamp + 1, leftAt: OLD.timestamp + 2 })], OLD.timestamp + 3)).toBeNull();
  });
});

describe('字模和那行字', () => {
  test.each([
    ['B2 C17', 'B2', 'C', ['1', '7', '']], ['b2f c-17', 'B2', 'C', ['1', '7', '']], ['地下二樓 128', 'B2', '', ['1', '2', '8']],
    ['3樓 A', '3F', 'A', ['', '', '']], ['頂樓', 'RF', '', ['', '', '']], ['C17', '', 'C', ['1', '7', '']], ['B2C17', 'B2', 'C', ['1', '7', '']], ['', '', '', ['', '', '']],
  ])('%s', (label, floor, zone, digits) => {
    expect(parseDial(label)).toEqual({ floor, zone, digits, text: '' });
  });
  test('拼不出來的原封不動', () => {
    expect(parseDial('B2 A區')).toEqual({ ...emptyDial(), floor: 'B2', text: 'A區' });
    expect(parseDial('B2 綠區 3-14')).toEqual({ ...emptyDial(), floor: 'B2', text: '綠區 3-14' });
    expect(parseDial('全聯對面')).toEqual({ ...emptyDial(), text: '全聯對面' });
    expect(parseDial('B12 A1').text).toBe('B12 A1');
  });
  test('轉過去再轉回來是同一行字', () => {
    for (const label of ['B2 C17', 'RF 8', '12F Z999', 'B1', 'A1', 'B2 綠區 3-14', '全聯對面第三根電線桿', '']) expect(dialLabel(parseDial(label))).toBe(label);
  });
  test('全形、換行、太長', () => {
    expect(cleanLabel(' Ｂ２\n Ｃ１７ ')).toBe('B2 C17');
    expect(cleanLabel('停'.repeat(99))).toHaveLength(60);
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
    expect([got, ends]).toEqual([[6, 400], [null]]);
  });
  test('不給權限、收不到、根本沒有 GPS', () => {
    const a = fakeGps(), b = fakeGps();
    const denied = run(a), lost = run(b);
    a.fail(1); b.fail(3);
    expect([denied.ends, lost.ends]).toEqual([['denied'], ['nosignal']]);
    const ends: unknown[] = [];
    sampleHere({ geo: null as unknown as Geolocation, onBetter() {}, onEnd: (p) => ends.push(p) });
    expect(ends).toEqual(['unsupported']);
  });
});

describe('能不能說得這麼肯定', () => {
  const fix = (patch: Partial<Fix> = {}): Fix => ({ lat: 25.033, lng: 121.5654, accuracy: 8, at: 1_000_000, ...patch });
  const r = (patch: Partial<ParkingRecord> = {}): ParkingRecord => ({ ...OLD, leftAt: null, ...patch });

  test('座標會過期，而且越舊越不準', () => {
    expect(fixAt(null, 0)).toBeNull();
    expect(fixAt(fix(), fix().at)).toEqual(fix());
    // 停好之前抓的：車還在開
    expect(fixAt(fix(), fix().at + 20_000)!.accuracy).toBe(168);
    // 停好之後抓的：五秒內照算，再晚人已經走開了
    expect(fixAt(fix(), fix().at - 4_000)!.accuracy).toBe(8);
    expect(fixAt(fix(), fix().at - 15_000)!.accuracy).toBe(23);
    for (const gap of [FIX_LIVES_MS + 1, -FIX_LIVES_MS - 1, 3 * HOUR]) expect(fixAt(fix(), fix().at + gap)).toBeNull();
  });

  test('誤差超過 50 公尺，站在那個點上也不說「就在旁邊」', () => {
    expect(closeness(3, 8, 8)).toBe('here');
    expect(closeness(135, 8, 9)).toBe('away');
    for (const [car, me] of [[1500, 8], [8, 1500], [51, 5]]) expect(closeness(0, car, me)).toBe('around');
    expect(closeness(800, 1500, 8)).toBe('around');
    expect(closeness(2400, 1500, 8)).toBe('away');
  });

  test('忘了按「開走了」：離車一公里以上，或停超過半天', () => {
    const now = OLD.timestamp + 3 * HOUR, there = fix({ lat: OLD.lat, lng: OLD.lng });
    expect(maybeMoved(r(), there, now)).toBeNull();
    expect(maybeMoved(r(), null, now)).toBeNull();
    expect(maybeMoved(r(), { ...there, lat: OLD.lat + 0.008 }, now)).toBeNull();
    expect(maybeMoved(r(), { ...there, lat: OLD.lat + 0.02 }, now)).toBe('far');
    // 差兩公里，但是誤差就有三公里，不能說遠
    expect(maybeMoved(r(), { ...there, lat: OLD.lat + 0.02, accuracy: 3000 }, now)).toBeNull();
    expect(maybeMoved(r(), there, OLD.timestamp + 13 * HOUR)).toBe('long');
    expect(maybeMoved(r({ lat: null, lng: null, accuracy: null }), there, OLD.timestamp + 26 * HOUR)).toBe('long');
  });

  test('「跟上次一樣」先找這附近停過的，不然就是最近那次', () => {
    const home = r({ id: 'home', label: 'B1 A01' }), office = r({ id: 'office', lat: 25.1, lng: 121.6, label: 'B4 D33' }), blank = r({ id: 'x', label: '' });
    const all = [blank, office, home], atHome = fix({ lat: OLD.lat, lng: OLD.lng });
    expect(lastLabel(all, atHome)).toBe('B1 A01');
    expect(lastLabel(all, null)).toBe('B4 D33');
    expect(lastLabel(all, { ...atHome, accuracy: 1500 })).toBe('B4 D33');
    expect(lastLabel(all, { ...atHome, lat: 24 })).toBe('B4 D33');
    expect(lastLabel([blank], atHome)).toBe('');
  });
});

/** 照真的順序走一遍：抓位置 → 停 → 開走 → 再停。座標只能是停車那一刻的 */
describe('停車時的「我在哪」', () => {
  const A = { latitude: 25.033, longitude: 121.5654 };
  let world: { at: { latitude: number; longitude: number; accuracy: number } | null; age: number; code: number };
  /** at 是 null 就是收不到 */
  const geo = {
    watchPosition(ok: PositionCallback, bad: PositionErrorCallback) {
      return setTimeout(() => (world.at ? ok({ coords: world.at, timestamp: Date.now() - world.age } as GeolocationPosition) : bad({ code: world.code, PERMISSION_DENIED: 1 } as GeolocationPositionError)), 100);
    },
    clearWatch: (id: number) => clearTimeout(id),
    getCurrentPosition() {},
  } as unknown as Geolocation;
  beforeEach(() => { world = { at: { ...A, accuracy: 7 }, age: 0, code: 2 }; vi.useFakeTimers({ now: OLD.timestamp }); return () => vi.useRealTimers(); });

  /** 按「停好了」，回傳最後存進紀錄的座標 */
  function park(spotter: ReturnType<typeof createSpotter>, wait = 40_000) {
    let saved: Fix | null = null;
    spotter.park(Date.now(), (fix) => { saved = fix; }, () => {});
    vi.advanceTimersByTime(wait);
    return saved as Fix | null;
  }
  const open = () => { const s = createSpotter(() => {}, geo); s.look(); vi.advanceTimersByTime(200); return s; };

  test('在 A 停過、開走，到地下室再停一次：沒有座標，不是 A', () => {
    const spotter = open();
    expect(park(spotter)).toMatchObject({ lat: A.latitude, accuracy: 7 });
    spotter.forget(); // 開走了
    world.at = null;
    spotter.forget(); // 再停一次
    spotter.look();
    vi.advanceTimersByTime(3000);
    expect([spotter.here, spotter.trouble]).toEqual([null, 'nosignal']);
    expect(park(spotter)).toBeNull();
  });
  test('在家先開著頁面，兩分鐘後在地下室才按：沒有座標', () => {
    const spotter = open();
    expect(spotter.here?.lat).toBe(A.latitude);
    world.at = null;
    vi.advanceTimersByTime(120_000);
    expect(spotter.here).toBeNull();
    expect(park(spotter)).toBeNull();
  });
  test('十秒前在入口抓的還能用，但要老實說誤差變大', () => {
    const spotter = open();
    world.at = null;
    vi.advanceTimersByTime(9_900);
    expect(park(spotter)!.accuracy).toBeGreaterThan(80);
  });
  test('地下室靠 Wi-Fi 猜的 1500 公尺，蓋不掉剛剛那個', () => {
    const spotter = open();
    world.at = { latitude: 25.05, longitude: 121.6, accuracy: 1500 };
    vi.advanceTimersByTime(5_000);
    expect(park(spotter)!.lat).toBe(A.latitude);
  });
  test('按完就收進口袋，三小時後在別的地方醒來：不能把那裡當成停車的地方', () => {
    const spotter = createSpotter(() => {}, geo);
    let saved: Fix | null = null;
    spotter.park(Date.now(), (fix) => { saved = fix; }, () => {});
    vi.setSystemTime(Date.now() + 3 * HOUR);
    vi.advanceTimersByTime(40_000);
    expect(saved).toBeNull();
  });
  test('手機先丟出三分鐘前的舊座標：不收，也不會一直等下去', () => {
    world.age = 180_000;
    const spotter = createSpotter(() => {}, geo);
    expect(park(spotter)).toBeNull();
    expect([spotter.sampling, spotter.trouble]).toEqual([false, 'nosignal']);
  });
  test('不給權限也算沒有座標', () => {
    world = { at: null, age: 0, code: 1 };
    const spotter = createSpotter(() => {}, geo);
    expect(park(spotter)).toBeNull();
    expect(spotter.trouble).toBe('denied');
  });
});
