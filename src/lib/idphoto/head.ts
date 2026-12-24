/**
 * 從臉推出頭：下巴在哪、頭頂（含頭髮）在哪；順便看背景白不白。
 * 下巴看五官（marks.ts）；頭頂從照片上緣往下找，背景在哪裡斷掉就是頭髮。
 * 看不出來的退回一般比例，寫進 guessed，畫面就會請使用者看一眼才放行。
 */
import type { Face, Gray } from './face';
import { chin, toImage, toPhoto, type Head, type Point, type View } from './fit';
import { eyeTilt, type Marks } from './marks';
import type { Spec } from './specs';

export interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/**
 * 沒有五官可以看的時候才用的一般比例：臉框中心到下巴、到頭頂（一般髮量）各是臉框的幾倍。
 * 每個人差很多，笑開了差更多（61 張正面照平均差 0.08 公分，最多差 0.28），所以只能說是猜的。
 */
const TO_CHIN = 0.588;
const TO_CROWN = 0.73;
/** 五官量到的額頭到下巴，換算成臉框的大小，和臉框中心離下巴多遠 */
const FACE_SIZE = 1.043;
const FACE_DOWN = 0.613;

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

export type Line = 'crown' | 'chin';
export interface Found {
  head: Head;
  /** 哪幾條線是猜的。空的：兩條都是量到的 */
  guessed: Line[];
  /** 上下唇中間的縫，佔額頭到下巴多少。沒有標五官就不知道 */
  lips: number | null;
  /** 臉轉開多少：嘴巴離兩頰正中間多遠，佔額頭到下巴多少。正面照都在 0.11 以下 */
  turned: number | null;
}

/**
 * from 是標好的五官（座標同 image）的話，下巴就是量到的；只有臉框的話（模型下載不到、鏡頭裡要快）
 * 就用一般比例猜，並且承認是猜的。
 */
export function findHead(from: Face | Marks, image: Pixels): Found {
  const marks = 'at' in from ? from : null;
  const by = 'at' in from ? fromMarks(from) : { ...from, down: TO_CHIN * from.size };
  const crown = findCrown(by, image);
  const up = crown ?? TO_CROWN * by.size;
  const mid = (up - by.down) / 2;
  return {
    head: { x: by.x + mid * Math.sin(by.tilt), y: by.y - mid * Math.cos(by.tilt), length: up + by.down, tilt: by.tilt },
    guessed: [...(marks ? [] : ['chin' as const]), ...(crown ? [] : ['crown' as const])],
    lips: marks ? along(marks.at(13), marks.at(14), by.tilt) / faceLong(marks) : null,
    turned: marks ? Math.abs(across(middle(marks.at(234), marks.at(454)), middle(marks.at(13), marks.at(14)), by.tilt)) / faceLong(marks) : null,
  };
}

/**
 * 頭頂在臉中心上面多遠。從照片上緣一欄一欄往下走，顏色跟一路上的背景不一樣了，就是碰到頭髮。
 * 每一欄碰到的地方要連成一個頭頂的弧才算數；背景太花、頭髮跟背景一樣黑、頭頂被照片切掉，都回 null。
 */
function findCrown({ x, y, size, tilt }: Pick<Face, 'x' | 'y' | 'size' | 'tilt'>, { data, width: w, height: h }: Pixels): number | null {
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const tops: number[] = [];
  let columns = 0;
  for (let s = -0.25; s <= 0.251; s += 0.02) {
    columns++;
    const sky = [0, 0, 0];
    let steps = 0;
    let away = 0;
    for (let up = size * 1.6; up > size * 0.3; up--) {
      const px = Math.round(x + s * size * cos + up * sin);
      const py = Math.round(y + s * size * sin - up * cos);
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const i = (py * w + px) * 4;
      const off = Math.abs(data[i] - sky[0]) + Math.abs(data[i + 1] - sky[1]) + Math.abs(data[i + 2] - sky[2]);
      if (steps > 3 && off > 42) {
        if (++away === 3) {
          tops.push(up + 2);
          break;
        }
        continue;
      }
      away = 0;
      steps++;
      const mix = Math.max(1 / steps, 0.12); // 背景有漸層，慢慢跟著變
      for (let c = 0; c < 3; c++) sky[c] += (data[i + c] - sky[c]) * mix;
    }
  }
  tops.sort((a, b) => b - a);
  const at = (q: number) => tops[Math.floor(q * (tops.length - 1))];
  if (tops.length < columns * 0.85 || at(0.1) - at(0.8) > size * 0.2) return null;
  const crown = at(0.15);
  return crown > size * 0.56 && crown < size * 1.2 ? crown : null;
}

/** 沿著頭的方向，b 在 a 下面多遠 */
const along = (a: Point, b: Point, tilt: number): number => (b.y - a.y) * Math.cos(tilt) - (b.x - a.x) * Math.sin(tilt);

