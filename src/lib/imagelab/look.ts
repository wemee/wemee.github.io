/** 「看不看得出差別」。拿原圖和壓過的比，回傳一個分數：1 以下看不出來，越大越明顯 */

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

const C1 = (0.01 * 255) ** 2;
const C2 = (0.03 * 255) ** 2;

/** 亮度，先縮一半：單獨一顆像素的雜訊眼睛看不出來，不該算進去 */
function half({ data, width, height }: Pixels) {
  const w = width >> 1, h = height >> 1;
  const y = new Float32Array(w * h), cb = new Float32Array(w * h), cr = new Float32Array(w * h);
  for (let j = 0, o = 0; j < h; j++)
    for (let i = 0; i < w; i++, o++) {
      const p = (j * 2 * width + i * 2) * 4, q = p + width * 4;
      const r = (data[p] + data[p + 4] + data[q] + data[q + 4]) / 4;
      const g = (data[p + 1] + data[p + 5] + data[q + 1] + data[q + 5]) / 4;
      const b = (data[p + 2] + data[p + 6] + data[q + 2] + data[q + 6]) / 4;
      y[o] = 0.299 * r + 0.587 * g + 0.114 * b;
      cb[o] = (b - y[o]) * 0.56;
      cr[o] = (r - y[o]) * 0.71;
    }
  return { y, cb, cr, w, h };
}

const seeThrough = ({ data }: Pixels) => {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
};
/** 墊一張灰階底，得到眼睛真的看到的顏色 */
function onto({ data, width, height }: Pixels, paper: number): Pixels {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const k = data[i + 3] / 255, rest = paper * (1 - k);
    out[i] = data[i] * k + rest;
    out[i + 1] = data[i + 1] * k + rest;
    out[i + 2] = data[i + 2] * k + rest;
    out[i + 3] = 255;
  }
  return { data: out, width, height };
}

/**
 * 有透明的圖要墊了底才比：幾乎全透明的像素，顏色差再多也看不見。
 * 白底、黑底各比一次取較差的，不然白色的 logo 墊在白底上會整個消失，怎麼壓都說沒事。
 */
export function damage(before: Pixels, after: Pixels): number {
  if (!seeThrough(before)) return harm(before, after);
  const papers = seeThrough(after) ? [255, 0] : [255];
  return Math.max(...papers.map((paper) => harm(onto(before, paper), onto(after, paper))));
}

/**
 * 兩件事都要顧，而且都看最差的那一成，不看平均——糊掉一塊就看得到了：
 * - 紋理還在不在：小格的結構相似度（SSIM）。
 * - 天空有沒有裂成一塊一塊：平滑的地方 SSIM 幾乎不扣分，所以另外看每一小格的亮度和顏色偏了多少。
 */
function harm(before: Pixels, after: Pixels): number {
  const a = half(before), b = half(after);
  const N = 8;
  const loss: number[] = [];
  const shift: number[] = [];
  let flat = 0;
  for (let by = 0; by + N <= a.h; by += N)
    for (let bx = 0; bx + N <= a.w; bx += N) {
      let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let j = by; j < by + N; j++)
        for (let o = j * a.w + bx, end = o + N; o < end; o++) {
          const p = a.y[o], q = b.y[o];
          sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
        }
      const n = N * N, ma = sa / n, mb = sb / n;
      const va = saa / n - ma * ma, vb = sbb / n - mb * mb, cov = sab / n - ma * mb;
      // 前後都是一片平、又一模一樣的格子不算數，不然白底上的幾行字糊了也看不出來
      if (va < 0.5 && vb < 0.5 && Math.abs(ma - mb) < 0.25) { flat++; continue; }
      loss.push(1 - ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2)));
      // 半張圖裡的 4×4＝原圖一個 JPEG 色塊
      for (let j = by; j < by + N; j += 4)
        for (let i = bx; i < bx + N; i += 4) {
          let dy = 0, du = 0, dv = 0;
          for (let k = 0; k < 16; k++) {
            const o = (j + (k >> 2)) * a.w + i + (k & 3);
            dy += a.y[o] - b.y[o]; du += a.cb[o] - b.cb[o]; dv += a.cr[o] - b.cr[o];
          }
          shift.push((Math.abs(dy) + Math.hypot(du, dv) * 0.5) / 16);
        }
    }
  if (!loss.length) return flat ? 0 : edgeCase(before, after);
  const worst = (list: number[]) => list.sort((x, y) => x - y)[Math.floor(list.length * 0.9)];
  return Math.max(worst(loss) / LOSS_OK, worst(shift) / SHIFT_OK);
}

/** 比 16×16 還小的圖示，直接看平均差多少 */
function edgeCase(a: Pixels, b: Pixels): number {
  let sum = 0;
  for (let i = 0; i < a.data.length; i++) sum += Math.abs(a.data[i] - b.data[i]);
  return sum / a.data.length / 3;
}

/** 用範例照和幾種圖在 1:1 下看著調出來的 */
export const LOSS_OK = 0.06;
export const SHIFT_OK = 1.5;
