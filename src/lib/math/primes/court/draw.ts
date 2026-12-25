/** 法庭的畫法：穿大衣的人、監視畫面、木槌。全部是純函式，拿到什麼畫什麼，不記狀態 */
import { clamp, ease, lerp } from '@/lib/kit/juice';
import { NIGHT as C, box, dot, lamp, person, poly, text, type G } from '../night';
import { odds, plate, type Shot, type Way } from './cases';

const TAU = Math.PI * 2;
const COAT = { cloth: C.wood, fold: '#6d5239', dark: '#4a3828' };
/** 露餡的紅，在深色底上看得清楚的那一階 */
const ALARM = '#ff6a55';

/* ------------------------------------------------ 排版 */

export interface Plan { w: number; h: number; floor: number; /** 上台的人站的 x、身高 */ x: number; tall: number; screen: { x: number; y: number; w: number; h: number } }

/** top 是標題的底，floor 是地板。寬的時候人在左、畫面在右；手機上下疊 */
export function plan(w: number, h: number, top: number, floor: number): Plan {
  if (w < 760) {
    const room = floor - top, high = Math.round(clamp(room * 0.46, 120, 230));
    return { w, h, floor, x: w * 0.5, tall: Math.min((room - high - 14) * 0.9, 240), screen: { x: 12, y: top, w: w - 24, h: high } };
  }
  const wide = Math.min(w, 1360), left = (w - wide) / 2, x = left + wide * 0.44;
  const width = Math.min(left + wide - 90, w - 90) - x, high = Math.min(width * 0.52, floor - 170);
  return { w, h, floor, x: left + wide * 0.23, tall: clamp((floor - top) * 0.78, 180, 330), screen: { x, y: Math.max(84, (floor - high) * 0.42), w: width, h: high } };
}

/* ------------------------------------------------ 法庭 */

/** 牆、柱子、地板 */
export function room(g: G, { w, h, floor }: Plan) {
  box(g, 0, 0, w, h, C.ink);
  const gap = Math.max(150, w / 7);
  for (let x = w / 2 - gap * 4; x < w + gap; x += gap) {
    box(g, x - 13, 0, 26, floor, '#211f33');
    box(g, x - 20, floor - 54, 40, 14, '#211f33');
  }
  box(g, 0, floor - 40, w, 40, C.hill);
  box(g, 0, floor - 42, w, 2, C.wall);
  box(g, 0, floor, w, h - floor, C.road);
}

export interface CoatLook {
  /** 手上牌子的數字；監視畫面裡的小人不拿牌子 */
  n?: string;
  /** 1 穿好 ～ 0 掉在地上 */
  on?: number;
  /** 走到第幾步 */
  stride?: number;
  /** 心虛的時候左右晃 */
  sway?: number;
  /** 大衣底下幾個人。面具要掉在他們中間的空位，不要壓到腳 */
  under?: number;
}

