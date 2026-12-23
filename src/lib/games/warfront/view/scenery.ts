/**
 * 山水。先畫好兩張：
 *   ghost：霧裡也看得到的——極淡的遠山、烽火台、對面的城影。留白不是空的，是還沒畫。
 *   painted：全部畫完的樣子。遊戲只露出你走到的地方。
 */
import { createRng, type Rng } from '@/lib/kit/rng';
import type { Layout } from './layout';
import { INK, PAPER, brush, curve, pen, sheet, smooth, tex, texAt, wash, type G, type Pt } from './ink';

const WET = [30, 35, 43] as const;

interface Range {
  /** 稜線高度 y(x) */
  top: (x: number) => number;
  /** 墨往下染多深 */
  depth: number;
  tone: number;
  /** 蓋掉後面的山多少（近山實、遠山透） */
  cover: number;
  /** 皴：山壁上直向的摺痕有多明顯 */
  fold: number;
  seed: number;
  from?: number;
  to?: number;
}

/** 幾重山一次渲染：每一重都是稜線處最濃、往下化進霧裡 */
function mountains(l: Layout, ranges: Range[], scale = 1.3): HTMLCanvasElement {
  const n = Math.ceil(l.width / scale) + 2;
  const tops = ranges.map((r) => Float32Array.from({ length: n }, (_, i) => r.top(i * scale)));
  // 山壁的摺往兩側斜下去，方向跟著稜線的坡度
  const lean = tops.map((t) => Float32Array.from(t, (_, i) => {
    const slope = (t[Math.min(n - 1, i + 9)] - t[Math.max(0, i - 9)]) / (18 * scale);
    return Math.max(-0.7, Math.min(0.7, slope * 0.75));
  }));
  return wash(l.width, l.height, scale, WET, (x, y) => {
    const xi = Math.round(x / scale);
    let ink = 0;
    for (let k = 0; k < ranges.length; k++) {
      const r = ranges[k];
      const rough = (tex(x * 4 + r.seed, y * 4) - 0.5) * 4;
      const deep = y - tops[k][xi] + rough;
      if (deep < -1.2) continue;
      const d = Math.max(0, deep) / r.depth;
      if (d > 1.2) continue;
      const side = (r.from === undefined ? 1 : smooth(r.from, r.from + 90, x)) * (r.to === undefined ? 1 : 1 - smooth(r.to - 90, r.to, x));
      if (side <= 0) continue;
      const cloud = tex(x * 0.8 + r.seed * 3, y * 0.8 + r.seed);
      const u = x - deep * lean[k][xi];
      const crease = tex(u * 2.6 + r.seed * 7, deep * 0.45 + r.seed + u * 0.2);
      const body = Math.exp(-d * 3.1) * (0.35 + 0.95 * cloud);
      const rim = Math.exp(-Math.max(0, deep) / 2.6) * 0.5 * (0.3 + 1.1 * tex(x * 1.4 + r.seed, 90));
      const fold = r.fold * smooth(0.52, 0.68, crease) * Math.exp(-d * 2) * (0.5 + cloud);
      const fade = (1 - smooth(0.5, 1.2, d)) * smooth(-1.2, 0.8, deep);
      ink *= 1 - r.cover * side * Math.exp(-d * 0.9) * smooth(-1.2, 0.8, deep);
      ink = 1 - (1 - ink) * (1 - Math.min(0.94, r.tone * (body + rim + fold)) * side * fade);
    }
    return ink;
  });
}

interface Peak { x: number; high: number; wide: number; /** 越大山頂越平、山壁越陡 */ steep?: number }

/** 稜線：幾座主峰是構圖，其餘交給雜訊 */
const ridge = (seed: number, base: number, rough: number, wave: number, peaks: Peak[] = []) => (x: number) => {
  let up = 0;
  for (const p of peaks) up = Math.max(up, p.high * Math.exp(-(Math.abs((x - p.x) / p.wide) ** (p.steep ?? 1.7))));
  const big = texAt(x * wave + seed * 37, seed * 53) - 0.5;
  const mid = 1 - Math.abs(texAt(x * wave * 3 + seed * 11, seed * 91) - 0.5) * 4;
  return base - up - rough * (big * 2 + mid * 0.5) - (texAt(x * 1.7, seed * 17) - 0.5) * rough * 0.4;
};

