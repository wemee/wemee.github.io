/** 十個數字站在黑板上緣，黑板上寫著一個 4。點一下，9 的手伸下來補一筆，大家就改口說是 9；再點，4 拿板擦搶回去 */
import { sound } from '@/lib/kit/sound';
import { clamp, createParticles, createSpring, damp } from '@/lib/kit/juice';
import { audible } from '@/lib/home/hush';
import { FOUR, ODDS, PATCH, shout, T, Turncoat } from '@/lib/home/turncoat';
import { BOARD, STROKE_WIDTH } from '@/lib/digits/ink';
import { reach } from '@/lib/digits/reach';
import { drawArm, drawBoard, drawEraser, drawGhost } from '@/pages/tools/digit-recognition/_board';
import { createChalk, createGrain, type Chalk } from '@/pages/tools/digit-recognition/_chalk';
import { centerOf, createCrew, drawMember, heightOf, INK, stretch, type Stand } from '@/pages/tools/digit-recognition/_crew';
import { onHover, onTap, paper, type Room } from '../room';

const make = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
/** 那個 4 連同要補的一筆在黑板座標裡佔多大、中心在哪（含筆畫粗細） */
const GLYPH = { w: 101, h: 168, x: 140, y: 139 };
/** 補的那一筆的頭、尾、中間 */
const [AX, AY, BX, BY] = [...PATCH.slice(0, 2), ...PATCH.slice(-2)];
const SPOT = { x: (AX + BX) / 2, y: (AY + BY) / 2 };

