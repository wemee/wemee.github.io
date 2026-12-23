/**
 * 第 2 課「鏈式法則」第一幕的數學：三顆咬在一起的齒輪，而且可以是歪的。
 *
 * 圓齒輪的倍率固定不變，只能說明一次函數。把中間那顆捏成三瓣，旁邊兩顆照著它重算形狀，
 * 還是可以一路咬著轉（非圓齒輪，工廠裡真的有），倍率就變成「這一刻的倍率」——也就是導數：
 *   dy/dx ＝ 咬合點離第一顆軸心多遠 ÷ 離第二顆多遠
 *
 * 角度：x 是第一顆轉了多少（順時針），y 第二顆（逆時針），z 第三顆（順時針），都是弧度。
 * 長度：第二顆的平均半徑是 1。
 */
export const TAU = 2 * Math.PI;
/** 平均倍率：第一顆轉 1 圈，第二顆 2 圈，第三顆 6 圈 */
export const AVERAGE = [2, 3] as const;
export const LOBES = 3;
export const TEETH = [48, 24, 8] as const;
export const BEND_MAX = 0.2;

/** 第二顆在自己身上角度 a 那個方向的半徑；bend 是捏得多歪 */
export const rho = (a: number, bend: number): number => 1 + bend * Math.cos(LOBES * a);

const N = 480;
/** 一瓣佔第二顆的幾弧度。過了一瓣，所有東西都重複 */
const LOBE = TAU / LOBES;

/** 兩顆的軸要離多遠，才會剛好轉完整圈又對上：第二顆轉一瓣，旁邊那顆要轉 turn 弧度 */
export function distance(bend: number, turn: number): number {
  const swept = (d: number) => {
    let s = 0;
    for (let i = 0; i < N; i++) {
      const r = rho((i / N) * LOBE, bend);
      s += r / (d - r);
    }
    return (s / N) * LOBE;
  };
  let [a, b] = [1 + bend + 1e-6, 12];
  for (let i = 0; i < 60; i++) {
    const mid = (a + b) / 2;
    if (swept(mid) > turn) a = mid;
    else b = mid;
  }
  return (a + b) / 2;
}

export interface Moment {
  x: number;
  y: number;
  z: number;
  /** dy/dx、dz/dy */
  fy: number;
  gz: number;
  /** 咬合點把軸心連線切成的四段：第一顆、第二顆｜第二顆、第三顆 */
  r: readonly [number, number, number, number];
}

export type Outline = readonly (readonly [number, number])[];

export class Train {
  /** 第一、二顆的軸距；第二、三顆的軸距 */
  readonly d: readonly [number, number];
  /** 三顆的輪廓，各自的軸心在原點、還沒轉的樣子 */
  readonly outline: readonly [Outline, Outline, Outline];
  private readonly xs = new Float64Array(N + 1);
  private readonly zs = new Float64Array(N + 1);

  /** a、b：從第二顆看出去，第一顆、第三顆在哪個方向（弧度，逆時針） */
  constructor(readonly bend: number, readonly a: number, readonly b: number, private readonly teeth: readonly number[] = TEETH) {
    this.d = [distance(bend, LOBE / AVERAGE[0]), distance(bend, LOBE * AVERAGE[1])];
    const dx = (y: number) => rho(a - y, bend) / (this.d[0] - rho(a - y, bend));
    const dz = (y: number) => rho(b - y, bend) / (this.d[1] - rho(b - y, bend));
    // 辛普森法累加
    const h = LOBE / N;
    for (let i = 0; i < N; i++) {
      const y = i * h;
      this.xs[i + 1] = this.xs[i] + (h / 6) * (dx(y) + 4 * dx(y + h / 2) + dx(y + h));
      this.zs[i + 1] = this.zs[i] + (h / 6) * (dz(y) + 4 * dz(y + h / 2) + dz(y + h));
    }
    this.outline = this.cut();
  }

