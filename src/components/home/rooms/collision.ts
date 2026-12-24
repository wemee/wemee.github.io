/** 兩塊鋼和一面牆。每推一次，大的那塊就重一百倍；牆上留下的次數會自己排成一個你認得的數 */
import { PiRun } from '@/lib/games/collision/PiCore';
import { clank } from '@/lib/games/collision/clank';
import { createParticles, createShake } from '@/lib/kit/juice';
import { audible } from '@/lib/home/hush';
import { drawBits, onTap, paper, type Room } from '../room';

const FACE = "900 {}px 'Home Black', 'PingFang TC', sans-serif";
const LEVELS = [['1', '公斤'], ['100', '公斤'], ['10', '噸'], ['1000', '噸'], ['10', '萬噸']];
/** 一公尺（大塊起點到牆）畫幾成寬 */
const START = 1;

export function mount(box: HTMLElement): Room {
  let level = 0;
  let run: PiRun;
  let done = 0;
  let clock = 0;
  const wall: string[] = [];
  const shake = createShake({ max: 5 });
  const sparks = createParticles(80);
  const push = () => {
    if (level === LEVELS.length) {
      level = 0;
      wall.length = 0;
    }
    run = new PiRun({ ratio: 100 ** level, gap: 0.42, start: START, speed: 0.62 });
    done = 0;
  };
  push();
  let back: HTMLCanvasElement;
  const geometry = () => {
    const { width: w, height: h } = { width: box.clientWidth, height: box.clientHeight };
    const floor = h - 20;
    const small = Math.max(26, h * 0.2);
    const big = Math.min(h * 0.9, h * (0.3 + level * 0.12));
    return { w, h, floor, small, big, edge: 26, meter: w * 0.42 };
  };
  const sheet = paper(box, {
    maxDpr: 2,
    resize() {
      const [w, h] = [box.clientWidth, box.clientHeight];
      back = Object.assign(document.createElement('canvas'), { width: w * 2, height: h * 2 });
      const g = back.getContext('2d')!;
      g.scale(2, 2);
      g.fillStyle = '#c9cbc4';
      g.fillRect(0, 0, w, h);
      // 清水模：顆粒、模板縫、螺栓孔
      let seed = 9;
      const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < (w * h) / 26; i++) {
        g.fillStyle = next() < 0.5 ? 'rgba(255,255,250,.2)' : 'rgba(60,62,58,.1)';
        g.fillRect(next() * w, next() * h, 1 + next() * 1.6, 1 + next() * 1.6);
      }
      g.fillStyle = 'rgba(60,62,58,.26)';
      for (const x of [0.36, 0.7]) g.fillRect(w * x, 0, 1.5, h);
      for (const x of [0.33, 0.39, 0.67, 0.73, 0.97]) for (const y of [0.2, 0.68]) {
        g.beginPath();
        g.arc(w * x, h * y, 3, 0, 7);
        g.fill();
      }
      // 左邊那面牆，貼著黃黑斜紋
      g.save();
      g.beginPath();
      g.rect(0, 0, 26, h);
      g.clip();
      g.fillStyle = '#ffc61a';
      g.fillRect(0, 0, 26, h);
      g.fillStyle = '#23212b';
      for (let y = -40; y < h + 40; y += 26) {
        g.beginPath();
        g.moveTo(0, y + 26);
        g.lineTo(26, y);
        g.lineTo(26, y + 13);
        g.lineTo(0, y + 39);
        g.fill();
      }
      g.restore();
      g.fillStyle = '#23212b';
      g.fillRect(24, 0, 3, h);
      g.fillStyle = '#4b4f52';
      g.fillRect(0, h - 20, w, 20);
      g.fillStyle = '#8d9294';
      g.fillRect(0, h - 20, w, 4);
    },
    update(dt) {
      clock += dt;
      shake.update(dt);
      sparks.update(dt);
      const more = run.advance(dt);
      if (more) {
        const { floor, small, edge, meter } = geometry();
        const x = edge + run.pose().small * meter;
        shake.hit(0.16);
        sparks.burst({ x: PiRun.kind(run.count) === 'wall' ? edge : x + small, y: floor - small * 0.5, count: Math.min(8, 2 + more), speed: [60, 260], life: [0.15, 0.45], size: [1.5, 3], gravity: 700, color: ['#fff6c4', '#ffc61a', '#ff8a2a'] });
        if (audible()) clank({ freq: 520 + Math.min(more, 20) * 60, gain: 0.16, ring: 0.6 });
      }
      if (!run.done || done > 90) return;
      if (!done) wall.push(String(run.count));
      done += dt;
      // 沒人推就自己接著推下一塊，看得到數字一排一排長出來
      if (done > 3.4) {
        level++;
        push();
      }
    },
    render(g) {
      const { w, floor, small, big, edge, meter } = geometry();
      g.drawImage(back, 0, 0, w, sheet.height);
      g.textBaseline = 'alphabetic';
      // 牆上一排一排的次數，靠左對齊，看得出每排只多一位
      const size = Math.min(sheet.height * 0.205, 40);
      g.textAlign = 'left';
      const rows = run.done ? wall : [...wall, String(run.count)];
      rows.forEach((n, i) => {
        const now = i === rows.length - 1;
        g.font = FACE.replace('{}', String(size * 1.12));
        g.fillStyle = now ? '#e2321f' : '#f7f4e8';
        // 位數對齊，才像階梯
        [...n].forEach((c, k) => g.fillText(c, edge + 16 + k * size * 0.68, 8 + size * (i + 0.9)));
      });
      g.save();
      g.translate(shake.x, shake.y * 0.4);
      const { small: a, big: b } = run.pose();
      const x = edge + a * meter;
      const X = edge + small + b * meter;
      const block = (bx: number, side: number, top: string, body: string, dark: string) => {
        g.fillStyle = 'rgba(30,30,28,.28)';
        g.fillRect(bx + 6, floor - side + 8, side, side - 8);
        g.fillStyle = body;
        g.fillRect(bx, floor - side, side, side);
        g.fillStyle = top;
        g.fillRect(bx, floor - side, side, 4);
        g.fillStyle = dark;
        g.fillRect(bx + side - 6, floor - side + 4, 6, side - 4);
      };
      block(x, small, '#fff', '#e9ebe6', '#b9bdb8');
      block(X, big, '#d9583a', '#a93a22', '#7d2817');
      const [n, unit] = LEVELS[Math.min(level, LEVELS.length - 1)];
      g.fillStyle = '#23212b';
      g.textAlign = 'center';
      g.font = FACE.replace('{}', String(small * 0.4));
      g.fillText('1', x + small / 2 - 2, floor - small * 0.34);
      g.fillStyle = '#f7ead4';
      const wide = Math.min(big * 0.5, (big * 1.35) / Math.max(n.length, 2));
      g.font = FACE.replace('{}', String(wide));
      g.fillText(n, X + big / 2 - 3, floor - big * 0.42);
      g.font = FACE.replace('{}', String(Math.max(12, big * 0.19)));
      g.fillText(unit, X + big / 2 - 3, floor - big * 0.16);
      drawBits(g, sparks, (p) => {
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      });
      g.restore();
    },
  });
  onTap(box, () => {
    // 還在撞就重推同一塊；撞完了換重一百倍的
    if (run.done) level++;
    push();
  });
  return {};
}
