/** 使用者的一張照片：解碼、縮小版、找頭。全部在瀏覽器裡。 */
import { decodeFile } from '@/lib/image';
import { createFinder, type Finder } from '@/lib/idphoto/face';
import type { Head, View } from '@/lib/idphoto/fit';
import { backdrop, findHead, toGray, type Pixels } from '@/lib/idphoto/head';
import finderUrl from '@/lib/idphoto/facefinder.bin?url';

export const ACCEPT = 'image/*,.heic,.heif,.tif,.tiff';
/** 再大的手機瀏覽器會直接當掉 */
export const MAX_BYTES = 80e6;
const MAX_SIDE = 5000;
/** 拖動時用縮小版，輸出才用原圖 */
const PROXY = 1500;
const SMALL = 480;

export interface Photo {
  name: string;
  /** 輸出用。座標是 proxy 的 `up` 倍 */
  full: CanvasImageSource;
  up: number;
  proxy: HTMLCanvasElement;
  w: number;
  h: number;
  /** 給機器看的小圖，座標是 proxy 的 `down` 倍 */
  small: Pixels;
  /** small 裡哪些點是背景 */
  mask: Uint8Array;
  down: number;
  /** null：找不到臉 */
  head: Head | null;
  /** 頭頂是量出來的，不是猜的 */
  sure: boolean;
}

let loading: Promise<Finder | null> | null = null;
export function loadFinder(): Promise<Finder | null> {
  loading ??= fetch(finderUrl)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then(createFinder)
    .catch(() => {
      loading = null; // 斷線下載不到，下一張再試；這一張請使用者自己拉線
      return null;
    });
  return loading;
}

export function shrink(source: CanvasImageSource, w: number, h: number, side: number): HTMLCanvasElement {
  const k = Math.min(1, side / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const g = canvas.getContext('2d', { willReadFrequently: side <= SMALL })!;
  g.imageSmoothingQuality = 'high';
  // 透明的 PNG 印出來會是黑的
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
export const pixels = (canvas: HTMLCanvasElement): Pixels => canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);

export async function openFile(file: File): Promise<Photo> {
  const readable = await decodeFile(file);
  let bitmap = await createImageBitmap(readable, { imageOrientation: 'from-image' });
  const side = Math.max(bitmap.width, bitmap.height);
  if (side > MAX_SIDE) {
    const k = MAX_SIDE / side;
    const smaller = await createImageBitmap(bitmap, { resizeWidth: Math.round(bitmap.width * k), resizeHeight: Math.round(bitmap.height * k), resizeQuality: 'high' });
    bitmap.close();
    bitmap = smaller;
  }
  return study(bitmap, bitmap.width, bitmap.height, file.name);
}

export async function study(full: CanvasImageSource, w: number, h: number, name: string): Promise<Photo> {
  const proxy = shrink(full, w, h, PROXY);
  const small = pixels(shrink(proxy, proxy.width, proxy.height, SMALL));
  const down = small.width / proxy.width;
  const find = await loadFinder();
  const face = find?.(toGray(small)) ?? null;
  const mask = backdrop(small);
  const found = face && findHead(face, small, mask);
  return {
    name, full, up: w / proxy.width, proxy, w: proxy.width, h: proxy.height, small, mask, down,
    head: found ? scaleHead(found.head, 1 / down) : null,
    sure: found?.sure ?? false,
  };
}

export const scaleHead = (h: Head, k: number): Head => ({ x: h.x * k, y: h.y * k, length: h.length * k, tilt: h.tilt });
export const scaleView = (v: View, k: number): View => ({ x: v.x * k, y: v.y * k, perMm: v.perMm * k, turn: v.turn });

export function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}