/** 穿大衣、戴面具的人。(x, ground) 是腳底，tall 是身高 */
export function coat(g: G, x: number, ground: number, tall: number, { n, on = 1, stride, sway = 0, under = 1 }: CoatLook = {}) {
  const s = tall / 200;
  g.save();
  g.translate(x, ground);
  g.scale(s, s);
  if (on <= 0.02) {
    // 一堆布，帽子和面具掉在上面
    g.beginPath(); g.ellipse(0, -7, 74, 13, 0, 0, TAU); g.fillStyle = COAT.fold; g.fill();
    g.beginPath(); g.ellipse(-16, -13, 42, 12, -0.12, 0, TAU); g.fillStyle = COAT.cloth; g.fill();
    g.save(); g.translate(under === 1 ? 46 : under % 2 ? 34 : 0, -14); g.rotate(1.25); g.scale(0.8, 0.8); mask(g); g.restore();
    g.save(); g.translate(-46, -22); g.rotate(-0.2); hat(g); g.restore();
    g.restore();
    return;
  }
  g.rotate(sway * 0.05);
  g.scale(1 + (1 - on) * 0.35, on);
  const step = stride === undefined ? 0 : Math.sin(stride * Math.PI) * 13;
  for (const side of [-1, 1]) { g.beginPath(); g.ellipse(side * 19 + side * step, -5, 17, 7, 0, 0, TAU); g.fillStyle = COAT.dark; g.fill(); }
  // 下襬、身體、肩膀
  poly(g, [[-34, -146], [34, -146], [50, -10], [-50, -10]], COAT.cloth);
  g.beginPath(); g.roundRect(-46, -152, 92, 40, 18); g.fillStyle = COAT.cloth; g.fill();
  poly(g, [[0, -146], [5, -10], [-3, -10]], COAT.dark);
  for (const y of [-52, -30]) dot(g, 12, y, 3, COAT.dark);
  g.save(); g.translate(0, -172); mask(g); g.restore();
  // 立起來的領子蓋住下巴
  poly(g, [[-30, -164], [-8, -144], [-4, -128], [-40, -138]], COAT.fold);
  poly(g, [[30, -164], [8, -144], [4, -128], [40, -138]], COAT.fold);
  g.save(); g.translate(0, -186); hat(g); g.restore();
  if (n) {
    // 兩隻手舉著牌子
    g.strokeStyle = COAT.fold; g.lineWidth = 17; g.lineCap = 'round';
    for (const side of [-1, 1]) { g.beginPath(); g.moveTo(side * 41, -132); g.lineTo(side * 57, -98); g.lineTo(side * 46, -82); g.stroke(); }
    const rows = n.length > 9 ? n.match(new RegExp(`.{1,${Math.ceil(n.length / 3)}}`, 'g'))! : [n];
    const size = rows.length > 1 ? 18 : Math.min(38, 100 / (n.length * 0.62));
    const hh = rows.length > 1 ? 66 : 50;
    box(g, -54, -114, 108, hh, C.cream);
    rows.forEach((r, i) => text(g, r, 0, -114 + hh / 2 + 1 + (i - (rows.length - 1) / 2) * 20, size, C.ink));
    for (const side of [-1, 1]) dot(g, side * 53, -82, 8, C.cream);
  }
  g.restore();
}

function mask(g: G) {
  g.beginPath(); g.ellipse(0, 0, 20, 25, 0, 0, TAU); g.fillStyle = C.cream; g.fill();
  dot(g, -8, -2, 3.6, C.ink);
  dot(g, 8, -2, 3.6, C.ink);
}
function hat(g: G) {
  g.beginPath(); g.roundRect(-21, -25, 42, 27, [11, 11, 0, 0]); g.fillStyle = COAT.fold; g.fill();
  box(g, -21, -7, 42, 7, COAT.dark);
  g.beginPath(); g.ellipse(0, 1, 35, 5.5, 0, 0, TAU); g.fillStyle = COAT.fold; g.fill();
}

/** person() 在 size 1 的時候多高 */
const HEAD = 76;
/** 圓體的數字大約 0.62 個字寬，刪節號佔一個字 */
const wide = (s: string): number => s.length * 0.62 + (s[0] === '…' ? 0.5 : 0.1);

