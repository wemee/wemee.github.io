/** 第 1 課第二幕：馬路就是時間。踩一腳，看你要等多久；叫一萬個人來，看平均停在哪 */
import { createRng, damp, ease, onDrag, reducedMotion, sound } from '@/lib/kit';
import { PENS, createPaper, num, reveal, sfx, type Pt } from '@/lib/math/paper';
import { DAYS, EACH, arrive, buses, visit } from './distributions';
import { busAt, face } from './distributionsArt';

const GAP = 10;

interface Person {
  at: number;
  wait: number;
  gap: number;
  /** 0→1，走到站牌 */
  k: number;
  row: number;
}

export function mountBusStop(): void {
  const rng = createRng();
  const stage = document.querySelector<HTMLElement>('#stop')!;
  const button = (id: string) => document.querySelector<HTMLButtonElement>(id)!;
  let even = false;
  let day: number[] = [];
  let people: Person[] = [];
  /** 最近踩的那一腳，紅線要畫給它看 */
  let me: Person | null = null;
  let line = 0;
  /** 叫人來的時候看了幾天 */
  let days = 0;
  const tally = { random: { n: 0, sum: 0, gap: 0 }, even: { n: 0, sum: 0, gap: 0 } };
  const gapNote = document.querySelector('[data-gap]')!;
  const shown = { random: 0, even: 0 };
  let t = 0;

  const paper = createPaper(stage, {
    grid: 'dots',
    view: { x: [0, 1], y: [0, 1], free: true },
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    label: '一條被切成好幾段的馬路，上面每隔一段時間有一班公車，點馬路就有人站在那裡等車',
    draw,
  });

  /* 版面：馬路切成幾排，一排幾分鐘 */
  const lay = () => {
    const small = paper.w < 600;
    const [rows, per] = small ? [paper.h < 440 ? 3 : 4, 30] : [3, 60];
    const x0 = small ? 16 : 40;
    const x1 = paper.w - paper.covered - (small ? 16 : 34);
    const top = small ? 48 : 78;
    const foot = small ? 128 : 178;
    const gap = (paper.h - top - foot) / (rows - 0.45);
    const s = small ? 0.42 : 0.5;
    const r = small ? 6 : 7.5;
    // 排隊的人往下站，站到下一排的公車頂之前為止
    const queue = Math.max(Math.floor((gap - 58 * s - 20 - r) / (r * 2.05)), 0);
    return { small, rows, per, x0, x1, top, gap, foot, span: rows * per, ux: (x1 - x0) / per, s, r, queue };
  };
  type Lay = ReturnType<typeof lay>;
  const spot = (l: Lay, minute: number): Pt => {
    const r = Math.min(Math.floor(minute / l.per), l.rows - 1);
    return [l.x0 + (minute - r * l.per) * l.ux, l.top + r * l.gap];
  };

  let span = 180;
  function fresh(): void {
    span = lay().span;
    day = buses(rng, span, GAP, even);
    people = [];
    me = null;
    days = 0;
  }

  /** 讓一個人站到路上 */
  function stand({ at, wait, gap }: { at: number; wait: number; gap: number }, k: number): Person {
    // 站在一起的往下排隊
    const l = lay();
    const near = 13 / l.ux;
    const ahead = people.filter((o) => Math.abs(o.at - at) < near && Math.floor(o.at / l.per) === Math.floor(at / l.per)).length;
    const who: Person = { at, wait, gap, k, row: Math.min(ahead, l.queue) };
    people.push(who);
    return who;
  }

  function count({ wait, gap }: { wait: number; gap: number }): void {
    const sum = even ? tally.even : tally.random;
    sum.n++;
    sum.sum += wait;
    sum.gap += gap;
  }

  /** 踩一腳 */
  function come(at: number): void {
    const visitor = { at, ...arrive(day, at) };
    count(visitor);
    me = stand(visitor, reducedMotion() ? 1 : 0);
    line = me.k;
    sfx.tap();
    run();
  }

  /** 往後翻幾天，每天來幾個人，只畫最後一天 */
  function flip(many: number): void {
    const l = lay();
    let last!: ReturnType<typeof visit>;
    for (let i = 0; i < many; i++) (last = visit(rng, l.span, GAP, even)).people.forEach(count);
    const seen = days + many;
    fresh();
    days = seen;
    day = last.day;
    for (const p of last.people) stand(p, 1);
    run();
  }

  /** 人夠多了，平均才停得住，這時候說 10 分鐘才不會打自己的臉 */
  function settled(): void {
    gapNote.textContent = num(tally.random.gap / Math.max(tally.random.n, 1), 1);
    reveal(even ? 'even' : 'ten');
  }

  let running = false;
  function run(): void {
    if (running) return;
    running = true;
    paper.play((dt) => {
      t += dt;
      let busy = false;
      for (const p of people) if (p.k < 1) {
        p.k = Math.min(p.k + dt * 4, 1);
        busy = true;
      }
      if (me && line < 1) {
        const before = line;
        line = Math.min(line + dt / Math.min(0.25 + me.wait * 0.05, 1.4), 1);
        busy = true;
        if (before < 1 && line === 1) {
          sound.tone({ freq: 880, type: 'sine', release: 0.3, gain: 0.12 });
          sound.tone({ freq: 1175, type: 'sine', release: 0.35, gain: 0.1, delay: 0.09 });
        }
      }
      for (const key of ['random', 'even'] as const) {
        const { n, sum } = tally[key];
        const goal = n ? sum / n : 0;
        shown[key] = damp(shown[key], goal, 9, dt);
        if (Math.abs(shown[key] - goal) > 0.01) busy = true;
      }
      if (!busy) return (running = false);
    });
  }

  /* -------------------------------------------- 手 */

  onDrag(paper.canvas, {
    start: (p) => {
      const l = lay();
      const r = Math.round((p.y - l.top - l.gap * 0.08) / l.gap);
      const minute = (p.x - l.x0) / l.ux;
      if (r < 0 || r >= l.rows || minute < -0.5 || minute > l.per + 0.5 || p.y > l.top + (l.rows - 0.6) * l.gap) return false;
      paper.touch();
      come(r * l.per + Math.min(Math.max(minute, 0), l.per - 0.01));
      return false;
    },
  });
  button('#stop-me').addEventListener('click', () => {
    paper.touch();
    come(rng.range(0, span));
  });
  let crowd = 0;
  button('#stop-crowd').addEventListener('click', () => {
    paper.touch();
    clearInterval(crowd);
    fresh();
    if (reducedMotion()) {
      flip(DAYS);
      return settled();
    }
    // 前幾天一天一天看，紅點亂跳；後來一次翻好幾十天，紅點就不動了
    crowd = window.setInterval(() => {
      const many = Math.min(Math.max(Math.round(days * 0.32), 1), DAYS - days);
      flip(many);
      const { n, sum } = even ? tally.even : tally.random;
      // 音高是目前的平均：亂跳，然後停在同一個音
      sound.tone({ freq: 260 * 2 ** (sum / n / 10), type: 'triangle', release: 0.07, gain: 0.08 });
      if (days < DAYS) return;
      clearInterval(crowd);
      settled();
    }, 120);
  });
  const swap = button('#stop-even');
  swap.addEventListener('click', () => {
    paper.touch();
    clearInterval(crowd);
    even = !even;
    swap.textContent = even ? '換回隨便來' : '換成準點';
    sfx.flip();
    fresh();
    paper.redraw();
  });

  /* -------------------------------------------- 畫 */

  function draw(p: typeof paper): void {
    const { g } = p;
    const l = lay();
    if (l.span !== span) fresh();
    // 踩進的那個空檔用螢光筆標出來
    if (me) stretch(l, me.at + me.wait - me.gap, me.at + me.wait, (a, b) => {
      g.save();
      g.globalAlpha = 0.5;
      g.fillStyle = '#ffc61a';
      g.fillRect(a[0], a[1] - 5, b[0] - a[0], 10);
      g.restore();
    });
    for (let r = 0; r < l.rows; r++) {
      const y = l.top + r * l.gap;
      p.ink([[l.x0 - (r ? 0 : 6), y], [l.x1 + (r < l.rows - 1 ? 0 : 6), y]], { width: 2.8, seed: 10 + r });
      g.strokeStyle = PENS.print.color;
      g.lineWidth = 1.2;
      g.beginPath();
      for (let m = 0; m <= l.per; m++) {
        g.moveTo(l.x0 + m * l.ux, y + 3);
        g.lineTo(l.x0 + m * l.ux, y + (m % 10 ? 7 : 12));
      }
      g.stroke();
    }
    for (const at of day) {
      if (at < 0 || at > span) continue;
      const [x, y] = spot(l, at);
      // 排在路尾的車往左停，不要開出紙邊
      const nose = x + 92 * l.s > paper.w - paper.covered - 4 ? -46 : 46;
      busAt(g, x + nose * l.s, y, l.s, 0, me && Math.abs(me.at + me.wait - at) < 1e-6 ? '#ffc61a' : '#fbfcfe');
      p.ink([[x, y], [x, y - 40 * l.s]], { width: 2, seed: 5, taper: 0 });
    }
    if (days && !me) p.text(`第 ${days} 天，一天來 ${EACH} 個人`, p.inv([l.x0, l.small ? 14 : 22]), { pen: 'pencil', size: l.small ? 15 : 18 });
    const { r } = l;
    for (const who of people) {
      const [x, y] = spot(l, who.at);
      const k = ease.outBack(who.k);
      g.save();
      g.globalAlpha = Math.min(who.k * 2, 1);
      g.translate(x, y + 20 + who.row * r * 2.05 - (1 - k) * 26);
      face(g, who === me ? r * 1.25 : r, who.wait, who === me ? PENS.red.color : PENS.ink.color);
      g.restore();
    }
    if (me) {
      const until = me.at + me.wait * line;
      stretch(l, me.at, until, (a, b) => p.ink([a, b], { pen: 'red', width: 5, seed: 3, taper: 0 }));
      const [x, y] = spot(l, Math.min(me.at + (me.wait * line) / 2, span - 0.01));
      if (line > 0.3) p.text(`${num(me.wait * line, 1)} 分`, p.inv([Math.min(Math.max(x, l.x0 + 26), l.x1 - 26), y]), { pen: 'red', size: l.small ? 19 : 24, align: 'center', dy: -(l.small ? 34 : 44) });
    }
    ruler(l);
  }

  /** 一段時間可能跨到下一排，切開來畫 */
  function stretch(l: Lay, from: number, to: number, paint: (a: Pt, b: Pt) => void): void {
    for (let r = 0; r < l.rows; r++) {
      const a = Math.max(from, r * l.per);
      const b = Math.min(to, (r + 1) * l.per);
      if (b <= a) continue;
      const y = l.top + r * l.gap;
      paint([l.x0 + (a - r * l.per) * l.ux, y], [l.x0 + (b - r * l.per) * l.ux, y]);
    }
  }

  /** 最下面一把尺：到目前為止平均等了幾分鐘 */
  function ruler(l: Lay): void {
    const p = paper;
    const y = p.h - l.foot + (l.small ? 42 : 58);
    const to = (m: number) => l.x0 + ((l.x1 - l.x0) * m) / 15;
    const size = l.small ? 16 : 20;
    p.ink([[l.x0, y], [l.x1, y]], { pen: 'pencil', width: 1.8, seed: 40 });
    for (let m = 0; m <= 15; m += 5) {
      p.ink([[to(m), y - 6], [to(m), y + 6]], { pen: 'pencil', width: 1.8, seed: 41 + m, taper: 0 });
      p.text(String(m), p.inv([to(m), y + 19]), { pen: 'pencil', size: l.small ? 15 : 17, align: 'center' });
    }
    p.text('平均等幾分鐘', p.inv([l.x0, y - (l.small ? 20 : 26)]), { pen: 'pencil', size: l.small ? 15 : 17 });
    for (const [key, name, pen] of [['even', '準點', 'green'], ['random', '隨便來', 'red']] as const) {
      const { n, sum } = tally[key];
      if (!n) continue;
      const x = Math.min(to(shown[key]), l.x1 - 4);
      p.dot(p.inv([x, y]), { pen, r: l.small ? 7 : 9, seed: 7 });
      p.text(`${name} ${num(sum / n, 1)}`, p.inv([Math.max(x, l.x0 + (l.small ? 142 : 172)), y]), { pen, size, dy: -(size + 4), align: x > l.x1 - 60 ? 'right' : 'center' });
    }
  }

  fresh();
  paper.refit();
  let next = 0.8;
  paper.attract((at) => {
    if (at < next) return;
    next = at + 2.6;
    if (people.length >= 6) fresh();
    come(rng.range(0, span));
  });
}
