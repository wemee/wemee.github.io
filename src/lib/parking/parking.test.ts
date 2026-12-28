import { beforeEach, describe, expect, test, vi } from 'vitest';
import { MAX_RECORDS, parseRecords, placeOf } from './geo';
import { cleanLabel } from './label';
import { ASKING_MS, createParking, LOCATE_MS, type Look } from './session';
import { BROKEN_KEY, STORAGE_KEY, changeRecords, loadRecords } from './store';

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
    changeRecords((all) => all.map((r) => (r.id === '5' ? { ...r, label: '改過' } : r)));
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

describe('備註', () => {
  test('全形、換行、太長', () => {
    expect(cleanLabel('　Ｂ２\n Ｃ１７ ')).toBe('B2 C17');
    expect(cleanLabel('長'.repeat(80))).toHaveLength(60);
  });
});

describe('停車與找車', () => {
  const COMPANY = { latitude: 25.0418, longitude: 121.5654 };
  const CINEMA = { latitude: 25.0791, longitude: 121.5432 };
  /** 假的 GPS：訂了以後隔 after 毫秒給第一筆，之後每秒一筆。at 是 null 就報錯 */
  let world: { at: { latitude: number; longitude: number; accuracy: number } | null; age: number; code: number; after: number };
  let state: PermissionState;
  let watching: Set<number>;
  let look: Look;
  let page: ReturnType<typeof createParking>;

  const geo = () => {
    let id = 0;
    const timers = new Map<number, ReturnType<typeof setTimeout>>();
    return {
      watchPosition(good: PositionCallback, bad: PositionErrorCallback) {
        const me = ++id;
        const tick = () => {
          timers.set(me, setTimeout(tick, 1000));
          if (world.at) good({ coords: world.at, timestamp: Date.now() - world.age } as GeolocationPosition);
          else bad({ code: world.code, PERMISSION_DENIED: 1 } as GeolocationPositionError);
        };
        timers.set(me, setTimeout(tick, world.after));
        watching.add(me);
        return me;
      },
      clearWatch(me: number) { clearTimeout(timers.get(me)); watching.delete(me); },
    } as unknown as Geolocation;
  };
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  /** 從我的最愛點進來：全新的一頁 */
  const visit = async (ms = 0) => {
    page?.hide();
    page = createParking((l) => { look = l; }, { geo: geo(), permission: async () => state });
    page.open();
    await pass(ms);
  };
  const used = () => memory.set('wemee:parking:auto', 'true');
  const saved = () => loadRecords();

  beforeEach(() => {
    world = { at: { ...COMPANY, accuracy: 4 }, age: 0, code: 2, after: 300 };
    state = 'granted';
    watching = new Set();
    page = undefined as never;
    vi.useFakeTimers({ now: OLD.timestamp + HOUR });
    return () => { page?.hide(); vi.useRealTimers(); };
  });

  test('打開不會記，按了才記；再按就是新的一筆', async () => {
    used(); await visit(2000);
    expect([saved().length, look.me?.accuracy]).toEqual([0, 4]);
    page.park();
    // 已經有 5 公尺內的位置，按下去就好了
    expect(look).toMatchObject({ phase: 'done', shown: { accuracy: 4, lat: COMPANY.latitude } });
    await pass(60_000); page.park();
    expect(saved()).toHaveLength(2);
  });

  test('按下去 20 公里，兩秒後 10 公尺，關掉手機：存的是 10 公尺', async () => {
    used(); world.at = { ...CINEMA, accuracy: 20_000 };
    await visit(1000); page.park();
    expect(saved()[0].accuracy).toBe(20_000);
    await pass(1000);
    world.at = { ...COMPANY, accuracy: 10 };
    await pass(1000);
    expect([look.phase, look.shown!.accuracy]).toEqual(['locating', 10]);
    page.hide();
    world.at = { ...CINEMA, accuracy: 3 };
    await pass(HOUR);
    expect(saved()).toMatchObject([{ lat: COMPANY.latitude, accuracy: 10 }]);
    expect(watching.size).toBe(0);
    page.open();
    expect(look).toMatchObject({ phase: 'view', shown: { accuracy: 10 } });
  });

  test('5 秒就結束，記下當時的誤差；之後走開、變準都不再動它', async () => {
    used(); world.at = { ...COMPANY, accuracy: 30 };
    await visit(1000); page.park();
    await pass(LOCATE_MS - 1);
    expect(look.phase).toBe('locating');
    await pass(1);
    expect(look).toMatchObject({ phase: 'done', shown: { accuracy: 30 } });
    world.at = { ...CINEMA, accuracy: 3 };
    await pass(5000);
    expect(look.me!.lat).toBe(CINEMA.latitude);
    expect(saved()[0]).toMatchObject({ lat: COMPANY.latitude, accuracy: 30 });
  });

  test('只會越來越準，變差的不收', async () => {
    used(); world.at = { ...COMPANY, accuracy: 12 };
    await visit(1000); page.park();
    world.at = { ...CINEMA, accuracy: 40 };
    await pass(3000);
    expect(saved()[0]).toMatchObject({ lat: COMPANY.latitude, accuracy: 12 });
  });

  test('車還在開的時候量的不算', async () => {
    used(); world = { ...world, at: { ...CINEMA, accuracy: 4 }, age: 60_000 };
    await visit(1000); page.park();
    await pass(2000);
    expect(look.shown!.lat).toBeNull();
    world = { ...world, at: { ...COMPANY, accuracy: 9 }, age: 0 };
    await pass(1000);
    expect(look.shown).toMatchObject({ lat: COMPANY.latitude, accuracy: 9 });
  });

  test('地下室：5 秒沒抓到就說，時間和備註留著；再按一次換掉空的那筆', async () => {
    used(); world.at = null;
    await visit(1000); page.park();
    await pass(LOCATE_MS);
    expect(look).toMatchObject({ phase: 'lost', problem: 'nosignal' });
    page.park(); await pass(LOCATE_MS);
    expect(saved()).toHaveLength(1);
    page.write('B2 C17');
    expect(saved()[0]).toMatchObject({ lat: null, label: 'B2 C17' });
    page.park();
    expect(saved()).toHaveLength(2);
  });

  test('第一次來：不會一打開就問位置，回答允許之前不算時間', async () => {
    state = 'prompt'; world.after = 12_000; world.at = { ...COMPANY, accuracy: 40 };
    await visit(5000);
    expect(watching.size).toBe(0);
    page.park();
    await pass(11_000);
    expect(look.phase).toBe('locating');
    await pass(1000);
    expect(look).toMatchObject({ phase: 'locating', shown: { accuracy: 40 } });
    await pass(LOCATE_MS);
    expect(look.phase).toBe('done');
  });

  test('一直不回答也會停；拒絕了馬上說', async () => {
    state = 'prompt'; world.after = 10 * 60_000;
    await visit(100); page.park();
    await pass(ASKING_MS);
    expect(look.phase).toBe('lost');
    world = { ...world, after: 300, at: null, code: 1 };
    await visit(0); page.park();
    await pass(300);
    expect(look).toMatchObject({ phase: 'lost', problem: 'denied' });
    expect(watching.size).toBe(0);
  });

  test('找車：打開就是最近停的那筆，還有我在哪；上一版自動記的不算', async () => {
    memory.set(STORAGE_KEY, JSON.stringify([{ ...OLD, id: 'auto', timestamp: OLD.timestamp + 9, passing: true }, OLD, { ...OLD, id: 'older', timestamp: 1 }]));
    world.at = { ...CINEMA, accuracy: 8 };
    await visit(1000);
    expect(look).toMatchObject({ phase: 'view', shown: OLD, me: { lat: CINEMA.latitude } });
    expect(look.records.map((r) => r.id)).toEqual([OLD.id, 'older']);
    page.show('older');
    expect(look.shown!.id).toBe('older');
    // 去看一下 Google 地圖再回來，還是同一筆；隔很久就回到最近的
    page.hide(); await pass(60_000); page.open();
    expect(look.shown!.id).toBe('older');
    page.hide(); await pass(HOUR); page.open();
    expect(look.shown!.id).toBe(OLD.id);
    // 舊的那筆沒有被丟掉
    page.write('改');
    expect(saved()).toHaveLength(3);
  });

  test('誤按的可以刪，刪完回到原本的車', async () => {
    memory.set(STORAGE_KEY, JSON.stringify([OLD]));
    await visit(1000); page.park(); page.remove();
    expect(look.shown).toEqual(OLD);
    expect(saved()).toEqual([OLD]);
  });

  test('存不進去要說，但畫面上還看得到', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('滿了'); } });
    await visit(0); page.park(); await pass(1000);
    expect(look).toMatchObject({ stored: false, phase: 'done', shown: { accuracy: 4 } });
  });

  test('走丟了就不說我在哪', async () => {
    memory.set(STORAGE_KEY, JSON.stringify([OLD]));
    await visit(1000);
    expect(look.me).not.toBeNull();
    world.at = null; await pass(40_000);
    expect(look.me).toBeNull();
  });
});
