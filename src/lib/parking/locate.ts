import { GOOD_ACCURACY_M, SAMPLE_DURATION_MS } from './geo';
import type { Fix } from './wayfind';

/** GPS 冷開機拿第一筆座標可能要十幾秒，給它一點時間再放棄 */
const PER_FIX_TIMEOUT_MS = 25_000;
/** 遲遲拿不到新座標時，可以接受多舊的快取座標 */
const CACHED_FIX_MAX_AGE_MS = 30_000;

export type LocateProblem = 'denied' | 'nosignal' | 'unsupported';

const toFix = ({ coords }: GeolocationPosition): Fix => ({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy });

export interface SampleOptions {
  /** 每拿到更準的一筆就叫一次 */
  onBetter(fix: Fix): void;
  /** problem 是 null 表示有拿到座標 */
  onEnd(problem: LocateProblem | null): void;
  geo?: Geolocation;
}

/**
 * 記下「這裡」。單次 getCurrentPosition 常常回傳快取的粗略座標（誤差幾百公尺都有），
 * 所以連續取樣數秒、留下精度最好的那一筆，夠準就提早結束。
 *
 * 取樣時間是「最少等這麼久」而不是「最多」：冷開機拿到第一筆本來就可能要十幾秒，
 * 時間到卻還沒收到任何座標時要繼續等，不能直接判定失敗。
 */
export function sampleHere({ onBetter, onEnd, geo = globalThis.navigator?.geolocation }: SampleOptions): () => void {
  if (!geo) { onEnd('unsupported'); return () => {}; }
  let best: Fix | null = null;
  let elapsed = false;
  let over = false;

  const stop = () => {
    over = true;
    geo.clearWatch(watch);
    clearTimeout(timer);
  };
  const end = (problem: LocateProblem | null) => { if (!over) { stop(); onEnd(problem); } };

  const got = (position: GeolocationPosition) => {
    if (over) return;
    const fix = toFix(position);
    if (!best || fix.accuracy < best.accuracy) onBetter((best = fix));
    if (elapsed || best.accuracy <= GOOD_ACCURACY_M) end(null);
  };
  const timer = setTimeout(() => {
    elapsed = true;
    if (best) return end(null);
    // 退一步接受半分鐘內的快取座標：你才剛停好車，那個點就是這裡
    geo.getCurrentPosition(got, () => { /* 交給 watchPosition 的錯誤處理 */ }, {
      enableHighAccuracy: true, timeout: PER_FIX_TIMEOUT_MS, maximumAge: CACHED_FIX_MAX_AGE_MS,
    });
  }, SAMPLE_DURATION_MS);
  let watch = -1;
  watch = geo.watchPosition(
    got,
    // 已經拿到堪用的座標時，後續的錯誤（例如逾時）就當作結束訊號
    (error) => end(best ? null : error.code === error.PERMISSION_DENIED ? 'denied' : 'nosignal'),
    { enableHighAccuracy: true, timeout: PER_FIX_TIMEOUT_MS, maximumAge: 0 },
  );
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

/** 之前答應過給位置嗎。問不到（舊 Safari）就當作沒有，等使用者按了再問 */
export async function alreadyAllowed(): Promise<boolean> {
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted';
  } catch {
    return false;
  }
}
