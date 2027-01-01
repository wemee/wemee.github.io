/** 三種光線的色盤。影子一律是「另一個顏色」，不是地板加黑。 */
import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, Vector3 } from 'three';
import { createRng } from '@/lib/kit/rng';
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
  /** 殺價時走道外面那張背景的放射兩色 */
  burst: [string, string];
}

export const LIGHT: Record<Scene, Light> = {
  day: {
    mat: '#96ecd0', mat2: '#84e2c4', matShade: '#16809e', table: '#ffc51f', tableShade: '#f0702c', fringe: '#ffd76a',
    sun: '#fff0d2', sunPower: 1.24, up: '#ffe4f4', upPower: 0.4, down: '#ffae8a', downPower: 0.36, env: '#fffaf0', key: 1,
    glow: 0.14, spill: 0.2, mirror: 0.13, sky: '#fff6e0', night: 0, vignette: '#f0701c', burst: ['#ffae00', '#ffe94d'],
  },
  sale: {
    mat: '#fff0c4', mat2: '#ffe5a6', matShade: '#a2409c', table: '#e3101d', tableShade: '#840a46', fringe: '#ff9a3a',
    sun: '#ffe2ae', sunPower: 1.28, up: '#ffc8ee', upPower: 0.4, down: '#ff9a7a', downPower: 0.36, env: '#fff0d8', key: 1,
    glow: 0.26, spill: 0.16, mirror: 0.14, sky: '#fff0d8', night: 0, vignette: '#5d0a3c', burst: ['#c00b3c', '#ff3d1c'],
  },
  closing: {
    mat: '#7c93ab', mat2: '#71879f', matShade: '#1a1f5e', table: '#5b6c88', tableShade: '#131448', fringe: '#5b62d8',
    sun: '#7f9dff', sunPower: 0.03, up: '#5f8cff', upPower: 0.055, down: '#3a5aa0', downPower: 0.02, env: '#9fc4ff', key: 0.1,
    glow: 0.9, spill: 1.25, mirror: 1.05, sky: '#03060c', night: 1, vignette: '#04060f', burst: ['#ffae00', '#ffe94d'],
  },
};

/** 太陽在左後方：影子往右前方拉長，食物逆光才會透 */
export const SUN = new Vector3(-0.62, 0.6, -0.48).normalize();
export const lin = (hex: string, k = 1) => { const c = new Color().setStyle(hex); return new Vector3(c.r, c.g, c.b).multiplyScalar(k); };

export const halfTexture = (data: Float32Array, w: number, h: number) => {
  const out = new Uint16Array(data.length); for (let i = 0; i < data.length; i++) out[i] = DataUtils.toHalfFloat(data[i]);
  const t = new DataTexture(out, w, h, RGBAFormat, HalfFloatType); t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
};

/**
 * 水面的貼圖，可以無縫接：r＝光穿過水面聚出來的紋（真的丟光子下去），gb＝水面斜率，a＝起伏。
 * 半精度浮點：8 位元的斜率拿去推開光圖，會看到一格一格的摩爾紋。
 */
export function water(): DataTexture {
  const N = 192, M = 384, rng = createRng(3), TAU = Math.PI * 2;
  const waves = Array.from({ length: 18 }, () => {
    const g = rng.range(0, TAU), k = rng.range(1.4, 6.5), kx = Math.round(Math.cos(g) * k), ky = Math.round(Math.sin(g) * k);
    return { kx, ky, a: 1 / (Math.hypot(kx, ky) || 1) ** 1.25, p: rng.range(0, 6.28) };
  });
  const high = new Float32Array(N * N), dx = new Float32Array(N * N), dy = new Float32Array(N * N), lens = new Float32Array(N * N);
  const sin = Float32Array.from({ length: N }, (_, i) => Math.sin((i / N) * TAU)), cos = Float32Array.from({ length: N }, (_, i) => Math.cos((i / N) * TAU));
  for (const w of waves) {
    const sp = Math.sin(w.p), cp = Math.cos(w.p);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = (((w.kx * x + w.ky * y) % N) + N) % N, i = y * N + x, s = sin[k] * cp + cos[k] * sp, c = cos[k] * cp - sin[k] * sp;
      high[i] += s * w.a; dx[i] += c * w.a * w.kx; dy[i] += c * w.a * w.ky;
    }
  }
  const wrap = (v: number) => ((v % N) + N) % N, bend = (N / 256) * 2.5;
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    const i = (((y * N) / M) | 0) * N + (((x * N) / M) | 0), px = wrap((x / M) * N + dx[i] * bend), py = wrap((y / M) * N + dy[i] * bend), qx = px | 0, qy = py | 0, gx = px - qx, gy = py - qy;
    lens[(qy % N) * N + (qx % N)] += (1 - gx) * (1 - gy); lens[(qy % N) * N + ((qx + 1) % N)] += gx * (1 - gy);
    lens[((qy + 1) % N) * N + (qx % N)] += (1 - gx) * gy; lens[((qy + 1) % N) * N + ((qx + 1) % N)] += gx * gy;
  }
  // 光子一顆一顆丟會留下格子紋，推近就看得到：抹平兩次
  const soft = new Float32Array(N * N);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += lens[((y + j + N) % N) * N + ((x + i + N) % N)] * (2 - Math.abs(i)) * (2 - Math.abs(j)); soft[y * N + x] = v / 16; }
    lens.set(soft);
  }
  const out = new Float32Array(N * N * 4), top = waves.reduce((s, w) => s + w.a, 0) * 0.5, per = (M / N) ** 2;
  for (let i = 0; i < N * N; i++) { out[i * 4] = Math.min(1, (lens[i] / per) * 0.3); out[i * 4 + 1] = 0.5 + dx[i] * 0.09; out[i * 4 + 2] = 0.5 + dy[i] * 0.09; out[i * 4 + 3] = 0.5 + (high[i] / top) * 0.5; }
  const t = halfTexture(out, N, N); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 4; return t;
}