/** 大衣掉下來之後。t 是掉下來幾秒：先看到他們疊著，再一個個跳下來 */
export function crowd(g: G, p: Plan, factors: readonly bigint[], t: number, happy: boolean) {
  const k = Math.min(factors.length, 6);
  if (k === 1) {
    const size = (p.tall * 0.76) / HEAD, s = String(factors[0]);
    person(g, p.x, p.floor, { size, shirt: C.yellow });
    if (s.length < 9) text(g, s, p.x, p.floor - p.tall * 0.76 - p.tall * 0.1, clamp(p.tall * 0.15, 22, 44), C.yellow);
    return;
  }
  const size = Math.min(p.tall / HEAD / k, p.tall / HEAD / 2.3), each = size * HEAD * 0.93;
  const long = Math.max(...factors.map((f) => String(f).length));
  const room = p.w < 760 ? p.w - 24 : p.screen.x - 40;
  const font = Math.min(clamp(p.tall * 0.13, 20, 30), room / k / (long * 0.62 + 1.1));
  const gap = Math.min(room / k, Math.max(size * 46, long * font * 0.62) + font * 1.5);
  const mid = clamp(p.x, 12 + (gap * k) / 2, p.w - 12 - (gap * k) / 2);
  const at = (i: number) => mid + (i - (k - 1) / 2) * gap;
  for (let i = k - 1; i >= 0; i--) {
    // 最上面的先跳
    const e = clamp((t - 0.55 - (k - 1 - i) * 0.13) / 0.45, 0, 1), wob = t < 0.55 ? Math.sin(t * 26) * i * 3 : 0;
    const from = p.floor - i * each, x = lerp(p.x + wob, at(i), ease.outCubic(e));
    const y = lerp(from, p.floor, e * e) - Math.sin(e * Math.PI) * each * 0.5;
    const hop = happy && e >= 1 ? Math.abs(Math.sin((t + i * 0.13) * 7)) * 13 * clamp(2.6 - t, 0, 1) : 0;
    person(g, x, y - hop, { size, shirt: C.red, face: i % 2 ? -1 : 1 });
    if (e >= 1) {
      text(g, String(factors[i]), x, p.floor - each - font * 0.75 - hop, font, C.cream);
      if (i < k - 1) text(g, i === k - 2 || t > 1 ? '×' : '', (at(i) + at(i + 1)) / 2, p.floor - each - font * 0.75, font * 0.8, C.dim);
    }
  }
}

/** 台上的燈：判了質數會亮，真的質數才會一直亮 */
export const light = (g: G, p: Plan, glow: number) => {
  const size = (p.tall * (p.w < 760 ? 1.02 : 1.14)) / 174;
  lamp(g, p.x - p.tall * 0.36, p.floor, { size, glow, spread: p.tall * 0.62 });
};

/** 木槌。swing 0 放著 ～ 1 敲到底 */
export function gavel(g: G, p: Plan, swing: number, hit: number) {
  const s = p.tall / 300, x = p.w < 760 ? p.w - 74 * s - 14 : p.x + p.tall * 0.82, y = p.floor;
  box(g, x - 52 * s, y - 18 * s, 104 * s, 18 * s, COAT.fold);
  box(g, x - 44 * s, y - 24 * s, 88 * s, 8 * s, COAT.cloth);
  if (hit > 0 && hit < 1) {
    g.strokeStyle = C.cream; g.lineWidth = 4 * s; g.globalAlpha = 1 - hit;
    for (const a of [-2.7, -2.1, -1.05, -0.45]) { const r = (56 + hit * 40) * s; g.beginPath(); g.moveTo(x + Math.cos(a) * r, y - 30 * s + Math.sin(a) * r * 0.7); g.lineTo(x + Math.cos(a) * (r + 22 * s), y - 30 * s + Math.sin(a) * (r + 22 * s) * 0.7); g.stroke(); }
    g.globalAlpha = 1;
  }
  g.save();
  g.translate(x + 84 * s, y - 34 * s);
  g.rotate(lerp(0.06, 1.05, swing));
  g.scale(s, s);
  g.translate(-84, 0);
  box(g, 20, -6, 78, 11, COAT.cloth);
  g.beginPath(); g.roundRect(-22, -36, 44, 62, 6); g.fillStyle = C.wood; g.fill();
  box(g, -25, -30, 50, 9, C.cream);
  box(g, -25, 11, 50, 9, C.cream);
  g.restore();
}

