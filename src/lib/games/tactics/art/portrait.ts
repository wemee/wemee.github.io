/** 劇本上的大頭照與班底的全身照，跟台上用同一套畫法 */
import { HEADS, type Role } from './heads';
import { drawPuppet, rest } from './puppet';

const sheet = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const g = canvas.getContext('2d')!;
  g.scale(dpr, dpr);
  return { canvas, g, dpr };
};

/** 帽子各有各的高度，所以每個人往下挪的距離不同 */
const HAT: Record<Role, number> = { hero: 0, blade: 8, spear: 8, dart: 10, ram: 0, palm: 6, spin: 10, bomb: 0 };
export function face(role: Role, size: number): HTMLCanvasElement {
  const { canvas, g } = sheet(size, size);
  const s = size / (74 + HAT[role]);
  g.translate(size / 2, size + 3 * s);
  g.scale(s, s);
  HEADS[role](g, 0, 'calm');
  return canvas;
}

export function figure(role: Role, height: number): HTMLCanvasElement {
  // 兵器伸得比身體遠，左右和頭頂都要多留
  const { canvas, g, dpr } = sheet(height, height);
  const s = height / 200;
  g.translate(height / 2, height - 6 * s);
  g.scale(s, s);
  drawPuppet(g, role, 2, rest(role), s * dpr);
  return canvas;
}
