// @vitest-environment node
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { accepts } from '@/components/tools/shared';
import { readSecrets } from './exif';
import { ACCEPT, isAnimated, sniff } from './formats';
import { FULL, croppedSize, dragCrop, fitAspect, flipped, noEdit, outputSize, turned, type Rect } from './geometry';
import { damage } from './look';
import { stand } from './tiff';
import { census, colorsAt, encodePng8, exactPalette, palette, remap, type Pixels } from './png8';
import { Curve, edgeFor, fitUnder, parseSize } from './squeeze';
import { crc32, makeZip, uniqueNames } from './zip';

const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe('認格式', () => {
  it.each([
    ['jpeg', bytes([0xff, 0xd8, 0xff, 0xe0])],
    ['png', bytes([0x89], 'PNG\r\n')],
    ['gif', bytes('GIF89a')],
    ['webp', bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 ')],
    ['bmp', bytes('BM', [0, 0])],
    ['ico', bytes([0, 0, 1, 0, 3, 0])],
    ['tiff', bytes('II', [42, 0])],
    ['tiff', bytes('MM', [0, 42])],
    ['heic', bytes([0, 0, 0, 24], 'ftypheic', [0, 0, 0, 0], 'mif1heic')],
    ['heic', bytes([0, 0, 0, 24], 'ftypmif1', [0, 0, 0, 0], 'mif1heic')],
    ['avif', bytes([0, 0, 0, 24], 'ftypavif', [0, 0, 0, 0], 'avifmif1')],
    ['avif', bytes([0, 0, 0, 24], 'ftypmif1', [0, 0, 0, 0], 'mif1avif')],
    ['svg', bytes('<?xml version="1.0"?>\n<svg xmlns="…">'.replace('…', 'x'))],
    ['unknown', bytes('%PDF-1.7')],
  ])('%s', (kind, head) => expect(sniff(head)).toBe(kind));

  it('檔頭說的才算，副檔名寫錯沒關係', () => expect(sniff(bytes([0xff, 0xd8, 0xff]), 'a.heic', 'image/heic')).toBe('jpeg'));

  it('舊版吃的格式一個都沒少，HEIC、TIFF 的 type 是空字串也收', () => {
    for (const ext of ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp', 'ico', 'heic', 'HEIF', 'tif', 'TIFF', 'svg'])
      expect(accepts({ name: `a.${ext}`, type: '' }, ACCEPT), ext).toBe(true);
    expect(accepts({ name: 'a.pdf', type: 'application/pdf' }, ACCEPT)).toBe(false);
  });

  it('會動的 GIF 認得出來', () => {
    const frame = [0x21, 0xf9, 4, 0, 0, 0, 0, 0, 0x2c];
    expect(isAnimated('gif', bytes('GIF89a', frame))).toBe(false);
    expect(isAnimated('gif', bytes('GIF89a', frame, frame))).toBe(true);
  });
});

/** 組一段小端序的 EXIF：機型、拍攝時間、GPS */
function exif(lat = [25, 2, 2], ref = 'N') {
  const out: number[] = [];
  const u16 = (n: number) => out.push(n & 255, n >> 8);
  const u32 = (n: number) => out.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255);
  const entry = (tag: number, type: number, n: number, value: number) => (u16(tag), u16(type), u32(n), u32(value));
  const text = (s: string, size: number) => out.push(...[...s.padEnd(size, '\0')].map((c) => c.charCodeAt(0)));
  text('II', 2); u16(42); u32(8);
  u16(4); entry(0x010f, 2, 6, 100); entry(0x0110, 2, 14, 110); entry(0x8769, 4, 1, 130); entry(0x8825, 4, 1, 180); u32(0);
  while (out.length < 100) out.push(0);
  text('Apple', 10); text('iPhone 15 Pro', 20);
  u16(1); entry(0x9003, 2, 20, 150); u32(0);
  while (out.length < 150) out.push(0);
  text('2026:03:12 14:02:33', 30);
  u16(4); entry(1, 2, 2, ref.charCodeAt(0)); entry(2, 5, 3, 240); entry(3, 2, 2, 'E'.charCodeAt(0)); entry(4, 5, 3, 264); u32(0);
  while (out.length < 240) out.push(0);
  for (const d of [...lat, 121, 33, 54]) (u32(d), u32(1));
  return out;
}

describe('照片裡寫了什麼', () => {
  it('機型、時間、地點', () => {
    const s = readSecrets(bytes([0xff, 0xd8, 0xff, 0xe1, 0, 0], 'Exif\0\0', exif()));
    expect(s.camera).toBe('Apple iPhone 15 Pro');
    expect(s.when).toBe('2026/3/12 14:02');
    expect(s.gps!.lat).toBeCloseTo(25 + 2 / 60 + 2 / 3600, 6);
    expect(s.gps!.lng).toBeCloseTo(121.565, 3);
  });
  it('南緯是負的', () => expect(readSecrets(bytes('Exif\0\0', exif([33, 51, 0], 'S'))).gps!.lat).toBeCloseTo(-33.85, 5));
  it('PNG、WebP 的寫法也找得到', () => {
    expect(readSecrets(bytes([0x89], 'PNG', 'eXIf', exif())).when).toBe('2026/3/12 14:02');
    expect(readSecrets(bytes('RIFFxxxxWEBP', 'EXIF', [9, 0, 0, 0], exif())).when).toBe('2026/3/12 14:02');
  });
  it('沒有、或是壞掉的，都不會炸', () => {
    expect(readSecrets(bytes('GIF89a'))).toEqual({});
    expect(readSecrets(bytes('Exif\0\0II', [42, 0, 255, 255, 255, 127]))).toEqual({});
  });
});

describe('裁、轉、縮', () => {
  const src = { w: 4000, h: 3000 };
  const near = (a: Rect, b: Rect) => (['x', 'y', 'w', 'h'] as const).forEach((k) => expect(a[k], k).toBeCloseTo(b[k], 9));

  it('轉四次、翻兩次都回到原樣，框跟著內容走', () => {
    const e = { ...noEdit(), crop: { x: 0.1, y: 0.2, w: 0.3, h: 0.5 } };
    const once = turned(e);
    near(once.crop, { x: 0.3, y: 0.1, w: 0.5, h: 0.3 }); // 左上的東西順時針轉到右上
    expect(croppedSize(src, once)).toEqual({ w: 1500, h: 1200 });
    const four = turned(turned(turned(once)));
    expect(four.turns).toBe(0);
    near(four.crop, e.crop);
    const twice = flipped(flipped(once));
    expect(twice).toMatchObject({ turns: 1, flip: false });
    near(twice.crop, once.crop);
  });

  it('翻面永遠是「看到的樣子左右對調」，轉過也一樣', () => {
    // 先翻再轉的矩陣，和使用者看到的「先轉、再左右對調」要相同
    const turn = (n: number) => [[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0]][n]; // [a b c d]，x'=ax+cy
    const mul = ([a, b, c, d]: number[], [e, f, g, h]: number[]) => [a * e + c * f, b * e + d * f, a * g + c * h, b * g + d * h];
    const matrix = (e: { turns: number; flip: boolean }) => mul(turn(e.turns), e.flip ? [-1, 0, 0, 1] : [1, 0, 0, 1]).map((n) => n + 0);
    for (const turns of [0, 1, 2, 3] as const)
      for (const flip of [false, true]) {
        const e = { turns, flip, crop: FULL };
        expect(matrix(flipped(e))).toEqual(mul([-1, 0, 0, 1], matrix(e)).map((n) => n + 0));
      }
  });

  it('只縮不放大，比例不變', () => {
    expect(outputSize(src, 1600)).toEqual({ w: 1600, h: 1200 });
    expect(outputSize({ w: 3000, h: 4000 }, 1600)).toEqual({ w: 1200, h: 1600 });
    expect(outputSize(src, 9000)).toEqual(src);
    expect(outputSize(src, null)).toEqual(src);
    expect(outputSize({ w: 5000, h: 3 }, 100)).toEqual({ w: 100, h: 1 });
  });

  it('怎麼拖都不會跑出照片、不會變負的，鎖比例就真的鎖住', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let n = 0; n < 4000; n++) {
      const w = 0.05 + rnd() * 0.9, h = 0.05 + rnd() * 0.9;
      const aspect = [null, 1, 16 / 9, 3 / 4][n % 4];
      const lock = aspect && (aspect * src.h) / src.w;
      let c: Rect = { x: rnd() * (1 - w), y: rnd() * (1 - h), w, h };
      if (aspect) c = fitAspect(c, aspect, src);
      const hx = Math.floor(rnd() * 3) - 1, hy = Math.floor(rnd() * 3) - 1;
      c = dragCrop(c, hx, hy, rnd() * 3 - 1.5, rnd() * 3 - 1.5, lock);
      const inside = Math.min(c.x, c.y) > -1e-9 && Math.max(c.x + c.w, c.y + c.h) < 1 + 1e-9;
      const locked = !aspect || Math.abs((c.w * src.w) / (c.h * src.h) - aspect) < 1e-6;
      // 每一步都呼叫 expect 會慢好幾秒，所以壞了才報
      if (!inside || !locked || Math.min(c.w, c.h) <= 0.001) expect.fail(`第 ${n} 次拖壞了：${JSON.stringify({ c, hx, hy, aspect })}`);
    }
  });
});