/** 大案子：假的撐到現在的機會最多剩多少。每過一題字就縮一圈 */
export function chance(g: G, p: Plan, k: number, t: number) {
  const s = p.tall / 300, slim = p.w < 760, under = p.screen.y + p.screen.h;
  const x = slim ? p.w - Math.max(74 * s + 14, 56) : p.screen.x + p.screen.w * 0.72, y = slim ? p.floor - 170 * s - 20 : (under + p.floor) / 2 + 14;
  // 二十題以後位數多到看不清楚
  const share = k < 20 ? `1/${odds(k).toLocaleString('en-US')}` : '不到一兆分之一';
  const size = Math.min(Math.max(17, lerp(0.8 ** (k - 1), 0.8 ** k, ease.outCubic(t)) * (slim ? 34 : 52)), 172 / share.length);
  text(g, '撐得過的假貨最多', x, y - size * 0.5 - 14, slim ? 13 : 16, C.dim);
  text(g, share, x, y, size, C.cream);
}

/* ------------------------------------------------ 監視畫面 */

export interface Film {
  way: Way;
  n: bigint;
  shot?: Shot;
  /** 這一題演了幾秒 */
  t: number;
  /** 第二台攝影機剛裝上來幾秒，黑幕要拉開。早就裝好的不給 */
  wake?: number;
}
/** 黑幕等多久才拉、拉多久 */
export const CURTAIN = { wait: 0.7, up: 0.5 };

/** 計步器跑多久、一張照片停多久、進門多久 */
const COUNT = { old: 0.95, new: 0.5 }, HOP = 0.4, ENTER = 0.45;
export const hops = (s: Shot): number => (s.way === 'old' ? 0 : s.stops.length - (s.end === 'lost' ? 0 : 1));
/** 這一題演到幾秒才知道結果 */
export const length = (s: Shot): number => COUNT[s.way] + hops(s) * HOP + (s.end === 'lost' && s.way === 'new' ? 0 : ENTER);
/** 走到第幾張照片了，給腳步聲用。還沒開始是 -1 */
export const frame = (s: Shot, t: number): number => Math.floor((t - COUNT[s.way]) / HOP);

