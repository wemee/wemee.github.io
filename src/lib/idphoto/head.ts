/**
 * 從臉推出頭：下巴在哪、頭頂（含頭髮）在哪；順便看背景白不白。
 * 頭頂用「背景從上緣一路灌下來，灌到哪裡停」找。背景跟頭髮分不開時退回一般比例，
 * 並回報 sure: false，讓畫面請使用者看一眼。
 */
import type { Face, Gray } from './face';
import { toImage, type Head, type View } from './fit';
import type { Spec } from './specs';

export interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** 量過的比例：臉框中心到下巴、到頭頂（一般髮量）各是臉框的幾倍 */
const TO_CHIN = 0.53;
const TO_CROWN = 0.73;

export function toGray({ data, width: w, height: h }: Pixels): Gray {
  const out = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  return { data: out, w, h };
}

/** 從上緣與兩側上半往裡灌，跟旁邊差不多的顏色都算背景 */
export function backdrop({ data, width: w, height: h }: Pixels): Uint8Array {
  const mask = new Uint8Array(w * h);
  const stack: number[] = [];
  const seed = (i: number) => {
    if (!mask[i]) stack.push(i), (mask[i] = 1);
  };
  for (let x = 0; x < w; x++) seed(x);
  for (let y = 0; y < h * 0.4; y++) seed(y * w), seed(y * w + w - 1);
  const close = (a: number, b: number) => {
    a *= 4;
    b *= 4;
    return Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]) < 20;
  };
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    if (x > 0 && !mask[i - 1] && close(i, i - 1)) seed(i - 1);
    if (x < w - 1 && !mask[i + 1] && close(i, i + 1)) seed(i + 1);
    if (i >= w && !mask[i - w] && close(i, i - w)) seed(i - w);
    if (i < w * (h - 1) && !mask[i + w] && close(i, i + w)) seed(i + w);
  }
  return mask;
}

export function findHead(face: Face, image: Pixels, mask = backdrop(image)): { head: Head; sure: boolean } {
  const { width: w, height: h } = image;
  const [cos, sin] = [Math.cos(face.tilt), Math.sin(face.tilt)];
  /** 沿著頭的方向往上走 up，看左右各 0.22 個臉寬裡有多少不是背景 */
  const solid = (up: number) => {
    let hit = 0;
    let all = 0;
    for (let s = -0.22; s <= 0.221; s += 0.02) {
      const x = Math.round(face.x + s * face.size * cos + up * sin);
      const y = Math.round(face.y + s * face.size * sin - up * cos);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      all++;
      if (!mask[y * w + x]) hit++;
    }
    return all ? hit / all : 0;
  };
  let crownUp = TO_CROWN * face.size;
  let sure = false;
  // 從臉的上緣往上走，連續兩排都幾乎是背景才算出了頭頂；一兩根翹起來的頭髮不算
  if (solid(face.size * 0.3) > 0.9) {
    for (let up = face.size * 0.45; up < face.size * 1.25; up++) {
      if (solid(up) < 0.3 && solid(up + 2) < 0.3) {
        crownUp = up;
        sure = up > face.size * 0.55;
        break;
      }
    }
    if (!sure) crownUp = TO_CROWN * face.size;
  }
  const down = TO_CHIN * face.size;
  const mid = (crownUp - down) / 2;
  return { head: { x: face.x + mid * sin, y: face.y - mid * cos, length: crownUp + down, tilt: face.tilt }, sure };
}

export interface Backdrop {
  /** 0–255 */
  light: number;
  /** 偏色的程度，0 是中性灰 */
  tint: number;
  /** 同一片背景裡最亮和最暗差多少 */
  spread: number;
  /** 左右上角有多少比例是連成一片的背景。頭髮長會蓋掉一些，書櫃那種幾乎是 0 */
  plain: number;
}

/** 看成品左右上角、肩膀以上的兩塊。只量連成一片的背景，頭髮不算 */
export function judgeBackdrop(image: Pixels, view: View, spec: Spec, mask = backdrop(image)): Backdrop | null {
  const light: number[] = [];
  const tint: number[] = [];
  let all = 0;
  for (let fx = 0.02; fx <= 0.98; fx += 0.02) {
    if (fx > 0.14 && fx < 0.86) continue;
    for (let fy = 0.03; fy <= 0.36; fy += 0.03) {
      const q = toImage(view, spec, { x: fx * spec.w, y: fy * spec.h });
      const [x, y] = [Math.round(q.x), Math.round(q.y)];
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
      all++;
      if (!mask[y * image.width + x]) continue;
      const i = (y * image.width + x) * 4;
      const [r, g, b] = [image.data[i], image.data[i + 1], image.data[i + 2]];
      light.push((r * 77 + g * 150 + b * 29) / 256);
      tint.push(Math.max(r, g, b) - Math.min(r, g, b));
    }
  }
  if (all < 40) return null;
  if (light.length < 10) return { light: 0, tint: 0, spread: 0, plain: 0 };
  const at = (list: number[], q: number) => list.sort((a, b) => a - b)[Math.floor(q * (list.length - 1))];
  return { light: at(light, 0.5), tint: at(tint, 0.5), spread: at(light, 0.9) - at(light, 0.1), plain: light.length / all };
}
