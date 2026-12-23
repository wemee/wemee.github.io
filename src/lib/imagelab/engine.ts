/** 頁面和機房之間的電話。大圖解碼、壓縮都在 worker，拉夾子時畫面才不會卡 */
import { canSave, Core, Sorry, type Made, type Opened, type Recipe } from './core';
import { sniff, type Format } from './formats';
import type { Edit } from './geometry';

export interface Engine {
  open(id: string, file: File): Promise<Opened>;
  view(id: string, edit: Edit, whole?: boolean): Promise<ImageBitmap>;
  make(id: string, recipe: Recipe): Promise<Made>;
  has(id: string): Promise<boolean>;
  drop(id: string): Promise<void>;
  canSave(format: Format): Promise<boolean>;
}

/** SVG 是一份網頁，只有頁面自己會畫；沒寫大小的當成 1600 px */
async function drawSvg(file: File): Promise<ImageBitmap> {
  const url = URL.createObjectURL(new Blob([file], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 300, h = img.naturalHeight || 150;
    // 向量圖放多大都清楚，圖示通常寫 24×24，照原尺寸存出來沒辦法用
    const k = Math.max(1, 1600 / Math.max(w, h));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await createImageBitmap(canvas);
  } catch {
    throw new Sorry('這個 SVG 畫不出來，檔案可能壞了');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 解碼器都是用到才載：HEIC 的有 3 MB */
async function drawHeic(file: File): Promise<ImageBitmap> {
  const native = await createImageBitmap(file).catch(() => null); // Safari 自己會開
  if (native) return native;
  const { heicTo } = await import('heic-to').catch(() => {
    throw new Sorry('HEIC 的解碼器載不下來，檢查一下網路再試一次');
  });
  return heicTo({ blob: file, type: 'bitmap' }).catch(() => {
    throw new Sorry('這張 HEIC 打不開，檔案可能壞了');
  });
}

async function drawTiff(file: File): Promise<{ drawn: ImageBitmap; pages: number }> {
  const worker = new Worker(new URL('./tiff.worker.ts', import.meta.url), { type: 'module' });
  try {
    const buffer = await file.arrayBuffer();
    return await new Promise((ok, no) => {
      worker.onmessage = ({ data }) => (data.error ? no(new Sorry(data.error)) : ok(data));
      worker.onerror = () => no(new Sorry('TIFF 的解碼器載不下來，檢查一下網路再試一次'));
      worker.postMessage(buffer, [buffer]);
    });
  } finally {
    worker.terminate(); // 掃描檔解開有上百 MB，用完整個還回去
  }
}

export function createEngine(limits: { pixels: number; keep: number }): Engine {
  const call = typeof OffscreenCanvas === 'undefined' || !OffscreenCanvas.prototype.convertToBlob ? direct(limits) : remote(limits);
  return {
    async open(id, file) {
      const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
      const kind = sniff(head, file.name, file.type);
      const { drawn, pages } =
        kind === 'tiff' ? await drawTiff(file)
        : { drawn: kind === 'svg' ? await drawSvg(file) : kind === 'heic' ? await drawHeic(file) : undefined, pages: 1 };
      return call('open', [id, file, file.name, drawn, pages], drawn ? [drawn] : []);
    },
    view: (...args) => call('view', args),
    make: (...args) => call('make', args),
    has: (id) => call('has', [id]),
    drop: (id) => call('drop', [id]),
    canSave: (format) => call('canSave', [format]),
  };
}

type Call = (op: string, args: unknown[], transfer?: Transferable[]) => Promise<any>;

function remote(limits: { pixels: number; keep: number }): Call {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  let n = 0;
  worker.onmessage = ({ data }) => {
    const w = waiting.get(data.n);
    waiting.delete(data.n);
    if (data.error) w?.no(new (data.sorry ? Sorry : Error)(data.error));
    else w?.ok(data.out);
  };
  worker.postMessage({ op: 'start', args: [limits.pixels, limits.keep] });
  return (op, args, transfer = []) =>
    new Promise((ok, no) => {
      waiting.set(++n, { ok, no });
      worker.postMessage({ n, op, args }, transfer);
    });
}

function direct(limits: { pixels: number; keep: number }): Call {
  const core = new Core(limits.pixels, limits.keep);
  let last: Promise<unknown> = Promise.resolve();
  return (op, args) => {
    const job = last.then(() => (op === 'canSave' ? canSave(args[0] as Format) : (core as any)[op](...args)));
    last = job.catch(() => {});
    return job;
  };
}
