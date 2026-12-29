/** 人：站著指、飛著掉、從頭頂往下看、只露一顆頭。同一套線條，五幕共用。 */
export const INK = '#17193a', SKIN = '#ffb98a', YELLOW = '#ffd23f', PINK = '#ff9ecb', ORANGE = '#ff7a4d', NIGHT = '#17193a', SKYFUL = '#ffdd9e', SOIL = '#ad2f1c', GRASS = '#2f8a5b', TEAL = '#3bb8a5', HAIR = '#8c3b2e';
export const FACE = "'Chiron GoRound TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number, a: number, b: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rad = (deg: number) => (deg * Math.PI) / 180;
export type Ctx = CanvasRenderingContext2D;
export interface XY { x: number; y: number }

export interface Skin { hair: string; shirt: string; pants: string; style?: 'short' | 'curly' | 'cap' }
export const ME: Skin = { hair: HAIR, shirt: YELLOW, pants: TEAL };
export const AUNTIE: Skin = { hair: '#5b3b8c', shirt: PINK, pants: '#6a4a9c', style: 'curly' };
export const VENDOR: Skin = { hair: '#3a2b2b', shirt: '#4aa3d8', pants: '#2c3f6b', style: 'cap' };
/** 寬螢幕：說明放畫面右邊。直拿的平板照手機排。要和 point.css 的 @media 一致 */
export const isWide = () => innerWidth > 700 && innerWidth >= innerHeight;
export type Mouth = 'line' | 'o' | 'wide' | 'smile';

function limb(ctx: Ctx, u: number, line: number, pts: number[][], w: number, color: string) {
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * u, y * u) : ctx.moveTo(x * u, y * u)));
  ctx.strokeStyle = INK; ctx.lineWidth = w * u + line * 2; ctx.stroke(); ctx.strokeStyle = color; ctx.lineWidth = w * u; ctx.stroke();
}
/** 頭，臉朝右。原點在頭的正中間 */
function headTo(ctx: Ctx, u: number, line: number, s: Skin, mouth: Mouth, shut = false) {
  ctx.strokeStyle = INK; ctx.lineWidth = line;
  if (s.style === 'curly') { ctx.fillStyle = s.hair; for (const [x, y, r] of [[-0.12, 0.02, 0.07], [-0.12, -0.08, 0.075], [-0.04, -0.14, 0.075], [0.05, -0.13, 0.065]]) { ctx.beginPath(); ctx.arc(x * u, y * u, r * u, 0, 7); ctx.fill(); ctx.stroke(); } }
  ctx.beginPath(); ctx.arc(0, 0, 0.125 * u, 0, 7); ctx.fillStyle = SKIN; ctx.fill(); ctx.stroke();
  if (s.style === 'cap') {
    ctx.beginPath(); ctx.arc(-0.005 * u, -0.02 * u, 0.132 * u, Math.PI * 0.98, Math.PI * 1.98); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.08 * u, -0.04 * u); ctx.lineTo(0.2 * u, -0.03 * u); ctx.lineWidth = 0.035 * u + line; ctx.stroke(); ctx.lineWidth = line;
  } else {
    ctx.beginPath(); ctx.arc(-0.012 * u, -0.012 * u, 0.137 * u, Math.PI * 0.72, Math.PI * 1.82); ctx.quadraticCurveTo(0.02 * u, -0.05 * u, -0.05 * u, 0.02 * u); ctx.closePath(); ctx.fillStyle = s.hair; ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = INK;
  if (shut) { ctx.beginPath(); ctx.moveTo(0.05 * u, 0); ctx.lineTo(0.09 * u, 0.005 * u); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(0.07 * u, 0, 0.014 * u, 0, 7); ctx.fill(); }
  ctx.beginPath(); ctx.moveTo(0.122 * u, 0.01 * u); ctx.lineTo(0.155 * u, 0.04 * u); ctx.lineTo(0.115 * u, 0.05 * u); ctx.fillStyle = SKIN; ctx.fill(); ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath();
  if (mouth === 'o') { ctx.arc(0.075 * u, 0.078 * u, 0.016 * u, 0, 7); ctx.fill(); }
  else if (mouth === 'wide') { ctx.ellipse(0.07 * u, 0.078 * u, 0.034 * u, 0.028 * u, 0, 0, 7); ctx.fill(); }
  else if (mouth === 'smile') { ctx.arc(0.065 * u, 0.055 * u, 0.034 * u, 0.2, 2.2); ctx.stroke(); }
  else { ctx.moveTo(0.05 * u, 0.075 * u); ctx.lineTo(0.09 * u, 0.07 * u); ctx.stroke(); }
}
/** 指著右邊的手，肩膀在原點。手掌故意畫很大 */
function pointing(ctx: Ctx, u: number, line: number, s: Skin) {
  limb(ctx, u, line, [[0, 0], [0.34, 0]], 0.075, SKIN); limb(ctx, u, line, [[0, 0], [0.12, 0]], 0.1, s.shirt);
  ctx.beginPath(); ctx.roundRect(0.33 * u, -0.055 * u, 0.13 * u, 0.13 * u, 0.045 * u); ctx.fillStyle = SKIN; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = line; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(0.36 * u, -0.062 * u, 0.27 * u, 0.062 * u, 0.031 * u); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0.4 * u, 0.03 * u); ctx.lineTo(0.455 * u, 0.03 * u); ctx.stroke();
}
const begin = (ctx: Ctx, x: number, y: number) => { ctx.save(); ctx.translate(x, y); ctx.lineCap = ctx.lineJoin = 'round'; ctx.setLineDash([]); };

