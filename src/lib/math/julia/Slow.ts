/** 沒有 WebGL 時用 CPU 畫：同樣的公式，畫得比較粗，停下來再慢慢補。火線不會走，其他都一樣 */
import { edgeFade, ember, measure, tint, type Mark } from './burn';
import type { Box, Frame, Painter } from './Furnace';

interface Layer {
  key: string;
  marks: Float32Array;
  w: number;
  h: number;
  scale: number;
  row: number;
  mood: string;
  picture: HTMLCanvasElement;
}

/** 動的時候、停下來之後，各畫幾成解析度 */
const ROUGH = 0.26;
const FINE = 0.8;
/** 一幀最多拿來算這麼久 */
const SLICE = 14;

export class Slow implements Painter {
  readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private rough: Layer[] = [];
  private fine: Layer[] = [];

  constructor(host: HTMLElement) {
    host.append(this.canvas);
  }

  get sharp(): boolean {
    return this.fine.length > 0 && this.fine.every((l, i) => l.key === this.rough[i].key && l.row >= l.h);
  }

  paint(frame: Frame): void {
    const { canvas, ctx } = this;
    if (canvas.width !== Math.round(frame.width) || canvas.height !== Math.round(frame.height)) {
      canvas.width = Math.round(frame.width);
      canvas.height = Math.round(frame.height);
    }
    const until = performance.now() + SLICE;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    frame.sheets.forEach((part, i) => {
      const { box } = part;
      const key = JSON.stringify([part.sheet, box.w, box.h]);
      const rough = (this.rough[i] ??= blank());
      const fine = (this.fine[i] ??= blank());
      const still = rough.key === key;
      if (!still) {
        start(rough, key, box, ROUGH);
        grow(rough, part.sheet, Infinity);
      } else {
        if (fine.key !== key) start(fine, key, box, FINE);
        if (fine.row < fine.h) grow(fine, part.sheet, until);
      }
      const show = fine.key === key && fine.row >= fine.h ? fine : rough;
      color(show, part, frame);
      ctx.drawImage(show.picture, box.x, box.y, box.w, box.h);
    });
  }

  destroy(): void {
    this.canvas.remove();
  }
}

const blank = (): Layer => ({ key: '', marks: new Float32Array(0), w: 0, h: 0, scale: 1, row: 0, mood: '', picture: document.createElement('canvas') });

function start(layer: Layer, key: string, box: Box, scale: number): void {
  const w = Math.max(2, Math.round(box.w * scale));
  const h = Math.max(2, Math.round(box.h * scale));
  if (w !== layer.w || h !== layer.h) {
    layer.marks = new Float32Array(w * h * 4);
    layer.picture.width = w;
    layer.picture.height = h;
  }
  Object.assign(layer, { key, w, h, scale, row: 0, mood: '' });
}

function grow(layer: Layer, sheet: Frame['sheets'][number]['sheet'], until: number): void {
  const pixel = sheet.high / layer.h;
  while (layer.row < layer.h && performance.now() < until) {
    const y = sheet.center.y - (layer.row + 0.5 - layer.h / 2) * pixel;
    for (let i = 0; i < layer.w; i++) layer.marks.set(measure(sheet.center.x + (i + 0.5 - layer.w / 2) * pixel, y, sheet, pixel), (layer.row * layer.w + i) * 4);
    layer.row++;
  }
}

function color(layer: Layer, { box, mood, sheet }: Frame['sheets'][number], { spark }: Frame): void {
  // 地圖只有火柴附近會亮，走得夠遠才重上一次色
  const key = JSON.stringify([mood.heat.toFixed(2), mood.ash.toFixed(2), sheet.c ? 0 : [Math.round(spark.x / 6), Math.round(spark.y / 6)]]);
  if (key === layer.mood) return;
  layer.mood = key;
  const ctx = layer.picture.getContext('2d')!;
  const image = ctx.createImageData(layer.w, layer.h);
  for (let j = 0; j < layer.h; j++) {
    for (let i = 0; i < layer.w; i++) {
      const at = (j * layer.w + i) * 4;
      const mark = layer.marks.subarray(at, at + 4) as unknown as Mark;
      if (!mark[1]) continue;
      const x = (i + 0.5) / layer.scale;
      const y = (j + 0.5) / layer.scale;
      const near = spark.glow * Math.exp(-((x + box.x - spark.x) ** 2 + (y + box.y - spark.y) ** 2) / 5200);
      const [r, g, b, a] = tint(mark, { heat: Math.max(mood.heat, near), ash: mood.ash * (1 - Math.min(near, 1)) }, ember(x + box.x, y + box.y, 3), box.h);
      if (a <= 0) continue;
      image.data[at] = (r / a) * 255;
      image.data[at + 1] = (g / a) * 255;
      image.data[at + 2] = (b / a) * 255;
      image.data[at + 3] = a * edgeFade(Math.min(x, y, box.w - x, box.h - y)) * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}
