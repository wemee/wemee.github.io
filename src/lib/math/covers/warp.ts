/**
 * 線性代數的封面：整本作業簿掛在兩枝箭頭上，拉哪一枝，簿子就跟著歪。
 * 單位：簿子的寬 ＝ 1，高 ＝ 4/3，左下角是原點。這個檔案只算和畫，互動在 warpMount.ts。
 */
import { HAND, PENS, type Pt } from '../paper/pen';
import type { Plot, View } from '../paper/plot';
import { FACE } from '../figures/face';

export const TALL = 4 / 3;
export const det = (i: Pt, j: Pt) => i[0] * j[1] - i[1] * j[0];

export type State = 'rest' | 'flat' | 'flipped' | 'bigger' | 'smaller' | 'same';
/** 手很難剛好停在面積 1 或 0，差一點點就吸過去。n 是正在拉哪一枝 */
export function snapArea(n: 0 | 1, at: Pt, other: Pt): Pt {
  const [i, j] = n ? [other, at] : [at, other];
  // 面積對這一枝箭頭是一次式，g 是它增加最快的方向
  const g: Pt = n ? [-i[1], i[0]] : [j[1], -j[0]];
  const len = Math.hypot(...g);
  for (const target of [1, 0]) {
    const gap = (target - det(i, j)) / len;
    if (Math.abs(gap) < 0.024) return [at[0] + (g[0] / len) * gap, at[1] + (g[1] / len) * gap];
  }
  return at;
}

/**
 * 簿子不能壓到旁邊的字：桌機是左邊那條紅線，手機是上面的問句，也就是 view 的左緣和上緣。
 * 四個角是 0、i、TALL·j、i＋TALL·j，扣掉另一枝伸出去的，就是這一枝還能走多遠。右邊和下面是空的，不擋。
 */
export function keepIn(n: 0 | 1, at: Pt, other: Pt, room: View): Pt {
  const [mine, its] = n ? [TALL, 1] : [1, TALL];
  return [
    Math.max(at[0], (room.x[0] - Math.min(other[0] * its, 0)) / mine),
    Math.min(at[1], (room.y[1] - Math.max(other[1] * its, 0)) / mine),
  ];
}

/** 面積怎麼了。說「一樣」和「0」的時候，旁邊顯示的數字也要真的是 1 和 0 */
export function stateOf(i: Pt, j: Pt): State {
  const d = det(i, j);
  if (Math.hypot(i[0] - 1, i[1], j[0], j[1] - 1) < 0.06) return 'rest';
  if (Math.abs(d) < 0.005) return 'flat';
  if (d < 0) return 'flipped';
  return Math.abs(d - 1) < 0.005 ? 'same' : d > 1 ? 'bigger' : 'smaller';
}

/** 一個會回彈的點（欠阻尼彈簧），橡皮的感覺全在這裡 */
export interface Tip {
  at: Pt;
  v: Pt;
}
export function springStep(tip: Tip, home: Pt, dt: number, stiff = 210, damp = 5.2): void {
  const next = [0, 1].map((n) => {
    const v = tip.v[n] + (stiff * (home[n] - tip.at[n]) - damp * tip.v[n]) * dt;
    return [tip.at[n] + v * dt, v];
  });
  tip.at = [next[0][0], next[1][0]];
  tip.v = [next[0][1], next[1][1]];
}

export interface BookLook {
  ink: string;
  stock: string;
  name: string;
  print?: string;
}

