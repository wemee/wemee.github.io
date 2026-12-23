/** 打鬥的特效，全是手繪感的扁平造型：刀光、掌風、煙、鞭炮紙、擬聲字 */
import { DX, DY, type Dir, type Pos } from '../core';
import { GOLD, INK, dot, radial } from './brush';
import { project } from './layout';
import type { Effect, World } from './scene';

const out = (k: number) => 1 - (1 - k) ** 3;
const place = (w: World, p: Pos, up = 46) => {
  const m = project(w.layout, p.x + 0.5, p.y + 0.5);
  const s = w.layout.unit * m.scale;
  return { x: m.x, y: m.y - up * s, s };
};

/** 月牙：兩頭收尖、中間最胖，肚子偏向刀走的那一頭 */
function crescent(g: CanvasRenderingContext2D, r: number, fat: number, a0: number, a1: number): void {
  g.beginPath();
  const n = 22;
  for (let i = 0; i <= n; i++) g.lineTo(Math.cos(a0 + ((a1 - a0) * i) / n) * r, Math.sin(a0 + ((a1 - a0) * i) / n) * r);
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const inner = r - fat * Math.sin(Math.PI * t ** 1.6);
    g.lineTo(Math.cos(a0 + (a1 - a0) * t) * inner, Math.sin(a0 + (a1 - a0) * t) * inner);
  }
  g.closePath();
  g.lineJoin = 'round';
}

/** 刀光：一片月牙 */
export function slash(at: Pos, dir: Dir, color = '#fff6d8'): Effect {
  return {
    age: 0, life: 0.24, layer: 'top',
    draw(g, k, w) {
      const { x, y, s } = place(w, at);
      g.translate(x, y);
      g.rotate((dir - 1) * (Math.PI / 2));
      g.scale(s, s);
      g.translate(-42, 0);
      crescent(g, 104, 46 * (1 - k * 0.6), -2 + out(k) * 1.5, -2 + out(Math.min(1, k * 2.4)) * 3.7);
      g.fillStyle = color;
      g.globalAlpha = 1 - k * k;
      g.fill();
      g.lineWidth = 5;
      g.lineJoin = 'round';
      g.strokeStyle = '#ff6a1e';
      g.stroke();
    },
  };
}

/** 一圈斧光 */
export function whirl(at: Pos): Effect {
  return {
    age: 0, life: 0.46, layer: 'top',
    draw(g, k, w) {
      const { x, y, s } = place(w, at, 40);
      g.translate(x, y);
      g.scale(s, s * 0.62);
      g.globalAlpha = 1 - k ** 3;
      for (const o of [0, Math.PI]) {
        const a = o + k * 15;
        crescent(g, 132, 44, a, a + 2.5);
        g.fillStyle = '#fff3cf';
        g.fill();
        g.lineWidth = 3;
        g.strokeStyle = '#ee7a1c';
        g.stroke();
      }
    },
  };
}

/** 槍尖戳出去的一直線 */
export function thrust(from: Pos, dir: Dir, reach: number): Effect {
  return {
    age: 0, life: 0.22, layer: 'top',
    draw(g, k, w) {
      const a = place(w, from, 44);
      const b = place(w, { x: from.x + DX[dir] * reach, y: from.y + DY[dir] * reach }, 44);
      const t = out(k);
      g.globalAlpha = 1 - k * k;
      g.lineCap = 'round';
      for (const [width, color] of [[17, '#ff7a2e'], [9, '#fffbe8']] as const) {
        g.lineWidth = width * a.s * (1 - k * 0.7);
        g.strokeStyle = color;
        g.beginPath();
        g.moveTo(a.x + (b.x - a.x) * t * 0.35, a.y + (b.y - a.y) * t * 0.35);
        g.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        g.stroke();
      }
    },
  };
}

