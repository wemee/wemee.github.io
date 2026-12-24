/**
 * 電腦視覺這一軌的主角：台中太平的一個紅燈，機車後座站著一隻狗。八堂課看的都是它。
 * 原圖 https://commons.wikimedia.org/wiki/File:People_on_scooters_waiting_at_red_light_in_Taiping,_Taichung.jpg
 * misco 攝，2011-07-11，CC0。看得到的車牌都塗白了。
 */
import { INK } from '../colors';
import type { Out } from '../live/out';
import { SANS } from '../plot';
import { loadImage } from '../thumbs/data';

export const PHOTO = { src: '/lab/cv/deep-vision/red-light.webp', w: 1024, h: 768 } as const;
export const CREDIT = '照片：misco，2011 年台中太平，CC0，車牌塗白了。';

/** 讀得到像素的照片。source 拿來畫，data 拿來算 */
export interface Raster {
  w: number;
  h: number;
  /** RGBA，一列接一列 */
  data: Uint8ClampedArray;
  source: CanvasImageSource;
}

/** 把圖（或它的一塊）縮放到 w×h，讀出像素 */
export function raster(img: CanvasImageSource, w: number, h: number, crop?: [number, number, number, number]): Raster {
  const board = document.createElement('canvas');
  board.width = w;
  board.height = h;
  const g = board.getContext('2d', { willReadFrequently: true })!;
  if (crop) g.drawImage(img, ...crop, 0, 0, w, h);
  else g.drawImage(img, 0, 0, w, h);
  return { w, h, data: g.getImageData(0, 0, w, h).data, source: board };
}

/** 只載一次；失敗的不要記著，下次再試 */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined;
  return () =>
    (loading ??= load().catch((e) => {
      loading = undefined;
      throw e;
    }));
}

export const loadPhoto = once(async () => raster(await loadImage(PHOTO.src), PHOTO.w, PHOTO.h));

export async function bytes(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} 載不到（${res.status}）`);
  return res.arrayBuffer();
}

/** 等資料載好。載不到就在 Out 留一句話、回傳 null，不要讓整格壞在半路 */
export async function ready<T>(out: Pick<Out, 'el' | 'thumb'>, work: Promise<T>): Promise<T | null> {
  try {
    const got = await work;
    out.el.querySelector('[data-missing]')?.remove();
    return got;
  } catch {
    if (!out.thumb && !out.el.querySelector('[data-missing]')) {
      const p = document.createElement('p');
      p.dataset.missing = '';
      p.textContent = '照片載不到。檢查一下網路，再動一次就會重試。';
      out.el.append(p);
    }
    return null;
  }
}

/** 圖上的小按鈕共用的長相：一行有底線的字，滑過去變黃 */
export const BUTTON_CSS = `
.cv-btn { display: inline-flex; align-items: center; min-width: 44px; min-height: 44px; padding: 0 12px; border: 0; background: none; color: ${INK.text}; font: 15px ${SANS}; text-decoration: underline; text-decoration-color: ${INK.faint}; text-underline-offset: 5px; cursor: pointer; }
.cv-btn:focus-within, .cv-btn:focus-visible { outline: 3px solid ${INK.touch}; outline-offset: -3px; }
.cv-btn input { position: absolute; opacity: 0; width: 1px; height: 1px; }
@media (hover: hover) { .cv-btn:hover { background: ${INK.touch}; color: ${INK.well}; text-decoration-color: currentColor; } }`;

/** 「放你的照片」：只在瀏覽器裡解碼，不送去任何地方 */
export function photoPicker(out: Out<any>, label: string, onPick: (img: ImageBitmap) => void): HTMLLabelElement {
  const el = document.createElement('label');
  el.className = 'cv-btn';
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  el.append(label, input);
  input.addEventListener(
    'change',
    async () => {
      const file = input.files?.[0];
      input.value = ''; // 同一張再選一次也要有反應
      if (!file) return;
      try {
        onPick(await createImageBitmap(file, { imageOrientation: 'from-image' }));
      } catch {
        el.firstChild!.textContent = '這張打不開，換一張';
      }
    },
    { signal: out.signal },
  );
  return el;
}

export function style(css: string): HTMLStyleElement {
  const el = document.createElement('style');
  el.textContent = css;
  return el;
}
