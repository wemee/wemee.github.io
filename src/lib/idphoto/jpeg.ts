/**
 * canvas 輸出的 JPEG 不會寫 DPI，有些相片機就會自己決定要印多大。
 * 這裡把 JFIF 檔頭的密度補成真正的數字；像素完全不動。
 */
export function setJpegDpi(jpeg: Uint8Array, dpi: number): Uint8Array {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('不是 JPEG');
  const density = [(dpi >> 8) & 255, dpi & 255];
  const isJfif = jpeg[2] === 0xff && jpeg[3] === 0xe0 && String.fromCharCode(...jpeg.slice(6, 10)) === 'JFIF';
  if (isJfif) {
    const out = jpeg.slice();
    out.set([1, ...density, ...density], 13); // 1＝每英吋
    return out;
  }
  const app0 = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, ...density, ...density, 0, 0];
  const out = new Uint8Array(jpeg.length + app0.length);
  out.set(jpeg.subarray(0, 2));
  out.set(app0, 2);
  out.set(jpeg.subarray(2), 2 + app0.length);
  return out;
}

/** 讀回來檢查用 */
export function readJpegInfo(jpeg: Uint8Array): { w: number; h: number; dpi: number | null } {
  let dpi: number | null = null;
  for (let i = 2; i < jpeg.length; ) {
    const marker = jpeg[i + 1];
    const size = (jpeg[i + 2] << 8) | jpeg[i + 3];
    if (marker === 0xe0 && jpeg[i + 11] === 1) dpi = (jpeg[i + 12] << 8) | jpeg[i + 13];
    if (marker >= 0xc0 && marker <= 0xc3) return { h: (jpeg[i + 5] << 8) | jpeg[i + 6], w: (jpeg[i + 7] << 8) | jpeg[i + 8], dpi };
    i += 2 + size;
  }
  throw new Error('讀不到尺寸');
}