export function film(g: G, { x, y, w, h }: Plan['screen'], { way, n, shot, t, wake = 9 }: Film) {
  const big = String(n).length > 6;
  const done = !!shot && t >= length(shot), end = done ? shot.end : undefined, bad = !!end && end !== 'home';
  g.save();
  // 外框，露餡的時候變紅
  g.beginPath(); g.roundRect(x - 7, y - 7, w + 14, h + 14, 10); g.fillStyle = bad ? C.red : C.wall; g.fill();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.translate(x, y);
  box(g, 0, 0, w, h, '#2b2944');
  const ground = h * 0.76, u = h / 230;
  box(g, 0, ground, w, h - ground, '#201e33');
  box(g, 0, ground, w, 2, C.wall2);

  // 房子：1 號。門在左邊，窗戶在樓上
  const hw = Math.min(h * 0.62, w * 0.34), hx = w - hw - w * 0.045, body = h * 0.42, home = end === 'home';
  const lit = home || end === 'window';
  poly(g, [[hx - 12 * u, ground - body], [hx + hw + 12 * u, ground - body], [hx + hw * 0.5, ground - body - h * 0.24]], C.wall2);
  box(g, hx, ground - body, hw, body, C.wall);
  const door = { x: hx + hw * 0.09, w: hw * 0.3, h: body * 0.66 }, win = { x: hx + hw * 0.53, y: ground - body * 0.86, w: hw * 0.38, h: body * 0.5 };
  dot(g, hx + hw * 0.5, ground - body - h * 0.09, h * 0.075, C.cream);
  text(g, '1', hx + hw * 0.5, ground - body - h * 0.086, h * 0.11, C.ink);
  box(g, door.x, ground - door.h, door.w, door.h, way === 'new' && home ? C.cream : C.ink);
  box(g, win.x - 3, win.y - 3, win.w + 6, win.h + 6, end === 'window' ? C.red : C.steel);
  box(g, win.x, win.y, win.w, win.h, lit ? C.cream : C.ink);

  // 街上的門牌
  const tw = clamp(w * 0.13, 44, 78), th = Math.max(20, h * 0.13), gap = Math.min(tw * 1.22, (hx - tw * 0.8) / 2.7);
  const px = (back: number) => hx - tw * 0.62 - back * gap;
  const small = clamp(h * 0.066, 12, 15);
  const tile = (cx: number, at: bigint, tone: string, step?: bigint) => {
    box(g, cx - tw / 2, ground + h * 0.05, tw, th, tone);
    const s = plate(at);
    text(g, s, cx, ground + h * 0.05 + th / 2 + 1, Math.min(th * 0.8, (tw - 6) / wide(s)), tone === C.red ? C.cream : C.ink);
    if (step !== undefined && !big && h > 150) text(g, `${step} 步`, cx, ground - small * 0.8, Math.min(small - 1, (gap - 4) / (String(step).length * 0.62 + 1.3)), C.dim);
  };
  const mini = h * 0.33;

  if (way === 'new') {
    // 前門的號碼。照片裡最後一格要是這個號碼，他才是走進來的
    const s = plate(n - 1n), fw = Math.max(door.w * 1.15, wide(s) * small + 6);
    box(g, door.x + door.w / 2 - fw / 2, ground - door.h - small * 1.5, fw, small * 1.4, C.yellow);
    text(g, s, door.x + door.w / 2, ground - door.h - small * 0.78, small, C.ink);
  }

  if (!shot) {
    const up = way === 'old' ? 0 : clamp((wake - CURTAIN.wait) / CURTAIN.up, 0, 1);
    if (up < 1) { g.translate(0, -h * ease.inCubic(up)); blind(g, hx - tw * 1.35, h, ground, small); }
    g.restore();
    return;
  }

  const count = clamp(t / COUNT[way], 0, 1);
  if (way === 'old') {
    const last = shot.stops[0]!;
    if (shot.end === 'lost' && t > COUNT.old) {
      const e = clamp((t - COUNT.old) / ENTER, 0, 1);
      tile(px(0), last.at, C.red);
      coat(g, lerp(px(1.1), px(0), e), ground, mini, { stride: e < 1 ? e * 3 : undefined });
    }
    blind(g, hx - tw * 1.35, h, ground, small, count < 1 ? t : undefined);
  } else {
    // 一張一張照片走過來
    const list = shot.end === 'lost' ? shot.stops : shot.stops.slice(0, -1), f = (t - COUNT.new) / HOP, now = Math.min(Math.floor(f), list.length - 1);
    list.forEach((s, i) => {
      if (i > now) return;
      const cx = px(list.length - 1 - i), last = i === list.length - 1;
      const tone = !last || !done ? C.cream : shot.end === 'home' ? C.yellow : C.red;
      tile(cx, s.at, tone, s.step);
    });
    if (shot.more && now >= 0) text(g, '…', Math.max(12, px(list.length - 1) - tw * 0.72), ground - 10 * u, small * 1.6, C.dim);
    if (now >= 0) {
      const e = clamp(f - now, 0, 1), into = clamp((t - COUNT.new - list.length * HOP) / ENTER, 0, 1);
      const cx = px(list.length - 1 - now), from = now ? cx - gap : cx - tw;
      let hx1 = lerp(from, cx, ease.outCubic(Math.min(1, e * 2.2))), hy = ground - Math.sin(Math.min(1, e * 2.2) * Math.PI) * 16 * u, size = mini;
      if (shot.end !== 'lost' && into > 0) {
        const to = shot.end === 'home' ? { x: door.x + door.w / 2, y: ground } : { x: win.x + win.w / 2, y: win.y + win.h };
        hx1 = lerp(cx, to.x, into);
        hy = lerp(ground, to.y, into) - (shot.end === 'window' ? Math.sin(into * Math.PI) * 44 * u : 0);
        size = mini * lerp(1, shot.end === 'home' ? 0.78 : 0.62, into);
      }
      if (into < 1 || shot.end === 'lost') coat(g, hx1, hy, size, { stride: e < 0.45 || (into > 0 && into < 1) ? e * 4 : undefined });
    }
  }

  // 到家了。有第二台攝影機就站在門口：窗戶留給翻窗的，過關的人不能也畫在窗戶裡
  if (end === 'home' && way === 'new') inside(g, door.x, ground - door.h, door.w, door.h, mini * 0.78);
  else if (lit) inside(g, win.x, win.y, win.w, win.h, mini * (end === 'window' ? 0.75 : 0.8));
  if (end === 'window') shards(g, win.x + win.w / 2, win.y + win.h / 2, u, t - length(shot));

  // 左上角：這一題怎麼走
  const total = n - 1n, walked = big ? total : (total * BigInt(Math.round(ease.outCubic(count) * 1000))) / 1000n;
  const line = big ? `拿 ${plate(shot.a)} 考他` : `每步乘 ${shot.a}，走 ${walked} 步`;
  g.font = `${small + 2}px Huninn, sans-serif`;
  // 舊問法只有左半邊是黑的，字不要跨到隔壁去
  const long = g.measureText(line).width, fit = way === 'old' ? Math.min(1, (hx - tw * 1.35 - 18) / long) : 1;
  text(g, line, 12 + (long * fit) / 2, small + 6, (small + 2) * fit, C.cream);
  if (done) stamp(g, bad, 12, small * 2 + 20, Math.max(20, h * 0.12), t - length(shot));
  g.restore();
}

