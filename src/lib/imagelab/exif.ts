/** 照片裡偷偷寫了什麼：拍照地點、時間、機型。只讀這幾項，念給使用者聽，不存不傳 */
import { find } from './formats';

export interface Secrets {
  camera?: string;
  /** '2026/3/12 14:02' */
  when?: string;
  gps?: { lat: number; lng: number };
}

/**
 * JPEG、HEIC、PNG、WebP 放的都是同一種 TIFF 結構，差別只在外面包什麼。
 * 與其每種容器都解一次，不如直接找「Exif」這個字，再確認後面真的是 TIFF 檔頭。
 */
export function readSecrets(bytes: Uint8Array): Secrets {
  const head = String.fromCharCode(...bytes.subarray(0, 4));
  if (head === 'II*\0' || head === 'MM\0*') return parse(bytes, 0) ?? {};
  for (const tag of ['Exif', 'eXIf', 'EXIF']) {
    for (let at = find(bytes, tag); at >= 0; at = find(bytes, tag, at + 1)) {
      for (let i = at + 4; i < at + 12; i++) {
        const le = bytes[i] === 0x49 && bytes[i + 1] === 0x49 && bytes[i + 2] === 42;
        const be = bytes[i] === 0x4d && bytes[i + 1] === 0x4d && bytes[i + 3] === 42;
        const found = (le || be) && parse(bytes, i);
        if (found && Object.keys(found).length) return found;
      }
    }
  }
  return {};
}

function parse(bytes: Uint8Array, base: number): Secrets | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset + base, bytes.byteLength - base);
  try {
    const le = view.getUint16(0) === 0x4949;
    const u16 = (o: number) => view.getUint16(o, le);
    const u32 = (o: number) => view.getUint32(o, le);
    const ifd = (at: number) => {
      const tags = new Map<number, { type: number; n: number; at: number }>();
      const count = u16(at);
      if (count > 500) throw new RangeError('不像 EXIF');
      for (let i = 0; i < count; i++) {
        const e = at + 2 + i * 12;
        const type = u16(e + 2);
        const n = u32(e + 4);
        const size = n * ([0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8][type] ?? 1);
        tags.set(u16(e), { type, n, at: size > 4 ? u32(e + 8) : e + 8 });
      }
      return tags;
    };
    const text = (t?: { n: number; at: number }) => {
      if (!t || t.n > 200) return '';
      let s = '';
      for (let i = 0; i < t.n; i++) s += String.fromCharCode(view.getUint8(t.at + i));
      return s.replace(/\0.*$/s, '').trim();
    };
    const ratio = (at: number) => u32(at) / (u32(at + 4) || 1);

    const main = ifd(u32(4));
    const out: Secrets = {};
    const make = text(main.get(0x010f));
    const model = text(main.get(0x0110));
    // 很多機型名稱自己就帶廠牌：「Canon」＋「Canon EOS R6」
    const camera = model.toLowerCase().startsWith(make.toLowerCase().split(' ')[0]) ? model : `${make} ${model}`.trim();
    if (camera) out.camera = camera;

    const sub = main.get(0x8769);
    const taken = text((sub && ifd(u32(sub.at)).get(0x9003)) || main.get(0x0132));
    const d = /^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d)/.exec(taken);
    if (d && +d[1] > 0) out.when = `${+d[1]}/${+d[2]}/${+d[3]} ${d[4]}`;

    const gpsAt = main.get(0x8825);
    if (gpsAt) {
      const gps = ifd(u32(gpsAt.at));
      const deg = (tag: number) => {
        const t = gps.get(tag);
        return t && t.n === 3 ? ratio(t.at) + ratio(t.at + 8) / 60 + ratio(t.at + 16) / 3600 : NaN;
      };
      const lat = deg(2) * (text(gps.get(1)) === 'S' ? -1 : 1);
      const lng = deg(4) * (text(gps.get(3)) === 'W' ? -1 : 1);
      // 關掉定位的相機會留一組 0,0
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) out.gps = { lat, lng };
    }
    return out;
  } catch {
    return null; // 指到檔案外面去了：不是真的 EXIF，或已經壞掉
  }
}
