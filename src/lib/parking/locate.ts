import { GOOD_ACCURACY_M, SAMPLE_DURATION_MS } from './geo';
import type { Fix } from './wayfind';

/** GPS 冷開機拿第一筆座標可能要十幾秒，給它一點時間再放棄 */
const PER_FIX_TIMEOUT_MS = 25_000;
/** 遲遲拿不到新座標時，可以接受多舊的快取座標 */
const CACHED_FIX_MAX_AGE_MS = 30_000;
/** 停車、熄火、拿手機大概要這麼久；比這更舊的座標是車還在開的時候量的，每一秒可能多差這麼多公尺（時速 30） */
const SETTLED_MS = 10_000, DRIVING = 8;
/** 暫時收不到，隔多久再試 */
const RETRY_MS = 1000;
/** 比這更舊的一律不收 */
const STALE_MS = 120_000;

export type LocateProblem = 'denied' | 'nosignal' | 'unsupported';

const toFix = ({ coords }: GeolocationPosition): Fix => ({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, at: Date.now() });
/** 裝置說這個座標幾毫秒前量的。差超過一天是裝置的鐘不對（舊 Safari 從 2001 年算起），當作沒說 */
const ageOf = ({ timestamp }: GeolocationPosition) => { const age = Date.now() - timestamp; return age > 0 && age < 86_400_000 ? age : 0; };

export interface SampleOptions {
  /** 每拿到更準的一筆就叫一次 */
  onBetter(fix: Fix): void;
  /** problem 是 null 表示有拿到座標 */
  onEnd(problem: LocateProblem | null): void;
  /** 還沒拿到過座標，裝置說暫時收不到。還會繼續試，先讓他知道 */
  onTrouble?(): void;
  geo?: Geolocation;
  /** 還沒夠準的話，至少抓這麼久（毫秒） */
  atLeast?: number;
}

/**
 * 記下「這裡」。單次 getCurrentPosition 常常回傳快取的粗略座標（誤差幾百公尺都有），
 * 所以連續取樣數秒、留下精度最好的那一筆，夠準就提早結束。
 *
 * 取樣時間是「最少等這麼久」而不是「最多」：冷開機拿到第一筆本來就可能要十幾秒，
 * 時間到卻還沒收到任何座標時要繼續等，不能直接判定失敗。
 */
export function sampleHere({ onBetter, onEnd, onTrouble, geo = globalThis.navigator?.geolocation, atLeast = SAMPLE_DURATION_MS }: SampleOptions): () => void {
  if (!geo) { onEnd('unsupported'); return () => {}; }
  let best: Fix | null = null;
  let elapsed = false;
  let over = false;

  const stop = () => {
    over = true;
    geo.clearWatch(watch);
    clearTimeout(timer);
    clearTimeout(retry);
  };
  const end = (problem: LocateProblem | null) => { if (!over) { stop(); onEnd(problem); } };

  const got = (position: GeolocationPosition) => {
    // 就算要求全新的，手機還是可能先丟出手上那一筆：開進地下室前在馬路上量的
    const age = ageOf(position);
    if (over || age > STALE_MS) return;
    // 誤差要照實說：他看到數字夠小就會把手機收起來
    const fix = toFix(position);
    fix.accuracy += (Math.max(0, age - SETTLED_MS) / 1000) * DRIVING;
    if (!best || fix.accuracy < best.accuracy) onBetter((best = fix));
    if (elapsed || best.accuracy <= GOOD_ACCURACY_M) end(null);
  };
  let timer = setTimeout(() => {
    elapsed = true;
    if (best) return end(null);
    // 有些瀏覽器給過一筆（被我們丟掉的舊座標）之後就不會再報逾時
    timer = setTimeout(() => end('nosignal'), PER_FIX_TIMEOUT_MS);
    // 退一步接受半分鐘內的快取座標：你才剛停好車，那個點就是這裡
    geo.getCurrentPosition(got, () => { /* 交給 watchPosition 的錯誤處理 */ }, {
      enableHighAccuracy: true, timeout: PER_FIX_TIMEOUT_MS, maximumAge: CACHED_FIX_MAX_AGE_MS,
    });
  }, atLeast);
  let watch = -1, retry: ReturnType<typeof setTimeout> | undefined;
  const failed = (error: GeolocationPositionError) => {
    if (over) return;
    if (error.code === error.PERMISSION_DENIED) return end(best ? null : 'denied');
    if (elapsed) return end(best ? null : 'nosignal');
    // GPS 剛醒來常常先說一次收不到，過一下就有了；有的瀏覽器報錯之後就不再送，所以重新訂一次
    if (!best) onTrouble?.();
    geo.clearWatch(watch);
    clearTimeout(retry);
    retry = setTimeout(listen, RETRY_MS);
  };
  const listen = () => { watch = geo.watchPosition(got, failed, { enableHighAccuracy: true, timeout: PER_FIX_TIMEOUT_MS, maximumAge: 0 }); };
  listen();
  if (over) geo.clearWatch(watch);
  return stop;
}

/** 一直追蹤自己在哪 */
export function followMe(onFix: (fix: Fix) => void, onProblem: (problem: LocateProblem) => void): () => void {
  const geo = globalThis.navigator?.geolocation;
  if (!geo) { onProblem('unsupported'); return () => {}; }
  const watch = geo.watchPosition(
    (position) => onFix(toFix(position)),
    (error) => onProblem(error.code === error.PERMISSION_DENIED ? 'denied' : 'nosignal'),
    { enableHighAccuracy: true, timeout: 12_000, maximumAge: 5_000 },
  );
  return () => geo.clearWatch(watch);
}
