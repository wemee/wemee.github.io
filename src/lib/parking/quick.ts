/**
 * 打開就記。這裡是規則，畫面在 pages/tools/parking/_quick.ts。
 *
 * 一打開就先存一筆只有時間的，拿到座標馬上補進去，更準就更新：
 * 畫面上寫幾公尺，存的就是幾公尺，什麼時候關掉都算數。
 * 這支會整段塞進 HTML，不要 import 大東西。
 */
import { read, write } from '@/lib/kit/store';
import { haversineDistance, latestCar, placeOf, type ParkingRecord } from './geo';
import { sampleHere, type LocateProblem } from './locate';
import { changeRecords, loadRecords, patchRecord } from './store';
import { fixAt } from './trust';
import type { Fix } from './wayfind';

/** 這麼久以內再打開，當作回來看一眼，不重記 */
export const REOPEN_MS = 10 * 60_000;
/** 剛剛還在找車，這時候打開不會是停車 */
export const FINDING_MS = 5 * 60_000;
/** 抓多久就停。人已經走遠了，再抓下去記到的是人不是車 */
export const WATCH_MS = 15_000;

/** 用過一次才會打開就記；從搜尋來的陌生人不會一進來就被問位置 */
const AUTO_KEY = 'wemee:parking:auto';
/** 找車頁最後一次開著是什麼時候 */
const FINDING_KEY = 'wemee:parking:finding';
export const RATE_KEY = 'wemee:parking:rate';

export const markFinding = (at: number) => void write(FINDING_KEY, at);

export type Plan = 'first' | 'finding' | 'new' | 'retry' | 'keep';

/** 這次打開要做什麼 */
export function plan(latest: ParkingRecord | null, now: number, { auto, findingAt }: { auto: boolean; findingAt: number }): Plan {
  if (!auto) return 'first';
  if (within(now - findingAt, FINDING_MS)) return 'finding';
  if (!latest || !within(now - latest.timestamp, REOPEN_MS)) return 'new';
  return placeOf(latest) || latest.label ? 'keep' : 'retry';
}
/** 負的是裝置的鐘被調過，不算剛剛 */
const within = (age: number, limit: number) => age >= 0 && age < limit;

/** 才幾分鐘就離剛才那裡這麼遠，走路走不到，是開過來的 */
export function drove(from: ParkingRecord, fix: Fix): boolean {
  const car = placeOf(from);
  if (!car) return false;
  const meters = haversineDistance(car, fix) - car.accuracy - fix.accuracy;
  return meters > 200 && meters / ((fix.at - from.timestamp) / 1000) > 3;
}

export interface Look {
  /** first、finding＝沒有自動記，等他按 */
  mode: 'first' | 'finding' | 'seeking' | 'saved' | 'lost';
  record: ParkingRecord | null;
  /** 還在抓，數字可能會變小 */
  improving: boolean;
  /** 不是這次打開記的 */
  earlier: boolean;
  trouble: LocateProblem | null;
  /** false＝瀏覽器不讓存 */
  stored: boolean;
  /** 找車會看到的那一筆 */
  car: ParkingRecord | null;
}

const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

export function createQuick(onChange: (look: Look) => void, geo?: Geolocation) {
  let look: Look = { mode: 'first', record: null, improving: false, earlier: false, trouble: null, stored: true, car: null };
  let stop = () => {};
  const update = (next: Partial<Look>) => { look = { ...look, ...next }; onChange(look); };
  const quit = () => { stop(); stop = () => {}; };

  function sample(onFix: (fix: Fix) => void, onEnd: (problem: LocateProblem | null) => void, onTrouble?: () => void) {
    quit();
    let over = false;
    const cancel = sampleHere({ geo, atLeast: WATCH_MS, onBetter: onFix, onTrouble, onEnd(problem) { over = true; onEnd(problem); } });
    if (!over) stop = cancel;
  }

  function change(patch: Partial<ParkingRecord>) {
    const { record } = look;
    if (!record) return;
    const saved = patchRecord(record.id, patch);
    look = { ...look, record: { ...record, ...patch }, stored: saved !== null };
  }

  /** 把座標補進現在這一筆 */
  function watch() {
    const moment = look.record!.timestamp;
    look = { ...look, improving: true, trouble: null };
    sample((fix) => {
      const then = fixAt(fix, moment), known = look.record!.accuracy;
      if (!then || (known !== null && then.accuracy >= known)) return;
      change({ lat: Number(then.lat.toFixed(6)), lng: Number(then.lng.toFixed(6)), accuracy: Math.round(then.accuracy) });
      update({ mode: 'saved', trouble: null });
    }, (problem) => {
      const found = !!placeOf(look.record!);
      update({ improving: false, mode: found ? 'saved' : 'lost', trouble: found ? null : problem ?? 'nosignal' });
    }, () => update({ mode: 'lost', trouble: 'nosignal' }));
    onChange(look);
  }

  /** 記在這裡。replace：剛才那筆什麼都沒記到，換掉它 */
  function park(replace?: string) {
    write(AUTO_KEY, true);
    const prefs = read<{ rate?: number; step?: 30 | 60 }>(RATE_KEY, {}, (v) => v && typeof v === 'object');
    const record: ParkingRecord = { id: newId(), lat: null, lng: null, accuracy: null, timestamp: Date.now(), label: '', ...(prefs.rate && { rate: prefs.rate, step: prefs.step ?? 30 }) };
    const car = latestCar(loadRecords().filter((r) => r.id !== replace));
    const saved = changeRecords((all) => [record, ...all.filter((r) => r.id !== replace)]);
    look = { mode: 'seeking', record, improving: true, earlier: false, trouble: null, stored: saved !== null, car };
    watch();
  }

  return {
    /** 打開、或手機從口袋拿出來 */
    open() {
      quit();
      const records = loadRecords(), latest = latestCar(records), now = Date.now();
      const auto = read(AUTO_KEY, false) || records.length > 0;
      const todo = plan(latest, now, { auto, findingAt: read(FINDING_KEY, 0, Number.isFinite) });
      if (todo === 'new') return park();
      if (todo === 'retry') return park(latest!.id);
      if (todo !== 'keep') return update({ mode: todo, record: null, improving: false, earlier: false, trouble: null, car: latest });
      look = { mode: 'saved', record: latest, improving: false, earlier: true, trouble: null, stored: true, car: latest };
      // 剛記完馬上又打開，接著把它抓準；過了一陣子就只看是不是又開到別的地方了
      if (now - latest!.timestamp < WATCH_MS && placeOf(latest!)) { look.earlier = false; return watch(); }
      sample((fix) => { if (drove(latest!, fix)) park(); }, () => {});
      onChange(look);
    },
    /** 他自己按的 */
    park() {
      const { record } = look;
      park(record && !placeOf(record) && !record.label ? record.id : undefined);
    },
    write(label: string) { change({ label }); onChange(look); },
    /** 收進口袋。醒來時人可能在別的地方，抓到一半的不能留著 */
    quit,
    /**
     * 他是來找車的：這次打開自動記的不算停車。留著、做個記號，真的弄錯了還找得回來。
     * 從來沒有別筆的話，它就是車。
     */
    find() {
      quit();
      markFinding(Date.now());
      const { record, earlier } = look;
      if (!record || earlier) return;
      changeRecords((all) => (all.some((r) => r.id !== record.id && !r.passing)
        ? all.flatMap((r) => (r.id === record.id ? (placeOf(r) || r.label ? [{ ...r, passing: true as const }] : []) : r.passing ? [] : [r]))
        : all));
    },
  };
}
