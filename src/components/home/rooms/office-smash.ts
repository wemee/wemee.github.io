/** 辦公室亂砸的一角。點哪裡，哪裡就碎成一片一片掉下來；沒人動手的時候，時間會自己倒回去 */
import { clamp, createParticles, createShake } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { drawBits, onTap, paper, type Room } from '../room';

interface Shard { path: [number, number][]; cx: number; cy: number; x: number; y: number; vx: number; vy: number; a: number; spin: number }
interface Hit { x: number; y: number; shards: Shard[]; cracks: [number, number][][]; t: number }
const LIFE = 1.5;

export async function mount(box: HTMLElement): Promise<Room> {
  const image = new Image();
  image.src = '/works/home/office-smash.webp';
  await image.decode();
  const rng = createRng();
  const shake = createShake({ max: 16 });
  const dust = createParticles(240);
  let hits: Hit[] = [];
  let calm = 0;
  let rewind = false;
  let shown = 0;
  let clock = 0;

  const fit = () => {
    const [w, h] = [box.clientWidth, box.clientHeight];
    const k = Math.max(w / image.width, h / image.height);
    return { k, x: (w - image.width * k) / 2, y: (h - image.height * k) * 0.62 };
  };
  const smash = (x: number, y: number, power = 1) => {
    const r = Math.min(box.clientWidth, box.clientHeight) * rng.range(0.2, 0.27) * power;
    const n = rng.int(9, 12);
    const turn = rng.range(0, 6);
    // 三圈點，每一圈都有點歪，圈與圈之間拼成碎片
    const rings = [0.34, 0.68, 1].map((s) => Array.from({ length: n }, (_, i): [number, number] => {
      const a = turn + ((i + rng.range(-0.3, 0.3)) / n) * Math.PI * 2;
      const d = r * s * rng.range(0.78, 1.2);
      return [x + Math.cos(a) * d, y + Math.sin(a) * d];
    }));
    const shards: Shard[] = [];
    const add = (path: [number, number][]) => {
      const cx = path.reduce((s, p) => s + p[0], 0) / path.length;
      const cy = path.reduce((s, p) => s + p[1], 0) / path.length;
      const [dx, dy] = [cx - x, cy - y];
      const far = Math.hypot(dx, dy) || 1;
      shards.push({ path, cx, cy, x: 0, y: 0, vx: (dx / far) * rng.range(60, 260), vy: (dy / far) * rng.range(40, 200) - rng.range(80, 260), a: 0, spin: rng.range(-7, 7) });
    };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      add([[x, y], rings[0][i], rings[0][j]]);
      add([rings[0][i], rings[1][i], rings[1][j], rings[0][j]]);
      add([rings[1][i], rings[2][i], rings[2][j], rings[1][j]]);
    }
    const cracks = rings[2].filter((_, i) => i % 2 === 0).map(([px, py]) => {
      const line: [number, number][] = [[px, py]];
      let a = Math.atan2(py - y, px - x);
      for (let k = 0; k < 4; k++) {
        a += rng.range(-0.5, 0.5);
        const [lx, ly] = line[k];
        line.push([lx + Math.cos(a) * r * 0.24, ly + Math.sin(a) * r * 0.24]);
      }
      return line;
    });
    if (hits.length > 7) hits.shift();
    hits.push({ x, y, shards, cracks, t: 0 });
    calm = 0;
    rewind = false;
    shown = 1;
    shake.hit(0.7);
    dust.burst({ x, y, count: 34, speed: [60, 460], life: [0.3, 0.9], size: [1.5, 5], gravity: 900, spin: [-9, 9], color: ['#fff', '#cfd8dc', '#8fa3ad', '#ffc61a'] });
  };

  const sheet = paper(box, {
    maxDpr: 1.5,
    update(dt) {
      clock += dt;
      calm += dt;
      shake.update(dt);
      dust.update(dt);
      if (!hits.length && clock > 2 && !shown) smash(box.clientWidth * 0.56, box.clientHeight * 0.46);
      if (calm > 5) rewind = true;
      for (const h of hits) h.t = rewind ? h.t - dt * 1.6 : Math.min(LIFE, h.t + dt);
      if (rewind) hits = hits.filter((h) => h.t > 0);
      if (!hits.length) rewind = false;
    },
    render(g) {
      const { width: w, height: h } = sheet;
      const at = fit();
      const photo = () => g.drawImage(image, at.x, at.y, image.width * at.k, image.height * at.k);
      g.save();
      g.translate(shake.x, shake.y);
      photo();
      for (const hit of hits) {
        // 破洞裡是牆後面的黑，邊緣留一圈亮的斷面
        const edge = new Path2D();
        for (const s of hit.shards) {
          s.path.forEach(([px, py], i) => (i ? edge.lineTo(px, py) : edge.moveTo(px, py)));
          edge.closePath();
        }
        g.strokeStyle = 'rgba(240,248,250,.9)';
        g.lineWidth = 3;
        g.lineJoin = 'round';
        g.stroke(edge);
        g.fillStyle = '#14131c';
        g.strokeStyle = '#14131c';
        g.lineWidth = 1;
        g.fill(edge);
        g.stroke(edge);
        g.strokeStyle = 'rgba(250,252,255,.75)';
        g.lineWidth = 1.4;
        g.beginPath();
        for (const line of hit.cracks) line.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
        g.stroke();
      }
      for (const hit of hits) {
        for (const s of hit.shards) {
          const t = hit.t;
          const [x, y] = [s.cx + s.vx * t, s.cy + s.vy * t + 780 * t * t];
          if (y > h + 80) continue;
          g.save();
          g.translate(x, y);
          g.rotate(s.spin * t);
          g.translate(-s.cx, -s.cy);
          g.beginPath();
          s.path.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
          g.closePath();
          g.save();
          g.clip();
          photo();
          g.restore();
          if (t > 0) {
            g.strokeStyle = `rgba(245,250,252,${clamp(t * 6, 0, 0.8)})`;
            g.lineWidth = 1.2;
            g.stroke();
          }
          g.restore();
        }
      }
      drawBits(g, dust, (p, t) => {
        g.globalAlpha = Math.min(1, (1 - t) * 2);
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        g.globalAlpha = 1;
      });
      g.restore();
      if (rewind) {
        // 倒帶的橫紋
        g.fillStyle = 'rgba(255,255,255,.16)';
        for (let i = 0; i < 5; i++) g.fillRect(0, ((clock * 900 + i * 173) % (h + 40)) - 20, w, 2 + (i % 3) * 3);
      }
    },
  });
  onTap(box, (p) => {
    smash(p.x, p.y);
    if (!audible()) return;
    sound.thud({ freq: 70, gain: 0.5 });
    sound.noise({ attack: 0.001, release: 0.4, gain: 0.32, filter: { type: 'highpass', freq: 2400 } });
    for (let i = 0; i < 5; i++) sound.pluck(1400 + Math.random() * 2600, { gain: 0.06, delay: 0.05 + Math.random() * 0.4 });
  });
  return {};
}
