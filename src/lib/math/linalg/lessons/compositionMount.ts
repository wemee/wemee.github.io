/** 矩陣組合這一課的接線：印章可以抓、可以點；上面那排印可以拖著換順序、黏成一顆 */
import { clamp, createParticles, damp, ease, lerp, onDrag, reducedMotion, sound } from '@/lib/kit';
import { createPaper, onLight, quiz, reveal, sfx, type Paper } from '../../paper';
import type { Pt } from '../../paper/pen';
import { compare, glue, hint, BASIC, MAX, PRESS, swappedForFree, TASKS, total, TURN, type Op, type Task } from './composition';
import { drawGiraffe, OUTLINE } from './giraffe';
import { act, after, I, same, type Mat } from './mat';
import { drawSeal, drawStamp, sealWidth, type StampPose } from './stampDraw';
import { drawMatrix, matrixSize } from './transformDraw';

/** 滑過公式的哪一項，圖上亮哪一顆 */
const PART: Record<string, string> = { press: 'S', turn: 'R', flip: 'F', 'turn+press': 'SR', 'press+turn': 'RS' };
const SR = total([TURN, PRESS]);
const RS = total([PRESS, TURN]);

interface Token {
  op: Op;
  x: number;
  /** 剛蓋下去彈一下 */
  pop: number;
}
interface Shelf {
  op: Op;
  x: number;
  button: HTMLButtonElement;
}

