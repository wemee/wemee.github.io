/**
 * TIFF：瀏覽器自己不會開。只有 tiff.worker.ts 會載到這個檔。
 *
 * 解壓縮交給 UTIF，但一塊一塊餵它，「位元組怎麼變成顏色」也自己來：整份丟給它的話，
 * 遇到分層存的、切成磚加差分的、存成 RGB 的 JPEG，它不會說不會，而是照樣交出一張顏色錯的圖。
 * 沒把握的存法就丟 Unsupported，寧可不開也不要給壞圖。
 */
import UTIF from 'utif';
// UTIF 自己找 pako 的方法是看有沒有 require，打包成 module worker 就找不到了
import pako from 'pako';

export interface Page { data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number; pages: number }
export class Unsupported extends Error {}

/** TIFF 的標籤，名字照規格 */
const T = {
  thumb: 254, w: 256, h: 257, bits: 258, zip: 259, photo: 262, fill: 266, offs: 273, turn: 274, samples: 277, rows: 278, counts: 279,
  planar: 284, predictor: 317, map: 320, tileW: 322, tileH: 323, tileOffs: 324, tileCounts: 325, extra: 338, sampleFormat: 339, jpegTables: 347,
};
type Tags = Record<string, any> & { width: number; height: number; data?: Uint8Array };

const JPEG = 7, OLD_JPEG = 6;
const CAN = [1, 3, 4, 5, OLD_JPEG, JPEG, 8, 32946, 32773]; // 不壓、傳真 G3／G4、LZW、JPEG、ZIP（新舊兩個編號）、PackBits
const PALETTE = 3, CMYK = 5, YCC = 6;

export function decodeTiff(buffer: ArrayBuffer): Page | null {
  const all = (UTIF.decode(buffer) as Tags[]).filter((p) => p.t256 && p.t257);
  // 附的縮圖不算一頁
  const real = all.filter((p) => !((p[`t${T.thumb}`]?.[0] ?? 0) & 1));
  const pages = real.length ? real : all;
  if (!pages.length) return null;
  const tags = pages[0];
  return { ...stand(paint(buffer, tags), tags[`t${T.turn}`]?.[0] ?? 1), pages: pages.length };
}