export function mount(box: HTMLElement): Room {
  const rules = new Turncoat();
  const crew = createCrew();
  const dust = createParticles(60);
  const grains = createGrain(make);
  const pop = createSpring({ value: 1, hz: 5, damping: 0.4 });
  let stand: Stand;
  let back: HTMLCanvasElement;
  let written: HTMLCanvasElement;
  let chalk: Chalk;
  /** 黑板座標的原點在哪、一單位幾 px */
  let slate = { x: 0, y: 0, k: 1 };
  let time = 0;
  /** 兩隻手各伸出去多少 */
  const arms = { 4: 0, 9: 0 };
  let drawn = 0;
  let pointer: { x: number; y: number } | null = null;
  let glance = { x: 0, y: 0, left: 0 };

  const px = (x: number, y: number) => ({ x: slate.x + x * slate.k, y: slate.y + y * slate.k });
  const rewrite = () => {
    chalk.clear();
    for (const s of FOUR) chalk.stroke(s);
    drawn = 0;
  };
  /** 補的那一筆寫到第幾個點 */
  const patch = (n: number) => {
    if (n <= drawn) return;
    chalk.stroke(PATCH.slice(0, n * 2), Math.max(1, drawn));
    drawn = n;
    chalk.show(written.getContext('2d')!);
  };
  const vote = () => {
    const odds: Record<number, number> = ODDS[rules.said];
    for (const m of crew) {
      m.odds = odds[m.digit] ?? 0;
      m.height.target = stretch(m.odds);
    }
  };
  const flipped = () => {
    if (rules.said === 9) patch(PATCH.length / 2);
    else {
      rewrite();
      chalk.show(written.getContext('2d')!);
    }
    vote();
    const [now, was] = [crew[rules.said], crew[rules.said === 9 ? 4 : 9]];
    now.height.kick(5);
    now.hopSpeed = 150;
    was.height.kick(-6);
    was.shame = 1.5;
    pop.value = 0.3;
    pop.velocity = 9;
    if (!audible()) return;
    const freq = rules.said === 9 ? 659 : 330;
    sound.tone({ freq: freq * 0.9, to: freq, glide: 0.05, type: 'sawtooth', release: 0.22, gain: 0.09, filter: { freq: 2200, to: 500, q: 4 } });
    sound.tone({ freq: freq / 2, type: 'triangle', release: 0.2, gain: 0.12 });
  };
  vote();
  for (const m of crew) m.height.value = m.height.target;

  const sheet = paper(box, {
    maxDpr: 2,
    resize() {
      const [w, h] = [box.clientWidth, box.clientHeight];
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const frame = clamp(w * 0.03, 10, 16);
      const slot = Math.min(w / 10.3, h * 0.2);
      const floor = Math.round(clamp(slot * 3.6, h * 0.3, h * 0.4));
      const fat = slot < 48 ? 1.34 : 1.1;
      stand = { floor: floor + 2, left: (w - slot * 10) / 2, slot, fat, squat: Math.min(slot * 1.05, floor * 0.42), tall: Math.min(floor - 22, slot * 3) };
      back = make(w * ratio, h * ratio);
      const g = back.getContext('2d')!;
      g.scale(ratio, ratio);
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      // 黑板往左右和下面都超出去，和底下的門牌接成一片
      drawBoard(g, { board: { x: -frame, y: floor, w: w + frame * 2, h: h - floor + frame * 2 }, frame, ledge: frame, slate: null, seams: [] });
      const [top, tall] = [floor + frame, h - floor - frame];
      const k = Math.min((tall * 0.92) / GLYPH.h, (w * 0.5) / GLYPH.w);
      slate = { k, x: w / 2 - GLYPH.x * k, y: top + tall / 2 - GLYPH.y * k };
      const side = Math.round(BOARD * k * ratio);
      written = make(side, side);
      chalk = createChalk(make, grains, side, ratio / 1.4);
      const n = drawn;
      rewrite();
      chalk.show(written.getContext('2d')!);
      patch(rules.said === 9 ? PATCH.length / 2 : n);
    },
    update(dt) {
      time += dt;
      const { said, stroke } = rules;
      if (rules.step(dt)) flipped();
      else if (rules.mover === 9 && said === 4 && stroke > 0) {
        patch(Math.ceil((rules.stroke * PATCH.length) / 2));
        const p = px(PATCH[drawn * 2 - 2], PATCH[drawn * 2 - 1]);
        dust.burst({ ...p, count: 1, angle: Math.PI / 2, spread: 1.8, speed: [20, 110], life: [0.3, 0.8], size: [1.4, 3.2], gravity: 320, color: '#f6f4ea' });
      }
      dust.update(dt);
      pop.update(dt);
      for (const n of [4, 9] as const) {
        const out = rules.reaching === n || (n === 9 && rules.begging);
        arms[n] = clamp(arms[n] + (out ? dt / T.out : -dt / T.back), 0, 1);
      }
      glance.left -= dt;
      if (glance.left < 0) glance = { x: Math.random(), y: Math.random(), left: 1 + Math.random() * 2 };
      for (const m of crew) {
        m.height.update(dt);
        m.shame = Math.max(0, m.shame - dt);
        const lead = m.digit === rules.said;
        m.glow += ((lead ? 1 : 0) - m.glow) * Math.min(1, dt * 20);
        m.lean.target = m.shame ? (m.digit < 5 ? -0.14 : 0.14) : 0;
        m.lean.update(dt);
        m.hop += m.hopSpeed * dt;
        m.hopSpeed -= 1100 * dt;
        if (m.hop <= 0) m.hop = m.hopSpeed = 0;
        m.blink -= dt;
        if (m.blink < -0.13) m.blink = 1.5 + Math.random() * 4;
        m.lids = damp(m.lids, m.shame ? 0.35 : lead || rules.since < 2 || (m.digit === 9 && rules.begging) ? 1 : 0.62, 9, dt);
      }
    },
    render(g) {
      const { width: w, height: h } = sheet;
      g.drawImage(back, 0, 0, w, h);
      g.drawImage(written, slate.x, slate.y, BOARD * slate.k, BOARD * slate.k);
      const spot = px(SPOT.x, SPOT.y);
      const busy = rules.mover || rules.begging || rules.since < 1.4;
      const eyes = busy ? spot : (pointer ?? { x: glance.x * w, y: h * (0.4 + glance.y * 0.6) });
      for (const m of crew) {
        const blink = m.blink < 0 ? 0 : 1;
        drawMember(g, { ...m, lids: m.lids * blink }, stand, m.shame ? { x: centerOf(stand, m.digit), y: h * 9 } : eyes);
      }
      hands(g, spot);
      dust.each((p, t) => {
        g.globalAlpha = (1 - t) * 0.85;
        g.fillStyle = p.color;
        g.fillRect(p.x, p.y, p.size, p.size);
      });
      g.globalAlpha = 1;
      speech(g, w);
    },
  });

  function hands(g: CanvasRenderingContext2D, spot: { x: number; y: number }) {
    const size = clamp(BOARD * slate.k * 0.068, 19, 32);
    const from = (n: 4 | 9) => ({ x: centerOf(stand, n) + (n < 5 ? 1 : -1) * stand.slot * 0.1, y: stand.floor - heightOf(stand, crew[n]) * 0.42 });
    const [a, b] = [px(AX, AY), px(BX, BY)];
    const width = STROKE_WIDTH * slate.k;
    if (arms[9] > 0) {
      const begging = rules.begging || (rules.mover === 9 && rules.at < T.out);
      if (begging) {
        g.globalAlpha = clamp(arms[9] * 1.5 - 0.5, 0, 1);
        drawGhost(g, a.x, a.y, b.x, b.y, width, time * 0.8);
        g.globalAlpha = 1;
      }
      // 求情的時候指頭來回比，動手的時候跟著那一筆走
      const t = begging ? 0.5 - 0.5 * Math.cos(time * 3.4) * (rules.mover ? 0 : 1) : rules.said === 9 ? 1 : rules.stroke;
      const f = from(9);
      drawArm(g, reach(f.x, f.y, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - width * 0.4, size), size, arms[9]);
    }
    if (arms[4] > 0) {
      const rub = rules.mover === 4 && rules.said === 9 ? Math.sin(rules.stroke * Math.PI * 4) : 0;
      const f = from(4);
      const [x, y] = [spot.x + rub * width * 0.9, spot.y + Math.abs(rub) * width * 0.3];
      const way = reach(f.x, f.y, x, y, size);
      if (arms[4] > 0.92 || rules.reaching !== 4) {
        const [hx, hy] = way.curve.slice(-2);
        const k = arms[4];
        drawEraser(g, f.x + (hx - f.x) * k, f.y + (hy - f.y) * k + size * 1.75, size * 2.6, rub * 0.14);
      }
      drawArm(g, way, size, arms[4], true);
    }
  }

  /** 最有把握的那個喊的話，貼在它頭旁邊 */
  function speech(g: CanvasRenderingContext2D, w: number) {
    const m = crew[rules.said];
    const size = clamp(w * 0.068, 20, 34);
    const right = m.digit < 5;
    const x = centerOf(stand, m.digit) + (right ? 1 : -1) * stand.slot * (stand.fat > 1.2 ? 0.66 : 0.5);
    const y = stand.floor - stand.tall + size * 0.6;
    g.save();
    g.translate(x, y);
    g.scale(pop.value, pop.value);
    g.fillStyle = INK;
    g.textAlign = right ? 'left' : 'right';
    g.textBaseline = 'middle';
    g.font = `900 ${size}px 'Home Black', 'PingFang TC', sans-serif`;
    g.fillText(shout(rules.said), 0, 0);
    g.font = `900 ${size * 0.66}px 'Home Black', 'PingFang TC', sans-serif`;
    g.fillText(`${Math.round((ODDS[rules.said] as Record<number, number>)[rules.said] * 100)}%`, 0, size * 1.12);
    g.restore();
  }

  const touch = () => {
    const before = rules.said;
    rules.touch();
    if (rules.said !== before) flipped();
    else if (audible()) sound.click({ freq: rules.mover === 9 ? 700 : 420, gain: 0.16 });
    // 點下去的那一刻，要動手的那個先跳起來
    const m = crew[rules.mover || rules.said];
    if (m.hop <= 0) m.hopSpeed = Math.max(m.hopSpeed, 120);
  };
  onTap(box, touch);
  onHover(box, (p) => (pointer = p));
  // 手指劃一筆也算：劃遠了瀏覽器不會再送 click
  let from: { x: number; y: number } | null = null;
  box.addEventListener('pointerdown', (e) => (from = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }));
  box.addEventListener('pointerup', (e) => {
    if (from && Math.abs(e.clientX - from.x) > 24) touch();
    from = null;
  });
  return { destroy: () => sheet.loop.destroy() };
}
