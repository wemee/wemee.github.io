/** 畫貼圖和做圓角薄片的小工具，場景、客人、檯面上的東西共用 */
import * as THREE from 'three';
import { createRng } from '@/lib/kit';

export const rng = createRng(28);
export const between = (a: number, b: number) => rng.range(a, b);

export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, color = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
export function blot(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${color},${alpha})`);
  g.addColorStop(0.55, `rgba(${color},${alpha * 0.6})`);
  g.addColorStop(1, `rgba(${color},0)`);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** 一塊圓角、鼓鼓的薄片。rim 是邊緣的波浪，bump 是表面的起伏 */
export function pad(w: number, l: number, t: number, o: { corner?: number; rim?: number; waves?: number; bump?: number; seed?: number } = {}) {
  const { corner = 0.7, rim = 0, waves = 17, bump = 0, seed = 0 } = o;
  const around = 160, rings = 22;
  const c = Math.min(corner, w / 2, l / 2);
  const [a, b] = [w / 2 - c, l / 2 - c];
  const arc = (Math.PI / 2) * c;
  const total = 4 * (a + b + arc);
  const edge = (s: number): [number, number] => {
    let d = s * total;
    for (let k = 0; k < 4; k++) {
      const [px, py] = [k === 0 || k === 3 ? 1 : -1, k < 2 ? 1 : -1];
      const [run, turnAt] = [2 * (k % 2 ? a : b), k * 90];
      if (d <= run) return k === 0 ? [w / 2, -b + d] : k === 1 ? [a - d, l / 2] : k === 2 ? [-w / 2, b - d] : [-a + d, -l / 2];
      d -= run;
      if (d <= arc) {
        const g = ((turnAt * Math.PI) / 180) + d / c;
        return [a * px + c * Math.cos(g), b * py + c * Math.sin(g)];
      }
      d -= arc;
    }
    return [w / 2, -b];
  };
  const spot: number[] = [], uv: number[] = [], index: number[] = [];
  for (const side of [1, -1])
    for (let j = 0; j <= rings; j++) {
      const r = 1 - (1 - j / rings) ** 2.2;
      for (let i = 0; i < around; i++) {
        const [ex, ey] = edge(i / around);
        const g = (i / around) * Math.PI * 2;
        const wave = 1 + (rim / w) * r ** 6 * (Math.sin(g * waves + seed) + Math.sin(g * Math.round(waves * 1.7) + seed * 3) * 0.6);
        const [x, y] = [ex * r * wave, ey * r];
        const lump = bump * (Math.sin(x * 1.7 + seed) * Math.sin(y * 1.1 + seed * 2) + 0.5 * Math.sin(x * 4.1 + y * 2.3 + seed)) * (1 - r ** 8);
        spot.push(x, y, side * (t / 2) * Math.max(1 - r ** 9, 0) ** 0.55 + lump);
        uv.push(x / w + 0.5, y / l + 0.5);
      }
    }
  const row = (rings + 1) * around;
  for (const s of [0, 1])
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < around; i++) {
        const [p, n] = [s * row + j * around + i, s * row + j * around + ((i + 1) % around)];
        const quad = [p, p + around, n, n, p + around, n + around];
        index.push(...(s ? quad.reverse() : quad));
      }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(spot, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
