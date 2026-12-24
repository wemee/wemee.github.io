/** 矩陣組合這一課的接線：印章可以抓、可以點；上面那排印可以拖著換順序、黏成一顆 */
import { clamp, createParticles, damp, ease, lerp, onDrag, reducedMotion, sound } from '@/lib/kit';
import { createPaper, onLight, quiz, reveal, sfx, type Paper } from '../../paper';
import type { Pt } from '../../paper/pen';
import { showQuiz } from './coach';
import { compare, glue, hint, isGlued, spell, worth, BASIC, MAX, PRESS, swappedForFree, TASKS, total, TURN, type Op, type Task } from './composition';
import { drawGiraffe, OUTLINE } from './giraffe';
import { act, after, I, same, type Mat } from './mat';
import { drawSeal, drawStamp, sealWidth, type StampPose } from './stampDraw';
import { layout, sealRow, type Layout } from './stampLayout';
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
  /** 橡皮底面的正中間（px） */
  at: Pt;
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
    view: { x: [-1.8, 1.8], y: [-1.78, 1.78] },
    pad: layout(stage.clientWidth, stage.clientHeight).pad,
    label: '一隻長頸鹿站在方格紙上。旁邊有「轉」「壓」「翻」三顆印章，蓋下去長頸鹿就跟著變；上面一排記著蓋過的章',
    draw,
  });
  const place = (p: Paper) => layout(p.w, p.h, p.covered);
  // 手機轉向、視窗拉高拉矮，章排的位置和四周要留的都不一樣
  new ResizeObserver(refit).observe(stage);
  function refit() {
    const L = place(paper);
    Object.assign(paper.pad, L.pad);
    stage.classList.toggle('side', L.side);
    stage.style.setProperty('--covered', `${paper.covered}px`);
    paper.refit();
    settle(1);
  }
  /** 出題的時候，黏好的章先收起來：不准用，留著只是擋路 */
  const onShelf = () => shelf.filter((s) => !task || !isGlued(s.op));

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
    // 手機上矩陣和紅字同一排，比較兩隻的時候先讓紅字講
    const numbers = showNumbers && !task && !(L.width < 480 && ghost && said);
    const { size, right, y } = L.matrix;
    const [wide] = matrixSize(2, 2, size);
    if (numbers) {
      const m = total(seq());
      drawMatrix(p, [{ cells: m[0], pen: 'ink' }, { cells: m[1], pen: 'ink' }], [right - wide / 2, y], size);
    }
    drawSaid(p, L, numbers && L.side ? right - wide - 6 : L.say.to);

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

    for (const s of onShelf()) {
      const away = [...flying].some((f) => f.op === s.op);
      const spent = isSpent(s.op);
      if (away) {
        // 章拿走了，桌上留一圈印子
        g.save();
        g.strokeStyle = '#a9bcdb';
        g.setLineDash([5, 5]);
        g.lineWidth = 1.5;
        g.beginPath();
        g.ellipse(s.at[0], s.at[1] - 2, 34 * L.scale, 8 * L.scale, 0, 0, 7);
        g.stroke();
        g.restore();
      } else drawStamp(p, s.op.name, { at: s.at, scale: L.scale * (s.op.name.length > 2 ? 0.86 : 1), alpha: spent ? 0.22 : 1, lit: !!lit && PART[s.op.id] === lit });
    }
    for (const f of flying) drawStamp(p, f.op.name, f.pose);
  }

  /** 紅字。一行寫不下就在逗號的地方換行 */
  function drawSaid(p: Paper, L: Layout, to: number) {
    if (!said) return;
    const { from, y, size } = L.say;
    const lines = said.length * size > to - from ? said.split(/(?<=，)/) : [said];
    lines.forEach((line, n) => p.text(line, p.inv([(from + to) / 2, y + (n - (lines.length - 1) / 2) * size * 1.2]), { pen: 'red', size, align: 'center' }));
  }

  function spotlight(p: Paper, m: Mat) {
    for (const k of OUTLINE) p.fillPx(k.map((v) => p.px(act(m, v))), '#ffc61a', { alpha: 1.6 });
    // 紅的那隻被點到還是紅的，才認得出是剛才那一隻
    drawGiraffe(p, m, { pen: ghost && same(ghost.m, m) ? 'red' : 'ink' });
  }

  function drawStrip(p: Paper, L: Layout) {
    if (!tokens.length) return;
    const ops = seq();
    const { names, size, icon } = sealRow(L, ops);
    const { y } = L.row;
    mini(p, I, [icon, y], size * 0.98, 'ink');
    tokens.forEach((t, n) => {
      const held = dragging?.token === t;
      const lit = !!p.lit && (PART[t.op.id] === p.lit || (p.lit === 'SR' && same(total(ops), SR)) || (p.lit === 'RS' && same(total(ops), RS)));
      drawSeal(p, names[n], [held ? dragging!.x : t.x, y - (held ? 5 : 0)], size * (1 + t.pop * 0.35), { grab: tokens.length > 1, held: held || lit, tilt: ((n * 37) % 5 - 2) * 0.018, part: PART[t.op.id] });
    });
    const under = y + size / 2;
    if (tokens.length > 1 && !ghost) {
      const label = (s: string, x: number) => p.text(s, p.inv([x, under + (L.side ? 12 : 17)]), { pen: 'pencil', size: L.side ? 15 : 17, align: 'center' });
      label('先', tokens[0].x);
      label('後', tokens[tokens.length - 1].x);
    }
    if (ghost) {
      const red = sealRow(L, ghost.seq, 0.62);
      const ry = under + red.size / 2 + (L.side ? 7 : 12);
      red.names.forEach((name, n) => drawSeal(p, name, [red.xs[n], ry], red.size, { pen: 'red' }));
      mini(p, I, [red.icon, ry], red.size, 'red');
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
      const { xs } = sealRow(L, seq());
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
      onShelf().forEach((s, n, all) => {
        const to = L.slot(n, all.length);
        s.at = [go(s.at[0], to[0]), go(s.at[1], to[1])];
      });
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
  const isSpent = (op: Op) => !!task && (isGlued(op) || tokens.filter((t) => t.op.id === op.id).length + [...flying].filter((f) => f.op.id === op.id).length > 0);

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
    const home = (): Pt => shelf.find((s) => s.op === op)?.at ?? L.slot(0, 1);
    const start: StampPose = from ?? { at: home(), scale: L.scale };
    const [ox, oy] = paper.px([0, 0]);
    const spot: Pt = from ? from.at : [ox, oy + 30 * L.scale];
    const f = { op, pose: { ...start } };
    const before = shown;
    flying.add(f);
    syncButtons();
    const big = L.scale * 1.4;
    const high = 75 * L.scale;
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
      token.x = sealRow(L, seq()).xs[tokens.length - 1];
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
    }, { ease: isGlued(op) ? ease.inOutCubic : ease.outBack });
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
    return enqueue(async (mine) => {
      if (isSpent(op)) return;
      // 再多蓋一顆，和紅的那隻就不是同一組章了，剛才那句話也過期了
      [ghost, said] = [null, ''];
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
    const wrong = hint(task, total(seq()));
    if (wrong) {
      said = wrong.see;
      paper.redraw();
      test.say(`${wrong.see}。${wrong.how}把上面的印對調，或換一隻。`);
      return showQuiz(stage);
    }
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
    settle(1);
    paper.redraw();
    if (!test.passed) showQuiz(stage);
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
    const s: Shelf = { op, button: button(`印章${SAY[op.id] ?? `「${op.name}」：${spell(op)}黏成一顆`}`), at: [0, 0] };
    shelf.push(s);
    s.at = place(paper).slot(shelf.length - 1, shelf.length);
    let f: { op: Op; pose: StampPose } | null = null;
    let far = 0;
    onDrag(s.button, {
      point: onStage,
      start: () => {
        wakeUp(true);
        if (isSpent(op)) return false;
        const L = place(paper);
        far = 0;
        f = { op, pose: { at: s.at, scale: L.scale * 1.12, lift: 14 } };
        flying.add(f);
        sfx.tap();
        paper.redraw();
      },
      move: (p) => {
        if (!f) return;
        far = Math.max(far, Math.hypot(p.x - p.startX, p.y - p.startY));
        const L = place(paper);
        const k = clamp((L.side ? p.startX - p.x : p.startY - p.y) / 90, 0, 1);
        f.pose = { at: [f.pose.at[0] + p.dx, f.pose.at[1] + p.dy], scale: lerp(L.scale * 1.12, L.scale * 1.45, k), lift: lerp(14, 40, k), tilt: clamp(damp(f.pose.tilt ?? 0, p.dx * 0.03, 12, 1 / 60), -0.35, 0.35) };
        paper.redraw();
      },
      end: (_, cancelled) => {
        if (!f) return;
        const { pose } = f;
        flying.delete(f);
        f = null;
        const L = place(paper);
        const still = L.side ? pose.at[0] > s.at[0] - 40 * L.scale : pose.at[1] > s.at[1] - 40 * L.scale;
        if (cancelled || (far > 12 && still)) return paper.redraw();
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
        const { xs } = sealRow(L, seq());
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
    const here = onShelf();
    const wide = L.side ? 68 : 92;
    for (const s of shelf) {
      s.button.hidden = !here.includes(s);
      s.button.style.cssText = `left:${s.at[0] - wide / 2}px;top:${s.at[1] - 100 * L.scale}px;width:${wide}px;height:${104 * L.scale}px`;
      s.button.setAttribute('aria-disabled', String(isSpent(s.op)));
    }
    const { names, size } = sealRow(L, seq());
    sealButtons.forEach((el, n) => {
      const t = tokens[n];
      el.hidden = !t || tokens.length < 2;
      if (!t) return;
      const w = Math.max(sealWidth(names[n], size), 44);
      if (dragging?.token !== t) el.style.cssText = `left:${t.x - w / 2}px;top:${L.row.y - 24}px;width:${w}px;height:${Math.max(size, 44) + 4}px`;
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
      const old = shelf.findIndex((s) => isGlued(s.op));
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
      said = worth(op);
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
  refit();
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
