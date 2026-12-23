/**
 * 把地圖沿著兩點切開，從側面看。
 *   drawProfile(ctx, sight(a, b), { width: 340, height: 120 });
 * 橘線從起點走到第一座擋住它的山，之後變成虛線；被擋住的那一塊山會標出名字和高出幾公尺。
 * fresnel: true 會把那顆橄欖球（第一菲涅耳區）也畫出來。
 */
import { halo, INK, MAP_FONT, tint } from './basemap';
import { mountainNear } from './places';
import type { ProfilePoint, Sight } from './sight';
import { SIGNAL } from './waves';

export interface ProfileOptions {
  width: number;
  height: number;
  /** 圖四周留白，px */
  pad?: { top?: number; right?: number; bottom?: number; left?: number };
  fresnel?: boolean;
  /** 兩端的名字 */
  from?: string;
  to?: string;
  /** 固定海拔範圍（公尺）。不給就配合這條剖面，拖曳時會跟著變 */
  range?: [number, number];
  /** 把視線轉成水平，只看它上下幾十公尺。山高一千公尺、橄欖球只有二十公尺胖，不這樣看不到 */
  level?: boolean;
  /** 視線畫到幾成（0～1），做動畫用 */
  progress?: number;
}

export interface ProfileScale {
  x(km: number): number;
  y(m: number): number;
  km(px: number): number;
  m(px: number): number;
  /** 高度比距離放大幾倍 */
  exaggeration: number;
}

/** level 模式下，所有高度都改成「比視線高多少」 */
const flatten = (s: Sight): Sight => {
  const flat = <T extends ProfilePoint>(p: T): T => ({ ...p, ground: p.ground - p.sight, sight: 0 });
  return { ...s, profile: s.profile.map(flat), blocks: s.blocks.map(flat) };
};

/** level 模式看上下多少公尺：以橄欖球的胖瘦為準，山太高就切掉 */
const near = (s: Sight): [number, number] => {
  const fat = Math.max(4, ...s.profile.map((p) => p.fresnel));
  const top = Math.max(...s.profile.map((p) => p.ground));
  return [-3.4 * fat, Math.min(6 * fat, Math.max(1.7 * fat, top * 1.15))];
};

function scaleOf(s: Sight, o: ProfileOptions): ProfileScale {
  const { top = 22, right = 14, bottom = 20, left = 14 } = o.pad ?? {};
  const range = o.range ?? (o.level ? near(s) : undefined);
  let [lo, hi] = range ?? [Infinity, -Infinity];
  if (!range) {
    for (const p of s.profile) {
      lo = Math.min(lo, p.ground);
      hi = Math.max(hi, p.ground, p.sight + (o.fresnel ? p.fresnel : 0));
    }
    lo -= (hi - lo) * 0.08 + 20;
  }
  const kx = (o.width - left - right) / Math.max(s.distanceKm, 0.05);
  const ky = (o.height - top - bottom) / Math.max(hi - lo, 60);
  return {
    x: (km) => left + km * kx,
    // 超出範圍的地面貼著邊畫，不要跑到圖外面
    y: (m) => o.height - bottom - (Math.min(hi, Math.max(lo, m)) - lo) * ky,
    km: (px) => (px - left) / kx,
    m: (px) => lo + (o.height - bottom - px) / ky,
    exaggeration: (ky * 1000) / kx,
  };
}

