/**
 * 物理：儀器桌上的一台示波器，頂上吊著兩顆擺。線從左邊的插孔進去，在螢光幕上變成綠光；
 * 殘影是真的留著慢慢退的，所以波怎麼過去看得到一整片。
 * 擺是耦合振子：波只踢左邊那顆，力氣自己會跑到右邊去。
 */
import { glowStroke, graticule, GLASS } from '@/lib/physics/bench/phosphor';
import { damp } from '@/lib/kit/juice';
import { box, layer, spot, trace, type Corner, type Moment, type Room, type Spot } from './corner';

const WALL = '#a9bbb0';
const PUTTY = '#d8d2c1';
const HI = '#efeadd';
const LO = '#a39c88';
const INK = '#26251f';
const CABINET = '#a8624a';
const YARN = '#e2321f';
const YARN_DARK = '#a81c0d';

interface Rect { x: number; y: number; w: number; h: number }
interface Dial { x: number; y: number; r: number }
interface Plan { crt: Rect; meter: Dial; knob: Dial | null; pendulum: { y: number; rod: number; x: [number, number]; r: number } | null }

/** 指針錶的外框 */
export const casing = ({ x, y, r }: Dial): Rect => ({ x: x - r * 1.22 - 5, y: y - r * 1.28 - 5, w: r * 2.44 + 10, h: r * 1.36 + 10 });

export function plan({ w, h, tall, mid }: Room): Plan {
  if (tall) {
    // 平板橫條很長，螢幕拉寬，錶挪到招牌旁邊
    const half = Math.min(Math.max(74, w * 0.2), w - mid - 40);
    return { crt: { x: mid - half, y: 15, w: half * 2, h: h - 30 }, meter: { x: w > 560 ? w * 0.29 : 66, y: h - 20, r: Math.min(w > 560 ? 62 : 40, (h - (w > 560 ? 50 : 77)) / 1.28) }, knob: null, pendulum: null };
  }
  // 螢幕越高機器越大台，錶和擺跟著長
  const half = Math.max(78, Math.min(h * 0.18, w * 0.42));
  const kr = Math.min(21.6, w * 0.093);
  const knob = { x: w - 24.4 - kr, y: h - 62, r: kr };
  // 錶夾在螢幕、旋鈕和左邊的面板邊緣中間，哪一邊先頂到就做多大
  const x = w * 0.36;
  const y = h - 34;
  const meter = { x, y, r: Math.min(w * 0.25, (y - mid - half - 15) / 1.28, (x - 20) / 1.22, (knob.x - kr - 13 - x) / 1.22) };
  return {
    crt: { x: 23, y: mid - half, w: w - 46, h: half * 2 },
    meter,
    knob,
    pendulum: { y: 92, rod: Math.max(mid - half - 130, 34), x: [w * 0.36, w * 0.64], r: half / 6 },
  };
}

/** 兩顆一樣的擺，中間一條彈簧。q 是角度 */
export function createPair({ swing = 5.2, couple = 1.15, drag = 0.3 } = {}) {
  const q: [number, number] = [0, 0];
  const v: [number, number] = [0, 0];
  const moving = () => (v[0] ** 2 + v[1] ** 2) / 2;
  const energy = () => moving() + swing ** 2 * (2 - Math.cos(q[0]) - Math.cos(q[1])) + (couple ** 2 * swing * (q[0] - q[1]) ** 2) / 2;
  /** 全部力氣都給同一顆，也只擺得到六十度 */
  const most = swing ** 2 * 0.5;
  return {
    q,
    /** 踢左邊那顆。一直踢也不會盪過橫桿：力氣滿了就只剩下這麼多 */
    kick(force: number) {
      v[0] += force;
      const over = energy() - most;
      if (over <= 0) return;
      const k = Math.sqrt(Math.max(0, 1 - over / moving()));
      v[0] *= k;
      v[1] *= k;
    },
    update(dt: number) {
      const n = Math.ceil(dt / 0.004);
      const step = dt / n;
      for (let k = 0; k < n; k++) {
        const pull = couple ** 2 * (q[1] - q[0]);
        const a0 = -(swing ** 2) * Math.sin(q[0]) + pull * swing - drag * v[0];
        const a1 = -(swing ** 2) * Math.sin(q[1]) - pull * swing - drag * v[1];
        v[0] += a0 * step;
        v[1] += a1 * step;
        q[0] += v[0] * step;
        q[1] += v[1] * step;
      }
    },
    energy,
  };
}

