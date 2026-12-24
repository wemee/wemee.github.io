/** 把數獨、墨跡、鉛筆和桌上的東西接在一起。規則在 lib/sudoku，這裡只管畫面和操作。 */
import { debug } from '@/lib/kit/debug';
import { ease, reducedMotion } from '@/lib/kit/juice';
import { createRng, taipeiDate } from '@/lib/kit/rng';
import { mountMuteButton } from '@/lib/kit/sound';
import { daily, dailyLevel, issueNumber, order, shiftDate, type Puzzle } from '@/lib/sudoku/bank';
import { colOf, digitsIn, PEERS, rowOf } from '@/lib/sudoku/board';
import { addResult, best, Game, keep, shelf } from '@/lib/sudoku/game';
import { hintFor, placeName, regionName, showpiece, type Hint, type Mark } from '@/lib/sudoku/hint';
import { solve } from '@/lib/sudoku/solver';
import { clock, DISHES, rocDate, SAY } from './copy';
import { showExtra } from './extra';
import { cross, digit, drawStroke, lengthOf, line, loop, makeGrain, tick, type Grain, type Point, type Stroke } from './ink';
import * as noise from './noises';
import { createPencil, type Act, type Tip } from './pencil';

interface Trace {
  stroke: Stroke;
  progress: number;
}
interface Crumb {
  x: number;
  y: number;
  dx: number;
  dy: number;
  r: number;
  turn: number;
  born: number;
}

