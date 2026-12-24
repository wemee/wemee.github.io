/** 第 3 課第二幕的畫：上面是剪成 n 張的函數，下面四條跑道。全部用 px 畫 */
import { PENS, RULE, write, type Pt } from '../../paper/pen';
import type { Plot } from '../../paper/plot';
import { TINTS } from './riemann.draw';
import { GOAL, RULES, START, type Rule, type Track } from './riemann-race';

const NAMES: Record<Rule, string> = { left: '左邊', mid: '中間', right: '右邊', simpson: '辛普森' };
const COLOR: Record<Rule, string> = { left: TINTS[4], mid: TINTS[1], right: TINTS[2], simpson: '#f7cbc3' };

export interface RaceLook {
  track: Track;
  /** 每位選手每跳一步之後在第幾位 */
  spots: Record<Rule, number[]>;
  /** 跳了幾步；小數是正在半空中 */
  hop: number;
}

export function drawRace(p: Plot, { track, spots, hop }: RaceLook): void {
  const small = p.w < 700;
  const right = p.w - p.covered - (small ? 14 : 34);
  const left = small ? 14 : 44;
  const lanes = small ? 62 : Math.min((p.h * 0.56) / 4, 104);
  const bottom = p.h - (small ? 62 : 84);
  const top = bottom - lanes * 4;
  picture(p, track, 2 ** Math.floor(hop + 0.5), [left + (small ? 58 : 92), small ? 16 : 34, right - (small ? 92 : 20), top - (small ? 34 : 60)], small);

  const x0 = left + (small ? 58 : 92);
  const at = (d: number) => x0 + ((d - START) / (GOAL + 0.35 - START)) * (right - x0 - 16);
  const { g } = p;

  // 跑道
  for (let i = 0; i <= 4; i++) p.ink([[left, top + i * lanes], [right, top + i * lanes]], { pen: 'print', width: 1.6, seed: i });
  g.save();
  g.strokeStyle = RULE;
  g.lineWidth = 1.5;
  for (let d = 0; d <= GOAL; d++) {
    g.beginPath();
    g.moveTo(at(d), top);
    g.lineTo(at(d), bottom);
    g.stroke();
    write(g, d === 0 ? '個位' : small ? `${d}` : `第 ${d} 位`, at(d), top - (small ? 11 : 15), { pen: 'pencil', size: small ? 15 : 17, align: 'center' });
  }
  // 終點的格子旗
  const cell = small ? 5 : 7;
  g.fillStyle = PENS.ink.color;
  for (let r = 0; r * cell < lanes * 4; r++) for (let c = 0; c < 2; c++) if ((r + c) % 2) g.fillRect(at(GOAL) + c * cell, top + r * cell, cell, Math.min(cell, lanes * 4 - r * cell));
  g.restore();

  RULES.forEach((rule, i) => {
    const floor = top + (i + 1) * lanes - (small ? 5 : 9);
    write(g, NAMES[rule], left, floor - lanes * 0.36, { pen: rule === 'simpson' ? 'red' : 'ink', size: small ? 17 : 23 });
    const list = spots[rule];
    const k = Math.min(Math.floor(hop), list.length - 1);
    const f = hop - k;
    const from = at(list[k]);
    const to = at(list[Math.min(k + 1, list.length - 1)]);
    const tall = lanes * 0.62;
    // 跳過的每一步都留一道弧，步伐一樣長的看得出來一樣長
    for (let j = 0; j < k; j++) arc(p, at(list[j]), at(list[j + 1]), floor, lanes * 0.5, j);
    for (let j = 0; j <= k; j++) {
      g.beginPath();
      g.fillStyle = PENS.pencil.color;
      g.arc(at(list[j]), floor, small ? 2 : 2.8, 0, 7);
      g.fill();
    }
    const leap = Math.min(Math.abs(to - from) * 0.35 + 8, lanes * 0.42);
    runner(p, [from + (to - from) * f, floor - Math.sin(Math.PI * f) * leap], tall, rule, f);
  });
}

function arc(p: Plot, a: number, b: number, floor: number, most: number, seed: number): void {
  const rise = Math.min(Math.abs(b - a) * 0.45, most);
  if (Math.abs(b - a) < 3) return;
  const pts = Array.from({ length: 13 }, (_, i): Pt => [a + ((b - a) * i) / 12, floor - Math.sin((Math.PI * i) / 12) * rise]);
  p.ink(pts, { pen: 'pencil', width: 1.5, alpha: 0.75, seed });
}

