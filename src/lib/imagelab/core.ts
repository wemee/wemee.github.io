/**
 * 圖片工廠的機房：解碼、裁轉縮、壓縮。平常在 worker 裡跑（worker.ts），
 * 沒有 OffscreenCanvas 的舊瀏覽器就直接在頁面上跑，程式是同一份。
 */
import { readSecrets, type Secrets } from './exif';
import { isAnimated, sniff, type Format, type Kind } from './formats';
import { croppedSize, outputSize, upright, type Edit, type Size } from './geometry';
import { damage } from './look';
import { census, colorsAt, encodePng8, exactPalette, type Census } from './png8';
import { Curve, edgeFor, fitUnder, type Sample } from './squeeze';

export interface Opened extends Size {
  kind: Kind;
  alpha: boolean;
  secrets: Secrets;
  animated: boolean;
  /** TIFF 有幾頁；只處理第一頁 */
  pages: number;
  /** 太大先縮過的話，原本是多大 */
  shrunkFrom?: Size;
}
export interface Recipe {
  edit: Edit;
  /** 長邊縮到多少，null 是不縮 */
  edge: number | null;
  /** auto：看不出差別的前提下，誰小用誰 */
  format: Format | 'auto';
  aim:
    | { by: 'look' } // 壓到再小就看得出來為止
    | { by: 'bytes'; max: number; quick?: boolean; shrink?: boolean }; // quick：拖曳中，猜一次就好。shrink：打字打的上限，不必用滿；糊了就自動縮尺寸
}
export interface Made extends Size {
  blob: Blob;
  format: Format;
  /** 1～100；PNG 時 100 是無損 */
  q: number;
  /** PNG 減到幾色；0 是全彩 */
  colors: number;
  /** 1 以下看不出差別 */
  damage: number;
  /** 這張圖「再小就看得出來」的地方 */
  limit: { q: number; bytes: number };
  /** 壓到底有多大 */
  floor: number;
  /** 同樣大小、縮到這個長邊就不會糊。沒必要就沒有 */
  better?: number;
  /** 要求的大小做不到 */
  over: boolean;
  /** 給畫面看的 */
  view: ImageBitmap;
}

type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Ctx = OffscreenCanvasRenderingContext2D;

const makeCanvas = (w: number, h: number): Canvas =>
  typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h);
const ctxOf = (c: Canvas, read = false) => c.getContext('2d', { willReadFrequently: read }) as Ctx;
const free = (c?: Canvas) => c && (c.width = c.height = 1); // Safari 不主動還記憶體
const pixels = (c: Canvas) => ctxOf(c).getImageData(0, 0, c.width, c.height);

/** WebP 品質 100 在 Chrome 是無損，大小會突然跳上去，所以封頂 99 */
const toBlob = (c: Canvas, format: Format, q = 100): Promise<Blob> => {
  const type = `image/${format}`;
  const quality = Math.min(q, format === 'webp' ? 99 : 100) / 100;
  if ('convertToBlob' in c) return c.convertToBlob({ type, quality });
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('這個瀏覽器存不出這張圖'))), type, quality));
};

/** 說給使用者聽的錯，不是程式錯 */
export class Sorry extends Error {}

export async function canSave(format: Format): Promise<boolean> {
  const c = makeCanvas(2, 2);
  ctxOf(c); // 沒拿過畫筆的 OffscreenCanvas 存不出東西
  return (await toBlob(c, format)).type === `image/${format}`; // Safari 不會存 WebP，會默默給 PNG
}

/* ---------------- 解碼 ---------------- */

async function decode(file: Blob, kind: Kind, bytes: Uint8Array): Promise<{ image: ImageBitmap | Canvas; pages: number }> {
  if (kind === 'tiff') return decodeTiff(bytes);
  try {
    // 照片的方向寫在 EXIF 裡，createImageBitmap 會自己轉正。HEIC 在 Safari 走這條就解得開
    return { image: await createImageBitmap(file), pages: 1 };
  } catch (error) {
    if (kind !== 'heic') throw error;
  }
  const { heicTo } = await import('heic-to');
  return { image: await heicTo({ blob: file, type: 'bitmap' }), pages: 1 };
}

