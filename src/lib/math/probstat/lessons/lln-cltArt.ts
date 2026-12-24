/**
 * 一整片往下疊的山：最上面是你畫的，每往下一排就多抓幾個來平均。座標都是 px。
 * 前面（下面）的山會擋住後面的，所以由上往下畫，每一座先用紙色蓋掉後面。
 */
import { HAND, PAPER, PENS, YELLOW, brush, shade, type Pt } from '@/lib/math/paper/pen';
import type { Plot } from '@/lib/math/paper/plot';
import { WIDE, cauchy, densityAt, gaussian, percent, short, type Facts, type Row } from './lln-clt';

/** 這幾句話裡最寬的有幾 px。紙邊要留多少，照最長的那句量，不要用猜的 */
export function widest(g: CanvasRenderingContext2D, size: number, words: readonly string[]): number {
  g.save();
  g.font = `${size}px ${HAND}`;
  const wide = Math.max(...words.map((s) => g.measureText(s).width));
  g.restore();
  return Math.ceil(wide);
}

export interface Lay {
  small: boolean;
  /** 兩邊的字多大 */
  size: number;
  /** 字離圖多遠：黃色虛線框要剛好過得去 */
  aside: number;
  /** 黃色虛線框比圖寬多少 */
  frame: number;
  /** 橫軸 0 和 10 在哪 */
  x0: number;
  x1: number;
  /** 你畫的那一格的上緣 */
  top: number;
  /** 每一排的地面，第一個是你畫的 */
  base: number[];
  /** 你畫的可以多高、下面每一座多高 */
  tall: number;
  rise: number;
}

export function layRows(g: CanvasRenderingContext2D, w: number, h: number, covered: number, rows: number): Lay {
  const small = w < 600;
  const size = small ? 15 : 17;
  const frame = small ? 2 : 6;
  const aside = frame + (small ? 7 : 10);
  const edge = small ? 5 : 12;
  // 往下挖的時候字最長，平常也照那個留，圖才不會左右跳
  const left = widest(g, size, small ? ['幾個', '1024', '7 萬'] : ['1024 個平均', '7 萬 個平均']);
  const right = widest(g, size, small ? ['像鐘', '100%'] : ['像鐘 100%']);
  const top = small ? 34 : 46;
  const tall = h * (small ? 0.24 : 0.25);
  const first = top + tall;
  const foot = small ? 62 : 74;
  const rise0 = small ? 34 : 74;
  const start = first + rise0;
  const gap = (h - foot - start) / Math.max(rows - 2, 1);
  return {
    small,
    size,
    aside,
    frame,
    x0: edge + left + aside,
    x1: w - covered - edge - right - aside,
    top,
    base: Array.from({ length: rows }, (_, i) => (i ? start + (i - 1) * gap : first)),
    tall,
    rise: Math.min(gap * 1.9, small ? 74 : 104),
  };
}

export interface Thread {
  /** 每一排的平均（橫軸單位），和 rows 一樣長 */
  at: number[];
  /** 走到第幾排，可以是小數 */
  step: number;
  /** 1 是新的，越小越淡 */
  ink: number;
}

export interface Scene {
  lay: Lay;
  rows: Row[];
  hill: Float64Array;
  facts: Facts;
  /** 0 是原本的橫軸，1 是每一排都以平均為中心放大 √n 倍 */
  straight: number;
  /** 柯西上場：每一排都是同一條 */
  villain: boolean;
  /** 亮著的項 */
  lit: string | null;
}

/** 橫軸的 x 在第 n 排畫在哪 */
export function place(s: Scene, n: number, x: number): number {
  const { x0, x1 } = s.lay;
  const u = (x1 - x0) / WIDE;
  if (!s.straight) return x0 + x * u;
  const { mean, sd } = s.facts;
  // 拉直之後大家一樣寬；山太寬的話整體縮一點才放得下
  const zoom = Math.sqrt(n) * Math.min(1, 1.55 / (sd || 1));
  const y = WIDE / 2 + (x - mean) * zoom;
  return x0 + (x + (y - x) * s.straight) * u;
}

