/**
 * 鉛筆管風琴的長相。純繪圖：給一份 Scene 就畫一格，不管手和聲音（那是 mount.ts 的事），
 * 所以封面圖和調畫面都可以不開瀏覽器。座標是 px。
 */
import { PENS, RULE, YELLOW, brush, marker, seedOf, shade, write, type Pt } from '../paper/pen';
import type { Plot } from '../paper/plot';
import type { Key } from './keys';
import { COUNT } from './recipe';

export interface Layout {
  /** 欄位的左右邊界。鉛筆、琴鍵、方格都排在同一套欄位上 */
  x0: number;
  x1: number;
  col: number;
  /** 前排站幾枝：桌機 16，手機 8。後 8 枝站在縫裡，只有畫和抄配方用得到；手一拉鉛筆，它們就收進紙袋 */
  front: number;
  /** row 是紅色「一圈有多長」那條線的高度 */
  wave: { top: number; bottom: number; mid: number; unit: number; cell: number; row: number };
  /** 紅筆那一句寫在這個高度（字的正中間）。這一行是空出來的，再長的鉛筆也頂不到 */
  say: number;
  bars: { base: number; range: number; width: number; cone: number };
  keys: { strip: number; top: number; bottom: number };
}

export interface Scene {
  /** 紙上那一圈，已經乘好縮放；高度 1 ＝ layout.wave.unit */
  cycle: Float32Array;
  /** 正在響的音各畫一條再疊起來。ratio 是比 Do 快幾倍，第一個是主角 */
  waves: { ratio: number; gain: number }[];
  /** 整條波往右流了幾圈 */
  flow: number;
  sketch: { samples: Float32Array; alpha: number; upto: number } | null;
  bars: readonly number[];
  /** 有沒有在響 0～1，鉛筆會跟著抖 */
  hum: number;
  /** 搖一搖的時候左右晃 px */
  rattle: number;
  time: number;
  /** 手正在拉（或指著）第幾枝 */
  hot: number | null;
  /** 正按著的鍵 */
  down: ReadonlySet<number>;
  /** 一格裡重複幾次、每秒幾格 */
  repeats: number;
  hz: number;
  /** 聽寫：現在響的是老師的 */
  teacher: boolean;
  /** 示範的時候，正在畫的那枝筆的筆尖在哪（第一格的 0～1、紙上的高度） */
  nib: Pt | null;
}

const INK = PENS.ink.color;
/** 削尖的那一段是桿子寬度的幾倍 */
const SHARP = 1.42;
/** 收到底的時候，筆尖還露出多少（佔削尖那段的比例） */
const PEEK = 1.12;

/** 這麼寬的紙，「一圈」那一行右邊還塞得下一整句 */
const ROOMY = 800;

/** crown：按鈕排在圖的上緣（手機、平板），不是排在「一圈」那條線的右邊 */
export function layout(x0: number, x1: number, h: number, front: number, crown = front <= 8): Layout {
  const wide = front > 8;
  const gutter = wide ? 26 : 5;
  const col = (x1 - x0 - gutter * 2) / front;
  const keysHeight = Math.min(Math.max(h * 0.18, 92), 142);
  const rail = wide ? 30 : 24;
  const bottom = h - (wide ? 14 : 8);
  const strip = bottom - keysHeight - rail;
  const top = crown ? 54 : 26;
  const free = strip - top;
  // 矮的手機筆尖也要跟著小，不然整排只剩筆尖，沒有地方拉
  const width = Math.min(col * 0.62, 31, free * 0.09);
  const cone = width * SHARP;
  const waveBottom = top + free * (wide ? 0.535 : 0.46);
  const label = crown ? 26 : 64;
  const half = (waveBottom - label - top) / 2;
  const row = waveBottom - (crown ? 9 : 26);
  // 平板和橫拿的手機，「一圈」那一行的右半邊本來就空著；其他的在下面另外留一行
  const own = !(crown && wide && x1 - x0 >= ROOMY);
  const say = own ? waveBottom + (crown ? 12 : 17) : row;
  const gap = own ? (crown ? 29 : 40) : 12;
  return {
    x0: x0 + gutter,
    x1: x1 - gutter,
    col,
    front,
    wave: { top, bottom: waveBottom, mid: top + half, unit: half / 1.3, cell: col * (wide ? 6 : 5), row },
    say,
    bars: { base: strip, range: strip - waveBottom - cone * PEEK - gap, width, cone },
    keys: { strip, top: strip + rail, bottom },
  };
}

