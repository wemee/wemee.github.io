/** 會動的配角：地底下的牛、屋頂的貓、擋巷口的車。只管怎麼畫，座標都由外面給。 */
type Ctx = CanvasRenderingContext2D;
const INK = '#0b2629', BONE = '#f4ead2';

const blob = (c: Ctx, color: string, x: number, y: number, rx: number, ry: number, turn = 0) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, turn, 0, 7); c.fill(); };

export interface Cow { /** 眼睛張多開 0～1 */ eye: number; /** 身體露出來多少，0 只有眼睛 */ body: number; /** 翻身轉到哪 0～1 */ roll: number; /** 呼吸 -1～1 */ breath: number }

/** 面朝左趴著。s 是大小，1 大約 110 px 寬 */
export function drawCow(c: Ctx, x: number, y: number, s: number, cow: Cow, mother = false) {
  const HIDE = mother ? '#4b2c26' : '#6b3f2c', DARK = mother ? '#3a201d' : '#523020';
  c.save();
  c.translate(x, y - Math.sin(Math.PI * cow.roll) * 16 * s);
  c.scale(s, s);
  c.rotate(-cow.roll * Math.PI * 2);
  if (cow.body > 0) {
    c.globalAlpha = cow.body;
    c.scale(1 + cow.breath * 0.015, 1 + cow.breath * 0.05);
    // 尾巴
    c.strokeStyle = DARK; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(46, -6); c.quadraticCurveTo(64, -4, 58, 16); c.stroke(); blob(c, DARK, 58, 19, 4, 6);
    // 腿：翻過去的時候四腳朝天
    for (const [lx, back] of [[-26, 1], [22, 1], [-14, 0], [34, 0]] as const) {
      c.fillStyle = back ? DARK : HIDE; c.fillRect(lx - 5, 14, 11, 20);
      c.fillStyle = INK; c.fillRect(lx - 5, 30, 11, 5);
    }
    blob(c, HIDE, 4, 0, 48, 25); blob(c, HIDE, -20, -10, 24, 18);
    blob(c, BONE, 16, -4, 13, 9, 0.4); blob(c, BONE, 34, 8, 6, 5);
    // 頭
    blob(c, DARK, -36, -16, 10, 5, -0.5);
    blob(c, HIDE, -52, -8, 19, 16, -0.15);
    c.strokeStyle = BONE; c.lineWidth = mother ? 6 : 5;
    c.beginPath(); c.moveTo(-58, -21); c.quadraticCurveTo(-72, -28, -68, -42); c.moveTo(-45, -22); c.quadraticCurveTo(-40, -34, -52, -43); c.stroke();
    blob(c, '#e2b093', -66, 1, 12, 9, -0.1); blob(c, DARK, -71, -1, 1.8, 2.4); blob(c, DARK, -64, 0, 1.8, 2.4);
    c.globalAlpha = 1;
  }
  // 眼睛
  const open = cow.eye;
  for (const ex of cow.body > 0 ? [-54] : [-62, -42]) {
    if (open > 0.05) { blob(c, BONE, ex, -11, 6.5, 6.5 * open); blob(c, INK, ex - 1.5, -11, 3.2, 3.6 * open); }
    else if (cow.body > 0) { c.strokeStyle = INK; c.lineWidth = 2.4; c.beginPath(); c.arc(ex, -13, 5.5, 0.35, 2.8); c.stroke(); if (mother) { c.beginPath(); for (const a of [0.7, 1.55, 2.4]) { c.moveTo(ex + 5.5 * Math.cos(a), -13 + 5.5 * Math.sin(a)); c.lineTo(ex + 9.5 * Math.cos(a), -13 + 9.5 * Math.sin(a)); } c.stroke(); } }
  }
  c.restore();
}