/** 反過來：第 n 排的 px 是橫軸的多少 */
function unplace(s: Scene, n: number, px: number): number {
  const { x0, x1 } = s.lay;
  const v = ((px - x0) / (x1 - x0)) * WIDE;
  if (!s.straight) return v;
  const { mean, sd } = s.facts;
  const zoom = Math.sqrt(n) * Math.min(1, 1.55 / (sd || 1));
  // v = x(1-k) + k(5 + (x-mean)·zoom)
  const k = s.straight;
  return (v - k * (WIDE / 2 - mean * zoom)) / (1 - k + k * zoom);
}

/** 第 i 排的輪廓，高度 0～1 */
function outline(s: Scene, i: number): (px: number) => number {
  const row = s.rows[i];
  if (s.villain) {
    const top = cauchy(5);
    return (px) => cauchy(unplace(s, 1, px)) / top;
  }
  if (!row) return () => 0;
  if (i === 0)
    return (px) => {
      const x = unplace(s, 1, px);
      const at = (x / WIDE) * s.hill.length - 0.5;
      const k = Math.floor(at);
      const v = (j: number) => s.hill[j] ?? 0;
      return v(k) + (v(k + 1) - v(k)) * (at - k);
    };
  return (px) => densityAt(row, unplace(s, row.n, px)) / row.peak;
}

/** 紅線以外都在這裡。很貴，只在山變的時候畫一次、存起來 */
export function drawHills(p: Plot, s: Scene): void {
  const { g } = p;
  const { lay } = s;
  const { x0, x1, small, size, aside } = lay;
  const step = small ? 2 : 2.5;
  const n = s.rows.length;
  const lit = (part: string) => s.lit === part;

  for (let i = 0; i < lay.base.length; i++) {
    const y = lay.base[i];
    const high = i ? lay.rise : lay.tall;
    const f = outline(s, i);
    // 你畫的那座兩頭都從地面開始，貼著紙邊的時候才有側面
    const closed = !i && !s.villain;
    const pts: Pt[] = closed ? [[x0, y]] : [];
    for (let px = x0; px <= x1; px += step) pts.push([px, y - f(px) * high]);
    if (closed) pts.push([x1, y]);
    if (n || s.villain) {
      const body: Pt[] = [[x0, y + 1], ...pts, [x1, y + 1]];
      g.fillStyle = PAPER;
      g.beginPath();
      body.forEach((v) => g.lineTo(...v));
      g.fill();
      shade(g, body, i === lay.base.length - 1 && !s.villain ? PENS.red.color : PENS.ink.color, { angle: -0.95, gap: small ? 4 : 5.5, width: small ? 2.4 : 3.4, alpha: i ? 0.3 : 0.5, base: 0.05 });
    }
    // 整片山都是 X̄ₙ：從公式點過來才亮。滑過、點到山就亮的話，一整片黃會蓋掉你正在看的東西
    if (lit('xbar') && i) glow(g, pts, small ? 6 : 8);
    brush(g, pts.length > 1 ? pts : [[x0, y], [x1, y]], 'ink', { width: i ? (small ? 1.8 : 2.2) : small ? 2.4 : 3, wobble: 0.4, seed: 20 + i, taper: 0.1 });
  }

  within(p, s, () => funnel(p, s));

  // 最後一排疊上真正的鐘
  const last = s.rows[n - 1];
  if (last && !s.villain) {
    const y = lay.base[n - 1];
    const bell: Pt[] = [];
    const { mean } = s.facts;
    const k = gaussian(mean, mean, last.sd) / last.peak;
    for (let px = x0; px <= x1; px += step) {
      const v = (gaussian(unplace(s, last.n, px), mean, last.sd) / last.peak) * lay.rise;
      if (v > 0.7) bell.push([px, y - Math.min(v, k * lay.rise)]);
    }
    p.hits.push({ part: 'bell', points: bell, area: false });
    if (lit('bell')) glow(g, bell);
    brush(g, bell, 'red', { width: small ? 2.4 : 3.2, seed: 60, dash: [9, 7], taper: 0 });
  }

  if (small && n) {
    p.text('幾個', p.inv([x0 - aside, lay.base[0] - 26]), { pen: 'pencil', size, align: 'right' });
    if (!s.villain) p.text('像鐘', p.inv([x1 + aside, lay.base[0] - 26]), { pen: 'pencil', size });
  }
  for (let i = 0; i < lay.base.length; i++) {
    const count = s.rows[i]?.n;
    if (!count) continue;
    const y = lay.base[i];
    const strong = i === n - 1;
    p.text(small ? short(count) : i ? `${short(count)} 個平均` : '抓 1 個', p.inv([x0 - aside, y - size * 0.38]), { pen: strong && !s.villain ? 'red' : i ? 'pencil' : 'ink', size, align: 'right' });
    if (s.villain) continue;
    const pct = percent(s.rows[i].bell);
    p.text(`${small ? '' : '像鐘 '}${pct}%`, p.inv([x1 + aside, y - size * 0.38]), { pen: pct >= 95 ? 'red' : 'pencil', size });
  }
}

