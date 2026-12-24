/**
 * 找臉。演算法與 facefinder.bin 來自 pico（Nenad Markuš，MIT 授權，
 * https://github.com/nenadmarkus/pico）。選它是因為整包 240 KB、不用框架，
 * 照片留在瀏覽器裡就能算完；只有使用者真的放了照片才下載。
 */
export interface Gray {
  data: Uint8Array;
  w: number;
  h: number;
}

export interface Face {
  x: number;
  y: number;
  /** 眉毛上緣到下巴左右的大小，不含頭髮 */
  size: number;
  /** 往右歪是正的，弧度 */
  tilt: number;
  score: number;
}

export function createFinder(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  const depth = view.getInt32(8, true);
  const trees = view.getInt32(12, true);
  const leaves = 2 ** depth;
  const codes = new Int8Array(trees * leaves * 4);
  const preds = new Float32Array(trees * leaves);
  const stops = new Float32Array(trees);
  let p = 16;
  for (let t = 0; t < trees; t++) {
    codes.set(new Int8Array(bytes, p, leaves * 4 - 4), t * leaves * 4 + 4);
    p += leaves * 4 - 4;
    for (let i = 0; i < leaves; i++, p += 4) preds[t * leaves + i] = view.getFloat32(p, true);
    stops[t] = view.getFloat32(p, true);
    p += 4;
  }

  /** 這一格像不像臉，不像回 -1。窗子都離邊緣夠遠，不必檢查超出去 */
  function test({ data, w }: Gray, x: number, y: number, size: number, cos: number, sin: number): number {
    const k = size / 256;
    const kc = k * cos;
    const ks = k * sin;
    let sum = 0;
    for (let t = 0; t < trees; t++) {
      const root = t * leaves * 4;
      let node = 1;
      for (let d = 0; d < depth; d++) {
        const i = root + node * 4;
        const one = data[((y + codes[i + 1] * ks + codes[i] * kc) | 0) * w + ((x + codes[i + 1] * kc - codes[i] * ks) | 0)];
        const two = data[((y + codes[i + 3] * ks + codes[i + 2] * kc) | 0) * w + ((x + codes[i + 3] * kc - codes[i + 2] * ks) | 0)];
        node = node * 2 + (one <= two ? 1 : 0);
      }
      sum += preds[t * leaves + node - leaves];
      if (sum <= stops[t]) return -1;
    }
    return sum - stops[trees - 1];
  }

  function scan(image: Gray, tilt: number, sizes: Range, stride: number, zone?: Face): Face[] {
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const reach = (Math.abs(cos) + Math.abs(sin)) / 2; // 轉過的窗子，角落比較遠
    const hits: Face[] = [];
    for (let size = sizes[0]; size <= sizes[1]; size *= 1.1) {
      const step = Math.max(1, size * stride);
      const pad = size * reach + 1;
      const near = size * 0.25;
      const x0 = zone ? Math.max(pad, zone.x - near) : pad;
      const x1 = zone ? Math.min(image.w - pad, zone.x + near) : image.w - pad;
      const y0 = zone ? Math.max(pad, zone.y - near) : pad;
      const y1 = zone ? Math.min(image.h - pad, zone.y + near) : image.h - pad;
      for (let y = y0; y <= y1; y += step) {
        for (let x = x0; x <= x1; x += step) {
          const score = test(image, x, y, size, cos, sin);
          if (score > 0) hits.push({ x, y, size, tilt, score });
        }
      }
    }
    return hits;
  }

  /** 疊在一起的算同一張臉，挑最像的那一群；分數差不多時挑大的，後面路人才不會中選 */
  function merge(hits: Face[]): Face | null {
    const left = hits.sort((a, b) => b.score - a.score);
    let best: Face | null = null;
    const used = new Set<Face>();
    for (const lead of left) {
      if (used.has(lead)) continue;
      const group = left.filter((b) => !used.has(b) && overlap(lead, b) > 0.25);
      group.forEach((b) => used.add(b));
      const total = group.reduce((n, b) => n + b.score, 0);
      const mean = (pick: (f: Face) => number) => group.reduce((n, b) => n + pick(b) * b.score, 0) / total;
      const face = { x: mean((f) => f.x), y: mean((f) => f.y), size: mean((f) => f.size), tilt: mean((f) => f.tilt), score: total };
      if (!best || face.score * face.size > best.score * best.size) best = face;
    }
    return best;
  }

  /** 找最大、最像的那張臉；沒有就 null。smallest：最小的臉佔短邊多少；least：多像才算 */
  return function find(image: Gray, { smallest = 0.12, stride = 0.1, tilts = true, least = FACE_SCORE } = {}): Face | null {
    const short = Math.min(image.w, image.h);
    const range: Range = [Math.max(24, short * smallest), short * 0.97];
    const rough = merge([0, ...(tilts ? [-0.35, 0.35] : [])].flatMap((t) => scan(image, t, range, stride)));
    if (!rough || rough.score < least) return null;
    if (!tilts) return rough;
    // 歪幾度：同一個地方轉著試，越正分數越高
    const near: Range = [rough.size * 0.8, rough.size * 1.25];
    const around: Face[] = [];
    for (let t = -0.48; t <= 0.481; t += 0.08) around.push(...scan(image, t, near, 0.05, rough));
    return merge(around) ?? rough;
  };
}
type Range = readonly [number, number];
/** 雜訊偶爾會中一兩格，真的臉會中一大片 */
const FACE_SCORE = 30;
export type Finder = ReturnType<typeof createFinder>;

function overlap(a: Face, b: Face): number {
  const w = Math.max(0, Math.min(a.x + a.size / 2, b.x + b.size / 2) - Math.max(a.x - a.size / 2, b.x - b.size / 2));
  const h = Math.max(0, Math.min(a.y + a.size / 2, b.y + b.size / 2) - Math.max(a.y - a.size / 2, b.y - b.size / 2));
  return (w * h) / (a.size ** 2 + b.size ** 2 - w * h);
}
