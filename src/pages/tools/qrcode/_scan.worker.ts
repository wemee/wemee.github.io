/** 解碼放在 worker 裡：塗的時候一秒掃十幾次，不能卡到手 */
import { loadJsQR } from '@/lib/qrcode/load';
import { readPhoto, readSticker, type Mark, type Pixels } from '@/lib/qrcode/read';

export type Ask = { id: number; pixels: Pixels } & ({ kind: 'sticker'; mark?: Mark } | { kind: 'photo'; most?: number });

self.onmessage = async ({ data: ask }: MessageEvent<Ask>) => {
  try {
    const jsQR = await loadJsQR();
    const answer = ask.kind === 'sticker' ? readSticker(jsQR, ask.pixels, ask.mark) : readPhoto(jsQR, ask.pixels, ask.most);
    self.postMessage({ id: ask.id, answer });
  } catch (error) {
    self.postMessage({ id: ask.id, error: String(error) });
  }
};
