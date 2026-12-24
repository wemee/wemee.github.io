/** 第二幕的畫：一疊被推歪的紙。空間座標先投影成紙面座標，再交給同一枝筆 */
import { YELLOW, type Pt } from '../../paper/pen';
import type { Plot } from '../../paper/plot';
import { act3, camera, FRAME, push, type Pt3 } from './lift';
import { act, type Mat } from './mat';
import { HALF } from './transform';
import { drawDoodle, drawPin } from './transformDraw';

/** 第二幕的紙縮小一點，旁邊才有地方搬 */
const SMALL = 0.5;
const W = HALF[0] * SMALL;
const H = HALF[1] * SMALL;
const CORNERS: Pt[] = [[-W, -H], [W, -H], [W, H], [-W, H]];
const SHEETS = 9;

export interface LiftState {
  /** 最上面那張被推到哪裡 */
  at: Pt;
  /** 鏡頭，0 正上方、1 斜的 */
  cam: number;
  strokes?: readonly Pt[][];
  /** 影子進紅框了 */
  home?: boolean;
  /** 兩個抓點的黃底多大（px）：藍箭頭、眼睛 */
  grab: readonly [number, number];
}

export function drawLift(p: Plot, s: LiftState): void {
  const { g } = p;
  const eye = camera(s.cam);
  const m = push(s.at);
  const lay = (z: number) => ([x, y]: Pt): Pt => eye.see(act3(m, [x, y, z]));
  const floor = ([x, y]: Pt): Pt => eye.see([x, y, 0]);
  const quad = (pts: Pt[], dx = 0, dy = 0) => {
    g.beginPath();
    pts.forEach((v) => {
      const [x, y] = p.px(v);
      g.lineTo(x + dx, y + dy);
    });
    g.closePath();
  };

  // 桌面的格子
  g.save();
  g.strokeStyle = '#cfdcee';
  g.lineWidth = 1;
  g.beginPath();
  const R = 7;
  for (let k = -R * 2; k <= R * 2; k++) {
    const c = k / 2;
    g.moveTo(...p.px(floor([c, -R])));
    g.lineTo(...p.px(floor([c, R])));
    g.moveTo(...p.px(floor([-R, c])));
    g.lineTo(...p.px(floor([R, c])));
  }
  g.stroke();
  g.restore();

  // 影子：最上面那張的正下方。要進紅框的是它，所以畫得比紙還重
  const shade = CORNERS.map(([x, y]) => floor([x + s.at[0], y + s.at[1]]));
  g.save();
  g.fillStyle = 'rgb(31 58 110 / 0.34)';
  quad(shade);
  g.fill();
  g.restore();
  // 紅框：要搬去的地方，畫在桌面上。進去了虛線就接起來
  p.poly(CORNERS.map(([x, y]) => floor([x + FRAME[0], y + FRAME[1]])), { pen: 'red', width: s.home ? 4 : 2.8, dash: s.home ? undefined : [11, 8], seed: 801 });

  for (let n = 0; n <= SHEETS; n++) {
    const z = n / SHEETS;
    const top = n === SHEETS;
    const pts = CORNERS.map(lay(z));
    g.save();
    // 中間那幾張只是墊的。從正上方看就讓它們淡掉，看到的才是「搬走了」
    if (!top && n) g.globalAlpha = 0.22 + 0.78 * s.cam;
    g.fillStyle = top ? '#ffffff' : 'rgb(247 250 255 / 0.86)';
    quad(pts);
    g.fill();
    g.strokeStyle = top ? '#1f3a6e' : '#8ea9d0';
    g.lineWidth = top ? 1.8 : 1.1;
    quad(pts);
    g.stroke();
    if (top) {
      g.strokeStyle = '#c5d6ec';
      g.lineWidth = 1;
      g.beginPath();
      for (let k = -W; k <= W + 1e-9; k += SMALL / 2) {
        g.moveTo(...p.px(lay(1)([k, -H])));
        g.lineTo(...p.px(lay(1)([k, H])));
      }
      for (let k = -H; k <= H + 1e-9; k += SMALL / 2) {
        g.moveTo(...p.px(lay(1)([-W, k])));
        g.lineTo(...p.px(lay(1)([W, k])));
      }
      g.stroke();
    }
    g.restore();
  }

  // 從最上面那張的四角垂到影子的四角：看得出影子是誰的、為什麼差那麼遠
  if (s.cam > 0.05) CORNERS.forEach((v, n) => p.line(lay(1)(v), shade[n], { pen: 'pencil', width: 1.3, dash: [4, 5], alpha: 0.75 * s.cam, seed: 820 + n }));

  // 塗鴉在最上面那張：投影是線性的，加上原點搬家，就又是一張 2×2
  const o = lay(1)([0, 0]);
  const flat: Mat = [[1, 0], [0, 1]].map((v) => {
    const q = lay(1)([v[0] * SMALL, v[1] * SMALL]);
    return [q[0] - o[0], q[1] - o[1]];
  }) as unknown as Mat;
  const [ox, oy] = p.px(o);
  const keep = [p.ox, p.oy];
  [p.ox, p.oy] = [ox, oy];
  drawDoodle(p, flat, { width: 2 });
  s.strokes?.forEach((k, n) => p.curve(k.map((v) => act(flat, v)), { width: 2.4, seed: 700 + n }));
  [p.ox, p.oy] = [keep[0], keep[1]];
}

