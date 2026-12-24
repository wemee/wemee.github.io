/** 地上的標記：誰會打到哪裡。朱紅是會倒的地方，白是會被推走的地方 */
import { COLS, DIRS, ROWS, aim, actorAt, onStage, same, step, type Actor, type Pos, type State } from '../core';
import { INK, type G } from './brush';
import { project, quad, type Layout } from './layout';
import { NUMERALS } from '../words';

const poly = (g: G, pts: { x: number; y: number }[]) => {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
};

/** 會倒人的那一格：刷一層紅漆 */
function paint(g: G, l: Layout, p: Pos, pulse: number): void {
  const q = quad(l, p, 0.055);
  poly(g, q);
  g.fillStyle = `rgba(236,38,16,${0.76 + pulse * 0.14})`;
  g.fill();
  // 斜刷紋：色弱的人也看得出這格不一樣
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(120,8,2,.4)';
  g.lineWidth = 5 * l.unit;
  g.beginPath();
  const h = q[2].y - q[0].y;
  for (let x = q[3].x - h; x < q[2].x + h; x += 15 * l.unit) {
    g.moveTo(x, q[2].y);
    g.lineTo(x + h * 1.1, q[0].y);
  }
  g.stroke();
  g.restore();
  poly(g, q);
  g.lineWidth = 3 * l.unit;
  g.strokeStyle = '#ffab7a';
  g.stroke();
}

/** 飛刀飛過去的路線：一條窄窄的紅帶子，不會跟真的會倒人的格子搞混 */
function ribbon(g: G, l: Layout, from: Pos, to: Pos, lane: number): void {
  const [ux, uy] = [Math.sign(to.x - from.x), Math.sign(to.y - from.y)];
  const at = (p: Pos, side: number) => project(l, p.x + 0.5 - uy * (side + lane), p.y + 0.5 + ux * (side + lane));
  poly(g, [at(from, -0.15), at(to, -0.15), at(to, 0.15), at(from, 0.15)]);
  g.fillStyle = 'rgba(214,40,20,.62)';
  g.fill();
}

/** 沿著地板的箭頭串，會往前流動。lane 是靠右走幾成，兩個人對著打的時候才不會疊成一團叉叉 */
function chevrons(g: G, l: Layout, from: Pos, to: Pos, color: string, flow: number, size = 0.2, lane = 0): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (!length) return;
  const [ux, uy] = [dx / length, dy / length];
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const gap = 0.34;
  for (let d = (flow % 1) * gap; d < length; d += gap) {
    const c = { x: from.x + ux * d + 0.5 - uy * lane, y: from.y + uy * d + 0.5 + ux * lane };
    const edge = Math.min(1, d / 0.25, (length - d) / 0.25);
    const at = (a: number, b: number) => project(l, c.x + ux * a - uy * b, c.y + uy * a + ux * b);
    const [p, tip, q] = [at(-size * 0.5, size), at(size * 0.5, 0), at(-size * 0.5, -size)];
    g.globalAlpha *= edge;
    g.lineWidth = 4 * l.unit * tip.scale;
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(tip.x, tip.y);
    g.lineTo(q.x, q.y);
    g.stroke();
    if (edge) g.globalAlpha /= edge;
  }
}

