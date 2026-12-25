/** 第一間的畫面。拿到什麼畫什麼，不記狀態 */
import { clamp, ease, lerp } from '@/lib/kit/juice';
import { NIGHT, backdrop, box, dot, lamp, person, poly, text, type G } from '../night';
import type { Bet } from './bet';
import { DARK, FAKE, LAST, LINE, PIECES, lampAt, laps, say } from './numbers';

const TAU = Math.PI * 2;

export interface Frame {
  w: number;
  h: number;
  /** 標題下緣，畫面從這裡開始 */
  top: number;
  /** 路面的 y */
  ground: number;
  /** 開著幾秒，給會動的小東西用 */
  now: number;
}

/** 一步幾 px。最後那兩個數有十位，要拉開才不會疊在一起 */
const stride = (f: Frame, round: number) => (round === LAST ? Math.min(128, f.w * 0.31) : 74);
const scale = (f: Frame) => clamp((f.ground - f.top - (f.w > 700 ? 106 : 92)) / 270, 0.62, 1.3);

export function draw(g: G, f: Frame, b: Bet) {
  if (b.phase === 'after') return outlook(g, f, b.t, b.calm);
  const { w, h, now } = f, u = scale(f), step = stride(f, b.round), x0 = w / 2;
  const p = b.planet, shake = b.calm ? 0 : b.shake * 16;
  box(g, 0, 0, w, h, NIGHT.ink);
  g.save();
  if (shake) g.translate(Math.sin(now * 90) * shake, Math.cos(now * 77) * shake);

  // 縮成一顆球的時候整個移到中間，跑完再變回平路
  const round = Math.min(w * 0.24, (f.ground - f.top) * 0.27, 130);
  const R = Math.exp(lerp(Math.log(w * 30), Math.log(round), p));
  const ground = lerp(f.ground, f.top + (f.h - f.top) * 0.36, p);
  if (p > 0.001) globe(g, f, b, R, ground, p);
  else backdrop(g, { w, h, u, ground, step, px: x0 }, Math.min(b.cam, 4000) * step);

  // 趕路時一秒閃過幾百盞，整片調暗才不會閃
  const fade = p > 0.02 ? 0 : 1 / (1 + (b.speed / 40) ** 2);
  const apart = ease.outCubic(clamp(b.stone, 0, 1)), side = Math.min(w / 2 - 30, 230);
  const me = lerp(lerp(x0 + b.rel * step, x0 - side, apart), x0, p);
  if (fade > 0.03) road(g, f, b, ground, u, step, fade);
  if (b.speed > 200 && p < 0.02 && !b.calm) streaks(g, f, now, ground);

  const running = b.phase === 'square' && b.speed > 0.5;
  const legs = running ? now * 9 : b.phase === 'walk' || b.phase === 'back' ? b.rel * 1.6 : undefined;
  person(g, me, ground, { size: 1.12 * u * lerp(1, 0.8, p), stride: b.calm ? undefined : legs, face: b.phase === 'back' ? -1 : 1 });
  if (fade > 0.03) { g.globalAlpha = fade; host(g, f, b, lerp(x0 + step * 0.98, x0 + side, apart), ground, u); g.globalAlpha = 1; }
  // 燈一滅，四周跟著暗下來
  if (b.phase === 'out') { g.globalAlpha = 0.45 * clamp(b.t * 4, 0, 1); box(g, 0, 0, w, h, NIGHT.road); g.globalAlpha = 1; }
  if (b.stone) slab(g, f, b, ground, u);
  else if (fade > 0.03 && !p) rule(g, f, b, ground, u, step);
  g.restore();
  string(g, f, b, 1 - p);
}

/* ------------------------------------------------ 路 */

