/**
 * 台電電桿開放資料壓成的檔（public/pole，由 scripts/pole/pack.py 產生）。
 *
 * <字母>.bin：u16 圖數｜每張圖的編號 u16（PPQQ）｜每張幾根 u16｜u32 格子段長度｜格子段｜偏移段
 *   一張圖 800×500 公尺切成 10 公尺的格子，編號 = 欄 × 50 + 列；存的是和前一根的差，
 *   255 表示後面接一個 u16。同一格有好幾根的只留一根。
 *   偏移段每根一個位元組：高四位往東、低四位往北，查 STEP，是桿子實際位置離格子中心多遠。
 * far.bin：每個字母 100×100 個位元組，一張圖一個，√根數 × 4。
 */
import { BLOCKS, LETTERS } from './grid';

const STEP = [-100, -50, -30, -20, -14, -9, -5, -2, 2, 5, 9, 14, 20, 30, 50, 100];

export interface Pole {
  code: string;
  letter: string;
  /** 桿子實際的位置（塊內公尺） */
  u: number;
  v: number;
}

export interface Poles {
  letter: string;
  count: number;
  /** 圖的編號 → 從第幾根開始、到第幾根為止 */
  sheets: Map<number, [number, number]>;
  cells: Uint16Array;
  offsets: Uint8Array;
}

export function unpack(letter: string, buffer: ArrayBuffer): Poles {
  const view = new DataView(buffer);
  const n = view.getUint16(0, true);
  const sheets = new Map<number, [number, number]>();
  let count = 0;
  for (let i = 0; i < n; i++) {
    const size = view.getUint16(2 + n * 2 + i * 2, true);
    sheets.set(view.getUint16(2 + i * 2, true), [count, count + size]);
    count += size;
  }
  let at = 2 + n * 4;
  const end = at + 4 + view.getUint32(at, true);
  at += 4;
  const bytes = new Uint8Array(buffer);
  const cells = new Uint16Array(count);
  for (const [from, to] of sheets.values()) {
    for (let i = from, cell = 0; i < to; i++) {
      let step = bytes[at++];
      if (step === 255) { step = bytes[at] + bytes[at + 1] * 256; at += 2; }
      cells[i] = cell += step;
    }
  }
  if (at !== end || bytes.length !== end + count) throw new Error(`${letter}.bin 壞了`);
  return { letter, count, sheets, cells, offsets: bytes.subarray(end) };
}

const two = (n: number) => String(n).padStart(2, '0');

export function poleAt(poles: Poles, sheet: number, i: number): Pole {
  const cell = poles.cells[i], col = Math.floor(cell / 50), row = cell % 50, off = poles.offsets[i];
  const east = Math.floor(sheet / 100) * 800;
  const { west } = BLOCKS[poles.letter];
  return {
    letter: poles.letter,
    code: poles.letter + two(Math.floor(sheet / 100)) + two(sheet % 100)
      + String.fromCharCode(65 + Math.floor(col / 10), 65 + Math.floor(row / 10)) + (col % 10) + (row % 10),
    u: (east >= 80000 + west ? east - 80000 : east) + col * 10 + 5 + STEP[off >> 4],
    v: (sheet % 100) * 500 + row * 10 + 5 + STEP[off & 15],
  };
}

/** 照牌子找。資料裡沒有這一根就是 undefined */
export function find(poles: Poles, code: string): Pole | undefined {
  const sheet = Number(code.slice(1, 5));
  const cell = ((code.charCodeAt(5) - 65) * 10 + Number(code[7])) * 50 + (code.charCodeAt(6) - 65) * 10 + Number(code[8]);
  const [from, to] = poles.sheets.get(sheet) ?? [0, 0];
  for (let i = from; i < to; i++) if (poles.cells[i] === cell) return poleAt(poles, sheet, i);
  return undefined;
}

/** (u, v) 附近 reach 公尺內的桿子，近的在前 */
export function near(poles: Poles, u: number, v: number, reach: number): { pole: Pole; far: number }[] {
  const found: { pole: Pole; far: number }[] = [];
  // 牌子和實際位置最多可以差一百多公尺，所以多翻一圈
  const pad = reach + 150;
  for (let col = Math.floor((u - pad) / 800); col <= (u + pad) / 800; col++) {
    for (let row = Math.max(0, Math.floor((v - pad) / 500)); row <= Math.min(99, (v + pad) / 500); row++) {
      const sheet = ((col + 100) % 100) * 100 + row;
      const [from, to] = poles.sheets.get(sheet) ?? [0, 0];
      for (let i = from; i < to; i++) {
        const pole = poleAt(poles, sheet, i);
        const far = Math.hypot(pole.u - u, pole.v - v);
        if (far <= reach) found.push({ pole, far });
      }
    }
  }
  return found.sort((a, b) => a.far - b.far);
}

/** 跟同一個檔案要兩次，只下載一次；失敗的不記，下次再試 */
const cache = new Map<string, Promise<ArrayBuffer>>();
function get(name: string): Promise<ArrayBuffer> {
  let job = cache.get(name);
  if (!job) {
    job = fetch(`/pole/${name}.bin`).then((r) => {
      if (!r.ok) throw new Error(`${name}.bin ${r.status}`);
      return r.arrayBuffer();
    });
    job.catch(() => cache.delete(name));
    cache.set(name, job);
  }
  return job;
}
export const loadPoles = async (letter: string): Promise<Poles> => unpack(letter, await get(letter));
/** 每個字母一片 100×100，[圖的編號] = 0–255 */
export async function loadFar(): Promise<Map<string, Uint8Array>> {
  const all = new Uint8Array(await get('far'));
  return new Map(LETTERS.map((l, i) => [l, all.subarray(i * 10000, (i + 1) * 10000)]));
}
