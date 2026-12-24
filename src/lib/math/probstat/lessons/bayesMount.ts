/** 第 3 課的主圖：一千個人的操場。規則在 bayes.ts，小人在 bayesArt.ts */
import { clamp, createRng, debug, ease, lerp, reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, quiz, reveal, sfx, write, type Pt } from '@/lib/math/paper';
import { CROWD, START, fateAt, flagAt, heads, moveFlag, posterior, retest, share, type Flag, type World } from './bayes';
import { HAIRS, Sprites, drawFlag, drawPerson, type Look } from './bayesArt';
import { field, rank as rankIn } from './bayesLayout';

interface Person {
  hair: number;
  x: number;
  y: number;
  h: number;
  to: { x: number; y: number; h: number };
  /** 幾秒後才出發 */
  wait: number;
  step: number;
  /** 開心或嚇到跳一下，剩幾秒 */
  hop: number;
  look: Look;
  /** 站在前面排隊的第幾個；-1 是還在人群裡 */
  slot: number;
  moving: boolean;
}

type Phase = 'guess' | 'test' | 'sweep' | 'free';

const HOP = 0.34;
/** 一千個人驗完要幾秒 */
const WAVE = 1.3;
const FLAGS: Record<Flag, { word: string; color: string; label: string }> = {
  miss: { word: '漏', color: '#5c6270', label: '漏字旗：沒驗到的病人到這裡' },
  sick: { word: '病', color: '#cc2413', label: '病字旗：有病的人到這裡' },
  alarm: { word: '冤', color: '#1f3a6e', label: '冤字旗：被冤枉的人到這裡' },
};

const percent = (v: number) => `${v * 100 < 10 ? num(v * 100, 1) : num(v * 100, 0)}%`;

