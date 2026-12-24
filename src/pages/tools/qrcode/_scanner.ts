/** 主執行緒這一側：把圖變成像素、丟給 worker、等答案 */
import type { Found, Mark, Pixels, Reading } from '@/lib/qrcode/read';
import type { Ask } from './_scan.worker';

let worker: Worker | null = null;
let last = 0;
const waiting = new Map<number, { resolve(answer: never): void; reject(error: Error): void }>();

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

function ask<T>(question: WithoutId<Ask>): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./_scan.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, answer, error } }) => {
      const who = waiting.get(id);
      waiting.delete(id);
      if (error) who?.reject(new Error(error));
      else who?.resolve(answer as never);
    };
    worker.onerror = () => {
      for (const { reject } of waiting.values()) reject(new Error('解碼程式載不到'));
      waiting.clear();
      worker = null; // 網路回來之後再試一次
    };
  }
  const id = ++last;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ ...question, id }, [question.pixels.data.buffer as ArrayBuffer]);
  });
}

export const scanSticker = (pixels: Pixels, mark?: Mark) => ask<Reading>({ kind: 'sticker', pixels, mark });

type Source = CanvasImageSource & { width: number; height: number };

function pixelsOf(source: Source, scale: number): Pixels {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff'; // 去背的 QR Code，透明的地方當成白紙
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

interface NativeDetector {
  detect(source: ImageBitmapSource): Promise<{ rawValue: string; cornerPoints: Found['corners'] }[]>;
}
const Native = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => NativeDetector }).BarcodeDetector;

/** 照片裡的碼，座標是原圖的像素。quick 給相機用：只看一種大小、找到一個就好 */
export async function scanPhoto(source: Source, quick = false): Promise<Found[]> {
  // 瀏覽器內建的比較耐拍歪、反光；沒有（iPhone、Firefox）就用 jsQR
  if (Native) {
    try {
      const hits = await new Native({ formats: ['qr_code'] }).detect(source as ImageBitmapSource);
      const found = hits.filter((h) => h.rawValue).map((h) => ({ text: h.rawValue, corners: h.cornerPoints }));
      if (found.length) return found;
    } catch {
      // 有這個類別但系統不支援，照樣往下用 jsQR
    }
  }
  const longest = Math.max(source.width, source.height);
  // 先小（快、不怕糊）後大（碼只占一角）；小圖最多放大三倍，再大只是更糊
  for (const [i, size] of (quick ? [640] : [800, 1600, 400, 2600]).entries()) {
    const scale = Math.min(i ? 1 : 3, size / longest);
    const hits = await ask<Found[]>({ kind: 'photo', pixels: pixelsOf(source, scale), most: quick ? 1 : undefined });
    if (hits.length) return hits.map((f) => ({ ...f, corners: f.corners.map((p) => ({ x: p.x / scale, y: p.y / scale })) as Found['corners'] }));
  }
  return [];
}