/** 飛刀：真的看得到三把刀飛過去 */
export function knives(from: Pos, to: Pos, seconds: number): Effect {
  return {
    age: 0, life: seconds, layer: 'top',
    draw(g, k, w) {
      const a = place(w, from, 50);
      const b = place(w, to, 50);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      for (let i = 0; i < 3; i++) {
        const t = Math.max(0, Math.min(1, k * 1.15 - i * 0.05));
        g.save();
        g.translate(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + (i - 1) * 11 * a.s);
        g.rotate(angle);
        g.scale(a.s, a.s);
        g.strokeStyle = 'rgba(255,240,200,.6)';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(-60, 0);
        g.lineTo(-14, 0);
        g.stroke();
        g.fillStyle = '#eef5f8';
        g.strokeStyle = INK;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(24, 0);
        g.lineTo(0, -5);
        g.lineTo(-14, -3);
        g.lineTo(-14, 3);
        g.lineTo(0, 5);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      }
    },
  };
}

/** 掌風：一圈一圈往前推 */
export function gust(from: Pos, dir: Dir): Effect {
  return {
    age: 0, life: 0.5, layer: 'top',
    draw(g, k, w) {
      const { x, y, s } = place(w, from, 40);
      g.translate(x, y);
      g.scale(s, s);
      const [dx, dy] = [DX[dir], DY[dir]];
      for (let i = 0; i < 4; i++) {
        const t = k * 1.35 - i * 0.11;
        if (t <= 0 || t >= 1) continue;
        const d = 34 + out(t) * 210;
        g.save();
        g.translate(dx * d, dy * d * 0.68);
        g.rotate((dir - 1) * (Math.PI / 2));
        g.globalAlpha = (1 - t) * 0.95;
        g.lineCap = 'round';
        for (const [width, color] of [[11, 'rgba(60,90,150,.55)'], [6, '#ffffff']] as const) {
          g.lineWidth = width;
          g.strokeStyle = color;
          g.beginPath();
          g.arc(-34 - t * 16, 0, 44 + t * 26, -0.85, 0.85);
          g.stroke();
        }
        g.restore();
      }
    },
  };
}

/** 揚起來的灰：腳步、滑行、撞牆 */
export function dust(at: Pos, count = 5, big = 1): Effect {
  const puffs = Array.from({ length: count }, (_, i) => ({ a: (i / count) * Math.PI * 2 + Math.random(), r: 0.6 + Math.random() * 0.7 }));
  return {
    age: 0, life: 0.42, layer: 'floor',
    draw(g, k, w) {
      const { x, y, s } = place(w, at, -4);
      g.globalAlpha = (1 - k) * 0.75;
      for (const p of puffs) dot(g, x + Math.cos(p.a) * out(k) * 40 * s * big, y + Math.sin(p.a) * out(k) * 15 * s * big - k * 12 * s, 11 * s * p.r * (0.6 + k) * big, '#e9dcc0');
    },
  };
}