/** 第 n 枝站在哪裡。手機的後 8 枝站在前排的縫裡 */
export const barX = (l: Layout, n: number): number => (n <= l.front ? l.x0 + (n - 0.5) * l.col : l.x0 + (n - l.front) * l.col - l.col * 0.02);
export const tipY = (l: Layout, amp: number): number => l.bars.base - l.bars.cone * PEEK - amp * l.bars.range;
/** 手指在這個高度，鉛筆要多長 */
export const ampAt = (l: Layout, y: number): number => (l.bars.base - l.bars.cone * PEEK - y) / l.bars.range;

export function keyRect(l: Layout, k: Key): { x: number; y: number; w: number; h: number } {
  const { top, bottom } = l.keys;
  if (!k.black) return { x: l.x0 + k.at * l.col, y: top, w: l.col, h: bottom - top };
  const w = l.col * 0.62;
  // 真的鋼琴黑鍵不在正中間，會往兩邊讓一點
  const lean = { 1: -0.08, 2: 0.08, 4: -0.1, 5: 0, 6: 0.1 }[k.at % 7] ?? 0;
  return { x: l.x0 + (k.at + lean) * l.col - w / 2, y: top, w, h: (bottom - top) * 0.6 };
}

/** 畫一格 */
export function paint(p: Plot, l: Layout, s: Scene, strip: CanvasImageSource | null, keys: readonly Key[]): void {
  const { g } = p;
  grid(p, l);
  wave(p, l, s);
  for (let n = COUNT; n > l.front; n--) if (s.bars[n - 1] > 0.004) bar(g, l, s, n, p.lit === 'a');
  for (let n = 1; n <= l.front; n++) bar(g, l, s, n, p.lit === 'a' || s.hot === n);
  if (strip) g.drawImage(strip, 0, l.keys.strip - EDGE, p.w, p.h - l.keys.strip + EDGE);
  if (p.lit === 'n') for (let n = 1; n <= l.front; n++) marker(g, [[barX(l, n) - 4, l.keys.strip + 15], [barX(l, n) + 4, l.keys.strip + 15]], 22);
  pressed(p, l, s, keys);
  if (s.nib) {
    g.save();
    g.translate(l.x0 + s.nib[0] * l.wave.cell, l.wave.mid - s.nib[1] * l.wave.unit);
    g.rotate(-0.62);
    pencil(g, 0, 0, l.bars.width * 5.4, l.bars.width * 0.86, { shadow: false });
    g.restore();
  }
}

function grid(p: Plot, l: Layout): void {
  const { g, w, h } = p;
  const size = l.col / 2;
  g.save();
  g.strokeStyle = RULE;
  g.lineWidth = 1;
  g.beginPath();
  for (let x = l.x0 % size; x < w; x += size) {
    g.moveTo(Math.round(x) + 0.5, 0);
    g.lineTo(Math.round(x) + 0.5, h);
  }
  for (let y = l.wave.mid % size; y < h; y += size) {
    g.moveTo(0, Math.round(y) + 0.5);
    g.lineTo(w, Math.round(y) + 0.5);
  }
  g.stroke();
  g.restore();
}

/* ------------------------------------------------ 波 */

/** 畫在紙上的 y。x 是離第一格左邊幾格 */
function height(s: Scene, x: number, cycle = s.cycle): number {
  const size = cycle.length;
  let y = 0;
  for (const { ratio, gain } of s.waves) {
    const at = ((((x - s.flow) * ratio) % 1) + 1) % 1 * size;
    const i = Math.floor(at);
    const a = cycle[i % size];
    y += gain * (a + (cycle[(i + 1) % size] - a) * (at - i));
  }
  return y;
}