async function decodeTiff(bytes: Uint8Array): Promise<{ image: Canvas; pages: number }> {
  const UTIF = ((await import('utif')) as any).default;
  const buffer = bytes.slice().buffer;
  const pages = UTIF.decode(buffer).filter((p: any) => p.t256 && p.t257);
  if (!pages.length) throw new Sorry('這個 TIFF 裡面沒有圖');
  const page = pages[0];
  UTIF.decodeImage(buffer, page);
  const rgba = UTIF.toRGBA8(page);
  const { width: w, height: h } = page;
  const flat = makeCanvas(w, h);
  ctxOf(flat).putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, w * h * 4), w, h), 0, 0);
  const o = page.t274?.[0] ?? 1; // 掃描器、相機會把方向另外寫著
  if (o < 2 || o > 8) return { image: flat, pages: pages.length };
  const out = o > 4 ? makeCanvas(h, w) : makeCanvas(w, h);
  const g = ctxOf(out);
  const m = { 2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h], 5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, h, 0], 7: [0, -1, -1, 0, h, w], 8: [0, -1, 1, 0, 0, w] }[o as 2]!;
  g.setTransform(...(m as [number, number, number, number, number, number]));
  g.drawImage(flat as OffscreenCanvas, 0, 0);
  free(flat);
  return { image: out, pages: pages.length };
}

/** 縮小超過一半時一次縮到位會有鋸齒，要一半一半縮 */
function shrink(src: ImageBitmap | Canvas, w: number, h: number): Canvas {
  let from: ImageBitmap | Canvas = src;
  while (from.width > w * 2 && from.height > h * 2) {
    const half = makeCanvas(Math.ceil(from.width / 2), Math.ceil(from.height / 2));
    const g = ctxOf(half);
    g.imageSmoothingQuality = 'high';
    g.drawImage(from as ImageBitmap, 0, 0, half.width, half.height);
    if (from !== src) free(from as Canvas);
    from = half;
  }
  const out = makeCanvas(w, h);
  const g = ctxOf(out);
  g.imageSmoothingQuality = 'high';
  g.drawImage(from as ImageBitmap, 0, 0, w, h);
  if (from !== src) free(from as Canvas);
  return out;
}

function hasAlpha(src: Canvas): boolean {
  const k = Math.min(1, 512 / Math.max(src.width, src.height));
  const small = shrink(src, Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)));
  const { data } = pixels(small);
  free(small);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

/* ---------------- 一張打開的圖 ---------------- */

interface Source { id: string; canvas: Canvas; alpha: boolean; kind: Kind; auto?: Format }
/** 裁好、縮好、準備要壓的那一張。換設定才重做，只拉夾子時一直用同一張 */
interface Ready {
  key: string;
  canvas: Canvas;
  format: Format;
  curve: Curve;
  damages: Sample[]; // bytes 欄放的是分數
  limitQ: number;
  /** 直接用這幾個品質真的壓過的，留著不重做 */
  made: Map<number, Blob>;
  px?: ImageData;
  counted?: Census;
  exact?: boolean;
}

/**
 * 分數到這裡，正常大小就看得出來。也是從這裡開始，縮尺寸比硬壓品質划算：
 * 範例照夾到 70 KB，硬壓的 SSIM 是 0.953，縮到 1100 px 再壓是 0.972；夾到 45 KB 是 0.918 對 0.962。
 */
export const BLURRY = 2;
const PROBES = [1, 4, 8, 14, 20, 28, 36, 45, 55, 65, 75, 85, 93, 100];
const TILE = 128;

export class Core {
  private sources: Source[] = [];
  private ready: Ready[] = [];

