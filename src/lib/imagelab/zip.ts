/** 把做好的圖裝成一箱 .zip。圖片本來就壓過了，再壓也不會變小，所以只裝不壓（store） */

let table: Uint32Array | undefined;
export function crc32(data: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 同名的加上 (2)：很多人的照片都叫 image.jpg */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const [, base, ext = ''] = /^(.*?)(\.[^.]+)?$/.exec(name)!;
    let out = name;
    for (let n = 2; used.has(out.toLowerCase()); n++) out = `${base} (${n})${ext}`;
    used.add(out.toLowerCase());
    return out;
  });
}

export async function makeZip(files: { name: string; blob: Blob }[], now = new Date()): Promise<Blob> {
  const names = uniqueNames(files.map((f) => f.name)).map((n) => new TextEncoder().encode(n));
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts: BlobPart[] = [];
  const index: BlobPart[] = [];
  let at = 0;
  let indexSize = 0;

  for (const [i, { blob }] of files.entries()) {
    const name = names[i];
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    // 本地檔頭與目錄的中段一模一樣：版本、UTF-8 檔名旗標、不壓縮、時間、日期、CRC、大小、檔名長度
    const mid = new DataView(new ArrayBuffer(26));
    mid.setUint16(0, 20, true);
    mid.setUint16(2, 0x0800, true);
    mid.setUint16(6, time, true);
    mid.setUint16(8, date, true);
    mid.setUint32(10, crc, true);
    mid.setUint32(14, blob.size, true);
    mid.setUint32(18, blob.size, true);
    mid.setUint16(22, name.length, true);
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), mid.buffer, name, blob);

    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, at, true);
    index.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), mid.buffer, tail.buffer, name);
    at += 30 + name.length + blob.size;
    indexSize += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, indexSize, true);
  end.setUint32(16, at, true);
  return new Blob([...parts, ...index, end.buffer], { type: 'application/zip' });
}
