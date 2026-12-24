/** 柏青哥一台。手放上去就是一面 X 光，看得到牠演的是哪一齣、籤早就抽好了 */
import { createPainter, type Anim, type Layout } from '@/lib/games/pachinko/draw/scene';
import { CX, CY, R } from '@/lib/games/pachinko/physics';
import { createSession, OPENING, type Session } from '@/lib/games/pachinko/session';
import { damp, createSpring } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { onHover, onTap, paper, type Room } from '../room';

export function mount(box: HTMLElement): Room {
  const painter = createPainter((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }));
  const anim: Anim = { tulip: 0, attacker: 0, wings: 0, pocket: 0, pulse: 0, shown: 250, still: false };
  let clock = 0;
  const session: Session = createSession({
    machine: 'digipachi',
    seed: OPENING.digipachi.seed,
    onEvent(event) {
      if (event.type === 'pay' && event.port === 'start') {
        anim.pocket = 1;
        if (clock && audible()) sound.pluck('E5', { gain: 0.16 });
      }
      if (event.type === 'ticket') anim.pulse = 1;
      if (event.type === 'board' && event.event.type === 'pin' && clock && audible()) sound.click({ freq: 2600 + Math.random() * 900, gain: 0.03, id: 'pin', gap: 40 });
    },
  });
  for (let i = 0; i < OPENING.digipachi.skip; i++) session.step();
  let layout: Layout;
  const lens = { x: 0, y: 0 };
  let to: { x: number; y: number } | null = null;
  const size = createSpring({ hz: 2.6, damping: 0.62 });
  const film = document.createElement('canvas');

  const sheet = paper(box, {
    maxDpr: 2,
    resize() {
      const [w, h] = [box.clientWidth, box.clientHeight];
      const wide = w > h;
      const d = Math.min(w * 0.93, h * 0.98 - (wide ? 0 : 22));
      const k = d / (2 * R);
      const cy = wide ? h / 2 : h / 2 + 6;
      layout = {
        w, h, wide: false, k, bx: w / 2 - CX * k, by: cy - CY * k, unit: 1,
        // 珠盤和招牌推到畫面外，這一間只看盤面
        tray: { x: 0, y: h + 300, w: d, h: 30 }, sign: { x: 0, y: -300, w: 10, h: 10 }, panel: { x: 0, y: h + 300, w: 10, h: 10 },
      };
      const dpr = Math.min(devicePixelRatio || 1, 2);
      film.width = Math.round(w * dpr);
      film.height = Math.round(h * dpr);
      lens.x ||= w * 0.3;
      lens.y ||= h * 0.4;
    },
    update(dt) {
      clock += dt;
      if (session.broke) session.core.insert();
      session.step();
      const { open } = session.board;
      anim.pulse = Math.max(0, anim.pulse - dt * 1.4);
      anim.pocket = Math.max(0, anim.pocket - dt * 3);
      anim.tulip = damp(anim.tulip, Number(open.tulip ?? false), 10, dt);
      anim.attacker = damp(anim.attacker, Number(open.attacker ?? false), 10, dt);
      // 沒人碰的時候每隔一陣子自己照一下，看得出後面還有東西
      const peek = clock % 9 > 6.4;
      size.target = to ? 1 : peek ? 0.72 : 0;
      size.update(dt);
      const goal = to ?? { x: sheet.width * (0.5 + 0.2 * Math.sin(clock)), y: sheet.height * (0.42 + 0.1 * Math.cos(clock * 1.3)) };
      lens.x = damp(lens.x, goal.x, 14, dt);
      lens.y = damp(lens.y, goal.y, 14, dt);
    },
    render(g, alpha) {
      const dpr = sheet.canvas.width / sheet.width;
      painter.face(g, layout, dpr, session, anim, clock, alpha, true);
      const r = Math.min(sheet.width, sheet.height) * 0.3 * size.value;
      if (r < 3) return;
      const f = film.getContext('2d')!;
      f.setTransform(dpr, 0, 0, dpr, 0, 0);
      painter.film(f, layout, dpr, session, anim, clock, alpha, true);
      g.save();
      g.beginPath();
      g.arc(lens.x, lens.y, r, 0, 7);
      g.clip();
      g.drawImage(film, 0, 0, sheet.width, sheet.height);
      g.restore();
      g.lineWidth = 6;
      g.strokeStyle = '#fff6df';
      g.beginPath();
      g.arc(lens.x, lens.y, r, 0, 7);
      g.stroke();
      g.lineWidth = 1.5;
      g.strokeStyle = 'rgba(42,13,16,.6)';
      g.beginPath();
      g.arc(lens.x, lens.y, r + 4, 0, 7);
      g.stroke();
    },
  });
  onHover(box, (p, e) => {
    if (p) to = p;
    else if (e.pointerType === 'mouse') to = null;
  });
  // 手指點一下就把鏡片放在那裡，再點鏡片裡面就收起來
  onTap(box, (p) => {
    if (matchMedia('(hover: hover)').matches) return;
    to = to && Math.hypot(p.x - lens.x, p.y - lens.y) < 40 ? null : p;
  });
  return { destroy: () => sheet.loop.destroy() };
}
