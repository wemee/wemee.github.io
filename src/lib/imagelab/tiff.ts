/** TIFF：瀏覽器自己不會開，用 UTIF 解。只有 tiff.worker.ts 會載到這個檔 */
import UTIF from 'utif';

export interface Page { data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number; pages: number }

export function decodeTiff(buffer: ArrayBuffer): Page | null {
  const pages = UTIF.decode(buffer).filter((p: any) => p.t256 && p.t257);
  if (!pages.length) return null;
  const page: any = pages[0];
  UTIF.decodeImage(buffer, page);
  const rgba = UTIF.toRGBA8(page);
  const flat = { data: new Uint8ClampedArray(rgba), w: page.width, h: page.height };
  // 沒寫 ExtraSamples 就沒有透明。UTIF 解 CMYK 會把最後一個像素的透明度算成 0，整張被當成去背圖
  if (!page.t338) for (let i = 3; i < flat.data.length; i += 4) flat.data[i] = 255;
  return { ...stand(flat, page.t274?.[0] ?? 1), pages: pages.length };
}

/** 掃描器、相機會把方向另外寫著（和 EXIF 同一套 1～8），要自己轉正 */
export function stand<T extends { data: Uint8ClampedArray; w: number; h: number }>({ data, w, h }: T, orientation: number) {
  const from = new Uint32Array(data.buffer, data.byteOffset, w * h);
  if (orientation < 2 || orientation > 8) return { data: data as Uint8ClampedArray<ArrayBuffer>, w, h };
  const side = orientation > 4;
  const W = side ? h : w, H = side ? w : h;
  const to = new Uint32Array(W * H);
  // 轉正之後的 (x, y) 要去原圖的哪裡拿
  const at = {
    2: (x: number, y: number) => [w - 1 - x, y],
    3: (x: number, y: number) => [w - 1 - x, h - 1 - y],
    4: (x: number, y: number) => [x, h - 1 - y],
    5: (x: number, y: number) => [y, x],
    6: (x: number, y: number) => [y, h - 1 - x],
    7: (x: number, y: number) => [w - 1 - y, h - 1 - x],
    8: (x: number, y: number) => [w - 1 - y, x],
  }[orientation as 2]!;
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      const [sx, sy] = at(x, y);
      to[i] = from[sy * w + sx];
    }
  return { data: new Uint8ClampedArray(to.buffer), w: W, h: H };
}