export function drawMark(g: G, l: Layout, s: State, id: number, time: number, alpha: number): void {
  const a: Actor = s.actors[id];
  const cells = aim(s, id);
  const pulse = Math.sin(time * 4 + id) * 0.5 + 0.5;
  const flow = time * 1.6;
  g.save();
  g.globalAlpha = alpha;
  const filled = (p: Pos) => actorAt(s, p) >= 0 || (!s.heroOut && same(p, s.hero));
  const head = s.actors.some((o, i) => i !== id && !o.out && !o.mute && o.kind !== 'bomb' && (o.dir + 2) % 4 === a.dir && (a.dir % 2 ? o.y === a.y : o.x === a.x));
  const lane = head ? 0.21 : 0;

  if (a.kind === 'bomb') {
    // 爆炸範圍畫一圈焦痕就好，八格都塗滿會搶走重點
    const c = { x0: Math.max(0, a.x - 1), y0: Math.max(0, a.y - 1), x1: Math.min(COLS, a.x + 2), y1: Math.min(ROWS, a.y + 2) };
    const corner = [project(l, c.x0 + 0.06, c.y0 + 0.06), project(l, c.x1 - 0.06, c.y0 + 0.06), project(l, c.x1 - 0.06, c.y1 - 0.06), project(l, c.x0 + 0.06, c.y1 - 0.06)];
    poly(g, corner);
    g.fillStyle = `rgba(255,96,24,${0.1 + pulse * 0.05})`;
    g.fill();
    g.setLineDash([9 * l.unit, 7 * l.unit]);
    g.lineDashOffset = -time * 14 * l.unit;
    g.lineWidth = 3 * l.unit;
    g.strokeStyle = '#ffb347';
    g.stroke();
    g.setLineDash([]);
  } else if (a.kind === 'palm') {
    for (const p of cells) {
      poly(g, quad(l, p, 0.06));
      g.fillStyle = 'rgba(232,242,255,.34)';
      g.fill();
      g.lineWidth = 2 * l.unit;
      g.strokeStyle = 'rgba(255,255,255,.85)';
      g.stroke();
    }
    if (cells.length) chevrons(g, l, a, step(a, a.dir, 3), '#ffffff', flow, lane ? 0.17 : 0.22, lane);
  } else {
    const last = cells[cells.length - 1];
    if (a.kind === 'dart') {
      if (last) ribbon(g, l, a, last, lane);
      if (last && filled(last)) paint(g, l, last, pulse);
    } else for (const p of cells) paint(g, l, p, pulse);
    if (a.kind === 'spin') {
      // 轉完會往前踉蹌的那一步
      chevrons(g, l, a, step(a, a.dir, 1.3), '#ffe08a', flow, 0.13);
      for (const d of DIRS) {
        const p = step(a, d);
        if (!onStage(p)) continue;
        const m = project(l, p.x + 0.5, p.y + 0.5);
        g.strokeStyle = '#ffd9b0';
        g.lineWidth = 3 * l.unit;
        g.beginPath();
        g.ellipse(m.x, m.y, 15 * l.unit, 9 * l.unit, 0, time * 5, time * 5 + 4.4);
        g.stroke();
      }
    } else {
      // 鐵頭陀會衝出台外，箭頭也要畫出去
      const end = a.kind === 'ram' && last ? step(last, a.dir, 0.95) : last;
      if (end) chevrons(g, l, a, end, '#fff0c8', flow, a.kind === 'ram' ? (lane ? 0.18 : 0.24) : 0.13, lane);
    }
  }
  g.restore();
}

/** 頭上插的出場序：一張小紅紙 */
export function drawTag(g: G, x: number, y: number, size: number, order: number, state: 'wait' | 'now' | 'mute' | 'first', font: string, encore: boolean): void {
  g.save();
  g.translate(x, y);
  const grow = state === 'now' ? 1.3 : 1;
  g.scale(grow, grow);
  g.rotate(-0.05);
  const w = size * 0.86;
  const h = size * 1.06;
  g.fillStyle = state === 'mute' ? '#9aa3a3' : state === 'now' ? '#ffc61a' : '#fff6e0';
  g.strokeStyle = INK;
  g.lineWidth = size * 0.09;
  g.beginPath();
  g.rect(-w / 2, -h, w, h);
  g.fill();
  g.stroke();
  g.fillStyle = state === 'mute' ? '#3c4444' : '#b81c0c';
  g.fillRect(-w / 2, -h, w, h * 0.13);
  g.font = `700 ${size * 0.76}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = INK;
  g.fillText(state === 'mute' ? '忘' : NUMERALS[order], 0, -h * 0.42);
  if (encore) {
    g.fillStyle = '#b81c0c';
    g.beginPath();
    g.arc(w * 0.6, -h, size * 0.36, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `700 ${size * 0.44}px ${font}`;
    g.fillText('×2', w * 0.6, -h * 0.98);
  }
  g.restore();
}
