import { headingFrom, wrap } from './wayfind';

type AskFirst = { requestPermission?: () => Promise<'granted' | 'denied'> };

/**
 * 手機朝哪個方向。iPhone 每次開頁都要先問，所以一定要在點擊的處理函式裡直接呼叫。
 * 沒有指南針的裝置不會有任何事件，onHeading 就永遠不會被叫。
 */
export function startCompass(onHeading: (degrees: number) => void): () => void {
  const events = new AbortController();
  const read = (event: DeviceOrientationEvent & { webkitCompassHeading?: number }) => {
    const angle = screen.orientation?.angle ?? 0;
    if (typeof event.webkitCompassHeading === 'number' && event.webkitCompassHeading >= 0) onHeading(wrap(event.webkitCompassHeading + angle));
    else if (event.absolute && event.alpha !== null) onHeading(wrap(headingFrom(event.alpha, event.beta ?? 0, event.gamma ?? 0) + angle));
  };
  const listen = () => {
    if (events.signal.aborted) return;
    for (const type of ['deviceorientationabsolute', 'deviceorientation']) addEventListener(type, read as EventListener, { signal: events.signal });
  };
  const ask = (globalThis.DeviceOrientationEvent as unknown as AskFirst | undefined)?.requestPermission;
  if (ask) ask().then((answer) => answer === 'granted' && listen(), () => { /* 不給就用走的方向猜 */ });
  else listen();
  return () => events.abort();
}