export function drawBook(p: Plot, i: Pt, j: Pt, look: BookLook): void {
  const { g } = p;
  const { ink, stock } = look;
  const print = look.print ?? "'Huninn', 'PingFang TC', sans-serif";
  const m = ([x, y]: Pt): Pt => [i[0] * x + j[0] * y, i[1] * x + j[1] * y];
  const u = p.ux;
  const quad = (x: number, y: number, w: number, h: number) => {
    g.beginPath();
    for (const v of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as Pt[]) g.lineTo(...p.px(m(v)));
    g.closePath();
  };
  /** 字也跟著矩陣走。size 是簿子的單位 */
  const type = (s: string, x: number, y: number, size: number, o: { color?: string; align?: CanvasTextAlign; font?: string; bold?: number } = {}) => {
    g.save();
    g.transform(i[0] * u, -i[1] * u, j[0] * u, -j[1] * u, p.ox, p.oy);
    g.translate(x, y);
    // 字用 100px 排再縮小：直接用 0.1px 的字級，瀏覽器會自己改大
    g.scale(size / 100, -size / 100);
    g.font = `100px ${o.font ?? print}`;
    g.textAlign = o.align ?? 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = g.strokeStyle = o.color ?? stock;
    if (o.bold) {
      g.lineWidth = o.bold;
      g.lineJoin = 'round';
      g.strokeText(s, 0, 0);
    }
    g.fillText(s, 0, 0);
    g.restore();
  };

  // 影子固定往右下，簿子歪了影子不跟著轉
  g.save();
  g.translate(10, 14);
  g.fillStyle = 'rgb(20 36 70 / 0.16)';
  quad(0, 0, 1, TALL);
  g.fill();
  g.restore();

  g.fillStyle = ink;
  quad(0, 0, 1, TALL);
  g.fill();
  g.strokeStyle = stock;
  g.lineWidth = 2;
  quad(0.035, 0.035, 0.93, TALL - 0.07);
  g.stroke();

  if (det(i, j) < 0) {
    // 翻到背面了。先左右反過來寫，被翻面的矩陣再反一次，讀起來就是正的。
    // 直著寫：翻過去的簿子常常很窄，直的才讀得出來
    const back = (s: string, y: number, size: number, bold = 0) => {
      g.save();
      g.transform(i[0] * u, -i[1] * u, j[0] * u, -j[1] * u, p.ox, p.oy);
      g.translate(0.5, y);
      g.scale(-size / 100, -size / 100);
      g.font = `100px ${print}`;
      g.textAlign = 'center';
      g.fillStyle = g.strokeStyle = stock;
      g.lineWidth = bold;
      g.lineJoin = 'round';
      if (bold) g.strokeText(s, 0, 0);
      g.fillText(s, 0, 0);
      g.restore();
    };
    back('封', 0.75, 0.52, 2.6);
    back('底', 0.21, 0.52, 2.6);
    return;
  }

  type('線性代數', 0.5, 1.085, 0.215, { align: 'center', bold: 3.5 });
  type('作業簿', 0.93, 0.965, 0.075, { align: 'right' });

  // 中間貼一張方格紙，上面有塗鴉
  const [bx, by, bw, bh] = [0.09, 0.27, 0.82, 0.65];
  g.fillStyle = '#fbfcfe';
  quad(bx, by, bw, bh);
  g.fill();
  g.save();
  quad(bx, by, bw, bh);
  g.clip();
  g.strokeStyle = '#b9cde8';
  g.lineWidth = 1;
  g.beginPath();
  for (let k = 1; k < 10; k++) {
    g.moveTo(...p.px(m([bx + k * 0.082, by])));
    g.lineTo(...p.px(m([bx + k * 0.082, by + bh])));
    g.moveTo(...p.px(m([bx, by + k * 0.082])));
    g.lineTo(...p.px(m([bx + bw, by + k * 0.082])));
  }
  g.stroke();
  g.restore();
  const s = 0.262;
  FACE.forEach((f, n) => {
    const pts = f.points.map(([x, y]) => m([0.49 + x * s, 0.585 + y * s]));
    if (!f.fill) return p.curve(pts, { width: Math.max(u * 0.0105, 2.2), seed: 40 + n });
    g.fillStyle = PENS.ink.color;
    g.beginPath();
    pts.forEach((v) => g.lineTo(...p.px(v)));
    g.fill();
  });

  // 姓名條
  g.fillStyle = stock;
  quad(0.09, 0.085, 0.82, 0.135);
  g.fill();
  type('姓名', 0.12, 0.125, 0.06, { color: ink });
  g.strokeStyle = ink;
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(...p.px(m([0.27, 0.112])));
  g.lineTo(...p.px(m([0.87, 0.112])));
  g.stroke();
  if (look.name) type(look.name, 0.29, 0.13, Math.min(0.082, 0.55 / look.name.length), { color: PENS.ink.color, font: HAND });
}