function road(g: G, f: Frame, b: Bet, ground: number, u: number, step: number, fade: number) {
  const { w } = f, half = Math.ceil(w / 2 / step) + 1, mid = Math.round(b.cam);
  const x = (n: number) => w / 2 + (n - b.cam) * step;
  const here = b.cam + b.rel;
  for (let n = Math.max(1, mid - half); n <= mid + half; n++) {
    const ours = LINE.indexOf(n), size = n > 99999 ? Math.min(17, step / 7) : n > 9999 ? 17 : 21;
    g.globalAlpha = fade;
    if (ours >= 0) {
      const now = ours === b.round, on = now ? b.glow : ours < b.round ? 1 : 0;
      const gone = now ? clamp(b.stone, 0, 1) : 0, failed = ours === LAST && (b.dead || b.phase === 'fade');
      if (ours <= b.round) lamp(g, x(n), ground, { up: 1 - gone, glow: on, size: 1.1 * u, color: failed ? NIGHT.red : NIGHT.yellow });
      if (now && b.phase === 'ask') text(g, '?', x(n), ground - 206 * u + (b.calm ? 0 : Math.sin(f.now * 3) * 3), 32 * u, NIGHT.yellow);
      if (!gone) text(g, say(n), x(n), ground + 30, size + (n > 99999 || ours > b.round ? 0 : 5), on > 0.5 ? (failed ? NIGHT.red : NIGHT.yellow) : ours > b.round ? NIGHT.dim : NIGHT.cream);
    } else {
      // 路上別的質數也有燈，小一點、暗一點，走過的才有
      if (n < here - 0.5 && lampAt(n)) lamp(g, x(n), ground, { glow: 0.45, size: 0.5 * u, spread: 26 });
      if (n > 99999 && Math.abs(n - FAKE) > 1) continue;
      if (b.stone && n > 99999) continue;
      text(g, say(n), x(n), ground + 30, size, Math.abs(n - here) < 0.5 ? NIGHT.cream : NIGHT.dim);
    }
  }
  g.globalAlpha = 1;
}

/** 跑很快的時候，路面上一條一條的光 */
function streaks(g: G, { w }: Frame, now: number, ground: number) {
  for (let i = 0; i < 16; i++) {
    const y = ground - 8 - ((i * 37) % 150), long = 80 + ((i * 53) % 160);
    g.globalAlpha = 0.12 + (i % 4) * 0.07;
    box(g, w - (((now * (2100 + i * 130) + i * 331) % (w + long * 2)) - long), y, long, 3, i % 3 ? NIGHT.steel : NIGHT.yellow);
  }
  g.globalAlpha = 1;
}

/** 規則用看的：退一步、平方、再往前一步 */
function rule(g: G, f: Frame, b: Bet, ground: number, u: number, step: number) {
  const { w } = f, from = w / 2 - step, y = ground - 262 * u;
  const n = b.phase === 'back' || b.phase === 'square' ? b.n : LINE[b.round - 1];
  if (b.phase === 'back') {
    hop(g, w / 2, from, ground - 96 * u, '−1', u);
    if (b.t > 0.2) text(g, `${say(n! - 1)} × ${say(n! - 1)}`, w / 2, y, 34 * u, NIGHT.cream);
  } else if (b.phase === 'square') text(g, `${say(n! - 1)} × ${say(n! - 1)}`, w / 2, y, 34 * u, NIGHT.cream);
  else if (b.phase === 'ask' || b.phase === 'walk') {
    if (n) fit(g, `${say(n - 1)} × ${say(n - 1)} = ${say((n - 1) ** 2)}`, w / 2, y, 34 * u, w - 32, NIGHT.cream);
    hop(g, from, w / 2, ground - 96 * u, '+1', u);
  }
}

/** 兩格之間的一個小跳躍箭頭 */
function hop(g: G, a: number, b: number, y: number, label: string, u: number) {
  const mid = (a + b) / 2, d = Math.sign(b - a), r = Math.abs(b - a) / 2 - 8;
  g.strokeStyle = NIGHT.yellow;
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(mid, y, r, 20 * u, 0, Math.PI, TAU);
  g.stroke();
  poly(g, [[b - d * 8 - 7, y - 3], [b - d * 8 + 7, y - 3], [b - d * 8, y + 9]], NIGHT.yellow);
  text(g, label, mid, y - 36 * u, 24 * u, NIGHT.yellow);
}

function fit(g: G, s: string, x: number, y: number, size: number, wide: number, fill: string) {
  text(g, '', x, y, size, fill);
  const long = g.measureText(s).width;
  text(g, s, x, y, long > wide ? (size * wide) / long : size, fill);
}

