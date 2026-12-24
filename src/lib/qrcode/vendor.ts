/** 測試用：載入網站上公開的那兩個舊檔（別人寫的解碼器與產生器），拿來對照自己寫的 */
import { readFileSync } from 'node:fs';
import { nib, type Point } from '@/pages/tools/qrcode/_scene';
import { QUIET, type Qr } from './encode';
import { mendJsQR, readSticker, type JsQR, type Pixels } from './read';

function load(name: string) {
  const module = { exports: {} as any };
  // UMD 舊檔，package.json 設了 type: module 就不能 require
  new Function('module', 'exports', mendJsQR(readFileSync(`public/tools/qrcode/${name}`, 'utf8')))(module, module.exports);
  return module.exports.default ?? module.exports;
}

export const jsQR: JsQR = load('jsQR.min.js');
export const generator = load('qrcode-generator.min.js');
generator.stringToBytes = generator.stringToBytesFuncs['UTF-8'];

const FLIPS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** 遮罩怎麼選各家算法略有不同，選到哪個都合法，所以把兩邊的遮罩都掀開，再一格一格比 */
export function sameAsVendor(qr: Qr, text: string) {
  const { size, version, level, codeword, dark } = qr;
  const theirs = generator(version, level);
  theirs.addData(text, 'Byte');
  theirs.make();
  if (theirs.getModuleCount() !== size) throw new Error(`${version}-${level} 大小不同`);
  // 格式資訊的 15 個位元裡，遮罩編號在最前面第 3～5 個，和固定的 101 做過 XOR
  const bit = (x: number) => Number(theirs.isDark(8, x));
  const flip = FLIPS[((bit(2) << 2) | (bit(3) << 1) | bit(4)) ^ 0b101];
  let other = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const mine = !!dark[i];
      const his = theirs.isDark(y, x);
      if (codeword[i] < 0) other += Number(mine !== his);
      else if ((mine !== FLIPS[qr.mask](x, y)) !== (his !== flip(x, y))) throw new Error(`${version}-${level} 的 (${x}, ${y}) 不一樣`);
    }
  }
  // 資料以外只有兩份格式資訊（各 15 格）和最多 7 格補位會隨遮罩變
  if (other > 37) throw new Error(`${version}-${level} 的定位點或時序線不一樣`);
}

export type Cover = (u: number, v: number) => boolean;
const INK = [28, 26, 43];
const YELLOW = [255, 198, 26];
/** 一格幾像素 */
export const PX = 4;

/** 畫成像素（jsdom 沒有 canvas）。cover 是蓋在上面的漆 */
export function paint(qr: Qr, cover?: Cover): Pixels {
  const side = (qr.size + QUIET * 2) * PX;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const mx = Math.floor(x / PX) - QUIET;
      const my = Math.floor(y / PX) - QUIET;
      const on = mx >= 0 && my >= 0 && mx < qr.size && my < qr.size && qr.dark[my * qr.size + mx];
      const color = cover?.((x + 0.5) / side, (y + 0.5) / side) ? YELLOW : on ? INK : null;
      if (color) data.set(color, (y * side + x) * 4);
    }
  }
  return { data, width: side, height: side };
}

/** 和頁面上掃貼紙走同一條路 */
export const read = (qr: Qr, cover?: Cover) => reading(qr, cover).text;
export function reading(qr: Qr, cover?: Cover) {
  const at = (QUIET + qr.size - 9) * PX;
  return readSticker(jsQR, paint(qr, cover), qr.version > 1 ? { x: at, y: at, px: PX } : undefined);
}

/** 一筆畫過的範圍：筆頭這條斜線沿著路線掃過去，邊緣多算一點。先畫成格子，查起來才快 */
export function swept(line: Point[]): Cover {
  const N = 400;
  const grid = new Uint8Array(N * N);
  line.forEach((b, i) => {
    const a = line[Math.max(0, i - 1)];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * N * 1.5) + 1;
    for (let s = 0; s <= steps; s++) {
      for (let t = -1.15; t <= 1.15; t += 0.03) {
        const x = Math.floor((a.x + ((b.x - a.x) * s) / steps + nib.x * t) * N);
        const y = Math.floor((a.y + ((b.y - a.y) * s) / steps + nib.y * t) * N);
        if (x >= 0 && y >= 0 && x < N && y < N) grid[y * N + x] = 1;
      }
    }
  });
  return (u, v) => grid[Math.floor(v * N) * N + Math.floor(u * N)] === 1;
}