export interface Pose { arm: number; time: number; mouth?: Mouth; skin?: Skin; flip?: boolean; look?: number; back?: 'down' | 'up'; shut?: boolean }
/** 站著，腳在 (x, y)，高 u。arm 是手往下幾度 */
export function person(ctx: Ctx, x: number, y: number, u: number, o: Pose) {
  const line = Math.max(2, u * 0.022), s = o.skin ?? ME, breathe = Math.sin(o.time * 2.4) * 0.006;
  begin(ctx, x, y); if (o.flip) ctx.scale(-1, 1);
  limb(ctx, u, line, [[-0.07, -0.34], [-0.09, -0.05]], 0.085, s.pants); limb(ctx, u, line, [[0.05, -0.34], [0.07, -0.05]], 0.085, s.pants);
  limb(ctx, u, line, [[-0.09, -0.03], [-0.04, -0.03]], 0.05, '#fff'); limb(ctx, u, line, [[0.07, -0.03], [0.13, -0.03]], 0.05, '#fff');
  limb(ctx, u, line, o.back === 'up' ? [[-0.09, -0.6], [-0.2, -0.72], [-0.17, -0.9]] : [[-0.09, -0.6], [-0.17, -0.45], [-0.13, -0.33]], 0.06, SKIN);
  limb(ctx, u, line, [[-0.01, -0.58 + breathe], [-0.01, -0.38]], 0.24, s.shirt);
  ctx.save(); ctx.translate(0.01 * u, (-0.79 + breathe) * u); ctx.rotate(rad(o.look ?? Math.min(60, Math.max(-50, o.arm)) * 0.45)); headTo(ctx, u, line, s, o.mouth ?? 'line', o.shut); ctx.restore();
  ctx.translate(0, (-0.62 + breathe) * u); ctx.rotate(rad(o.arm)); pointing(ctx, u, line, s);
  ctx.restore();
}

/** 手指在前面、整個人往右飛。肚子在 (x, y)，angle 是往下幾度 */
export function diver(ctx: Ctx, x: number, y: number, u: number, angle: number, o: { time: number; mouth?: Mouth; kick?: number; skin?: Skin; shut?: boolean }) {
  const line = Math.max(2, u * 0.022), s = o.skin ?? ME, k = Math.sin(o.time * 17) * 0.05 * (o.kick ?? 1);
  begin(ctx, x, y); ctx.rotate(rad(angle));
  limb(ctx, u, line, [[-0.24, 0.05], [-0.4, 0.09 - k * 0.5], [-0.58, 0.04 - k]], 0.085, s.pants); limb(ctx, u, line, [[-0.24, 0], [-0.42, -0.02 + k * 0.5], [-0.6, -0.05 + k]], 0.085, s.pants);
  limb(ctx, u, line, [[-0.6, 0.03 - k], [-0.63, 0.06 - k]], 0.05, '#fff'); limb(ctx, u, line, [[-0.62, -0.06 + k], [-0.65, -0.03 + k]], 0.05, '#fff');
  limb(ctx, u, line, [[0, 0.06], [-0.18, 0.17], [-0.32, 0.13 + k * 0.4]], 0.06, SKIN);
  limb(ctx, u, line, [[0, 0.02], [-0.2, 0.02]], 0.24, s.shirt);
  ctx.save(); ctx.translate(0.18 * u, -0.08 * u); headTo(ctx, u, line, s, o.mouth ?? 'wide', o.shut); ctx.restore();
  ctx.translate(0.02 * u, 0.09 * u); pointing(ctx, u, line, s);
  ctx.restore();
}