/** 天上那條線：中了幾盞掛幾盞。寬螢幕的標題只佔左半邊，線往下放一點才不會穿過字 */
function string(g: G, f: Frame, b: Bet, alpha: number) {
  if (alpha <= 0) return;
  const wide = Math.min(f.w - 40, 560), gap = wide / 6, y0 = f.top + (f.w > 700 ? 28 : 14);
  const at = (i: number) => ({ x: f.w / 2 + (i - 2.5) * gap, y: y0 + Math.sin(((i + 0.5) / 6) * Math.PI) * 14 });
  g.globalAlpha = alpha;
  g.strokeStyle = NIGHT.steel;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = -1; i <= 6; i++) { const p = at(i); g.lineTo(p.x, p.y); }
  g.stroke();
  LINE.forEach((n, i) => {
    const p = at(i), on = i < b.lit, r = 9, hue = i === LAST && b.phase === 'fade' ? NIGHT.red : NIGHT.yellow;
    if (on) { g.globalAlpha = alpha * 0.22; dot(g, p.x, p.y + r + 2, r * 2, hue); g.globalAlpha = alpha; }
    dot(g, p.x, p.y + r + 2, r, on ? hue : NIGHT.wall);
    const label = on ? (i < LAST ? String(n) : '') : i === LAST && b.dead ? '滅了' : i === b.round ? '?' : '';
    text(g, label, p.x, p.y + 38, 17, on ? NIGHT.yellow : i === LAST && b.dead ? '#ff6a55' : NIGHT.cream);
  });
  g.globalAlpha = 1;
}

/* ------------------------------------------------ 費馬 */

/** 每一盞他怎麼說。一盞比一盞有把握，最後才好笑 */
const SURE = ['會亮', '會亮', '會亮', '當然亮', '還用問？', '一定亮！'];

/** 費馬：長捲髮、白領子。一路跟著你，每盞都說會亮 */
function host(g: G, f: Frame, b: Bet, x: number, ground: number, u: number) {
  const s = 1.12 * u;
  const down = b.split ? ease.outBounce(clamp(b.t / 0.7, 0, 1)) : 0;
  const jump = b.phase === 'lit' && !b.calm ? Math.abs(Math.sin(b.t * 7)) * 10 * u * Math.max(0, 1 - b.t) : 0;
  g.save();
  // 手機右邊不夠躺，往左滑一點，腳藏在石頭後面
  g.translate(x - (f.w < 700 ? down * 48 * u : 0), ground - jump - down * 8);
  g.rotate((down * Math.PI) / 2);
  person(g, 0, 0, { size: s, face: -1, shirt: NIGHT.wall2 });
  g.scale(s, s);
  // 帽子蓋掉，換成假髮
  for (const [dx, dy, r] of [[-1, -72, 11], [-9, -68, 8], [8, -68, 8], [-12, -58, 6], [12, -58, 6], [12, -49, 5.5], [-11, -49, 5.5]] as const) dot(g, dx, dy, r, NIGHT.wood);
  g.beginPath();
  g.ellipse(-1, -61, 8.5, 9.5, 0, 0, TAU);
  g.fillStyle = NIGHT.cream;
  g.fill();
  dot(g, -5, -62, 1.5, NIGHT.ink);
  dot(g, 2, -62, 1.5, NIGHT.ink);
  poly(g, [[-8, -50], [6, -50], [3, -41], [-1, -46], [-5, -41]], NIGHT.cream);
  g.restore();
  const words = b.split ? '' : b.dead ? '⋯⋯' : b.phase === 'fade' ? '咦？' : b.phase === 'lit' ? (b.round === LAST ? '看吧！' : '看吧') : SURE[b.round]!;
  if (words && !(b.stone && !b.split)) bubble(g, x, ground - 122 * u, words, 19 * Math.max(u, 0.8), f.w);
}

function bubble(g: G, x: number, y: number, s: string, size: number, w: number) {
  text(g, '', x, y, size, NIGHT.ink);
  const wide = g.measureText(s).width + 22, high = size + 14, cx = clamp(x, wide / 2 + 6, w - wide / 2 - 6);
  box(g, cx - wide / 2, y - high / 2, wide, high, NIGHT.cream);
  poly(g, [[x - 6, y + high / 2 - 1], [x + 6, y + high / 2 - 1], [x, y + high / 2 + 8]], NIGHT.cream);
  text(g, s, cx, y + 1, size, NIGHT.ink);
}

/* ------------------------------------------------ 最後一趟：跑地球 */