export function mountComposition(stage: HTMLElement) {
  const test = quiz();
  const [glueButton, freshButton, startButton] = ['glue', 'fresh', 'start'].map((k) => document.querySelector<HTMLButtonElement>(`[data-do="${k}"]`)!);

  /** 蓋過的章，先蓋的在前面 */
  let tokens: Token[] = [];
  /** 畫面上這隻現在的樣子（動到一半也算） */
  let shown: Mat = I;
  /** 剛才那個順序：紅色那隻 */
  let ghost: { seq: Op[]; m: Mat } | null = null;
  let said = '';
  let task: Task | null = null;
  let step = 0;
  let showNumbers = false;
  let dragging: { token: Token; x: number } | null = null;
  const flying = new Set<{ op: Op; pose: StampPose }>();
  const rings: { at: Pt; t: number }[] = [];
  const sparks = createParticles(80);
  const seq = () => tokens.map((t) => t.op);

  const paper = createPaper(stage, {
    grid: 'square',
    view: { x: [-1.85, 1.85], y: [-1.78, 1.78] },
    pad: padding(stage),
    label: '一隻長頸鹿站在方格紙上。桌邊有「轉」「壓」「翻」三顆印章，蓋下去長頸鹿就跟著變；上面一排記著蓋過的章',
    draw,
  });
  // 手機轉向時上下要留的不一樣
  new ResizeObserver(() => {
    Object.assign(paper.pad, padding(stage));
    paper.refit();
    settle(1);
  }).observe(stage);

  /* ---------------------------------------------- 版面（px） */

  function place(p: Paper) {
    const width = p.w - p.covered;
    const small = p.w < 620;
    return {
      small,
      width,
      seal: small ? 42 : 58,
      gap: small ? 7 : 10,
      scale: small ? 0.76 : 1.12,
      cx: small ? width / 2 - 14 : width / 2,
      stripY: small ? 34 : 56,
      shelfY: p.h - (small ? 14 : 22),
      pitch: small ? 66 : 98,
    };
  }
  /** 上面那排：長頸鹿在最右邊，先蓋的貼著牠，後蓋的往左加 */
  function strip(p: Paper, ops: readonly Op[], size: number, gap: number, cx: number) {
    const widths = ops.map((op) => sealWidth(op.name, size));
    const whole = widths.reduce((s, w) => s + w + gap, 0) + size;
    let x = cx + whole / 2 - size;
    const xs = widths.map((w) => {
      x -= gap + w;
      return x + w / 2;
    });
    return { xs, icon: cx + whole / 2 - size / 2 };
  }
  const slotX = (n: number, p: Paper) => {
    const { small, cx, pitch } = place(p);
    return small ? 40 + n * pitch : cx + (n - (shelf.length - 1) / 2) * pitch;
  };

  /* ---------------------------------------------- 畫 */

  function draw(p: Paper) {
    const { g } = p;
    const L = place(p);
    const lit = p.lit;
    const started = tokens.length > 0 || flying.size > 0;
    if (started && !ghost && !task && !same(shown, I)) drawGiraffe(p, I, { pen: 'pencil', alpha: 0.2, width: 1.8 });
    if (ghost) drawGiraffe(p, ghost.m, { pen: 'red' });
    drawGiraffe(p, shown, { pen: 'ink' });
    if (task) OUTLINE.forEach((k, n) => p.curve(k.map((v) => act(task!.goal, v)), { pen: 'red', width: 3, dash: [9, 7], seed: 300 + n }));
    // 滑到公式的 SR、RS：不管現在蓋了什麼，都把那一隻叫出來看
    if (lit === 'SR') spotlight(p, SR);
    if (lit === 'RS') spotlight(p, RS);

    drawStrip(p, L);
    if (said) p.text(said, p.inv([L.cx, L.shelfY - (L.small ? 90 : 132)]), { pen: 'red', size: L.small ? 19 : 25, align: 'center' });
    if (showNumbers && !task) {
      const m = total(seq());
      const size = L.small ? 17 : 25;
      const [w] = matrixSize(2, 2, size);
      drawMatrix(p, [{ cells: m[0], pen: 'ink' }, { cells: m[1], pen: 'ink' }], L.small ? [L.width - 10 - w / 2, 118] : [L.width - 28 - w / 2, L.stripY + 26], size);
    }

    for (const ring of rings) {
      const r = 30 + ring.t * 95 * L.scale;
      g.save();
      g.strokeStyle = `rgb(31 58 110 / ${0.5 * (1 - ring.t)})`;
      g.lineWidth = 3.5 * (1 - ring.t) + 0.5;
      g.beginPath();
      g.ellipse(ring.at[0], ring.at[1], r, r * 0.42, 0, 0, 7);
      g.stroke();
      g.restore();
    }
    sparks.each((k, t) => {
      g.save();
      g.globalAlpha = 1 - t;
      g.fillStyle = k.color;
      g.beginPath();
      g.arc(k.x, k.y, k.size * (1 - t * 0.5), 0, 7);
      g.fill();
      g.restore();
    });

    for (const s of shelf) {
      const away = [...flying].some((f) => f.op === s.op);
      const spent = isSpent(s.op);
      if (away) {
        // 章拿走了，桌上留一圈印子
        g.save();
        g.strokeStyle = '#a9bcdb';
        g.setLineDash([5, 5]);
        g.lineWidth = 1.5;
        g.beginPath();
        g.ellipse(s.x, L.shelfY - 2, 34 * L.scale, 8 * L.scale, 0, 0, 7);
        g.stroke();
        g.restore();
      } else drawStamp(p, s.op.name, { at: [s.x, L.shelfY], scale: L.scale * (s.op.name.length > 2 ? 0.86 : 1), alpha: spent ? 0.22 : 1, lit: !!lit && PART[s.op.id] === lit });
    }
    for (const f of flying) drawStamp(p, f.op.name, f.pose);
  }

  function spotlight(p: Paper, m: Mat) {
    for (const k of OUTLINE) p.fillPx(k.map((v) => p.px(act(m, v))), '#ffc61a', { alpha: 1.6 });
    // 紅的那隻被點到還是紅的，才認得出是剛才那一隻
    drawGiraffe(p, m, { pen: ghost && same(ghost.m, m) ? 'red' : 'ink' });
  }

  function drawStrip(p: Paper, L: ReturnType<typeof place>) {
    if (!tokens.length) return;
    const ops = seq();
    const { icon } = strip(p, ops, L.seal, L.gap, L.cx);
    mini(p, I, [icon, L.stripY], L.seal * 0.98, 'ink');
    tokens.forEach((t, n) => {
      const held = dragging?.token === t;
      const lit = !!p.lit && (PART[t.op.id] === p.lit || (p.lit === 'SR' && same(total(ops), SR)) || (p.lit === 'RS' && same(total(ops), RS)));
      drawSeal(p, t.op.name, [held ? dragging!.x : t.x, L.stripY - (held ? 5 : 0)], L.seal * (1 + t.pop * 0.35), { grab: tokens.length > 1, held: held || lit, tilt: ((n * 37) % 5 - 2) * 0.018, part: PART[t.op.id] });
    });
    const y = L.stripY + L.seal * 0.5 + (L.small ? 13 : 17);
    const label = (s: string, x: number) => p.text(s, p.inv([x, y]), { pen: 'pencil', size: L.small ? 15 : 17, align: 'center' });
    if (tokens.length > 1 && !ghost) {
      label('先', tokens[0].x);
      label('後', tokens[tokens.length - 1].x);
    }
    if (ghost) {
      const size = L.seal * 0.62;
      const red = strip(p, ghost.seq, size, L.gap * 0.7, L.cx);
      const ry = L.stripY + L.seal * 0.5 + size * 0.5 + (L.small ? 8 : 12);
      ghost.seq.forEach((op, n) => drawSeal(p, op.name, [red.xs[n], ry], size, { pen: 'red' }));
      mini(p, I, [red.icon, ry], size, 'red');
    }
  }

  /** 算式最右邊那隻小的 */
  function mini(p: Paper, m: Mat, [x, y]: Pt, h: number, pen: 'ink' | 'red') {
    const keep = [p.ox, p.oy, p.ux, p.uy];
    [p.ox, p.oy] = [x, y];
    p.ux = p.uy = h / 3.6;
    drawGiraffe(p, m, { pen, width: 1.5, seed: 200 });
    [p.ox, p.oy, p.ux, p.uy] = keep;
  }

  /* ---------------------------------------------- 動 */

  /** 每一段動畫都記得自己是哪一輪的；換了紙、或示範被打斷，舊的就自己停 */
  let run = 0;
  let queue: Promise<void> = Promise.resolve();
  const alive = (mine: number) => mine === run;
  const wait = (ms: number) => (reducedMotion() ? Promise.resolve() : paper.tween(ms, () => {}));
  const enqueue = (job: (mine: number) => Promise<void>) => {
    const mine = run;
    queue = queue.then(() => (alive(mine) ? job(mine) : undefined));
    return queue;
  };

  /** 印和架上的章滑到自己的位置。k ＝ 1 直接到位 */
  let ticking = false;
  function settle(k = 0) {
    const L = place(paper);
    const step = (dt: number) => {
      const { xs } = strip(paper, seq(), L.seal, L.gap, L.cx);
      let moving = false;
      const go = (now: number, to: number) => {
        const next = k === 1 ? to : damp(now, to, 16, dt);
        if (Math.abs(next - to) < 0.3) return to;
        moving = true;
        return next;
      };
      tokens.forEach((t, n) => {
        t.x = go(t.x, xs[n]);
        t.pop = go(t.pop * 100, 0) / 100;
      });
      shelf.forEach((s, n) => (s.x = go(s.x, slotX(n, paper))));
      return moving;
    };
    if (k === 1 || reducedMotion()) {
      k = 1;
      step(1);
      return syncButtons();
    }
    syncButtons();
    if (ticking) return;
    ticking = true;
    paper.play((dt) => {
      const moving = step(dt);
      sparks.update(dt);
      rings.forEach((r) => (r.t += dt * 2.6));
      while (rings[0]?.t >= 1) rings.shift();
      if (moving || rings.length || sparks.count || dragging) return;
      ticking = false;
      syncButtons();
      return false;
    });
  }

  /** 出題的時候每顆只准蓋一次，黏好的不准用 */
  const isSpent = (op: Op) => !!task && (op.id.includes('+') || tokens.filter((t) => t.op.id === op.id).length + [...flying].filter((f) => f.op.id === op.id).length > 0);

  function thud(op: Op) {
    sound.thud({ freq: op.id === 'press' ? 58 : op.id === 'turn' ? 92 : 112, gain: 0.75 });
    sound.noise({ id: 'hit', release: 0.08, gain: 0.26, filter: { freq: 1000 } });
    if (op.id === 'turn') sound.noise({ id: 'whoosh', delay: 0.03, attack: 0.09, release: 0.22, gain: 0.12, filter: { type: 'bandpass', freq: 500, to: 2600, q: 1.4 } });
    else if (op.id === 'press') sound.tone({ freq: 210, to: 74, type: 'triangle', attack: 0.005, release: 0.24, gain: 0.16 });
    else if (op.id === 'flip') sfx.flip();
    else sound.noise({ id: 'hit2', delay: 0.05, release: 0.1, gain: 0.2, filter: { freq: 700 } });
  }

  /** 一顆章從 from 飛過去、蓋下去、回到架上；token 是上面那排對應的印（重播時已經在了） */
  async function hit(mine: number, op: Op, token: Token | null, from?: StampPose, fast = false): Promise<void> {
    const L = place(paper);
    const home = (): Pt => [shelf.find((s) => s.op === op)?.x ?? L.cx, place(paper).shelfY];
    const start: StampPose = from ?? { at: home(), scale: L.scale };
    const [ox, oy] = paper.px([0, 0]);
    const spot: Pt = from ? from.at : [ox, oy + (L.small ? 24 : 34)];
    const f = { op, pose: { ...start } };
    const before = shown;
    flying.add(f);
    syncButtons();
    const big = L.scale * (L.small ? 1.35 : 1.45);
    const high = L.small ? 56 : 84;
    const lift0 = start.lift ?? 0;
    await paper.tween(from ? 90 : fast ? 150 : 210, (k) => {
      f.pose = { at: [lerp(start.at[0], spot[0], k), lerp(start.at[1], spot[1], k)], scale: lerp(start.scale, big, k), lift: lerp(lift0, high, k), tilt: lerp(start.tilt ?? 0, -0.13, k) };
    }, { ease: ease.outCubic });
    if (!alive(mine)) return;
    await paper.tween(85, (k) => (f.pose = { ...f.pose, lift: high * (1 - k), tilt: -0.13 * (1 - k) }), { ease: ease.inQuad });
    if (!alive(mine)) return;

    // 撞到紙
    thud(op);
    rings.push({ at: spot, t: 0 });
    if (!reducedMotion()) {
      sparks.burst({ x: spot[0], y: spot[1], count: 14, speed: [80, 320], size: [1.5, 4.5], life: [0.2, 0.5], drag: 5, gravity: 300, color: '#1f3a6e' });
      paper.canvas.animate([{ translate: '0 0' }, { translate: '0 6px' }, { translate: '-3px -3px' }, { translate: '2px 1px' }, { translate: '0 0' }], { duration: 200 });
    }
    if (!token) {
      token = { op, x: 0, pop: 0 };
      tokens.push(token);
      token.x = strip(paper, seq(), L.seal, L.gap, L.cx).xs[tokens.length - 1];
    }
    token.pop = 1;
    settle();
    const back = paper.tween(fast ? 260 : 380, (k) => {
      const to = home();
      // 先彈起來一點再放回架上
      f.pose = { at: [lerp(spot[0], to[0], k), lerp(spot[1], to[1], k)], scale: lerp(big, L.scale, k), lift: Math.sin(Math.PI * k) * high * 0.8, tilt: 0.1 * Math.sin(Math.PI * k), squash: Math.max(1 - k * 6, 0) };
    }).then(() => {
      flying.delete(f);
      syncButtons();
      paper.redraw();
    });
    await paper.tween(fast ? 300 : 430, (k) => {
      if (alive(mine)) shown = after(op.at(k), before);
    }, { ease: op.id.includes('+') ? ease.inOutCubic : ease.outBack });
    if (alive(mine)) shown = after(op.m, before);
    if (!fast) await Promise.race([back, wait(60)]);
  }

  /** 換一隻站好的 */
  function clean() {
    run++;
    queue = Promise.resolve();
    flying.clear();
    tokens = [];
    shown = I;
    ghost = null;
    said = '';
    dragging = null;
    syncButtons();
    paper.redraw();
  }

  /** 使用者蓋一顆 */
  function stamp(op: Op, from?: StampPose) {
    // 再多蓋一顆，和紅的那隻就不是同一組章了
    if (ghost) [ghost, said] = [null, ''];
    return enqueue(async (mine) => {
      if (isSpent(op)) return;
      // 蓋滿了：自動換一隻，不要讓人卡住
      if (tokens.length >= MAX) [tokens, shown] = [[], I];
      await hit(mine, op, null, from);
      if (!alive(mine)) return;
      if (tokens.length === 2 && tokens[0].op.id !== tokens[1].op.id) reveal('order');
      await grade(mine);
    });
  }

  /** 同樣的章換個順序：換一隻站好的，照新的順序重蓋一遍 */
  function reorder(next: Token[]) {
    const old = seq();
    tokens = next;
    ghost = task ? null : { seq: old, m: total(old) };
    said = '';
    settle();
    return enqueue(async (mine) => {
      shown = I;
      sfx.flip();
      await wait(180);
      for (const t of next) {
        if (!alive(mine)) return;
        await hit(mine, t.op, t, undefined, true);
      }
      if (!alive(mine)) return;
      if (ghost) said = compare(total(seq()), ghost.m);
      paper.redraw();
      if (!paper.touched) return;
      if (ghost && !same(ghost.m, total(seq()))) reveal('swap');
      if (!task && swappedForFree(old, seq())) {
        reveal('free');
        test.check(2);
        test.say('');
      }
      await grade(mine);
    });
  }

  /* ---------------------------------------------- 三題 */

  async function grade(mine: number) {
    if (!task) return;
    if (tokens.length < task.ops.length) return test.say('');
    const m = total(seq());
    if (!same(m, task.goal)) return test.say(hint(task, m) + '把上面的印對調，或換一隻。');
    test.say('');
    test.check(step++);
    await wait(1100);
    if (!alive(mine)) return;
    ask();
  }
  function ask() {
    clean();
    task = TASKS[step] ?? null;
    startButton.hidden = true;
    test.say(!task && !test.passed ? '章隨你蓋。蓋兩顆，再把上面的印對調看看。' : '');
    syncButtons();
    paper.redraw();
  }

  /* ---------------------------------------------- 手 */

  const holder = document.createElement('div');
  holder.className = 'stamp-hands';
  stage.append(holder);
  const button = (label: string) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.setAttribute('aria-label', label);
    holder.append(el);
    return el;
  };

  const onStage = (e: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const SAY: Record<string, string> = { turn: '「轉」：左轉 90 度', press: '「壓」：上下壓成一半', flip: '「翻」：左右相反' };
  const shelf: Shelf[] = [];
  function addStamp(op: Op) {
    const s: Shelf = { op, x: 0, button: button(`印章${SAY[op.id] ?? `「${op.name}」：黏成一顆的`}`) };
    shelf.push(s);
    s.x = slotX(shelf.length - 1, paper);
    let f: { op: Op; pose: StampPose } | null = null;
    let far = 0;
    onDrag(s.button, {
      point: onStage,
      start: () => {
        wakeUp(true);
        if (isSpent(op)) return false;
        const L = place(paper);
        far = 0;
        f = { op, pose: { at: [s.x, L.shelfY], scale: L.scale * 1.12, lift: 14 } };
        flying.add(f);
        sfx.tap();
        paper.redraw();
      },
      move: (p) => {
        if (!f) return;
        far = Math.max(far, Math.hypot(p.x - p.startX, p.y - p.startY));
        const L = place(paper);
        const k = clamp((p.startY - p.y) / 90, 0, 1);
        f.pose = { at: [f.pose.at[0] + p.dx, f.pose.at[1] + p.dy], scale: lerp(L.scale * 1.12, L.scale * 1.45, k), lift: lerp(14, 40, k), tilt: clamp(damp(f.pose.tilt ?? 0, p.dx * 0.03, 12, 1 / 60), -0.35, 0.35) };
        paper.redraw();
      },
      end: (_, cancelled) => {
        if (!f) return;
        const { pose } = f;
        flying.delete(f);
        f = null;
        const L = place(paper);
        if (cancelled || (far > 12 && pose.at[1] > L.shelfY - 40 * L.scale)) return paper.redraw();
        // 點一下：自己飛過去。拖過去：蓋在放手的地方
        void stamp(op, far > 12 ? { ...pose, at: [pose.at[0], pose.at[1]] } : undefined);
      },
    });
    s.button.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      wakeUp(true);
      if (!isSpent(op)) void stamp(op);
    });
    s.button.addEventListener('focus', () => paper.redraw());
  }

  const sealButtons = Array.from({ length: MAX }, (_, n) => {
    const el = button('');
    onDrag(el, {
      // 換位子的時候按鈕自己也會搬家，座標不能跟著按鈕算
      point: onStage,
      start: (p) => {
        wakeUp(false);
        if (tokens.length < 2 || !tokens[n] || busy()) return false;
        dragging = { token: tokens[n], x: tokens[n].x };
        p.event.preventDefault();
        sfx.tap();
        settle();
      },
      move: (p) => {
        if (!dragging) return;
        dragging.x += p.dx;
        // 越過隔壁的一半就先讓位，放手才算數
        const L = place(paper);
        const order = tokens.filter((t) => t !== dragging!.token);
        const xs = strip(paper, seq(), L.seal, L.gap, L.cx).xs;
        let to = 0;
        while (to < order.length && dragging.x < (xs[to] + xs[to + 1]) / 2) to++;
        order.splice(to, 0, dragging.token);
        if (order.some((t, k) => t !== tokens[k])) {
          before ??= tokens;
          tokens = order;
          sfx.snap();
          settle();
        }
        paper.redraw();
      },
      end: () => {
        if (!dragging) return;
        dragging.token.x = dragging.x;
        dragging = null;
        const was = before;
        before = null;
        if (was && was.some((t, k) => t !== tokens[k])) {
          const next = tokens;
          tokens = was;
          void reorder(next);
        } else settle();
      },
    });
    el.addEventListener('keydown', (e) => {
      const to = n + ({ ArrowLeft: 1, ArrowRight: -1 }[e.key] ?? 0);
      if (to === n || !tokens[to] || busy()) return;
      e.preventDefault();
      wakeUp(false);
      const next = [...tokens];
      [next[n], next[to]] = [next[to], next[n]];
      void reorder(next);
      sealButtons[to].focus();
    });
    return el;
  });
  /** 拖著印的時候，原來的順序 */
  let before: Token[] | null = null;
  const busy = () => flying.size > 0;

  function syncButtons() {
    const L = place(paper);
    for (const s of shelf) {
      s.button.style.cssText = `left:${s.x - (L.small ? 32 : 46)}px;top:${L.shelfY - 100 * L.scale}px;width:${L.small ? 64 : 92}px;height:${104 * L.scale}px`;
      s.button.setAttribute('aria-disabled', String(isSpent(s.op)));
    }
    sealButtons.forEach((el, n) => {
      const t = tokens[n];
      el.hidden = !t || tokens.length < 2;
      if (!t) return;
      const w = Math.max(sealWidth(t.op.name, L.seal), 44);
      if (dragging?.token !== t) el.style.cssText = `left:${t.x - w / 2}px;top:${L.stripY - 24}px;width:${w}px;height:${Math.max(L.seal, 44) + 4}px`;
      el.setAttribute('aria-label', `第 ${n + 1} 顆蓋的是「${t.op.name}」，按左右鍵換順序`);
    });
    glueButton.hidden = tokens.length < 2 || !!task;
    freshButton.hidden = !tokens.length;
  }

  glueButton.addEventListener('click', () => {
    wakeUp(false);
    if (tokens.length < 2 || busy()) return;
    void enqueue(async (mine) => {
      const op = glue(seq());
      const xs = tokens.map((t) => t.x);
      const mid = xs.reduce((a, b) => a + b, 0) / xs.length;
      [ghost, said] = [null, ''];
      await paper.tween(220, (k) => tokens.forEach((t, n) => (t.x = lerp(xs[n], mid + (xs[n] - mid) * 0.55, k))), { ease: ease.inQuad });
      if (!alive(mine)) return;
      sfx.snap();
      tokens = [{ op, x: mid, pop: 1 }];
      const old = shelf.findIndex((s) => s.op.id.includes('+'));
      if (old >= 0) shelf.splice(old, 1)[0].button.remove();
      addStamp(op);
      settle();
      await wait(420);
      if (!alive(mine)) return;
      // 用黏好的這顆，在一隻新的身上蓋一次
      shown = I;
      sfx.flip();
      await wait(380);
      if (!alive(mine)) return;
      await hit(mine, op, tokens[0]);
      if (!alive(mine)) return;
      said = `一顆抵${['', '', '兩', '三', '四'][op.id.split('+').length] ?? '好幾'}顆`;
      showNumbers = true;
      reveal('glue');
      paper.redraw();
    });
  });
  freshButton.addEventListener('click', () => {
    wakeUp(false);
    clean();
    if (task) test.say('');
    sfx.flip();
  });
  startButton.addEventListener('click', () => {
    wakeUp(true);
    step = 0;
    ask();
  });

  /* ---------------------------------------------- 沒人碰的時候自己蓋 */

  function wakeUp(fresh: boolean) {
    if (paper.touched) return;
    paper.touch();
    if (fresh) return clean();
    // 直接去拖上面的印：把示範做到一半的收好，接著用
    run++;
    queue = Promise.resolve();
    flying.clear();
    shown = total(seq());
    settle();
  }

  BASIC.forEach(addStamp);
  settle(1);
  onLight(() => paper.redraw());

  void (async () => {
    if (reducedMotion()) {
      tokens = [PRESS, TURN].map((op) => ({ op, x: 0, pop: 0 }));
      ghost = { seq: [TURN, PRESS], m: SR };
      shown = RS;
      said = compare(RS, SR);
      return settle(1);
    }
    const mine = run;
    const ok = () => alive(mine) && !paper.touched;
    await wait(450);
    while (ok()) {
      for (const op of [TURN, PRESS]) {
        if (!ok()) return;
        await hit(mine, op, null);
        await wait(260);
      }
      await wait(700);
      if (!ok()) return;
      const [a, b] = tokens;
      await reorder([b, a]);
      await wait(3400);
      if (!ok()) return;
      tokens = [];
      shown = I;
      ghost = null;
      said = '';
      syncButtons();
      await wait(700);
    }
  })();

  return {
    paper,
    get state() {
      return { seq: seq().map((o) => o.name), m: total(seq()), shown, step, task: !!task, said, ghost: ghost?.seq.map((o) => o.name) };
    },
  };
}

function padding(stage: HTMLElement) {
  return stage.clientWidth < 620 ? { top: 92, bottom: 118, left: 8, right: 8 } : { top: 128, bottom: 174, left: 24, right: 24 };
}