function wave(p: Plot, l: Layout, s: Scene): void {
  const { g } = p;
  const { mid, unit, cell, top, bottom, row } = l.wave;
  const wide = l.front > 8;
  const step = cell / (s.waves[0]?.ratio || 1);
  const right = Math.min(l.x1 + 26, p.w);

  p.ink([[0, mid], [right, mid]], { pen: 'pencil', width: 1.2, alpha: 0.5, seed: 1 });
  for (let k = 0; l.x0 + k * step < right; k++) {
    const x = l.x0 + k * step;
    p.ink([[x, top - 4], [x, row - 13]], { pen: 'pencil', width: 1.3, alpha: k > 1 ? 0.28 : 0.6, dash: [5, 6], seed: 20 + k * 40 });
  }

  // 手畫的草稿：鉛筆灰，和藍線一起流、一起擠，尖角被磨掉多少一直看得到
  if (s.sketch && s.sketch.alpha > 0.01 && !s.teacher) {
    const { samples, alpha, upto } = s.sketch;
    const pen = { pen: 'pencil' as const, width: 2.6, alpha: alpha * 0.85, wobble: 0, seed: 5 };
    // 粗粗一道墊在底下，藍線抄近路的地方才看得出來
    if (upto >= 1) plain(g, trace(l, right, s, samples), PENS.pencil.color, wide ? 10 : 8, alpha * 0.32, 'miter');
    else {
      const n = Math.max(Math.round(samples.length * upto), 2);
      for (let k = 0; l.x0 + k * cell < right; k++) p.ink(Array.from({ length: n + 1 }, (_, i): Pt => [l.x0 + (k + i / samples.length) * cell, mid - samples[i % samples.length] * unit]), pen);
    }
  }

  // 手上這一枝自己畫的波
  if (s.hot && s.bars[s.hot - 1] > 0.004) {
    const pts = line(l, right, (x) => s.bars[s.hot! - 1] * Math.sin(2 * Math.PI * s.hot! * (x - s.flow)) * 1);
    marker(g, pts, 9, '#ffe49a');
    p.ink(pts, { pen: 'pencil', width: 1.8, wobble: 0.2, seed: 6 });
  }

  const pts = line(l, right, (x) => height(s, x));
  const pen = s.teacher ? 'red' : 'ink';
  if (p.lit === 'y') marker(g, pts, 13);
  // 高音的波很密，一筆一筆的粗細反而糊掉
  if ((s.waves[0]?.ratio ?? 1) > 2.2) plain(g, pts, PENS[pen].color, 2.6);
  else p.ink(pts, { pen, width: (wide ? 3.8 : 3.2) + s.hum * 0.5, taper: 0, wobble: 0.5, seed: 3 });

  const size = wide ? 19 : 16;
  const y = row;
  if (s.down.size > 1) return write(g, `${s.down.size} 個音疊在一起`, l.x0 + 2, y, { pen: 'red', size });

  // 一圈有多長
  const one = step / s.repeats;
  const lit = p.lit === 'f';
  if (lit) marker(g, [[l.x0, y], [l.x0 + one, y]], 16);
  const ink = { pen: 'red' as const, width: 2, wobble: 0.3 };
  p.ink([[l.x0 + 1, y], [l.x0 + one - 1, y]], { ...ink, seed: 8 });
  for (const x of [l.x0 + 1, l.x0 + one - 1]) p.ink([[x, y - 6], [x, y + 6]], { ...ink, seed: 9 });
  const often = `${Math.round(s.hz * s.repeats)} 次`;
  const x = Math.max(l.x0 + one + 10, l.x0 + 40);
  // 很窄的手機放不下整句；右邊要留給按鈕，或紅筆那一句
  const spare = row < bottom - 20 ? 290 : l.say === row ? 366 : l.x1 - p.w;
  write(g, (x + size * 7.4 < l.x1 - spare ? '每秒重複 ' : '每秒 ') + often, x, y, { pen: 'red', size });
}

function line(l: Layout, right: number, f: (x: number) => number): Pt[] {
  const { mid, unit, cell } = l.wave;
  const pts: Pt[] = [];
  for (let x = Math.min(0, l.x0 - 30); x <= right; x += 2) pts.push([x, mid - f((x - l.x0) / cell) * unit]);
  return pts;
}

/** 草稿照它自己的取樣點畫。照螢幕的格子取的話，波一流動，尖角就忽尖忽平 */
function trace(l: Layout, right: number, s: Scene, samples: Float32Array): Pt[] {
  const { mid, unit, cell } = l.wave;
  const [{ ratio, gain }, other] = s.waves;
  if (other) return line(l, right, (x) => height(s, x, samples));
  const size = samples.length;
  const at = (px: number) => ((px - l.x0) / cell - s.flow) * ratio * size;
  const pts: Pt[] = [];
  for (let i = Math.floor(at(Math.min(0, l.x0 - 30))); i <= at(right) + 1; i++) pts.push([l.x0 + (i / size / ratio + s.flow) * cell, mid - gain * samples[((i % size) + size) % size] * unit]);
  return pts;
}

function plain(g: CanvasRenderingContext2D, pts: readonly Pt[], color: string, width: number, alpha = 1, join: CanvasLineJoin = 'round'): void {
  g.save();
  g.globalAlpha = alpha;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = join;
  g.miterLimit = 5;
  g.beginPath();
  for (const q of pts) g.lineTo(q[0], q[1]);
  g.stroke();
  g.restore();
}