/** 陸地：[經度, 緯度方向的位置 0～1, 大小]，看得出在轉就好 */
const LAND = [[0.2, 0.75, 0.3], [0.9, 0.6, 0.22], [1.7, 0.8, 0.34], [2.6, 0.62, 0.26], [3.4, 0.82, 0.3], [4.3, 0.66, 0.28], [5.1, 0.78, 0.3], [5.8, 0.55, 0.18]] as const;

function globe(g: G, f: Frame, b: Bet, R: number, ground: number, p: number) {
  const { w, h, now } = f, cx = w / 2, cy = ground + R;
  // 天也跟著轉
  g.save();
  g.translate(cx, cy);
  if (!b.calm) g.rotate(-now * 0.9 * p);
  for (let i = 0; i < 70; i++) {
    const a = i * 2.4, r = Math.min(R, 200) + 40 + ((i * 61.7) % Math.hypot(w, h));
    g.globalAlpha = 0.25 + (i % 5) * 0.12;
    dot(g, Math.cos(a) * r, Math.sin(a) * r, 1.3, NIGHT.cream);
  }
  g.restore();
  g.globalAlpha = 1;
  dot(g, cx, cy, R, p > 0.5 ? NIGHT.wall : NIGHT.road);
  if (p > 0.5) {
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, TAU);
    g.clip();
    g.translate(cx, cy);
    g.globalAlpha = clamp((p - 0.5) * 4, 0, 1);
    g.rotate(b.calm ? 0 : -now * 11);
    for (const [a, r, s] of LAND) { g.save(); g.rotate(a); g.beginPath(); g.ellipse(0, -r * R, s * R, s * R * 0.55, 0, 0, TAU); g.fillStyle = NIGHT.steel; g.fill(); g.restore(); }
    g.restore();
  }
  g.globalAlpha = clamp(p * 2 - 1, 0, 1);
  const lap = Math.floor(laps(b.ran)), high = f.top + 26;
  text(g, `繞地球第 ${lap + 1} 圈`, cx, high, Math.min(34, w / 12), NIGHT.yellow);
  text(g, `${say(Math.round(b.ran))} 步`, cx, high + 38, 21, NIGHT.cream);
  g.globalAlpha = 1;
}

/* ------------------------------------------------ 敲開 */

/** 刻著 4,294,967,297 的石頭。裂開之後左小右大，中間一個乘號 */
function slab(g: G, f: Frame, b: Bet, ground: number, u: number) {
  const { w } = f, wide = Math.min(320, w - 128), high = Math.min(120 * u, wide * 0.42), size = Math.min(wide / 7.8, high * 0.42);
  const rise = Math.min(b.stone, 1.08), e = ease.outCubic(b.split), cx = w / 2, top = ground - high * rise;
  // 裂縫，兩塊共用同一條邊
  const cut = 0.31, crack = [[0, 0], [0.03, 0.22], [-0.03, 0.45], [0.035, 0.7], [-0.01, 1]] as const;
  g.save();
  g.beginPath();
  g.rect(0, 0, w, ground);
  if (!b.split) g.clip();
  const left = cx - wide / 2, seam = left + wide * cut;
  const edge = crack.map(([dx, dy]) => [seam + dx * wide, top + dy * high] as const);
  const drift = e * Math.min(24, w * 0.05);
  const piece = (points: (readonly [number, number])[], label: string, x: number, dx: number, turn: number) => {
    g.save();
    g.translate(x + dx, ground);
    g.rotate(turn * e);
    g.translate(-x, -ground);
    poly(g, points, b.split ? NIGHT.yellow : NIGHT.wall2);
    if (b.split) text(g, label, x, top + high / 2 + 1, size, NIGHT.ink);
    g.restore();
  };
  piece([[left + 8, top], ...edge, [left - 4, ground], [left, top + high * 0.4]], say(PIECES[0]), left + (wide * cut) / 2, -drift, -0.05);
  piece([...[...edge].reverse(), [left + wide - 10, top], [left + wide, top + high * 0.55], [left + wide + 4, ground]], say(PIECES[1]), seam + (wide * (1 - cut)) / 2, drift, 0.03);
  if (b.split) { g.globalAlpha = e; text(g, '×', seam, top + high / 2, size, NIGHT.cream); g.globalAlpha = 1; }
  else text(g, say(FAKE), cx, top + high / 2 + 1, size, NIGHT.cream);
  g.restore();

  if (b.split > 0 && b.split < 1 && !b.calm) for (let i = 0; i < 22; i++) {
    const a = -Math.PI * (0.1 + ((i * 0.37) % 0.8)), v = (90 + ((i * 47) % 150)) * b.split;
    g.globalAlpha = 1 - b.split;
    box(g, seam + Math.cos(a) * v, top + high * 0.4 + Math.sin(a) * v + 160 * b.split ** 2, 6 + (i % 4) * 2, 6 + (i % 4) * 2, i % 2 ? NIGHT.yellow : NIGHT.dim);
  }
  g.globalAlpha = 1;
  if (b.left && !b.swing) {
    const rise = b.calm ? 1 : ease.outBack(clamp(b.left.t / 0.25, 0, 1));
    text(g, `餘 ${b.left.n}`, cx, top - 34 * u * rise, 30 * u, '#ff6a55');
  }
  if (b.swing) hammer(g, cx - wide * 0.1, top, b.swing.t, b.swing.p, Math.max(u, 0.8));
}