/** 假的編碼器：真實 JPEG 的大小大約是這個形狀 */
const fake = (full: number) => (q: number) => Math.round(full * (0.035 + 0.12 * (q / 100) + 0.9 * (q / 100) ** 7));
const shape = (size: (q: number) => number, k: number) => [1, 4, 8, 14, 20, 28, 36, 45, 55, 65, 75, 85, 93, 100].map((q) => ({ q, bytes: size(q) * k }));

describe('壓到幾 KB 以下', () => {
  it('不超過目標，而且是做得到的裡面最好的那一格附近，八次以內', async () => {
    const size = fake(5e6);
    let most = 0;
    for (let target = 2e5; target < 4.5e6; target += 37e3) {
      // 小樣的曲線和真的差了 0.7～1.3 倍，而且歪一點
      const curve = new Curve(shape((q) => size(q) * (1 + 0.3 * Math.sin(q / 17)), 1 / 50));
      const fit = (await fitUnder(target, curve, async (q) => ({ bytes: size(q), made: q })))!;
      expect(fit.bytes).toBeLessThanOrEqual(target);
      expect(fit.q === 100 || size(fit.q + 1) > target || fit.bytes >= target * 0.97, `${target} → q${fit.q}`).toBe(true);
      most = Math.max(most, fit.tries);
    }
    expect(most).toBeLessThanOrEqual(8);
  });
  it('第二次夾同一張，平均兩次以內就到', async () => {
    const size = fake(5e6);
    const curve = new Curve(shape(size, 1 / 40));
    let tries = 0, n = 0;
    for (let target = 4e6; target > 2.5e5; target *= 0.9) {
      tries += (await fitUnder(target, curve, async (q) => ({ bytes: size(q), made: q })))!.tries;
      n++;
    }
    expect(tries / n).toBeLessThan(2.6);
  });
  it('壓到底還是太大就說做不到', async () => {
    const size = fake(5e6);
    expect(await fitUnder(1e5, new Curve(shape(size, 1)), async (q) => ({ bytes: size(q), made: q }))).toBeNull();
  });
  it('縮尺寸的建議一定比現在小，而且是好記的數字', () => {
    expect(edgeFor(1e5, 8e5, 4000)).toBe(1400);
    expect(edgeFor(5e5, 8e5, 4000)).toBe(3100);
    expect(edgeFor(9e5, 8e5, 4000)).toBe(4000);
  });
  it.each([['500', 5e5], ['500 KB', 5e5], ['1.5MB', 1.5e6], ['1.5', 1.5e6], ['２００', 2e5], ['1,200', 1.2e6], ['0', null], ['abc', null], ['', null]])('看得懂「%s」', (text, n) =>
    expect(parseSize(text)).toBe(n));
});