/** 沒拍到的那一段 */
function blind(g: G, w: number, h: number, ground: number, size: number, t?: number) {
  box(g, 0, 0, w, h, '#15131f');
  box(g, w, 0, 2, h, C.wall);
  // 矮的時候往下讓，不要被「露餡」的章壓到
  const y = Math.max(ground - size * 3.2, size * 3 + 22 + Math.max(20, h * 0.12) * 1.32);
  text(g, '這一段沒拍到', w / 2, y, size + 1, C.dim);
  // 走路的聲音從裡面傳出來
  if (t !== undefined) for (let i = 0; i < 3; i++) { g.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 9 - i)); dot(g, w / 2 + (i - 1) * 14, y + size * 1.8, 3, C.cream); g.globalAlpha = 1; }
}

function inside(g: G, x: number, y: number, w: number, h: number, tall: number) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  coat(g, x + w / 2, Math.max(y + h, y + tall * 1.02), tall);
  g.restore();
}

function shards(g: G, x: number, y: number, u: number, t: number) {
  if (t > 0.7) return;
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, r = (14 + (i % 4) * 16) * u * (0.4 + t * 2.4), sx = x + Math.cos(a) * r, sy = y + Math.sin(a) * r + t * t * 160 * u, d = (3 + (i % 3) * 2) * u;
    g.globalAlpha = 1 - t / 0.7;
    poly(g, [[sx, sy - d], [sx + d, sy + d], [sx - d, sy + d * 0.4]], C.cream);
  }
  g.globalAlpha = 1;
}

function stamp(g: G, bad: boolean, x: number, y: number, size: number, t: number) {
  const words = bad ? '露餡' : '過', pop = 1 + Math.max(0, 0.18 - t) * 4, wide = size * (words.length + 0.5);
  g.save();
  g.translate(x + wide / 2, y + size * 0.6);
  g.rotate(-0.06);
  g.scale(pop, pop);
  g.strokeStyle = bad ? ALARM : C.dim;
  g.lineWidth = 2.5;
  g.strokeRect(-wide / 2, -size * 0.72, wide, size * 1.4);
  text(g, words, 0, 1, size, bad ? ALARM : C.dim);
  g.restore();
}
