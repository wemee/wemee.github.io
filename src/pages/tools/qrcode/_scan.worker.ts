/** 解碼放在 worker 裡：塗的時候一秒掃十幾次，不能卡到手 */
import { mendJsQR, readPhoto, readSticker, type JsQR, type Mark, type Pixels } from '@/lib/qrcode/read';

export type Ask = { id: number; pixels: Pixels } & ({ kind: 'sticker'; mark?: Mark } | { kind: 'photo'; most?: number });

let loading: Promise<JsQR> | null = null;
/** 用網站上公開的那一份，別的頁也在用。它是舊式的 UMD，模組 worker 不能 importScripts，只好自己執行 */
function load(): Promise<JsQR> {
  loading ??= fetch('/tools/qrcode/jsQR.min.js')
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`jsQR ${r.status}`))))
    .then((code) => {
      (0, eval)(mendJsQR(code));
      return (self as unknown as { jsQR: JsQR }).jsQR;
    })
    .catch((error) => {
      loading = null; // 網路回來之後再試
      throw error;
    });
  return loading;
}

self.onmessage = async ({ data: ask }: MessageEvent<Ask>) => {
  try {
    const jsQR = await load();
    const answer = ask.kind === 'sticker' ? readSticker(jsQR, ask.pixels, ask.mark) : readPhoto(jsQR, ask.pixels, ask.most);
    self.postMessage({ id: ask.id, answer });
  } catch (error) {
    self.postMessage({ id: ask.id, error: String(error) });
  }
};
