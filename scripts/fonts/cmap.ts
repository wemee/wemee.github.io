import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

const CMAP = 0, GLYF = 10, LOCA = 11, CUSTOM_TAG = 63;

/** woff2 檔裡有哪些字：只解 cmap 表，不必為了這個裝字體套件 */
export function charsIn(file: string): Set<string> {
  const b = readFileSync(file);
  let p = 48;
  const varint = () => {
    let v = 0;
    let c: number;
    do {
      c = b[p++]!;
      v = v * 128 + (c & 127);
    } while (c & 128);
    return v;
  };
  let offset = 0;
  let at = -1;
  for (let i = 0; i < b.readUInt16BE(12); i++) {
    const flags = b[p++]!;
    const tag = flags & 63;
    if (tag === CUSTOM_TAG) p += 4;
    let length = varint();
    // glyf、loca 的 3 才是沒轉換過，其他表是 0；轉換過的後面多一個長度
    if (tag === GLYF || tag === LOCA ? flags >> 6 !== 3 : flags >> 6 !== 0) length = varint();
    if (tag === CMAP) at = offset;
    offset += length;
  }
  if (b.toString('latin1', 0, 4) !== 'wOF2' || at < 0) throw new Error(`${file} 不是 woff2`);
  const cmap = brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20))).subarray(at);
  const chars = new Set<string>();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const t = cmap.subarray(cmap.readUInt32BE(8 + i * 8));
    const format = t.readUInt16BE(0);
    if (format === 4) {
      const size = t.readUInt16BE(6);
      for (let k = 0; k < size; k += 2) {
        const last = t.readUInt16BE(14 + k);
        for (let c = t.readUInt16BE(16 + size + k); c <= last && c < 0xffff; c++) chars.add(String.fromCodePoint(c));
      }
    } else if (format === 12) {
      for (let k = 0; k < t.readUInt32BE(12); k++) {
        for (let c = t.readUInt32BE(16 + k * 12); c <= t.readUInt32BE(20 + k * 12); c++) chars.add(String.fromCodePoint(c));
      }
    }
  }
  return chars;
}