/** 鞭炮炸開：白光、煙、火、滿天紅紙屑，最後落得一地都是 */
export function boom(at: Pos): Effect[] {
  const smoke = Array.from({ length: 17 }, (_, i) => ({ a: (i / 17) * Math.PI * 2 * 3.1, d: i < 5 ? 34 : 88 + Math.random() * 62, r: 40 + Math.random() * 30, up: 30 + Math.random() * 60 }));
  const rnd = (n: number) => (Math.random() - 0.5) * n;
  const paper = Array.from({ length: 110 }, () => ({
    // 落點直接用台板座標算，才會貼著地板
    u: at.x + 0.5 + rnd(1) * 4.6 * Math.random() ** 0.4, v: at.y + 0.5 + rnd(1) * 4 * Math.random() ** 0.4,
    high: 90 + Math.random() * 210, delay: Math.random() * 0.12, last: 0.75 + Math.random() * 0.75, spin: Math.random() * 14 - 7, tilt: Math.random() * 3,
    w: 9 + Math.random() * 9, c: Math.random() < 0.82 ? (Math.random() < 0.5 ? '#e8301a' : '#c41f0d') : GOLD[2],
  }));
  const scrap = (g: CanvasRenderingContext2D, w: World, p: (typeof paper)[number], t: number) => {
    const from = place(w, at, 40);
    const to = project(w.layout, Math.min(5.95, Math.max(0.05, p.u)), Math.min(4.95, Math.max(0.05, p.v)));
    const k = Math.min(1, t / p.last);
    const s = w.layout.unit * to.scale;
    g.save();
    g.translate(from.x + (to.x - from.x) * out(k), from.y + (to.y - from.y) * k - Math.sin(Math.min(1, k * 1.05) * Math.PI) * p.high * s + (k < 1 ? Math.sin(t * 9 + p.tilt) * 4 : 0));
    g.rotate(p.tilt + p.spin * Math.min(t, p.last));
    g.scale(s, s * (k < 1 ? Math.cos(t * 11 + p.tilt) : 0.55));
    g.fillStyle = p.c;
    g.fillRect(-p.w / 2, -3.4, p.w, 6.8);
    g.restore();
  };
  return [
    {
      age: 0, life: 0.85, layer: 'smoke',
      draw(g, k, w) {
        const { x, y, s } = place(w, at, 34);
        g.translate(x, y);
        g.scale(s, s);
        const t = out(Math.min(1, k * 1.5));
        const fade = Math.max(0, k - 0.36) / 0.64;
        const puff = (grow: number, tone: (i: number) => string) => {
          smoke.forEach((p, i) => {
            const r = p.r * (0.45 + t) * (1 - fade ** 1.4) + grow;
            if (r > grow) dot(g, Math.cos(p.a) * p.d * t, Math.sin(p.a) * p.d * 0.62 * t - p.up * k, r, tone(i));
          });
        };
        // 先整團描邊再整團填色，看起來才是一朵雲，不是一堆球
        puff(4.5, () => INK);
        puff(0, (i) => (k < 0.16 ? '#ffe9a0' : k < 0.34 ? (i % 3 ? '#ff8a2a' : '#ffd04a') : i % 3 ? '#d9cab4' : '#f1e6d2'));
        if (k < 0.27) {
          g.rotate(0.3);
          g.beginPath();
          for (let i = 0; i < 28; i++) {
            const a = (i / 28) * Math.PI * 2;
            const r = (i % 2 ? 84 : 165 + (i % 5) * 13) * (0.5 + k * 2.4);
            g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.78);
          }
          g.closePath();
          g.lineJoin = 'round';
          for (const [width, color] of [[20, INK], [13, '#ff5a1f'], [6, '#ffc61a']] as const) {
            g.strokeStyle = color;
            g.lineWidth = width;
            g.stroke();
          }
          g.fillStyle = '#fffbe2';
          g.fill();
        }
      },
    },
    {
      age: 0, life: 1.62, layer: 'top',
      draw(g, k, w) {
        const t = k * 1.62;
        for (const p of paper) if (t > p.delay && t - p.delay < p.last) scrap(g, w, p, t - p.delay);
      },
    },
    {
      // 紙屑留在地上，換幕才掃掉
      age: 0, life: 600, layer: 'floor',
      draw(g, k, w) {
        const t = k * 600;
        for (const p of paper) if (t - p.delay >= p.last) scrap(g, w, p, t - p.delay);
      },
    },
    {
      age: 0, life: 0.14, layer: 'top',
      draw(g, k, w) {
        g.fillStyle = `rgba(255,244,210,${0.75 * (1 - k)})`;
        g.fillRect(-60, -60, w.layout.width + 120, w.layout.height + 120);
      },
    },
  ];
}

/** 擬聲字：砰、叩、劈 */
export function word(text: string, at: Pos, color = '#ffc61a', size = 62, life = 0.72): Effect {
  const tilt = (Math.random() - 0.5) * 0.36;
  return {
    age: 0, life, layer: 'top',
    draw(g, k, w) {
      const { x, y, s } = place(w, at, 128);
      const pop = k < 0.16 ? 0.3 + (k / 0.16) * 1.0 : 1.3 - Math.min(1, (k - 0.16) / 0.12) * 0.3;
      g.translate(Math.min(Math.max(x, w.layout.mouth.left + size), w.layout.mouth.right - size), Math.max(y - out(k) * 22, w.layout.tall ? 110 : 90));
      g.rotate(tilt);
      g.scale(pop, pop);
      g.globalAlpha = k > 0.74 ? (1 - k) / 0.26 : 1;
      stampText(g, text, size * Math.max(0.62, s), color, w.fonts.sign);
    },
  };
}