export type Nap = 'sleep' | 'up' | 'sick' | 'glare' | 'held';
/** 腳底的位置在 (x, y)；held 的時候 (x, y) 是手抓著的後頸 */
export function drawCat(c: Ctx, x: number, y: number, s: number, nap: Nap, t: number) {
  const COAT = BONE, PATCH = '#e08a2c';
  const ears = (hx: number, hy: number) => {
    c.fillStyle = PATCH; c.beginPath(); c.moveTo(hx - 7, hy - 3); c.lineTo(hx - 6, hy - 12); c.lineTo(hx - 0.5, hy - 6); c.fill();
    c.fillStyle = COAT; c.beginPath(); c.moveTo(hx + 7, hy - 3); c.lineTo(hx + 6, hy - 12); c.lineTo(hx + 0.5, hy - 6); c.fill();
  };
  const tail = (...p: number[]) => { c.strokeStyle = PATCH; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(p[0], p[1]); c.quadraticCurveTo(p[2], p[3], p[4], p[5]); c.stroke(); };
  const face = (hx: number, hy: number, eyes: 'shut' | 'wide' | 'flat' | 'dizzy') => {
    blob(c, COAT, hx, hy, 8, 7); ears(hx, hy); blob(c, PATCH, hx - 4, hy - 4, 3.6, 2.6);
    c.strokeStyle = INK; c.fillStyle = INK; c.lineWidth = 1.5; c.lineCap = 'round';
    for (const d of [-3.4, 3.4]) {
      c.beginPath();
      if (eyes === 'wide') { c.arc(hx + d, hy, 2.1, 0, 7); c.fill(); }
      else if (eyes === 'shut') { c.arc(hx + d, hy - 0.5, 2, 0.3, 2.8); c.stroke(); }
      else if (eyes === 'flat') { c.moveTo(hx + d - 2, hy - 1); c.lineTo(hx + d + 2, hy - 1); c.stroke(); c.beginPath(); c.arc(hx + d, hy, 1.2, 0, 7); c.fill(); }
      else { c.moveTo(hx + d - 1.8, hy - 1.8); c.lineTo(hx + d + 1.8, hy + 1.8); c.moveTo(hx + d + 1.8, hy - 1.8); c.lineTo(hx + d - 1.8, hy + 1.8); c.stroke(); }
    }
  };
  c.save(); c.translate(x, y); c.scale(s, s);
  if (nap === 'held') {
    // 抱起來會變很長
    const w = Math.sin(t * 3) * 0.08; c.rotate(w);
    tail(2, 44, 10, 54, 4 + w * 40, 62);
    c.fillStyle = COAT; c.beginPath(); c.roundRect(-8, 4, 16, 42, 8); c.fill(); blob(c, PATCH, 3, 24, 5, 9);
    for (const lx of [-6, 2]) { c.fillStyle = COAT; c.fillRect(lx, 40, 5, 14); c.fillRect(lx - 1, 12, 5, 13); }
    face(0, 0, 'wide');
  } else if (nap === 'sleep') {
    const b = Math.sin(t * 2.2) * 0.6;
    tail(12, -4, 20, -3, 6, -1.5);
    blob(c, COAT, 0, -7 - b / 2, 15, 7.5 + b); blob(c, PATCH, 5, -11 - b, 6, 3.4); face(-11, -8, 'shut');
  } else {
    const sway = nap === 'sick' ? Math.sin(t * 2.6) * 0.2 : 0; c.rotate(sway);
    tail(8, -3, 20, -6, nap === 'up' ? 15 : 18, nap === 'up' ? -24 : -4);
    blob(c, COAT, 1, -10, 9, 11); blob(c, PATCH, 5, -12, 4, 6); c.fillStyle = COAT; c.fillRect(-6, -8, 4, 8); c.fillRect(1, -8, 4, 8);
    face(-1, -24, nap === 'up' ? 'wide' : nap === 'sick' ? 'dizzy' : 'flat');
    if (nap === 'up') { c.strokeStyle = COAT; c.lineWidth = 2; c.beginPath(); for (const a of [-2.3, -1.57, -0.84]) { c.moveTo(-1 + 16 * Math.cos(a), -26 + 14 * Math.sin(a)); c.lineTo(-1 + 22 * Math.cos(a), -26 + 20 * Math.sin(a)); } c.stroke(); }
  }
  c.restore();
}

/** 輪子底在 (x, y)，車頭朝左 */
export function drawCar(c: Ctx, x: number, y: number, s: number, lit: boolean) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = '#d9534a'; c.beginPath(); c.roundRect(-23, -15, 46, 11, [6, 3, 2, 2]); c.fill();
  c.beginPath(); c.moveTo(-13, -14); c.lineTo(-7, -23); c.lineTo(11, -23); c.lineTo(17, -14); c.fill();
  c.fillStyle = INK; c.beginPath(); c.moveTo(-9.500, -15); c.lineTo(-5.500, -21); c.lineTo(1, -21); c.lineTo(1, -15); c.moveTo(3.500, -15); c.lineTo(3.500, -21); c.lineTo(10, -21); c.lineTo(13.500, -15); c.fill();
  for (const wx of [-13, 13]) { blob(c, INK, wx, -4, 5, 5); blob(c, '#93a1a1', wx, -4, 2, 2); }
  c.fillStyle = lit ? '#ffe08a' : '#f4ead2'; c.fillRect(-23, -12, 4, 3); c.fillStyle = lit ? '#ffb02e' : '#8c2f28'; c.fillRect(20, -12, 3, 3);
  if (lit) { c.strokeStyle = '#ffe08a'; c.lineWidth = 2; c.lineCap = 'round'; c.beginPath(); for (const [dx, dy] of [[-30, -20], [-32, -11], [-30, -2], [29, -20], [31, -11], [29, -2]]) { c.moveTo(dx, dy); c.lineTo(dx * 1.24, dy * 1.24 + 1.5); } c.stroke(); }
  c.restore();
}