/** 一張長了腳的色紙，圖釘釘在頭上 */
function runner(p: Plot, [x, y]: Pt, tall: number, rule: Rule, f: number): void {
  const { g } = p;
  const w = tall * 0.62;
  const h = tall * 0.78;
  const leg = tall - h;
  const spread = f > 0 ? 0.9 * Math.sin(Math.PI * f) : 0;
  g.save();
  g.translate(x, y);
  g.strokeStyle = PENS.ink.color;
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = tall > 45 ? 2.6 : 2;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(side * w * 0.22, -leg);
    g.lineTo(side * (w * 0.22 + spread * leg), -leg * 0.1 * spread);
    g.lineTo(side * (w * 0.22 + spread * leg) + leg * 0.35, -leg * 0.1 * spread);
    g.stroke();
  }
  g.translate(0, -leg);
  g.rotate((f > 0 ? 0.13 : 0) * Math.sin(Math.PI * f * 2));
  g.beginPath();
  g.moveTo(-w / 2, 0);
  g.lineTo(-w / 2, -h);
  if (rule === 'simpson') g.quadraticCurveTo(-w * 0.05, -h - tall * 0.34, w / 2, -h * 0.9);
  else g.lineTo(w / 2, -h);
  g.lineTo(w / 2, 0);
  g.closePath();
  g.fillStyle = COLOR[rule];
  g.fill();
  g.stroke();
  // 眼睛看著終點
  g.fillStyle = PENS.ink.color;
  for (const e of [0.02, 0.26]) {
    g.beginPath();
    g.ellipse(w * e, -h * 0.56, tall * 0.035 + 0.6, tall * 0.055 + 0.6, 0, 0, 7);
    g.fill();
  }
  const pins = rule === 'left' ? [-0.5] : rule === 'mid' ? [0] : rule === 'right' ? [0.5] : [-0.5, 0, 0.5];
  for (const q of pins) {
    g.beginPath();
    g.arc(q * w, -h - (rule === 'simpson' ? [0, 0.17, -0.06][pins.indexOf(q)] * tall : 0), tall * 0.075 + 1.2, 0, 7);
    g.fillStyle = '#fff';
    g.fill();
    g.stroke();
  }
  g.restore();
}

/** 剪成 n 張的函數（釘在中間的樣子） */
function picture(p: Plot, t: Track, n: number, [x0, y0, x1, y1]: readonly [number, number, number, number], small: boolean): void {
  const { g } = p;
  const wide = Math.min(x1 - x0, (y1 - y0) * 2.5);
  const samples = Array.from({ length: 121 }, (_, i) => t.f(t.a + ((t.b - t.a) * i) / 120));
  const [low, high] = [Math.min(0, ...samples), Math.max(...samples)];
  const sx = wide / (t.b - t.a);
  const sy = (y1 - y0) / (high - low);
  const px = (x: number, y: number): Pt => [x0 + (x - t.a) * sx, y1 + (low - y) * sy];
  const w = (t.b - t.a) / n;
  g.save();
  for (let i = 0; i < n; i++) {
    const y = t.f(t.a + (i + 0.5) * w);
    const [a, top] = px(t.a + i * w, Math.max(y, 0));
    const [b, base] = px(t.a + (i + 1) * w, Math.min(y, 0));
    g.fillStyle = y < 0 ? '#c9d6e8' : TINTS[(i * 3 + (i >> 2)) % 5];
    g.fillRect(a, top, b - a + 0.4, base - top);
    if (b - a > 5) {
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillRect(a, top, 1.4, base - top);
      g.fillRect(a, y < 0 ? base - 1.4 : top, b - a, 1.4);
    }
  }
  g.restore();
  p.ink([px(t.a, 0), px(t.b, 0)], { pen: 'pencil', width: 1.6, seed: 40 });
  p.ink(samples.map((y, i) => px(t.a + ((t.b - t.a) * i) / 120, y)), { width: small ? 2.4 : 3, seed: 41 });
  const says = n < 1024 ? `剪成 ${n} 張` : `剪成 ${n.toLocaleString('en-US')} 張`;
  if (small) write(g, says, p.w - 14, y1 - 12, { pen: 'pencil', size: 16, align: 'right' });
  else write(g, says, x0 + wide + 24, y1 - 14, { pen: 'pencil', size: 22 });
}
