/** 同一杯果汁，左邊沒加效果、右邊全加。中間那條線可以拖，兩邊是同一拍、同一個物理 */
import { common, drawAwning, drawCounter, drawWall, FLAVORS, INK, JAR, jarHalf, SPLATS, sprites, type Face } from '@/lib/games/phaser/games/demo/art';
import { clamp, createParticles, createShake, damp, ease } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { drawBits, onHover, paper, type Room } from '../room';

type G = CanvasRenderingContext2D;
/** 一拍幾秒：水果飛過來、被打、掉進杯子 */
const BEAT = 1.15;
/** 打中的那一刻在一拍的哪裡 */
const HIT = 0.5;

export function mount(box: HTMLElement): Room {
  let u = 60;
  let flavor = 0;
  let clock = 0;
  let count = 0;
  let cut = 0;
  let goal: number | null = null;
  let level = 0.18;
  let hitAt = -9;
  let backs: HTMLCanvasElement[] = [];
  let gray: HTMLCanvasElement;
  const shake = createShake({ max: 9 });
  const juice = createParticles(120);
  const splats: { x: number; y: number; a: number; s: number; i: number; flavor: number; born: number }[] = [];
  let art = sprites(0);
  let stains: HTMLCanvasElement[] = [];

  const spots = () => {
    const { width: w, height: h } = { width: box.clientWidth, height: box.clientHeight };
    const counter = h - u * 0.5;
    return { w, h, counter, hero: { x: w * 0.27, y: counter }, hit: { x: w * 0.27 + u * 1.75, y: h * 0.47 }, jar: { x: w - u * 1.15, y: counter } };
  };
  const layer = (paint: (g: G) => void, w = box.clientWidth, h = box.clientHeight) => {
    const c = Object.assign(document.createElement('canvas'), { width: Math.ceil(w * 2), height: Math.ceil(h * 2) });
    const g = c.getContext('2d')!;
    g.scale(2, 2);
    paint(g);
    return c;
  };
  const dress = () => {
    art = sprites(flavor);
    // 噴濺的形狀是白的，先染成這一杯的顏色
    stains = Array.from({ length: SPLATS }, (_, i) => layer((g) => {
      g.translate(u, u);
      g.scale(u, u);
      common[`splat${i}`].draw(g);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = FLAVORS[flavor][i % 3 === 2 ? 'deep' : 'juice'];
      g.fillRect(-2, -2, 4, 4);
    }, u * 2, u * 2));
  };
  const hit = () => {
    const { hit: at } = spots();
    hitAt = clock;
    count++;
    level = Math.min(1, level + 0.11);
    shake.hit(0.5);
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * 6.3;
      splats.push({ x: at.x + Math.cos(a) * u * (0.5 + Math.random()), y: at.y + Math.sin(a) * u * (0.4 + Math.random() * 0.8), a, s: 0.5 + Math.random() * 0.8, i: Math.floor(Math.random() * SPLATS), flavor, born: clock });
    }
    if (splats.length > 14) splats.splice(0, 3);
    const { juice: j, light, deep } = FLAVORS[flavor];
    juice.burst({ x: at.x, y: at.y, count: 20, angle: -0.5, spread: 2.2, speed: [u * 2, u * 7], life: [0.4, 0.9], size: [3, 9], gravity: u * 14, color: [j, light, deep] });
    if (audible() && cut < box.clientWidth * 0.9) {
      sound.thud({ gain: 0.4 });
      sound.noise({ attack: 0.002, release: 0.16, gain: 0.2, filter: { type: 'bandpass', freq: 900, q: 0.7 } });
      sound.pluck(['C4', 'E4', 'G4', 'A4'][count % 4], { gain: 0.14 });
    }
  };

  const sheet = paper(box, {
    maxDpr: 2,
    resize() {
      const [w, h] = [box.clientWidth, box.clientHeight];
      u = Math.min(w / 5.9, h / 4.4);
      cut ||= w * 0.2;
      backs = FLAVORS.map((_, i) => layer((g) => {
        drawWall(g, w, h, u, i);
        const { counter } = spots();
        g.save();
        g.translate(0, counter);
        drawCounter(g, w, h - counter + 2, u);
        g.restore();
        drawAwning(g, w, u * 0.74, u, i);
      }));
      gray = layer((g) => {
        g.fillStyle = '#c4c4c4';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#b6b6b6';
        for (let x = 0; x < w; x += u) g.fillRect(x, 0, 1, h);
        for (let y = 0; y < h; y += u) g.fillRect(0, y, w, 1);
        g.fillStyle = '#a3a3a3';
        g.fillRect(0, spots().counter, w, h);
      });
      dress();
    },
    update(dt) {
      const before = (clock / BEAT) % 1;
      clock += dt;
      const now = (clock / BEAT) % 1;
      if (before < HIT && now >= HIT) hit();
      if (now < before && level >= 1) {
        // 滿了就換一種水果
        level = 0.1;
        flavor = (flavor + 1) % FLAVORS.length;
        splats.length = 0;
        dress();
      }
      shake.update(dt);
      juice.update(dt);
      cut = damp(cut, goal ?? sheet.width * (0.21 + 0.13 * Math.sin(clock * 0.7)), 12, dt);
    },
    render(g) {
      const { w, h, counter, hero, hit: at, jar } = spots();
      const t = (clock / BEAT) % 1;
      // 兩邊共用的運動：飛進來 → 停在拳頭上 → 拋進杯子
      const p = t < HIT
        ? { x: at.x + (1 - t / HIT) * w * 0.12 - u * 0.1, y: -u + (at.y + u) * (t / HIT), a: (1 - t / HIT) * -2.4, whole: true }
        : (() => { const k = (t - HIT) / (1 - HIT); return { x: at.x + (jar.x - at.x) * k, y: at.y - Math.sin(k * Math.PI) * u * 0.7 + (jar.y - u * 1.6 - at.y) * k * k, a: k * 5, whole: false }; })();
      const ago = clock - hitAt;
      const punch = clamp(1 - Math.abs(ago - 0.04) / 0.22, 0, 1);
      const kj = Math.min(h * 0.5, u * 2.5) / JAR.height;

      g.drawImage(gray, 0, 0, w, h);
      g.fillStyle = '#8b8b8b';
      g.fillRect(hero.x - u * 0.55, counter - u * 2.6, u * 1.1, u * 2.6);
      g.fillStyle = '#6f6f6f';
      g.fillRect(hero.x, at.y - u * 0.2, u * 0.7 + punch * (at.x - hero.x - u * 1.1), u * 0.42);
      g.fillRect(p.x - u * 0.45, p.y - u * 0.45, u * 0.9, u * 0.9);
      g.fillStyle = '#8b8b8b';
      g.fillRect(jar.x - jarHalf(0.5) * kj, counter - level * JAR.height * kj, jarHalf(0.5) * kj * 2, level * JAR.height * kj);
      g.strokeStyle = '#6a6a6a';
      g.lineWidth = 2;
      g.strokeRect(jar.x - jarHalf(0.5) * kj, counter - JAR.height * kj, jarHalf(0.5) * kj * 2, JAR.height * kj);

      g.save();
      g.beginPath();
      g.rect(cut, 0, w - cut, h);
      g.clip();
      g.translate(shake.x, shake.y);
      g.drawImage(backs[flavor], 0, 0, w, h);
      for (const s of splats) {
        const grow = ease.outBack(clamp((clock - s.born) / 0.14, 0, 1));
        const slide = Math.min(1.4, clock - s.born) * u * 0.12;
        g.save();
        g.translate(s.x, s.y + slide);
        g.rotate(s.a);
        g.scale(s.s * grow, s.s * grow);
        g.drawImage(stains[s.i], -u, -u, u * 2, u * 2);
        g.restore();
      }
      const put = (draw: (g: G) => void, x: number, y: number, k = u, a = 0, sx = 1, sy = 1) => {
        g.save();
        g.translate(x, y);
        g.rotate(a);
        g.scale(k * sx, k * sy);
        draw(g);
        g.restore();
      };
      // 杯子
      put(common.jarBack.draw, jar.x, counter - JAR.base * kj * 0.4, kj);
      const { juice: j, light } = FLAVORS[flavor];
      const top = counter - JAR.base * kj * 0.4;
      const wave = Math.max(0, 1 - ago / 0.7) * Math.sin(ago * 22) * u * 0.1;
      const hj = level * (JAR.height - 0.3) * kj;
      g.fillStyle = j;
      g.beginPath();
      g.moveTo(jar.x - (JAR.bottom - 0.05) * kj, top - 2);
      g.lineTo(jar.x - (jarHalf(level * 0.9) - 0.06) * kj, top - hj + wave);
      g.quadraticCurveTo(jar.x, top - hj - wave * 2, jar.x + (jarHalf(level * 0.9) - 0.06) * kj, top - hj - wave);
      g.lineTo(jar.x + (JAR.bottom - 0.05) * kj, top - 2);
      g.fill();
      g.fillStyle = light;
      g.fillRect(jar.x - JAR.bottom * kj * 0.72, top - hj + u * 0.16, u * 0.1, hj * 0.6);
      put(common.jarFront.draw, jar.x, top, kj);
      // 頭家娘
      const bob = Math.sin(clock * (Math.PI * 2) / BEAT) * 0.02;
      const lean = punch * 0.1;
      const mood: Face = ago < 0.3 ? 'hit' : ago < 0.62 ? 'great' : clock % 3 < 0.12 ? 'blink' : 'idle';
      const hx = hero.x - u * 0.1;
      put(art.body.draw, hx, counter - u * 1.12, u * 0.92, lean, 1 + bob, 1 - bob);
      put(art[`head-${mood}`].draw, hx + lean * u * 2, counter - u * 1.86 - bob * u, u * 0.92, lean * 0.8);
      // 水果
      const squash = p.whole ? 1 : 1 + Math.max(0, 0.4 - (t - HIT) * 3);
      put(art[p.whole ? 'whole' : 'cut'].draw, p.x, p.y, u * 0.96, p.a, squash, 1 / squash);
      drawBits(g, juice, (q, k) => {
        g.fillStyle = q.color;
        g.beginPath();
        g.arc(0, 0, q.size * (1 - k * 0.6), 0, 7);
        g.fill();
      });
      if (ago < 0.09) put(common.star.draw, at.x + u * 0.1, at.y, u * 0.85, count);
      // 拳頭
      const fx = hx + u * 0.82 + punch * (at.x - hx - u * 1.25);
      const fy = at.y + (1 - punch) * u * 0.75;
      g.lineCap = 'round';
      for (const [width, color] of [[0.44, INK], [0.33, '#f3b58c']] as const) {
        g.strokeStyle = color;
        g.lineWidth = u * width;
        g.beginPath();
        g.moveTo(hx + u * 0.42, counter - u * 1.0);
        g.quadraticCurveTo(hx + u * 0.5, fy + u * 0.4, fx - u * 0.2, fy);
        g.stroke();
      }
      put(common.fist.draw, fx, fy, u * (0.9 + punch * 0.25), punch * -0.1);
      g.restore();

      g.fillStyle = INK;
      g.fillRect(cut - 2.5, 0, 5, h);
      g.beginPath();
      g.arc(cut, h * 0.8, 21, 0, 7);
      g.fill();
      g.fillStyle = '#fff';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(cut + s * 14, h * 0.8);
        g.lineTo(cut + s * 5, h * 0.8 - 7);
        g.lineTo(cut + s * 5, h * 0.8 + 7);
        g.fill();
      }
    },
  });
  onHover(box, (p, e) => {
    if (p) goal = clamp(p.x, 0, sheet.width);
    else if (e.pointerType === 'mouse') goal = null;
  });
  box.style.cursor = 'ew-resize';
  return { destroy: () => sheet.loop.destroy() };
}