function hammer(g: G, x: number, y: number, t: number, p: number, u: number) {
  g.save();
  g.translate(x - 100 * u, y - 24 * u);
  g.rotate(lerp(-1.15, 0.12, ease.inQuad(t)));
  box(g, 0, -5 * u, 96 * u, 10 * u, NIGHT.wood);
  box(g, 70 * u, -36 * u, 60 * u, 60 * u, NIGHT.cream);
  text(g, p, 100 * u, -5 * u, 27 * u, NIGHT.ink);
  g.restore();
}

/* ------------------------------------------------ 往後看 */

/** 山路上的一排燈：五盞亮的，一路暗到山頂，最後一盞沒有人知道 */
function outlook(g: G, f: Frame, t: number, still: boolean) {
  const { w, h } = f, floor = f.ground, high = floor - f.top - 60;
  backdrop(g, { w, h, u: 1, ground: floor, step: 74, px: 0 });
  const total = DARK.unknown + 1;
  /** 第 i 盞在哪裡：來回繞著上山，越遠越小 */
  const at = (i: number) => {
    const s = i / (total - 1), far = 1 - (1 - s) ** 1.7;
    const y = floor - far * high * 0.86;
    const swing = Math.sin(s * Math.PI * 3.3 - 1.15) * lerp(0.42, 0.06, far);
    return { x: w / 2 + swing * Math.min(w, 820), y, size: lerp(0.62, 0.16, far) };
  };
  // 山，山路畫在上面
  g.beginPath();
  g.moveTo(-10, floor);
  const peak = at(total - 1), broad = Math.min(w, 860) * 0.72;
  g.lineTo(peak.x - broad, floor);
  g.quadraticCurveTo(peak.x - broad * 0.28, floor - high * 0.3, peak.x - 26, peak.y + 2);
  g.lineTo(peak.x + 26, peak.y + 2);
  g.quadraticCurveTo(peak.x + broad * 0.28, floor - high * 0.3, peak.x + broad, floor);
  g.fillStyle = NIGHT.hill;
  g.fill();
  const seen = still ? total : Math.min(total, t * 16);
  g.strokeStyle = NIGHT.wall;
  g.lineJoin = g.lineCap = 'round';
  for (let i = 0; i < total - 1; i += 0.25) {
    const a = at(i), c = at(i + 0.25);
    g.lineWidth = 26 * a.size;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(c.x, c.y);
    g.stroke();
  }
  for (let i = total - 1; i >= 0; i--) {
    if (i > seen) continue;
    const p = at(i), on = i < DARK.from, ask = i === DARK.unknown;
    lamp(g, p.x, p.y, { size: p.size, glow: on ? 1 : 0, spread: 40 * p.size });
    if (ask) text(g, '?', p.x, p.y - 200 * p.size - 14, 34, NIGHT.yellow);
    const name = on ? say(LINE[i]!) : ask || i === DARK.from || (DARK.nobody as readonly number[]).includes(i) ? `F${i}` : '';
    // 山上的字放在路的外側，才不會壓到別盞
    const out = i > 12 ? (p.x > w / 2 ? 26 : -26) : 0;
    if (ask) text(g, name, p.x + 34, p.y - 200 * p.size - 12, 18, NIGHT.yellow);
    else if (name) text(g, name, p.x + out, p.y + (out ? -6 : 15), 15, on ? NIGHT.yellow : NIGHT.cream);
  }
}
