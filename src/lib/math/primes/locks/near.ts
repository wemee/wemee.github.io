/**
 * 展品四：兩個質數靠太近。從平方根那根柱子出發，走一格試一次，燈亮就是中了。
 * 靠太近的那把九格就亮；好好挑的那把，走到天亮也沒有燈。
 */
import { clamp, ease, lerp, sound } from '@/lib/kit';
import { NIGHT, box, lamp, person, text } from '../night';
import { BODY, HOOP, hall, lock } from './draw';
import { FAR, NEAR } from './keys';
import { $, grow, openRoom, type Room } from '../room';
import { fermat, fermatSteps, rough } from './rsa';

const GOOD = FAR.p * FAR.q;
/** 沒人碰的時候自己走到第幾格 */
const SHOW_TO = 5;
/** 好好挑的那把，跑幾秒就認輸 */
const RUN = 4;

export function near(root: HTMLElement) {
  const status = $(root, '.status'), step = $<HTMLButtonElement>(root, '.main'), swap = $<HTMLButtonElement>(root, '.swap'), foot = $(root, '.foot');
  let good = false;
  let walker = fermat(NEAR);
  let tried = 0, pos = 0, before = 0, idle = 0;
  let found: [string, string] | null = null;
  let open = 0, floor = 0, same = 0;
  /** 開鎖之後過了幾秒。一路連點過來的人，手停下來之前不要把鎖收走 */
  let since = 0;
  /** 好好挑的那把：用跑的，跑了幾秒 */
  let run = -1;

  const tell = (s: string) => { status.textContent = s; };
  function face() {
    step.textContent = found ? '走回去再試' : good ? (run >= 0 ? '不跑了' : '用跑的') : '往前一格';
    swap.textContent = good ? '換靠太近的' : '換好好挑的';
  }
  function reset(to: boolean) {
    good = to;
    walker = fermat(good ? GOOD : NEAR);
    tried = pos = before = 0;
    found = null;
    open = since = 0;
    run = -1;
    tell(good ? '這把的兩個質數是分開隨便挑的，隔得很遠。跑跑看，看燈在哪裡。' : '這把也是 617 位。從平方根開始，走一格試一次，燈亮就中了。');
    face();
  }

  function walk() {
    if (found || good) return;
    const hit = walker.try();
    tried++;
    if (!hit) {
      sound.tone({ freq: 196, type: 'triangle', release: 0.12, gain: 0.12 });
      tell(`第 ${tried} 格，沒中。`);
      return;
    }
    found = [String(hit[0]), String(hit[1])];
    same = [...found[0]].findIndex((d, i) => d !== found![1][i]);
    sound.thud({ freq: 110 });
    sound.chord(['G4', 'C5', 'E5', 'G5'], { strum: 0.05 });
    tell(`第 ${tried} 格就中。兩個質數都是 ${found[0].length} 位，前面 ${same} 位一模一樣，靠得太近了。`);
    face();
  }

  function stop() {
    run = -1;
    const far = String(fermatSteps(FAR.p, FAR.q));
    tell(`走了 ${rough(tried)}格，一盞都沒亮。這把是我做的，所以我知道燈在第 ${far[0]}.${far[1]}×10${[...String(far.length - 1)].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')} 格。`);
    face();
  }

  step.addEventListener('click', () => {
    room.touched = true;
    if (found) { if (since > 0.8) reset(false); return; }
    if (!good) return walk();
    if (run >= 0) return stop();
    run = 0;
    tell('跑起來了。');
    face();
  });
  swap.addEventListener('click', () => { room.touched = true; reset(!good); });
  root.addEventListener('keydown', (e) => { if (e.code === 'ArrowRight' && !good) { e.preventDefault(); room.touched = true; walk(); } });

  const room: Room = openRoom(root, {
    resize(room) { floor = room.at(foot).y - 58; },
    update(dt) {
      before = pos;
      if (run >= 0) {
        run += dt;
        // 每一幀認真試 6 毫秒，剩下的時間留給畫面
        for (const until = performance.now() + 6; performance.now() < until; ) for (let i = 0; i < 200; i++, tried++) walker.try();
        pos = tried;
        sound.tone({ freq: 140 + (Math.floor(run * 12) % 2) * 30, type: 'triangle', release: 0.04, gain: 0.08, id: 'run', gap: 80 });
        if (run > RUN) stop();
      } else pos = room.calm ? tried : pos + clamp(tried - pos, -9 * dt, 9 * dt);
      if (found && pos > tried - 0.2) { open = grow(open, dt, 0.3, room.calm); since += dt; }
      if (!room.touched && !room.calm && !good && tried < SHOW_TO) {
        idle += dt;
        if (idle > 0.75) { idle = 0; walk(); }
      }
    },
    draw(room) {
      const { g, w, h } = room, u = clamp(h / 800, 0.72, 1);
      const gap = Math.min(92, (w - 70) / 9.6), left = w < 700 ? 46 : w / 2 - gap * 4.6;
      const at = Math.max(0, lerp(before, pos, 1) - 9), x = (i: number) => left + (i - at) * gap;
      const top = w < 700 ? 140 : 100, s = Math.min(w * 0.46, (floor - top - 226 * u) / (BODY + HOOP + 0.16), 250);
      hall(g, w, h, floor, [{ x: w / 2, r: s * 0.8, glow: found ? 0 : 0.6 }]);
      const under = top + s * (BODY + HOOP + 0.16);
      lock(g, w / 2, under, s, { metal: found ? 'brass' : 'steel', open: ease.outBack(open), digits: String(good ? GOOD : NEAR) });
      if (at < 1) {
        box(g, x(0) - 3, floor - 74 * u, 6, 74 * u, NIGHT.steel);
        const plate = Math.min(46, gap * 0.8);
        box(g, x(0) - plate / 2, floor - 102 * u, plate, 34 * u, NIGHT.cream);
        text(g, '√', x(0), floor - 84 * u, 24 * u, NIGHT.ink);
      }
      for (let i = Math.max(1, Math.floor(at)); i <= at + 12; i++) {
        const lit = !!found && i === tried && pos > tried - 0.4;
        lamp(g, x(i), floor, { size: Math.min(0.62, gap / 74) * u, glow: lit ? 1 : 0, up: 1, spread: gap * 0.55 });
        if (run < 0) text(g, i > 9999 ? '' : i, x(i), floor + 26, 17, lit ? NIGHT.yellow : i <= tried ? NIGHT.cream : NIGHT.dim);
      }
      if (run >= 0 || tried > 9999) text(g, `第 ${tried.toLocaleString('en-US')} 格`, w / 2, floor + 28, 20, NIGHT.cream);
      const moving = Math.abs(pos - before) > 0.001;
      person(g, x(run >= 0 ? at + 4.5 : Math.min(pos, at + 9)), floor, { size: 0.95 * u, stride: moving ? (run >= 0 ? run * 9 : pos * 2) : undefined });
      if (found) teeth(room, (under + floor - 112 * u) / 2 - 22, open);
    },
  });

  /** 兩個質數一位一根，上下擺在一起看：黃的是一模一樣的那半截 */
  function teeth({ g, w }: Room, y: number, t: number) {
    const [a, b] = found!, wide = Math.min(w - 32, 927), one = wide / a.length, x0 = (w - wide) / 2;
    [a, b].forEach((p, row) => {
      [...p].forEach((d, i) => {
        if (i > a.length * t) return;
        const tall = 3 + Number(d) * 1.7;
        box(g, x0 + i * one, row ? y + 24 : y + 20 - tall, one * 0.8, tall, i < same ? NIGHT.yellow : NIGHT.red);
      });
    });
  }

  reset(false);
  room.loop.start();
  return { room, debug: { walk, reset, get tried() { return tried; }, get found() { return found; } } };
}