  private read(table: Float64Array, y: number): number {
    const laps = Math.floor(y / LOBE);
    const at = (y / LOBE - laps) * N;
    const i = Math.min(Math.floor(at), N - 1);
    return laps * table[N] + table[i] + (table[i + 1] - table[i]) * (at - i);
  }
  private invert(table: Float64Array, v: number): number {
    const laps = Math.floor(v / table[N]);
    const rest = v - laps * table[N];
    let [lo, hi] = [0, N];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (table[mid] <= rest) lo = mid;
      else hi = mid;
    }
    return (laps + (lo + (rest - table[lo]) / (table[lo + 1] - table[lo])) / N) * LOBE;
  }

  xOf = (y: number): number => this.read(this.xs, y);
  zOf = (y: number): number => this.read(this.zs, y);
  yOfX = (x: number): number => this.invert(this.xs, x);
  yOfZ = (z: number): number => this.invert(this.zs, z);

  at(y: number): Moment {
    const p = rho(this.a - y, this.bend);
    const q = rho(this.b - y, this.bend);
    const r = [this.d[0] - p, p, q, this.d[1] - q] as const;
    return { x: this.xOf(y), y, z: this.zOf(y), fy: r[0] / r[1], gz: r[2] / r[3], r };
  }

  /**
   * 切齒。齒沿著「滾過的長度」等距排，三顆滾過的長度一樣，所以齒距一樣；
   * 第二顆凸的地方，旁邊那顆就凹，齒才會剛好塞進齒縫。
   */
  private cut(): [Outline, Outline, Outline] {
    const { bend, a, b, d, teeth } = this;
    // 第二顆從角度 0 開始的弧長，換算成第幾齒
    const M = 720;
    const arc = new Float64Array(M + 1);
    for (let i = 0; i < M; i++) {
      const t = ((i + 0.5) / M) * LOBE;
      arc[i + 1] = arc[i] + Math.hypot(rho(t, bend), LOBES * bend * Math.sin(LOBES * t)) * (LOBE / M);
    }
    const each = teeth[1] / LOBES;
    const phase = (t: number) => {
      const laps = Math.floor(t / LOBE);
      const at = (t / LOBE - laps) * M;
      const i = Math.min(Math.floor(at), M - 1);
      return (laps + (arc[i] + (arc[i + 1] - arc[i]) * (at - i)) / arc[M]) * each;
    };
    const height = 2.04 / teeth[1];
    const tooth = (t: number) => Math.max(-1, Math.min(1, 1.75 * Math.cos(t * TAU)));

    const trace = (count: number, span: number, spot: (y: number) => { t: number; r: number; tooth: number }): Outline => {
      const n = count * 12;
      const pitch = Array.from({ length: n }, (_, i) => {
        const { t, r } = spot((i / n) * span);
        return [Math.cos(t) * r, Math.sin(t) * r] as const;
      });
      const out = pitch.map(([px, py], i): [number, number] => {
        const [ax, ay] = pitch[(i + n - 1) % n];
        const [bx, by] = pitch[(i + 1) % n];
        const len = Math.hypot(bx - ax, by - ay);
        let [nx, ny] = [(by - ay) / len, -(bx - ax) / len];
        if (nx * px + ny * py < 0) [nx, ny] = [-nx, -ny];
        const k = height * spot((i / n) * span).tooth;
        return [px + nx * k, py + ny * k];
      });
      return [...out, out[0]];
    };
    return [
      trace(teeth[0], TAU * AVERAGE[0], (y) => ({ t: a + Math.PI + this.xOf(y), r: d[0] - rho(a - y, bend), tooth: -tooth(phase(a - y)) })),
      trace(teeth[1], TAU, (y) => ({ t: y, r: rho(y, bend), tooth: tooth(phase(y)) })),
      trace(teeth[2], LOBE, (y) => ({ t: b + Math.PI + this.zOf(y), r: d[1] - rho(b - y, bend), tooth: -tooth(phase(b - y)) })),
    ];
  }
}