/* ------------------------------------------------ 鉛筆 */

const PAINT = { light: '#ffd75e', body: YELLOW, dark: '#e3a008' };
/** 縫裡那幾枝不能抓，所以不是黃的 */
const PALE = { light: '#dfe6f0', body: '#c8d3e3', dark: '#a9b8cf' };
const WOOD = { light: '#f7e3bd', body: '#efd3a0', dark: '#d9b478' };
const LEAD = '#3a3f4c';

function bar(g: CanvasRenderingContext2D, l: Layout, s: Scene, n: number, hot: boolean): void {
  const amp = s.bars[n - 1];
  const back = n > l.front;
  const shake = s.hum * Math.min(amp, 1) * 1.3 * Math.sin(s.time * 47 + n * 2.1) + s.rattle * Math.sin(s.time * 60 + n * 1.7);
  pencil(g, barX(l, n) + shake, tipY(l, amp), l.bars.base + 4, l.bars.width * (back ? 0.5 : 1), { hot, plain: back, shadow: !back, paint: back ? PALE : PAINT });
}

/** 一枝六角鉛筆，尖端朝上。tip 是筆尖，base 以下被紙袋遮住 */
export function pencil(g: CanvasRenderingContext2D, x: number, tip: number, base: number, width: number, { hot = false, plain = false, shadow = true, paint = PAINT } = {}): void {
  const h = width / 2;
  const cone = width * SHARP;
  const shoulder = tip + cone;
  const facet = h * 0.46;
  g.save();
  if (shadow) {
    g.fillStyle = 'rgba(31, 58, 110, 0.13)';
    g.beginPath();
    g.moveTo(x + 5, tip + 5);
    g.lineTo(x + h + 6, shoulder + 5);
    g.lineTo(x + h + 6, base);
    g.lineTo(x - h + 6, base);
    g.lineTo(x - h + 6, shoulder + 5);
    g.fill();
  }
  g.beginPath();
  g.moveTo(x, tip - 2);
  g.lineTo(x + h, shoulder);
  g.lineTo(x + h, base);
  g.lineTo(x - h, base);
  g.lineTo(x - h, shoulder);
  g.closePath();
  g.save();
  g.clip();
  const face = (from: number, to: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(x + from, shoulder - width * 0.16, to - from, Math.max(base - shoulder + width * 0.16, 0));
  };
  if (base > shoulder - width * 0.16) {
    face(-h, -facet, paint.light);
    face(-facet - 0.3, facet, paint.body);
    face(facet - 0.3, h, paint.dark);
  }
  // 木頭：削鉛筆機在三個面上各留一道圓弧，稜角的地方削得比較低
  const wood = (from: number, to: number, color: string) => {
    const at = (v: number) => tip + (cone * Math.abs(v)) / h;
    const low = shoulder + width * 0.05;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, tip);
    g.lineTo(x + from, from === -h ? shoulder : at(from));
    g.lineTo(x + from, low);
    g.quadraticCurveTo(x + (from + to) / 2, low - width * 0.27, x + to, low);
    g.lineTo(x + to, to === h ? shoulder : at(to));
    g.closePath();
    g.fill();
  };
  wood(-h, -facet, WOOD.light);
  wood(-facet - 0.3, facet, WOOD.body);
  wood(facet - 0.3, h, WOOD.dark);
  g.restore();
  g.fillStyle = LEAD;
  const lead = 0.33;
  g.beginPath();
  g.moveTo(x - h * 0.07, tip + 0.5);
  g.quadraticCurveTo(x, tip - 1, x + h * 0.07, tip + 0.5);
  g.lineTo(x + h * lead, tip + cone * lead);
  g.quadraticCurveTo(x, tip + cone * lead * 0.82, x - h * lead, tip + cone * lead);
  g.fill();
  // 桿子上的燙印，拉出來才看得到
  if (!plain && base - shoulder > 34) {
    g.beginPath();
    g.rect(x - h, shoulder, width, base - shoulder);
    g.clip();
    g.translate(x, shoulder + 14);
    g.rotate(Math.PI / 2);
    g.fillStyle = '#a06c00';
    g.font = `${Math.round(width * 0.36)}px 'Huninn', 'PingFang TC', sans-serif`;
    g.textBaseline = 'middle';
    g.fillText('挫屎勇牌　2B', 0, 0.5);
  }
  g.restore();
  if (hot) {
    g.save();
    g.strokeStyle = INK;
    g.lineWidth = 2.4;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x - h - 1, base);
    g.lineTo(x - h - 1, shoulder);
    g.lineTo(x, tip - 2);
    g.lineTo(x + h + 1, shoulder);
    g.lineTo(x + h + 1, base);
    g.stroke();
    g.restore();
  }
}