/** 三枝箭頭與圖釘，畫在紙的上面（透過紙看得到，不然不知道從哪裡來） */
export function drawArrows3(p: Plot, s: LiftState): void {
  const eye = camera(s.cam);
  const zero: Pt3 = [0, 0, 0];
  const k = p.w < 620 ? 0.72 : 1;
  p.arrow(eye.see(zero), eye.see([1, 0, 0]), { pen: 'green', width: 4 * k, head: 15 * k, part: 'i' });
  p.arrow(eye.see(zero), eye.see([0, 1, 0]), { pen: 'red', width: 4 * k, head: 15 * k, part: 'j' });
  p.dot(eye.see([s.at[0], s.at[1], 1]), { color: YELLOW, r: s.grab[0], seed: 2 });
  p.arrow(eye.see(zero), eye.see([s.at[0], s.at[1], 1]), { pen: 'ink', width: 5.5 * k, head: 19 * k, part: 't' });
  drawPin(p, eye.see(zero), 8 * k);
}

/** 左下角那段弧：眼睛在哪裡，圖就從哪裡看 */
export function drawEye(p: Plot, o: { c: Pt; r: number; low: number; at: Pt; small: boolean; grab: number }): void {
  const { g } = p;
  const { c: [x, y], r, low, at, small } = o;
  const arc = Array.from({ length: 25 }, (_, n): Pt => {
    const t = low + ((Math.PI / 2 - low) * n) / 24;
    return [x + Math.cos(t) * r, y - Math.sin(t) * r];
  });
  p.ink(arc, { pen: 'pencil', width: 2.4, dash: [8, 6], seed: 860 });
  // 被看的那疊紙
  const w = small ? 15 : 22;
  const d = small ? 5 : 8;
  for (let n = 0; n < 3; n++) {
    const up = y - n * (small ? 3.5 : 5);
    p.ink([[x - w, up], [x - w + d, up - d], [x + w + d, up - d], [x + w, up], [x - w, up]], { pen: 'pencil', width: 1.4, seed: 870 + n, wobble: 0.4 });
  }
  p.text('正上方', p.inv([x + (small ? 28 : 38), y - r]), { pen: 'pencil', size: small ? 16 : 19 });
  p.dot(p.inv(at), { color: YELLOW, r: o.grab, seed: 4 });
  // 眼睛：看向那疊紙
  const look = Math.atan2(y - at[1], x - at[0]);
  const e = small ? 13 : 17;
  g.save();
  g.translate(...at);
  g.rotate(look + Math.PI / 2 > Math.PI / 2 ? look - Math.PI : look);
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#1f3a6e';
  g.lineWidth = 2.4;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-e, 0);
  g.quadraticCurveTo(0, -e * 1.15, e, 0);
  g.quadraticCurveTo(0, e * 1.15, -e, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  g.save();
  g.fillStyle = '#1f3a6e';
  g.beginPath();
  g.arc(at[0] + Math.cos(look) * e * 0.28, at[1] + Math.sin(look) * e * 0.28, e * 0.36, 0, 7);
  g.fill();
  g.restore();
}
