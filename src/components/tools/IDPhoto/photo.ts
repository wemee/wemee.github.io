/** 使用者的一張照片：解碼、縮小版、找頭。全部在瀏覽器裡。 */
import { decodeFile } from '@/lib/image';
import { createFinder, type Finder } from '@/lib/idphoto/face';
import type { Head, View } from '@/lib/idphoto/fit';
import { backdrop, findHead, toGray, type Line, type Pixels } from '@/lib/idphoto/head';
import { createMesh, isFace, type Marks, type Mesh, type Region } from '@/lib/idphoto/marks';
import finderUrl from '@/lib/idphoto/facefinder.bin?url';
import meshUrl from '@/lib/idphoto/facemesh.bin?url';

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
  /** 哪幾條線是猜的，要請使用者看一眼 */
  guessed: Line[];
  /** 上下唇中間的縫佔頭長多少 */
  lips: number | null;
  /** 臉轉開多少 */
  turned: number | null;
}

/** 用到才下載，只下載一次。斷線下載不到回 null，下一張再試；這一張請使用者自己拉線 */
function once<T>(url: string, make: (bytes: ArrayBuffer) => T): () => Promise<T | null> {
  let loading: Promise<T | null> | null = null;
  return () =>
    (loading ??= fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(make)
      .catch(() => (loading = null)));
}
/** 找臉在哪 */
export const loadFinder: () => Promise<Finder | null> = once(finderUrl, createFinder);
/** 臉找到之後，量下巴、眼睛、嘴巴 */
const loadMesh: () => Promise<Mesh | null> = once(meshUrl, createMesh);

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
  const [find, mesh] = await Promise.all([loadFinder(), loadMesh()]);
  // 有五官可以再確認一次，所以有一點像就先當作臉；光線平的正面照，找臉的那個常常沒把握
  const face = find?.(toGray(small), { least: mesh ? 3 : undefined }) ?? null;
  const mask = backdrop(small);
  // 量下巴要準，所以看大張的；臉框放大一點，讓額頭和下巴都在裡面
  const seen = mesh && look(mesh, pixels(proxy), face && { x: face.x / down, y: face.y / down, size: (face.size / down) * 1.6, tilt: face.tilt });
  const marks: Marks | null = seen && { score: seen.score, at: (id) => ({ x: seen.at(id).x * down, y: seen.at(id).y * down }) };
  const found = marks ? findHead(marks, small) : face && !mesh ? findHead(face, small) : null;
  return {
    name, full, up: w / proxy.width, proxy, w: proxy.width, h: proxy.height, small, mask, down,
    head: found ? scaleHead(found.head, 1 / down) : null,
    guessed: found?.guessed ?? ['chin', 'crown'],
    lips: found?.lips ?? null,
    turned: found?.turned ?? null,
  };
}

function look(mesh: Mesh, image: Pixels, from: Region | null): Marks | null {
  const marks = from && mesh.find(image, from);
  return marks && isFace(marks) ? marks : mesh.hunt(image);
}

export const scaleHead = (h: Head, k: number): Head => ({ x: h.x * k, y: h.y * k, length: h.length * k, tilt: h.tilt });
export const scaleView = (v: View, k: number): View => ({ x: v.x * k, y: v.y * k, perMm: v.perMm * k, turn: v.turn });

export function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}
