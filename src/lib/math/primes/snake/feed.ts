/** 第一間：餵蛇。蛇的規則在 species.ts，畫面在 draw.ts，這裡管順序、聲音和按鈕 */
import { chase, clamp, ease, sound } from '@/lib/kit';
import { NIGHT, inView } from '../night';
import { $, openRoom, type Room } from '../room';
import { RED, draw, pitchFor, spot, type Crumb, type Fruit, type Look } from './draw';
import { pause, tween, type Script } from './script';
import { LONGEST, Snake, type Bite } from './species';

/** 長一節高一階 */
const RISE = [392, 440, 494, 587, 659, 784, 880, 1175];
/** 沒人碰的時候自己吃這兩顆，然後等人 */
const DEMO: readonly (readonly [number, number])[] = [[1.1, 3], [2.9, 9]];
/** 柱子腳下留給號碼的高度 */
const UNDER = 66;

const lit = (n: number) => sound.tone({ freq: RISE[String(n).length - 1]!, gain: 0.24, release: 0.7 });
const thud = () => { sound.tone({ freq: 190, to: 60, type: 'square', gain: 0.2, release: 0.28 }); sound.noise({ release: 0.14, gain: 0.12, filter: { freq: 1800, to: 300 } }); };

export function feed(root: HTMLElement) {
  const status = $(root, '.status'), foot = $(root, '.foot'), stage = $(root, '.stage'), canvas = $(root, 'canvas');
  const sniffer = $(root, '[data-do="sniff"]'), mapper = $(root, '[data-do="map"]'), again = $(root, '[data-do="again"]');
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.fruits button')];
  const snake = new Snake();
  snake.bite(7);

  const fruits: (Fruit & { wait: number })[] = buttons.map((b) => ({ d: Number(b.dataset.d), x: 0, y: 0, r: 28, size: 1, taste: 'fresh', rot: 0, wait: 0 }));
  const flying: (Crumb & { vx: number; vy: number })[] = [];
  const look: Look = {
    w: 0, h: 0, top: 0, ground: 0, now: 0, body: [7], pop: 1, lit: 1, pitch: 50, lamp: 1, lunge: null, lump: -9, tongue: 0, hurt: 0,
    sign: '7', signColor: NIGHT.yellow, note: '', crumbs: flying, fruits, map: 0, rows: 9, all: false, seen: snake.seen, here: 7,
  };
  let script: Script | null = null, skip = false, before = '', ending = false, queued = 0, clock = 0, demo = 0, hold = 0, threes = 0, open = false, glow = 1;

  const tell = (s: string) => { status.textContent = s.replace(/(\d) (?=[\u4e00-\u9fff])/g, '$1\u00a0'); };
  const run = (s: Script) => { script = s; tick(0); };
  function tick(dt: number) {
    if (script?.next(dt).done) {
      script = null;
      const d = queued;
      queued = 0;
      if (d && snake.can(d) && look.lamp) run(eat(d));
    }
  }

  /** 果子和按鈕照現在這條蛇重新擺。要在燈亮或爆掉之後才叫，不然果子會先說出答案 */
  function sync() {
    for (const [i, f] of fruits.entries()) {
      const b = buttons[i]!, had = document.activeElement === b;
      f.taste = snake.taste(f.d);
      b.hidden = f.taste === 'gone';
      b.setAttribute('aria-disabled', String(!snake.can(f.d)));
      b.setAttribute('aria-label', `${snake.n ? '餵' : '當頭：'} ${f.d}${{ fresh: '', good: '，吃過，能吃', done: '，能吃，可是那條路走完了', bad: '，不能吃', gone: '' }[f.taste]}`);
      if (had && b.hidden) buttons.find((x) => !x.hidden)?.focus({ preventScroll: true });
    }
    sniffer.dataset.left = String(snake.noses);
    sniffer.setAttribute('aria-label', `聞一聞，還能聞 ${snake.noses} 次`);
    sniffer.setAttribute('aria-disabled', String(!snake.noses || !snake.n));
  }

  /** 路上的號碼回到現在這條 */
  function settle() {
    hold = 0;
    look.sign = snake.n ? String(snake.n) : '';
    look.signColor = NIGHT.yellow;
    look.note = '';
    look.here = snake.n;
    look.lamp = snake.n ? 1 : 0;
  }

  function fling(bad: boolean) {
    const i = look.body.length - 1, [x, y] = spot(look, i), side = i % 2 ? 1 : -1;
    flying.push({ d: look.body.pop()!, x, y, turn: 0, size: look.pitch * 0.74, fade: 1, bad, vx: side * (bad ? 210 : 90), vy: bad ? -260 : -60 });
    look.pop = look.lit = 1;
  }

  function why({ n, by, rule, drop }: Bite): string {
    const p = by![0];
    if (rule === 'even') return `${n} 是偶數，2 除得盡。偶數果子全爛了。`;
    if (rule === 'five') return `5 結尾的，5 都除得盡。這顆也爛了。`;
    if (p === 3 && ++threes === 3) return '又是 3。把每一節加起來，是 3 的倍數就會死。';
    return `${n} 被 ${p} 除得盡${drop ? '，尾巴也掉一節' : ''}。`;
  }

  function* eat(d: number): Script {
    const f = fruits[d - 1]!, { calm } = room, first = !snake.n;
    settle();
    if (first) look.pop = look.lit = 0;
    else {
      const lunge = (look.lunge = { x: f.x, y: f.y, k: 0 });
      sound.tone({ freq: 260, to: 520, type: 'triangle', gain: 0.07, release: 0.09 });
      yield* tween(0.13, calm, (k) => { lunge.k = ease.outCubic(k); });
      f.size = 0;
      f.wait = 0.45;
      sound.click();
      yield* tween(0.17, calm, (k) => { lunge.k = 1 - ease.inOutQuad(k); });
      look.lunge = null;
      const len = look.body.length;
      yield* tween(0.1 + 0.055 * len, calm, (k) => { look.lump = -0.5 + k * (len + 0.4); });
      look.lump = -9;
    }
    const r = snake.bite(d);
    look.body.push(d);
    look.pop = look.lit = look.lamp = 0;
    look.sign = String(r.n);
    look.signColor = NIGHT.cream;
    yield* tween(0.13, calm, (k) => { look.pop = ease.outBack(k); });
    if (!calm) yield* pause(0.17);

    if (r.ok) {
      look.lit = calm ? 1 : 2;
      settle();
      lit(r.n);
      sync();
      const len = look.body.length;
      if (len === LONGEST) sound.chord([587, 784, 988, 1175], { strum: 0.07, gain: 0.2 });
      const over = demo === DEMO.length || room.touched || calm;
      tell(first ? `${r.n} 是質數，可以當頭。` : len === LONGEST ? `${r.n} 是質數，長到 8 節了！再餵。` : `${r.n} 是質數，${len} 節。${over && !room.touched ? '換你餵，看能長幾節。' : ''}`);
      return;
    }
    look.signColor = RED;
    look.note = `${r.by![0]} × ${r.by![1]}`;
    hold = 1.5;
    look.hurt = 1;
    thud();
    fling(true);
    if (r.drop) fling(false);
    const words = why(r), top = look.body.length === LONGEST;
    if (r.end) { tell(words); yield* (r.end === 'top' ? finale() : stuck()); return; }
    tell(top ? `${r.n} 被 ${r.by![0]} 除得盡。再餵別顆？` : words);
    sync();
  }

  /** 剩下的果子一顆一顆變灰 */
  function* wither(gap: number): Script {
    if (!room.calm) yield* pause(0.6);
    let i = 0;
    for (const f of fruits) {
      if (f.taste === 'gone' || f.rot > 0.5) continue;
      f.taste = 'bad';
      sound.tone({ freq: 440 * 0.86 ** i++, type: 'triangle', gain: 0.12, release: gap });
      if (!room.calm) yield* pause(gap);
    }
    sync();
  }

  function* stuck(): Script {
    const n = snake.n;
    yield* wither(0.12);
    tell(`${n} 後面接什麼都死，這是條死路。`);
    yield* pause(1.1);
    for (const _ of snake.retreat()) {
      fling(false);
      sound.click();
      if (!room.calm) yield* pause(0.14);
    }
    settle();
    sync();
    tell(snake.n ? `${n} 是死路，退回 ${snake.n}，換一條走。` : `${String(n)[0]} 開頭的走完了，換一顆頭。`);
  }

  function* finale(): Script {
    ending = true;
    foot.dataset.hand = 'none';
    yield* wither(0.34);
    settle();
    if (!room.calm) yield* pause(0.7);
    sound.tone({ freq: 196, type: 'triangle', gain: 0.2, release: 1.6 });
    tell('不是你手氣差。全世界這樣的蛇，最長就是 8 節。');
    // 讓人把那句話看完；點一下就提早看
    skip = false;
    for (let t = 0; t < 6 && !skip; ) t += yield;
    show(true);
    tell('每一條蛇，一節一節長給你看。');
    look.rows = 0;
    let row = 0;
    yield* tween(3.4, room.calm, (k) => {
      look.rows = k * (LONGEST + 1);
      if (Math.floor(look.rows) > row && row < LONGEST) sound.tone({ freq: RISE[row++]!, type: 'triangle', gain: 0.1, release: 0.3 });
    });
    ending = false;
    foot.dataset.hand = 'end';
    tell('從 1 節到 8 節一共 83 條，長到底的只有 5 條。第 9 節，一條都沒有。');
  }

  function* smell(): Script {
    const { d, end } = snake.sniff();
    sound.noise({ release: 0.09, gain: 0.08, filter: { freq: 2600 } });
    yield* tween(0.4, room.calm, (k) => { look.tongue = Math.abs(Math.sin(k * Math.PI * 2)); });
    look.tongue = 0;
    if (end) { sync(); tell('怪了，沒有一顆能吃。'); yield* (end === 'top' ? finale() : stuck()); return; }
    if (d) sound.tone({ freq: 220, to: 160, type: 'triangle', gain: 0.12, release: 0.2 });
    sync();
    tell(d ? `聞過了，${d} 不能吃。` : '聞過了，剩下的都能吃。');
  }

  /** 看樹，或回來看蛇 */
  function show(on: boolean) {
    open = on;
    look.all = snake.finished;
    look.rows = 9;
    if (room.calm) look.map = on ? 1 : 0;
    root.dataset.view = on ? 'map' : 'snake';
    mapper.textContent = on ? '回去餵蛇' : '走過的路';
  }

  function bite(d: number) {
    room.touched = true;
    if (open || ending || foot.dataset.hand !== 'play') return;
    if (script) { queued = d; return; }
    if (!snake.can(d)) { if (snake.taste(d) !== 'gone') { look.hurt = Math.max(look.hurt, 0.3); sound.click(); } return; }
    run(eat(d));
  }
  function sniff() {
    room.touched = true;
    if (open || script || foot.dataset.hand !== 'play') return;
    if (!snake.n) return tell('這四顆都是質數，都能當頭。');
    if (!snake.noses) return tell('鼻子塞住了，長出沒走過的一節就會通。');
    run(smell());
  }

  for (const b of buttons) b.addEventListener('click', () => bite(Number(b.dataset.d)));
  sniffer.addEventListener('click', sniff);
  mapper.addEventListener('click', () => {
    room.touched = true;
    if (ending) return;
    show(!open);
    // 狀態句跟著畫面換，回來再放回原本那句
    if (open) { before = status.textContent ?? ''; tell('走過的蛇都畫在這棵樹上。'); }
    else status.textContent = before;
  });
  root.addEventListener('click', () => { skip = true; });
  again.addEventListener('click', () => {
    snake.again();
    show(false);
    look.body = [];
    foot.dataset.hand = 'play';
    settle();
    sync();
    tell('換一顆頭。四顆都長得到 8 節。');
    if (document.activeElement === document.body || foot.contains(document.activeElement)) buttons.find((b) => !b.hidden)?.focus({ preventScroll: true });
  });

  const room: Room = openRoom(root, {
    resize(room) {
      const s = room.at(stage);
      look.w = room.w;
      look.h = room.h;
      look.top = s.y;
      look.ground = s.bottom - UNDER;
      for (const [i, b] of buttons.entries()) {
        // 藏起來的按鈕量不到位置，照它自己寫的百分比算
        const f = fruits[i]!, wide = Math.min(s.w, 760);
        f.x = s.cx + (Number(b.dataset.x) / 100 - 0.5) * wide;
        f.y = s.y + (Number(b.dataset.y) / 100) * (look.ground - s.y);
        f.r = s.w < 700 ? 27 : 33;
      }
    },
    update(dt, room) {
      look.now = room.calm ? 0 : room.now;
      if (!room.touched && !room.calm && !script && demo < DEMO.length && inView(canvas) && (clock += dt) > DEMO[demo]![0]) run(eat(DEMO[demo++]![1]));
      else tick(dt);
      if (hold > 0 && (hold -= dt) <= 0) settle();
      const { calm } = room, to = (from: number, target: number, rate: number) => (calm ? target : chase(from, target, rate, dt, 0.01));
      look.pitch = to(look.pitch, pitchFor(look.ground - look.top, look.body.length), 7);
      look.map = to(look.map, open ? 1 : 0, 9);
      if (look.lit > 1) look.lit = Math.max(1, look.lit - dt * 2.4);
      look.hurt = Math.max(0, look.hurt - dt * 2);
      for (const f of fruits) {
        if ((f.wait -= dt) <= 0) f.size = to(f.size, f.taste === 'gone' ? 0 : 1, 11);
        f.rot = to(f.rot, f.taste === 'bad' || f.taste === 'done' ? 1 : 0, 9);
      }
      for (let i = flying.length - 1; i >= 0; i--) {
        const c = flying[i]!;
        c.vy += 900 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.turn += c.vx * dt * 0.03;
        c.fade = clamp(c.fade - dt * 1.3, 0, 1);
        if (c.fade <= 0 || calm) flying.splice(i, 1);
      }
      glow = to(glow, look.lamp, 22);
    },
    draw: (room) => draw(room.g, { ...look, lamp: glow }),
  });

  sync();
  tell(room.calm ? '7 是質數，燈亮。換你餵，整條都要是質數。' : '7 是質數，燈亮。');
  room.loop.start();
  return { room, snake, look, bite, sniff, /** 鍵盤的數字鍵，捲到下面讀文章時不歸它管 */ key: (d: number) => { if (inView(canvas) && !document.querySelector('dialog[open]')) bite(d); }, get busy() { return !!script; } };
}
