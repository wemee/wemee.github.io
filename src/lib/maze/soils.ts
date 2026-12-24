/** 六種土。後五種就是舊版的五個配色主題，換成同一種光線下的材質。 */
import type { Soil } from './ground';

export type SoilId = 'red' | 'dark' | 'light' | 'blueprint' | 'matrix' | 'sepia';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as Soil['top'];
const water = (...hex: [string, string, string, string, string, string]) => hex.map(rgb) as unknown as Soil['water'];

export interface SoilInfo {
  id: SoilId;
  name: string;
  soil: Soil;
  /** 寫在土上的字、和字相反的顏色 */
  ink: string;
  paper: string;
  /** 畫在上面的線：亮的那個、暗的那個 */
  chalk: string;
  shade: string;
  top: string;
  dug: string;
  /** 寫在槽裡的字 */
  onDug: string;
  /** 選單上的小色塊用 */
  wet: string;
}

/** 深色的土，字是淺的 */
const DARK: SoilId[] = ['dark', 'blueprint', 'matrix'];

const make = (id: SoilId, name: string, top: string, floor: string, face: string, fresh: string, grain: number, foam: string, ink: string, paper: string, letter: string, stops: Parameters<typeof water>): SoilInfo => ({
  id, name, top, ink, paper, chalk: DARK.includes(id) ? ink : paper, shade: DARK.includes(id) ? paper : ink, dug: floor, onDug: id === 'red' ? paper : ink, wet: stops[2],
  soil: { top: rgb(top), floor: rgb(floor), face: rgb(face), fresh: rgb(fresh), foam: rgb(foam), ink: rgb(ink), letter: rgb(letter), grain, water: water(...stops) },
});

export const SOILS: SoilInfo[] = [
  make('red', '紅土', '#db7350', '#a8452f', '#8f3524', '#e39a6a', 1, '#fbfff2', '#3a120b', '#fff3e4', '#14206a',
    ['#d9f7dc', '#7fe0c8', '#2bb3c0', '#1577b0', '#253f8f', '#2a1a55']),
  make('dark', '柏油', '#3a3f47', '#23272d', '#1b1e23', '#5d6570', 0.9, '#ffffff', '#f4f1ea', '#1b1e23', '#ffb43c',
    ['#fff3a8', '#ffc24a', '#ff8a3c', '#ec4d4a', '#a8327a', '#4b2a8a']),
  make('light', '白瓷', '#f3f1ec', '#d5d1c8', '#bdb8ad', '#fffdf8', 0.15, '#ffffff', '#23262e', '#ffffff', '#2456b4',
    ['#cfeaf7', '#8cc8ec', '#4a97db', '#2a63c0', '#1f3c94', '#161f56']),
  make('blueprint', '藍圖', '#17407f', '#0e2c5c', '#0a2248', '#3f74bd', 0.25, '#ffffff', '#e6f0ff', '#0a2248', '#a9cfff',
    ['#ffffff', '#cfe4ff', '#8fc0ff', '#ffd166', '#f79a4b', '#d9503f']),
  make('matrix', '終端機', '#08130b', '#0d2413', '#0a1a0e', '#1f5c30', 0.3, '#eafff0', '#7dff9e', '#04110a', '#2fe05c',
    ['#d8ffe0', '#8dff9f', '#35f062', '#12b845', '#0b7a35', '#0a4a2c']),
  make('sepia', '古紙', '#ecdcb9', '#cfb88a', '#b59a68', '#f7ecd2', 0.6, '#fffaf0', '#3f2a14', '#fff9ea', '#2f5a6e',
    ['#e6efd0', '#aecfae', '#6da598', '#3f7685', '#34506e', '#33304f']),
];

/** 離水源 d 步的顏色；和 shader 裡的 ramp 同一條 */
export function wetColor({ water }: Soil, d: number, deepest: number): string {
  const t = Math.sqrt(Math.min(d / deepest, 1)) * 5;
  const i = Math.min(Math.floor(t), 4);
  const k = t - i;
  const mix = [0, 1, 2].map((c) => Math.round((water[i][c] + (water[i + 1][c] - water[i][c]) * k * k * (3 - 2 * k)) * 255));
  return `rgb(${mix.join()})`;
}
