/** 第一張紙的畫法：點、角、紅點那一跳、縮三次的影子。只畫，不改狀態 */
import { ease, lerp } from '@/lib/kit/juice';
import { YELLOW, type Pt as Px } from '../paper/pen';
import type { Plot } from '../paper/plot';
import { cell, facesOf, paths, spot, toward, type Cloud, type Corner, type Path, type Pt, type Rules, type Weights } from './chaos';
import { INK, RED, drawFaces } from './die';

export const TRIANGLE: Pt[] = [[0, 8.66], [-5, 0], [5, 0]];
export const SQUARE: Pt[] = [[-3.5, 7.2], [-3.5, 0.2], [3.5, 0.2], [3.5, 7.2]];
/** 剛放下的紅點，前幾步還沒追上圖形，圈起來 */
export const ASTRAY = 5;
/** 縮幾次 */
export const DEPTH = 3;

/** 一跳走到哪：k 0～1，骰子停下來之後才開始 */
export interface Hop {
  from: Weights;
  to: Weights;
  corner: Corner;
  k: number;
}

export interface Field {
  cloud: Cloud;
  corners: readonly Pt[];
  rules: Rules;
  hop: Hop | null;
  /** 上一跳。點公式的時候拿出來指 */
  past: Hop | null;
  /** 現在亮著的角 */
  lit: Corner;
  /** 一秒幾次 */
  rate: number;
  /** 從第幾點開始是一步一步擲的。擲太快那一段只剩一團線，不畫路 */
  calm: number;
  /** 指著哪個小三角 */
  pick: { path: Path; hole: boolean } | null;
  /** 整張圖正在縮進 path：k 從 0 走到 3 */
  ghost: { path: Path; k: number } | null;
  /** 整片點淡掉（要擦紙了） */
  fade: number;
  /** 「最後三次」那排小骰子的左上角，px；null 不畫 */
  rowAt: Px | null;
}

/* ------------------------------------------------ 點 */

/** 點少的時候要看得清楚一顆一顆，多了就縮成鉛筆灰 */
export function grainOf(n: number, side: number): number {
  const small = side < 420 ? 0.62 : 0.85;
  const r = Math.max(4.8 * (8 / Math.max(n, 8)) ** 0.31, small);
  return Math.max(Math.round(r * 10) / 10, small);
}

/** 一萬多個點不用每一幀重畫：新的往上加，角動了、點變小了才整張重來 */
export class Dust {
  private readonly layer = document.createElement('canvas');
  private readonly g = this.layer.getContext('2d')!;
  private key = '';
  private drawn = 0;

  draw(p: Plot, cloud: Cloud, corners: readonly Pt[], alpha = 1): void {
    const dpr = p.g.canvas.width / Math.max(p.w, 1);
    const side = p.ux * 10;
    const r = grainOf(cloud.count, side);
    const key = [p.g.canvas.width, p.g.canvas.height, p.ox, p.oy, p.ux, r, corners.flat()].join();
    if (key !== this.key || cloud.count < this.drawn) {
      if (this.layer.width !== p.g.canvas.width || this.layer.height !== p.g.canvas.height) {
        this.layer.width = p.g.canvas.width;
        this.layer.height = p.g.canvas.height;
      }
      this.key = key;
      this.drawn = 0;
      this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.g.clearRect(0, 0, p.w, p.h);
    }
    dots(this.g, p, cloud, corners, this.drawn, cloud.count, r);
    this.drawn = cloud.count;
    p.g.save();
    p.g.globalAlpha = alpha;
    p.g.drawImage(this.layer as CanvasImageSource, 0, 0, p.w, p.h);
    p.g.restore();
  }
}

