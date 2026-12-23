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

export function createEngine(limits: { pixels: number; keep: number }): Engine {
  const call = typeof OffscreenCanvas === 'undefined' || !OffscreenCanvas.prototype.convertToBlob ? direct(limits) : remote(limits);
  return {
    async open(id, file) {
      const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
      const drawn = sniff(head, file.name, file.type) === 'svg' ? await drawSvg(file) : undefined;
      return call('open', [id, file, file.name, drawn], drawn ? [drawn] : []);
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