/** 假照片：漸層的天空加上有紋理的地面 */
function photo(w = 128, h = 128): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const t = y > h / 2 ? Math.sin(x * 1.3) * Math.cos(y * 2.1) * 40 : 0;
      data.set([90 + y * 0.5 + t, 140 + y * 0.4 + t, 200 - y * 0.3 + t, 255], i);
    }
  return { data, width: w, height: h };
}
const blocks = (p: Pixels, size: number, level: number): Pixels => {
  const data = p.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % p.width, y = Math.floor(i / 4 / p.width);
    const at = (Math.floor(y / size) * size * p.width + Math.floor(x / size) * size) * 4;
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(p.data[at + c] / level) * level;
  }
  return { ...p, data };
};

describe('看不看得出差別', () => {
  const p = photo();
  it('一模一樣是 0', () => expect(damage(p, p)).toBe(0));
  it('差一階看不出來', () => {
    const q = { ...p, data: p.data.map((v, i) => (i % 4 === 3 ? v : v + ((i >> 2) % 2))) };
    expect(damage(p, q as Pixels)).toBeLessThan(1);
  });
  it('馬賽克一定抓得到，越粗分數越高', () => {
    expect(damage(p, blocks(p, 8, 1))).toBeGreaterThan(1.6);
    expect(damage(p, blocks(p, 8, 32))).toBeGreaterThan(damage(p, blocks(p, 8, 1)));
  });
  it('只有天空裂成色階（紋理沒動）也抓得到', () => {
    const sky = { ...p, data: p.data.map((v, i) => (i % 4 !== 3 && i < p.data.length / 2 ? Math.round(v / 16) * 16 : v)) };
    expect(damage(p, sky as Pixels)).toBeGreaterThan(1);
  });
  it('大片白底上一小行字糊了也抓得到，不會被白底平均掉', () => {
    const w = 512, h = 512, data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 40; y < 56; y++) for (let x = 40; x < 200; x++) if ((x >> 1) % 3 === 0 || y % 7 === 0) data.fill(30, (y * w + x) * 4, (y * w + x) * 4 + 3);
    const page = { data, width: w, height: h };
    expect(damage(page, blocks(page, 4, 1))).toBeGreaterThan(2);
  });
});

