/** 載入網站上公開的那份 jsQR（舊網址還有人用，不搬）。QR 工具的 worker 和洞洞板都從這裡拿，130 KB，用到才載 */
import { mendJsQR, type JsQR } from './read';

let loading: Promise<JsQR> | null = null;
/** 原檔是舊式的 UMD，模組 worker 不能 importScripts，載進來又要先改幾個地方，所以自己執行 */
export function loadJsQR(): Promise<JsQR> {
  loading ??= fetch('/tools/qrcode/jsQR.min.js')
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`jsQR ${r.status}`))))
    .then((code) => {
      (0, eval)(mendJsQR(code));
      return (globalThis as unknown as { jsQR: JsQR }).jsQR;
    })
    .catch((error) => {
      loading = null; // 網路回來之後再試
      throw error;
    });
  return loading;
}
