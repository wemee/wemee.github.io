/**
 * 數學：作業簿的封面。封面上那張臉的嘴巴就是線，算式是現場拿嘴巴那一段去湊的拋物線。
 * 手機上線是直的，臉跟著躺下來，變成一個 :)
 */
import { mood } from '@/lib/math/covers/faceCurves';
import { createSpring, damp } from '@/lib/kit/juice';
import { box, layer, trace, type Corner, type Moment, type Room } from './corner';

export const GREEN = '#17694a';
const DEEP = '#0f5138';
const CREAM = '#f5f1e4';
const BLUE = '#1f3a6e';
const PRINT = "'Huninn', 'Shell Round', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
/** 嘴巴的半寬、嘴角離臉中心多低，單位和 faceCurves 一樣：頭的半徑是 4 */
const MOUTH = 1.95;
const LOW = 2.1;
/** 手機上「數學›」那塊招牌的右緣，px */
const SIGN = 128;

/** 嘴巴那一段最像哪條拋物線：y = a x² + bx + c 的最小平方解，x 對稱取樣所以三項各自獨立 */
export function smile(f: (x: number) => number, half = MOUTH, n = 12): { a: number; b: number; c: number } {
  let s0 = 0, s2 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
  for (let i = -n; i <= n; i++) {
    const x = (i / n) * half;
    const y = f(x);
    s0++;
    s2 += x * x;
    s4 += x ** 4;
    y0 += y;
    y1 += y * x;
    y2 += y * x * x;
  }
  const a = (s0 * y2 - s2 * y0) / (s0 * s4 - s2 * s2);
  return { a, b: y1 / s2, c: (y0 - a * s2) / s0 };
}

/** 姓名貼貼在哪、字寫在哪。房間窄的時候（1024 寬的平板）紙貼開一點、兩欄靠攏一點，算式才寫得下 */
export function slip(w: number) {
  const inset = Math.min(16, Math.max(8, (w - 168) / 4));
  const x = 15 + inset;
  return { x, w: w - x - inset, name: x + 4 + inset * 0.375, value: x + 36 + inset, right: w - inset - 8 };
}

const signed = (v: number) => `${v <= -0.005 ? '−' : ''}${Math.abs(v).toFixed(2)}`;

