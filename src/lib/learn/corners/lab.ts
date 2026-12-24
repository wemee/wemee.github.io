/**
 * 程式：正在跑的 notebook。線每隔一段取一個值，超過 0.15 的那幾排就舉手。
 * 一群人照著同一個條件舉手，看起來就是波浪舞，沒有人在指揮。
 */
import { INK, mix } from '@/lib/lab/colors';
import { damp } from '@/lib/kit/juice';
import { grow, layer, spot, trace, type Corner, type Moment, type Room } from './corner';

const MONO = "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'PingFang TC', monospace";
/** 線偏過這麼多就舉手 */
export const RAISE = 0.15;

interface Person { x: number; y: number; h: number; /** 看線上哪一點 */ t: number; up: number; pace: number }

/** 人站哪。桌機站在圖下面三排；手機線從中間穿過去，站在兩旁 */
export function seats(room: Room): Person[] {
  const { w, h, tall, mid } = room;
  const out: Person[] = [];
  const add = (x: number, y: number, size: number, t: number) => out.push({ x, y, h: size, t, up: 0, pace: 13 + ((out.length * 7919) % 97) / 9 });
  if (tall) {
    const size = Math.min(44, h * 0.35);
    for (let r = 0; r < 3; r++) {
      const y = h * 0.35 + r * h * 0.29;
      for (let c = 0; c < w / 30; c++) {
        const x = 134 + c * 30 + (r % 2) * 14;
        if (Math.abs(x - mid) > 13 && x < w - 8) add(x, y, size, (y - size * 0.5) / h);
      }
    }
    return out;
  }
  const size = 46 * grow(room);
  const cols = Math.floor((w - 20) / (size * 0.62));
  const dx = (w - 16) / cols;
  for (let r = 0; r < 3; r++) for (let c = 0; c < cols - (r % 2); c++) {
    const x = 8 + dx * (c + 0.5 + (r % 2) * 0.5);
    add(x, h - 8 - size * (1.4 - r * 0.7), size, x / w);
  }
  return out;
}

function person(g: CanvasRenderingContext2D, { x, y, h, up }: Person, jump: number) {
  const k = h / 100;
  g.save();
  g.translate(x, y - jump);
  g.scale(k, k);
  const body = mix('#1b4b58', INK.green, up);
  g.lineCap = 'round';
  g.strokeStyle = body;
  g.lineWidth = 11;
  g.beginPath();
  g.moveTo(13, -40);
  g.lineTo(21 + 9 * up, -18 - 66 * up);
  g.stroke();
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-22, 6);
  g.lineTo(-22, -30);
  g.arc(0, -30, 22, Math.PI, 0);
  g.lineTo(22, 6);
  g.fill();
  g.lineWidth = 3.4;
  g.strokeStyle = INK.bg;
  g.stroke();
  g.fillStyle = mix('#2c6473', INK.white, up);
  g.beginPath();
  g.arc(0, -66, 15, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.restore();
}

export default function lab(): Corner {
  let back: ReturnType<typeof layer> | null = null;
  let people: Person[] = [];
  let run = 7;
  let count = 0;

  return {
    fit(room) {
      people = seats(room);
      const { w, h, tall, mid, reach } = room;
      const k = grow(room);
      back = layer(room, (g) => {
        g.fillStyle = INK.bg;
        g.fillRect(0, 0, w, h);
        if (tall) {
          g.font = `13px ${MONO}`;
          code(g, [[['up', INK.text], [' = ', INK.dim], ['y', INK.text], [' > ', INK.dim], [String(RAISE), INK.magenta]]], 17, h - 38, 20);
          return;
        }
        g.font = `${14 * k}px ${MONO}`;
        code(g, [
          [['y', INK.text], ['  = ', INK.dim], ['line', INK.text], ['[::', INK.dim], ['20', INK.magenta], [']', INK.dim]],
          [['up', INK.text], [' = ', INK.dim], ['y', INK.text], [' > ', INK.dim], [String(RAISE), INK.magenta]],
          [['up', INK.text], ['.', INK.dim], ['sum', INK.blue], ['()', INK.dim]],
        ], 18, 86 + 22 * k, 22 * k);
        // 座標軸
        const low = h - 8 - 46 * k * 2.3;
        const top = Math.max(mid * 2 - low, 100 + 88 * k);
        g.strokeStyle = INK.faint;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(18.5, top);
        g.lineTo(18.5, low);
        for (const y of [top, mid, low]) {
          g.moveTo(14, Math.round(y) + 0.5);
          g.lineTo(18, Math.round(y) + 0.5);
        }
        g.stroke();
        g.setLineDash([3, 4]);
        g.beginPath();
        g.moveTo(19, mid - RAISE * reach);
        g.lineTo(w, mid - RAISE * reach);
        g.stroke();
      });
    },

    hit() {
      run++;
    },

    draw(m: Moment) {
      const { g, w, h, tall, mid, reach, dt } = m;
      g.drawImage(back!.canvas, 0, 0, w, h);

      // 線與取樣點
      g.lineCap = g.lineJoin = 'round';
      g.strokeStyle = INK.blue;
      g.lineWidth = 2.6;
      g.beginPath();
      trace(g, m);
      g.stroke();
      const n = tall ? 7 : 13;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const p = spot(m, t);
        const on = m.u(t) > RAISE;
        if (!tall && on) {
          g.strokeStyle = 'rgb(163 181 30 / .45)';
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(p.x, mid - RAISE * reach);
          g.lineTo(p.x, p.y);
          g.stroke();
        }
        g.fillStyle = on ? INK.green : INK.white;
        g.strokeStyle = INK.bg;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(p.x, p.y, on ? 5.4 : 4.2, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }

      let up = 0;
      for (const p of people) {
        const raise = m.u(p.t) > RAISE;
        if (raise) up++;
        p.up = m.calm ? Number(raise) : damp(p.up, Number(raise), raise ? p.pace * 1.7 : p.pace * 0.5, dt);
        person(g, p, p.up * p.up * p.h * 0.12);
      }
      // 數字停在這一波最多的時候，下一波來才歸零
      count = up > 0 ? Math.max(count, up) : count;
      if (!up && m.u(0) > 0.02) count = 0;
      if (tall) {
        g.font = `13px ${MONO}`;
        g.fillStyle = INK.dim;
        g.fillText(`${count} 人舉手`, 17, h - 17);
        return;
      }
      const k = grow(m);
      const out = `Out[${run}]: `;
      g.font = `${14 * k}px ${MONO}`;
      g.fillStyle = INK.orange;
      g.fillText(out, 18, 86 + 88 * k);
      const x = 18 + g.measureText(out).width;
      g.font = `700 ${17 * k}px ${MONO}`;
      g.fillStyle = INK.white;
      g.fillText(String(count), x, 87 + 88 * k);
    },
  };
}

function code(g: CanvasRenderingContext2D, lines: [string, string][][], x: number, y: number, gap: number) {
  lines.forEach((parts, i) => {
    let at = x;
    for (const [text, color] of parts) {
      g.fillStyle = color;
      g.fillText(text, at, y + i * gap);
      at += g.measureText(text).width;
    }
  });
}
