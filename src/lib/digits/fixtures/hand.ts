import { BOARD, type Stroke } from '../ink';
import { polylines, resample } from '../path';

/** 測試用：一般人寫的 0–9，100×100 */
export const HAND = [
  'M55 12C25 8 18 40 20 60C22 88 50 94 66 80C86 62 84 22 60 13',
  'M52 10C51 35 50 60 48 90',
  'M26 30C30 10 62 6 68 26C74 46 40 66 26 88C44 86 60 88 78 88',
  'M28 20C40 6 68 8 66 26C64 40 50 46 42 48C62 46 76 56 72 72C68 92 38 94 26 80',
  'M50 10C42 28 32 44 20 60C40 58 60 58 80 57M58 36C58 56 57 74 55 94',
  'M34 14C32 28 30 38 29 48C48 38 72 44 72 64C72 88 42 94 26 82M34 14C48 15 60 14 72 12',
  'M62 10C38 22 24 46 26 68C28 92 66 96 70 72C72 52 40 48 28 66',
  'M24 16C42 15 60 15 76 14C66 38 54 62 46 92',
  'M66 22C56 6 30 10 32 28C34 46 72 50 70 72C68 94 30 94 30 72C30 52 64 44 68 26',
  'M68 24C52 6 26 18 30 38C34 56 62 50 68 28C68 50 64 72 58 92',
];
export const write = (path: string, size: number, turn = 0, slant = 0): Stroke[] =>
  polylines(path).map((s) =>
    resample(
      s.map((_, i) => {
        const x = s[i & ~1] - 50;
        const y = s[i | 1] - 50;
        const [X, Y] = [x * Math.cos(turn) - y * Math.sin(turn) - slant * y, x * Math.sin(turn) + y * Math.cos(turn)];
        return (BOARD - size) / 2 + (((i % 2 ? Y : X) + 50) * size) / 100;
      }),
      6,
    ),
  );
