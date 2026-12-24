/**
 * 底片：每隔半秒把整圈路上的燈光曝光成一列，位置在橫向、時間在縱向。
 * 圓環裡的紅色螺旋、攤平後的時空圖、頁面下方的試片、存成照片，都是同一卷底片。
 * 四個色版：R 煞車燈、G 一般車燈、B 自駕車、A 踩了那一腳的車。
 */
import { DRIVER, RING, RingCore } from './RingCore';

export class Film {
  readonly data: Uint8Array;
  /** 目前曝光到第幾列（一直往上數，取餘數才是存放位置） */
  row = 0;
  private acc: Float32Array;
  private exposed = 0;

  constructor(
    readonly width = 1024,
    readonly height = 640,
    readonly secondsPerRow = 0.5,
  ) {
    this.data = new Uint8Array(width * height * 4);
    this.acc = new Float32Array(width * 4);
  }

  /** 已經拍了幾列（含正在曝光的這一列走了幾成） */
  get cursor(): number {
    return this.row + this.exposed / this.secondsPerRow;
  }

  record(core: RingCore, dt: number): void {
    core.cars.forEach((car, i) => {
      const { length } = DRIVER;
      const back = car.x - length;
      if (car.lit) {
        this.expose(0, back, length, dt);
        this.expose(1, car.x - 1.2, 1.2, dt * 0.5);
      } else {
        this.expose(1, car.x - 2, 2, dt);
      }
      if (core.steady?.car === i) this.expose(2, back, length, dt);
      if (core.culprits.has(i)) this.expose(3, back + 0.6, length - 1.2, dt);
    });
    this.exposed += dt;
    if (this.exposed >= this.secondsPerRow - 1e-9) {
      this.develop();
      this.acc.fill(0);
      this.exposed = 0;
      this.row++;
    }
  }

  /** 把曝光中的這一列洗出來。畫面要跟著最新位置走，所以每一幀都會叫 */
  develop(): void {
    if (!this.exposed) return;
    const at = (this.row % this.height) * this.width * 4;
    const gain = 255 / this.exposed;
    for (let i = 0; i < this.acc.length; i++) this.data[at + i] = Math.min(255, this.acc[i] * gain);
  }

  /** 在一個色版上打一段光，兩端用涵蓋比例收邊，斜線才不會有鋸齒 */
  private expose(channel: number, from: number, length: number, amount: number): void {
    const { acc, width } = this;
    const k = width / RING;
    const a = (((from % RING) + RING) % RING) * k;
    const b = a + length * k;
    for (let i = Math.floor(a); i < b; i++) {
      const cover = Math.min(b, i + 1) - Math.max(a, i);
      acc[(i % width) * 4 + channel] += cover * amount;
    }
  }

  /** 最近這段時間的底片上，有沒有某個色版的東西 */
  has(channel: 0 | 1 | 2 | 3, seconds: number): boolean {
    const rows = Math.min(Math.round(seconds / this.secondsPerRow), this.height, this.row);
    for (let r = this.row - rows; r < this.row; r++) {
      const from = (r % this.height) * this.width * 4;
      for (let i = channel; i < this.width * 4; i += 4) if (this.data[from + i] > 60) return true;
    }
    return false;
  }

  /** 沖成一般圖片。第一列是最舊的，往下是時間 */
  print(seconds: number, end = this.cursor): ImageData {
    const rows = Math.min(Math.round(seconds / this.secondsPerRow), this.height, Math.floor(end));
    const { width, height, data } = this;
    const image = new ImageData(width, rows);
    const first = Math.floor(end) - rows;
    for (let y = 0; y < rows; y++) {
      const from = ((first + y) % height) * width * 4;
      for (let x = 0; x < width; x++) {
        const i = from + x * 4;
        const [r, g, b] = shade(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, data[i + 3] / 255);
        const o = (y * width + x) * 4;
        image.data[o] = r;
        image.data[o + 1] = g;
        image.data[o + 2] = b;
        image.data[o + 3] = 255;
      }
    }
    return image;
  }
}

/** 四個色版混成看得見的顏色。Lights.ts 的 shader 有同樣的一份 */
export const TINT = {
  brake: [1, 0.1, 0.055],
  lamp: [0.31, 0.265, 0.185],
  steady: [0.08, 0.86, 0.74],
  culprit: [1, 0.78, 0.1],
} as const;

function shade(brake: number, lamp: number, steady: number, culprit: number): [number, number, number] {
  const mix = (k: 0 | 1 | 2) => {
    const own = brake * TINT.brake[k] + lamp * TINT.lamp[k] + steady * TINT.steady[k];
    // 記號蓋在上面，不和紅色相加，不然會變成橘色
    return (own * (1 - culprit) + TINT.culprit[k] * culprit) * 255;
  };
  return [mix(0) + 9, mix(1) + 9, mix(2) + 10];
}