export function mount(root: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const all = <T extends HTMLElement = HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const paper = root.querySelector<HTMLElement>('.sdk-paper')!;
  /** 整張報紙：有題目的上半版，和下半版（外帶沒有） */
  const sheets = all('.sdk-paper, .sdk-back');
  const [board, note, ask, askLabel, home, keys, slip] = [$('board'), $('note'), $<HTMLButtonElement>('ask'), $('ask-label'), $('home'), $('keys'), $('slip')];
  const canvas = $<HTMLCanvasElement>('ink');
  const cells = all('[data-cell]');
  const live = document.createElement('p');
  live.className = 'sr';
  live.setAttribute('aria-live', 'polite');
  note.removeAttribute('aria-live');
  note.setAttribute('aria-hidden', 'true');
  note.after(live);

  const today = taipeiDate();
  let store = shelf.load();
  let game: Game;
  let picked = -1;
  /** 沒選格子時，按數字只是把同樣的數字都標出來 */
  let looking = 0;
  let small = false;
  /** solved：你填對了，鉛筆還在打勾。這時再問就是問下一個 */
  let hint: { is: Hint; stage: number; demo: boolean; solved?: boolean } | null = null;
  /** 正在講的那一段理由。誇你、回嘴不算，那些隨時可以打斷 */
  let telling: Act[] | null = null;
  let started = false;
  let lastTouch = performance.now();

  /** 等一下要演的事（開場示範、號外），同時只有一件；換題就作廢，才不會演到別題上 */
  let next: { timer: number; run: () => void } | null = null;
  const cancel = () => {
    clearTimeout(next?.timer);
    next = null;
  };
  const later = (run: () => void, ms: number) => {
    cancel();
    next = { run, timer: window.setTimeout(() => { next = null; run(); }, ms) };
  };

  /* ================= 墨跡 ================= */

  const ctx = canvas.getContext('2d')!;
  const base = document.createElement('canvas');
  const baseCtx = base.getContext('2d')!;
  let grain: Grain;
  let [dpr, width, height, s, ox, oy] = [1, 0, 0, 64, 0, 0];
  let traces: Trace[] = [];
  let fading = 0;
  /** 剛寫下去、還在動的大字 */
  const fresh = new Map<number, number>();
  /** 擦掉之後紙上留的印子 */
  let ghosts: Stroke[] = [];
  let crumbs: Crumb[] = [];
  let dirty = true;
  let scheduled = false;

  const centre = (cell: number): Point => [ox + (colOf(cell) + 0.5) * s, oy + (rowOf(cell) + 0.5) * s];
  const corner = (cell: number, d: number): Point => {
    const [x, y] = centre(cell);
    return [x + (((d - 1) % 3) - 1) * s * 0.29, y + (Math.floor((d - 1) / 3) - 1) * s * 0.295];
  };
  const big = (cell: number, d: number) => digit(d, ...centre(cell), s * 0.66, cell * 10 + d);
  const tiny = (cell: number, d: number, pen: 'lead' | 'red' = 'lead', alpha = 0.95) => digit(d, ...corner(cell, d), s * 0.245, cell * 90 + d, pen, alpha);
  const slash = (cell: number, d: number) => {
    const [x, y] = corner(cell, d);
    return line([x - s * 0.1, y + s * 0.085], [x + s * 0.1, y - s * 0.085], createRng(cell * 9 + d), 'blue', Math.max(1.2, s * 0.026), 0.9);
  };

  const redraw = () => {
    dirty = true;
    schedule();
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(paint);
  };

  /** 不會動的部分先畫好一張，動畫時只要疊上去 */
  function paintBase() {
    dirty = false;
    baseCtx.clearRect(0, 0, width, height);
    const put = (strokes: Stroke[]) => strokes.forEach((st) => drawStroke(baseCtx, st, grain));
    for (const g of ghosts) drawStroke(baseCtx, g, grain, 1, 0.09);
    const clash = new Set(game.conflicts);
    game.values.forEach((v, cell) => {
      if (v && !game.givens[cell] && !fresh.has(cell)) put(big(cell, v));
      if (!v) {
        for (const d of digitsIn(game.notes[cell])) put(tiny(cell, d));
        for (const d of digitsIn(game.crossed[cell])) put([...tiny(cell, d, 'lead', 0.4), slash(cell, d)]);
      }
      if (clash.has(cell) && !game.givens[cell]) {
        // 看得見的重複：底下畫一條紅波浪
        const [x, y] = centre(cell);
        const wave: Point[] = Array.from({ length: 25 }, (_, i) => [x + (i / 24 - 0.5) * s * 0.62, y + s * 0.39 + Math.sin(i * 1.05) * s * 0.03]);
        put([{ pen: 'red', width: s * 0.036, alpha: 1, pts: wave }]);
      }
    });
  }

  function paint(now: number) {
    scheduled = false;
    if (!width) return;
    if (dirty) paintBase();
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(base, 0, 0, width, height);
    let moving = false;
    for (const [cell, at] of fresh) {
      const t = (now - at) / 190;
      const strokes = big(cell, game.values[cell]);
      strokes.forEach((st, i) => drawStroke(ctx, st, grain, Math.min(1, t * strokes.length - i)));
      if (t >= 1) {
        fresh.delete(cell);
        dirty = true;
      }
      moving = true;
    }
    let fade = 1;
    if (fading) {
      fade = Math.max(0, 1 - (now - fading) / 420);
      if (!fade) {
        traces = [];
        fading = 0;
      } else moving = true;
    }
    for (const t of traces) drawStroke(ctx, t.stroke, grain, t.progress, fade);
    for (const c of crumbs) {
      const t = Math.min(1, (now - c.born) / 380);
      if (t < 1) moving = true;
      const e = ease.outCubic(t);
      ctx.save();
      ctx.translate(c.x + c.dx * e, c.y + c.dy * e - Math.sin(t * Math.PI) * 9);
      ctx.rotate(c.turn + e * 3);
      ctx.fillStyle = '#6d6a72';
      ctx.fillRect(-c.r, -c.r * 0.3, c.r * 2, c.r * 0.62);
      ctx.restore();
    }
    if (moving) schedule();
  }

  /** 回傳盤面有沒有搬家 */
  function layout(): boolean {
    const box = paper.getBoundingClientRect();
    const at = board.getBoundingClientRect();
    // 視窗縮到看不見時格子是零，這時重算墨跡會算出不存在的點
    if (!at.width) return false;
    const end = keys.getBoundingClientRect().bottom - box.top + 6;
    const before = [ox, oy, s].join();
    [width, height] = [box.width, end];
    [ox, oy, s] = [at.left - box.left, at.top - box.top, at.width / 9];
    const moved = before !== [ox, oy, s].join();
    if (moved) {
      // 手機轉向、視窗變寬：格子搬家了，鉛筆圈過的地方照新位置重畫
      ghosts = [];
      crumbs = [];
      const marks = hint?.is.stages.slice(0, hint.stage + 1).flatMap((x) => x.marks) ?? [];
      if (traces.length) traces = marks.flatMap((m) => strokesOf(m).strokes.map((stroke) => ({ stroke, progress: 1 })));
    }
    dpr = Math.min(devicePixelRatio || 1, 3);
    for (const c of [canvas, base]) {
      c.width = Math.round(width * dpr);
      c.height = Math.round(height * dpr);
      c.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    canvas.style.height = `${height}px`;
    grain = makeGrain((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), dpr);
    dirty = true;
    paint(performance.now());
    return moved;
  }

  /* ================= 鉛筆 ================= */

  const pencil = createPencil($('pencil'), () => {
    const box = paper.getBoundingClientRect();
    const at = home.getBoundingClientRect();
    return { x: at.left - box.left, y: at.top - box.top, angle: at.left - box.left < width / 3 ? -0.11 : 0.03 };
  });

  /** 一個記號要動幾筆、用哪一頭 */
  function strokesOf(mark: Mark): { tip: Tip; strokes: Stroke[] } {
    const rng = createRng(JSON.stringify(mark));
    const w = Math.max(1.7, s * 0.036);
    switch (mark.type) {
      case 'loop': {
        const xs = mark.cells.map((c) => centre(c)[0]);
        const ys = mark.cells.map((c) => centre(c)[1]);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        const pad = s * (mark.cells.length < 4 ? 0.98 : 1.12);
        return { tip: 'red', strokes: [loop((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + pad, y1 - y0 + pad, rng, 'red', w * (mark.cells.length > 3 ? 1.25 : 1), 0.9, true)] };
      }
      case 'ring':
        return { tip: mark.pen, strokes: [loop(...centre(mark.cell), s * 0.82, s * 0.86, rng, mark.pen, w)] };
      case 'ray': {
        const [a, b] = [centre(mark.from), centre(mark.to)];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        return { tip: 'blue', strokes: [line([a[0] + ux * s * 0.44, a[1] + uy * s * 0.44], [b[0] + ux * s * 0.34, b[1] + uy * s * 0.34], rng, 'blue', w * 0.95)] };
      }
      case 'x':
        return { tip: 'blue', strokes: cross(...centre(mark.cell), s * 0.17, rng, 'blue', w * 1.1) };
      case 'small':
        return { tip: 'red', strokes: digitsIn(mark.mask & ~game.notes[mark.cell]).flatMap((d) => tiny(mark.cell, d, 'red')) };
      case 'strike':
        return { tip: 'blue', strokes: digitsIn(mark.mask).flatMap((d) => [...(game.notes[mark.cell] & (1 << (d - 1)) ? [] : tiny(mark.cell, d, 'lead', 0.4)), slash(mark.cell, d)]) };
      case 'link':
        return { tip: 'red', strokes: mark.cells.slice(1).map((c, i) => line(centre(mark.cells[i]), centre(c), rng, 'red', w * 0.9, 0.6)) };
    }
  }

  const drawActs = (marks: Mark[]): Act[] =>
    marks.flatMap((mark) => {
      const { tip, strokes } = strokesOf(mark);
      return strokes.map((stroke): Act => {
        const trace: Trace = { stroke, progress: 0 };
        const seconds = Math.min(0.55, 0.035 + lengthOf(stroke) / 1700);
        return {
          do: 'draw', tip, pts: stroke.pts, seconds,
          begin() {
            traces.push(trace);
            noise.scratch(seconds, tip === 'red');
          },
          on(p) {
            if (!traces.includes(trace)) traces.push(trace);
            trace.progress = p;
            schedule();
          },
        };
      });
    });

  /** 在紙邊寫一句話，字跟著筆尖出現 */
  function writeActs(text: string, tip: Tip, roll?: { gone: number }): Act[] {
    const p = document.createElement('p');
    p.className = tip;
    // 數字不要被單獨丟到下一行，前後的字跟著它走
    const words = text.slice(0, -3).match(/[^\s\d]? ?\d+ ?[，。；？、]?|./gu) ?? [];
    for (const word of [...words, text.slice(-3)]) {
      const group = document.createElement('span');
      group.className = 'word';
      for (const ch of word) {
        const span = document.createElement('span');
        span.className = 'ch';
        span.textContent = ch;
        group.append(span);
      }
      p.append(group);
    }
    const chars = [...p.querySelectorAll<HTMLElement>('.ch')];
    // 點名那一列先佔好位置再量高度，不然寫完才發現紙邊放不下
    const row = document.createElement('span');
    if (roll) {
      row.className = 'roll';
      for (let d = 1; d <= 9; d++) {
        const b = document.createElement('b');
        b.textContent = String(d);
        b.style.setProperty('--at', `${d * 70}ms`);
        b.className = roll.gone & (1 << (d - 1)) ? 'gone' : 'here';
        row.append(b);
      }
      p.append(row);
    }
    let shown = 0;
    const seconds = chars.length * 0.032;
    const enter = () => {
      if (p.isConnected) return;
      note.classList.remove('fade');
      for (const old of note.querySelectorAll('p')) old.classList.add('old');
      note.append(p);
      while (note.scrollHeight > note.clientHeight + 2 && note.childElementCount > 1) note.firstElementChild!.remove();
    };
    return [{
      do: 'write', tip, seconds,
      spots() {
        enter();
        const box = paper.getBoundingClientRect();
        return chars.map((c) => {
          const r = c.getBoundingClientRect();
          return [r.right - box.left, r.bottom - box.top - r.height * 0.25];
        });
      },
      on(t) {
        enter();
        const n = Math.ceil(t * chars.length);
        if (n > shown && n % 2) noise.scratch(0.05, tip === 'red');
        for (; shown < n; shown++) chars[shown].classList.add('on');
        if (t >= 1) row.classList.add('on');
      },
    }];
  }

  const say = (text: string, tip: Tip = 'red') => {
    live.textContent = text;
    return writeActs(text, tip);
  };
  const clearNote = () => {
    note.replaceChildren();
    note.classList.remove('fade');
  };
  const label = (text: string) => (askLabel.textContent = text);
  const doneLabel = () => (board.offsetWidth < 365 ? SAY.doneShort : SAY.done);

  /** 收掉鉛筆畫的東西（你寫的字和劃掉的候選留著） */
  function wipe() {
    if (traces.length && !fading) fading = performance.now();
    hint = null;
    root.classList.remove('talk', 'calm');
    label(SAY.idle);
    schedule();
  }

  /* ================= 提示 ================= */

  function stageActs(is: Hint, i: number): Act[] {
    const stage = is.stages[i];
    return [...drawActs(stage.marks), ...writeActs(stage.text, i === 1 ? 'blue' : 'red', stage.roll)];
  }

  function announce(is: Hint, i: number) {
    const loops = is.stages[i].marks.flatMap((m) => (m.type === 'loop' ? [regionName(m.cells)] : []));
    const rings = is.stages[i].marks.flatMap((m) => (m.type === 'ring' && m.pen === 'red' ? [placeName(m.cell)] : []));
    live.textContent = [is.stages[i].text, ...loops, ...rings].join(' ');
  }

  async function askPencil() {
    lastTouch = performance.now();
    ask.classList.remove('nudge');
    if (printing()) return;
    if (game.done) return void serve(order(game.level));
    if (telling) return void pencil.skip();
    cancel();
    pencil.skip();
    noise.tap();
    if (hint?.solved) hint = null;
    // 別的地方寫錯了，剛才那個理由先放一邊
    if (hint && hint.is.wrong === undefined && game.values.some((v, c) => v && v !== game.solution[c])) hint = null;

    if (hint && hint.stage < hint.is.stages.length - 1) hint.stage++;
    else if (hint && (hint.is.target || hint.is.wrong !== undefined)) {
      const cell = hint.is.target?.cell ?? hint.is.wrong!;
      return void tell([...drawActs([{ type: 'ring', cell, pen: 'red' }]), ...say(SAY.still)], true);
    } else {
      const is = hintFor(game.givens, game.values, game.crossed, game.solution);
      if (!is) return;
      traces = [];
      fading = 0;
      clearNote();
      hint = { is, stage: 0, demo: false };
      game.asks++;
      persist();
    }
    const { is, stage } = hint!;
    announce(is, stage);
    label(SAY.skip);
    if (!(await tell(stageActs(is, stage))) || hint?.is !== is || hint.solved) return;
    if (stage === is.stages.length - 1 && is.cross.length) {
      // 劃掉的候選從此留在紙上；圈圈收掉，下一次點就接著推
      game.cross(is.cross);
      persist();
      hint = null;
      label(SAY.next);
      redraw();
    } else label(stage === is.stages.length - 1 ? SAY.idle : stage === is.stages.length - 2 ? (is.cross.length ? SAY.so : SAY.tell) : SAY.more);
  }

  /** clean：先把之前寫的話擦掉。沒寫完的要先收尾，不然會寫到新的話前面 */
  function perform(acts: Act[], clean = false) {
    pencil.skip();
    if (clean) clearNote();
    return pencil.perform(acts);
  }

  /** 講理由。盤面上的螢光筆和網點先收掉，紅藍筆跡才是主角。回傳有沒有講完（被下一段蓋過去就沒有） */
  async function tell(acts: Act[], clean = false) {
    root.classList.add('talk', 'calm');
    telling = acts;
    await perform(acts, clean);
    if (telling !== acts) return false;
    telling = null;
    return true;
  }

  /** 沒人動過的新題目，鉛筆自己先講一個道理，最後一格留給你 */
  async function demo() {
    const is = showpiece(game.givens);
    if (!is || hint || game.touched || game.done) return;
    hint = { is, stage: 1, demo: true };
    announce(is, 1);
    live.textContent += ` ${SAY.yours}`;
    label(SAY.skip);
    await tell([
      ...stageActs(is, 0),
      { do: 'wait', seconds: 0.12 },
      ...stageActs(is, 1),
      { do: 'wait', seconds: 0.1 },
      ...writeActs(SAY.yours, 'red'),
    ], true);
    if (hint?.is === is && !hint.solved) label(SAY.tell);
  }

  /** 鉛筆對你剛剛那一下的反應 */
  function react(cell: number, wrote: number) {
    if (!hint || hint.solved) return;
    const { is } = hint;
    if (is.wrong !== undefined) {
      if (game.values[is.wrong] === game.solution[is.wrong] || !game.values[is.wrong]) {
        wipe();
        perform(say(SAY.fixed), true);
      }
    } else if (is.target?.cell === cell) {
      if (wrote === is.target.digit) {
        const words = SAY.right[Math.floor(Math.random() * SAY.right.length)];
        const [x, y] = centre(cell);
        const mark = tick(x + s * 0.3, y - s * 0.3, s * 0.34, 'red', Math.max(2, s * 0.05));
        const trace: Trace = { stroke: mark, progress: 0 };
        hint.solved = true;
        perform([
          { do: 'draw', tip: 'red', pts: mark.pts, seconds: 0.2, begin: () => noise.scratch(0.2), on: (p) => { if (!traces.includes(trace)) traces.push(trace); trace.progress = p; schedule(); } },
          ...say(words),
          { do: 'wait', seconds: 0.25 },
        ], true).then(() => setTimeout(() => {
          if (hint?.is !== is) return;
          wipe();
          note.classList.add('fade');
        }, 700));
        label(SAY.idle);
      } else if (wrote) {
        noise.nope();
        perform(say(SAY.notThat), true);
      }
    } else if (!wrote && !hint.demo) {
      // 退掉了別的字，剛才的理由不一定還在
      wipe();
      clearNote();
    }
  }

  /* ================= 畫面 ================= */

  function describeCell(c: number): string {
    const v = game.values[c];
    const notes = digitsIn(game.notes[c]).join(' ');
    return `${placeName(c)}，${v ? `${v}${game.givens[c] ? '' : '，你寫的'}` : `空格${notes ? `，小字 ${notes}` : ''}`}`;
  }

  function render() {
    const focus = picked >= 0 ? game.values[picked] : looking;
    const near = picked >= 0 ? new Set(PEERS[picked]) : null;
    cells.forEach((el, c) => {
      const given = game.givens[c];
      if (el.textContent !== (given ? String(given) : '')) el.textContent = given ? String(given) : '';
      el.classList.toggle('picked', c === picked);
      el.classList.toggle('same', c !== picked && !!focus && game.values[c] === focus);
      el.classList.toggle('peer', !!near?.has(c) && !(focus && game.values[c] === focus));
      el.setAttribute('aria-label', describeCell(c));
      el.setAttribute('aria-selected', String(c === picked));
      el.tabIndex = c === (picked < 0 ? 0 : picked) ? 0 : -1;
    });
    for (const b of all('[data-digit]')) {
      const left = game.left(Number(b.dataset.digit));
      b.style.setProperty('--left', String(left));
      b.classList.toggle('spent', !left);
      b.setAttribute('aria-label', `寫 ${b.dataset.digit}，還缺 ${left} 個`);
    }
    root.classList.toggle('small', small);
    root.querySelector('[data-tool="small"]')!.setAttribute('aria-pressed', String(small));
    root.querySelector<HTMLButtonElement>('[data-tool="undo"]')!.disabled = !game.canUndo;
    redraw();
  }

  function renderSlip() {
    const current = game.date === today ? 0 : game.level;
    for (const b of all<HTMLButtonElement>('[data-order]')) {
      const level = Number(b.dataset.order);
      b.toggleAttribute('aria-current', level === current);
      const record = level ? best(store, level) : store.results.find((r) => r.id === `daily:${today}`);
      b.querySelector('em')!.textContent = record ? clock(record.seconds) : '';
    }
    $('special').textContent = `今天是${DISHES[dailyLevel(today)]}，每天換一題`;
  }

  function renderPaper() {
    const { date, week } = rocDate(game.date ?? today);
    $('date').textContent = date;
    if ($('week')) $('week').textContent = week;
    $('issue').textContent = game.date ? `第 ${issueNumber(game.date)} 號` : '加印';
    $('serving').textContent = game.date ? `本日供應：${DISHES[game.level]}` : `加點：${DISHES[game.level]}`;
  }
  const renderClock = () => all('[data-timer]').forEach((el) => (el.textContent = clock(game.seconds)));

  const persist = () => {
    store = keep(store, game);
    shelf.save(store);
  };

  /* ================= 操作 ================= */

  function pick(cell: number, focus = true) {
    if (cell !== picked) noise.pick();
    picked = cell;
    looking = 0;
    started = true;
    root.classList.remove('calm');
    lastTouch = performance.now();
    render();
    if (focus) cells[cell].focus({ preventScroll: true });
  }

  function press(d: number, tinyOnce = false) {
    lastTouch = performance.now();
    root.classList.remove('calm');
    if (picked < 0 || game.locked(picked)) {
      picked = -1;
      looking = looking === d ? 0 : d;
      noise.pick();
      return render();
    }
    if (small || tinyOnce) {
      if (game.note(picked, d)) noise.small();
      else noise.nope();
      persist();
      return render();
    }
    const before = game.values[picked];
    if (before) leaveGhost(picked, before);
    game.write(picked, d);
    const wrote = game.values[picked];
    if (wrote) {
      fresh.set(picked, performance.now());
      noise.write(d === 4 || d === 5 ? 3 : 2);
    } else rubOut(picked);
    after(picked, wrote);
  }

  function after(cell: number, wrote: number) {
    persist();
    render();
    if (game.solved) return finish(cell);
    if (wrote && game.finishedUnits(cell).length) {
      noise.row();
      for (const unit of game.finishedUnits(cell)) hop(unit, cell);
    }
    if (game.full) {
      wipe();
      perform(say(SAY.fullWrong), true);
      return;
    }
    if (!hint && traces.length && !pencil.busy) {
      wipe();
      note.classList.add('fade');
    }
    react(cell, wrote);
  }

  const leaveGhost = (cell: number, d: number) => {
    ghosts = [...ghosts.slice(-60), ...big(cell, d)];
  };

  function rubOut(cell: number) {
    noise.rub();
    const [x, y] = centre(cell);
    const now = performance.now();
    if (!reducedMotion()) {
      const el = document.createElement('div');
      el.className = 'sdk-rubber';
      paper.append(el);
      const at = (dx: number, dy: number) => `translate(${x + dx * s}px, ${y + dy * s}px) translate(-50%, -50%) rotate(-24deg)`;
      el.animate(
        { transform: [at(0.5, 0.5), at(-0.22, -0.16), at(0.24, -0.04), at(-0.2, 0.1), at(0.22, 0.2), at(0.7, 0.6)], opacity: [0, 1, 1, 1, 1, 0] },
        { duration: 330 },
      ).onfinish = () => el.remove();
    }
    crumbs = [
      ...crumbs.slice(-70),
      ...Array.from({ length: 6 }, (): Crumb => ({
        x: x + (Math.random() - 0.5) * s * 0.3, y: y + (Math.random() - 0.3) * s * 0.3,
        dx: (Math.random() - 0.35) * s * 0.9, dy: Math.random() * s * 0.5,
        r: 1 + Math.random() * 1.9, turn: Math.random() * 6, born: now,
      })),
    ];
  }

  function erase() {
    if (picked < 0) return;
    const v = game.values[picked];
    if (!game.erase(picked)) return noise.nope();
    if (v) leaveGhost(picked, v);
    rubOut(picked);
    after(picked, 0);
  }

  function undo() {
    const before = game.values.slice();
    if (!game.undo()) return noise.nope();
    const cell = before.findIndex((v, c) => v !== game.values[c]);
    if (cell >= 0) {
      if (before[cell]) leaveGhost(cell, before[cell]);
      picked = cell;
      rubOut(cell);
    } else noise.small();
    after(cell, 0);
  }

  /** 剛填滿的一列、一行或一宮，從那格往外跳一下 */
  function hop(unit: number[], from: number) {
    if (reducedMotion()) return;
    for (const c of unit) {
      const far = Math.hypot(rowOf(c) - rowOf(from), colOf(c) - colOf(from));
      cells[c].animate({ transform: ['none', 'translateY(-14%)', 'none'] }, { duration: 260, delay: 60 + far * 45, easing: 'ease-out' });
    }
  }

  function finish(cell: number) {
    game.done = true;
    hint = null;
    store = addResult(store, { id: game.id, level: game.level, seconds: game.seconds, asks: game.asks });
    persist();
    pencil.skip();
    traces = [];
    root.classList.remove('talk', 'calm');
    clearNote();
    picked = -1;
    render();
    renderSlip();
    hop(cells.map((_, c) => c), cell);
    noise.row();
    label(doneLabel());
    later(extra, reducedMotion() ? 0 : 900);
  }

  let printed = -Infinity;
  /** 寫完到號外落定之前，點什麼都先給你看號外，連點也不會把它跳過去 */
  function printing(): boolean {
    if (!game.done) return false;
    if (next) {
      cancel();
      extra();
    }
    return performance.now() - printed < 1000;
  }

  const extra = () => {
    printed = performance.now();
    // 矮的螢幕要捲到數字鍵才寫得完，號外是落在盤面上的
    const { top, bottom } = board.getBoundingClientRect();
    if (top < 0 || bottom > innerHeight) board.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    showExtra($('extra'), board, {
      game, date: game.date ?? today, dish: DISHES[game.level],
      again: () => printing() || serve(order(game.level)),
      circle(strip, time) {
        const over = document.createElement('canvas');
        const [w, h] = [strip.offsetWidth, strip.offsetHeight];
        over.width = w * dpr;
        over.height = h * dpr;
        over.style.cssText = `width:${w}px;height:${h}px;left:${-strip.clientLeft}px;top:${-strip.clientTop}px`;
        strip.append(over);
        const g = over.getContext('2d')!;
        g.scale(dpr, dpr);
        const at: Point = [time.offsetLeft + strip.clientLeft + time.offsetWidth / 2, time.offsetTop + strip.clientTop + time.offsetHeight / 2];
        const ring = loop(...at, time.offsetWidth + 4, time.offsetHeight + 12, createRng(game.id), 'red', 3, 0.95, true);
        const [box, spot] = [paper.getBoundingClientRect(), time.getBoundingClientRect()];
        const [dx, dy] = [spot.left + spot.width / 2 - box.left - at[0], spot.top + spot.height / 2 - box.top - at[1]];
        pencil.perform([{
          do: 'draw', tip: 'red', pts: ring.pts.map(([x, y]): Point => [x + dx, y + dy]), seconds: 0.5,
          begin: () => noise.scratch(0.5, true),
          on(p) {
            g.clearRect(0, 0, w, h);
            drawStroke(g, ring, grain, p);
          },
        }]);
      },
    });
  };

  /* ================= 上餐 ================= */

  function load(next: Game) {
    game = next;
    picked = -1;
    looking = 0;
    small = false;
    hint = null;
    started = game.seconds > 0;
    traces = [];
    ghosts = [];
    crumbs = [];
    fresh.clear();
    root.classList.remove('talk', 'calm');
    clearNote();
    $('extra').hidden = true;
    label(game.done ? doneLabel() : SAY.idle);
    render();
    renderPaper();
    renderSlip();
    renderClock();
    persist();
  }

  const resume = (puzzle: Puzzle) => {
    const saved = store.games.find((g) => g.id === puzzle.id);
    return saved ? Game.restore(saved) : new Game(puzzle);
  };

  /** 舊的報紙抽走，新的攤下來，數字一個個印上去 */
  async function serve(puzzle: Puzzle) {
    if (paper.classList.contains('away')) return;
    cancel();
    pencil.skip();
    noise.paper();
    const still = reducedMotion();
    if (!still) {
      for (const el of sheets) el.classList.add('away');
      await new Promise((done) => setTimeout(done, 290));
    }
    load(resume(puzzle));
    if (!still) {
      for (const el of sheets) el.classList.replace('away', 'landing');
      paper.getBoundingClientRect();
      for (const el of sheets) el.classList.remove('landing');
      stamp();
    }
    if (board.getBoundingClientRect().top < 0) board.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    warmUp(still ? 0 : 900);
  }

  const warmUp = (ms: number) => game.done || later(demo, ms);

  function stamp() {
    cells.forEach((el, c) => {
      if (!game.givens[c]) return;
      el.style.setProperty('--at', `${(rowOf(c) + colOf(c)) * 22}ms`);
      el.classList.add('stamp');
      setTimeout(() => el.classList.remove('stamp'), 900);
    });
  }

  let sure = -1;
  function takeOrder(b: HTMLButtonElement) {
    if (printing()) return;
    noise.scratch(0.12);
    const level = Number(b.dataset.order);
    const current = b.hasAttribute('aria-current');
    if (level === 0) {
      if (!current) serve(daily(today));
      else if (game.done) extra();
      return;
    }
    const half = store.games.filter((g) => g.level === level && !g.done && !g.date).at(-1);
    if (!current && half) return void serve({ id: half.id, level, givens: Array.from(half.givens, Number) });
    if (current && game.touched && !game.done && sure !== level) {
      sure = level;
      const text = b.querySelector('small')!;
      const old = text.textContent;
      text.textContent = SAY.sure;
      b.classList.add('sure');
      setTimeout(() => {
        sure = -1;
        text.textContent = old;
        b.classList.remove('sure');
      }, 3500);
      return;
    }
    serve(order(level));
  }

  /* ================= 接線 ================= */

  board.addEventListener('pointerdown', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]');
    if (!el || e.button) return;
    e.preventDefault();
    pick(Number(el.dataset.cell));
  });
  board.addEventListener('focusin', (e) => {
    const c = Number((e.target as HTMLElement).dataset.cell);
    if (c !== picked) pick(c, false);
  });
  keys.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-digit]');
    if (b) press(Number(b.dataset.digit));
  });
  const tools: Record<string, () => void> = {
    small() {
      small = !small;
      noise.tap();
      render();
    },
    erase,
    undo,
  };
  for (const b of all('[data-tool]')) b.addEventListener('click', () => tools[b.dataset.tool!]());
  ask.addEventListener('click', askPencil);
  slip.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-order]');
    if (b) takeOrder(b);
  });
  mountMuteButton($<HTMLButtonElement>('mute'));

  const MOVES: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest?.('input, textarea, select, [contenteditable], dialog')) return;
    const box = board.getBoundingClientRect();
    if (box.bottom < 80 || box.top > innerHeight - 80) return;
    if (e.code === 'KeyZ' && !e.altKey) {
      e.preventDefault();
      return undo();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const move = MOVES[e.code];
    if (move) {
      e.preventDefault();
      if (picked < 0) return pick(hint?.is.target ? UNFOLD(hint.is.target.cell) : 40);
      return pick(((rowOf(picked) + move[0] + 9) % 9) * 9 + ((colOf(picked) + move[1] + 9) % 9));
    }
    // 注音輸入法開著、或按著 Shift 時 key 會變，看實體鍵位才準
    const d = Number(/^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1]);
    if (d) return press(d, e.shiftKey);
    if (['Backspace', 'Delete', 'Digit0', 'Numpad0'].includes(e.code)) {
      e.preventDefault();
      erase();
    } else if (e.code === 'KeyN') tools.small();
    else if (e.code === 'KeyH') askPencil();
  });
  /** 方向鍵第一下落在被圈起來那一塊的中間，不要直接落在答案上 */
  const UNFOLD = (cell: number) => Math.floor(rowOf(cell) / 3) * 27 + 9 + Math.floor(colOf(cell) / 3) * 3 + 1;

  setInterval(() => {
    if (document.hidden || game.done || !started) return;
    game.seconds++;
    renderClock();
    if (game.seconds % 5 === 0) persist();
    if (performance.now() - lastTouch > 45_000 && !hint && !pencil.busy) {
      lastTouch = performance.now();
      ask.classList.add('nudge');
      pencil.nudge(noise.tap);
      setTimeout(() => ask.classList.remove('nudge'), 4000);
    }
  }, 1000);
  document.addEventListener('visibilitychange', () => document.hidden && persist());

  const yesterday = $('yesterday-grid');
  if (yesterday) {
    const { givens } = daily(shiftDate(today, -1));
    solve(givens)!.forEach((v, c) => {
      const b = document.createElement('b');
      b.textContent = String(v);
      if (!givens[c]) b.className = 'mine';
      yesterday.append(b);
    });
    const button = $('yesterday');
    button.addEventListener('click', () => {
      noise.paper();
      button.classList.toggle('up');
    });
  }

  const last = store.games.find((g) => g.id === store.current);
  // 上次寫到一半的加點先端回來；每日題則一律給今天的
  load(last && !last.done && !last.date ? Game.restore(last) : resume(daily(today)));
  layout();
  pencil.settle();
  new ResizeObserver(() => layout() && pencil.settle()).observe(paper);

  // 字體還沒到就量字寬，筆尖會寫歪；等不到也不能一直等
  const ready = Promise.race([
    document.fonts.load(getComputedStyle(note).font, SAY.idle),
    new Promise((done) => setTimeout(done, 1500)),
  ]);
  ready.then(() => warmUp(300));

  debug({
    get game() { return game; },
    get hint() { return hint; },
    ask: askPencil, pick, press, serve, order, daily, extra, render,
    /** 填到只剩 n 格 */
    fill(n = 1) {
      const empty = game.values.flatMap((v, c) => (v === game.solution[c] ? [] : [c]));
      for (const c of empty.slice(n)) {
        game.values[c] = game.solution[c];
        game.notes[c] = 0;
      }
      wipe();
      clearNote();
      persist();
      render();
      return empty.slice(0, n).map((c) => ({ cell: c, digit: game.solution[c] }));
    },
  });
}