export default function math(): Corner {
  let back: ReturnType<typeof layer> | null = null;
  let label: ReturnType<typeof layer> | null = null;
  /** 臉和頭髮各用一根彈簧追著線跑，頭髮慢半拍 */
  const head = createSpring({ hz: 6, damping: 0.5 });
  const hair = createSpring({ hz: 3, damping: 0.18 });
  let look = 0;
  let blink = 2;
  let a = 0;
  /** 姓名貼上那兩行字多大 */
  let size = 17;

  return {
    fit(room: Room) {
      back = layer(room, (g) => {
        const { w, h, tall } = room;
        g.fillStyle = GREEN;
        g.fillRect(0, 0, w, h);
        // 布面膠帶的書背，兩根釘書針
        const spine = tall ? 12 : 17;
        g.fillStyle = DEEP;
        g.fillRect(0, 0, spine, h);
        g.fillStyle = 'rgb(255 255 255 / .07)';
        g.fillRect(spine, 0, 1.5, h);
        for (const y of tall ? [h * 0.26, h * 0.66] : [h * 0.19, h * 0.77]) {
          box(g, spine / 2 - 1.8, y, 3.6, tall ? 22 : 38, 1.8, '#c9ccc4');
          g.fillStyle = '#ffffffb0';
          g.fillRect(spine / 2 - 1.2, y + 2, 1.1, tall ? 17 : 32);
        }
      });
      // 封面下面那張姓名貼。臉往下掉的時候要躲到它後面，所以另外一層
      label = layer(room, (g) => {
        const { w, h, tall } = room;
        if (tall) return;
        const top = h - 92;
        const at = slip(w);
        g.font = `17px ${PRINT}`;
        size = Math.min(17, (17 * (at.right - at.value)) / g.measureText('y = −0.00x²').width);
        box(g, at.x, top, at.w, 74, 1, CREAM);
        g.strokeStyle = BLUE;
        g.lineWidth = 1.4;
        g.beginPath();
        for (const y of [top + 33, top + 64]) {
          g.moveTo(at.value - 3, y);
          g.lineTo(at.right - 4, y);
        }
        g.stroke();
        g.fillStyle = GREEN;
        g.font = `15px ${PRINT}`;
        g.fillText('嘴巴', at.name, top + 28);
        g.fillText('心情', at.name, top + 59);
      });
    },

    hit(force) {
      hair.kick(force * 34);
      blink = 0.16;
    },

    draw(m: Moment) {
      const { g, w, h, tall, mid, reach, dt } = m;
      g.drawImage(back!.canvas, 0, 0, w, h);

      const long = tall ? h : w;
      // 360 寬的手機，臉小一點才不會撞到左邊的招牌
      const unit = tall ? h / (w < 340 ? 11.6 : w < 380 ? 10.4 : 9.1) : Math.min((w - 34) / 8.7, mid / 11.4);
      const center = tall ? 0.5 : 0.5 + 9 / w;
      const half = (MOUTH * unit) / long;
      const lift = smile((x) => m.u(center + (x / MOUTH) * half));

      head.target = lift.c * reach;
      hair.target = head.value;
      if (m.calm) ((head.value = head.target), (hair.value = head.target));
      else {
        head.update(dt);
        hair.update(dt);
      }
      a = (lift.a * reach) / unit;

      // 臉的座標：原點在頭的中心，往上是正的，單位 unit
      let mouthAt = mid - head.value;
      // 手機上線往左拉到底：頭髮快碰到招牌的時候，臉少跟一點
      if (tall) mouthAt = Math.max(mouthAt, Math.min(SIGN + (LOW + 5.6) * unit, mouthAt + 1.1 * unit));
      g.save();
      if (tall) g.transform(0, 1, -1, 0, mouthAt - LOW * unit, h / 2);
      else g.transform(1, 0, 0, -1, center * w, mouthAt - LOW * unit);
      g.lineCap = g.lineJoin = 'round';
      g.strokeStyle = g.fillStyle = CREAM;
      const pen = Math.max(unit * 0.15, 2.6);
      g.lineWidth = pen;
      face(g, unit, m, Math.max(-unit, Math.min(unit * 1.6, hair.value - head.value)));
      g.restore();

      // 線：封面上是一條粉筆線，經過臉的那一段變成嘴巴
      g.lineCap = g.lineJoin = 'round';
      g.strokeStyle = CREAM;
      g.lineWidth = pen * 0.86;
      g.beginPath();
      trace(g, m);
      g.stroke();
      g.lineWidth = pen * 1.9;
      g.beginPath();
      trace(g, m, center - half, center + half, 2);
      g.stroke();

      if (tall) return;
      g.drawImage(label!.canvas, 0, 0, w, h);
      g.fillStyle = BLUE;
      g.font = `${size}px ${PRINT}`;
      const top = h - 92;
      const { value } = slip(w);
      g.fillText(`y = ${signed(a)}x²`, value, top + 28);
      g.fillText(mood({ a, m: 0, r: 1, h: 1, k: 1 })[0], value, top + 59);
    },
  };

  function face(g: CanvasRenderingContext2D, u: number, m: Moment, late: number) {
    // 下巴
    g.beginPath();
    g.arc(0, 0, 4 * u, Math.PI, 2 * Math.PI);
    g.stroke();
    // 頭髮：圓加上 |sin|，慢半拍的那段往旁邊歪
    g.beginPath();
    g.moveTo(-4 * u, 0);
    for (let i = 0; i <= 130; i++) {
      const x = -4 + (8 * i) / 130;
      const bump = Math.abs(Math.sin(2.1 * x)) * 1.45;
      const y = Math.sqrt(Math.max(16 - x * x, 0)) + bump;
      g.lineTo(x * u, y * u + late * bump * 0.55);
    }
    g.lineTo(4 * u, 0);
    g.stroke();
    // 眉毛：嘴角往上，眉毛就壓下來一點，看起來很賊
    const tilt = Math.min(Math.max(a * 1.5, -0.6), 0.5);
    g.lineWidth *= 1.5;
    for (const s of [-1, 1]) {
      g.beginPath();
      for (const x of [0.6, 2.85]) g.lineTo(s * x * u, (tilt * (x - 1.7) + 2.6) * u);
      g.stroke();
    }
    g.lineWidth /= 1.5;
    // 眼鏡與眼珠。眼珠看著波從哪裡來
    look = damp(look, Math.max(-1, Math.min(1, (m.u(0.95) - m.u(0.05)) * 3)), 9, m.dt);
    if ((blink -= m.dt) < -2.6 - Math.abs(Math.sin(m.time)) * 2) blink = 0.13;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 1.7 * u, 0.7 * u, 1.12 * u, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      if (blink > 0 && !m.calm) {
        g.moveTo((s * 1.7 - 0.4) * u, 0.62 * u);
        g.lineTo((s * 1.7 + 0.4) * u, 0.62 * u);
        g.stroke();
      } else {
        g.arc((s * 1.7 + look * 0.42) * u, 0.62 * u, 0.27 * u, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.beginPath();
    g.moveTo(-0.58 * u, 0.7 * u);
    g.lineTo(0.58 * u, 0.7 * u);
    for (const s of [-1, 1]) {
      g.moveTo(s * 2.82 * u, 0.7 * u);
      g.lineTo(s * 3.94 * u, 0.7 * u);
    }
    g.stroke();
  }
}
