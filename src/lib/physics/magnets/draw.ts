/** 板子和放大鏡的畫面。純函式，給狀態就畫一張。光從左上來、影子是硬邊的，和物理區的零件同一套。 */
import type { View } from './field';
import { HAIR, MAGNETS, SPAN } from './pendulum';
import { INKS } from './plate';

type G = CanvasRenderingContext2D;
type At = { x: number; y: number };
const TAU = Math.PI * 2;
const CREAM = '#f4eedd';
const DARK = '#151a18';
const FONT = "'Noto Sans TC', 'PingFang TC', sans-serif";
/** 線的顏色：和磁鐵同一色，藍的提亮一點，黑底上才看得到 */
export const LINE = ['#ff6a48', '#ffd467', '#6db1ff'];
export const GUESS = '#ffb52e';

export interface Board {
  /** 整張畫布一邊多長 */
  size: number;
  /** 鐵框多寬 */
  rim: number;
  small: boolean;
}
export const boardOf = (size: number): Board => {
  const small = size < 460;
  return { size, small, rim: small ? 9 : 24 };
};
const scaleOf = (b: Board) => (b.size - b.rim * 2) / SPAN;
export const toPx = (b: Board, p: At) => ({ x: b.size / 2 + p.x * scaleOf(b), y: b.size / 2 - p.y * scaleOf(b) });
export const toWorld = (b: Board, p: At) => ({ x: (p.x - b.size / 2) / scaleOf(b), y: (b.size / 2 - p.y) / scaleOf(b) });

export interface Path {
  /** x、y 交錯 */
  points: number[];
  /** 停在哪顆，還沒定就是 null */
  who: number | null;
  /** 第幾點以後答案已經定了 */
  cut: number;
  alpha: number;
}
export interface Scene {
  /** 上色的圖和它露出多少 */
  map?: { image: CanvasImageSource; alpha: number };
  paths?: Path[];
  bob?: (At & { ghost?: boolean }) | null;
  /** 押在哪一顆 */
  bet?: number | null;
  /** 一起放手的那一大群。fade 是已經停的那些淡到哪裡 */
  crowd?: { bobs: readonly (At & { who: number; steps: number })[]; now: number };
  /** 放大鏡對著哪裡 */
  aim?: (At & { r: number }) | null;
  /** 滑過還沒放手時，圖上說會停在哪 */
  told?: number | null;
}

export function drawBoard(g: G, b: Board, s: Scene) {
  const { size, rim } = b;
  g.clearRect(0, 0, size, size);
  frame(g, b);
  g.save();
  g.beginPath();
  g.rect(rim, rim, size - rim * 2, size - rim * 2);
  g.clip();
  enamel(g, b);
  if (s.map && s.map.alpha > 0) {
    g.globalAlpha = s.map.alpha;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(s.map.image, rim, rim, size - rim * 2, size - rim * 2);
    g.globalAlpha = 1;
  }
  if (s.crowd) for (const m of [0, 1, 2]) magnet(g, b, m, false);
  else for (const m of [0, 1, 2]) magnet(g, b, m, s.bet === m);
  for (const p of s.paths ?? []) path(g, b, p);
  if (s.aim) target(g, b, s.aim);
  if (s.crowd) crowd(g, b, s.crowd);
  else if (s.bob) hang(g, b, s.bob, s.told ?? null);
  // 框的影子落在板子上
  g.fillStyle = 'rgb(0 0 0 / .34)';
  g.fillRect(rim, rim, size - rim * 2, b.small ? 3 : 5);
  g.fillRect(rim, rim, b.small ? 2 : 4, size - rim * 2);
  g.restore();
}

