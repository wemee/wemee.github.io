/**
 * 手機的動作感測：問權限、把 iOS 和 Android 相反的重力方向統一。
 * 一定要在點擊事件裡呼叫 askMotion()，iOS 才會跳出詢問；網頁要是 https（或 localhost）。
 */
export type MotionAnswer = 'ok' | 'denied' | 'none';

export interface Motion {
  /** 手自己的加速度（不含重力），m/s²，裝置座標：x 往右、y 往上緣、z 朝螢幕外 */
  acc: [number, number, number];
  /** 重力往哪邊（指向地心），m/s²，同一個座標。平放、螢幕朝上時是 [0, 0, -9.8] */
  down: [number, number, number];
  /** 繞 x、y、z 的轉速，度／秒 */
  spin: [number, number, number];
  /** 毫秒，和 performance.now() 同一個時鐘 */
  time: number;
}

type Asks = { requestPermission?: () => Promise<'granted' | 'denied'> };
/** 要先問才給資料的瀏覽器。不只 iOS，新版 Chromium 也有這個函式，所以不能拿來判斷是不是蘋果 */
const mustAsk = () => typeof (globalThis.DeviceMotionEvent as unknown as Asks | undefined)?.requestPermission === 'function';
/** iOS 上所有瀏覽器都是 WebKit，重力正負號和規格相反 */
const isApple = () => /^Apple/.test(globalThis.navigator?.vendor ?? '');

/** 問完還會真的等一筆資料：桌機有這個事件但永遠沒有數字，那算 none */
export async function askMotion(wait = 1200): Promise<MotionAnswer> {
  if (!globalThis.DeviceMotionEvent) return 'none';
  try {
    if (mustAsk() && (await (DeviceMotionEvent as unknown as Required<Asks>).requestPermission()) !== 'granted') return 'denied';
  } catch {
    return 'denied';
  }
  return new Promise((done) => {
    const stop = onMotion(() => finish('ok'));
    const timer = setTimeout(() => finish('none'), wait);
    function finish(answer: MotionAnswer) { clearTimeout(timer); stop(); done(answer); }
  });
}

/** 回傳的函式拿來停止 */
export function onMotion(listen: (m: Motion) => void): () => void {
  const sign = isApple() ? 1 : -1;
  const hear = (e: DeviceMotionEvent) => {
    const a = e.acceleration, g = e.accelerationIncludingGravity, r = e.rotationRate;
    if (g?.x == null || g.y == null || g.z == null) return;
    const acc: Motion['acc'] = [a?.x ?? 0, a?.y ?? 0, a?.z ?? 0];
    listen({
      acc,
      down: [sign * (g.x - acc[0]), sign * (g.y - acc[1]), sign * (g.z - acc[2])],
      spin: [r?.alpha ?? 0, r?.beta ?? 0, r?.gamma ?? 0],
      time: performance.now(),
    });
  };
  addEventListener('devicemotion', hear);
  return () => removeEventListener('devicemotion', hear);
}
