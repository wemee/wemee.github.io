/** 沒有 WebGL2 時的簡單畫法：同樣的顏色、同樣的光尾，沒有星表、光暈和透鏡 */
import type { Night } from './Night';
import type { Frame } from './Renderer';
import { toScreen } from './ink';
import { css, spectrum } from './spectrum';

export class PlainPainter {
  private night?: Night;
  private readonly g: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  resize(): void {}

  load(night: Night): void {
    this.night = night;
  }

  draw({ camera, head, trail, lens, light }: Frame): void {
    const { g, canvas, night } = this;
    if (!night) return;
    const dpr = canvas.width / (canvas.clientWidth || 1);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#04080c';
    g.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    g.globalCompositeOperation = 'lighter';
    const colors = spectrum(night.copies);
    const step = night.copies > 2 ? Math.max(5, trail / 60) : Math.max(1.5, trail / 400);
    for (let u = 0; u < night.copies; u++) {
      g.strokeStyle = g.fillStyle = css(colors[u]);
      for (let i = 0; i < night.count; i++) {
        let [x, y] = toScreen(camera, night.at(u, i, head));
        g.globalAlpha = light * (night.copies > 2 ? 0.4 : 1);
        g.beginPath();
        g.arc(x, y, night.copies > 2 ? 1.6 : 4, 0, Math.PI * 2);
        g.fill();
        for (let age = step; age < trail; age += step) {
          const [nx, ny] = toScreen(camera, night.at(u, i, head - age));
          g.globalAlpha = light * (night.copies > 2 ? 0.2 : 0.7) * (1 - age / trail) ** 2;
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(nx, ny);
          g.stroke();
          [x, y] = [nx, ny];
        }
      }
    }
    if (lens[2] < 1) return;
    g.globalAlpha = 1;
    g.strokeStyle = '#f3ead8';
    g.beginPath();
    g.arc(lens[0], lens[1], lens[2], 0, Math.PI * 2);
    g.stroke();
  }
}