/** 只畫在圖的範圍裡：漏斗、拉直之後的紅線都會衝出去，不能穿過兩邊的數字 */
function within(p: Plot, s: Scene, paint: () => void): void {
  const { x0, x1 } = s.lay;
  p.g.save();
  p.g.beginPath();
  // 柯西就是要看他飛出去，右邊沒有字，讓他飛到紙外
  p.g.rect(x0 - 5, 0, (s.villain ? p.w : x1 + 5) - x0 + 5, p.h);
  p.g.clip();
  paint();
  p.g.restore();
}

function glow(g: CanvasRenderingContext2D, pts: readonly Pt[], width = 9): void {
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.strokeStyle = YELLOW;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.beginPath();
  pts.forEach((v) => g.lineTo(...v));
  g.stroke();
  g.restore();
}

/** 平均 ± σ/√n：越往下越窄，拉直之後變成兩條平行線 */
function funnel(p: Plot, s: Scene): void {
  const { facts, rows, lay } = s;
  if (!facts.mass || s.villain || rows.length < 2) return;
  for (const side of [-1, 0, 1]) {
    const pts = rows.map((r, i): Pt => [place(s, r.n, facts.mean + (side * facts.sd) / Math.sqrt(r.n)), lay.base[i]]);
    const part = side ? 'se' : 'mu';
    p.hits.push({ part, points: pts, area: false });
    if (s.lit === part) glow(p.g, curve(pts));
    brush(p.g, curve(pts), 'pencil', { width: side ? 2 : 1.6, dash: side ? [7, 6] : [3, 6], seed: 70 + side, taper: 0, alpha: 0.9 });
  }
}

/** 漏斗的邊要是彎的，不是一節一節 */
function curve(pts: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [pts[Math.max(i - 1, 0)], pts[i], pts[i + 1], pts[Math.min(i + 2, pts.length - 1)]];
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), b[1] + (c[1] - b[1]) * t]);
    }
  }
  return [...out, pts[pts.length - 1]];
}

/** 一串真的抓出來的平均，從山上一排一排往下走 */
export function drawThread(p: Plot, s: Scene, t: Thread): void {
  within(p, s, () => thread(p, s, t));
}

function thread(p: Plot, s: Scene, t: Thread): void {
  const { lay, rows } = s;
  const whole = Math.min(Math.floor(t.step), rows.length - 1);
  const pts: Pt[] = [];
  for (let i = 0; i <= whole; i++) pts.push([place(s, rows[i].n, t.at[i]), lay.base[i]]);
  const f = t.step - whole;
  if (f > 0 && whole < rows.length - 1) {
    const [a, b]: Pt[] = [pts[whole], [place(s, rows[whole + 1].n, t.at[whole + 1]), lay.base[whole + 1]]];
    pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  const fresh = t.ink > 0.99;
  const o = { pen: 'red' as const, width: fresh ? 2.6 : 1.5, alpha: fresh ? 1 : t.ink };
  if (pts.length > 1) brush(p.g, pts, 'red', { ...o, seed: 5, wobble: 0.3, taper: 0 });
  const r = (lay.small ? 3 : 4) * (fresh ? 1 : 0.6);
  p.g.globalAlpha *= o.alpha;
  p.g.fillStyle = PENS.red.color;
  pts.forEach(([x, y], i) => {
    if (x < lay.x0 - 40 || x > lay.x1 + 40) return;
    p.g.beginPath();
    p.g.arc(x, y, i === pts.length - 1 && fresh ? r * 1.7 : r, 0, 7);
    p.g.fill();
  });
}
