/**
 * 雙狹縫的暗房：蠟筆押注、按住曝光、換片、晾起來。
 * 畫面在 pages/physics/double-slit.astro 與 components/physics/double-slit/。
 */
import { canvasToFile, createLoop, createRng, debug, fitCanvas, onDrag, reducedMotion, shareCanvas, sound } from '@/lib/kit';
import { button, knob, toggle } from '@/lib/physics/bench';
import { clack } from '@/lib/physics/bench/controls';
import { best, Crayon, skill } from './crayon';
import { colorOf, Film, START, type Setup } from './optics';
import { blank, develop, expose, FLASH, flash, FULL, haze, Sheet, waxPattern, type Flash } from './sheet';
import { ASK, aside, hint, kindOf, LABEL, next, tally, verdict, type Kind } from './words';

/** 燈放出幾顆就算曝光完一張。數的是燈，不是底片：遮掉一條縫，底片就真的只收到一半 */
const DOSE = 5000;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface Print {
  sheet: Sheet;
  wax: HTMLCanvasElement | null;
  hit: number | null;
  kind: Exclude<Kind, 'none'>;
  el: HTMLElement;
  /** 說明右下角那一小句：左右各幾顆，或這張的縫距 */
  note: string;
}

export function darkroom() {
  const root = $('ds');
  const still = reducedMotion();
  const rng = createRng();
  const crayon = new Crayon();
  const ask = $('ds-ask');
  const how = $('ds-how');
  const told = $('ds-told');
  const enlarger = $('ds-enlarger');
  const digits = $('ds-count');
  const live = $('ds-live');
  const stick = $('ds-stick');
  const wipeKey = $<HTMLButtonElement>('ds-wipe');

  const setup: Setup = { ...START };
  let film = new Film(setup);
  let sheet = new Sheet(film.setup, colorOf(setup.wavelength));
  /** 兩條縫都開時底片收到的光，當作 100% */
  let full = film.light;
  /** 燈已經放出幾顆 */
  let shots = 0;
  let done = false;
  /** 還沒有人碰：燈自己一顆一顆滴 */
  let idle = true;
  /** 打過完整的一張之後，加速就快一點，不用每次都從頭等 */
  let warmed = false;

  // ---------- 底片 ----------
  const well = $('ds-film');
  const view = fitCanvas(well, { onResize: () => { resize(); loop.step(0); } });
  const layer = () => document.createElement('canvas');
  const base = layer();
  const dots = layer();
  const glow = layer();
  glow.width = 60;
  glow.height = 24;
  let wax = layer();
  const flashes: Flash[] = [];
  /** 每一筆的路徑（0～1），畫布改大小時重畫 */
  let strokes: [number, number][][] = [];

  const brush = () => Math.min(26, Math.max(13, view.height * 0.072));
  const at = (c: HTMLCanvasElement) => {
    const g = c.getContext('2d')!;
    g.setTransform(view.canvas.width / view.width, 0, 0, view.canvas.height / view.height, 0, 0);
    return g;
  };
  const resize = () => {
    for (const c of [base, dots, wax]) {
      c.width = view.canvas.width;
      c.height = view.canvas.height;
    }
    blank(at(base), view.width, view.height);
    expose(at(dots), sheet, view.width, view.height);
    for (const s of strokes) for (let i = 0; i < s.length; i++) drawWax(s[Math.max(0, i - 1)], s[i]);
  };
  const drawWax = (a: [number, number], b: [number, number]) => {
    const g = at(wax);
    g.lineCap = g.lineJoin = 'round';
    // 中間壓得實，邊上沾得少
    for (const [dense, wide] of [[0.9, 1.7], [0.35, 2.15]]) {
      g.strokeStyle = pattern(g, dense);
      g.lineWidth = brush() * wide;
      g.beginPath();
      g.moveTo(a[0] * view.width, a[1] * view.height);
      g.lineTo(b[0] * view.width + 0.01, b[1] * view.height);
      g.stroke();
    }
  };
  const patterns = new Map<number, CanvasPattern>();
  const pattern = (g: CanvasRenderingContext2D, dense: number) => {
    if (!patterns.has(dense)) patterns.set(dense, waxPattern(g, dense));
    return patterns.get(dense)!;
  };

  // ---------- 一顆光子 ----------
  let eyes = { left: 0, right: 0 };
  const land = () => {
    shots++;
    // 縫遮掉一條，燈放出來的光有一半根本過不去
    if (full && rng.next() > film.light / full) return;
    const mm = film.land(rng);
    if (mm === null || sheet.count >= FULL) return;
    const y = rng.next();
    const i = sheet.add(mm, y);
    const x = sheet.xs[i];
    if (crayon.has(x, y)) sheet.hits++;
    const side = setup.watched ? film.which(rng) : null;
    if (side) {
      sheet[side]++;
      eyes[side] = 1;
    }
    expose(at(dots), sheet, view.width, view.height, i);
    haze(glow.getContext('2d')!, sheet, glow.width, glow.height, i);
    if (flashes.length < 40 && !still) flashes.push({ x, y, age: 0 });
    // 位置就是左右聲道；裝了偵測燈，兩條縫各有一個音
    const tone = side === 'left' ? 760 : side === 'right' ? 1140 : 2100 + rng.next() * 900;
    sound.tone({ id: 'ds-tick', gap: i < 40 ? 0 : 13, type: 'triangle', freq: tone, to: tone * 0.6, attack: 0.001, release: i < 40 ? 0.05 : 0.026, gain: (i < 40 ? 0.16 : 0.07) * (0.6 + rng.next() * 0.7), pan: (x - 0.5) * 1.7 });
  };

  // ---------- 按住曝光 ----------
  let holding = false;
  let heat = 0;
  let owed = 0;
  const rate = () => (warmed ? Math.min(2700, 14 * Math.exp(heat * 1.65)) : Math.min(1900, 2.6 * Math.exp(heat * 1.18)));

  const press = () => {
    if (holding) return;
    idle = false;
    holding = true;
    wipeKey.hidden = true;
    root.dataset.firing = '';
    fireKey.dataset.down = '';
    clack(true, 0.7);
    pulse();
    land();
    // 點一下就是一顆：按住超過三分之一秒才開始連發
    owed = -rate() * 0.33;
    narrate();
  };
  const release = () => {
    if (!holding) return;
    holding = false;
    delete root.dataset.firing;
    delete fireKey.dataset.down;
    clack(false, 0.5);
  };
  /** 看得見的那一小段：燈頭到縫片 */
  const pip = enlarger.querySelector<SVGElement>('.pip')!;
  const pulse = () => {
    if (still) return;
    pip.animate([{ opacity: 1, transform: 'translateY(-3px)' }, { opacity: 1, transform: 'translateY(13px)', offset: 0.9 }, { opacity: 0, transform: 'translateY(15px)' }], { duration: 110 });
    light = 1;
  };
  let light = 0;

  const kind = () => kindOf(setup);
  const narrate = () => {
    if (done) return;
    root.dataset.state = shots ? 'running' : 'ask';
    ask.textContent = ASK[kind()];
    how.textContent = shots && !idle
      ? aside(sheet.count, setup)
      : crayon.empty
        ? '拿蠟筆塗在底片上，再按住紅鈕打五千顆。'
        : crayon.left <= 0
          ? '蠟用完了，就押這裡。按住紅鈕。'
          : '押好了就按住紅鈕，打五千顆。';
  };

  const finish = () => {
    done = warmed = true;
    wipeKey.hidden = true;
    release();
    const k = kind();
    const hit = crayon.empty ? null : sheet.hits / Math.max(1, sheet.count);
    const { area } = crayon;
    const score = hit === null ? 0 : skill(hit, area, film.chance);
    // 旋鈕轉過就不是同一盞燈、同樣的縫了，不能拿來比
    const seen = new Set(prints.filter(({ sheet: { setup: s } }) => s.gap === setup.gap && s.slit === setup.slit && s.wavelength === setup.wavelength).map((p) => p.kind));
    root.dataset.state = 'told';
    if (k !== 'none') hang(k, hit);
    const lines = [verdict({ setup, hit, area, bands: crayon.bands(), skill: score, seen })];
    if (hit !== null && k !== 'none') lines.push(tally(hit, area, best(film.chance, area)));
    told.replaceChildren(...[...lines, next(hung(), k)].map((text, i) => Object.assign(document.createElement('p'), { textContent: text, className: i === lines.length ? 'next' : '' })));
    if (k === 'none') sound.thud({ freq: 90 });
    else sound.chord(['G4', 'C5', 'E5'], { strum: 0.07, gain: 0.16, type: 'triangle' });
    root.dataset.hint = hint(hung(), k);
    // 手機上紙條從紅鈕底下吐出來，常常剛好在畫面外面。整張都在畫面裡就不會動
    told.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  };

  // ---------- 換一張 ----------
  const load = (keepWax = false) => {
    refresh();
    Object.assign(setup, { wavelength: color.value, gap: gap.value, slit: slit.value, left: lids.left, right: lids.right, watched: watch.on });
    film = new Film({ ...setup });
    full = new Film({ ...setup, left: true, right: true, watched: false }).light;
    const swapped = sheet.count > 0;
    sheet = new Sheet(film.setup, colorOf(setup.wavelength));
    shots = heat = owed = 0;
    done = false;
    flashes.length = 0;
    eyes = { left: 0, right: 0 };
    const rgb = sheet.color.join(' ');
    root.style.setProperty('--light', rgb);
    enlarger.style.setProperty('--light', rgb);
    enlarger.toggleAttribute('data-watched', setup.watched);
    glow.getContext('2d')!.clearRect(0, 0, glow.width, glow.height);
    dots.getContext('2d')!.reset();
    if (!keepWax) {
      crayon.clear();
      strokes = [];
      wax = layer();
      wax.width = view.canvas.width;
      wax.height = view.canvas.height;
    }
    if (swapped) {
      sound.noise({ id: 'ds-sheet', gap: 120, attack: 0.02, release: 0.2, gain: 0.16, filter: { type: 'bandpass', freq: 2600, to: 900, q: 0.8 } });
      if (!still) view.canvas.animate([{ transform: 'translateX(-104%)' }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
    showWax();
    narrate();
  };
  /** 條件換了：空白的底片不用換，塗好的也留著 */
  const change = () => {
    idle = false;
    delete root.dataset.hint;
    load(sheet.count === 0);
  };

  const showWax = () => {
    stick.style.setProperty('--left', String(0.18 + 0.82 * crayon.left));
    wipeKey.hidden = crayon.empty || shots > 0;
    root.toggleAttribute('data-waxed', !crayon.empty);
  };

  // ---------- 蠟筆 ----------
  let last: [number, number] | null = null;
  const dab = (x: number, y: number) => {
    const from = last ?? [x, y];
    const r = brush();
    if (!crayon.stroke(from[0], from[1], x, y, r / view.width, r / view.height) && crayon.left <= 0) return;
    drawWax(from as [number, number], [x, y]);
    strokes[strokes.length - 1].push([x, y]);
    last = [x, y];
    sound.noise({ id: 'ds-wax', gap: 45, attack: 0.012, release: 0.06, gain: 0.05 + rng.next() * 0.04, filter: { type: 'bandpass', freq: 1900 + rng.next() * 900, q: 1.4 } });
    showWax();
    narrate();
  };
  /** 底片上已經有光了，就先換一張新的才能押 */
  const ready = () => {
    if (holding) return false;
    idle = false;
    if (shots || sheet.count) load();
    return true;
  };
  onDrag(well, {
    // 換片時畫布正在滑進來，不能用畫布自己的位置換算
    point: (event) => {
      const box = well.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    },
    start(p) {
      if (!ready()) return false;
      strokes.push([]);
      last = null;
      dab(p.x / view.width, p.y / view.height);
    },
    move: (p) => dab(p.x / view.width, p.y / view.height),
    end: () => (last = null),
  });
  // 鍵盤：左右移動，空白鍵從上到下塗一條
  let cursor = 0.5;
  let keyed = false;
  well.addEventListener('focus', () => (keyed = well.matches(':focus-visible')));
  well.addEventListener('blur', () => (keyed = false));
  well.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step) cursor = Math.min(0.99, Math.max(0.01, cursor + step * (event.shiftKey ? 0.06 : 0.015)));
    else if (event.key === ' ' || event.key === 'Enter') {
      if (!ready()) return;
      strokes.push([]);
      last = null;
      for (const y of [0.06, 0.94]) dab(cursor, y);
      last = null;
    } else return;
    keyed = true;
    event.preventDefault();
    well.setAttribute('aria-valuetext', `蠟筆在左邊數來 ${Math.round(cursor * 100)}% 的地方`);
  });
  button(wipeKey, () => load());

  // ---------- 紅鈕 ----------
  const fireKey = $<HTMLButtonElement>('ds-fire');
  fireKey.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    fireKey.setPointerCapture(event.pointerId);
    press();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) fireKey.addEventListener(type, release);
  fireKey.addEventListener('contextmenu', (event) => event.preventDefault());
  fireKey.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) press();
  });
  fireKey.addEventListener('keyup', release);
  // 報讀軟體與語音控制只會送 click，沒有按住這回事：直接打完一張
  fireKey.addEventListener('click', (event) => {
    if (event.detail === 0 && !holding && !done) {
      press();
      heat = 5;
    }
  });

  // ---------- 條件 ----------
  const watch = toggle('ds-watch', change);
  const gap = knob('ds-gap', change);
  const slit = knob('ds-slit', change);
  const color = knob('ds-color', change);
  const lids = { left: true, right: true };
  for (const side of ['left', 'right'] as const) {
    const el = $<HTMLButtonElement>(`ds-${side}`);
    const flap = () => {
      enlarger.style.setProperty(`--shut-${side}`, lids[side] ? '0' : side === 'left' ? '28px' : '-28px');
      el.setAttribute('aria-checked', String(lids[side]));
      el.setAttribute('aria-label', `${side === 'left' ? '左' : '右'}邊那條縫，${lids[side] ? '打開中' : '蓋住了'}`);
    };
    el.addEventListener('click', () => {
      lids[side] = !lids[side];
      flap();
      clack(!lids[side], 0.8);
      change();
    });
  }
  button('ds-new', () => {
    idle = false;
    load();
  });

  // ---------- 晾起來 ----------
  const line = $('ds-line');
  const prints: Print[] = [];
  const hung = () => new Set<Kind>(prints.map((p) => p.kind));
  const paint = (p: Print) => {
    const c = p.el.querySelector('canvas')!;
    const w = c.clientWidth || 210;
    const h = c.clientHeight || 84;
    if (p.sheet.setup.watched && p.kind === 'watched') p.note = `左 ${p.sheet.left.toLocaleString('en-US')}・右 ${p.sheet.right.toLocaleString('en-US')}`;
    c.width = w * 2;
    c.height = h * 2;
    const g = c.getContext('2d')!;
    g.scale(2, 2);
    develop(g, p.sheet, w, h, p.wax ?? undefined);
    p.el.querySelector('[data-n]')!.textContent = `${p.sheet.count.toLocaleString('en-US')} 顆`;
    const hit = p.el.querySelector<HTMLElement>('[data-hit]')!;
    hit.textContent = p.hit === null ? '沒押' : `押中 ${Math.round(p.hit * 100)}%`;
    hit.classList.toggle('none', p.hit === null);
    p.el.querySelector('[data-note]')!.textContent = p.note;
  };
  const hang = (k: Print['kind'], hit: number | null) => {
    const slot = line.querySelector<HTMLElement>(`[data-slot="${k}"]:not([data-full])`);
    const el = slot ?? (line.querySelector('[data-slot]')!.cloneNode(true) as HTMLElement);
    if (!slot) {
      line.append(el);
      // 同一種的第二張以後：繩子最多再掛五張，舊的先收
      const extra = prints.filter((p) => p.el.dataset.extra !== undefined);
      if (extra.length >= 5) {
        extra[0].el.remove();
        prints.splice(prints.indexOf(extra[0]), 1);
      }
      el.dataset.extra = '';
    }
    el.dataset.full = '';
    el.querySelector('[data-name]')!.textContent = LABEL[k];
    const print: Print = { sheet, wax: crayon.empty ? null : wax, hit, kind: k, el, note: slot ? '' : `縫距 ${setup.gap.toFixed(3)}` };
    prints.push(print);
    sound.click({ freq: 700, gain: 0.25, delay: 0.25 });
    if (!still) el.querySelector('.sheet')!.animate([{ transform: 'rotate(9deg) translateY(-14px)' }, { transform: 'rotate(-5deg)' }, { transform: 'rotate(2.5deg)' }, { transform: 'none' }], { duration: 900, easing: 'ease-out' });
    // 三張到齊，手機上會從一排小張換成上下疊的大張，每一張都要照新的大小重洗
    root.toggleAttribute('data-three', ['both', 'watched', 'single'].every((x) => hung().has(x as Kind)));
    prints.forEach(paint);
  };
  let across = line.clientWidth;
  new ResizeObserver(() => {
    if (line.clientWidth === across) return;
    across = line.clientWidth;
    prints.forEach(paint);
  }).observe(line);
  /** 曝光完還可以接著打，換片前把繩子上那張洗成最後的樣子 */
  const refresh = () => {
    const p = prints.find((x) => x.sheet === sheet);
    if (!p) return;
    if (p.hit !== null) p.hit = sheet.hits / sheet.count;
    paint(p);
  };

  /** 三張並排存成一張圖 */
  const contact = () => {
    const c = layer();
    const [w, h, m] = [1500, 300, 44];
    const three = (['both', 'watched', 'single'] as const).map((k) => prints.find((p) => p.kind === k)!);
    c.width = w + m * 2;
    c.height = m + three.length * (h + 78) + 40;
    const g = c.getContext('2d')!;
    g.fillStyle = '#1a0907';
    g.fillRect(0, 0, c.width, c.height);
    g.textBaseline = 'middle';
    three.forEach((p, i) => {
      const y = m + i * (h + 78);
      g.save();
      g.translate(m, y);
      g.beginPath();
      g.rect(0, 0, w, h);
      g.clip();
      develop(g, p.sheet, w, h, p.wax ?? undefined);
      g.restore();
      g.fillStyle = '#ffe1d5';
      g.font = "700 30px 'Chiron GoRound TC', 'PingFang TC', sans-serif";
      g.textAlign = 'left';
      g.fillText(`${LABEL[p.kind]}　${p.sheet.count.toLocaleString('en-US')} 顆${p.hit === null ? '' : `　押中 ${Math.round(p.hit * 100)}%`}`, m, y + h + 34);
    });
    g.textAlign = 'right';
    g.fillStyle = '#d79c8a';
    g.font = "24px 'PingFang TC', sans-serif";
    g.fillText('wemee.github.io/physics/double-slit', m + w, c.height - 34);
    return c;
  };
  const save = async () => {
    const name = 'double-slit.png';
    // 手機才開分享面板（存到照片）。Mac 的 Chrome 也有 navigator.share，照 shareCanvas 走會跳出系統分享，檔案卻沒有存下來
    if (matchMedia('(pointer: coarse)').matches) return void shareCanvas(contact(), { name, text: '雙狹縫，三張不一樣的底片', url: location.origin + location.pathname });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await canvasToFile(contact(), name));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };
  button('ds-save', () => void save());

  // ---------- 每一幀 ----------
  let drip = 0.5;
  let shown = -1;
  const counts = { left: $('ds-n-left'), right: $('ds-n-right') };
  const loop = createLoop({
    element: well,
    update(dt) {
      if (idle && sheet.count < 40) {
        drip -= dt;
        if (drip <= 0) {
          pulse();
          land();
          drip = 0.55 + rng.next() * 0.6;
        }
      }
      if (holding) {
        heat += dt;
        owed += rate() * dt;
        const before = Math.floor(shots / 6);
        for (; owed >= 1; owed--) {
          land();
          if (!done && shots >= DOSE) {
            finish();
            break;
          }
        }
        if (Math.floor(shots / 6) !== before && rate() < 60) pulse();
        if (!done) narrate();
      } else heat = Math.max(0, heat - dt * 2.4);
      const fast = holding ? Math.min(1, rate() / 90) : 0;
      light = Math.max(fast * (0.86 + 0.14 * Math.sin(shots * 0.7)), light - dt * 5);
      for (const side of ['left', 'right'] as const) eyes[side] = Math.max(holding && setup.watched ? fast * 0.62 : 0, eyes[side] - dt * 6);
      for (const f of flashes) f.age += dt;
      while (flashes[0]?.age >= FLASH) flashes.shift();
    },
    render() {
      const { ctx: g, width: w, height: h } = view;
      g.save();
      g.globalCompositeOperation = 'copy';
      g.drawImage(base, 0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
      // 光點多了，蠟筆就退到後面
      g.globalAlpha = 0.92 - 0.42 * Math.min(1, sheet.count / DOSE);
      g.drawImage(wax, 0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.5;
      g.imageSmoothingQuality = 'high';
      g.drawImage(glow, 0, 0, w, h);
      g.globalAlpha = 1;
      g.drawImage(dots, 0, 0, w, h);
      g.restore();
      for (const f of flashes) flash(g, f, w, h, sheet.color);
      if (keyed) {
        g.strokeStyle = '#ff9d1f';
        g.lineWidth = 2;
        g.setLineDash([6, 5]);
        g.strokeRect(cursor * w - brush(), 3, brush() * 2, h - 6);
        g.setLineDash([]);
      }
      enlarger.style.setProperty('--glow', light.toFixed(2));
      enlarger.style.setProperty('--eye-left', eyes.left.toFixed(2));
      enlarger.style.setProperty('--eye-right', eyes.right.toFixed(2));
      if (shown !== sheet.count) {
        shown = sheet.count;
        digits.textContent = String(shown).padStart(5, '0');
        live.textContent = crayon.empty || !shown ? '' : `塗到的地方接到 ${Math.round((sheet.hits / shown) * 100)}%`;
        for (const side of ['left', 'right'] as const) counts[side].textContent = String(sheet[side]);
      }
    },
  });
  resize();
  load(true);
  idle = true;
  loop.start();

  debug({
    loop, crayon, setup, film: () => film, sheet: () => sheet, prints,
    /** 立刻曝光完一張 */
    shoot: () => { idle = false; while (!done) { land(); if (shots >= DOSE) finish(); } loop.step(1); },
  });
}
