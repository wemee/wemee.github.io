/**
 * 停車位置記錄器的規則，畫面在 pages/tools/parking/。
 *
 * - 按「停車」才記，每按一次就是新的一筆，不猜使用者在幹嘛。
 * - 按下去馬上存，5 秒內抓到更準的就更新同一筆；誤差到 5 公尺就提早結束。
 * - 所以畫面上寫幾公尺，存的就是幾公尺，什麼時候關掉都算數。
 *
 * 這支會整段塞進 HTML，不要 import 大東西。
 */
import { read, write } from '@/lib/kit/store';
import { latestCar, placeOf, type ParkingRecord } from './geo';
import { watchHere, type Fix, type LocateProblem, type Watcher } from './locate';
import { changeRecords, loadRecords } from './store';

/** 誤差到這麼小就算定位成功 */
export const GOOD_M = 5;
/** 最多抓這麼久 */
export const LOCATE_MS = 5000;
/** 還在問「要不要允許」的時候不算時間，但也不能等到天荒地老 */
export const ASKING_MS = 30_000;
/** 按下去之前量的，這麼近才當作車的位置；再早的是車還在開的時候量的 */
const SEED_MS = 10_000;
/** 離開這麼久再回來，就回到最近一次停的車 */
const AWAY_MS = 10 * 60_000;
/** 這麼久沒有新的座標，就不能說「你在這裡」 */
const LOST_ME_MS = 30_000;

/** 用過一次才會打開就定位；從搜尋來的陌生人不會一進來就被問位置 */
const USED_KEY = 'wemee:parking:auto';

export interface Look {
  /** 新到舊 */
  records: ParkingRecord[];
  /** 地圖上的圖釘 */
  shown: ParkingRecord | null;
  /** 地圖上的藍點 */
  me: Fix | null;
  /** view＝看紀錄；locating＝剛按下停車；done／lost＝這次抓到了沒 */
  phase: 'view' | 'locating' | 'done' | 'lost';
  problem: LocateProblem | null;
  /** false＝瀏覽器不讓存 */
  stored: boolean;
  /** 每次重新打開加一，地圖靠它知道要重新對準 */
  visit: number;
}

const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const isEmpty = (r: ParkingRecord) => !placeOf(r) && !r.label;
const cars = (all: ParkingRecord[]) => all.filter((r) => !r.passing);

async function askPermission(): Promise<PermissionState | null> {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { return null; }
}

export function createParking(onChange: (look: Look) => void, { geo, permission = askPermission }: { geo?: Geolocation; permission?: typeof askPermission } = {}) {
  let look: Look = { records: [], shown: null, me: null, phase: 'view', problem: null, stored: true, visit: 0 };
  let watcher: Watcher | null = null;
  let clock: ReturnType<typeof setTimeout> | undefined;
  /** 瀏覽器還沒問過使用者 */
  let asking = false;
  let hiddenAt = 0;
  const update = (next: Partial<Look>) => { look = { ...look, ...next }; onChange(look); };

  function change(edit: (all: ParkingRecord[]) => ParkingRecord[]) {
    const saved = changeRecords(edit);
    const records = saved ? cars(saved) : edit(look.records);
    const id = look.shown?.id;
    look = { ...look, records, stored: saved !== null, shown: records.find((r) => r.id === id) ?? latestCar(records) };
  }
  const patch = (id: string, next: Partial<ParkingRecord>) => change((all) => all.map((r) => (r.id === id ? { ...r, ...next } : r)));

  function finish() {
    clearTimeout(clock);
    if (look.phase === 'locating') update({ phase: look.shown && placeOf(look.shown) ? 'done' : 'lost' });
  }
  function startClock(ms: number) { clearTimeout(clock); clock = setTimeout(finish, ms); }
  /** 瀏覽器有回應了，表示使用者已經答完 */
  function answered() {
    if (!asking) return;
    asking = false;
    if (look.phase === 'locating') startClock(LOCATE_MS);
  }

  /** 比現在這筆準就補進去 */
  function take(fix: Fix) {
    const record = look.shown!, accuracy = Math.max(1, Math.round(fix.accuracy));
    if (record.accuracy === null || accuracy < record.accuracy) {
      patch(record.id, { lat: Number(fix.lat.toFixed(6)), lng: Number(fix.lng.toFixed(6)), accuracy });
    }
    if (look.shown!.accuracy! <= GOOD_M) finish();
  }

  function watch() {
    watcher?.stop();
    watcher = null;
    let dead = false;
    const next = watchHere((fix) => {
      answered();
      look = { ...look, me: fix, problem: null };
      if (look.phase === 'locating' && fix.at >= look.shown!.timestamp - SEED_MS) take(fix);
      onChange(look);
    }, (problem) => {
      answered();
      dead = problem !== 'nosignal';
      if (dead) watcher = null;
      const me = look.me && !dead && Date.now() - look.me.at < LOST_ME_MS ? look.me : null;
      look = { ...look, problem, me };
      if (dead) finish();
      onChange(look);
    }, geo);
    if (!dead) watcher = next;
  }

  function hide() {
    clearTimeout(clock);
    watcher?.stop();
    watcher = null;
    hiddenAt = Date.now();
    // 存的已經是目前最準的，不用再做什麼
    look = { ...look, phase: 'view', me: null };
  }

  return {
    /** 打開，或手機從口袋拿出來 */
    open() {
      const away = !hiddenAt || Date.now() - hiddenAt > AWAY_MS;
      hide();
      const records = cars(loadRecords());
      const shown = (!away && records.find((r) => r.id === look.shown?.id)) || latestCar(records);
      look = { ...look, records, shown, problem: null, stored: true, visit: look.visit + 1 };
      void permission().then((state) => { if (state === 'prompt' && !look.me && !look.problem) asking = true; });
      if (read(USED_KEY, false) || records.length > 0) watch();
      onChange(look);
    },
    hide,
    park() {
      if (look.phase === 'locating') return;
      write(USED_KEY, true);
      const now = Date.now(), { me } = look, before = look.records[0];
      // 上一次什麼都沒抓到，現在是再試一次：換掉那筆空的
      const replace = before && isEmpty(before) && now - before.timestamp < AWAY_MS ? before.id : null;
      const record: ParkingRecord = { id: newId(), lat: null, lng: null, accuracy: null, timestamp: now, label: '' };
      look = { ...look, shown: record, phase: 'locating', problem: null };
      change((all) => [record, ...all.filter((r) => r.id !== replace)]);
      startClock(asking ? ASKING_MS : LOCATE_MS);
      if (me && now - me.at < SEED_MS) take(me);
      if (look.phase === 'locating') { if (watcher) watcher.refresh(); else watch(); }
      onChange(look);
    },
    /** 點歷史清單的一筆 */
    show(id: string) {
      clearTimeout(clock);
      update({ shown: look.records.find((r) => r.id === id) ?? look.shown, phase: 'view' });
    },
    write(label: string) {
      if (look.shown) patch(look.shown.id, { label });
      onChange(look);
    },
    remove() {
      const id = look.shown?.id;
      clearTimeout(clock);
      look = { ...look, phase: 'view', shown: null };
      change((all) => all.filter((r) => r.id !== id));
      onChange(look);
    },
    /** 另一個分頁改了紀錄 */
    reload() {
      if (look.phase === 'locating') return;
      const records = cars(loadRecords());
      update({ records, shown: records.find((r) => r.id === look.shown?.id) ?? latestCar(records) });
    },
  };
}
