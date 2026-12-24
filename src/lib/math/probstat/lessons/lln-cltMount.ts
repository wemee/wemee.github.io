/** 第 2 課的主圖：上面亂畫，下面十排一起變。算在 lln-clt.ts，畫在 lln-cltArt.ts */
import { createRng, debug, onDrag, reducedMotion, sound } from '@/lib/kit';
import { Plot, createPaper, pin, quiz, reveal, sfx } from '@/lib/math/paper';
import { liftStamp } from './liftStamp';
import { UGLY, WIDE, average, blank, borrowed, facts, needs, percent, pick, pickCauchy, short, strike, xOf, type Hill, type Row } from './lln-clt';
import { drawHills, drawThread, layRows, type Lay, type Scene, type Thread } from './lln-cltArt';

const DESK = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];
const PHONE = [1, 2, 3, 4, 6, 8, 12, 16, 32];
/** 畫得夠醜／贏過 32 的門檻（%），lln-clt.test.ts 證明都做得到 */
export const UGLY_ENOUGH = 40;
export const BELL_ENOUGH = 98;
export const HOLD_OUT = 90;

export function mountHills(): void {
  const rng = createRng();
  const test = quiz();
  const $ = <T extends HTMLElement>(id: string) => document.querySelector<T>(id)!;
  const zone = $('#pad');
  const [wipe, scrawl, straighten, villainBtn, dig] = ['#wipe', '#scrawl', '#straighten', '#villain', '#dig'].map((id) => $<HTMLButtonElement>(id));

  let hill: Hill = blank();
  let rows: Row[] = [];
  let ns: number[] = DESK;
  /** 往下挖的時候用自己的一組 n */
  let deep: number[] | null = null;
  let straight = 0;
  let villain = false;
  let threads: Thread[] = [];
  /** 目前這條紅線要不要出聲 */
  let loud = false;
  let demo = true;
  /** 示範或「幫我亂畫」給的那座。大半還是它的話，挑戰不算 */
  let given: Hill | null = null;
  let drawing = false;
  let tries = 0;

  const paper = createPaper('#stage', {
    grid: 'dots',
    view: { x: [0, 1], y: [0, 1], free: true },
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    label: '最上面一格可以亂畫一座山，下面每一排是抓幾個出來取平均之後的分布，越往下越像鐘形',
    draw,
  });

  /* -------------------------------------------- 山是算好存起來的一張圖，紅線每一幀另外疊上去 */

  const layer = document.createElement('canvas');
  const under = new Plot(layer.getContext('2d')!);
  let lay: Lay = layRows(under.g, 1, 1, 0, 2);
  let dirty = true;
  let seenLit: string | null = null;

  function scene(): Scene {
    return { lay, rows, hill, facts: facts(hill), straight, villain, lit: paper.lit };
  }

  function layout(): void {
    ns = deep ?? (paper.w < 600 ? PHONE : DESK);
    lay = layRows(under.g, paper.w, paper.h, paper.covered, ns.length);
    // 黃色虛線框就是這一塊的邊：手機左上角有靜音鈕，兩邊有數字，都不能壓到
    const out = lay.frame;
    Object.assign(zone.style, { left: `${lay.x0 - out}px`, width: `${lay.x1 - lay.x0 + out * 2}px`, top: `${lay.top - 12}px`, height: `${lay.tall + 26}px` });
    remake();
  }

  function remake(): void {
    rows = villain ? ns.map((n) => ({ n }) as Row) : average(hill, ns);
    zone.toggleAttribute('data-empty', !rows.length);
    dirty = true;
    paper.redraw();
  }

  function draw(p: typeof paper): void {
    if (dirty || seenLit !== p.lit) {
      dirty = false;
      seenLit = p.lit;
      const { width, height } = p.canvas;
      if (layer.width !== width || layer.height !== height) [layer.width, layer.height] = [width, height];
      const g = under.g;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, width, height);
      g.setTransform(p.g.getTransform());
      under.fit(p.w, p.h, { x: [0, 1], y: [0, 1], free: true });
      under.lit = p.lit;
      under.begin();
      drawHills(under, scene());
    }
    p.g.save();
    p.g.setTransform(1, 0, 0, 1, 0, 0);
    p.g.drawImage(layer, 0, 0);
    p.g.restore();
    p.hits.push(...under.hits);
    const s = scene();
    if (rows.length) for (const t of threads) drawThread(p, s, t);
    if (!rows.length) p.text('在這裡亂畫一座山', p.inv([(lay.x0 + lay.x1) / 2, lay.top + lay.tall * 0.5]), { pen: 'pencil', size: lay.small ? 22 : 30, align: 'center' });
  }

  /* -------------------------------------------- 紅線 */

  function throwOne(aloud: boolean): void {
    if (!rows.length) return;
    const mass = facts(hill).mass;
    let sum = 0;
    let c = 0;
    const at = ns.map((n) => {
      // 挖很深的時候不用真的抓一百萬個：超過一萬個之後平均已經不會動了
      for (; c < Math.min(n, 10000); c++) sum += villain ? pickCauchy(rng) : pick(hill, rng, mass);
      return sum / c;
    });
    threads = [...threads.filter((t) => t.ink < 1 || t.step >= ns.length - 1).slice(-7), { at, step: 0, ink: 1 }];
    loud = aloud;
    if (aloud) note(at[0], 0);
    if (reducedMotion()) {
      for (const t of threads) t.ink = 0.25;
      Object.assign(threads[threads.length - 1], { step: ns.length - 1, ink: 1 });
      return paper.redraw();
    }
    run();
  }

  /** 音高就是目前的平均：一開始亂跳，後來停在同一個音 */
  const note = (mean: number, i: number) => {
    const at = Math.min(Math.max(mean / WIDE, -0.2), 1.2);
    sound.pluck(196 * 2 ** (at * 2.2), { gain: 0.24 + i * 0.008, pan: at * 1.2 - 0.6, id: 'thread', gap: 60 });
  };

  let running = false;
  let rest = 0;
  function run(): void {
    if (running) return;
    running = true;
    rest = 0;
    paper.play((dt) => {
      const t = threads[threads.length - 1];
      if (!t || drawing) return;
      const end = ns.length - 1;
      if (t.step < end) {
        const before = Math.floor(t.step);
        t.step = Math.min(t.step + dt * (2.6 + t.step * 0.55), end);
        const now = Math.floor(t.step);
        if (loud && now > before) note(t.at[now], now);
        rest = 0;
        return;
      }
      rest += dt;
      for (const o of threads) if (o !== t || rest > 0.9) o.ink = Math.max(o.ink - dt * 0.9, o === t ? 0.5 : 0.2);
      if (rest > 1.5) throwOne(false);
    });
  }

  /* -------------------------------------------- 畫山 */

  const heightAt = (y: number) => Math.min(Math.max((lay.base[0] - y) / lay.tall, 0), 1);
  const spot = (p: { x: number; y: number }): [number, number] => [Math.min(Math.max(((p.x - lay.x0) / (lay.x1 - lay.x0)) * WIDE, 0), WIDE - 1e-3), heightAt(p.y)];
  let pen: [number, number] = [0, 0];

  /** 手一碰到這張紙（畫、點、按鈕）：示範停、公式釘住的螢光筆收掉、蓋在圖上的章讓開（得分欄還有一顆） */
  function begin(): void {
    paper.touch();
    pin(null);
    liftStamp(paper.el);
    acts++;
    drawing = false;
  }
  /** 手動過幾次。幫忙畫到一半被打斷，就不要再畫了 */
  let acts = 0;

  /** 每次下筆之前：把柯西請下台、把示範的山擦掉 */
  function ready(): void {
    begin();
    if (villain || deep) leave();
    if (straight) void pull(0);
    if (demo) {
      hill = blank();
      given = null;
    }
    demo = false;
    threads = [];
  }

  onDrag(zone, {
    point: (e) => {
      const r = paper.el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    },
    start: (p) => {
      ready();
      drawing = true;
      pen = spot(p);
      strike(hill, pen, pen);
      sfx.tap();
      remake();
    },
    move: (p) => {
      const to = spot(p);
      strike(hill, pen, to);
      pen = to;
      sfx.scratch(Math.hypot(p.dx, p.dy) / 14);
      remake();
    },
    end: () => {
      drawing = false;
      judge();
      throwOne(true);
    },
  });

  // 沒有滑鼠也能畫：左右移筆，上下把那裡加高、壓低
  let caret = WIDE / 2;
  const mark = zone.querySelector('i')!;
  const show = () => {
    mark.style.left = `${lay.x0 - zone.offsetLeft + (caret / WIDE) * (lay.x1 - lay.x0)}px`;
    zone.setAttribute('aria-valuetext', `位置 ${caret.toFixed(1)}，高度 ${Math.round(hill[Math.min(Math.floor((caret / WIDE) * hill.length), hill.length - 1)] * 100)}%`);
  };
  zone.addEventListener('focus', show);
  zone.addEventListener('keydown', (e) => {
    const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] ?? [];
    if (x === undefined || y === undefined) return;
    e.preventDefault();
    caret = Math.min(Math.max(caret + x * (e.shiftKey ? 1 : 0.25), 0.1), WIDE - 0.1);
    if (y) {
      ready();
      const to = Math.min(Math.max(hill[Math.floor((caret / WIDE) * hill.length)] + y * (e.shiftKey ? 0.3 : 0.06), 0), 1);
      strike(hill, [caret, to], [caret, to]);
      remake();
      judge();
      throwOne(false);
    }
    show();
  });

  // 點下面的山：抓一串，聽它停下來。先攔下來，不然紙會把碰到的那條線釘成黃的，一次點擊只做一件事
  paper.el.addEventListener('click', (e) => {
    if (e.target !== paper.canvas) return;
    e.stopPropagation();
    begin();
    if (!rows.length) return;
    demo = false;
    throwOne(true);
    reveal('thread');
  }, { capture: true });

  /** 看這座山：還不像鐘就給「再往下挖」 */
  function look(): { first: number; last: number } {
    const [first, last] = [rows[0], rows[rows.length - 1]].map((r) => percent(r.bell));
    dig.hidden = last >= HOLD_OUT;
    if (last >= 95) reveal('draw');
    return { first, last };
  }

  /** 只在自己下筆之後叫。幫你畫的不算 */
  function judge(): void {
    if (rows.length < 2 || villain || deep) return;
    const { first, last } = look();
    const mine = !given || borrowed(hill, given) < 0.5;
    if (first < UGLY_ENOUGH && last >= BELL_ENOUGH && !mine && !won[0]) return test.say('夠醜，可是大半是我畫的，不算。按「擦掉」自己來一座');
    if (first < UGLY_ENOUGH && last >= BELL_ENOUGH) {
      test.check(0);
      won[0] = true;
    }
    if (last < HOLD_OUT) {
      test.check(1);
      won[1] = true;
      reveal('hold');
      return test.say('');
    }
    if (test.passed) return;
    if (!won[0]) return test.say(first >= UGLY_ENOUGH ? `第 1 排就有 ${first}% 像鐘了，再醜一點` : `夠醜了，可是第 32 排才 ${last}%，兩邊再平均一點`);
    tries++;
    test.say(tries < 3 ? `第 32 排還是 ${last}% 像鐘，它贏` : `還是 ${last}%。想想看：什麼東西很少出現，一出現就把平均拖走？`);
  }
  const won = [false, false];

  /* -------------------------------------------- 按鈕 */

  const pull = (to: number) => {
    const from = straight;
    straighten.textContent = to ? '拉回來' : '拉直';
    return paper.tween(900, (k) => {
      straight = from + (to - from) * k;
      dirty = true;
    });
  };
  /** 柯西下台、從深處回來 */
  function leave(): void {
    villain = false;
    deep = null;
    threads = [];
    villainBtn.setAttribute('aria-pressed', 'false');
    layout();
  }

  wipe.addEventListener('click', () => {
    begin();
    demo = false;
    given = null;
    dig.hidden = true;
    straight = 0;
    straighten.textContent = '拉直';
    hill = blank();
    leave();
    sfx.flip();
  });
  let turn = 0;
  scrawl.addEventListener('click', () => {
    begin();
    demo = false;
    dig.hidden = true;
    leave();
    given = UGLY[(turn = (turn + 1) % UGLY.length)];
    const act = acts;
    void sketch(given, 700).then(() => {
      if (act !== acts) return;
      look();
      test.say(won[0] ? '' : '這座是我畫的，不算。換你畫一座更醜的');
      throwOne(true);
    });
  });
  straighten.addEventListener('click', () => {
    begin();
    demo = false;
    if (villain) leave();
    if (!rows.length) return;
    sfx.flip();
    void pull(straight > 0.5 ? 0 : 1).then(() => straight === 1 && reveal('straight'));
  });
  villainBtn.addEventListener('click', () => {
    begin();
    demo = false;
    dig.hidden = true;
    if (villain) {
      leave();
      return throwOne(false);
    }
    leave();
    if (straight) void pull(0);
    villain = true;
    villainBtn.setAttribute('aria-pressed', 'true');
    remake();
    sound.tone({ freq: 98, to: 92, type: 'sawtooth', attack: 0.02, release: 0.5, gain: 0.1, filter: { freq: 700 } });
    throwOne(true);
    reveal('cauchy');
  });
  dig.addEventListener('click', () => {
    begin();
    dig.hidden = true;
    const n = needs(hill, 0.97);
    const deepest = Math.log2(n);
    const count = paper.w < 600 ? 7 : 8;
    deep = [...new Set(Array.from({ length: count }, (_, i) => 2 ** Math.round((deepest * i) / (count - 1))))];
    threads = [];
    layout();
    sound.thud({ freq: 70, gain: 0.5 });
    for (const el of document.querySelectorAll('[data-deep]')) el.textContent = short(n);
    // 中途又去畫新的山，就不要再拉了
    void paper.tween(700, () => {}).then(() => deep && pull(1)).then(() => {
      if (!deep) return;
      throwOne(true);
      reveal('deep');
    });
  });

  /** 一筆一筆把一座山描出來 */
  function sketch(to: Hill, ms: number): Promise<void> {
    hill = blank();
    drawing = true;
    threads = [];
    let done = 0;
    const act = acts;
    return paper.tween(ms, (k) => {
      if (act !== acts) return;
      const until = Math.round(k * to.length);
      for (; done < until; done++) hill[done] = to[done];
      if (k < 1 && done) sfx.scratch(0.4);
      remake();
      if (k === 1) drawing = false;
    }, { ease: (k) => k });
  }

  /* -------------------------------------------- 開場 */

  new ResizeObserver(layout).observe(paper.el);
  // 兩邊留多少是照字寬量的，手寫字體載好要重量一次
  document.fonts?.addEventListener('loadingdone', layout);
  layout();
  let next = 0;
  let which = 0;
  let from = 0;
  let current = -1;
  paper.attract((t) => {
    if (t >= next && !(next && reducedMotion())) {
      next = t + 11;
      from = t;
      which = (which + 1) % UGLY.length;
      given = UGLY[which];
      hill = blank();
      threads = [];
      current = -1;
    }
    const until = reducedMotion() ? hill.length : Math.min(Math.floor(((t - from) / 2.2) * hill.length), hill.length);
    if (current === hill.length || until === current) return;
    drawing = true;
    for (let i = Math.max(current, 0); i < until; i++) hill[i] = UGLY[which][i];
    current = until;
    remake();
    if (until === hill.length) {
      drawing = false;
      throwOne(false);
    }
  });
  // 有人碰了就停在畫到一半的那座，不要空著
  paper.onTouch(() => (drawing = false));

  debug({
    paper,
    get state() {
      return { bells: rows.map((r) => r.bell), ns, straight, villain, won, mass: facts(hill).mass };
    },
    setHill(f: (x: number) => number) {
      demo = false;
      given = null;
      hill = hill.map((_, i) => Math.min(Math.max(f(xOf(i)), 0), 1));
      remake();
      judge();
    },
    throwOne,
  });
}
