/**
 * 路面座標（沿路 s、往圈內 d）和畫面座標的換算。
 * unroll 從 0 到 1，就是把圓環在最上面剪一刀、慢慢攤平成一直線：彎曲程度降到零，
 * 圈內的底片跟著變成一張往上捲的記錄紙。車、路、底片共用同一個換算，所以攤到一半也是對的。
 */
import { RING } from './RingCore';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface View {
  /** 路中線最下面那一點，畫面 px */
  anchorX: number;
  anchorY: number;
  /** 一公尺幾 px */
  ppm: number;
  /** 曲率（1／半徑），攤平後是 0 */
  kappa: number;
  /** 底片從路中線往內多少 px 開始、總共多深、涵蓋幾秒 */
  filmStart: number;
  filmDepth: number;
  filmSeconds: number;
  unroll: number;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** 路肩到護欄的半寬，公尺 */
export const HALF_ROAD = 2.9;

export function createView(box: Box, unroll: number, margin = 26): View {
  const cx = box.left + box.width / 2;
  // 圓環
  const outer = Math.min(box.width, box.height) / 2 - margin;
  // 外緣＝半徑＋半條路，一公尺幾 px 又由半徑決定，直接解出來
  const ppm0 = outer / (RING / (2 * Math.PI) + HALF_ROAD);
  const radius = (ppm0 * RING) / (2 * Math.PI);
  const cy = box.top + box.height / 2;
  const start0 = (HALF_ROAD + 0.9) * ppm0;
  const depth0 = radius * 0.64 - start0;
  // 攤平
  const ppm1 = (box.width - 8) / RING;
  const start1 = (HALF_ROAD + 1.5) * ppm1;
  const bottom = box.top + box.height - margin - HALF_ROAD * ppm1 - 8;
  const depth1 = Math.max(bottom - start1 - box.top - 56, 80);

  // 攤到一半的弧比圓環寬，順著弧的弦長縮，才不會衝出舞台
  const turn = (1 - unroll) * 2 * Math.PI;
  const spread = turn > Math.PI ? 2 / turn : turn > 0.01 ? (2 * Math.sin(turn / 2)) / turn : 1;
  const ppm = Math.min(mix(ppm0, ppm1, unroll), (box.width - 8) / (RING * spread));
  return {
    anchorX: cx,
    anchorY: mix(cy + radius, bottom, unroll),
    ppm,
    kappa: turn / (ppm * RING),
    filmStart: mix(start0, start1, unroll),
    filmDepth: mix(depth0, depth1, unroll),
    filmSeconds: mix(Math.min(depth0 / 1.35, 135), Math.min(depth1 / 1.9, 300), unroll),
    unroll,
  };
}

export interface Placed {
  x: number;
  y: number;
  /** 車頭方向 */
  dx: number;
  dy: number;
}

/** 路上 x 公尺、往內 d 公尺的地方在畫面哪裡。車往右、往上繞：台灣靠右走，圓環是逆時針 */
export function place(view: View, x: number, d = 0): Placed {
  const s = (((x % RING) + RING) % RING - RING / 2) * view.ppm;
  const inward = d * view.ppm;
  if (view.kappa < 1e-6) return { x: view.anchorX + s, y: view.anchorY - inward, dx: 1, dy: 0 };
  const rho = 1 / view.kappa;
  const angle = s * view.kappa;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  return {
    x: view.anchorX + (rho - inward) * sin,
    y: view.anchorY - rho + (rho - inward) * cos,
    dx: cos,
    dy: -sin,
  };
}