/** 黑鐵框，刻著公分 */
function frame(g: G, b: Board) {
  const { size, rim, small } = b;
  g.fillStyle = '#2c302e';
  g.beginPath();
  g.roundRect(0, 0, size, size, small ? 3 : 6);
  g.fill();
  g.fillStyle = '#6b716c';
  g.fillRect(small ? 2 : 4, 0, size - (small ? 4 : 8), small ? 1.5 : 2);
  g.fillStyle = '#0c0e0d';
  g.fillRect(rim - (small ? 1.5 : 3), rim - (small ? 1.5 : 3), size - rim * 2 + (small ? 3 : 6), size - rim * 2 + (small ? 3 : 6));
  const k = scaleOf(b);
  g.strokeStyle = 'rgb(236 231 214 / .75)';
  g.lineWidth = 1;
  g.beginPath();
  for (let c = -24; c <= 24; c++) {
    if (small && c % 2) continue;
    const at = Math.round(size / 2 + c * 0.1 * k) + 0.5;
    const len = (small ? 3 : 5) + (c % 5 === 0 ? (small ? 1 : 3) : 0) + (c % 10 === 0 ? (small ? 1 : 2) : 0);
    const edge = rim - (small ? 1.5 : 3);
    g.moveTo(at, edge); g.lineTo(at, edge - len);
    g.moveTo(edge, at); g.lineTo(edge - len, at);
    g.moveTo(at, size - edge); g.lineTo(at, size - edge + len);
    g.moveTo(size - edge, at); g.lineTo(size - edge + len, at);
  }
  g.stroke();
  if (small) return;
  g.fillStyle = '#ece7d6';
  g.font = `10px 'B612 Mono', ui-monospace, monospace`;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  for (const c of [-20, -10, 10, 20]) g.fillText(String(c), size / 2 + c * 0.1 * k + 4, size - rim / 2 + 5);
  g.fillText('0 公分', size / 2 + 4, size - rim / 2 + 5);
}

/** 還沒上色的板子：黑色琺瑯，五公分一條淡線 */
function enamel(g: G, b: Board) {
  const { size, rim } = b;
  const k = scaleOf(b);
  g.fillStyle = '#1d2422';
  g.fillRect(rim, rim, size - rim * 2, size - rim * 2);
  g.lineWidth = 1;
  for (const [every, color] of [[1, 'rgb(180 205 190 / .045)'], [5, 'rgb(180 205 190 / .13)']] as const) {
    g.strokeStyle = color;
    g.beginPath();
    for (let c = -24 + (24 % every); c <= 24; c += every) {
      const at = Math.round(size / 2 + c * 0.1 * k) + 0.5;
      g.moveTo(at, rim); g.lineTo(at, size - rim);
      g.moveTo(rim, at); g.lineTo(size - rim, at);
    }
    g.stroke();
  }
}