const across = (a: Point, b: Point, tilt: number): number => (b.x - a.x) * Math.cos(tilt) + (b.y - a.y) * Math.sin(tilt);
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** 五官換算成跟臉框一樣的中心、大小、角度，再加上量到的下巴 */
function fromMarks(marks: Marks): Pick<Face, 'x' | 'y' | 'size' | 'tilt'> & { down: number } {
  const tilt = eyeTilt(marks);
  const [chin, left, right] = [marks.at(152), marks.at(234), marks.at(454)];
  const long = faceLong(marks);
  const down = FACE_DOWN * long;
  // 左右以臉頰為準：頭稍微轉開時，鼻子和下巴會偏，臉頰的中間才是頭的中間
  const aside = across(chin, middle(left, right), tilt);
  return { x: chin.x + aside * Math.cos(tilt) + down * Math.sin(tilt), y: chin.y + aside * Math.sin(tilt) - down * Math.cos(tilt), tilt, size: FACE_SIZE * long, down };
}
const faceLong = (marks: Marks): number => along(marks.at(10), marks.at(152), eyeTilt(marks));

export interface Backdrop {
  /** 0–255 */
  light: number;
  /** 偏色的程度，0 是中性灰 */
  tint: number;
  /** 同一片背景裡最亮和最暗差多少 */
  spread: number;
  /** 左右上角有多少比例是連成一片的背景。頭髮長會蓋掉一些，書櫃那種幾乎是 0 */
  plain: number;
  /** 左右兩側（頭頂上面到下巴）比較亂的那一側，有多少比例被東西佔著 */
  clutter: number;
}

/**
 * 看成品左右上角、肩膀以上的兩塊。只量連成一片的背景，頭髮不算。
 * head 用來知道兩側該看到哪裡為止：往下到下巴，再下去是肩膀；往裡到臉頰
 */
export function judgeBackdrop(image: Pixels, view: View, spec: Spec, head: Head, mask = backdrop(image)): Backdrop | null {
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
  const clutter = findClutter(image, view, spec, head);
  if (light.length < 10) return { light: 0, tint: 0, spread: 0, plain: 0, clutter };
  const at = (list: number[], q: number) => list.sort((a, b) => a - b)[Math.floor(q * (list.length - 1))];
  return { light: at(light, 0.5), tint: at(tint, 0.5), spread: at(light, 0.9) - at(light, 0.1), plain: light.length / all, clutter };
}

/** 兩側各看多寬（照片寬的幾分之幾） */
const SIDE_WIDTH = 0.12;
const STEP = 0.02;
const ROWS = 50;
/** 頭的中線到臉頰，佔頭長多少 */
const CHEEK = 0.33;

/**
 * 肩膀旁邊的旗子、門框、別人的手。每一欄從上往下走，跟一路上的顏色差太多就不是背景；
 * 再一列一列從照片邊緣往臉走：先碰到東西、後面又看到背景，那東西就不是頭髮也不是衣服。
 * 貼著頭或肩膀、中間沒有背景的看不出來，不裝懂。
 */
function findClutter({ data, width: w, height: h }: Pixels, view: View, spec: Spec, head: Head): number {
  const low = toPhoto(view, spec, chin(head)).y / spec.h - 0.03;
  const middle = toPhoto(view, spec, head).x / spec.w;
  const cheek = (CHEEK * head.length) / view.perMm / spec.w;
  const columns = Math.round(1 / STEP) + 1;
  /** null：這裡已經超出照片 */
  const wall: (boolean | null)[][] = [];
  for (let c = 0; c < columns; c++) {
    const fx = Math.min(0.99, Math.max(0.01, c * STEP));
    const sky = [0, 0, 0];
    let steps = 0;
    const column: (boolean | null)[] = Array(ROWS).fill(null);
    // 一格走四步，模糊的邊緣才不會一步就跨過去
    for (let n = 0; n < ROWS * 4; n++) {
      const q = toImage(view, spec, { x: fx * spec.w, y: (0.01 + (low * n) / (ROWS * 4)) * spec.h });
      const [x, y] = [Math.round(q.x), Math.round(q.y)];
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = (y * w + x) * 4;
      const row = n >> 2;
      if (steps > 3 && Math.abs(data[i] - sky[0]) + Math.abs(data[i + 1] - sky[1]) + Math.abs(data[i + 2] - sky[2]) > 48) {
        column[row] = false;
        continue;
      }
      column[row] ??= true;
      const mix = Math.max(1 / ++steps, 0.12); // 背景有漸層，慢慢跟著變
      for (let k = 0; k < 3; k++) sky[k] += (data[i + k] - sky[k]) * mix;
    }
    wall.push(column);
  }
  const edge = Math.round(SIDE_WIDTH / STEP) + 1;
  const sides = [[wall, middle - cheek] as const, [wall.slice().reverse(), 1 - middle - cheek] as const].map(([side, inner]) => {
    let found = 0;
    for (let row = 0; row < ROWS; row++) {
      let stuff = 0;
      let gap = 0;
      for (let c = 0; c * STEP < inner; c++) {
        if (side[c][row] === null) continue;
        gap = side[c][row] ? gap + 1 : 0;
        if (!gap) stuff += Number(c < edge);
        // 只露出一格的，多半是髮絲的縫
        if (gap < 2) continue;
        found += stuff;
        stuff = 0;
      }
    }
    return found / (ROWS * edge);
  });
  return Math.max(...sides);
}