/** 自己解一次索引色 PNG，不靠寫它的那份程式 */
async function decodePng(blob: Blob): Promise<Pixels> {
  const b = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(b.buffer);
  const chunks: Record<string, Uint8Array> = {};
  for (let at = 8; at < b.length; ) {
    const n = v.getUint32(at);
    const type = String.fromCharCode(...b.subarray(at + 4, at + 8));
    expect(v.getUint32(at + 8 + n), `${type} 的 CRC`).toBe(crc32(b.subarray(at + 4, at + 8 + n)));
    chunks[type] = b.subarray(at + 8, at + 8 + n);
    at += 12 + n;
  }
  const head = new DataView(chunks.IHDR.buffer, chunks.IHDR.byteOffset);
  const width = head.getUint32(0), height = head.getUint32(4), depth = head.getUint8(8);
  const raw = inflateSync(chunks.IDAT);
  const line = Math.ceil((width * depth) / 8) + 1;
  expect(raw.length).toBe(line * height);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i += 4) {
      const p = (raw[y * line + 1 + ((x * depth) >> 3)] >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
      data.set([...chunks.PLTE.subarray(p * 3, p * 3 + 3), chunks.tRNS?.[p] ?? 255], i);
    }
  return { data, width, height };
}

describe('減色 PNG', () => {
  it('夾子越緊顏色越少', () => {
    expect([1, 50, 99].map(colorsAt)).toEqual([2, 23, 256]);
  });
  it('顏色本來就少的圖存出來一個像素都不差（1、2、4、8 位元都試）', async () => {
    for (const n of [2, 4, 11, 200]) {
      const w = 37, h = 23; // 故意不是 8 的倍數
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) data.set([(i % n) * 1.27, 255 - (i % n), 40, i % n === 1 ? 128 : 255], i * 4);
      const px = { data, width: w, height: h };
      expect(exactPalette(px)!.length).toBe(n);
      const back = await decodePng(await encodePng8(px, 256));
      expect([back.width, back.height]).toEqual([w, h]);
      expect(Buffer.from(back.data).equals(Buffer.from(data))).toBe(true);
    }
  });
  it('256 色的照片還是像原圖，2 色就不像了；檔案跟著變小', async () => {
    const p = photo(160, 160);
    const [fine, rough] = [await encodePng8(p, 256), await encodePng8(p, 2)];
    expect(rough.size).toBeLessThan(fine.size / 4);
    const rms = (q: Pixels) => Math.sqrt(q.data.reduce((s, v, i) => s + (v - p.data[i]) ** 2, 0) / q.data.length);
    expect(rms(await decodePng(fine))).toBeLessThan(4);
    expect(rms(await decodePng(rough))).toBeGreaterThan(12);
  });
  it('全透明的地方還是全透明', () => {
    const p = photo(64, 64);
    for (let i = 3; i < p.data.length / 2; i += 4) p.data[i] = 0;
    const pal = palette(census(p), 16);
    const index = remap(p, pal);
    expect(pal[index[5] * 4 + 3]).toBe(0);
    expect(pal[index[index.length - 5] * 4 + 3]).toBe(255);
  });
});

