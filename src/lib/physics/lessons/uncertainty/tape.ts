/** 剪接台上的那一小段磁帶。只拿 2D context 畫。 */
import { envelope, type Cut } from './packet';

type G = CanvasRenderingContext2D;

/** 剪接台從左到右是幾毫秒 */
export const WINDOW = 300;

export interface TapeView {
  cut: Cut;
  ms: number;
  hz: number;
  /** 正在放：0～1 */
  lit: number;
}

/** 斜剪的刀口往右倒；直剪是直的 */
const lean = (cut: Cut, h: number) => (cut === 'square' ? 0 : h * 0.36);

export function drawTape(g: G, w: number, h: number, { cut, ms, hz, lit }: TapeView) {
  const mid = w / 2;
  const px = w / WINDOW;
  const half = (ms / 2) * px;
  const slant = lean(cut, h);
  g.clearRect(0, 0, w, h);

  // 沒有聲音的地方接上白色的引帶
  g.fillStyle = '#efe9d8';
  g.fillRect(0, 0, w, h);
  // 引帶上印著尺：一小格 10 毫秒，一大格 50 毫秒
  g.fillStyle = 'rgb(38 37 31 / .5)';
  for (let t = 10; t < WINDOW / 2; t += 10) {
    const tall = t % 50 ? 6 : 13;
    for (const x of [mid - t * px, mid + t * px]) g.fillRect(x - 0.75, h - 3 - tall, 1.5, tall);
  }
  g.fillStyle = 'rgb(255 255 255 / .7)';
  g.fillRect(0, 0, w, 2);
  g.fillStyle = 'rgb(0 0 0 / .16)';
  g.fillRect(0, h - 3, w, 3);

  // 留下的那幾段：剪成兩段的話中間也換成引帶
  const pieces: [number, number][] = cut === 'double' ? [[-half, -half * 0.44], [half * 0.44, half]] : [[-half, half]];
  for (const [a, b] of pieces) {
    g.save();
    g.beginPath();
    g.moveTo(mid + a + slant / 2, 0);
    g.lineTo(mid + b + slant / 2, 0);
    g.lineTo(mid + b - slant / 2, h);
    g.lineTo(mid + a - slant / 2, h);
    g.closePath();
    g.clip();
    const brown = g.createLinearGradient(0, 0, 0, h);
    brown.addColorStop(0, '#7b4a2c');
    brown.addColorStop(0.1, '#532f1c');
    brown.addColorStop(0.92, '#41230f');
    brown.addColorStop(1, '#241206');
    g.fillStyle = brown;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = `rgb(255 ${214 + 30 * lit} ${150 + 80 * lit} / ${0.86 + 0.14 * lit})`;
    g.lineWidth = Math.min(1.9, Math.max(0.9, (px * 1000) / hz / 2.4));
    g.lineJoin = 'round';
    g.beginPath();
    const from = Math.max(0, mid + a - slant);
    const to = Math.min(w, mid + b + slant);
    for (let x = from; x <= to; x += 0.4) {
      const t = (x - mid) / px;
      g.lineTo(x, h / 2 - envelope(cut, t / ms) * Math.sin((2 * Math.PI * hz * t) / 1000) * h * 0.36);
    }
    g.stroke();
    g.restore();
    // 接縫上的膠帶
    g.fillStyle = 'rgb(255 255 255 / .3)';
    for (const x of [a, b]) {
      g.beginPath();
      g.moveTo(mid + x + slant / 2 - 1, 0);
      g.lineTo(mid + x + slant / 2 + 1, 0);
      g.lineTo(mid + x - slant / 2 + 1, h);
      g.lineTo(mid + x - slant / 2 - 1, h);
      g.fill();
    }
  }
}
