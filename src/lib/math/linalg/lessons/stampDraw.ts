/** 木頭印章、蓋出來的方印。全部用 px 畫（它們是桌上的東西，不在座標系裡） */
import { HAND, PAPER, PENS, YELLOW, type PenName, type Pt } from '../../paper/pen';
import type { Plot } from '../../paper/plot';

const INK = PENS.ink.color;

export interface StampPose {
  /** 橡皮底面的正中間（px） */
  at: Pt;
  /** 大小，1 是 64 px 寬 */
  scale: number;
  /** 歪幾度（弧度） */
  tilt?: number;
  /** 離紙多高（px），只影響影子 */
  lift?: number;
  /** 撞到紙的那一下壓扁多少，0～1 */
  squash?: number;
  alpha?: number;
  /** 公式裡的那一項亮著 */
  lit?: boolean;
}

/** 一顆木頭印章，側面。name 是刻的字，一到四個 */
export function drawStamp(p: Plot, name: string, pose: StampPose): void {
  const { g } = p;
  const { at: [x, y], scale: s, tilt = 0, lift = 0, squash = 0, alpha = 1 } = pose;
  const wide = 64 + Math.max(name.length - 1, 0) * 16;
  g.save();
  g.globalAlpha *= alpha;
  if (pose.lit) {
    g.fillStyle = YELLOW;
    g.beginPath();
    g.roundRect(x - (wide / 2 + 9) * s, y - 56 * s, (wide + 18) * s, 62 * s, 8);
    g.fill();
  }
  // 影子留在紙上，章抬越高就越散
  g.fillStyle = `rgb(31 58 110 / ${0.2 / (1 + lift / 60)})`;
  g.beginPath();
  g.ellipse(x + lift * 0.12, y + 2, (wide / 2 + 5 + lift * 0.12) * s, (7 + lift * 0.05) * s, 0, 0, 7);
  g.fill();

  g.translate(x, y - lift);
  g.rotate(tilt);
  g.scale(s * (1 + squash * 0.12), s * (1 - squash * 0.2));
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 2.6;
  const h = wide / 2;
  // 握把：上面圓、中間細，漆成黃色（可以抓）
  g.fillStyle = YELLOW;
  g.beginPath();
  g.moveTo(-15, -46);
  g.bezierCurveTo(-7, -56, -9, -62, -15, -70);
  g.bezierCurveTo(-24, -84, -12, -99, 0, -99);
  g.bezierCurveTo(12, -99, 24, -84, 15, -70);
  g.bezierCurveTo(9, -62, 7, -56, 15, -46);
  g.closePath();
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgb(255 255 255 / 0.85)';
  g.lineWidth = 3.4;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(-1, -84, 9.5, 3.5, 4.5);
  g.stroke();
  // 章身
  g.strokeStyle = g.fillStyle = INK;
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(-h, -46, wide, 37, 4);
  g.fill();
  g.stroke();
  // 橡皮：比章身窄一點
  g.fillStyle = '#5d79ad';
  g.fillRect(-h + 4, -8, wide - 8, 8);
  g.fillStyle = PAPER;
  g.font = `${name.length > 2 ? 24 : 31}px ${HAND}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 0, -27);
  g.restore();
}

/** 蓋在紙上的方印。size 是邊長；wide 給黏在一起的那種 */
export function drawSeal(p: Plot, name: string, [x, y]: Pt, size: number, o: { pen?: PenName; alpha?: number; tilt?: number; held?: boolean; grab?: boolean; part?: string } = {}): void {
  const { g } = p;
  const { pen = 'ink', alpha = 1, tilt = 0 } = o;
  const color = pen === 'red' ? PENS.red.textColor! : PENS[pen].color;
  const w = sealWidth(name, size);
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(tilt);
  if (o.grab) {
    // 黃底從印的右下露出來：可以抓
    g.fillStyle = YELLOW;
    g.beginPath();
    g.roundRect(-w / 2 - (o.held ? 5 : -1), -size / 2 - (o.held ? 5 : -1), w + (o.held ? 10 : 4), size + (o.held ? 10 : 4), 6);
    g.fill();
  }
  g.fillStyle = PAPER;
  g.strokeStyle = color;
  g.lineWidth = size * 0.065;
  g.beginPath();
  g.roundRect(-w / 2, -size / 2, w, size, size * 0.12);
  g.fill();
  g.stroke();
  g.lineWidth = 1;
  g.beginPath();
  g.roundRect(-w / 2 + size * 0.09, -size / 2 + size * 0.09, w - size * 0.18, size * 0.82, size * 0.06);
  g.stroke();
  g.fillStyle = color;
  g.font = `${size * (name.length > 2 ? 0.46 : 0.62)}px ${HAND}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 0, size * 0.03);
  g.restore();
  if (o.part) p.hits.push({ part: o.part, points: [[x - w / 2, y - size / 2], [x + w / 2, y - size / 2], [x + w / 2, y + size / 2], [x - w / 2, y + size / 2]], area: true });
}
export const sealWidth = (name: string, size: number): number => size * (1 + (name.length - 1) * (name.length > 2 ? 0.42 : 0.58));
