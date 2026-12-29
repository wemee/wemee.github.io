/**
 * 拿手機當窗戶：鏡頭朝哪裡，就看到地板下（或天上）那個方向真的有什麼。
 * 用旋轉矩陣 Z(alpha)·X(beta)·Y(gamma) 把螢幕的右、上、背面轉到「東、北、上」，所以朝正下方也不會亂跳。
 */
import { createCompass, phoneHeading, turn } from './core';
import { label, rad, smooth, YELLOW, INK, type Ctx, type XY } from './figure';

type V3 = [number, number, number];
export interface Pose { right: V3; up: V3; out: V3 }
/** alpha 0 是螢幕上緣朝北。out 是手機背面（鏡頭）朝的方向 */
export function poseOf(alpha: number, beta: number, gamma: number): Pose {
  const a = rad(alpha), b = rad(beta), g = rad(gamma), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  return {
    right: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    up: [-sa * cb, ca * cb, sb],
    out: [-(ca * sg + sa * sb * cg), -(sa * sg - ca * sb * cg), -cb * cg],
  };
}
export const toVec = (heading: number, alt: number): V3 => { const h = rad(heading), a = rad(alt); return [Math.sin(h) * Math.cos(a), Math.cos(h) * Math.cos(a), Math.sin(a)]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 這個方向在螢幕上哪裡；在背後回 null。focal 是「一弧度幾 px」 */
export function project(p: Pose, d: V3, W: number, H: number, focal: number): XY | null {
  const z = dot(p.out, d); if (z < 0.05) return null;
  return { x: W / 2 + (dot(p.right, d) / z) * focal, y: H / 2 - (dot(p.up, d) / z) * focal };
}

/** 聽手機的方向。磁北和真北、iPhone 的起算點都在 createCompass 裡處理，這裡只借它算出「差多少」 */
export function watchPose(listen: (p: Pose) => void): () => void {
  const compass = createCompass(); let off = 0;
  const hear = (e: DeviceOrientationEvent) => {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    const now = compass(e as DeviceOrientationEvent & { webkitCompassHeading?: number }), raw = phoneHeading(e.alpha, e.beta);
    if (now !== null && raw !== null) off = turn(raw, now);
    listen(poseOf(e.alpha - off, e.beta, e.gamma));
  };
  // Android 兩種事件都會來，只聽對著北的那種；沒有的話（iPhone）聽普通的。沒有羅盤的機器會先丟一個空的過來，那個不算
  let absolute = false;
  const strong = (e: Event) => { if ((e as DeviceOrientationEvent).alpha == null) return; absolute = true; hear(e as DeviceOrientationEvent); }, weak = (e: Event) => { if (!absolute) hear(e as DeviceOrientationEvent); };
  addEventListener('deviceorientationabsolute', strong); addEventListener('deviceorientation', weak);
  return () => { removeEventListener('deviceorientationabsolute', strong); removeEventListener('deviceorientation', weak); };
}

export interface Seen {
  sun: { heading: number; alt: number }; moon: { heading: number; alt: number };
  /** 魚眼那張圖的像素，直接拿來查那個方向是什麼顏色 */
  under: ImageData; sky: string;
  /** 標題底下、說明上面。字只寫在中間 */
  top: number; bottom: number;
  marks: { text: string; heading: number; alt: number; bright: boolean }[];
  drawMoon(p: XY, r: number): void; drawSun(p: XY): void;
}
const small = typeof document === 'undefined' ? null : document.createElement('canvas');
export function drawWindow(ctx: Ctx, W: number, H: number, p: Pose, s: Seen) {
  const focal = Math.max(W, H) * 0.62, w = Math.ceil(W / 5), h = Math.ceil(H / 5), c = small!;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  ctx.fillStyle = s.sky; ctx.fillRect(0, 0, W, H);
  const g = c.getContext('2d')!, img = g.createImageData(w, h), out = img.data, src = s.under.data, N = s.under.width;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = ((i + 0.5) * 5 - W / 2) / focal, y = (H / 2 - (j + 0.5) * 5) / focal;
    const e = p.out[0] + p.right[0] * x + p.up[0] * y, n = p.out[1] + p.right[1] * x + p.up[1] * y, u = p.out[2] + p.right[2] * x + p.up[2] * y;
    if (u >= 0) continue;
    const flat = Math.hypot(e, n), r = 1 - Math.atan2(-u, flat) / (Math.PI / 2), k = (j * w + i) * 4;
    const px = Math.min(N - 1, Math.max(0, Math.floor(((flat ? (e / flat) * r : 0) * 0.5 + 0.5) * N))), py = Math.min(N - 1, Math.max(0, Math.floor((0.5 - (flat ? (n / flat) * r : 0) * 0.5) * N))), q = (py * N + px) * 4;
    out[k] = src[q]; out[k + 1] = src[q + 1]; out[k + 2] = src[q + 2]; out[k + 3] = 255 * Math.min(1, -u * 40);
  }
  g.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(c, 0, 0, w * 5, h * 5);
  const at = (heading: number, alt: number) => project(p, toVec(heading, alt), W, H, focal);
  // 地平線
  ctx.beginPath(); let pen = false;
  for (let a = 0; a <= 360; a += 4) { const q = at(a, 0); if (!q) { pen = false; continue; } if (pen) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); pen = true; }
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke();
  for (const [i, t] of ['北', '東', '南', '西'].entries()) { const q = at(i * 90, 4); if (q) label(ctx, t, q.x, q.y, { size: 24, align: 'center' }); }
  const sun = at(s.sun.heading, s.sun.alt), moon = at(s.moon.heading, s.moon.alt);
  if (sun) s.drawSun(sun); if (moon) { s.drawMoon(moon, 18); label(ctx, '月亮', moon.x, moon.y + 32, { size: 16, align: 'center' }); }
  for (const m of s.marks) { const q = at(m.heading, m.alt); if (!q || q.x < -40 || q.x > W + 40 || q.y < s.top || q.y > s.bottom - 30) continue; ctx.beginPath(); ctx.arc(q.x, q.y, 6, 0, 7); ctx.fillStyle = m.bright ? '#fff' : YELLOW; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); label(ctx, m.text, q.x, q.y + 20, { size: 17, align: 'center' }); }
  // 標題和說明後面暗一點，才看得清楚
  const veil = (y: number, end: number) => { const v = ctx.createLinearGradient(0, y, 0, end); v.addColorStop(0, '#17193acc'); v.addColorStop(1, '#17193a00'); ctx.fillStyle = v; ctx.fillRect(0, Math.min(y, end), W, Math.abs(end - y)); };
  veil(0, s.top + 30); veil(H, s.bottom - 60);
  // 太陽不在畫面裡就給箭頭
  if (!sun || sun.x < 0 || sun.x > W || sun.y < 0 || sun.y > H) {
    const v = toVec(s.sun.heading, s.sun.alt), a = Math.atan2(-dot(p.up, v), dot(p.right, v)), r = Math.min(W, H) * 0.36, x = W / 2 + Math.cos(a) * r, y = H / 2 + Math.sin(a) * r;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-12, -18); ctx.lineTo(-12, 18); ctx.closePath(); ctx.fillStyle = YELLOW; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore();
    label(ctx, '太陽', x - Math.cos(a) * 34, y - Math.sin(a) * 34, { size: 18, align: 'center' });
  }
}
/** 正對著太陽了嗎 */
export const facing = (p: Pose, heading: number, alt: number) => smooth(dot(p.out, toVec(heading, alt)), 0.955, 0.995);
