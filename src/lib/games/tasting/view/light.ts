/** 三種光線的色盤。影子一律是「另一個顏色」，不是地板加黑。 */
import { Color, Vector3 } from 'three';
import type { ClerkId, Scene } from '../types';

export const CLERK: Record<ClerkId, string> = { jerky: '#e5281f', mochi: '#ff6f9f', milk: '#1f5be0', orange: '#ff7d12' };
/** 看穿時的線：黑底上要更亮、四個色相要拉得更開 */
export const BEAM: Record<ClerkId, string> = { jerky: '#ff2a3a', mochi: '#ff5fe0', milk: '#2f9bff', orange: '#ffa31a' };

export interface Light {
  /** 走道的棋盤兩色、落在影子裡的顏色 */
  mat: string; mat2: string; matShade: string;
  /** 走道外面那張大背景紙 */
  table: string; tableShade: string;
  /** 影子邊緣那一圈光暈（真的太陽邊緣會偏暖） */
  fringe: string;
  sun: string; sunPower: number; up: string; upPower: number; down: string; downPower: number;
  env: string; key: number;
  /** 櫥櫃燈 */
  glow: number; spill: number;
  /** 地板像壓克力，倒影有多清楚；倒影裡沒東西的地方看到什麼 */
  mirror: number; sky: string;
  night: number;
  vignette: string;
}

export const LIGHT: Record<Scene, Light> = {
  day: {
    mat: '#96ecd0', mat2: '#84e2c4', matShade: '#16809e', table: '#ffc51f', tableShade: '#f0702c', fringe: '#ffd76a',
    sun: '#fff0d2', sunPower: 1.24, up: '#ffe4f4', upPower: 0.4, down: '#ffae8a', downPower: 0.36, env: '#fffaf0', key: 1,
    glow: 0.14, spill: 0.2, mirror: 0.13, sky: '#fff6e0', night: 0, vignette: '#f0701c',
  },
  sale: {
    mat: '#fff0c4', mat2: '#ffe5a6', matShade: '#a2409c', table: '#e3101d', tableShade: '#840a46', fringe: '#ff9a3a',
    sun: '#ffe2ae', sunPower: 1.28, up: '#ffc8ee', upPower: 0.4, down: '#ff9a7a', downPower: 0.36, env: '#fff0d8', key: 1,
    glow: 0.26, spill: 0.16, mirror: 0.14, sky: '#fff0d8', night: 0, vignette: '#5d0a3c',
  },
  closing: {
    mat: '#4a5cc0', mat2: '#4354b4', matShade: '#1a1f5e', table: '#2b2f86', tableShade: '#131448', fringe: '#5b62d8',
    sun: '#7f8dff', sunPower: 0.16, up: '#6d78ff', upPower: 0.13, down: '#ff9a5a', downPower: 0.05, env: '#9fb0ff', key: 0.16,
    glow: 1, spill: 1.5, mirror: 0.42, sky: '#0b0c30', night: 1, vignette: '#050318',
  },
};

/** 太陽在左後方：影子往右前方拉長，食物逆光才會透 */
export const SUN = new Vector3(-0.62, 0.6, -0.48).normalize();
export const lin = (hex: string, k = 1) => { const c = new Color().setStyle(hex); return new Vector3(c.r, c.g, c.b).multiplyScalar(k); };
