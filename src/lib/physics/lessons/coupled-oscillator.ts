/**
 * 兩個一樣的擺，中間綁一條彈簧。
 *
 *   m·ẍ₁ = −k·x₁ − kc·(x₁ − x₂)      擺的 k = m·g/L（小角度）
 *   m·ẍ₂ = −k·x₂ − kc·(x₂ − x₁)
 *
 * 系統是線性的，每一步都用轉一個角度算完，沒有積分誤差：
 * 兩顆都放開時，轉的是「一起走的份」q₁ 和「對著走的份」q₂；
 * 其中一顆被手抓著時，另一顆繞著被拉偏的平衡點轉。
 */
export interface Params {
  /** 每一顆自己的回復力，N/m */
  k: number;
  /** 中間那條彈簧，N/m */
  kc: number;
  /** 每一顆多重，kg */
  m: number;
}
export type Pair = [number, number];

/** 繩長 38 公分、錘重半公斤：每秒晃 0.81 下，畫面就是實際的速度 */
export const ROPE = 0.38;
export const MASS = 0.5;
export const pendulums = (kc: number): Params => ({ k: (MASS * 9.8) / ROPE, kc, m: MASS });

/** 兩種推法各自的快慢（rad/s）。一起走的時候彈簧從頭到尾沒被拉長，所以 ω₁ 裡面沒有 kc */
export const omegas = ({ k, kc, m }: Params): Pair => [Math.sqrt(k / m), Math.sqrt((k + 2 * kc) / m)];

/** 只推一顆的時候，力氣完全交到另一顆要幾秒：π/Δω。來回一趟是兩倍；沒綁彈簧就是無限久 */
export const handover = (p: Params): number => {
  const [w1, w2] = omegas(p);
  return Math.PI / (w2 - w1);
};

/** 換一個角度看同一個狀態。45 度剛好就是（一起走的份, 對著走的份） */
export const turned = ([a, b]: Pair, angle: number): Pair => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [a * c + b * s, b * c - a * s];
};

export class Coupled {
  x: Pair = [0, 0];
  v: Pair = [0, 0];
  /** 被手或夾子抓住的不會自己動 */
  held: [boolean, boolean] = [false, false];

  constructor(public p: Params) {}

  step(dt: number) {
    const { x, v, held, p } = this;
    if (held[0] && held[1]) return;
    if (held[0] || held[1]) {
      const free = held[0] ? 1 : 0;
      const rest = (p.kc * x[1 - free]) / (p.k + p.kc);
      const [d, u] = spin(x[free] - rest, v[free], Math.sqrt((p.k + p.kc) / p.m), dt);
      x[free] = rest + d;
      v[free] = u;
      return;
    }
    const [w1, w2] = omegas(p);
    const [q1, u1] = spin((x[0] + x[1]) / 2, (v[0] + v[1]) / 2, w1, dt);
    const [q2, u2] = spin((x[0] - x[1]) / 2, (v[0] - v[1]) / 2, w2, dt);
    this.x = [q1 + q2, q1 - q2];
    this.v = [u1 + u2, u1 - u2];
  }

  /**
   * 紅的、藍的身上各有多少力氣（J）。中間彈簧裡的那一份不屬於誰，這裡一人一半，
   * 是約定，不是定律；兩個加起來永遠是總能量。
   */
  energy(): Pair {
    const { x, v, p } = this;
    const between = 0.25 * p.kc * (x[0] - x[1]) ** 2;
    return [0, 1].map((i) => 0.5 * p.m * v[i] ** 2 + 0.5 * p.k * x[i] ** 2 + between) as Pair;
  }

  /** 兩種推法各裝了多少力氣。不管怎麼晃，這兩個數字都不會變 */
  modeEnergy(): Pair {
    const { x, v, p } = this;
    const w = omegas(p);
    return [1, -1].map((sign, i) => {
      const q = (x[0] + sign * x[1]) * Math.SQRT1_2;
      const u = (v[0] + sign * v[1]) * Math.SQRT1_2;
      return 0.5 * p.m * (u * u + (w[i] * q) ** 2);
    }) as Pair;
  }

  /** 力氣在誰身上：0 全在紅的、1 全在藍的 */
  get share(): number {
    const [a, b] = this.energy();
    return a + b < 1e-12 ? 0.5 : b / (a + b);
  }
}

/** 簡諧運動走 dt：在相位圖上就是轉一個角度 */
function spin(x: number, v: number, w: number, dt: number): Pair {
  const c = Math.cos(w * dt);
  const s = Math.sin(w * dt);
  return [x * c + (v / w) * s, v * c - x * w * s];
}