function paint(buffer: ArrayBuffer, tags: Tags) {
  const list = (n: number): number[] | undefined => tags[`t${n}`];
  const one = (n: number, fallback: number) => list(n)?.[0] ?? fallback;
  const w = one(T.w, 0), h = one(T.h, 0);
  const bits = one(T.bits, 1), zip = one(T.zip, 1);
  const samples = one(T.samples, 1);
  let photo = one(T.photo, 1);
  const planar = one(T.planar, 1) === 2 && samples > 1;

  if (!CAN.includes(zip)) throw new Unsupported('壓縮方式');
  if (list(T.sampleFormat)?.some((f) => f !== 1 && f !== 4)) throw new Unsupported('浮點數的顏色');
  if (![1, 2, 4, 8, 16].includes(bits) || list(T.bits)?.some((b) => b !== bits)) throw new Unsupported('每個顏色的位元數');
  if (photo === YCC && (planar || (zip !== JPEG && zip !== OLD_JPEG))) throw new Unsupported('YCbCr 的存法');
  const colors = { 0: 1, 1: 1, 2: 3, [PALETTE]: 1, [CMYK]: 4, [YCC]: 3 }[photo];
  if (!colors || samples < colors || (photo === PALETTE && bits > 8)) throw new Unsupported('顏色的存法');

  const step = planar ? 1 : samples;
  const bytesOf = (width: number) => Math.ceil((width * step * bits) / 8);
  const stride = bytesOf(w);
  let planes: Uint8Array[];
  if (zip === OLD_JPEG) {
    // 舊式 JPEG 的表散在整個檔案裡，只能整份交給它
    readJpegAs(photo === YCC);
    UTIF.decodeImage(buffer, tags);
    planes = [tags.data!];
  } else {
    planes = Array.from({ length: planar ? samples : 1 }, () => new Uint8Array(stride * h));
    const tiled = !!list(T.tileW);
    // 只有一條時，有些軟體把「一條幾列」寫成 42 億
    const cw = tiled ? one(T.tileW, w) : w, ch = tiled ? one(T.tileH, h) : Math.min(one(T.rows, h), h);
    const across = Math.ceil(w / cw), down = Math.ceil(h / ch);
    const offs = list(T.offs) ?? list(T.tileOffs) ?? [], counts = list(T.counts) ?? list(T.tileCounts);
    if (offs.length < across * down * planes.length) throw new Error('少了幾塊');
    planes.forEach((plane, p) => {
      for (let y = 0; y < down; y++)
        for (let x = 0; x < across; x++) {
          const i = p * across * down + y * across + x;
          const rows = tiled ? ch : Math.min(ch, h - y * ch);
          const line = bytesOf(cw);
          const chunk = unpack(new Uint8Array(buffer, offs[i], Math.min(counts?.[i] ?? line * rows, buffer.byteLength - offs[i])), cw, rows);
          const left = x * line; // 磚的寬一定是 16 的倍數，所以左邊緣一定切在整個位元組上
          for (let r = 0; r < rows && y * ch + r < h; r++) plane.set(chunk.subarray(r * line, r * line + Math.min(line, stride - left)), (y * ch + r) * stride + left);
        }
    });
  }
  if (photo === YCC) photo = 2; // JPEG 解開時已經換成 RGB 了

  /** 解開一塊，差分和位元組順序都還原好（16 位元的一律變成小端序） */
  function unpack(bytes: Uint8Array, cw: number, rows: number): Uint8Array {
    const need = bytesOf(cw) * rows;
    const fax = zip === 3 || zip === 4;
    if (one(T.fill, 1) === 2 && !fax) bytes = bytes.map((b) => (((b * 0x0802) & 0x22110) | ((b * 0x8020) & 0x88440)) * 0x10101 >> 16); // 位元左右倒過來
    let inside = zip;
    if (zip === 8 || zip === 32946) {
      const raw = pako.inflate(bytes);
      if (!raw || raw.length < need) throw new Error('ZIP 解不完');
      bytes = raw;
      inside = 1;
    }
    // 包成一份只有一塊的小 TIFF 給它：開頭兩個字決定大小端。
    // 壓完剛好和沒壓一樣長的話，它會以為沒壓過，所以補一個位元組
    const file = new Uint8Array(2 + bytes.length + (inside !== 1 && bytes.length === need ? 1 : 0));
    file.set(new Uint8Array(buffer, 0, 2));
    file.set(bytes, 2);
    const tiny: Tags = {
      width: cw, height: rows,
      t256: [cw], t257: [rows], t258: Array(step).fill(bits), t259: [inside], t262: [photo], t266: list(T.fill), t273: [2], t277: [step],
      t278: [rows], t279: [file.length - 2], t317: inside === 5 || zip !== inside ? list(T.predictor) : undefined, t347: list(T.jpegTables),
    };
    if (zip === JPEG) readJpegAs(photo === YCC);
    UTIF.decodeImage(file.buffer, tiny);
    return tiny.data!;
  }

  const extra = list(T.extra)?.findIndex((e) => e === 1 || e === 2) ?? -1;
  const alpha = extra >= 0 && colors + extra < samples ? colors + extra : -1; // 沒寫 ExtraSamples 的第四個顏色不是透明度
  const soaked = alpha >= 0 && list(T.extra)![extra] === 1; // 顏色已經先乘過透明度
  const map = list(T.map) ?? [], third = map.length / 3;
  const deep = map.some((v) => v > 255) ? 257 : 1;
  const most = 2 ** Math.min(bits, 8) - 1;
  const data = new Uint8ClampedArray(w * h * 4);
  const line = new Uint8Array(w * samples);
  for (let y = 0, o = 0; y < h; y++) {
    planes.forEach((plane, p) => {
      const from = y * stride;
      for (let i = 0; i < w * step; i++) {
        const bit = i * bits;
        const v = bits === 8 ? plane[from + i] : bits === 16 ? plane[from + 2 * i + 1] : (plane[from + (bit >> 3)] >> (8 - bits - (bit & 7))) & most;
        line[planar ? i * samples + p : i] = photo === PALETTE ? v : (v * 255) / most;
      }
    });
    for (let x = 0, i = 0; x < w; x++, i += samples, o += 4) {
      const a = alpha < 0 ? 255 : line[i + alpha];
      const v = line[i];
      let r = v, g = v, b = v;
      if (photo === 0) r = g = b = 255 - v;
      else if (photo === 2) {
        g = line[i + 1];
        b = line[i + 2];
      } else if (photo === PALETTE) {
        r = map[v] / deep;
        g = map[third + v] / deep;
        b = map[2 * third + v] / deep;
      } else if (photo === CMYK) {
        const k = 1 - line[i + 3] / 255;
        r = (255 - v) * k;
        g = (255 - line[i + 1]) * k;
        b = (255 - line[i + 2]) * k;
      }
      const un = soaked && a ? 255 / a : 1;
      data[o] = r * un;
      data[o + 1] = g * un;
      data[o + 2] = b * un;
      data[o + 3] = a;
    }
  }
  return { data, w, h };
}

type JpegDecoder = new () => { parse(bytes: Uint8Array, options?: object): void };
/** 解 JPEG 的那一塊可以換掉：它每次都從這裡拿 */
const swap = UTIF as unknown as { JpegDecoder: JpegDecoder };
const PlainJpeg = swap.JpegDecoder;
/**
 * 三個顏色的 JPEG，UTIF 一律當成 YCbCr；TIFF 裡面存的到底是什麼，要看外面的標籤（照片軟體常常直接存 RGB）。
 * JPEG 自己有個 Adobe 標記可以寫「要不要換算」，所以替它補上一個，原本有的蓋掉。
 */
function readJpegAs(ycc: boolean) {
  const mark = [0xff, 0xee, 0, 14, 0x41, 0x64, 0x6f, 0x62, 0x65, 0, 100, 0, 0, 0, 0, ycc ? 1 : 0];
  swap.JpegDecoder = function () {
    const decoder = new PlainJpeg();
    const parse = decoder.parse;
    decoder.parse = (bytes, options) => {
      for (let at = 2; bytes[at] === 0xff && bytes[at + 1] !== 0xda; at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3])) if (bytes[at + 1] === 0xee) bytes[at + 4] = 0;
      const marked = new Uint8Array(bytes.length + mark.length);
      marked.set(bytes.subarray(0, 2));
      marked.set(mark, 2);
      marked.set(bytes.subarray(2), 2 + mark.length);
      parse.call(decoder, marked, options);
    };
    return decoder;
  } as unknown as JpegDecoder;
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
