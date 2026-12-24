/** 柱子的照片。太大，不放 localStorage；縮過才存，只存在這台裝置 */
const DB = 'wemee-parking';
const STORE = 'photos';
const LONGEST = 1600;

let opening: Promise<IDBDatabase> | undefined;
const open = () =>
  (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => { opening = undefined; throw error; }));

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction(STORE, mode);
  const request = work(tx.objectStore(STORE));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

/** 存 ArrayBuffer 不存 Blob：Safari 無痕視窗放不進 Blob */
export async function putPhoto(id: string, photo: Blob) {
  const data = await photo.arrayBuffer();
  await run('readwrite', (s) => s.put({ type: photo.type, data }, id));
}
export async function getPhoto(id: string): Promise<Blob | null> {
  const found = await run<{ type: string; data: ArrayBuffer } | undefined>('readonly', (s) => s.get(id));
  return found ? new Blob([found.data], { type: found.type }) : null;
}
export const dropPhoto = (id: string) => run('readwrite', (s) => s.delete(id));
export const photoIds = () => run<IDBValidKey[]>('readonly', (s) => s.getAllKeys());

export async function shrink(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    // 用 <img> 不用 createImageBitmap：舊 Safari 的 createImageBitmap 不理 EXIF 方向
    const image = new Image();
    image.src = url;
    await image.decode();
    const k = Math.min(1, LONGEST / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * k);
    canvas.height = Math.round(image.naturalHeight * k);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('照片轉不出來'))), 'image/jpeg', 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}