/** 點苔：順著稜線的一撮一撮濃墨點 */
function moss(g: G, rng: Rng, x: number, y: number, r: number, n: number): void {
  g.fillStyle = INK;
  for (let i = 0; i < n; i++) {
    g.globalAlpha = rng.range(0.35, 0.85);
    g.beginPath();
    g.ellipse(x + rng.gauss(0, r), y + rng.gauss(0, r * 0.45), rng.range(0.8, 2.3), rng.range(0.6, 1.5), rng.range(-0.5, 0.5), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

export function pine(g: G, rng: Rng, x: number, y: number, h: number, tone = 1): void {
  const lean = rng.range(-0.18, 0.18);
  const trunk = curve([[x, y], [x + lean * h * 0.3 + rng.range(-2, 2), y - h * 0.4], [x + lean * h, y - h]], 3);
  brush(g, trunk, { width: Math.max(1.6, h * 0.055), dry: 0.3, taper: 0.12, rng, alpha: 0.9 * tone });
  const tiers = Math.max(3, Math.round(h / 11));
  g.save();
  g.strokeStyle = INK;
  g.lineCap = 'round';
  for (let i = 0; i < tiers; i++) {
    const t = 0.36 + (0.64 * i) / (tiers - 1);
    const cx = x + lean * h * t;
    const cy = y - h * t;
    const span = h * (0.4 - 0.26 * t) * rng.range(0.8, 1.25);
    const side = i % 2 ? 1 : -1;
    const bx = cx + side * span * 0.45;
    g.globalAlpha = 0.16 * tone;
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(bx, cy, span * 0.85, h * 0.045, 0, 0, Math.PI * 2);
    g.fill();
    // 松針：扇形短線
    g.lineWidth = Math.max(0.5, h * 0.011);
    const fans = Math.round(5 + span / 5);
    for (let f = 0; f < fans; f++) {
      const fx = bx + ((f / (fans - 1)) * 2 - 1) * span * 0.8;
      const fy = cy + rng.range(-1.5, 1.5) + Math.abs(f / (fans - 1) - 0.5) * h * 0.04;
      g.globalAlpha = rng.range(0.5, 0.95) * tone;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + (k / 5 - 0.5) * 2.5;
        g.moveTo(fx, fy);
        g.lineTo(fx + Math.cos(a) * h * 0.062, fy + Math.sin(a) * h * 0.05);
      }
      g.stroke();
    }
  }
  g.restore();
}

/** 遠處的樹：一根桿、幾坨濃墨 */
function tree(g: G, rng: Rng, x: number, y: number, h: number, tone = 1): void {
  brush(g, curve([[x, y], [x + rng.range(-1.5, 1.5), y - h * 0.5], [x + rng.range(-2, 2), y - h * 0.9]], 2), { width: Math.max(1, h * 0.06), dry: 0.2, taper: 0, rng, alpha: 0.8 * tone });
  g.save();
  g.fillStyle = INK;
  const n = Math.round(6 + h * 0.35);
  for (let i = 0; i < n; i++) {
    const t = rng.range(0.32, 1);
    g.globalAlpha = rng.range(0.25, 0.75) * tone;
    g.beginPath();
    g.ellipse(x + rng.gauss(0, h * 0.17 * (1.25 - t)), y - h * t, rng.range(0.05, 0.12) * h, rng.range(0.025, 0.055) * h, rng.range(-0.3, 0.3), 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

export function rock(g: G, rng: Rng, x: number, y: number, w: number, h: number, tone = 1): void {
  const pts: Pt[] = [[x - w / 2, y], [x - w * rng.range(0.36, 0.46), y - h * rng.range(0.3, 0.7)], [x - w * rng.range(0.1, 0.28), y - h * rng.range(0.7, 1)], [x + w * rng.range(0, 0.14), y - h * rng.range(0.55, 0.9)], [x + w * rng.range(0.2, 0.34), y - h * rng.range(0.4, 0.75)], [x + w * 0.46, y - h * rng.range(0.1, 0.3)], [x + w / 2, y]];
  g.save();
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  const under = g.createLinearGradient(0, y - h, 0, y);
  under.addColorStop(0.3, 'rgba(239,232,218,.95)');
  under.addColorStop(1, 'rgba(239,232,218,0)');
  g.fillStyle = under;
  g.fill();
  const grad = g.createLinearGradient(x - w * 0.1, y - h, x + w * 0.05, y);
  grad.addColorStop(0, `rgba(30,35,43,${0.5 * tone})`);
  grad.addColorStop(0.45, `rgba(30,35,43,${0.24 * tone})`);
  grad.addColorStop(1, 'rgba(30,35,43,0)');
  g.fillStyle = grad;
  g.fill();
  g.restore();
  brush(g, pts.flatMap((p, i): Pt[] => (i ? [[(pts[i - 1][0] + p[0]) / 2, (pts[i - 1][1] + p[1]) / 2 - rng.range(0, 1.5)], p] : [p])), { width: Math.max(2, h * 0.1), dry: 0.55, taper: 0.1, rng, alpha: 0.85 * tone });
  for (let i = 0; i < 5; i++) {
    const sx = x + rng.range(-0.05, 0.38) * w;
    const sy = y - h * rng.range(0.45, 0.85);
    brush(g, curve([[sx, sy], [sx + w * 0.05, sy + h * 0.2], [sx + w * rng.range(0.02, 0.12), sy + h * 0.38]], 3), { width: Math.max(1.5, h * 0.06), dry: 0.75, rng, alpha: 0.55 * tone });
  }
}

/** 烽火台：上窄下寬的土墩，台面有垛 */
export function tower(g: G, rng: Rng, x: number, y: number, h: number, tone: number): void {
  const w = h * 0.62;
  const up = w * 0.36;
  const top = y - h;
  g.save();
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.lineTo(x - up, top);
  g.lineTo(x + up, top);
  g.lineTo(x + w / 2, y);
  g.closePath();
  g.fillStyle = PAPER;
  g.globalAlpha = 0.9 * Math.min(1, tone * 1.5);
  g.fill();
  const grad = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  grad.addColorStop(0, `rgba(30,35,43,${0.06 * tone})`);
  grad.addColorStop(0.55, `rgba(30,35,43,${0.3 * tone})`);
  grad.addColorStop(1, `rgba(30,35,43,${0.72 * tone})`);
  g.globalAlpha = 1;
  g.fillStyle = grad;
  g.fill();
  g.restore();
  const line = (a: Pt, b: Pt, width: number, dry = 0.35) => brush(g, curve([a, b], 3), { width, dry, taper: 0.06, rng, alpha: 0.95 * tone });
  line([x - w / 2, y], [x - up, top], h * 0.045);
  line([x + w / 2, y], [x + up, top], h * 0.075);
  line([x - up - h * 0.07, top], [x + up + h * 0.07, top], h * 0.07);
  for (let i = -1; i <= 1; i++) line([x + i * up * 0.82, top], [x + i * up * 0.82, top - h * 0.12], h * 0.1, 0.2);
  for (let i = 1; i < 4; i++) line([x - up - (w / 2 - up) * (i / 4) + 2, top + (h * i) / 4], [x + up * rng.range(0, 0.9), top + (h * i) / 4], h * 0.018, 0.7);
}

/** 城：一面牆、一座門樓。flip 時門朝左 */
export function castle(g: G, rng: Rng, x: number, y: number, h: number, face: 1 | -1, tone: number): void {
  const X = (v: number) => x + v * h * face;
  const Y = (v: number) => y - v * h;
  const line = (pts: Pt[], width: number, dry = 0.3, taper = 0.05) => brush(g, curve(pts.map(([a, b]) => [X(a), Y(b)] as Pt), 3), { width: width * h, dry, taper, rng, alpha: 0.95 * tone });
  g.save();
  g.beginPath();
  g.moveTo(X(-0.85), Y(-0.04));
  g.lineTo(X(-0.78), Y(0.62));
  g.lineTo(X(0.3), Y(0.62));
  g.lineTo(X(0.4), Y(-0.04));
  g.closePath();
  g.fillStyle = PAPER;
  g.globalAlpha = Math.min(1, tone * 1.6) * 0.95;
  g.fill();
  const grad = g.createLinearGradient(X(-0.8), Y(0.6), X(0.4), Y(0));
  grad.addColorStop(0, `rgba(30,35,43,${0.5 * tone})`);
  grad.addColorStop(0.5, `rgba(30,35,43,${0.14 * tone})`);
  grad.addColorStop(1, `rgba(30,35,43,${0.3 * tone})`);
  g.globalAlpha = 1;
  g.fillStyle = grad;
  g.fill();
  // 城門
  g.fillStyle = `rgba(20,21,25,${0.92 * tone})`;
  g.beginPath();
  g.moveTo(X(0.02), Y(0));
  g.lineTo(X(0.02), Y(0.22));
  g.quadraticCurveTo(X(0.14), Y(0.4), X(0.26), Y(0.22));
  g.lineTo(X(0.26), Y(0));
  g.closePath();
  g.fill();
  g.restore();
  // 磚縫
  for (let r = 1; r < 6; r++) {
    const v = r * 0.1;
    line([[-0.8 + v * 0.05, v], [-0.05 + rng.range(-0.2, 0.02), v]], 0.012, 0.8);
  }
  line([[-0.85, -0.04], [-0.78, 0.62]], 0.04);
  line([[0.4, -0.04], [0.3, 0.62]], 0.055);
  line([[-0.86, 0.62], [0.38, 0.62]], 0.045, 0.25);
  // 垛口
  for (let i = 0; i < 8; i++) line([[-0.8 + i * 0.155, 0.62], [-0.8 + i * 0.155, 0.71]], 0.075, 0.15, 0);
  // 門樓：柱、兩重簷
  for (const c of [-0.32, -0.1, 0.12]) line([[c, 0.68], [c, 1.0]], 0.03, 0.2);
  const roof = (v: number, half: number, lift: number) => {
    g.save();
    g.globalAlpha = 0.82 * tone;
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(X(-0.1 - half), Y(v + lift));
    g.quadraticCurveTo(X(-0.1 - half * 0.6), Y(v), X(-0.1), Y(v + 0.015));
    g.quadraticCurveTo(X(-0.1 + half * 0.6), Y(v), X(-0.1 + half), Y(v + lift));
    g.quadraticCurveTo(X(-0.1 + half * 0.5), Y(v + 0.1), X(-0.1 + half * 0.46), Y(v + 0.2));
    g.lineTo(X(-0.1 - half * 0.46), Y(v + 0.2));
    g.quadraticCurveTo(X(-0.1 - half * 0.5), Y(v + 0.1), X(-0.1 - half), Y(v + lift));
    g.fill();
    g.restore();
    line([[-0.1 - half * 1.04, v + lift + 0.02], [-0.1 - half * 0.5, v + 0.03], [-0.1, v + 0.02], [-0.1 + half * 0.5, v + 0.03], [-0.1 + half * 1.04, v + lift + 0.02]], 0.035, 0.35, 0.1);
  };
  roof(0.98, 0.5, 0.07);
  for (const c of [-0.24, 0.04]) line([[c, 1.15], [c, 1.27]], 0.03, 0.2);
  roof(1.25, 0.38, 0.06);
  line([[-0.28, 1.46], [0.08, 1.46]], 0.045, 0.2, 0.1);
}

/** 橋的拱起高度，兵走在上面要跟著墊高 */
export const BRIDGE_SPAN = 34;
export const archLift = (s: number, man: number) => {
  const t = (s - 500) / BRIDGE_SPAN;
  return Math.abs(t) >= 1 ? 0 : man * 0.34 * (Math.cos(t * Math.PI) + 1) * 0.5;
};

function bridge(g: G, rng: Rng, l: Layout): void {
  const u = l.man * l.at(500).size;
  const deck = (v: number, dy: number): Pt => { const p = l.at(500 + v * BRIDGE_SPAN); return [p.x, p.y - archLift(500 + v * BRIDGE_SPAN, u) + dy]; };
  const ts = Array.from({ length: 13 }, (_, i) => i / 6 - 1);
  const top = ts.map((t) => deck(t, u * 0.12));
  const mid = l.at(500);
  const w = Math.abs(top[12][0] - top[0][0]) || u;
  g.save();
  g.beginPath();
  top.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.lineTo(top[12][0], top[12][1] + u * 0.42);
  g.lineTo(mid.x + (top[12][0] - top[0][0]) * 0.27, mid.y + u * 0.5);
  g.quadraticCurveTo(mid.x, mid.y - u * 0.42, mid.x - (top[12][0] - top[0][0]) * 0.27, mid.y + u * 0.5);
  g.lineTo(top[0][0], top[0][1] + u * 0.42);
  g.closePath();
  g.fillStyle = PAPER;
  g.fill();
  g.fillStyle = 'rgba(30,35,43,.42)';
  g.fill();
  g.restore();
  brush(g, curve(top, 3), { width: u * 0.12, dry: 0.3, taper: 0.05, rng });
  brush(g, curve([[mid.x - w * 0.27, mid.y + u * 0.5], [mid.x - w * 0.18, mid.y + u * 0.14], [mid.x, mid.y + u * 0.03], [mid.x + w * 0.18, mid.y + u * 0.14], [mid.x + w * 0.27, mid.y + u * 0.5]], 3), { width: u * 0.08, dry: 0.3, taper: 0.05, rng });
  for (let i = 0; i < 12; i += 1) {
    const [x, y] = top[i];
    brush(g, curve([[x, y], [x, y - u * 0.3]], 2), { width: u * 0.055, dry: 0.2, taper: 0, rng });
  }
  brush(g, curve(ts.map((t) => deck(t, -u * 0.2)), 3), { width: u * 0.06, dry: 0.4, taper: 0.03, rng });
}

/** 水：幾道很淡的橫筆，從橋下往外散 */
function water(g: G, rng: Rng, l: Layout): void {
  const m = l.at(500);
  const u = l.man * m.size;
  // 水只畫到畫的下緣，再下面是寫字的桌面
  const deep = Math.min(l.tall ? 1.8 : 2.3, (l.floor - 14 - m.y) / u - 0.42);
  const n = Math.round(l.tall ? 16 : deep * 11);
  for (let i = 0; i < n; i++) {
    const t = (i + rng.range(0, 0.8)) / n;
    const y = m.y + u * (0.42 + t * deep);
    const half = u * (0.35 + t * (l.tall ? 0.9 : 2.8)) * rng.range(0.35, 1);
    const x = m.x + t * u * (l.tall ? 0.9 : 1.6) + rng.range(-1, 1) * half * 0.5;
    brush(g, curve([[x - half, y], [x - half * 0.3, y + rng.range(-2, 2)], [x + half * 0.4, y + rng.range(-2, 2)], [x + half, y]], 4), { width: rng.range(1, 3.4), dry: 0.7, taper: 0.4, rng, alpha: 0.55 * (1 - t * 0.7) });
  }
}

/** 地面：路是留白，兩旁用墨染出來 */
function road(g: G, rng: Rng, l: Layout, dpr: number): void {
  const u = l.man;
  const trace = (q: G, dy: number, wide: number, wobble: number) => {
    q.lineWidth = wide;
    q.beginPath();
    for (let s = -20; s <= 1020; s += 6) {
      const p = l.at(s);
      const y = p.y + dy * p.size + (texAt(s * 0.7 + dy * 9 + 90, 40 + wide) - 0.5) * wobble;
      if (s > -20) q.lineTo(p.x, y);
      else q.moveTo(p.x, y);
    }
    q.stroke();
  };
  const c = sheet(l.width * dpr, l.height * dpr);
  const q = pen(c);
  q.scale(dpr, dpr);
  // 先在很小的畫布上畫再放大，邊緣自然就暈開了，比疊很多層細
  for (const [dy, wide, alpha, k] of [[0.2, 1.5, 0.3, 14], [0.44, 0.55, 0.42, 8]]) {
    const small = sheet(l.width / k, l.height / k);
    const t = pen(small);
    t.scale(1 / k, 1 / k);
    t.lineCap = 'round';
    t.lineJoin = 'round';
    t.strokeStyle = 'rgb(30,35,43)';
    trace(t, u * dy, u * wide, u * 0.3);
    const half = sheet(l.width / 3, l.height / 3);
    pen(half).drawImage(small, 0, 0, half.width, half.height);
    q.globalAlpha = alpha;
    q.drawImage(half, 0, 0, l.width, l.height);
  }
  q.globalAlpha = 1;
  q.globalCompositeOperation = 'destination-out';
  q.lineCap = 'round';
  q.lineJoin = 'round';
  q.globalAlpha = 0.45;
  for (const w of [0.58, 0.48, 0.38]) trace(q, u * 0.1, u * w, u * 0.12);
  // 用雲狀雜訊吃掉一些，才不會像鋪了柏油
  q.globalAlpha = 1;
  q.drawImage(wash(l.width, l.height, 2, [0, 0, 0], (x, y) => 0.95 * smooth(0.42, 0.68, tex(x * 1.3, y * 2.2 + 200))), 0, 0, l.width, l.height);
  g.drawImage(c, 0, 0, l.width, l.height);

  const n = Math.round(l.road.length / 22);
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const s0 = (i / n) * 1000 + rng.range(-6, 6);
      if (s0 > 455 && s0 < 535) continue;
      const len = rng.range(14, 44);
      const pts: Pt[] = [];
      for (let k = 0; k <= 4; k++) {
        const p = l.at(s0 + (len * k) / 4);
        pts.push([p.x, p.y + (side < 0 ? -u * 0.15 : u * 0.38) * p.size + rng.range(-1.5, 1.5)]);
      }
      brush(g, curve(pts, 4), { width: rng.range(1, side > 0 ? 4.5 : 2.4), dry: 0.72, rng, alpha: side > 0 ? 0.7 : 0.45 });
    }
  }
}

function grass(g: G, rng: Rng, x: number, y: number, h: number): void {
  for (let i = 0; i < 5; i++) {
    const a = rng.range(-0.7, 0.7);
    brush(g, curve([[x + i * 2 - 5, y], [x + i * 2 - 5 + a * h * 0.4, y - h * 0.6], [x + i * 2 - 5 + a * h, y - h * rng.range(0.7, 1)]], 2), { width: 1.7, dry: 0.3, taper: 0.4, rng, alpha: 0.75 });
  }
}

export interface Scenery {
  ghost: HTMLCanvasElement;
  painted: HTMLCanvasElement;
}

export function paintScenery(l: Layout, dpr: number): Scenery {
  const ghost = sheet(l.width * dpr, l.height * dpr);
  const painted = sheet(l.width * dpr, l.height * dpr);
  const gg = pen(ghost);
  const gp = pen(painted);
  gg.scale(dpr, dpr);
  gp.scale(dpr, dpr);
  (l.tall ? hanging : handscroll)(gg, gp, l, dpr);
  return { ghost, painted };
}

/** 沿著稜線長樹和苔 */
function dress(g: G, rng: Rng, l: Layout, r: Range, trees: number, size: number): void {
  const { width: W, man } = l;
  const a = r.from ?? 0;
  const b = r.to ?? W;
  for (let x = a; x < b; x += rng.range(8, 30)) if (rng.chance(0.55)) moss(g, rng, x, r.top(x) + 2, man * 0.11, rng.int(2, 7));
  for (let i = 0; i < trees; i++) {
    // 樹是一叢一叢的，不是等距的電線桿
    const cx = rng.range(a, b);
    for (let k = rng.int(1, 5); k > 0; k--) {
      const x = cx + rng.gauss(0, man * 0.5);
      tree(g, rng, x, r.top(x) + 4, man * size * rng.range(0.6, 1.2), 0.85);
    }
  }
}

function handscroll(ghost: G, g: G, l: Layout, dpr: number): void {
  const { width: W, floor: F, man } = l;
  const rng = createRng(31);
  const wave = 0.17 * (1280 / W);
  const X = (v: number) => v * W;
  const peaksFar: Peak[] = [{ x: X(0.76), high: F * 0.36, wide: X(0.085), steep: 1.5 }, { x: X(0.865), high: F * 0.25, wide: X(0.06), steep: 1.4 }, { x: X(0.3), high: F * 0.13, wide: X(0.12) }];
  const back = ridge(3, F * 0.55, F * 0.07, wave, peaksFar);
  ghost.drawImage(mountains(l, [{ top: back, depth: F * 0.3, tone: 0.24, cover: 0, fold: 0, seed: 5 }], 2), 0, 0, W, l.height);

  const mid: Range = { top: ridge(8, F * 0.62, F * 0.06, wave * 1.3, [{ x: X(0.68), high: F * 0.24, wide: X(0.045), steep: 2 }, { x: X(0.93), high: F * 0.27, wide: X(0.07), steep: 1.8 }, { x: X(0.13), high: F * 0.17, wide: X(0.09) }, { x: X(0.4), high: F * 0.1, wide: X(0.05) }]), depth: F * 0.3, tone: 0.72, cover: 0.82, fold: 0.7, seed: 19 };
  const near: Range = { top: ridge(5, F * 0.72, F * 0.05, wave * 1.7, [{ x: X(0.03), high: F * 0.14, wide: X(0.08) }, { x: X(0.27), high: F * 0.1, wide: X(0.06) }, { x: X(0.8), high: F * 0.17, wide: X(0.05), steep: 2 }, { x: X(0.6), high: F * 0.09, wide: X(0.035) }]), depth: F * 0.2, tone: 0.92, cover: 0.94, fold: 0.8, seed: 41 };
  g.drawImage(mountains(l, [{ top: back, depth: F * 0.36, tone: 0.5, cover: 0, fold: 0.5, seed: 5 }, mid, near]), 0, 0, W, l.height);
  dress(g, rng, l, mid, Math.round(W / 120), 0.42);
  dress(g, rng, l, near, Math.round(W / 90), 0.62);

  for (const b of l.beacons) hill(ghost, g, rng, l, b);
  road(g, rng, l, dpr);
  water(g, rng, l);
  bridge(g, rng, l);
  for (const [s, w, h] of [[205, 1.9, 0.75], [240, 1.1, 0.45], [398, 1.4, 0.55], [612, 1.5, 0.6], [706, 2.3, 0.95], [748, 1.2, 0.5], [868, 1.8, 0.8]]) {
    const p = l.at(s);
    rock(g, rng, p.x, p.y + man * 0.95, man * w, man * h);
    grass(g, rng, p.x + man * w * 0.55, p.y + man * 0.97, man * 0.34);
  }
  for (const s of [172, 318, 655, 832]) {
    const p = l.at(s);
    pine(g, rng, p.x, p.y - man * 0.16, man * rng.range(1.6, 2.1));
    pine(g, rng, p.x + man * rng.range(0.5, 0.8), p.y - man * 0.1, man * rng.range(0.9, 1.3), 0.9);
  }
  castles(ghost, g, l, 2.1);
}

/** 烽火台站的山頭：每座的胖瘦、歪向都不同，底下化進霧裡 */
function hill(ghost: G, g: G, rng: Rng, l: Layout, b: Layout['beacons'][number]): void {
  const u = l.man * b.size;
  const w = u * (l.tall ? 2.1 : 3.1) * rng.range(0.85, 1.2);
  const h = u * (l.tall ? 1.15 : 2) * rng.range(0.85, 1.2);
  const tilt = rng.range(-0.18, 0.18) * w;
  const side = (sign: number): Pt[] => {
    const out: Pt[] = [];
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      const spread = (0.13 + 0.42 * t ** (sign * tilt > 0 ? 0.75 : 1.35)) * w;
      out.push([b.x + sign * spread + tilt * t * 0.4 + (i ? rng.range(-0.035, 0.035) * w : 0), b.y + u * 0.05 + h * t]);
    }
    return out;
  };
  const left = side(-1);
  const right = side(1);
  const outline = [...left].reverse().concat(right);
  g.save();
  g.beginPath();
  outline.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  const fill = g.createLinearGradient(0, b.y, 0, b.y + h);
  fill.addColorStop(0, 'rgba(239,232,218,.96)');
  fill.addColorStop(0.55, 'rgba(239,232,218,.8)');
  fill.addColorStop(1, 'rgba(239,232,218,0)');
  g.fillStyle = fill;
  g.fill();
  g.clip();
  const x0 = b.x - w;
  g.drawImage(
    wash(w * 2, h + 4, 1.2, WET, (x, y) => {
      const v = y / h;
      const across = (x - w - tilt * v * 0.4) / (w * (0.13 + 0.42 * v));
      const crease = tex((x + across * y * 0.5) * 3 + b.at, y * 0.8);
      return (1 - smooth(0.55, 1, v)) * (0.12 + 0.5 * smooth(-0.5, 1, across) + 0.5 * smooth(0.5, 0.66, crease)) * (0.6 + 0.6 * tex(x * 2, y * 2 + b.at));
    }),
    x0, b.y, w * 2, h + 4,
  );
  g.restore();
  brush(g, curve(left, 3), { width: u * 0.1, dry: 0.62, taper: 0.2, rng, alpha: 0.85 });
  brush(g, curve(right, 3), { width: u * 0.17, dry: 0.6, taper: 0.2, rng, alpha: 0.9 });
  for (let i = 0; i < 12; i++) {
    const t = rng.range(0.05, 0.6);
    const x = b.x + rng.range(-0.2, 0.75) * w * (0.13 + 0.42 * t);
    const y = b.y + h * t;
    brush(g, curve([[x, y], [x + u * 0.05, y + h * 0.1], [x + u * rng.range(0.02, 0.2), y + h * 0.22]], 3), { width: u * rng.range(0.05, 0.12), dry: 0.75, rng, alpha: 0.6 });
  }
  for (const line of [left, right]) for (let i = 2; i < 7; i += 2) moss(g, rng, line[i][0], line[i][1], u * 0.1, 5);
  for (let i = 0; i < 3; i++) { const p = rng.pick(rng.chance(0.5) ? left.slice(2, 6) : right.slice(2, 6)); tree(g, rng, p[0], p[1] + 3, u * rng.range(0.5, 0.8), 0.9); }
  tower(g, createRng(b.at), b.x, b.y + u * 0.08, u * 1.1, 1);
  // 霧裡只看得到台頂和一點山影
  brush(ghost, curve(left.slice(0, 5), 3), { width: u * 0.08, dry: 0.7, rng, alpha: 0.13 });
  brush(ghost, curve(right.slice(0, 5), 3), { width: u * 0.12, dry: 0.7, rng, alpha: 0.13 });
  tower(ghost, createRng(b.at), b.x, b.y + u * 0.08, u * 1.1, 0.3);
}

function castles(ghost: G, g: G, l: Layout, size: number): void {
  const [mine, theirs] = l.keeps;
  const h = l.man * size;
  castle(g, createRng(3), mine.x, mine.y + l.man * 0.12, h * mine.size, mine.dir, 1);
  const face = theirs.dir === 1 ? -1 : 1;
  castle(g, createRng(4), theirs.x, theirs.y + l.man * 0.12, h * theirs.size, face, 1);
  castle(ghost, createRng(4), theirs.x, theirs.y + l.man * 0.12, h * theirs.size, face, 0.17);
}

function hanging(ghost: G, g: G, l: Layout, dpr: number): void {
  const { width: W, floor: F, man } = l;
  const rng = createRng(52);
  const H = F - 60;
  const X = (v: number) => v * W;
  const Y = (v: number) => 60 + v * H;
  const wave = 0.5;
  // 主峰偏左，敵城在右上，中間讓一道霧
  const crown = ridge(2, Y(0.31), H * 0.03, wave, [{ x: X(0.3), high: H * 0.27, wide: X(0.17), steep: 1.8 }, { x: X(0.56), high: H * 0.13, wide: X(0.12), steep: 1.6 }, { x: X(0.02), high: H * 0.12, wide: X(0.13) }]);
  ghost.drawImage(mountains(l, [{ top: crown, depth: H * 0.24, tone: 0.26, cover: 0, fold: 0, seed: 4 }], 2), 0, 0, W, l.height);
  const shelf = (v: number, seed: number, tone: number, peaks: Peak[]): Range => ({ top: ridge(seed, Y(v), H * 0.022, wave * 1.6, peaks), depth: H * 0.15, tone, cover: 0.95, fold: 0.8, seed: seed * 9 });
  const shelves: Range[] = [
    shelf(0.375, 9, 0.75, [{ x: X(0.95), high: H * 0.16, wide: X(0.2), steep: 1.8 }, { x: X(0.12), high: H * 0.07, wide: X(0.18) }]),
    shelf(0.6, 11, 0.85, [{ x: X(0.02), high: H * 0.13, wide: X(0.17) }, { x: X(0.62), high: H * 0.09, wide: X(0.2) }]),
    shelf(0.88, 15, 0.9, [{ x: X(0.98), high: H * 0.15, wide: X(0.16) }, { x: X(0.34), high: H * 0.1, wide: X(0.22) }]),
  ];
  g.drawImage(mountains(l, [{ top: crown, depth: H * 0.34, tone: 0.66, cover: 0, fold: 0.7, seed: 4 }, ...shelves], 1), 0, 0, W, l.height);
  dress(g, rng, l, { ...shelves[0], top: crown }, 3, 0.4);
  for (const r of shelves) dress(g, rng, l, r, 4, 0.6);
  for (const b of [...l.beacons].reverse()) hill(ghost, g, rng, l, b);
  road(g, rng, l, dpr);
  water(g, rng, l);
  bridge(g, rng, l);
  for (const [s, w, h] of [[150, 1.4, 0.5], [330, 1.6, 0.8], [645, 1.5, 0.7], [820, 1.2, 0.5]]) {
    const p = l.at(s);
    rock(g, rng, p.x, p.y + man * 0.85 * p.size, man * w * p.size, man * h * p.size);
  }
  for (const s of [190, 330, 575, 690, 850]) { const p = l.at(s); pine(g, rng, p.x + 6, p.y - man * 0.14, man * rng.range(1.2, 1.6) * p.size); }
  castles(ghost, g, l, 1.85);
}
