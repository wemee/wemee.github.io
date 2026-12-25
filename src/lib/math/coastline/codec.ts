import type { Pt } from './walk';

/**
 * 座標串 ↔ 文字：每點只記和上一點的差（整數公尺），五個位元一個字元，和 Google 的 encoded polyline 同一招。
 * 兩萬點不到 100 KB，node 測試也能直接讀。
 */
export function encode(points: readonly Pt[]): string {
  let out = '';
  let last: Pt = [0, 0];
  for (const p of points) {
    for (const d of [p[0] - last[0], p[1] - last[1]]) {
      let v = d < 0 ? -2 * d - 1 : 2 * d;
      for (; v >= 32; v = Math.floor(v / 32)) out += String.fromCharCode(63 + (v % 32) + 32);
      out += String.fromCharCode(63 + v);
    }
    last = p;
  }
  return out;
}

export function decode(text: string): Pt[] {
  const out: Pt[] = [];
  const at = [0, 0];
  let i = 0;
  const next = () => {
    let [v, unit] = [0, 1];
    for (;;) {
      const c = text.charCodeAt(i++) - 63;
      v += (c % 32) * unit;
      if (c < 32) return v % 2 ? -(v + 1) / 2 : v / 2;
      unit *= 32;
    }
  };
  while (i < text.length) {
    at[0] += next();
    at[1] += next();
    out.push([at[0], at[1]]);
  }
  return out;
}