export default function physics(): Corner {
  let back: ReturnType<typeof layer> | null = null;
  let glow: ReturnType<typeof layer> | null = null;
  let at: Plan;
  const pair = createPair();
  let needle = 0;
  let before: Spot[] = [];

  return {
    fit(room) {
      at = plan(room);
      const { crt } = at;
      back = layer(room, (g) => shell(g, room, at));
      glow = layer({ w: crt.w, h: crt.h, dpr: room.dpr });
      before = [];
    },

    hit(force) {
      pair.kick(force * 3.4);
    },

    draw(m: Moment) {
      const { g, w, h, tall, dt } = m;
      const { crt, meter, pendulum } = at;
      if (!m.calm) pair.update(dt);
      g.drawImage(back!.canvas, 0, 0, w, h);

      const [inAt, outAt] = tall ? [crt.y / h, (crt.y + crt.h) / h] : [crt.x / w, (crt.x + crt.w) / w];
      /** 插孔離螢幕邊 8px */
      const port = 8 / (tall ? h : w);
      const half = (tall ? crt.w : crt.h) / 2;
      /** 拉得比螢幕還遠，線就整條從孔裡扯出來：0 還插著、1 扯掉了 */
      const torn = (u: number) => Math.min(1, Math.max(0, (Math.abs(u) * m.reach) / half - 0.8) * 4);
      const yarn = new Path2D();
      for (const [from, to] of [[0, inAt - port], [outAt + port, 1]]) {
        for (let i = 0; i <= 8; i++) {
          const t = from + ((to - from) * i) / 8;
          const u = m.u(t);
          // 還插著的時候，線到插孔要回到正中間
          const free = from === 0 ? 1 - i / 8 : i / 8;
          const p = spot(m, t, u * (free + (1 - free) * torn(u)));
          if (i) yarn.lineTo(p.x, p.y);
          else yarn.moveTo(p.x, p.y);
        }
      }

      // 螢光幕：舊的光一點一點退，新的疊上去
      const lit = glow!.g;
      lit.save();
      lit.globalCompositeOperation = 'destination-out';
      lit.globalAlpha = m.calm ? 1 : 1 - Math.exp(-dt * 4.2);
      lit.fillRect(0, 0, crt.w, crt.h);
      lit.restore();
      // 塗滿「上一幀到這一幀」之間的面，波跑得快的時候才不會留下一格一格的條紋
      const now: Spot[] = [];
      for (let i = 0; i <= 64; i++) now.push(spot(m, inAt + ((outAt - inAt) * i) / 64));
      lit.save();
      lit.translate(-crt.x, -crt.y);
      lit.lineCap = lit.lineJoin = 'round';
      lit.fillStyle = lit.strokeStyle = '#23c67c';
      lit.globalAlpha = 0.55;
      lit.beginPath();
      for (const p of now) lit.lineTo(p.x, p.y);
      for (let i = before.length - 1; i >= 0; i--) lit.lineTo(before[i].x, before[i].y);
      lit.fill();
      lit.lineWidth = 2;
      lit.beginPath();
      for (const p of now) lit.lineTo(p.x, p.y);
      lit.stroke();
      lit.restore();
      before = now;

      g.save();
      g.beginPath();
      g.roundRect(crt.x, crt.y, crt.w, crt.h, 16);
      g.clip();
      g.drawImage(glow!.canvas, crt.x, crt.y, crt.w, crt.h);
      glowStroke(g, () => trace(g, m, inAt, outAt, 2.5), '#a6ffd0', 2.3, 1.25);
      // 玻璃上的反光
      const shine = g.createLinearGradient(crt.x, crt.y, crt.x + crt.w * 0.5, crt.y + crt.h);
      shine.addColorStop(0, 'rgb(255 255 255 / .13)');
      shine.addColorStop(0.32, 'rgb(255 255 255 / .02)');
      shine.addColorStop(0.33, 'rgb(255 255 255 / 0)');
      g.fillStyle = shine;
      g.fillRect(crt.x, crt.y, crt.w, crt.h);
      g.restore();

      if (pendulum) swing(g, pendulum);

      // 指針量的是螢幕上最高的地方
      let peak = 0;
      for (let i = 0; i <= 10; i++) peak = Math.max(peak, Math.abs(m.u(inAt + ((outAt - inAt) * i) / 10)));
      needle = peak > needle ? damp(needle, peak, 26, dt) : damp(needle, peak, 1.7, dt);
      const turn = -Math.PI * 0.78 + Math.min(needle * 1.35, 1.04) * Math.PI * 0.56;
      g.strokeStyle = '#1d1c17';
      g.lineWidth = 2.2;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(meter.x, meter.y);
      g.lineTo(meter.x + Math.cos(turn) * meter.r, meter.y + Math.sin(turn) * meter.r);
      g.stroke();
      g.fillStyle = '#1d1c17';
      g.beginPath();
      g.arc(meter.x, meter.y, meter.r * 0.2, Math.PI, 0);
      g.fill();

      // 機器外面是紅線。衝出螢幕的那一段，光也變回線，橫在機器前面
      g.lineCap = g.lineJoin = 'round';
      g.strokeStyle = YARN_DARK;
      g.lineWidth = 4;
      const wire = (path: Path2D, dx: number, dy: number) => {
        g.save();
        g.translate(dx, dy);
        g.stroke(path);
        g.restore();
      };
      const out = new Path2D();
      const n = 60;
      // 扯出來的那一端，螢幕邊到插孔這一小段也要補上
      const [a, b] = [torn(m.u(inAt)) ? inAt - port : inAt, torn(m.u(outAt)) ? outAt + port : outAt];
      for (let i = 0; i <= n; i++) {
        const t = a + ((b - a) * i) / n;
        const u = m.u(t);
        const p = spot(m, t, t < inAt || t > outAt ? u * torn(u) : u);
        if (i) out.lineTo(p.x, p.y);
        else out.moveTo(p.x, p.y);
      }
      wire(yarn, tall ? 1.2 : 0, tall ? 0 : 1.2);
      g.strokeStyle = YARN;
      g.lineWidth = 3.2;
      g.stroke(yarn);
      g.save();
      g.beginPath();
      g.rect(0, 0, w, h);
      g.roundRect(crt.x, crt.y, crt.w, crt.h, 16);
      g.clip('evenodd');
      g.strokeStyle = YARN_DARK;
      g.lineWidth = 4;
      wire(out, tall ? 1.2 : 0, tall ? 0 : 1.2);
      g.strokeStyle = YARN;
      g.lineWidth = 3.2;
      g.stroke(out);
      g.restore();
    },
  };

  function swing(g: CanvasRenderingContext2D, { y, rod, x, r }: NonNullable<Plan['pendulum']>) {
    const bob = x.map((px, i) => {
      const angle = pair.q[i];
      return { px, x: px + Math.sin(angle) * rod, y: y + Math.cos(angle) * rod, sx: px + Math.sin(angle) * rod * 0.56, sy: y + Math.cos(angle) * rod * 0.56 };
    });
    g.lineCap = 'round';
    g.strokeStyle = '#6a665a';
    g.lineWidth = 1.7;
    g.beginPath();
    const [a, b] = bob;
    g.moveTo(a.sx, a.sy);
    for (let i = 1; i < 22; i++) g.lineTo(a.sx + ((b.sx - a.sx) * i) / 22, a.sy + ((b.sy - a.sy) * i) / 22 + (i > 2 && i < 20 ? (i % 2 ? -4 : 4) : 0));
    g.lineTo(b.sx, b.sy);
    g.stroke();
    bob.forEach((p, i) => {
      g.strokeStyle = '#3a382f';
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(p.px, y);
      g.lineTo(p.x, p.y);
      g.stroke();
      g.fillStyle = 'rgb(0 0 0 / .2)';
      g.beginPath();
      g.arc(p.x + 2, p.y + 3.5, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = i ? '#1f4f8c' : '#c02b18';
      g.beginPath();
      g.arc(p.x, p.y, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgb(255 255 255 / .6)';
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(p.x, p.y, r * 0.66, Math.PI * 1.05, Math.PI * 1.45);
      g.stroke();
    });
  }
}

/** 不會動的外殼 */
function shell(g: CanvasRenderingContext2D, { w, h, tall, mid }: Room, { crt, meter, knob, pendulum }: Plan) {
  g.fillStyle = WALL;
  g.fillRect(0, 0, w, h);
  if (pendulum) {
    const { y } = pendulum;
    const deck = crt.y - 30;
    for (const x of [22, w - 22]) {
      box(g, x - 3.6, y - 4, 7.2, deck - y + 8, 0, '#6f6b5e');
      box(g, x - 3.6, y - 4, 2.2, deck - y + 8, 0, '#e8e3d4');
    }
    box(g, 12, y - 9, w - 24, 10, 2, '#3a382f');
    g.fillStyle = 'rgb(255 255 255 / .35)';
    g.fillRect(14, y - 8, w - 28, 1.5);
    cabinet(g, { x: 4, y: deck, w: w - 8, h: h - deck - 7 });
    for (const x of [22, w - 62]) box(g, x, h - 9, 40, 9, 2, '#1a1914');
    plate(g, { x: 12, y: deck + 8, w: w - 24, h: h - deck - 23 });
  } else {
    cabinet(g, { x: 0, y: 4, w, h: h - 8 }, 0);
    plate(g, { x: 8, y: 10, w: w - 16, h: h - 20 });
  }

  // 螢光幕的框
  box(g, crt.x - 8, crt.y - 8, crt.w + 16, crt.h + 16, 22, '#2b2a23');
  g.strokeStyle = HI;
  g.lineWidth = 1.6;
  g.beginPath();
  g.roundRect(crt.x - 8.8, crt.y - 8, crt.w + 17.6, crt.h + 17, 22);
  g.stroke();
  box(g, crt.x - 8, crt.y - 8, crt.w + 16, crt.h + 16, 22, '#2b2a23');
  g.save();
  g.beginPath();
  g.roundRect(crt.x, crt.y, crt.w, crt.h, 16);
  g.clip();
  const tube = g.createRadialGradient(crt.x + crt.w / 2, crt.y + crt.h / 2, 10, crt.x + crt.w / 2, crt.y + crt.h / 2, crt.w * 0.66);
  tube.addColorStop(0, '#0a2a1f');
  tube.addColorStop(1, GLASS);
  g.fillStyle = tube;
  g.fillRect(crt.x, crt.y, crt.w, crt.h);
  graticule(g, crt.x, crt.y, crt.w, crt.h, tall ? 6 : 8, tall ? 4 : 6, 'rgb(130 255 182 / 0.17)');
  g.restore();

  // 插孔
  for (const end of [0, 1]) {
    const x = tall ? mid : end ? crt.x + crt.w + 8 : crt.x - 8;
    const y = tall ? (end ? crt.y + crt.h + 8 : crt.y - 8) : mid;
    for (const [r, color] of [[7.5, '#1a1914'], [5.6, '#c9a24a'], [2.8, '#1a1914']] as const) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }

  // 指針錶
  const { x, y, r } = meter;
  const rim = casing(meter);
  box(g, rim.x, rim.y, rim.w, rim.h, 5, '#2b2a23');
  box(g, rim.x + 5, rim.y + 5, rim.w - 10, rim.h - 10, 2, '#fbf6e6');
  g.strokeStyle = INK;
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(x, y, r * 0.98, -Math.PI * 0.78, -Math.PI * 0.22);
  g.stroke();
  g.strokeStyle = '#d0301c';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(x, y, r * 1.03, -Math.PI * 0.35, -Math.PI * 0.22);
  g.stroke();
  g.strokeStyle = INK;
  g.lineWidth = 1.4;
  g.beginPath();
  for (let i = 0; i <= 10; i++) {
    const t = -Math.PI * 0.78 + (Math.PI * 0.56 * i) / 10;
    const out = r * (i % 5 ? 1.09 : 1.15);
    g.moveTo(x + Math.cos(t) * r * 0.98, y + Math.sin(t) * r * 0.98);
    g.lineTo(x + Math.cos(t) * out, y + Math.sin(t) * out);
  }
  g.stroke();

  if (!knob) return;
  g.save();
  g.translate(knob.x, knob.y);
  g.scale(knob.r / 21.6, knob.r / 21.6);
  g.fillStyle = 'rgb(0 0 0 / .22)';
  g.beginPath();
  g.arc(2, 5, 21, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1d1c17';
  g.beginPath();
  for (let i = 0; i < 48; i++) {
    const r2 = i % 2 ? 20 : 21.6;
    g.lineTo(Math.cos((i / 48) * Math.PI * 2) * r2, Math.sin((i / 48) * Math.PI * 2) * r2);
  }
  g.fill();
  const cap = g.createLinearGradient(-12, -14, 10, 14);
  cap.addColorStop(0, '#5a574b');
  cap.addColorStop(1, '#26251f');
  g.fillStyle = cap;
  g.beginPath();
  g.arc(0, 0, 14.5, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#f4efe2';
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-5, -7);
  g.lineTo(-10, -13);
  g.stroke();
  g.restore();
}

function cabinet(g: CanvasRenderingContext2D, b: Rect, r = 7) {
  box(g, b.x, b.y, b.w, b.h, r, CABINET);
  g.fillStyle = 'rgb(255 255 255 / .3)';
  g.fillRect(b.x + r, b.y + 0.5, b.w - r * 2, 2);
  g.fillStyle = 'rgb(0 0 0 / .3)';
  g.fillRect(b.x + r, b.y + b.h - 4, b.w - r * 2, 4);
}

function plate(g: CanvasRenderingContext2D, b: Rect) {
  box(g, b.x, b.y, b.w, b.h, 3, PUTTY);
  g.fillStyle = HI;
  g.fillRect(b.x + 3, b.y, b.w - 6, 2);
  g.fillStyle = LO;
  g.fillRect(b.x + 3, b.y + b.h - 2, b.w - 6, 2);
  for (const [x, y, turn] of [[b.x + 9, b.y + 9, 0.6], [b.x + b.w - 9, b.y + 9, 2.1], [b.x + 9, b.y + b.h - 9, 1.2], [b.x + b.w - 9, b.y + b.h - 9, 0.2]]) {
    g.fillStyle = '#00000045';
    g.beginPath();
    g.arc(x, y, 4.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#beb7a4';
    g.beginPath();
    g.arc(x, y, 3.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#4b473b';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(x - Math.cos(turn) * 3, y - Math.sin(turn) * 3);
    g.lineTo(x + Math.cos(turn) * 3, y + Math.sin(turn) * 3);
    g.stroke();
  }
}
