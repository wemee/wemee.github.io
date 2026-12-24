/**
 * 高度圖的壓縮：每格只記「和左、上鄰居推測值的差」，差值小就用一個字元。
 * 七萬格約 7 萬字元，gzip 之後 40 KB 上下；比放一張圖片簡單，node 測試也能直接讀。
 */
const BASE = 80; // 'P' 是 0，往兩邊各 40
const SPAN = 40;
/** 差值太大時的跳脫字元，後面接兩個字元（45 進位，±1012 公尺） */
const ESCAPE = '!';
const DIGIT = 40;
const WIDE = 1012;

/** PNG 的 Paeth 預測：左、上、左上三個裡面最接近 左+上−左上 的那個 */
function predict(h: ArrayLike<number>, nx: number, i: number, j: number): number {
  const left = i ? h[j * nx + i - 1] : j ? h[(j - 1) * nx] : 2000;
  if (!j) return left;
  const up = h[(j - 1) * nx + i];
  if (!i) return up;
  const corner = h[(j - 1) * nx + i - 1];
  const p = left + up - corner;
  return Math.min(Math.max(p, Math.min(left, up) - 12), Math.max(left, up) + 12);
}

export function encodeHeights(h: ArrayLike<number>, nx: number, ny: number): string {
  let out = '';
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const d = h[j * nx + i] - predict(h, nx, i, j);
      // 92 是反斜線，96 是反引號，避開才不用在字串裡逸出
      if (Math.abs(d) <= SPAN && d + BASE !== 92 && d + BASE !== 96) out += String.fromCharCode(BASE + d);
      else out += ESCAPE + String.fromCharCode(DIGIT + (((d + WIDE) / 45) | 0), DIGIT + ((d + WIDE) % 45));
    }
  }
  return out;
}

export function decodeHeights(text: string, nx: number, ny: number): Int16Array {
  const h = new Int16Array(nx * ny);
  let at = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      let d: number;
      if (text[at] === ESCAPE) {
        d = (text.charCodeAt(at + 1) - DIGIT) * 45 + (text.charCodeAt(at + 2) - DIGIT) - WIDE;
        at += 3;
      } else d = text.charCodeAt(at++) - BASE;
      h[j * nx + i] = d + predict(h, nx, i, j);
    }
  }
  return h;
}