/** 從頭頂看下去，手指著 heading（往上是北，順時針） */
export function above(ctx: Ctx, x: number, y: number, u: number, heading: number, time: number) {
  const line = Math.max(2, u * 0.03), k = Math.sin(time * 2.4) * 0.01;
  begin(ctx, x, y); ctx.rotate(rad(heading - 90));
  limb(ctx, u, line, [[0.16, -0.1], [0.24, -0.1]], 0.09, '#fff'); limb(ctx, u, line, [[0.16, 0.1], [0.24, 0.1]], 0.09, '#fff');
  limb(ctx, u, line, [[0, -0.23], [-0.06, -0.32], [0.05, -0.36]], 0.09, SKIN);
  limb(ctx, u, line, [[0, -0.2], [0, 0.2]], 0.22, YELLOW);
  ctx.save(); ctx.translate(0.02 * u, 0.2 * u); ctx.scale(1.15, 1.15); pointing(ctx, u, line, ME); ctx.restore();
  ctx.beginPath(); ctx.moveTo(0.2 * u, -0.03 * u); ctx.lineTo(0.27 * u, 0); ctx.lineTo(0.2 * u, 0.03 * u); ctx.fillStyle = SKIN; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = line; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, (0.21 + k) * u, 0, 7); ctx.fillStyle = HAIR; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(-0.03 * u, 0, 0.05 * u, 0.6, 5); ctx.stroke();
  ctx.restore();
}

const HEADS = ['#8c3b2e', '#2b2a4a', '#d98a2b', '#5b3b8c', '#1f6f78', '#f0c04a'];
/** 一顆頭，i 決定頭髮顏色 */
export function head(ctx: Ctx, x: number, y: number, r: number, i: number, mouth: Mouth, tilt = 0) {
  begin(ctx, x, y); ctx.rotate(tilt); headTo(ctx, r * 8, Math.max(1.5, r * 0.16), { ...ME, hair: HEADS[i % HEADS.length], style: i % 5 === 3 ? 'curly' : 'short' }, mouth); ctx.restore();
}

export function label(ctx: Ctx, text: string, x: number, y: number, o: { size?: number; align?: CanvasTextAlign; color?: string; back?: string; wide?: number } = {}) {
  const { size = 17, align = 'left', color = '#fff', back = INK, wide } = o;
  ctx.font = `800 ${size}px ${FACE}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const w = ctx.measureText(text).width, left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  const dx = wide ? Math.max(8 - left, 0) - Math.max(left + w - wide + 8, 0) : 0;
  ctx.lineWidth = 5; ctx.strokeStyle = back; ctx.strokeText(text, x + dx, y); ctx.fillStyle = color; ctx.fillText(text, x + dx, y);
}
/** 說話的泡泡，尖角指著 (x, y) */
export function bubble(ctx: Ctx, text: string, x: number, y: number, o: { size?: number; wide: number; below?: boolean } ) {
  const size = o.size ?? 19; ctx.font = `800 ${size}px ${FACE}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 26, h = size + 20, side = o.below ? 1 : -1, cx = Math.min(o.wide - w / 2 - 10, Math.max(w / 2 + 10, x)), cy = y + side * (h / 2 + 12);
  ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 14); ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); ctx.fill();
  const edge = cy - side * (h / 2), nx = Math.min(cx + w / 2 - 16, Math.max(cx - w / 2 + 16, x));
  ctx.beginPath(); ctx.moveTo(nx - 8, edge); ctx.lineTo(x, y); ctx.lineTo(nx + 8, edge); ctx.stroke(); ctx.fill(); ctx.fillRect(nx - 7, edge + (side > 0 ? 0 : -4), 14, 4);
  ctx.fillStyle = INK; ctx.fillText(text, cx, cy + 1);
}
export function stars(ctx: Ctx, W: number, H: number, alpha: number) {
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 90; i++) { ctx.globalAlpha = alpha * (0.25 + ((i * 7) % 10) / 14); ctx.fillRect((i * 0.6180339 * W * 3) % W, (i * 0.7548776 * H * 5) % H, i % 9 ? 1.5 : 3, i % 9 ? 1.5 : 3); }
  ctx.globalAlpha = 1;
}
export const rgb = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(mix(v, b[i], t))).join()})`;
const NIGHTFALL = [23, 25, 58], DUSK = [255, 150, 92], DAY = [255, 221, 158];
/** 天空的顏色，看太陽多高。night 可以換成別的夜色 */
export const skyTone = (alt: number, night = NIGHTFALL): number[] => { const [a, b, t] = alt < -1 ? [night, DUSK, smooth(alt, -9, -1)] as const : [DUSK, DAY, smooth(alt, -1, 9)] as const; return a.map((v, i) => mix(v, b[i], t)); };
/** 月亮：亮多少、正在變胖（右邊亮）還是變瘦 */
export function moonDisc(ctx: Ctx, p: XY, r: number, m: { lit: number; growing: boolean }) {
  ctx.save(); ctx.translate(p.x, p.y); if (!m.growing) ctx.scale(-1, 1);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = '#5a6076'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); const k = 1 - 2 * m.lit; ctx.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0); ctx.fillStyle = '#fbf6e2'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
}
