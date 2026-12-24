/**
 * 第二張紙：奇數鉛筆一直加，方波的角還是翹一截（吉布斯現象）。
 * 放大鏡跟著枝數一起放大，所以鏡子裡永遠是同一張圖——那就是重點。
 */
import { clamp } from '@/lib/kit';
import { PENS, createPaper, num, reveal, type Paper, type Pt } from '@/lib/math/paper';
import { pencil } from './draw';
import { overshoot, squareSum } from './recipe';

export const MOST = 48;
const TAU = 2 * Math.PI;

export function mountGibbs(target: string, on: { hold?(terms: number): void; drop?(): void } = {}): { paper: Paper; terms(): number } {
  let terms = 4;
  /** 版面，px。wide 是桌機 */
  const plan = (p: Paper) => {
    const [x0] = p.px([0, 0]);
    const [x1] = p.px([1, 0]);
    const w = x1 - x0;
    const wide = w > 560;
    const base = p.h - (wide ? 96 : 74);
    const lens = wide ? Math.min(w * 0.19, p.h * 0.21, 150) : Math.min(p.h * 0.17, 74);
    const mid = wide ? p.h * 0.42 : p.h * 0.4;
    return {
      x0, x1, w, wide, base, mid,
      unit: wide ? p.h * 0.17 : p.h * 0.145,
      // 橫的一圈多寬；跳起來的地方在 zero
      cycle: w * (wide ? 0.92 : 1.3),
      zero: x0 + w * (wide ? 0.1 : 0.12),
      lens: { r: lens, x: x1 - lens - (wide ? 56 : 14), y: wide ? p.h * 0.235 : lens + 54 },
      row: { from: x0 + (wide ? 14 : 6), to: x1 - (wide ? 40 : 26), tall: wide ? p.h * 0.17 : p.h * 0.14 },
    };
  };
  const slot = (p: Paper) => {
    const { row } = plan(p);
    return (row.to - row.from) / MOST;
  };

  const paper = createPaper(target, {
    view: { x: [0, 1], y: [0, 1], free: true },
    pad: { top: 0, bottom: 0, left: 24, right: 24 },
    label: '用奇數鉛筆疊出來的方波，角上永遠多出一小截；放大鏡放大那個角',
    draw(p) {
      const a = plan(p);
      const { g } = p;
      p.grid('square', undefined, a.wide ? 27 : 24);
      const X = (theta: number) => a.zero + (theta / TAU) * a.cycle;
      const Y = (v: number) => a.mid - v * a.unit;
      const left = ((a.x0 - 24 - a.zero) / a.cycle) * TAU;
      const right = ((p.w + 4 - a.zero) / a.cycle) * TAU;

      // 真正的方波，印刷的虛線
      const ideal: Pt[] = [];
      for (let k = Math.floor(left / Math.PI); k <= right / Math.PI; k++) {
        const v = k % 2 ? -1 : 1;
        ideal.push([X(k * Math.PI), Y(v)], [X((k + 1) * Math.PI), Y(v)]);
      }
      p.ink(ideal, { pen: 'pencil', width: 1.5, wobble: 0, dash: [7, 6], alpha: 0.65, seed: 4 });

      const pts: Pt[] = [];
      for (let x = X(left); x <= X(right); x += 0.75) pts.push([x, Y(squareSum(terms, ((x - a.zero) / a.cycle) * TAU))]);
      stroke(g, pts, a.wide ? 3 : 2.4, PENS.ink.color);

      // 放大鏡：橫的放大率跟著枝數走
      const peak = Math.PI / (2 * terms);
      const { r, x: lx, y: ly } = a.lens;
      const cx = X(peak * 1.6);
      const cy = Y(1.08);
      const small = a.wide ? 15 : 11;
      g.save();
      g.strokeStyle = PENS.red.color;
      g.lineWidth = 1.4;
      g.globalAlpha = 0.6;
      const t = Math.atan2(ly - cy, lx - cx);
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(cx + Math.cos(t + side * 1.5) * small, cy + Math.sin(t + side * 1.5) * small);
        g.lineTo(lx + Math.cos(t + side * 1.62) * r, ly + Math.sin(t + side * 1.62) * r);
        g.stroke();
      }
      g.restore();
      p.ink(ring(cx, cy, small), { pen: 'red', width: 2, wobble: 0.3, seed: 12 });
      g.save();
      g.beginPath();
      g.arc(lx, ly, r, 0, 7);
      g.fillStyle = '#fff';
      g.fill();
      g.clip();
      // 鏡子裡：橫軸從 −1 到 5 個「峰的位置」，縱軸固定
      const LX = (u: number) => lx - r + ((u + 1.1) / 5.6) * 2 * r;
      const LY = (v: number) => ly + r * 0.42 - ((v - 1) / 0.36) * r;
      p.ink([[lx - r, LY(1)], [lx + r, LY(1)]], { pen: 'pencil', width: 1.6, wobble: 0, dash: [7, 6], alpha: 0.8, seed: 5 });
      g.fillStyle = 'rgba(226, 50, 31, 0.14)';
      g.fillRect(lx - r, LY(1 + 2 * overshoot(terms)), 2 * r, LY(1) - LY(1 + 2 * overshoot(terms)));
      const zoomed: Pt[] = [];
      for (let u = -1.1; u <= 4.6; u += 0.03) zoomed.push([LX(u), LY(squareSum(terms, u * peak))]);
      stroke(g, zoomed, a.wide ? 4 : 3, PENS.ink.color);
      const top = LY(1 + 2 * overshoot(terms));
      p.ink([[LX(1), LY(1)], [LX(1), top]], { pen: 'red', width: 2.6, wobble: 0, seed: 7 });
      g.restore();
      p.ink(ring(lx, ly, r), { pen: 'red', width: 3.4, wobble: 0.6, seed: 13 });
      const extra = `多出 ${(overshoot(terms) * 100).toFixed(1)}%`;
      const across = (LX(1) - LX(0)) / (X(peak) - X(0));
      const up = (LY(1) - LY(2)) / a.unit;
      if (a.wide) {
        p.text(extra, p.inv([lx, ly + r + 28]), { pen: 'red', size: 28, align: 'center' });
        p.text(`橫的放大 ${num(across, 0)} 倍，直的一直是 ${num(up, 0)} 倍`, p.inv([lx, ly + r + 58]), { pen: 'pencil', size: 18, align: 'center' });
      } else p.text(extra, p.inv([a.x0 - 6, 34]), { pen: 'red', size: 28 });

      // 鉛筆列
      const s = slot(p);
      const w = Math.min(s * 0.8, 17);
      p.ink([[a.x0 - 24, a.base], [a.x1 + 24, a.base]], { pen: 'ink', width: 2, seed: 15 });
      for (let i = 0; i < terms; i++) {
        const x = a.row.from + (i + 0.5) * s;
        pencil(g, x, a.base - a.row.tall / (2 * i + 1) - w * 1.5, a.base, w, { shadow: false, plain: true });
      }
      const end = a.row.from + terms * s;
      p.text(`${terms} 枝，最快的抖 ${terms * 2 - 1} 下`, p.inv([a.x0 + (a.wide ? 14 : 4), a.base + (a.wide ? 52 : 44)]), { pen: 'ink', size: a.wide ? 23 : 18 });
      p.arrow(p.inv([end + s * 0.4, a.base + 18]), p.inv([Math.min(end + s * 0.4 + 26, p.w - 4), a.base + 18]), { pen: 'pencil', alpha: grip.held ? 0 : 0.7, head: 9, seed: 16 });
    },
  });

  const count = (x: number) => clamp(Math.round((paper.px([x, 0])[0] - plan(paper).row.from) / slot(paper)), 1, MOST);
  const at = (n: number): Pt => paper.inv([plan(paper).row.from + n * slot(paper), plan(paper).base]);
  const grip = paper.grip({
    at: at(terms),
    label: '鉛筆有幾枝',
    step: ([dx, dy], big) => at(terms + (dx || dy) * (big ? 10 : 1)),
    sound: false,
    lock: ([x]) => at(count(x)),
    say: () => `${terms} 枝，多出 ${(overshoot(terms) * 100).toFixed(1)}%`,
    move: ([x]) => {
      terms = count(x);
      on.hold?.(terms);
      if (terms >= 16) reveal('gibbs');
    },
    end: () => on.drop?.(),
  });
  // 紙的大小變了，抓點要跟著站回列尾
  new ResizeObserver(() => grip.put(at(terms))).observe(paper.el);
  paper.attract((t) => {
    terms = Math.round(4 + 7 * (1 - Math.cos(t * 0.9)));
    grip.put(at(terms));
  }, 1.2);

  return { paper, terms: () => terms };
}

const ring = (x: number, y: number, r: number): Pt[] => Array.from({ length: 49 }, (_, i) => [x + Math.cos((i / 48) * TAU - 1) * r, y + Math.sin((i / 48) * TAU - 1) * r]);

function stroke(g: CanvasRenderingContext2D, pts: readonly Pt[], width: number, color: string): void {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = g.lineCap = 'round';
  g.beginPath();
  for (const q of pts) g.lineTo(q[0], q[1]);
  g.stroke();
  g.restore();
}
