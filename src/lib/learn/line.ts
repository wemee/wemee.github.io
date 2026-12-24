/**
 * 穿過五個地方的那條線：理想弦的一維波動方程式。
 *
 * 波動方程式的解永遠是「一個往右走的形狀＋一個往左走的形狀」（達朗貝爾），所以不用差分去近似，
 * 直接存兩條陣列，每一步各挪一格就是精確解：不會散開，也不會憑空多出或少掉能量。
 * 左端釘死（反射回來會上下顛倒），右端接著迷宮：波走到那裡就整個流出去，不反射。
 *
 *   line.hold(0.2, 0.8);  line.drop();      // 在兩成的地方拉開八成，放手
 *   line.advance(dt);  line.at(0.5);        // 正中間現在偏了多少（-1～1 是拉到底）
 *   line.poured                             // 流進迷宮的能量，用掉要自己扣
 */

/** 線切成幾格 */
export const CELLS = 480;

/** 被手指捏起來的形狀：中間圓圓的，兩邊很快就趴回地上 */
const pinch = (x: number) => 1 / Math.cosh(x);

export class Line {
  /** 從頭走到尾要幾秒。越緊越快 */
  crossing: number;
  /** 手指捏起來的寬度，佔全長的比例 */
  width: number;
  /** 流到右端外面去的能量 */
  poured = 0;

  private right = new Float64Array(CELLS + 1);
  private left = new Float64Array(CELLS + 1);
  private shape = new Float64Array(CELLS + 1);
  private pull = 0;
  /** 這一格走到幾成了，讓高更新率的螢幕看起來也是連續的 */
  private part = 0;

  constructor({ crossing = 2.4, width = 0.035 } = {}) {
    this.crossing = crossing;
    this.width = width;
  }

  /** 捏著 at（0～1）這一點，拉開 pull（-1～1）。拉的同時，路過的波照樣從手底下穿過去 */
  hold(at: number, pull: number): void {
    const middle = at * CELLS;
    const wide = this.width * CELLS;
    for (let i = 0; i <= CELLS; i++) {
      // 兩端是綁住的，靠近時要收到零
      const tied = Math.min(1, i / (wide * 1.2), (CELLS - i) / (wide * 1.2));
      this.shape[i] = pinch((i - middle) / wide) * tied * tied * (3 - 2 * tied);
    }
    this.pull = pull;
  }

  get held(): number {
    return this.pull;
  }

  /** 放手：形狀對半分，一半往右、一半往左 */
  drop(): void {
    for (let i = 0; i <= CELLS; i++) {
      const half = (this.shape[i] * this.pull) / 2;
      this.right[i] += half;
      this.left[i] += half;
    }
    this.pull = 0;
  }

  pluck(at: number, pull: number): void {
    this.hold(at, pull);
    this.drop();
  }

  advance(dt: number): void {
    this.part += (dt / this.crossing) * CELLS;
    for (; this.part >= 1; this.part--) this.step();
  }

  private step(): void {
    const { right, left } = this;
    this.poured += (right[CELLS] - right[CELLS - 1]) ** 2;
    left.copyWithin(0, 1);
    left[CELLS] = 0;
    right.copyWithin(1, 0);
    right[0] = -left[0];
  }

  /** 線在 s（0～1）偏了多少 */
  at(s: number): number {
    const x = Math.min(Math.max(s, 0), 1) * CELLS;
    const back = x - this.part;
    // 走不到一格的那一小段，往右的波還在釘子另一邊：它就是往左的波翻過來
    const right = back < 0 ? -read(this.left, -back) : read(this.right, back);
    return right + read(this.left, x + this.part) + read(this.shape, x) * this.pull;
  }

  /** 還在線上跑的能量（手上捏著的不算） */
  energy(): number {
    let sum = 0;
    for (let i = 1; i <= CELLS; i++) sum += (this.right[i] - this.right[i - 1]) ** 2 + (this.left[i] - this.left[i - 1]) ** 2;
    return sum;
  }

  /** 線上幾乎沒有東西在跑 */
  get still(): boolean {
    return this.pull === 0 && this.energy() < 1e-7;
  }

  calm(): void {
    this.right.fill(0);
    this.left.fill(0);
    this.pull = 0;
  }
}

function read(a: Float64Array, x: number): number {
  if (x < 0 || x > CELLS) return 0;
  const i = Math.floor(x);
  return i >= CELLS ? a[CELLS] : a[i] + (a[i + 1] - a[i]) * (x - i);
}

/** 拉到底放一次手的能量，拿來把水量換成「幾成」 */
export function fullPull(width: number, at = 0.5): number {
  const line = new Line({ width });
  line.pluck(at, 1);
  return line.energy();
}