describe('TIFF 的方向', () => {
  // 2×3 的圖，每個像素編號；答案照 TIFF 規格的定義列出來（第一列、第一欄在哪一邊）
  const rgba = (list: number[]) => new Uint8ClampedArray(new Uint32Array(list).buffer);
  const flat = { data: rgba([1, 2, 3, 4, 5, 6]), w: 2, h: 3 };
  const answers: Record<number, [number, number[]]> = {
    1: [2, [1, 2, 3, 4, 5, 6]],
    2: [2, [2, 1, 4, 3, 6, 5]],
    3: [2, [6, 5, 4, 3, 2, 1]],
    4: [2, [5, 6, 3, 4, 1, 2]],
    5: [3, [1, 3, 5, 2, 4, 6]],
    6: [3, [5, 3, 1, 6, 4, 2]],
    7: [3, [6, 4, 2, 5, 3, 1]],
    8: [3, [2, 4, 6, 1, 3, 5]],
  };
  it('八種都轉得正', () => {
    for (const [o, [w, list]] of Object.entries(answers)) {
      const out = stand(flat, +o);
      expect([out.w, [...new Uint32Array(out.data.buffer)]]).toEqual([w, list]);
    }
  });
});

describe('裝箱', () => {
  it('CRC 是標準的那一種', () => expect(crc32(bytes('123456789'))).toBe(0xcbf43926));
  it('同名的分得開', () => expect(uniqueNames(['a.jpg', 'A.jpg', 'a.jpg', 'b'])).toEqual(['a.jpg', 'A (2).jpg', 'a (3).jpg', 'b']));
  it('目錄對得上每個檔案的位置，中文檔名有標 UTF-8', async () => {
    const files = [{ name: '湖.jpg', blob: new Blob(['hello']) }, { name: 'b.png', blob: new Blob([new Uint8Array(3000)]) }];
    const b = new Uint8Array(await (await makeZip(files, new Date(2026, 11, 24, 3, 4, 6))).arrayBuffer());
    const v = new DataView(b.buffer);
    const end = b.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    let at = v.getUint32(end + 16, true);
    expect(at + v.getUint32(end + 12, true)).toBe(end);
    for (const f of files) {
      expect(v.getUint32(at, true)).toBe(0x02014b50);
      expect(v.getUint16(at + 8, true) & 0x800).toBeTruthy();
      const n = v.getUint16(at + 28, true);
      expect(new TextDecoder().decode(b.subarray(at + 46, at + 46 + n))).toBe(f.name);
      const local = v.getUint32(at + 42, true);
      expect(v.getUint32(local, true)).toBe(0x04034b50);
      const body = b.subarray(local + 30 + n, local + 30 + n + f.blob.size);
      expect(crc32(body)).toBe(v.getUint32(local + 14, true));
      expect(body).toEqual(new Uint8Array(await f.blob.arrayBuffer()));
      at += 46 + n;
    }
  });
});
