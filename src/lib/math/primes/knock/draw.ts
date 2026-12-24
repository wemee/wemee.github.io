/** 91「敲敲看」的畫面。拿到什麼畫什麼，不記狀態 */
import { ease, lerp } from '@/lib/kit/juice';
import { NIGHT, backdrop, box, dot, poly, text, type G } from '../night';
import { BIG, LIST, WIRE, grid, type Knock, type Sheet, type Stone } from './game';

const TAU = Math.PI * 2;
/** 頂欄的高度，和 shell.css 的 --shell-bar-h 一樣 */
const BAR = 52;

export function draw(g: G, game: Knock, alpha = 1) {
  const { scene } = game, { w, h, ground } = scene;
  const boss = game.stones[0]?.big;
  const shake = game.calm ? 0 : game.shake * 22;
  box(g, 0, 0, w, h, NIGHT.ink);
  g.save();
  g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  backdrop(g, scene);
  box(g, -20, ground, w + 40, h - ground + 20, NIGHT.road);
  wire(g, game);
  if (boss) bulbs(g, game); // 最後那顆要蓋在燈前面，數字才看得清楚
  for (const s of game.stones) {
    if (s === game.sheet?.s) continue;
    g.globalAlpha = game.sheet ? 0.15 : 1;
    stone(g, s, lerp(s.y0, s.y, alpha), s === game.target);
  }
  g.globalAlpha = 1;
  if (boss) box(g, -20, -20, w + 40, BAR + 20, NIGHT.ink); // 從頂欄後面出來，不要蓋到選單的字
  if (game.sheet) sheet(g, game, game.sheet);
  if (!game.calm) for (const b of game.bits) {
    g.globalAlpha = 1 - b.t / 1.1;
    box(g, b.x - b.r / 2, b.y - b.r / 2, b.r, b.r, NIGHT.dim);
  }
  g.globalAlpha = 1;
  if (!boss) bulbs(g, game);
  if (game.swing) hammer(g, game.swing);
  g.restore();
}

/** 第 i 盞燈掛在線上哪裡 */
function hook(w: number, i: number) {
  const gap = Math.min(62, (w - 48) / LIST.length);
  return { x: w / 2 + (i - (LIST.length - 1) / 2) * gap, y: WIRE + Math.sin(((i + 0.5) / LIST.length) * Math.PI) * 26, r: Math.min(19, gap * 0.46) };
}

function wire(g: G, { scene: { w } }: Knock) {
  g.strokeStyle = NIGHT.steel;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = -1; i <= LIST.length; i++) { const p = hook(w, i); g.lineTo(p.x, p.y); }
  g.stroke();
  for (let i = 0; i < LIST.length; i++) { const p = hook(w, i); dot(g, p.x, p.y + p.r, 4, NIGHT.steel); }
}

function bulbs(g: G, { lamps, scene }: Knock) {
  lamps.forEach((l, i) => {
    const p = hook(scene.w, i), e = ease.outCubic(l.t);
    const x = lerp(l.x, p.x, e), y = lerp(l.y, p.y + p.r, e), r = lerp(44, p.r, e);
    g.globalAlpha = 0.2;
    dot(g, x, y, r * 1.7, NIGHT.yellow);
    g.globalAlpha = 1;
    dot(g, x, y, r, NIGHT.yellow);
    text(g, l.n, x, y + 1, r * 1.05, NIGHT.ink);
  });
}

function stone(g: G, s: Stone, y: number, aim: boolean) {
  const r = s.r * ease.outCubic(Math.min(1, s.age / 0.3)), corners = s.big ? 17 : 9;
  const jag = (i: number) => 1 + (((s.seed * 31 + i * 57) % 17) / 17 - 0.5) * (s.big ? 0.08 : 0.2);
  poly(g, Array.from({ length: corners }, (_, i) => {
    const a = (i / corners) * TAU + s.seed;
    return [s.x + Math.cos(a) * r * jag(i), y + Math.sin(a) * r * jag(i)] as const;
  }), NIGHT.wall2);
  if (aim) { g.strokeStyle = NIGHT.yellow; g.lineWidth = 3; g.stroke(); }
  if (s.big) BIG.n.match(/.{1,7}/g)!.forEach((t, i) => text(g, t, s.x, y + (i - 1) * r * 0.46, r * 0.38, NIGHT.cream));
  else text(g, s.n, s.x, y + 2, r * 0.86, NIGHT.cream);
}

function hammer(g: G, { s, t, p }: { s: Stone; t: number; p: number }) {
  g.save();
  g.translate(s.x + s.r + 46, s.y + 34);
  g.rotate(-1.05 * Math.sin(t * Math.PI) + 0.25);
  box(g, -5, -60, 10, 86, NIGHT.wood);
  box(g, -36, -88, 62, 38, NIGHT.cream);
  text(g, p, -5, -68, 28, NIGHT.ink);
  g.restore();
}

/** 攤開的點。排滿的整排是米色，最後一排湊不滿的是紅色，缺的位置留空心圈 */
function sheet(g: G, { scene }: Knock, { s: { n }, w, dots, glow }: Sheet) {
  const m = grid(scene, n, w), rest = n % w, full = n - rest;
  const whole = rest === 0 && w < n;
  const r = Math.max(1.2, m.pitch * 0.37);
  g.strokeStyle = NIGHT.steel;
  g.lineWidth = Math.min(2, r * 0.5);
  if (rest) for (let i = n; i < full + w; i++) { const p = m.at(i); g.beginPath(); g.arc(p.x, p.y, r - 1, 0, TAU); g.stroke(); }
  dots.forEach((d, i) => dot(g, d.x, d.y, r, whole ? NIGHT.yellow : i < full ? NIGHT.cream : NIGHT.red));

  const wide = m.pitch * w, high = m.pitch * m.rows;
  if (whole) {
    g.strokeStyle = NIGHT.yellow;
    g.lineWidth = glow ? 5 : 2;
    g.strokeRect(m.left - 7, m.up - 7, wide + 14, high + 14);
  } else {
    // 右邊的把手：拉這裡，或拉畫面上任何地方都行
    const x = Math.min(m.left + wide + 20, scene.w - 20), y = m.up + high / 2;
    box(g, x - 3, y - 26, 6, 52, NIGHT.yellow);
    poly(g, [[x + 8, y - 8], [x + 16, y], [x + 8, y + 8]], NIGHT.yellow);
    poly(g, [[x - 8, y - 8], [x - 16, y], [x - 8, y + 8]], NIGHT.yellow);
  }

  // 除法就寫在地上：51 = 8 × 6 + 3
  const size = 30 * scene.u, y = scene.ground + 34 * scene.u;
  const parts: [string, string][] = [[`${n} = ${w} × ${Math.floor(n / w)}`, whole ? NIGHT.yellow : NIGHT.cream]];
  if (rest) parts.push([` + ${rest}`, '#ff6a55']);
  g.font = `${size}px Huninn, "PingFang TC", "Microsoft JhengHei", sans-serif`;
  const sizes = parts.map(([t]) => g.measureText(t).width);
  let x = scene.w / 2 - sizes.reduce((a, b) => a + b, 0) / 2;
  parts.forEach(([t, color], i) => { text(g, t, x + sizes[i]! / 2, y, size, color); x += sizes[i]!; });
}