  /** pixelLimit：手機的 canvas 超過 1600 萬畫素會整張變空白 */
  constructor(private pixelLimit = 1e8, private keep = 2) {}

  async open(id: string, file: Blob, name: string, drawn?: ImageBitmap): Promise<Opened> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniff(bytes.subarray(0, 1024), name, file.type);
    let image: ImageBitmap | Canvas;
    let pages = 1;
    try {
      if (drawn) image = drawn;
      else ({ image, pages } = await decode(file, kind, bytes));
    } catch (error) {
      if (error instanceof Sorry) throw error;
      throw new Sorry(kind === 'unknown' ? '這不是圖片，或是我不認識的格式' : '這張圖打不開，檔案可能壞了');
    }
    const full = { w: image.width, h: image.height };
    const k = Math.min(1, Math.sqrt(this.pixelLimit / (full.w * full.h)));
    const w = Math.floor(full.w * k), h = Math.floor(full.h * k);
    const canvas = 'close' in image || k < 1 ? shrink(image, w, h) : image;
    if ('close' in image) image.close();
    const alpha = kind !== 'jpeg' && kind !== 'heic' && hasAlpha(canvas);

    this.drop(id);
    this.sources.unshift({ id, canvas, alpha, kind });
    for (const old of this.sources.splice(this.keep)) this.forget(old);
    return { w, h, kind, alpha, pages, animated: isAnimated(kind, bytes), secrets: readSecrets(bytes), ...(k < 1 && { shrunkFrom: full }) };
  }

  has = (id: string) => this.sources.some((s) => s.id === id);

  drop(id: string) {
    this.sources = this.sources.filter((s) => s.id !== id || (this.forget(s), false));
  }
  private forget(s: Source) {
    free(s.canvas);
    this.ready = this.ready.filter((r) => !r.key.startsWith(`${s.id}|`) || (free(r.canvas), false));
  }

  private source(id: string): Source {
    const s = this.sources.find((x) => x.id === id);
    if (!s) throw new Error(`沒有打開 ${id}`);
    return s;
  }

  private cut(s: Source, edit: Edit, size: Size, white: boolean): Canvas {
    const src = { w: s.canvas.width, h: s.canvas.height };
    const turnedSize = upright(src, edit.turns);
    const exact = croppedSize(src, edit);
    const out = makeCanvas(exact.w, exact.h);
    const g = ctxOf(out);
    if (white) {
      // JPG 沒有透明，不墊白底會變成黑的
      g.fillStyle = '#fff';
      g.fillRect(0, 0, exact.w, exact.h);
    }
    g.translate(-Math.round(edit.crop.x * turnedSize.w), -Math.round(edit.crop.y * turnedSize.h));
    g.translate(turnedSize.w / 2, turnedSize.h / 2);
    g.rotate((edit.turns * Math.PI) / 2);
    if (edit.flip) g.scale(-1, 1);
    g.drawImage(s.canvas as OffscreenCanvas, -src.w / 2, -src.h / 2);
    if (size.w === exact.w && size.h === exact.h) return out;
    const small = shrink(out, size.w, size.h);
    free(out);
    return small;
  }

  /** 左邊那張：裁好轉好、還沒縮也還沒壓的樣子。whole 是連裁掉的部分都給（裁切時用） */
  async view(id: string, edit: Edit, whole = false): Promise<ImageBitmap> {
    const s = this.source(id);
    const e = whole ? { ...edit, crop: { x: 0, y: 0, w: 1, h: 1 } } : edit;
    const c = this.cut(s, e, croppedSize({ w: s.canvas.width, h: s.canvas.height }, e), false);
    const view = await createImageBitmap(c as OffscreenCanvas);
    free(c);
    return view;
  }

  private async encode(r: Ready, q: number): Promise<Blob> {
    const done = r.made.get(q);
    if (done) return done;
    let blob: Blob;
    if (r.format === 'png' && (q < 100 || r.exact)) {
      r.px ??= pixels(r.canvas);
      if (!r.exact) r.counted ??= census(r.px);
      blob = await encodePng8(r.px, r.exact ? 256 : colorsAt(q), r.counted);
    } else blob = await toBlob(r.canvas, r.format, q);
    r.made.set(q, blob);
    // 每張都是幾 MB，只留最近幾次
    if (r.made.size > 12) r.made.delete([...r.made.keys()].find((k) => k !== r.limitQ && k !== q)!);
    return blob;
  }

  /** 從整張圖平均取 16 塊拼起來試壓：又快，又同時看得到天空和樹葉 */
  private async probe(r: Ready) {
    const { width: w, height: h } = r.canvas;
    const small = w <= TILE * 4 && h <= TILE * 4;
    const side = small ? { w, h } : { w: TILE * 4, h: TILE * 4 };
    const atlas = makeCanvas(side.w, side.h);
    const g = ctxOf(atlas, true);
    if (small) g.drawImage(r.canvas as OffscreenCanvas, 0, 0);
    else
      for (let i = 0; i < 16; i++) {
        // 對齊 16 px：JPEG 的色塊就是這麼大，沒對齊的話小樣和整張會壓得不一樣
        const at = (n: number, size: number) => Math.max(0, Math.round((((n + 0.5) / 4) * size - TILE / 2) / 16) * 16);
        g.drawImage(r.canvas as OffscreenCanvas, at(i % 4, w), at(i >> 2, h), TILE, TILE, (i % 4) * TILE, (i >> 2) * TILE, TILE, TILE);
      }
    const before = pixels(atlas);
    const again = makeCanvas(side.w, side.h);
    const look = ctxOf(again, true);
    const counted = r.format === 'png' ? census(before) : undefined;
    const shape: Sample[] = [];
    const damages: Sample[] = [];
    for (const q of PROBES) {
      const blob = counted && q < 100 ? await encodePng8(before, colorsAt(q), counted) : await toBlob(atlas, r.format, q);
      const back = await createImageBitmap(blob);
      look.clearRect(0, 0, side.w, side.h);
      look.drawImage(back, 0, 0);
      back.close();
      shape.push({ q, bytes: blob.size });
      damages.push({ q, bytes: damage(before, pixels(again)) });
    }
    free(atlas);
    free(again);
    r.curve = new Curve(shape);
    r.damages = damages;
    r.limitQ = 100;
    // 顏色太少，斜邊會長鋸齒；分數是用一半大小算的，抓不到這種一兩個像素的毛邊
    const least = r.format === 'png' ? PROBES.find((q) => colorsAt(q) >= 48)! : 1;
    while (r.limitQ > least && this.damageAt(r, r.limitQ - 1) <= 1) r.limitQ--;
  }

  private damageAt(r: Ready, q: number): number {
    if (r.format === 'png' && q >= 100) return 0;
    const i = r.damages.findIndex((d) => d.q >= q);
    const b = r.damages[i], a = r.damages[i - 1];
    return !a || b.q === q ? b.bytes : a.bytes + ((b.bytes - a.bytes) * (q - a.q)) / (b.q - a.q);
  }

  /** 照片一律 JPG，到哪都打得開；截圖和插畫拿 PNG 比一比；有透明的只剩 WebP 和 PNG 能選 */
  private async choose(id: string, recipe: Recipe): Promise<Format> {
    if (recipe.format !== 'auto') return recipe.format;
    const s = this.source(id);
    if (s.auto) return s.auto;
    if (s.kind === 'svg') return (s.auto = 'png'); // 會把 SVG 拿來轉的，多半是別的地方只收 PNG
    if (!s.alpha && ['jpeg', 'heic', 'avif'].includes(s.kind)) return (s.auto = 'jpeg');
    const options: Format[] = s.alpha ? ((await canSave('webp')) ? ['webp', 'png'] : ['png']) : ['jpeg', 'png'];
    let least = Infinity;
    for (const format of options) {
      const r = await this.prepare(id, recipe, format);
      const { size } = await this.encode(r, r.limitQ);
      if (size < least) [least, s.auto] = [size, format];
    }
    return s.auto!;
  }

  private async prepare(id: string, recipe: Recipe, format: Format): Promise<Ready> {
    const key = [id, JSON.stringify(recipe.edit), recipe.edge, format].join('|');
    const old = this.ready.find((r) => r.key === key);
    if (old) return old;
    const s = this.source(id);
    const size = outputSize(croppedSize({ w: s.canvas.width, h: s.canvas.height }, recipe.edit), recipe.edge);
    const canvas = this.cut(s, recipe.edit, size, format === 'jpeg' && s.alpha);
    const r: Ready = { key, canvas, format, curve: new Curve([]), damages: [], limitQ: 100, made: new Map() };
    if (format === 'png') r.exact = !!exactPalette((r.px = pixels(canvas)));
    if (r.exact) {
      // 顏色本來就很少，減色沒有意義：直接無損存索引色，只有一種大小
      const { size: bytes } = await this.encode(r, 100);
      r.curve = new Curve([{ q: 1, bytes }, { q: 100, bytes }]);
      r.damages = [{ q: 1, bytes: 0 }, { q: 100, bytes: 0 }];
      r.limitQ = 100;
    } else await this.probe(r);
    this.ready.unshift(r);
    for (const extra of this.ready.splice(this.keep)) free(extra.canvas);
    return r;
  }

  async make(id: string, recipe: Recipe): Promise<Made> {
    const format = await this.choose(id, recipe);
    let r = await this.prepare(id, recipe, format);
    const encode = async (q: number) => {
      const made = await this.encode(r, q);
      r.curve.add(q, made.size);
      return { bytes: made.size, made };
    };
    if (!r.made.has(r.limitQ)) await encode(r.limitQ); // 有一個真的大小，後面才猜得準
    const { aim } = recipe;

    let q = r.limitQ;
    let over = false;
    if (aim.by === 'bytes') {
      if (aim.quick) q = r.curve.guess(aim.max);
      else if (!aim.shrink || r.curve.bytesAt(q) > aim.max) {
        let fit = await fitUnder(aim.max, r.curve, encode);
        const long = Math.max(r.canvas.width, r.canvas.height);
        if (aim.shrink && (!fit || this.damageAt(r, fit.q) > BLURRY)) {
          // 縮一次多半就對了；太小的目標再縮幾次，每次都從現在的大小重算
          for (let round = 0, edge = long; round < 4 && edge > 16 && (!fit || this.damageAt(r, fit.q) > 1.4); round++) {
            edge = edgeFor(aim.max, r.curve.bytesAt(r.limitQ), round ? Math.floor(edge * 0.9) : edge);
            r = await this.prepare(id, { ...recipe, edge }, format);
            await encode(r.limitQ);
            fit = await fitUnder(aim.max, r.curve, encode);
          }
        }
        over = !fit;
        q = fit?.q ?? 1;
      }
    }
    const blob = await this.encode(r, q);
    r.curve.add(q, blob.size);
    const { width: w, height: h } = r.canvas;
    const harm = this.damageAt(r, q);
    const long = Math.max(w, h);
    const better = harm > BLURRY ? edgeFor(blob.size, r.curve.bytesAt(r.limitQ), long) : long;
    return {
      blob, format, q, w, h, over, damage: harm,
      colors: r.format === 'png' && !r.exact && q < 100 ? colorsAt(q) : 0,
      limit: { q: r.limitQ, bytes: Math.round(r.curve.bytesAt(r.limitQ)) },
      floor: Math.round(r.curve.bytesAt(1)),
      ...(better < long * 0.95 && { better }),
      view: await createImageBitmap(blob),
    };
  }
}