export function dots(g: CanvasRenderingContext2D, p: Plot, cloud: Cloud, corners: readonly Pt[], from: number, to: number, r: number, color = INK): void {
  g.fillStyle = color;
  const px = corners.map((c) => p.px(c));
  for (let i = from; i < to; i++) {
    const w = cloud.point(i);
    let [x, y] = [0, 0];
    for (let c = 0; c < px.length; c++) {
      x += w[c] * px[c][0];
      y += w[c] * px[c][1];
    }
    if (r < 1.8) g.fillRect(x - r, y - r, r * 2, r * 2);
    else {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
  }
}

/* ------------------------------------------------ 整張 */

export function drawField(p: Plot, dust: Dust, s: Field, narrow: boolean): void {
  const { g } = p;
  const { cloud, corners, rules } = s;
  const at = (w: Weights): Px => p.px(spot(w, corners));
  const tri = (weights: readonly Weights[]) => {
    g.beginPath();
    weights.forEach((w) => g.lineTo(...at(w)));
    g.closePath();
  };

  // 三角形的外框只給很淡的一圈，圖要自己長出來
  p.poly(corners, { pen: 'print', width: 1.2, alpha: 0.5, dash: [3, 6] });
  dust.draw(p, cloud, corners, s.fade);

  /* 指著的那一塊 */
  if (s.pick && !s.ghost) {
    const { path, hole } = s.pick;
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = hole ? 'rgba(226,50,31,.16)' : YELLOW;
    tri(hole ? holeOf(path) : cell(path));
    g.fill();
    g.restore();
    if (hole) p.poly(holeOf(path).map((w) => spot(w, corners)), { pen: 'red', width: 2, seed: 41, dash: [6, 6] });
  }

  /* 整張圖縮進去：縮到底會和那一塊的點疊得剛剛好 */
  if (s.ghost) {
    const order = [...s.ghost.path].reverse();
    const step = Math.min(Math.floor(s.ghost.k), order.length);
    const part = ease.inOutCubic(Math.min((s.ghost.k - step) * 1.25, 1));
    const squeeze = (w: Weights): Weights => {
      const done = order.slice(0, step).reduce(toward, w);
      if (step === order.length || part <= 0) return done;
      const next = toward(done, order[step]);
      return done.map((v, i) => lerp(v, next[i], part)) as unknown as Weights;
    };
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = YELLOW;
    g.beginPath();
    for (const path of paths(4)) {
      const [a, b, c] = cell(path).map(squeeze).map(at);
      g.moveTo(...a);
      g.lineTo(...b);
      g.lineTo(...c);
      g.closePath();
    }
    g.fill();
    g.restore();
    p.poly([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]].map((w) => spot(squeeze(w as unknown as Weights), corners)), { pen: 'red', width: 2.4, seed: 51 });
    if (step < order.length && part < 1) p.line(corners[order[step]], spot(squeeze([1 / 3, 1 / 3, 1 / 3, 0]), corners), { pen: 'pencil', dash: [5, 7], seed: 61 });
  }

  /* 剛走過的路 */
  const quiet = s.pick || s.ghost;
  if (!quiet) {
    const from = Math.max(cloud.start.count, s.calm, cloud.count - 9);
    let last = from === cloud.start.count ? cloud.start.at : cloud.point(from - 1);
    for (let i = from; i < cloud.count; i++) {
      const next = cloud.point(i);
      p.line(spot(last, corners), spot(next, corners), { pen: 'pencil', width: 1.5, seed: i, alpha: 0.75 * (1 - (cloud.count - 1 - i) / 9) });
      last = next;
    }
  }

  /* 還在追的那幾點 */
  const { start } = cloud;
  if (cloud.count > start.count && s.fade === 1) {
    const [x, y] = at(start.at);
    for (const [a, b] of [[-1, -1], [1, -1]]) p.ink([[x + a * 6, y + b * 6], [x - a * 6, y - b * 6]], { pen: 'red', width: 2.2, seed: 71 + a });
    for (let i = start.count; i < Math.min(start.count + ASTRAY, cloud.count); i++) {
      const r = 9 - (i - start.count) * 0.7;
      g.save();
      g.strokeStyle = RED;
      g.lineWidth = 1.7;
      g.beginPath();
      g.arc(...at(cloud.point(i)), r, 0, 7);
      g.stroke();
      g.restore();
    }
  }

  /* 這一跳 */
  const lit = p.lit === 'now' || p.lit === 'corner' || p.lit === 'next';
  const hop = s.hop ?? (lit ? s.past : null);
  if (hop && !quiet) {
    const [a, c] = [spot(hop.from, corners), corners[hop.corner]];
    if (hop.k > 0) p.line(a, c, { pen: 'pencil', dash: [6, 7], seed: 81 });
    if (lit) {
      p.dot(a, { r: 7, pen: 'pencil', part: 'now' });
      p.dot(c, { r: 7, part: 'corner' });
      p.dot(spot(hop.to, corners), { r: 7, pen: 'red', part: 'next' });
    }
  }

  /* 角，和它認的點數 */
  corners.forEach((c, i) => {
    const [x, y] = p.px(c);
    p.dot(c, { r: 7, seed: 90 + i });
    const size = narrow ? 17 : 22;
    const out = size * 1.5 + 8;
    const left = rules.sides === 3 ? i === 1 : i < 2;
    const [dx, dy] =
      rules.sides === 4 ? [(left ? -1 : 1) * (size * 0.5 + 24), 0]
      : i === 0 ? [size * 1.1 + 22, narrow ? 0 : -4]
      : narrow ? [0, out * 0.85] : [(left ? -1 : 1) * (size + 24), 0];
    const faces = facesOf(i, rules.sides);
    // 角拖到紙邊，小骰子會被切掉：改放到角的上面（太高就放下面）
    const half = ((faces.length - 1) * 1.22 + 1) * size * 0.5 + 4;
    const safe = Math.min(Math.max(x + dx, p.coveredLeft + half), p.w - half);
    const off = Math.abs(safe - x - dx) < 1 ? dy : y < size + 40 ? size + 8 : -size - 8;
    drawFaces(g, faces, safe, y + off, size, { lit: s.lit === i });
  });

  /* 紅點 */
  if (!s.ghost) {
    const k = s.hop ? ease.inOutQuad(Math.max(s.hop.k, 0)) : 1;
    const [x0, y0] = at(s.hop ? s.hop.from : cloud.at);
    const [x1, y1] = at(s.hop ? s.hop.to : cloud.at);
    const [x, y] = [lerp(x0, x1, k), lerp(y0, y1, k)];
    const up = Math.sin(Math.PI * k) * Math.min(Math.hypot(x1 - x0, y1 - y0) * 0.35, 60) * (s.hop ? 1 : 0);
    if (up > 1) {
      g.save();
      g.globalAlpha = 0.18;
      g.fillStyle = INK;
      g.beginPath();
      g.ellipse(x, y + 3, 7, 3.4, 0, 0, 7);
      g.fill();
      g.restore();
    }
    g.save();
    g.fillStyle = RED;
    g.beginPath();
    g.arc(x, y - up, s.rate > 8 ? 4 : 7, 0, 7);
    g.fill();
    g.restore();
  }

  /* 最後三次 */
  if (s.rowAt && (s.ghost || (s.pick && !s.pick.hole))) {
    const path = (s.ghost ?? s.pick!).path;
    const size = narrow ? 14 : 20;
    const wide = size * 2.22 + (narrow ? 13 : 26);
    [...path].reverse().forEach((corner, i) => {
      const x = s.rowAt![0] + size * 1.11 + i * wide;
      const y = s.rowAt![1] + size / 2;
      drawFaces(g, facesOf(corner, 3), x, y, size, { lit: !!s.ghost && Math.floor(s.ghost.k) === i });
      // 先擲的在左邊
      if (i) p.ink([[x - wide / 2 - size * 0.1, y - 5], [x - wide / 2 + size * 0.14, y], [x - wide / 2 - size * 0.1, y + 5]], { pen: 'pencil', width: 1.8, seed: i, wobble: 0 });
    });
  }
}

/** path 那一塊中間的洞 */
export function holeOf(path: Path): Weights[] {
  return [[0.5, 0.5, 0, 0], [0, 0.5, 0.5, 0], [0.5, 0, 0.5, 0]].map((w) => [...path].reverse().reduce(toward, w as unknown as Weights));
}