export function stampText(g: CanvasRenderingContext2D, text: string, size: number, color: string, font: string): void {
  g.font = `${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = size * 0.26;
  g.strokeText(text, size * 0.04, size * 0.07);
  g.strokeStyle = '#fffaf0';
  g.lineWidth = size * 0.1;
  g.strokeText(text, 0, 0);
  g.fillStyle = color;
  g.fillText(text, 0, 0);
}

/** 眼冒金星 */
export function stars(at: Pos): Effect {
  return {
    age: 0, life: 0.9, layer: 'top',
    draw(g, k, w) {
      const { x, y, s } = place(w, at, 128);
      g.globalAlpha = 1 - k ** 4;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + k * 9;
        g.save();
        g.translate(x + Math.cos(a) * 36 * s, y + Math.sin(a) * 11 * s);
        g.rotate(a);
        g.beginPath();
        for (let j = 0; j < 10; j++) {
          const r = (j % 2 ? 4 : 9.5) * s;
          g.lineTo(Math.cos((j / 10) * Math.PI * 2) * r, Math.sin((j / 10) * Math.PI * 2) * r);
        }
        g.closePath();
        g.fillStyle = '#ffd84a';
        g.strokeStyle = INK;
        g.lineWidth = 2 * s;
        g.stroke();
        g.fill();
        g.restore();
      }
    },
  };
}

/** 觀眾丟上來的花和紅包 */
export function bouquet(): Effect {
  const gifts = Array.from({ length: 46 }, (_, i) => ({
    x: Math.random(), to: Math.random() * 0.62 + 0.19, delay: Math.random() * 0.42, peak: 0.5 + Math.random() * 0.4, kind: i % 4, spin: Math.random() * 10 - 5,
  }));
  return {
    age: 0, life: 2.6, layer: 'top',
    draw(g, k, w) {
      const { layout: l } = w;
      for (const f of gifts) {
        const t = (k * 1.5 - f.delay) / 0.62;
        if (t <= 0 || t >= 1.35) continue;
        const x = (f.x + (f.to - f.x) * Math.min(t, 1)) * l.width;
        const y = l.height + 20 - (l.height + 20 - l.front + 60) * Math.min(t, 1) - Math.sin(Math.min(t, 1) * Math.PI) * l.height * 0.42 * f.peak;
        const u = Math.max(0.7, l.unit * 1.05);
        g.save();
        g.globalAlpha = t > 1 ? (1.35 - t) / 0.35 : 1;
        g.translate(x, y);
        g.rotate(f.spin * Math.min(t, 1));
        g.scale(u, u);
        g.strokeStyle = INK;
        g.lineWidth = 2;
        if (f.kind === 0) {
          g.fillStyle = '#d3230f';
          g.fillRect(-9, -14, 18, 28);
          g.strokeRect(-9, -14, 18, 28);
          dot(g, 0, -3, 4.4, GOLD[2]);
        } else if (f.kind === 1) {
          dot(g, 0, 0, 9, radial(g, -2, -3, 12, GOLD[3], GOLD[1]), 2);
          g.strokeRect(-2.4, -2.4, 4.8, 4.8);
        } else {
          for (let i = 0; i < 5; i++) dot(g, Math.cos((i / 5) * 6.283) * 7, Math.sin((i / 5) * 6.283) * 7, 5.6, f.kind === 2 ? '#ff8ab0' : '#fff6e0', 1.6);
          dot(g, 0, 0, 4, '#ffc61a', 1.4);
        }
        g.restore();
      }
    },
  };
}

/** 蓋在畫面中間的大字：滿堂彩、NG */
export function banner(text: string, color: string, life = 1.5): Effect {
  return {
    age: 0, life, layer: 'top',
    draw(g, k, w) {
      const { layout: l } = w;
      const t = k * life;
      const drop = t < 0.13 ? 2.4 - (t / 0.13) * 1.4 : 1 + Math.exp(-(t - 0.13) * 14) * Math.sin((t - 0.13) * 40) * 0.08;
      g.translate(l.cx, (l.back + l.front) / 2 - 20);
      g.rotate(-0.07);
      g.scale(drop, drop);
      g.globalAlpha = Math.min(1, t / 0.08) * (k > 0.82 ? (1 - k) / 0.18 : 1);
      stampText(g, text, Math.min(150, (l.mouth.right - l.mouth.left) / (text.length + 0.9)), color, w.fonts.sign);
    },
  };
}