export function drawProfile(ctx: CanvasRenderingContext2D, path: Sight, o: ProfileOptions): ProfileScale {
  const s = o.level ? flatten(path) : path;
  const k = scaleOf(s, o);
  const pts = s.profile;
  const floor = o.height - (o.pad?.bottom ?? 20);
  const progress = o.progress ?? 1;
  const end = pts[pts.length - 1];
  ctx.save();

  const land = new Path2D();
  land.moveTo(k.x(0), floor);
  for (const p of pts) land.lineTo(k.x(p.d), k.y(p.ground));
  land.lineTo(k.x(end.d), floor);
  land.closePath();
  const high = Math.max(...pts.map((p) => p.ground));
  const low = Math.min(...pts.map((p) => p.ground));
  const fill = ctx.createLinearGradient(0, k.y(high), 0, floor);
  for (let i = 0; i <= 5; i++) {
    const [r, g, b] = tint(high + ((low - 200 - high) * i) / 5);
    fill.addColorStop(i / 5, `rgb(${r * 0.9 | 0}, ${g * 0.92 | 0}, ${b * 0.86 | 0})`);
  }
  ctx.fillStyle = fill;
  ctx.fill(land);

  // 切開的斷面畫斜線，被擋住的那幾塊填深
  ctx.save();
  ctx.clip(land);
  ctx.strokeStyle = 'rgba(60, 70, 50, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -o.height; x < o.width; x += 7) {
    ctx.moveTo(x, o.height);
    ctx.lineTo(x + o.height, 0);
  }
  ctx.stroke();
  if (s.blocks.length) {
    ctx.beginPath();
    let open = false;
    for (const p of pts) {
      const over = p.ground > p.sight;
      if (over && !open) ctx.moveTo(k.x(p.d), k.y(p.sight));
      if (over) ctx.lineTo(k.x(p.d), k.y(p.ground));
      else if (open) ctx.lineTo(k.x(p.d), k.y(p.sight));
      open = over;
    }
    ctx.fillStyle = 'rgba(52, 40, 60, 0.42)';
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let pen = false;
  for (const p of pts) {
    const y = k.y(p.ground);
    // 掉到圖外面的谷底不描邊，才不會看成平地
    if (y > floor - 0.5) pen = false;
    else {
      if (pen) ctx.lineTo(k.x(p.d), y);
      else ctx.moveTo(k.x(p.d), y);
      pen = true;
    }
  }
  ctx.stroke();

  if (o.fresnel) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(k.x(p.d), k.y(p.sight + p.fresnel)) : ctx.moveTo(k.x(p.d), k.y(p.sight + p.fresnel))));
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(k.x(pts[i].d), k.y(pts[i].sight - pts[i].fresnel));
    ctx.closePath();
    ctx.fillStyle = 'rgba(232, 89, 12, 0.26)';
    ctx.fill();
  }

  // 視線：碰到山之前是實線。腳邊一兩公尺的小土堆不算山，除非只有它
  const wall = s.blocks.find((b) => b.over >= 20) ?? s.blocks[0];
  const stop = wall ? (pts.findLast((p) => p.d < wall.d && p.ground <= p.sight)?.d ?? 0) : end.d;
  const shown = end.d * progress;
  const lineTo = (from: number, to: number, dash: number[], alpha: number, width: number) => {
    if (to <= from) return;
    const at = (d: number) => {
      const i = Math.min(pts.length - 1, Math.round((d / end.d) * (pts.length - 1)));
      return pts[i].sight;
    };
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = SIGNAL;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(k.x(from), k.y(at(from)));
    ctx.lineTo(k.x(to), k.y(at(to)));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  };
  lineTo(0, Math.min(stop, shown), [], 1, 2.6);
  if (shown > stop) lineTo(stop, shown, [3, 5], 0.8, 1.6);

  ctx.textBaseline = 'alphabetic';
  const taken: number[] = [];
  // 高的先標，名字擠在一起就只留高的
  const walls = [...s.blocks].sort((a, c) => c.over - a.over).slice(0, 3);
  for (const b of walls) {
    const x = k.x(b.d);
    if (b.over < 15 || b.d > shown || taken.some((t) => Math.abs(t - x) < 74)) continue;
    // 沒名字的只有最高那座值得標
    const name = mountainNear(b)?.name ?? (b === walls[0] ? '沒名字的稜線' : '');
    if (!name) continue;
    ctx.textAlign = x < 50 ? 'left' : x > o.width - 60 ? 'right' : 'center';
    ctx.font = `13px ${MAP_FONT}`;
    halo(ctx, name, x, Math.max(14, k.y(b.ground) - 7), INK, 'rgba(251, 246, 232, 0.92)', 3.5);
    taken.push(x);
  }

  for (const [p, name, align] of [[pts[0], o.from, 'left'], [end, o.to, 'right']] as const) {
    ctx.beginPath();
    ctx.arc(k.x(p.d), k.y(p.sight), 3.6, 0, Math.PI * 2);
    ctx.fillStyle = SIGNAL;
    ctx.strokeStyle = '#fffaf0';
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
    if (!name) continue;
    ctx.textAlign = align;
    ctx.font = `12.5px ${MAP_FONT}`;
    halo(ctx, name, k.x(p.d) + (align === 'left' ? -4 : 4), floor + 15, INK, 'rgba(251, 246, 232, 0)', 0.01);
  }
  ctx.restore();
  return k;
}
