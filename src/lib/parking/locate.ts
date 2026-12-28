/** 一直追蹤自己在哪。瀏覽器定位的各種怪脾氣都在這裡處理掉 */
import type { Coords } from './geo';

/** 收不到時，隔多久重新訂一次 */
const RETRY_MS = 1000;
const TIMEOUT_MS = 12_000;
/** 比這更舊的座標一律不收 */
const STALE_MS = 120_000;

export type LocateProblem = 'denied' | 'nosignal' | 'unsupported';

export interface Fix extends Coords {
  accuracy: number;
  /** 什麼時候量的（不是什麼時候拿到的） */
  at: number;
}

/** 裝置說這個座標幾毫秒前量的。差超過一天是裝置的鐘不對（舊 Safari 從 2001 年算起），當作沒說 */
const ageOf = ({ timestamp }: GeolocationPosition) => {
  const age = Date.now() - timestamp;
  return age > 0 && age < 86_400_000 ? age : 0;
};

export interface Watcher {
  /** 重新訂一次：手機靜止不動時，有的瀏覽器很久才給一筆，重訂會馬上量新的 */
  refresh(): void;
  stop(): void;
}

export function watchHere(onFix: (fix: Fix) => void, onProblem: (problem: LocateProblem) => void, geo = globalThis.navigator?.geolocation): Watcher {
  let watch: number | null = null, over = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const got = (position: GeolocationPosition) => {
    const age = ageOf(position);
    if (over || age > STALE_MS) return;
    const { latitude: lat, longitude: lng, accuracy } = position.coords;
    onFix({ lat, lng, accuracy, at: Date.now() - age });
  };
  const failed = (error: GeolocationPositionError) => {
    if (over) return;
    if (error.code === error.PERMISSION_DENIED) { stop(); return onProblem('denied'); }
    // GPS 剛醒來常常先說一次收不到；有的瀏覽器報錯之後就不再送，所以重新訂
    clearTimeout(retry);
    retry = setTimeout(listen, RETRY_MS);
    onProblem('nosignal');
  };
  function listen() {
    if (over) return;
    clearTimeout(retry);
    const old = watch;
    watch = geo.watchPosition(got, failed, { enableHighAccuracy: true, timeout: TIMEOUT_MS, maximumAge: 0 });
    // 先訂新的再退舊的，GPS 才不會中間睡著
    if (old !== null) geo.clearWatch(old);
    if (over) geo.clearWatch(watch);
  }
  function stop() {
    over = true;
    clearTimeout(retry);
    if (watch !== null) geo.clearWatch(watch);
  }

  if (geo) listen();
  else onProblem('unsupported');
  return { refresh: () => { if (geo) listen(); }, stop };
}