/* ------------------------------------------------ 紙袋與琴鍵 */

/** 紙袋上緣的陰影要往上多畫幾 px */
const EDGE = 10;

/** 畫著琴鍵的紙袋。一張不會動的圖，外面存起來重複用。高度從 keys.strip − EDGE 開始 */
export function drawStrip(g: CanvasRenderingContext2D, l: Layout, w: number, h: number, keys: readonly Key[], letters: boolean): void {
  const { strip, top, bottom } = l.keys;
  g.save();
  g.translate(0, EDGE - strip);
  g.fillStyle = 'rgba(31, 58, 110, 0.07)';
  for (let i = 1; i <= 4; i++) g.fillRect(0, strip - i * 1.6, w, h);
  g.fillStyle = '#fffefa';
  g.fillRect(0, strip, w, h - strip);
  brush(g, [[-4, strip], [w + 4, strip]], 'ink', { width: 1.6, seed: 71, wobble: 0.6 });

  // 第幾枝。寫在紙袋口，鉛筆收進去也看得到
  for (let n = 1; n <= l.front; n++) write(g, String(n), barX(l, n), strip + (top - strip) / 2 + 1, { size: 17, align: 'center', color: '#46639a', halo: false });

  for (const k of keys) {
    const r = keyRect(l, k);
    const seed = seedOf(`k${k.note}`) % 997;
    if (k.black) {
      const box: Pt[] = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
      g.fillStyle = '#fffefa';
      g.fillRect(r.x - 2, r.y, r.w + 4, r.h + 3);
      shade(g, box, INK, { angle: 1.35, gap: 3.4, width: 4.2, alpha: 1, base: 0.9, seed });
      box.forEach((a, i) => brush(g, [a, box[(i + 1) % 4]], 'ink', { width: 2.2, seed: seed + i, taper: 0 }));
      if (letters) write(g, k.letter, r.x + r.w / 2, r.y + r.h - 14, { size: 14, align: 'center', color: '#fff', halo: false, font: "'Huninn', sans-serif" });
    } else {
      const x = r.x + r.w;
      if (k.at === 0) brush(g, [[r.x, top], [r.x, bottom]], 'ink', { width: 2.4, seed: 500 });
      brush(g, [[x, top], [x, bottom]], 'ink', { width: 2.4, seed });
      brush(g, [[r.x, bottom], [x, bottom]], 'ink', { width: 2.6, seed: seed + 3 });
      const cx = r.x + r.w / 2;
      const y = bottom - (letters ? 34 : 21);
      write(g, k.label, cx, y, { size: 21, align: 'center', halo: false });
      for (let d = 0; d < k.high; d++) {
        g.fillStyle = INK;
        g.beginPath();
        g.arc(cx, y - 14 - d * 5, 1.8, 0, 7);
        g.fill();
      }
      if (letters) write(g, k.letter, cx, bottom - 13, { size: 13, align: 'center', color: '#5c6270', halo: false, font: "'Huninn', sans-serif" });
    }
  }
  brush(g, [[l.x0, top], [l.x1, top]], 'ink', { width: 2.6, seed: 77 });
  g.restore();
}

function pressed(p: Plot, l: Layout, s: Scene, keys: readonly Key[]): void {
  const { g } = p;
  for (const k of keys) {
    if (!s.down.has(k.note)) continue;
    const r = keyRect(l, k);
    g.save();
    if (k.black) {
      g.fillStyle = YELLOW;
      g.fillRect(r.x + 3, r.y + 2, r.w - 6, r.h - 5);
    } else {
      // 白鍵上面有兩塊被黑鍵蓋住，螢光筆只塗看得到的地方
      g.beginPath();
      g.rect(r.x + 3, r.y + 2, r.w - 6, r.h - 5);
      for (const b of keys) {
        if (!b.black) continue;
        const q = keyRect(l, b);
        g.rect(q.x - 2, q.y - 4, q.w + 4, q.h + 6);
      }
      g.clip('evenodd');
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = YELLOW;
      g.fillRect(r.x + 3, r.y + 2, r.w - 6, r.h - 5);
    }
    g.restore();
  }
}
export const STRIP_EDGE = EDGE;