export const MAGNET_R = 0.17;
function magnet(g: G, b: Board, m: number, bet: boolean) {
  const { x, y } = toPx(b, MAGNETS[m]);
  const r = MAGNET_R * scaleOf(b);
  if (bet) {
    // 押的那顆套一個橘黃色的圈，全區猜的都是這個顏色
    g.strokeStyle = 'rgb(10 14 12 / .7)';
    g.lineWidth = r * 0.52;
    g.beginPath(); g.arc(x, y, r * 1.62, 0, TAU); g.stroke();
    g.strokeStyle = GUESS;
    g.lineWidth = r * 0.27;
    g.beginPath(); g.arc(x, y, r * 1.62, 0, TAU); g.stroke();
  }
  g.fillStyle = 'rgb(0 0 0 / .42)';
  g.beginPath(); g.arc(x + r * 0.16, y + r * 0.22, r * 1.1, 0, TAU); g.fill();
  g.fillStyle = '#6e6a5c';
  g.beginPath(); g.arc(x, y, r * 1.1, 0, TAU); g.fill();
  g.fillStyle = CREAM;
  g.beginPath(); g.arc(x, y - r * 0.04, r * 1.04, 0, TAU); g.fill();
  g.fillStyle = INKS[m].light;
  g.beginPath(); g.arc(x, y, r * 0.84, 0, TAU); g.fill();
  g.strokeStyle = 'rgb(255 255 255 / .5)';
  g.lineWidth = Math.max(1.2, r * 0.08);
  g.beginPath(); g.arc(x, y, r * 0.7, Math.PI * 1.08, Math.PI * 1.42); g.stroke();
  g.fillStyle = m === 1 ? '#2b2210' : '#fff';
  g.font = `900 ${Math.round(r * 0.98)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(INKS[m].name, x, y + r * 0.06);
}

/** 答案定了以後它會在磁鐵上晃很久。留前面一小段看得出變色，後面只拖一截尾巴，不然字會被蓋住 */
const KEEP = 60;
const TAIL = 34;
function path(g: G, b: Board, p: Path) {
  const n = p.points.length / 2;
  if (n < 2 || p.alpha <= 0) return;
  const k = scaleOf(b);
  const o = b.size / 2;
  const trace = (from: number, to: number) => {
    g.beginPath();
    for (let i = from; i <= to; i++) {
      const x = o + p.points[i * 2] * k;
      const y = o - p.points[i * 2 + 1] * k;
      if (i === from) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  };
  g.save();
  g.lineJoin = g.lineCap = 'round';
  g.globalAlpha = p.alpha;
  const cut = p.who === null ? n - 1 : Math.min(n - 1, p.cut);
  const w = b.small ? 1.7 : 2.4;
  // 圖上什麼顏色都有，所以線的外面都包一圈深色
  g.strokeStyle = 'rgb(12 16 14 / .72)';
  g.lineWidth = w + (b.small ? 2 : 3);
  trace(0, Math.min(n - 1, cut + KEEP));
  if (n - 1 > cut + KEEP) trace(Math.max(cut + KEEP, n - TAIL), n - 1);
  g.lineWidth = w;
  g.strokeStyle = CREAM;
  trace(0, cut);
  if (p.who !== null) {
    g.strokeStyle = LINE[p.who];
    trace(cut, Math.min(n - 1, cut + KEEP));
    if (n - 1 > cut + KEEP) trace(Math.max(cut + KEEP, n - TAIL), n - 1);
  }
  // 放手的地方
  const x = o + p.points[0] * k;
  const y = o - p.points[1] * k;
  const r = b.small ? 4 : 5.5;
  g.fillStyle = 'rgb(12 16 14 / .8)';
  g.beginPath(); g.arc(x, y, r + 2, 0, TAU); g.fill();
  g.fillStyle = p.who === null ? CREAM : LINE[p.who];
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.restore();
}

export const BOB_R = 0.12;
/** 從正上方看：繩子從球連回正中間的吊點 */
function hang(g: G, b: Board, p: At, told: number | null) {
  const { x, y } = toPx(b, p);
  const c = b.size / 2;
  const r = BOB_R * scaleOf(b);
  // 球在板子上方兩公分半，影子往右下偏
  g.fillStyle = 'rgb(0 0 0 / .4)';
  g.beginPath(); g.arc(x + r * 0.55, y + r * 0.75, r, 0, TAU); g.fill();
  g.lineCap = 'round';
  g.strokeStyle = 'rgb(10 14 12 / .55)';
  g.lineWidth = b.small ? 2.6 : 3.6;
  g.beginPath(); g.moveTo(c, c); g.lineTo(x, y); g.stroke();
  g.strokeStyle = '#d9d2bd';
  g.lineWidth = b.small ? 1.1 : 1.5;
  g.beginPath(); g.moveTo(c, c); g.lineTo(x, y); g.stroke();
  // 吊點
  const q = b.small ? 3.4 : 5;
  g.fillStyle = '#4a3410';
  g.beginPath(); g.arc(c + 1, c + 1.5, q + 1, 0, TAU); g.fill();
  g.fillStyle = '#d6a646';
  g.beginPath(); g.arc(c, c, q, 0, TAU); g.fill();
  g.fillStyle = '#f6dc97';
  g.beginPath(); g.arc(c - q * 0.25, c - q * 0.3, q * 0.45, 0, TAU); g.fill();
  if (told !== null) {
    g.fillStyle = CREAM;
    g.beginPath(); g.arc(x, y, r * 1.62, 0, TAU); g.fill();
    g.fillStyle = INKS[told].light;
    g.beginPath(); g.arc(x, y, r * 1.46, 0, TAU); g.fill();
  }
  g.fillStyle = '#23282a';
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.fillStyle = '#8e979a';
  g.beginPath(); g.arc(x - r * 0.06, y - r * 0.08, r * 0.88, 0, TAU); g.fill();
  g.fillStyle = '#c8cfcf';
  g.beginPath(); g.arc(x - r * 0.14, y - r * 0.18, r * 0.68, 0, TAU); g.fill();
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(x - r * 0.32, y - r * 0.38, r * 0.25, 0, TAU); g.fill();
}

/** 一大群。還沒定的是鐵的顏色，定了就變成那顆磁鐵的顏色，再慢慢淡掉 */
function crowd(g: G, b: Board, { bobs, now }: NonNullable<Scene['crowd']>) {
  const k = scaleOf(b);
  const o = b.size / 2;
  const r = b.small ? 2 : 2.9;
  g.save();
  for (const who of [-1, 0, 1, 2]) {
    g.beginPath();
    for (const q of bobs) {
      if (q.who !== who || now - q.steps > FADE) continue;
      const x = o + q.x * k;
      const y = o - q.y * k;
      g.moveTo(x + r + 1.2, y);
      g.arc(x, y, r + 1.2, 0, TAU);
    }
    g.fillStyle = 'rgb(12 16 14 / .75)';
    g.fill();
    g.beginPath();
    for (const q of bobs) {
      if (q.who !== who) continue;
      // 停下來的球越縮越小
      const left = who < 0 ? 1 : 1 - (now - q.steps) / FADE;
      if (left <= 0) continue;
      const x = o + q.x * k;
      const y = o - q.y * k;
      const s = r * Math.min(1, left * 2.5);
      g.moveTo(x + s, y);
      g.arc(x, y, s, 0, TAU);
    }
    g.fillStyle = who < 0 ? CREAM : LINE[who];
    g.fill();
  }
  g.restore();
}
/** 定下來之後幾步淡掉 */
export const FADE = 130;

function target(g: G, b: Board, { x, y, r }: At & { r: number }) {
  const p = toPx(b, { x, y });
  const s = Math.max(b.small ? 5 : 7, r * scaleOf(b));
  for (const [w, color] of [[b.small ? 3.4 : 5, 'rgb(10 14 12 / .75)'], [b.small ? 1.6 : 2.2, CREAM]] as const) {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath(); g.arc(p.x, p.y, s, 0, TAU); g.stroke();
  }
}

/* ---------------- 放大鏡 ---------------- */

export interface LensScene {
  /** 鏡子裡現在看到哪一塊 */
  view: View;
  /** 由下往上疊的圖 */
  maps: { image: CanvasImageSource; view: View; alpha: number }[];
  /** 放過手的地方 */
  dots: (At & { who: number | null; label?: string })[];
  /** 頭髮橫在哪裡，alpha 是露出多少 */
  hair?: (At & { alpha: number }) | null;
}

export function drawLens(g: G, size: number, s: LensScene) {
  const c = size / 2;
  const knurl = size * 0.052;
  const R = c - knurl - 1;
  const k = (R * 2) / s.view.span;
  const px = (p: At) => ({ x: c + (p.x - s.view.x) * k, y: c - (p.y - s.view.y) * k });
  g.clearRect(0, 0, size, size);

  // 滾花的鏡框
  g.fillStyle = '#1b1c18';
  g.beginPath(); g.arc(c, c, c, 0, TAU); g.fill();
  g.strokeStyle = '#4b4a40';
  g.lineWidth = Math.max(1.4, size * 0.006);
  g.beginPath();
  const teeth = Math.round(size / 3.4);
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * TAU;
    g.moveTo(c + Math.cos(a) * (R + knurl * 0.35), c + Math.sin(a) * (R + knurl * 0.35));
    g.lineTo(c + Math.cos(a) * (c - 0.8), c + Math.sin(a) * (c - 0.8));
  }
  g.stroke();
  g.strokeStyle = 'rgb(255 255 255 / .3)';
  g.lineWidth = Math.max(1.5, knurl * 0.2);
  g.beginPath(); g.arc(c, c, c - knurl * 0.45, Math.PI * 1.08, Math.PI * 1.5); g.stroke();

  g.save();
  g.beginPath(); g.arc(c, c, R, 0, TAU); g.clip();
  g.fillStyle = '#1d2422';
  g.fillRect(0, 0, size, size);
  // 格線跟著倍率走，沒有圖的時候也看得出放大了
  const every = 10 ** Math.floor(Math.log10(s.view.span) - 0.15) / 2;
  g.strokeStyle = 'rgb(180 205 190 / .12)';
  g.lineWidth = 1;
  g.beginPath();
  for (let i = Math.ceil((s.view.x - s.view.span / 2) / every); i * every < s.view.x + s.view.span / 2; i++) { const { x } = px({ x: i * every, y: 0 }); g.moveTo(x, 0); g.lineTo(x, size); }
  for (let i = Math.ceil((s.view.y - s.view.span / 2) / every); i * every < s.view.y + s.view.span / 2; i++) { const { y } = px({ x: 0, y: i * every }); g.moveTo(0, y); g.lineTo(size, y); }
  g.stroke();

  for (const m of s.maps) {
    const at = px({ x: m.view.x - m.view.span / 2, y: m.view.y + m.view.span / 2 });
    const w = m.view.span * k;
    if (m.alpha <= 0 || at.x > size || at.y > size || at.x + w < 0 || at.y + w < 0) continue;
    g.globalAlpha = m.alpha;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(m.image, at.x, at.y, w, w);
  }
  g.globalAlpha = 1;
  if (s.hair && s.hair.alpha > 0) hair(g, size, px(s.hair).x, HAIR * k, s.hair.alpha);
  for (const d of s.dots) dot(g, size, px(d), d.who, d.label);

  // 玻璃：左上一道反光，邊緣一圈暗
  g.strokeStyle = 'rgb(0 0 0 / .3)';
  g.lineWidth = size * 0.02;
  g.beginPath(); g.arc(c, c, R, 0, TAU); g.stroke();
  g.strokeStyle = 'rgb(255 255 255 / .34)';
  g.lineWidth = size * 0.012;
  g.lineCap = 'round';
  g.beginPath(); g.arc(c, c, R * 0.92, Math.PI * 1.1, Math.PI * 1.36); g.stroke();
  g.restore();
}

/** 一根頭髮，左右兩緣剛好是兩次放手的地方 */
function hair(g: G, size: number, x: number, w: number, alpha: number) {
  if (w < 1) return;
  const edge = (y: number) => Math.sin((y / size) * 2.1 + 0.4) * size * 0.012 - Math.sin(0.5 * 2.1 + 0.4) * size * 0.012;
  const strip = (from: number, to: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    for (let y = 0; y <= size; y += 6) g.lineTo(x + w * from + edge(y), y);
    for (let y = size; y >= 0; y -= 6) g.lineTo(x + w * to + edge(y), y);
    g.fill();
  };
  g.save();
  g.globalAlpha = alpha;
  strip(0.08, 1.1, 'rgb(0 0 0 / .35)');
  strip(0, 1, '#2a1c14');
  strip(0.12, 0.86, '#4b3325');
  strip(0.2, 0.42, '#7d5b43');
  strip(0.27, 0.33, '#b08b6c');
  g.restore();
}

function dot(g: G, size: number, p: At, who: number | null, label?: string) {
  const r = size * 0.022;
  g.fillStyle = DARK;
  g.beginPath(); g.arc(p.x, p.y, r * 1.6, 0, TAU); g.fill();
  g.fillStyle = CREAM;
  g.beginPath(); g.arc(p.x, p.y, r * 1.2, 0, TAU); g.fill();
  g.fillStyle = who === null ? '#8e979a' : INKS[who].light;
  g.beginPath(); g.arc(p.x, p.y, r * 0.82, 0, TAU); g.fill();
  if (!label) return;
  g.font = `700 ${Math.max(13, Math.round(size * 0.05))}px ${FONT}`;
  const w = g.measureText(label).width + 12;
  const h = Math.max(20, size * 0.076);
  const x = Math.min(size * 0.88 - w, Math.max(size * 0.12, p.x - w / 2));
  const y = p.y + r * 2.4;
  g.fillStyle = 'rgb(12 16 14 / .86)';
  g.fillRect(x, y, w, h);
  g.fillStyle = CREAM;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, x + w / 2, y + h / 2 + 0.5);
}
