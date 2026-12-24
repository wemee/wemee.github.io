/** 趴著睡的貓和一支放大鏡。鏡片裡彎彎的背是直的；嚇牠一下，放幾倍都是刺 */
import { sound } from '@/lib/kit/sound';
import { createSpring } from '@/lib/kit/juice';
import { audible } from '@/lib/home/hush';
import { Nap } from '@/lib/home/nap';
import { drawCat, drawGlass, frame } from '@/lib/math/calculus/lessons/slope-tangent.draw';
import { PAPER, YELLOW } from '@/lib/math/paper/pen';
import { Plot } from '@/lib/math/paper/plot';
import { onHover, onTap, paper, type Room } from '../room';

/** 整隻貓從哪到哪，烤成一張 */
const CAT = { from: -5, to: 4.6 };
/** 貓趴著的地方離房間底多高（一個單位約是一隻耳朵） */
const FLOOR = 1.3 + 0.32;

export function mount(box: HTMLElement): Room {
  const nap = new Nap();
  const jump = createSpring({ hz: 3.6, damping: 0.32 });
  let view: Plot;
  /** 一身毛要畫幾百根，不能每一格都畫：毛豎多高分十段，換段才重畫一次，像一格一格的動畫 */
  const coat = document.createElement('canvas');
  let drawn = -1;
  box.style.background = PAPER;

  /** 寬的房間看得到整隻，窄的切掉尾巴、臉留著。這裡沒有空格和按鈕要讓位，貓比那一頁大一點 */
  const look = (w: number, h: number) => {
    const whole = w > h * 1.5;
    const [from, to] = whole ? [-4.85, 4.45] : [-3.05, 4.05];
    const unit = Math.min(w / (to - from), h / 4.1);
    // 紙假裝比房間高，放大鏡才會大一號
    Object.assign(view, { w, h: h * (whole ? 1.4 : 1.15), ux: unit, uy: unit, ox: w / 2 - ((from + to) / 2) * unit, oy: h - FLOOR * unit });
    nap.within(whole ? undefined : -1.5);
  };
  const draw = (fur: number, h: number) => {
    drawn = fur;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = (CAT.to - CAT.from) * view.ux;
    coat.width = Math.round(w * ratio);
    coat.height = Math.round(h * ratio);
    const g = coat.getContext('2d')!;
    g.scale(ratio, ratio);
    drawCat(Object.assign(new Plot(g), { w, h, ux: view.ux, uy: view.uy, ox: -CAT.from * view.ux, oy: view.oy }), fur);
  };

  const sheet = paper(box, {
    maxDpr: 2,
    resize: () => (drawn = -1),
    update(dt) {
      nap.step(dt);
      jump.update(dt);
    },
    render(g) {
      const { width: w, height: h } = sheet;
      view ??= new Plot(g);
      look(w, h);
      view.begin();
      g.clearRect(0, 0, w, h);
      view.grid();
      g.save();
      g.translate(0, -Math.max(0, jump.value));
      const fur = Math.ceil(nap.fur * 10 - 0.3) / 10;
      if (fur !== drawn) draw(fur, h);
      g.drawImage(coat, view.px([CAT.from, 0])[0], 0, (CAT.to - CAT.from) * view.ux, h);
      const glass = frame(view, nap);
      drawGlass(view, nap, glass, { measure: 0 });
      // 旋鈕的洞裡是黃的，和那一頁一樣
      g.globalCompositeOperation = 'destination-over';
      g.fillStyle = YELLOW;
      g.beginPath();
      g.arc(...glass.knob, glass.ring / 2 - 1, 0, 7);
      g.fill();
      g.restore();
    },
  });
  onHover(box, (p) => nap.follow(p && view ? view.inv([p.x, p.y])[0] : null));
  onTap(box, () => {
    nap.poke();
    jump.kick(150);
    if (!audible()) return;
    sound.noise({ attack: 0.002, hold: 0.12, release: 0.3, gain: 0.2, filter: { type: 'highpass', freq: 2400 } });
    sound.sweep(420, 980, 0.16, { type: 'sawtooth', gain: 0.06, filter: { freq: 2200 } });
  });
  return { destroy: () => sheet.loop.destroy() };
}
