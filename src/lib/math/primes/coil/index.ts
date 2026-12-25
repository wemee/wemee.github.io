/** 捲：把直路捲成方螺旋，換掉中間的數，再和假燈比一比。另一種捲法是繞在滾筒上，一圈幾格自己調 */
import { caseOf } from '@/data/unsolved';
import { clamp, damp, lerp, sound } from '@/lib/kit';
import { END, isPrime, spell } from '../numbers';
import type { MakePlay } from '../play';
import { cellAcross, cellFor, fakeSet, paint, plan } from './draw';
import { along, cellAt, columns, fakeLamps, put, bend, RIGHT, run } from './path';

/** 自己先捲到這裡就停：看得到路在彎，還看不出斜線 */
const TASTE = 0.27;
/** 中間的數和一圈幾格各能調到哪 */
const MID = { min: 1, max: 41 }, LOOP = { min: 2, max: 40 };
/** 手機捲到底時中間那段看得到幾格寬。整片 256 格塞進去燈只剩小點，斜線看不出來 */
const NEAR = 120;
const HOW = '換你捲。往右拖，或拉下面的拉桿。';

interface Trip { from: number; to: number; k: number; secs: number; done?: () => void }

export const make: MakePlay = (stage, panel) => {
  const $ = <T extends HTMLElement>(s: string) => panel.querySelector<T>(s)!;
  const line = $('.say'), link = $<HTMLAnchorElement>('.more'), bar = $<HTMLInputElement>('.bar');
  const swap = $('.swap'), step = $('.step'), what = $('.what'), num = $('.num'), less = $('.less'), more = $('.plus'), main = $('.go'), fakeKey = $('.fake');
  const ulam = caseOf('ulam'), isFake = (n: number) => fakeSet(fakes).has(n);
  const square = bend(RIGHT);
  /** 數字斷成兩行就讀不懂了 */
  const split = (n: number) => `=\u00a0${spell(n).replaceAll(' ', '\u00a0')}`;
  let fakes = fakeLamps();

  /** 訪客要的 */
  let t = 0, c = 1, w = 7, drum = false, fake = false;
  let pick: number | null = null, hover: number | null = null;
  /** 畫面上的，慢慢追上去。zoom 是比「剛好裝得下」再放大幾倍的 log */
  const now = { t: 0, c: 1, w: 7, zoom: 0, panX: 0, panY: 0, fake: 0, rows: 0 };
  let before = { ...now };
  let goPan = { x: 0, y: 0 };
  let drawn = 0, dim = 0, settled = false, sawFake = false;
  let trip: Trip | null = null, demo = !stage.calm, wait = 0.8;
  let hold = 0, holdFor = 0, grip = false, slip = 0, active = false, labelAt = 0;

  const coiled = () => t === 1 && !drum;
  const say = (s: string, more?: [string, string]) => {
    if (line.textContent !== s) line.textContent = s;
    link.hidden = !more;
    if (more) [link.textContent, link.href] = more;
  };

  /** 停下來之後該說的話。還在動的時候不先說破 */
  function verdict() {
    if (drum) return sayDrum();
    if (pick) {
      const own = isPrime(pick) ? '是質數' : pick === 1 ? '不算質數' : split(pick);
      return say(`這格是 ${pick}，${own}。${fake ? `這裡${isFake(pick) ? '抽到' : '沒抽到'}假燈。` : ''}拖著看，或點別格。`.replace('，=', '\u00a0='));
    }
    if (t < 1) return say(t < 0.03 ? '往右拖，或拉下面的拉桿，把路捲起來。' : t < 0.6 ? '燈還是亂的，再捲緊一點。' : '快捲好了，拉到底。');
    const long = run(c);
    if (fake) {
      if (long < 2) return say('假燈一樣多盞，也只站在奇數上，所以還有淡淡的斜紋。特別亮的那幾條不見了。');
      let on = 0;
      for (let k = 0; k < long; k++) if (isFake(along(c, k))) on++;
      return say(`一樣這 ${long} 格，假燈只亮 ${on} 盞。`);
    }
    if (c === 1) return sawFake ? say('真燈就是有幾條斜線特別亮。', [`${ulam.name}，${ulam.state}`, '/math/primes/unsolved/'])
      : say('1963 年 Ulam 聽報告聽到無聊，隨手畫出這個。把中間的 1 換掉試試。');
    if (c === MID.max) return say(`從 41 往兩頭，連亮 ${long} 盞。再來是 41 × 41，滅了。`, ['從 41 跳跳看', '#jump']);
    say(long < 2 ? `中間是 ${c}，斜線一出門就斷了。` : `中間是 ${c}，斜線連亮 ${long} 盞，斷在 ${along(c, long)}\u00a0${split(along(c, long))}。`);
  }
  function sayDrum() {
    const { used, loners } = columns(w), alone = loners.join('、');
    say(w === 6 ? '一圈 6 格，燈只站 2 行，其他全空。例外只有 2 和 3，各自落單。'
      : w === 30 ? '一圈 30 格，燈只站 8 行，22 行空著。整根拉桿上，這裡最擠。'
        : `一圈 ${w} 格，燈站了 ${used} 行，空著 ${w - used} 行${alone ? `（${alone} 落單，不算）` : ''}。`);
  }

  /** 按鈕和拉桿跟著狀態走，每次改了什麼就叫一次 */
  function controls() {
    const open = coiled() && now.t === 1, old = main.textContent;
    main.textContent = !open ? '捲到底' : pick ? '退遠' : c === MID.max ? '換回 1' : '換成 41';
    if (old !== main.textContent) labelAt = stage.now;
    main.hidden = drum;
    step.hidden = !drum && !open;
    fakeKey.hidden = drum || !open;
    fakeKey.textContent = fake ? '換真燈' : '換假燈';
    // 41 那條亮過之後，下一步是拿假燈來比，黃色讓給它
    const next = open && !pick && c === MID.max;
    main.classList.toggle('main', !next);
    fakeKey.classList.toggle('main', next);
    what.textContent = drum ? '一圈' : '中間';
    num.textContent = String(drum ? w : c);
    less.setAttribute('aria-label', drum ? '一圈少一格' : '中間的數減一');
    more.setAttribute('aria-label', drum ? '一圈多一格' : '中間的數加一');
    const [min, max, value] = drum ? [LOOP.min, LOOP.max, w] : [0, 1000, Math.round(t * 1000)];
    bar.min = String(min);
    bar.max = String(max);
    bar.value = String(value);
    bar.style.setProperty('--at', `${((value - min) / (max - min)) * 100}%`);
    bar.setAttribute('aria-label', drum ? '一圈幾格' : '捲多緊');
    bar.setAttribute('aria-valuetext', drum ? `一圈 ${w} 格` : `捲了 ${Math.round(t * 100)}%`);
    stage.ask(drum ? '一圈幾格，燈擠得最兇？' : open ? '斜線是自己跑出來的。' : null);
  }

  /** 訪客接手：停掉自己在演的 */
  function take() {
    demo = false;
    trip = null;
  }
  const stir = () => { settled = false; hover = null; };

  function wind(to: number) {
    to = clamp(to, 0, 1);
    if (to === t) return;
    t = to;
    if (t < 1) { pick = null; goPan = { x: 0, y: 0 }; }
    stir();
    if (!trip) verdictWhile();
    controls();
  }
  /** 還在拖的時候：沒捲到底就說進度，到底了等它停好再說 */
  const verdictWhile = () => { if (t < 1) verdict(); };

  function setMid(to: number) {
    to = clamp(to, MID.min, MID.max);
    if (to === c) return;
    c = to;
    pick = null;
    goPan = { x: 0, y: 0 };
    drawn = 0;
    stir();
    say(`中間換成 ${c}。`);
    sound.click({ gain: 0.07 });
    controls();
  }
  function setLoop(to: number) {
    to = clamp(Math.round(to), LOOP.min, LOOP.max);
    if (to === w) return;
    w = to;
    sayDrum();
    const { used } = columns(w);
    // 越擠聲音越高
    sound.tone({ freq: 220 * (w / used), type: 'triangle', gain: 0.1, release: 0.3, id: 'loop', gap: 40 });
    controls();
  }
  function look(n: number | null) {
    pick = n;
    stir();
    if (n) put(square, n - c, goPan); else goPan = { x: 0, y: 0 };
    if (n) sound.tone({ freq: isPrime(n) ? 587 : 196, type: 'triangle', gain: 0.1, release: 0.4 });
    verdict();
    controls();
  }
  const nudge = (d: number) => { take(); if (drum) setLoop(w + d); else setMid(c + d); };

  link.addEventListener('click', (e) => {
    if (!link.hash) return;
    // 和下面那排「換玩法」一樣，不留瀏覽紀錄
    e.preventDefault();
    history.replaceState(history.state, '', link.hash);
    dispatchEvent(new Event('hashchange'));
  });
  main.addEventListener('click', () => {
    if (trip && !demo) return;
    if (stage.now - labelAt < 0.5) return; // 連點的第二下，字已經換了
    take();
    if (!coiled()) {
      say('抓好，要捲了。');
      if (stage.calm) return wind(1);
      trip = { from: t, to: 1, k: 0, secs: 1.2 + 3.6 * (1 - t) };
    } else if (pick) look(null);
    else setMid(c === MID.max ? MID.min : MID.max);
  });
  fakeKey.addEventListener('click', () => {
    take();
    fake = !fake;
    if (fake) { sawFake = true; fakes = fakeLamps(Math.floor(Math.random() * 1e9)); } // 每次重抽，不挑一組特別好看的
    stir();
    say(fake ? '每一段路的燈一樣多，也只放在奇數上，位置重抽。' : '換回真的。');
    sound.click({ gain: 0.1 });
    controls();
  });
  swap.addEventListener('click', () => {
    take();
    drum = !drum;
    fake = false;
    pick = null;
    goPan = { x: 0, y: 0 };
    stir();
    if (drum) sayDrum(); else if (t < 1) verdict(); else say('捲回螺旋。');
    sound.click({ gain: 0.1 });
    controls();
  });
  bar.addEventListener('input', () => { take(); if (drum) setLoop(+bar.value); else wind(+bar.value / 1000); });
  for (const [key, d] of [[less, -1], [more, 1]] as const) {
    // 按住就一直加，41 太遠了
    key.addEventListener('pointerdown', (e) => { if (e.button) return; nudge(d); hold = d; holdFor = -0.35; });
    for (const off of ['pointerup', 'pointercancel', 'pointerleave']) key.addEventListener(off, () => { hold = 0; });
    key.addEventListener('contextmenu', (e) => e.preventDefault());
    key.addEventListener('click', (e) => { if (e.detail === 0) nudge(d); }); // 鍵盤按的
  }

  /** 畫面上 (x, y) 是幾號 */
  function numberAt(x: number, y: number): number | null {
    const p = plan(stage.scene), cell = cellFor(p, 1) * Math.exp(now.zoom);
    if (y > p.bottom) return null;
    const n = c + cellAt(Math.round((x - p.midX) / cell + now.panX), Math.round(now.panY - (y - p.midY) / cell));
    return n <= END ? n : null;
  }
  const still = () => coiled() && now.t === 1 && now.c === c && now.rows === 0;
  // 玩法的介面沒有「滑過」，只有滑鼠需要，自己接
  const canvas = stage.g.canvas;
  canvas.addEventListener('pointermove', (e) => {
    if (!active || e.pointerType !== 'mouse') return;
    hover = e.buttons || !still() || pick ? null : numberAt(e.offsetX, e.offsetY);
  });
  canvas.addEventListener('pointerleave', () => { hover = null; });

  function zoomGoal() {
    const p = plan(stage.scene), base = cellFor(p, 1);
    if (!coiled()) return 0;
    if (pick) return Math.log(46 / base);
    if (c === 1) return stage.scene.w <= 640 ? Math.log(cellAcross(p, NEAR) / base) : 0;
    return Math.log(cellAcross(p, Math.max(run(c) + 10, stage.scene.w <= 640 ? 18 : 24)) / base);
  }
  const chase = (key: keyof typeof now, to: number, rate: number, dt: number, near: number) => {
    now[key] = stage.calm || Math.abs(now[key] - to) < near ? to : damp(now[key], to, rate, dt);
    return now[key] === to;
  };

  function update(dt: number) {
    before = { ...now };
    if (demo && !trip && (wait -= dt) <= 0) trip = { from: 0, to: TASTE, k: 0, secs: 2.8, done: () => { demo = false; say(HOW); } };
    if (trip) {
      const { from, to, secs, done } = trip;
      trip.k = Math.min(1, trip.k + dt / secs);
      const end = trip.k === 1;
      wind(end ? to : lerp(from, to, trip.k * trip.k * (3 - 2 * trip.k)));
      if (end) { trip = null; done?.(); }
    }
    if (hold && (holdFor += dt) > 0) { holdFor -= 0.07; nudge(hold); }

    const tick = Math.floor(now.t * 40), was = now.t;
    const a = chase('t', t, 16, dt, 0.0004), b = chase('c', c, 6, dt, 0.02);
    chase('w', w, 14, dt, 0.004);
    const z = chase('zoom', zoomGoal(), 5, dt, 0.004), x = chase('panX', goPan.x, grip ? 60 : 7, dt, 0.01), y = chase('panY', goPan.y, grip ? 60 : 7, dt, 0.01);
    now.fake = stage.calm ? +fake : clamp(now.fake + (fake ? dt : -dt) * 1.8, 0, 1);
    now.rows = stage.calm ? +drum : clamp(now.rows + (drum ? dt : -dt) / 1.1, 0, 1);
    // 捲的時候喀啦喀啦，越緊越高
    if (!drum && Math.floor(now.t * 40) !== tick) sound.tone({ freq: 160 + now.t * 260, type: 'triangle', gain: 0.05, release: 0.06, id: 'wind', gap: 30 });
    if (now.t === 1 && was < 1) {
      sound.chord(['C4', 'G4', 'E5'], { strum: 0.05 });
      controls();
    }

    const parked = a && b && now.rows === +drum && now.fake === +fake, long = run(c);
    const show = parked && coiled() && !pick && long > 0;
    if (show && Math.abs(now.zoom - zoomGoal()) < 0.12) {
      const last = Math.floor(drawn);
      drawn = stage.calm ? long + 1 : Math.min(long + 1, drawn + dt * (12 + drawn * 0.9));
      // 一盞一盞往上爬，最後那格是悶的
      if (Math.floor(drawn) > last && !stage.calm) {
        if (drawn <= long) sound.tone({ freq: 262 * 2 ** (last / 22), type: 'triangle', gain: 0.1, release: 0.35, id: 'climb', gap: 20 });
        else if (long > 1 && !fake) sound.thud({ freq: 70, gain: 0.25 });
      }
    } else if (!fake && now.fake === 0 && !show) drawn = 0;
    const showing = coiled() && !pick && drawn > 0 && long > 1;
    dim = stage.calm ? +showing : damp(dim, +showing, 6, dt);
    if (!settled && parked && z && x && y && (!show || drawn >= long + 1) && !trip && !demo) {
      settled = true;
      if (coiled()) verdict();
    }
  }

  controls();
  if (stage.calm) { t = TASTE; say(HOW); controls(); }

  return {
    enter() { active = true; controls(); },
    leave() { take(); if (!drum && t < 1) verdict(); active = grip = false; hold = 0; hover = null; },
    update,
    draw(alpha) {
      const v = Object.fromEntries((Object.keys(now) as (keyof typeof now)[]).map((k) => [k, lerp(before[k], now[k], alpha)])) as typeof now;
      const p = plan(stage.scene), long = run(c);
      paint(stage.g, stage.scene, {
        ...v, cell: cellFor(p, v.t) * Math.exp(v.zoom), fakes, drawn, dim,
        line: long ? { c, long, on: now.fake > 0.5 ? isFake : isPrime } : null,
        mark: !still() ? null : pick ? { n: pick, label: false } : hover ? { n: hover, label: true } : null,
      });
    },
    down() { take(); grip = true; slip = 0; if (!drum && t < 1) verdict(); },
    move(p) {
      const cell = cellFor(plan(stage.scene), 1) * Math.exp(now.zoom);
      if (drum) {
        slip += p.dx / (stage.scene.w <= 640 ? 13 : 20);
        const d = Math.trunc(slip);
        if (d) { slip -= d; setLoop(w + d); }
      } else if (pick) goPan = { x: clamp(goPan.x - p.dx / cell, -128, 128), y: clamp(goPan.y + p.dy / cell, -128, 128) };
      else if (coiled() && c === 1 && stage.scene.w <= 640) {
        // 手機捲好之後只看得到中間，拖是看外面；要放鬆回直路用拉桿
        const edge = 128 - NEAR / 2;
        goPan = { x: clamp(goPan.x - p.dx / cell, -edge, edge), y: clamp(goPan.y + p.dy / cell, -edge, edge) };
      }
      else if (Math.abs(p.x - p.startX) > 6) wind(t + p.dx / Math.min(820, stage.scene.w * 1.5));
    },
    up(p, tap) {
      grip = false;
      if (drum) return;
      if (tap) {
        const n = still() ? numberAt(p.x, p.y) : null;
        if (n) look(n === pick ? null : n);
      } else if (!pick && t > 0.965) wind(1); // 差一點點就幫他捲到底
    },
    cancel() { grip = false; hold = 0; },
    key(code, down) {
      const d = code === 'ArrowRight' ? 1 : code === 'ArrowLeft' ? -1 : 0;
      if (!down) return false;
      if (d) { take(); if (drum) setLoop(w + d); else wind(t + d * 0.05); return true; }
      if (code === 'Minus' || code === 'Equal') { if (!drum && !still()) return false; nudge(code === 'Equal' ? 1 : -1); return true; }
      if (code === 'Escape' && pick) { look(null); return true; }
      if (code === 'Space' && !drum) { main.click(); return true; }
      return false;
    },
    wheel(dx) { take(); if (drum) { slip += dx / 40; const d = Math.trunc(slip); if (d) { slip -= d; setLoop(w + d); } } else if (!pick) wind(t + dx / 1400); },
    debug: {
      wind: (to: number) => { take(); wind(to); }, setMid, setLoop, look,
      get state() { return { t, c, w, drum, fake, pick, hover, drawn, settled, now: { ...now } }; },
    },
  };
};
