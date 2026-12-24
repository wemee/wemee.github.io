/**
 * 用蠟筆在底片上押「哪裡會亮」。蠟只夠塗三分之一張，所以「塗到的地方接到幾成光」可以直接比。
 * 座標是 0～1（左到右、上到下），和底片實際多大無關。
 */
export const COLS = 120;
export const ROWS = 40;
/** 一枝蠟筆能塗的面積 */
export const WAX = 1 / 3;

export class Crayon {
  private readonly cells = new Uint8Array(COLS * ROWS);
  private painted = 0;

  /** 塗掉的面積，0～1 */
  get area() {
    return this.painted / this.cells.length;
  }
  /** 還剩多少蠟，1 是整枝 */
  get left() {
    return Math.max(0, 1 - this.area / WAX);
  }
  get empty() {
    return this.painted === 0;
  }

  /** 從 a 畫到 b。rx、ry 是筆頭半徑（各佔底片寬、高的比例）。蠟用完就畫不上去，回傳有沒有畫到新的地方 */
  stroke(ax: number, ay: number, bx: number, by: number, rx: number, ry: number): boolean {
    const before = this.painted;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax) / rx, Math.abs(by - ay) / ry) * 3));
    for (let i = 0; i <= steps; i++) {
      const x = ax + ((bx - ax) * i) / steps;
      const y = ay + ((by - ay) * i) / steps;
      for (let r = Math.max(0, Math.floor((y - ry) * ROWS)); r < Math.min(ROWS, (y + ry) * ROWS); r++) {
        for (let c = Math.max(0, Math.floor((x - rx) * COLS)); c < Math.min(COLS, (x + rx) * COLS); c++) {
          if (((c + 0.5) / COLS - x) ** 2 / rx ** 2 + ((r + 0.5) / ROWS - y) ** 2 / ry ** 2 > 1) continue;
          if (this.left <= 0) return this.painted > before;
          const cell = r * COLS + c;
          this.painted += 1 - this.cells[cell];
          this.cells[cell] = 1;
        }
      }
    }
    return this.painted > before;
  }

  has(x: number, y: number): boolean {
    const c = Math.floor(x * COLS);
    const r = Math.floor(y * ROWS);
    return c >= 0 && c < COLS && r >= 0 && r < ROWS && this.cells[r * COLS + c] === 1;
  }

  /** 從左到右塗了幾塊。直的三分之一以上有塗才算 */
  bands(): number {
    let n = 0;
    let inside = false;
    for (let c = 0; c < COLS; c++) {
      let tall = 0;
      for (let r = 0; r < ROWS; r++) tall += this.cells[r * COLS + c];
      const now = tall > ROWS / 3;
      if (now && !inside) n++;
      inside = now;
    }
    return n;
  }

  clear() {
    this.cells.fill(0);
    this.painted = 0;
  }
}

/** 用同樣多的蠟，最多可以接到幾成的光：把最亮的地方塗滿 */
export function best(chance: Float64Array, area: number): number {
  const sorted = Float64Array.from(chance).sort().reverse();
  let sum = 0;
  for (let i = 0; i < sorted.length * area; i++) sum += sorted[i];
  return sum;
}

/** 押得多準：0 是閉著眼睛塗、1 是這點蠟能做到的最好；比亂塗還差是負的 */
export function skill(hit: number, area: number, chance: Float64Array): number {
  const top = best(chance, area);
  return top - area < 1e-6 ? 0 : (hit - area) / (top - area);
}