export function mountCrowd(): void {
  const rng = createRng();
  const test = quiz();
  const again = document.querySelector<HTMLButtonElement>('#retest')!;
  const home = document.querySelector<HTMLButtonElement>('#flags-home')!;
  const sprites = new Sprites();

  let phase: Phase = 'guess';
  let world: World = { ...START };
  /** 驗了幾次 */
  let round = 1;
  let guess = 62;
  let worry = 0.6;
  /** 排隊的人，照位置排。編號就是人群那一條裡的第幾個 */
  let line: number[] = [];
  /** 掃過去翻開的 */
  const opened = new Set<number>();
  /** 尺上的紅線現在在哪、要去哪 */
  let mark = 0;
  let trail: number[] = [];
  /** 「你」站在隊伍的第幾個，一直換 */
  let me = { from: 0, to: 0, k: 1 };
  let clock = 0;
  let sorted = false;
  let swept = 0;
  let scanAt = -9;
  let plans: { at: number; run(): void }[] = [];
  const after = (s: number, run: () => void) => plans.push({ at: clock + (reducedMotion() ? 0 : s), run });

  const people: Person[] = Array.from({ length: CROWD }, () => ({
    hair: rng.int(0, HAIRS - 1), x: 0, y: 0, h: 0, to: { x: 0, y: 0, h: 0 }, wait: 0, step: 0, hop: 0, look: 'plain' as Look, slot: -1, moving: false,
  }));
  /** 人群還沒排好之前，誰站在哪一格 */
  const shuffled = rng.shuffle(Array.from({ length: CROWD }, (_, i) => i));
  const drift = people.map((): Pt => [rng.range(-0.16, 0.16), rng.range(-0.13, 0.13)]);

  const paper = createPaper('#stage', {
    grid: 'dots',
    view: { x: [0, 100], y: [0, 100], free: true },
    pad: { top: 0, bottom: 0, left: 34, right: 40 },
    label: '一千個小人站在操場上，驗出陽性的人走到前面排隊，下面一把 0 到 100% 的尺，量出裡面有多少人真的生病',
    draw,
  });
  const inset = () => {
    const small = paper.w < 600 || paper.h < 430;
    paper.pad = { top: 0, bottom: 0, left: small ? 14 : 34, right: small ? 14 : 40 };
    paper.refit();
  };

  /* -------------------------------------------- 版面（px） */

  const layout = () => field(paper.w, paper.h, paper.px([0, 0])[0], paper.px([100, 0])[0]);
  let lay = layout();
  let layKey = '';

  const cell = (n: number): Pt => [lay.x0 + ((n % lay.cols) + 0.5) * lay.dx, lay.feet + Math.floor(n / lay.cols) * lay.dy];
  /** 還沒排隊的時候站得歪歪的，前後排錯開；排好才對齊 */
  const spot = (i: number): Pt => {
    if (sorted) return cell(i);
    const n = shuffled[i];
    const [x, y] = cell(n);
    return [x + (drift[i][0] + (Math.floor(n / lay.cols) % 2 ? 0.22 : -0.22)) * lay.dx, y + drift[i][1] * lay.dy];
  };

  const rank = (n: number) => rankIn(n, lay);
  function slotAt(k: number, n: number, { rows, h } = rank(n)): Pt {
    const row = k % rows;
    return [lay.x0 + ((Math.floor(k / rows) + 0.5) / Math.ceil(n / rows)) * lay.w, lay.lineFeet - (rows - 1 - row) * h * 0.86];
  }

  /** 每個人該去哪。改了隊伍、旗子、視窗大小都叫這個 */
  function assign(): void {
    const r = rank(Math.max(line.length, 1));
    people.forEach((p) => (p.slot = -1));
    line.forEach((i, k) => {
      const [x, y] = slotAt(k, line.length, r);
      people[i].slot = k;
      people[i].to = { x, y, h: r.h };
    });
    people.forEach((p, i) => {
      if (p.slot >= 0) return;
      const [x, y] = spot(i);
      p.to = { x, y, h: lay.size };
    });
    for (const p of people) if (Math.hypot(p.to.x - p.x, p.to.y - p.y) + Math.abs(p.to.h - p.h) > 0.5) p.moving = true;
    stale = true;
  }

  function jump(): void {
    for (const p of people) {
      Object.assign(p, p.to);
      p.moving = false;
      p.wait = p.step = 0;
    }
    stale = true;
  }

  /** 按鈕疊在人群右下角：離排隊的人近，也不會蓋到旗子 */
  const tools = document.querySelector<HTMLElement>('.crowd-tools')!;
  const mute = document.querySelector<HTMLElement>('#stage .mute');

  function relayout(): void {
    const key = `${paper.w}x${paper.h}x${paper.ox}`;
    if (key === layKey) return;
    layKey = key;
    lay = layout();
    tools.style.top = `${lay.last - 50}px`;
    // 手機的旗子會插到右上角，靜音鈕讓到人群下面
    if (mute) mute.style.top = lay.s ? `${lay.facts - (lay.oneRow ? 22 : 14)}px` : '';
    assign();
    jump();
    // 抓點的 put 會再要求重畫，等這一幀畫完
    queueMicrotask(place);
  }

  /* -------------------------------------------- 你 */

  let commit = Infinity;
  /** 點了尺，他自己走過去的地方 */
  let goal: number | null = null;
  /** 手按下去的時候他站在哪。沒離開過就不算猜 */
  let from: number | null = null;
  /** 只點了他一下：請他先走 */
  let nudge = 0;
  const you = paper.grip({
    at: [guess, 50],
    label: '你，站在你覺得的機率上',
    step: 1,
    lock: ([x]) => [clamp(x, 1, 99), paper.inv([0, lay.ruler - 48])[1]],
    say: () => `你猜有 ${num(guess, 0)}% 的機會真的生病`,
    start: () => {
      from = guess;
      goal = null;
      commit = Infinity;
    },
    move: ([x]) => {
      goal = null;
      guess = x;
      step();
      commit = Infinity;
    },
    // 鍵盤每按一下也算放手，所以等一下下才當真
    end: () => {
      if (from !== null && Math.abs(guess - from) < 1) nudge = clock + 2.4;
      else commit = clock + 0.85;
      from = null;
    },
  });
  const step = () => {
    nudge = 0;
    sound.tone({ freq: 220 + guess * 5, type: 'sine', release: 0.05, gain: 0.05, id: 'worry', gap: 60 });
  };
  /** 點尺：他走過去，站定了才算 */
  paper.el.addEventListener('click', (e) => {
    // 靜音鈕也在這張紙上，按它不算
    if (phase !== 'guess' || !e.detail || (e.target as Element).closest('button:not(.paper-grip)')) return;
    const [x, y] = [e.clientX - box().left, e.clientY - box().top];
    if (y < lay.facts || Math.abs(x - (lay.x0 + (guess / 100) * lay.w)) < 28) return;
    paper.touch();
    goal = clamp(Math.round(((x - lay.x0) / lay.w) * 100), 1, 99);
    commit = Infinity;
  });
  function stroll(dt: number): void {
    if (goal === null || phase !== 'guess') return;
    const gap = goal - guess;
    guess = Math.abs(gap) < 0.3 || reducedMotion() ? goal : guess + Math.sign(gap) * Math.min(Math.abs(gap), Math.max(Math.abs(gap) * 5, 26) * dt);
    you.put([guess, 0]);
    step();
    if (guess !== goal) return;
    goal = null;
    commit = clock + 1.1;
  }

  /* -------------------------------------------- 三支旗子 */

  const baseOf = (n: number): Pt => {
    const row = n ? Math.floor((n - 1) / lay.cols) : 0;
    return [lay.x0 + (n - row * lay.cols) * lay.dx, lay.feet + row * lay.dy];
  };
  const flips = (x: number, flag: Flag) => flag === 'miss' ? x > lay.x0 + 30 : x + lay.pole * 0.7 > paper.w - 6 - paper.covered;
  const cloth = (n: number, flag: Flag): Pt => {
    const [x, y] = baseOf(n);
    return [x + (flips(x, flag) ? -1 : 1) * lay.pole * 0.31, y - lay.pole * 0.74];
  };
  function countAt([x, y]: Pt, flag: Flag): number {
    const base = x + (flips(x, flag) ? 1 : -1) * lay.pole * 0.31;
    const row = clamp(Math.round((y + lay.pole * 0.74 - lay.feet) / lay.dy), 0, lay.rows - 1);
    return row * lay.cols + clamp(Math.round((base - lay.x0) / lay.dx), 0, lay.cols);
  }
  const flags = (Object.keys(FLAGS) as Flag[]).map((flag) => {
    const grip = paper.grip({
      at: [0, 0],
      label: FLAGS[flag].label,
      step: 2,
      lock: (at) => paper.inv(cloth(flagAt(flag, heads(moveFlag(flag, countAt(paper.px(at), flag), world))), flag)),
      move: (at) => {
        change(moveFlag(flag, countAt(paper.px(at), flag), world), flag);
      },
      say: () => facts().map((f) => f.text).join('，'),
      end: () => judge(flag),
    });
    grip.show(false);
    return { flag, grip };
  });
  function place(): void {
    const h = heads(world);
    for (const { flag, grip } of flags) if (!grip.held) grip.put(paper.inv(cloth(flagAt(flag, h), flag)));
    you.put([guess, 0]);
  }

  function change(next: World, by?: Flag): void {
    const same = next.sick === world.sick && next.hit === world.hit && next.alarm === world.alarm;
    if (same && round === 1) return;
    world = next;
    round = 1;
    queue();
    const h = heads(world);
    for (const { flag, grip } of flags) if (flag !== by) grip.put(paper.inv(cloth(flagAt(flag, h), flag)));
    sound.noise({ release: 0.03, gain: 0.05, filter: { type: 'bandpass', freq: 1500 + 900 * Math.random(), q: 2 }, id: 'shuffle', gap: 45 });
    run();
  }

  /** 照現在的世界，誰站在隊伍裡 */
  function queue(): void {
    const h = heads(world);
    let now = { caught: h.caught, wronged: h.wronged };
    trail = [world.sick / CROWD, share(now)];
    for (let i = 1; i < round; i++) trail.push(share((now = retest(now, world))));
    line = [
      ...Array.from({ length: now.caught }, (_, i) => h.missed + i),
      ...Array.from({ length: now.wronged }, (_, i) => h.sick + i),
    ];
    people.forEach((p, i) => {
      const fate = fateAt(i, h);
      const sick = fate === 'missed' || fate === 'caught';
      p.look = sick ? 'sick' : 'faint';
    });
    for (const i of line.slice(now.caught)) people[i].look = 'strip';
    sync();
    assign();
  }

  function judge(flag: Flag): void {
    const s = share(heads(world));
    if (s > 0.5) {
      test.check(0);
      reveal('half');
      if (!test.passed) test.say('旗子插回去，換下一題');
    } else if (flag === 'miss' && world.hit === 1) test.say(`${world.sick} 個病人全抓到，也才 ${percent(s)}。他們本來就太少了`);
    else test.say(`現在是 ${percent(s)}，還不到一半`);
  }

  const atStart = () => world.sick === START.sick && Math.abs(world.hit - START.hit) < 1e-9 && Math.abs(world.alarm - START.alarm) < 1e-9;
  function sync(): void {
    again.hidden = phase !== 'free';
    home.hidden = phase !== 'free' || atStart();
    again.textContent = round >= 3 ? '從第一次重來' : '陽性的再驗一次';
  }

  again.addEventListener('click', () => {
    paper.touch();
    if (round >= 3) {
      round = 1;
      queue();
      return run();
    }
    const before = new Set(line);
    round++;
    queue();
    const stay = new Set(line);
    // 這次驗出沒事的人先跳一下，再走回去
    for (const i of before) {
      if (stay.has(i)) continue;
      if (people[i].look !== 'sick') people[i].look = 'fine';
      people[i].hop = HOP;
      people[i].wait = 0.25 + rng.range(0, 0.35);
    }
    for (const i of stay) people[i].wait = 0.7;
    after(1.9, () => {
      for (const i of before) if (!stay.has(i) && people[i].look === 'fine') people[i].look = 'faint';
      stale = true;
    });
    const s = trail[trail.length - 1];
    after(1.3, () => {
      sfx.snap();
      if (!atStart()) test.say('先把旗子插回原位，這題才算');
      else if (s > 0.8) {
        test.check(1);
        reveal('update');
        if (!test.passed) test.say('還有第一題：拔旗子過一半');
      } else test.say(`第 ${round} 次還是陽性：${percent(s)}。再一次`);
    });
    run();
  });
  home.addEventListener('click', () => {
    change({ ...START });
    place();
    test.say('');
  });

  /* -------------------------------------------- 開始驗 */

  function begin(): void {
    phase = 'test';
    you.show(false);
    const h = heads(world);
    const positive = Array.from({ length: h.positive }, (_, k) => h.missed + k);
    const wave = WAVE;
    scanAt = reducedMotion() ? -9 : clock;
    // 從左到右一個一個驗
    for (const i of positive) {
      const at = ((people[i].x - lay.x0) / lay.w) * wave;
      after(at, () => {
        people[i].look = 'strip';
        people[i].hop = HOP;
        stale = true;
        sound.tone({ freq: 1500 + rng.range(-200, 500), type: 'triangle', release: 0.035, gain: 0.07, pan: at / wave - 0.5, id: 'beep', gap: 28 });
      });
    }
    after(wave + 0.35, () => {
      for (const p of people) if (p.look === 'plain') p.look = 'faint';
      stale = true;
    });
    after(wave + 0.75, () => {
      line = rng.shuffle(positive);
      line.forEach((i) => (people[i].wait = rng.range(0, 0.9)));
      assign();
      const first = anyone();
      me = { from: first, to: first, k: 1 };
    });
    after(wave + 2.7, () => {
      phase = 'sweep';
      swept = clock;
    });
    run();
  }

  /** 隨便站到一個人頭上。第一排不站，牌子會蓋到上面的字 */
  function anyone(): number {
    const { rows } = rank(line.length);
    for (let i = 0; i < 20; i++) {
      const k = rng.int(0, line.length - 1);
      if (k !== me.to && (rows === 1 || k % rows)) return k;
    }
    return 0;
  }

  function open(k: number): void {
    const i = line[k];
    if (i === undefined || opened.has(i)) return;
    opened.add(i);
    const p = people[i];
    const sick = i < world.sick;
    p.look = sick ? 'sick' : 'fine';
    p.hop = HOP;
    const pan = k / line.length - 0.5;
    if (sick) {
      for (const delay of [0, 0.13]) sound.noise({ delay, attack: 0.004, release: 0.11, gain: 0.42, filter: { type: 'bandpass', freq: 520, to: 260, q: 1.4 }, pan });
      sound.tone({ freq: 150, to: 95, type: 'sawtooth', release: 0.14, gain: 0.12, filter: { freq: 600 } });
    } else sound.tone({ freq: 720 + (k % 7) * 45, to: 640, type: 'triangle', attack: 0.001, release: 0.06, gain: 0.13, pan, id: 'fine', gap: 26 });
    if (opened.size === line.length) finish();
  }

  function finish(): void {
    const h = heads(world);
    phase = 'free';
    after(0.9, () => {
      sorted = true;
      mark = 0;
      queue();
      for (const p of people) p.wait = p.slot >= 0 ? rng.range(0, 0.3) : rng.range(0.1, 0.8);
      sfx.flip();
    });
    after(2.3, () => {
      sfx.snap();
      reveal('swept');
      const off = Math.abs(guess - share(h) * 100);
      test.say(off < 3 ? '你怎麼知道的？偷看過吧' : `你猜 ${num(guess, 0)}%，實際上是 ${percent(share(h))}`);
    });
    after(3.2, () => {
      for (const { grip } of flags) grip.show(true);
      place();
      reveal('formula');
      sync();
    });
  }

  /* -------------------------------------------- 掃過去翻開 */

  const box = () => paper.el.getBoundingClientRect();
  let last: Pt | null = null;
  function sweep(e: PointerEvent): void {
    if (phase !== 'sweep') return;
    const r = box();
    const now: Pt = [e.clientX - r.left, e.clientY - r.top];
    const from = last ?? now;
    last = now;
    const steps = Math.max(Math.ceil(Math.hypot(now[0] - from[0], now[1] - from[1]) / 8), 1);
    const reach = Math.max(people[line[0]].h * 0.62, 13);
    for (let s = 1; s <= steps; s++) {
      const [x, y] = [lerp(from[0], now[0], s / steps), lerp(from[1], now[1], s / steps)];
      line.forEach((i, k) => {
        const p = people[i];
        if (Math.abs(p.x - x) < reach * 0.8 && Math.abs(p.y - p.h * 0.5 - y) < reach) {
          open(k);
          swept = clock;
        }
      });
    }
  }
  paper.el.addEventListener('pointerdown', (e) => {
    last = null;
    sweep(e);
  });
  paper.el.addEventListener('pointermove', sweep);
  paper.el.addEventListener('pointerleave', () => (last = null));
  // 掃隊伍的時候手機不要捲頁
  paper.canvas.addEventListener('touchstart', (e) => {
    const y = e.touches[0].clientY - box().top;
    if (phase === 'sweep' && y > lay.counts - 20 && y < lay.ruler + 14 && e.cancelable) e.preventDefault();
  }, { passive: false });

  /* -------------------------------------------- 每一步 */

  let running = false;
  let born = reducedMotion() ? 9 : 0;
  let auto = 0;
  function run(): void {
    if (running) return;
    running = true;
    paper.play((dt) => {
      clock += dt;
      born += dt;
      stroll(dt);
      if (clock >= commit) {
        commit = Infinity;
        begin();
      }
      const due = plans.filter((p) => p.at <= clock);
      plans = plans.filter((p) => p.at > clock);
      due.forEach((p) => p.run());

      let walking = 0;
      for (const p of people) {
        if (p.hop > 0) p.hop -= dt;
        if (!p.moving) continue;
        if (p.wait > 0) {
          p.wait -= dt;
          continue;
        }
        const [gx, gy] = [p.to.x - p.x, p.to.y - p.y];
        const d = Math.hypot(gx, gy);
        const go = Math.min(Math.max(d * 7, 60) * dt, Math.max(paper.w, 700) * 0.95 * dt, d);
        if (d > 0.4) {
          p.x += (gx / d) * go;
          p.y += (gy / d) * go;
          p.step += dt * 17;
          walking++;
        }
        p.h = lerp(p.h, p.to.h, 1 - Math.exp(-7 * dt));
        if (d <= 0.4 && Math.abs(p.h - p.to.h) < 0.4) {
          Object.assign(p, p.to);
          p.moving = false;
          p.step = 0;
          stale = true;
        }
      }
      if (walking > 4 || reducedMotion()) {
        if (reducedMotion()) jump();
        else sound.noise({ release: 0.03, gain: 0.02 + Math.min(walking / 900, 0.05), filter: { type: 'bandpass', freq: 900 + rng.range(0, 700), q: 1.5 }, id: 'feet', gap: 55 });
      }

      if (phase === 'guess' && !reducedMotion() && rng.next() < dt * 9) people[rng.int(0, CROWD - 1)].hop = HOP;
      // 沒人來掃，就自己一個一個翻
      if (phase === 'sweep' && clock - swept > (reducedMotion() ? 1.5 : 5) && (auto += dt) > 0.055) {
        auto = 0;
        open(line.findIndex((i) => !opened.has(i)));
      }
      if (line.length > 1) {
        me.k += dt / 0.95;
        if (me.k >= 1.5) me = { from: me.to, to: anyone(), k: 0 };
      }
      const s = sorted ? trail[trail.length - 1] || 0 : 0;
      mark += (s - mark) * (1 - Math.exp(-5 * dt));
      worry += (guess / 100 - worry) * (1 - Math.exp(-8 * dt));
    });
  }

  /* -------------------------------------------- 畫 */

  /** 站定的人群貼成一張圖，不用每一幀重畫一千個 */
  const layer = document.createElement('canvas');
  let stale = true;

  const figure = (p: Person, g: CanvasRenderingContext2D, size: number, pop = 1) => {
    const lift = p.hop > 0 ? Math.sin((1 - p.hop / HOP) * Math.PI) * p.h * 0.45 : 0;
    sprites.draw(g, p.x, p.y - lift, p.h * pop, size, p.look, p.hair, p.moving && p.wait <= 0 ? p.step : 0);
  };

  function drawCrowd(): void {
    const { g } = paper;
    const busy = born < 1.7 || phase === 'guess';
    const still = (p: Person) => p.slot < 0 && !p.moving && p.hop <= 0;
    if (!busy) {
      if (stale || layer.width !== paper.canvas.width || layer.height !== paper.canvas.height) {
        stale = false;
        layer.width = paper.canvas.width;
        layer.height = paper.canvas.height;
        const c = layer.getContext('2d')!;
        c.setTransform(g.getTransform());
        people.forEach((p, i) => {
          if (p.slot >= 0) {
            const [x, y] = spot(i);
            sprites.draw(c, x, y, lay.size, lay.size, 'gone', p.hair);
          }
        });
        for (const p of people) if (still(p)) figure(p, c, lay.size);
      }
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(layer, 0, 0);
      g.restore();
      for (const p of people) if (p.slot < 0 && !still(p)) figure(p, g, lay.size);
      return;
    }
    // 開場：點格紙上的點，一個一個站起來變成人
    const mid = lay.x0 + lay.w / 2;
    for (const p of people) {
      const late = (Math.abs(p.x - mid) / lay.w) * 1.1 + (p.y / paper.h) * 0.35;
      const k = clamp((born - late) / 0.4, 0, 1);
      if (k <= 0) {
        g.fillStyle = '#b9c9e0';
        g.beginPath();
        g.arc(p.x, p.y - lay.size * 0.4, 1.4, 0, 7);
        g.fill();
      } else figure(p, g, lay.size, ease.outBack(k));
    }
  }

  /** 人群裡選取的那一段，和隊伍底下的底色 */
  function drawRuns(): void {
    if (!sorted) return;
    const h = heads(world);
    const run = (from: number, to: number, color: string, part: string) => {
      for (let row = Math.floor(from / lay.cols); row * lay.cols < to; row++) {
        const a = Math.max(from, row * lay.cols) - row * lay.cols;
        const b = Math.min(to, (row + 1) * lay.cols) - row * lay.cols;
        const y = lay.feet + row * lay.dy + 2;
        paper.fillPx([[lay.x0 + a * lay.dx, y - lay.dy], [lay.x0 + b * lay.dx, y - lay.dy], [lay.x0 + b * lay.dx, y], [lay.x0 + a * lay.dx, y]], color, { part, seed: 3, alpha: 0.55 });
      }
    };
    run(h.missed, h.sick, 'red', 'caught');
    run(h.sick, h.sick + h.wronged, 'ink', 'wronged');
    if (!line.length) return;
    const x = lay.x0 + mark * lay.w;
    const [t, b] = [lay.lineTop - 4, lay.lineFeet + 4];
    if (x > lay.x0 + 1) paper.fillPx([[lay.x0, t], [x, t], [x, b], [lay.x0, b]], 'red', { part: 'caught', seed: 5, alpha: 0.75 });
    if (x < lay.x1 - 1) paper.fillPx([[x, t], [lay.x1, t], [lay.x1, b], [x, b]], 'ink', { part: 'wronged', seed: 6, alpha: 0.32 });
  }

  const facts = () => {
    const h = heads(world);
    return [
      { text: `有病的 ${h.sick} 人（${percent(h.sick / CROWD)}）`, pen: 'red' as const },
      { text: `抓到 ${h.caught} 個（${percent(world.hit)}）`, pen: 'red' as const },
      { text: `沒病的 ${CROWD - h.sick} 人，冤枉了 ${h.wronged} 個（${percent(world.alarm)}）`, pen: 'ink' as const },
    ];
  };

  const line1 = (text: string, y: number, o: { pen?: 'ink' | 'red' | 'pencil'; size: number; x?: number; align?: CanvasTextAlign; part?: string }) =>
    paper.text(text, paper.inv([o.x ?? lay.x0, y]), { pen: o.pen ?? 'ink', size: o.size, align: o.align ?? 'left', part: o.part });

  function drawWords(): void {
    const { s, x0, x1 } = lay;
    const size = s ? 16 : 21;
    if (!sorted) {
      const [a, b] = ['這裡有 1000 個人，其中 10 個有病。', '有病的，試劑抓得到 90%；沒病的，也有 9% 會被冤枉。'];
      const lines = !s ? [a, b] : lay.w > 760 ? [a + b] : lay.oneRow ? [a, b] : ['這裡有 1000 個人，10 個有病。有病的，', '試劑抓得到 90%；沒病的，也會冤枉 9%。'];
      if (phase === 'guess') lines.forEach((t, i) => line1(t, lay.facts + i * (s ? 21 : 29), { size }));
      if (phase === 'test') line1('開始驗，大家站好……', lay.facts + (s ? 10 : 12), { size: size + 2, pen: 'pencil' });
      if (phase === 'sweep' || phase === 'free') {
        const bad = [...opened].filter((i) => i < world.sick).length;
        line1(`這 ${line.length} 個人都驗出陽性，跟你一樣`, lay.facts, { size });
        if (!opened.size) line1(s ? '手指掃過去，看誰真的病了' : '一路掃過去，看看誰真的病了', lay.facts + (s ? 25 : 31), { size: size + (s ? 2 : 4), pen: 'red' });
        else line1(`沒事 ${opened.size - bad}　真的病 ${bad}`, lay.facts + (s ? 25 : 31), { size: size + 2, pen: 'red' });
      }
      return;
    }
    const [a, b, c] = facts();
    if (s) {
      line1(`${a.text}，${b.text}`, lay.facts, { size: 15, pen: 'red', part: 'caught' });
      // 排成一行的時候，最右邊是靜音鈕
      if (lay.oneRow) line1(c.text, lay.facts, { size: 15, x: x1 - 44, align: 'right', part: 'wronged' });
      else line1(c.text, lay.facts + 20, { size: 15, part: 'wronged' });
    } else {
      line1(`${a.text}，${b.text}`, lay.facts, { size: 19, pen: 'red', part: 'caught' });
      if (lay.oneRow) line1(c.text, lay.facts, { size: 19, x: x1, align: 'right', part: 'wronged' });
      else line1(c.text, lay.facts + 27, { size: 19, part: 'wronged' });
    }
    // 隊伍上面：兩邊各幾個
    const bad = line.filter((i) => i < world.sick).length;
    const y = lay.counts;
    const at = clamp(x0 + mark * lay.w, x0, x1);
    if (!line.length) return line1('沒有人驗出陽性', y, { size: 20 });
    const left = `${bad} 個真的病`;
    const right = `${line.length - bad} 個是冤枉的`;
    const big = s ? 17 : 23;
    line1(left, y, { size: big, pen: 'red', part: 'caught' });
    line1(right, y, { size: big, x: Math.max(at + 10, x0 + left.length * big * 0.85 + 12), part: 'wronged', ...(at > x1 - big * 7 ? { x: x1, align: 'right' as const } : {}) });
    // 剩沒幾個人的時候，人頭取整會差很多，把公式算的寫在旁邊
    const exact = posterior(world, round);
    if (line.length < 30 && Math.abs(exact - bad / line.length) > 0.015) line1(`公式是 ${percent(exact)}`, y, { size: big - 1, x: (x0 + x1) / 2, align: 'center', pen: 'pencil' });
    else if (at < x1 - big * 15) line1(`${bad} ÷ ${line.length} = ${answer()}`, y, { size: big, x: x1, align: 'right', pen: 'red', part: 'post' });
  }

  function drawRuler(): void {
    const { g } = paper;
    const { s, x0, x1, ruler } = lay;
    paper.ink([[x0, ruler], [x1, ruler]], { pen: 'ink', seed: 71, width: 2.4 });
    for (let i = 0; i <= 20; i++) {
      const x = lerp(x0, x1, i / 20);
      const long = i % 10 === 0 ? 13 : i % 2 ? 5 : 9;
      paper.ink([[x, ruler], [x, ruler + long]], { pen: 'ink', width: 1.5, wobble: 0, seed: i });
      if (i % (s ? 10 : 4) === 0) line1(`${i * 5}%`, ruler + (s ? 20 : 25), { size: s ? 15 : 17, pen: 'pencil', x, align: i === 0 ? 'left' : i === 20 ? 'right' : 'center' });
    }
    if (phase !== 'guess') {
      // 你猜的地方留一支黃旗
      const x = x0 + (guess / 100) * lay.w;
      g.save();
      g.fillStyle = '#ffc61a';
      g.strokeStyle = '#1f3a6e';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x, ruler + 1);
      g.lineTo(x - 8, ruler + 15);
      g.lineTo(x + 8, ruler + 15);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
      const text = `你猜 ${num(guess, 0)}%`;
      const size = s ? 18 : 23;
      const half = size * 1.75;
      let at = clamp(x, x0 + half, x1 - half);
      // 讓開紅色的答案
      const [l, r] = answerBox();
      if (at + half > l && at - half < r) at = x > (l + r) / 2 && r + half * 2 < x1 + 8 ? r + half : l - half > x0 ? l - half : r + half;
      line1(text, ruler + (s ? 42 : 55), { size, x: at, align: 'center' });
    }
    if (!sorted || !line.length) return;
    // 一路跳過來：驗之前、第一次、第二次……
    const y = ruler - 1;
    const stops = trail.map((t) => x0 + t * lay.w);
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1], stops[i]];
      if (Math.abs(b - a) < 8) continue;
      const lift = Math.min(Math.abs(b - a) * 0.3, s ? 13 : 19);
      const pts: Pt[] = Array.from({ length: 13 }, (_, k) => [lerp(a, b, k / 12), y - Math.sin((k / 12) * Math.PI) * lift]);
      paper.ink(pts, { pen: 'red', width: 1.8, seed: 40 + i });
    }
    for (const x of stops) paper.dot(paper.inv([x, y]), { pen: 'red', r: s ? 3 : 4, seed: 2 });
    const x = x0 + mark * lay.w;
    paper.ink([[x, lay.lineTop - 4], [x, ruler + (s ? 26 : 32)]], { pen: 'red', width: 3, seed: 9, part: 'post' });
    const [l, r] = answerBox();
    line1(answer(), ruler + (s ? 43 : 56), { size: s ? 32 : 50, pen: 'red', x: (l + r) / 2, align: 'center', part: 'post' });
  }
  const answer = () => {
    const bad = line.filter((i) => i < world.sick).length;
    return percent(bad / line.length);
  };
  /** 紅色的答案佔了尺底下哪一段 */
  function answerBox(): Pt {
    if (!sorted || !line.length) return [-1, -1];
    const half = answer().length * (lay.s ? 32 : 50) * 0.34 + 18;
    const at = clamp(lay.x0 + mark * lay.w, lay.x0 + half - 8, lay.x1 - half + 8);
    return [at - half, at + half];
  }

  /** 排隊的人，加上「你」的箭頭一直換人 */
  function drawLine(): void {
    if (!line.length) return;
    const r = rank(line.length);
    const size = Math.round(r.h);
    const order = line.map((i) => people[i]).sort((a, b) => a.y - b.y);
    for (const p of order) figure(p, paper.g, size);
    if (phase === 'test' && clock < 0) return;
    const [a, b] = [people[line[me.from % line.length]], people[line[me.to % line.length]]];
    if (!a || !b || a.moving || b.moving || (phase !== 'sweep' && !sorted)) return;
    const k = ease.inOutCubic(clamp(me.k / 0.45, 0, 1));
    const x = lerp(a.x, b.x, k);
    const w = lay.s ? 9 : 12;
    // 不要蓋到隊伍上面那排字
    const top = Math.max(lerp(a.y - a.h, b.y - b.h, k) - Math.sin(k * Math.PI) * 26 - 3, lay.lineTop + w * 2.5);
    const { g } = paper;
    g.save();
    g.fillStyle = '#ffc61a';
    g.strokeStyle = '#1f3a6e';
    g.lineWidth = 1.6;
    g.lineJoin = 'round';
    // 小牌子：一直換人站，因為沒有人知道你是哪一個
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x - w * 0.5, top - w * 0.6);
    g.lineTo(x - w, top - w * 0.6);
    g.lineTo(x - w, top - w * 2.5);
    g.lineTo(x + w, top - w * 2.5);
    g.lineTo(x + w, top - w * 0.6);
    g.lineTo(x + w * 0.5, top - w * 0.6);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    write(g, '你', x, top - w * 1.52, { size: w * 1.55, align: 'center', halo: false });
  }

  function drawYou(): void {
    if (phase !== 'guess') return;
    const h = Math.min(lay.ruler - lay.facts - (!lay.s ? 56 : lay.w > 760 ? 16 : 36), lay.s ? 100 : 152);
    const x = lay.x0 + (guess / 100) * lay.w;
    const shake = worry > 0.7 ? Math.sin(clock * 46) * (worry - 0.7) * 5 : 0;
    drawPerson(paper.g, x + shake, lay.ruler, h, { look: 'you', hair: 7, worry, step: you.held || goal !== null ? clock * 14 : 0 });
    const left = guess > 55;
    const at = x + (left ? -1 : 1) * h * 0.52;
    const words = guess < 12 ? '應該沒事吧' : guess < 35 ? '有點毛毛的' : guess < 60 ? '一半一半？' : guess < 80 ? '不太妙' : guess < 93 ? '慘了慘了' : '完蛋了';
    line1(`${num(guess, 0)}%`, lay.ruler - h * 0.72, { size: lay.s ? 44 : 76, x: at, align: left ? 'right' : 'left' });
    const asked = nudge > clock;
    line1(asked ? '拖我走，先猜' : commit < Infinity ? '就站這裡' : words, lay.ruler - h * 0.24, { size: lay.s ? 20 : 29, x: at, align: left ? 'right' : 'left', pen: asked ? 'red' : 'ink' });
  }

  /** 驗的時候一道黃光從左掃到右 */
  function drawScan(): void {
    const k = (clock - scanAt) / WAVE;
    if (k < 0 || k > 1.05) return;
    const { g } = paper;
    const x = lay.x0 + k * lay.w;
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = '#ffe08a';
    g.fillRect(x - 13, lay.feet - lay.size - 8, 26, lay.last - lay.feet + lay.size + 14);
    g.restore();
    paper.ink([[x + 13, lay.feet - lay.size - 12], [x + 13, lay.last + 10]], { pen: 'ink', width: 2, seed: 4 });
  }

  function drawFlags(): void {
    if (!flags[0].grip || flags[0].grip.el.hidden) return;
    const h = heads(world);
    for (const { flag } of flags) {
      const [x, y] = baseOf(flagAt(flag, h));
      drawFlag(paper.g, x, y, lay.pole, FLAGS[flag].word, FLAGS[flag].color, flips(x, flag));
    }
  }

  function draw(): void {
    relayout();
    drawRuns();
    drawCrowd();
    drawScan();
    drawWords();
    drawLine();
    drawRuler();
    drawFlags();
    drawYou();
  }

  inset();
  new ResizeObserver(inset).observe(paper.el);
  sync();
  run();
  paper.attract((t) => {
    guess = 52 + 33 * Math.sin(t * 0.9 + 0.3) + 9 * Math.sin(t * 2.3);
    you.put([guess, 0]);
  });
  debug({
    paper, people, lay: () => lay, open: () => line.forEach((_, k) => open(k)),
    guess: (v: number) => { paper.touch(); guess = v; commit = clock; },
    get state() { return { phase, world, round, share: trail[trail.length - 1], line: line.length, opened: opened.size, guess }; },
    set: (w: World) => { change(w); place(); },
    round: (n: number) => { round = n; queue(); run(); },
  });
}
