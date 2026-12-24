/**
 * 自己編 GIF。影片格式每家瀏覽器給的不一樣（Safari 給 mp4、其他給 webm），聊天軟體不一定會播；
 * GIF 到哪裡都會自己動，而且這一頁只有十幾種墨水的顏色，GIF 剛好擅長。
 *
 *   const gif = createGif(480, 480, paletteOf([幾張代表的畫面]));
 *   gif.add(rgba, 50);  // 毫秒
 *   new Blob([gif.end()], { type: 'image/gif' });
 */
export type Color = [number, number, number];

/** 用 15 位元的色桶統計，再一直把最寬的那一盒切成兩半（中位切割） */
export function paletteOf(frames: readonly Uint8ClampedArray[], size = 127): Color[] {
  const count = new Uint32Array(32768);
  for (const f of frames) for (let i = 0; i < f.length; i += 4) count[((f[i] >> 3) << 10) | ((f[i + 1] >> 3) << 5) | (f[i + 2] >> 3)]++;
  type Bin = { c: Color; n: number };
  const all: Bin[] = [];
  count.forEach((n, i) => n && all.push({ c: [((i >> 10) & 31) * 8 + 4, ((i >> 5) & 31) * 8 + 4, (i & 31) * 8 + 4], n: n ** 0.5 }));
  const wide = (box: Bin[]) => {
    let best = { axis: 0, span: 0 };
    for (const axis of [0, 1, 2]) {
      let [lo, hi] = [255, 0];
      for (const { c } of box) {
        lo = Math.min(lo, c[axis]);
        hi = Math.max(hi, c[axis]);
      }
      if (hi - lo > best.span) best = { axis, span: hi - lo };
    }
    return best;
  };
  const boxes = [all];
  while (boxes.length < size) {
    let pick = -1;
    let score = 0;
    boxes.forEach((b, i) => {
      const s = b.length > 1 ? wide(b).span * Math.sqrt(b.reduce((sum, x) => sum + x.n, 0)) : 0;
      if (s > score) [pick, score] = [i, s];
    });
    if (pick < 0) break;
    const box = boxes[pick];
    const { axis } = wide(box);
    box.sort((a, b) => a.c[axis] - b.c[axis]);
    const half = box.reduce((s, x) => s + x.n, 0) / 2;
    let [i, sum] = [0, 0];
    while (i < box.length - 1 && sum + box[i].n <= half) sum += box[i++].n;
    boxes.splice(pick, 1, box.slice(0, Math.max(i, 1)), box.slice(Math.max(i, 1)));
  }
  return boxes.map((box) => {
    const n = box.reduce((s, x) => s + x.n, 0);
    return [0, 1, 2].map((a) => Math.round(box.reduce((s, x) => s + x.c[a] * x.n, 0) / n)) as Color;
  });
}

export function createGif(width: number, height: number, palette: readonly Color[]) {
  const bits = Math.max(Math.ceil(Math.log2(palette.length + 1)), 2);
  const colors = 1 << bits;
  /** 最後一格留給「和上一張一樣」 */
  const same = colors - 1;
  if (palette.length > same) throw new Error(`顏色太多：${palette.length}`);
  const bytes: number[] = [];
  const u16 = (v: number) => bytes.push(v & 255, (v >> 8) & 255);
  const near = new Int16Array(32768).fill(-1);
  const pick = (r: number, g: number, b: number) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    if (near[key] >= 0) return near[key];
    let [best, gap] = [0, Infinity];
    palette.forEach(([x, y, z], i) => {
      const d = (x - r) ** 2 + (y - g) ** 2 + (z - b) ** 2;
      if (d < gap) [best, gap] = [i, d];
    });
    return (near[key] = best);
  };

  bytes.push(...[...'GIF89a'].map((c) => c.charCodeAt(0)));
  u16(width);
  u16(height);
  bytes.push(0xf0 | (bits - 1), 0, 0);
  for (let i = 0; i < colors; i++) bytes.push(...(palette[i] ?? [0, 0, 0]));
  // 一直重播
  bytes.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);

  let before: Uint8Array | null = null;

  return {
    /** 加一張。只存和上一張不一樣的那一塊 */
    add(rgba: Uint8ClampedArray, ms: number): void {
      const now = new Uint8Array(width * height);
      for (let i = 0; i < now.length; i++) now[i] = pick(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
      let [x0, y0, x1, y1] = [0, 0, width - 1, height - 1];
      if (before) {
        [x0, y0, x1, y1] = [width, height, -1, -1];
        for (let i = 0; i < now.length; i++) {
          if (now[i] === before[i]) continue;
          const x = i % width;
          const y = (i / width) | 0;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
        // 完全沒變也要有一張，時間才對
        if (x1 < 0) [x0, y0, x1, y1] = [0, 0, 0, 0];
      }
      const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
      const part = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y + y0) * width + x + x0;
          part[y * w + x] = before && now[i] === before[i] ? same : now[i];
        }
      }
      before = now;
      bytes.push(0x21, 0xf9, 4, 0x05);
      u16(Math.round(ms / 10));
      bytes.push(same, 0, 0x2c);
      for (const v of [x0, y0, w, h]) u16(v);
      bytes.push(0, bits);
      lzw(part, bits, bytes);
    },
    end(): Uint8Array<ArrayBuffer> {
      bytes.push(0x3b);
      return Uint8Array.from(bytes);
    },
  };
}

/** GIF 用的 LZW：看過的一長串只寫一個代號 */
function lzw(pixels: Uint8Array, bits: number, out: number[]): void {
  const clear = 1 << bits;
  let size = bits + 1;
  let next = clear + 2;
  let table = new Map<number, number>();
  let block: number[] = [];
  let [hold, held] = [0, 0];
  const emit = (code: number) => {
    hold |= code << held;
    held += size;
    while (held >= 8) {
      block.push(hold & 255);
      hold >>>= 8;
      held -= 8;
      if (block.length === 255) flush();
    }
  };
  const flush = () => {
    if (!block.length) return;
    out.push(block.length, ...block);
    block = [];
  };
  emit(clear);
  let run = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const key = (run << 8) | pixels[i];
    const known = table.get(key);
    if (known !== undefined) {
      run = known;
      continue;
    }
    emit(run);
    if (next === 4096) {
      emit(clear);
      table = new Map();
      size = bits + 1;
      next = clear + 2;
    } else {
      if (next === 1 << size) size++;
      table.set(key, next++);
    }
    run = pixels[i];
  }
  emit(run);
  emit(clear + 1);
  if (held) block.push(hold & 255);
  flush();
  out.push(0);
}
