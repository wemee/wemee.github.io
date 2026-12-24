/**
 * 鉛筆管風琴：手（觸控、滑鼠、鍵盤）、聲音、動畫都在這裡接起來。
 * 上面是波（直接畫），中間是鉛筆（拉長短），下面是紙琴（彈）。三塊可以同時用不同的手指。
 */
import { clamp, createKeys, damp, ease, reducedMotion, sound } from '@/lib/kit';
import { brush, createPaper, sfx, write } from '@/lib/math/paper';
import { STRIP_EDGE, ampAt, barX, drawStrip, keyRect, layout, paint, type Layout, type Scene } from './draw';
import { SONG, hzOf, keyboard, playing, type Key } from './keys';
import { createPlayer } from './player';
import { CARDS, COUNT, active, align, analyse, blend, copy, cycle, gain, peak, pulled, recipe, repeats, shaken, tucked, type Recipe } from './recipe';
import { TABLE } from './synth';

export interface Events {
  play?(note: number): void;
  /** 放開鉛筆。ns 是這一下碰過的 */
  pull?(ns: number[]): void;
  /** 畫完一筆，從一圈的哪裡畫到哪裡（0～1） */
  draw?(from: number, to: number): void;
  /** 手指拉不到的那幾枝，自己收起來了 */
  tuck?(): void;
  /** 彈完一句。take 是第幾句 */
  phrase?(take: number, sound: Recipe): void;
  /** 配方變了而且停下來了（不在變形、不在畫） */
  settle?(now: Recipe): void;
}

/** 紙上一格切成幾點 */
const SAMPLES = 256;
/** 波最高能畫到幾倍（鉛筆拉滿是 1） */
const TALL = 1.3;
/** 放手多久之後，被音高壓扁的波才彈回原樣。彈旋律時兩個音中間才不會一直彈回去 */
const LINGER = 0.4;

type Source = 'finger' | 'key' | 'song' | 'edit' | 'ghost' | 'show' | `p${number}`;

export function mountOrgan(target: string, on: Events = {}) {
  const calm = reducedMotion();
  const player = createPlayer();
  let now: Recipe = recipe((n) => (n === 1 ? 1 : 0));
  let lay: Layout;
  let keys: Key[] = [];
  let strip: HTMLCanvasElement | null = null;
  let size = '';

  const scene: Scene = {
    cycle: new Float32Array(SAMPLES * 2),
    waves: [{ ratio: 1, gain: 1 }],
    flow: 0,
    sketch: null,
    bars: [...now.amp],
    hum: 0,
    rattle: 0,
    time: 0,
    hot: null,
    down: new Set(),
    repeats: 1,
    hz: hzOf(0),
    teacher: false,
    nib: null,
  };

  const paper = createPaper(target, {
    view: { x: [0, 1], y: [0, 1], free: true },
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    label: '方格紙上一條會重複的波，下面站著十六枝鉛筆，再下面是畫在紙上的琴鍵。鉛筆拉越長，那個倍數的泛音越大聲。',
    draw(p) {
      const [x0] = p.px([0, 0]);
      const [x1] = p.px([1, 0]);
      const next = `${x0}|${x1}|${p.w}|${p.h}`;
      if (next !== size) {
        size = next;
        lay = layout(x0, x1, p.h, x1 - x0 > 620 ? 16 : 8, matchMedia('(max-width: 860px)').matches);
        keys = keyboard(lay.front);
        strip = null;
        place();
      }
      strip ??= stripTile(p.w, p.h, p.g.getTransform().a);
      paint(p, lay, scene, strip, keys);
      if (!paper.touched) hints(p.g);
    },
  });
  document.fonts?.addEventListener('loadingdone', () => (strip = null));

  function stripTile(w: number, h: number, dpr: number): HTMLCanvasElement {
    const tile = document.createElement('canvas');
    const tall = h - lay.keys.strip + STRIP_EDGE;
    tile.width = Math.round(w * dpr);
    tile.height = Math.round(tall * dpr);
    const g = tile.getContext('2d')!;
    g.scale(tile.width / w, tile.height / tall);
    drawStrip(g, lay, w, h, keys, lay.front > 8 && matchMedia('(any-hover: hover)').matches);
    return tile;
  }

  /** 還沒有人碰過的時候，用鉛筆寫兩句在空的地方 */
  function hints(g: CanvasRenderingContext2D): void {
    const wide = lay.front > 8;
    const size = wide ? 23 : 18;
    const o = { pen: 'pencil', size, align: 'right' } as const;
    const right = lay.x1 - (wide ? 44 : 26);
    const up = lay.wave.bottom + (wide ? 34 : 22);
    // 矮的手機，鉛筆上面只塞得下一句
    const tight = lay.bars.base - lay.wave.bottom < 140;
    write(g, tight ? '在藍線上畫，或按琴鍵' : '在藍線上畫一筆', right, up, o);
    brush(g, [[right + 14, up + 6], [right + 20, up - 4], [right + 18, up - 22]], 'pencil', { seed: 3 });
    brush(g, [[right + 11, up - 13], [right + 18, up - 23], [right + 26, up - 14]], 'pencil', { seed: 4 });
    if (tight) return;
    const down = up + size * 1.7;
    write(g, '按琴鍵，紙會響', right, down, o);
    const foot = down + (wide ? 34 : 24);
    brush(g, [[right + 14, down - 4], [right + 20, down + 10], [right + 18, foot]], 'pencil', { seed: 5 });
    brush(g, [[right + 11, foot - 9], [right + 18, foot + 1], [right + 26, foot - 8]], 'pencil', { seed: 6 });
  }

  /* ------------------------------------------------ 換配方 */

  let dirty = true;
  /** 只有畫面要重算（老師的波、縮放） */
  let zoom = 1;
  let dc = 0;
  let teacher: Recipe | null = null;
  let morph: { from: Recipe; to: Recipe; t: number; seconds: number; curve: (k: number) => number } | null = null;
  let sketch: { samples: Float32Array; alpha: number; upto: number; fading: boolean } | null = null;

  function set(next: Recipe): void {
    now = next;
    dirty = true;
    wake();
  }
  /** 慢慢變成另一個配方 */
  function glide(to: Recipe, seconds = 0.45, curve = ease.inOutCubic): void {
    if (sketch) sketch.fading = true;
    keep = COUNT;
    if (calm) return set(copy(to));
    morph = { from: copy(now), to: copy(to), t: 0, seconds, curve };
    wake();
  }

  /** 正在收，收到只剩前幾枝。COUNT 是沒有要收 */
  let keep = COUNT;
  /** 第 left 枝以後的收進紙袋。一口氣收掉波會跳一下，所以慢慢縮（在 step 裡） */
  function tuck(left: number): boolean {
    if (now.amp.every((a, i) => i < left || !a)) return false;
    morph = null;
    if (sketch) sketch.fading = true;
    keep = left;
    wake();
    return true;
  }
  /** 等不及了，直接收完 */
  function tuckNow(): void {
    if (keep < COUNT) set(tucked(now, keep));
    keep = COUNT;
  }

  /* ------------------------------------------------ 音 */

  /** 每個音被誰按著。先按的排前面，第一個決定畫面上的疏密 */
  const held = new Map<number, Set<Source>>();
  let lead = 0;
  let restIn = 0;
  const extras = new Map<number, { ratio: number; gain: number }>();
  const ratioOf = (note: number) => 2 ** (note / 12);

  function press(note: number, by: Source): void {
    const who = held.get(note);
    if (who) who.add(by);
    else {
      held.set(note, new Set([by]));
      // 示範的時候還不能出聲，也不要記下來等解鎖
      if (by !== 'ghost') player.on(note, hzOf(note));
    }
    wake();
  }
  function release(note: number, by: Source): void {
    const who = held.get(note);
    if (!who?.delete(by) || who.size) return;
    held.delete(note);
    if (by !== 'ghost') player.off(note);
    wake();
  }
  const releaseAll = (by?: Source) => {
    for (const [note, who] of [...held]) for (const s of [...who]) if (!by || s === by) release(note, s);
  };
  document.addEventListener('visibilitychange', () => document.hidden && releaseAll());

  /* ------------------------------------------------ 自動彈一句 */

  let take = 0;
  let queue: { phrase: number; sound?: Recipe; own: boolean; by?: Source }[] = [];
  let song: { phrase: number; own: boolean; by: Source; t: number; note: number | null } | null = null;

  function sing(items: typeof queue): void {
    stopSong();
    queue = items;
    wake();
  }
  /** 小星星的下一句 */
  function next(): void {
    sing([{ phrase: take, own: true }]);
  }
  function stopSong(): void {
    if (song?.note != null) release(song.note, song.by);
    song = null;
    queue = [];
  }
  function stepSong(dt: number): void {
    if (!song) {
      const q = queue.shift();
      if (!q) return;
      if (q.sound) glide(q.sound, 0.3);
      song = { phrase: q.phrase, own: q.own, by: q.by ?? 'song', t: -0.05, note: null };
    }
    song.t += dt;
    const note = song.t < 0 ? null : playing(SONG[song.phrase], song.t);
    if (note === song.note) return;
    if (song.note !== null) release(song.note, song.by);
    if (note === undefined) {
      const done = song;
      song = null;
      if (!done.own) return;
      take = (done.phrase + 1) % SONG.length;
      on.phrase?.(done.phrase, copy(now));
      return;
    }
    song.note = note;
    if (note !== null) press(note, song.by);
  }

  /* ------------------------------------------------ 每一幀 */

  let running = false;
  function wake(): void {
    if (running) return;
    running = true;
    paper.play(step);
  }

  function step(dt: number): boolean {
    scene.time += dt;
    if (morph) {
      morph.t += dt / morph.seconds;
      const k = Math.min(morph.t, 1);
      now = blend(morph.from, morph.to, k >= 1 ? 1 : morph.curve(k));
      dirty = true;
      if (k >= 1) morph = null;
    }
    if (keep < COUNT) {
      now = { amp: now.amp.map((a, i) => (i < keep ? a : calm || a < 0.01 ? 0 : damp(a, 0, 14, dt))), phase: now.phase };
      dirty = true;
      if (now.amp.every((a, i) => i < keep || !a)) keep = COUNT;
    }
    stepSong(dt);

    const notes = [...held.keys()];
    const sounding = notes.length > 0;
    const showy = [...held.values()].some((who) => [...who].some((s) => s !== 'edit' && s !== 'show'));
    if (sounding) {
      restIn = LINGER;
      if (!held.has(lead) || notes[0] !== lead) {
        const heir = extras.get(notes[0]);
        if (heir && scene.waves[0]) {
          // 主角放手、別的音還在：換人當主角，舊的在旁邊淡出，疏密不會亂跳
          extras.set(lead, { ratio: scene.waves[0].ratio, gain: 1 });
          extras.delete(notes[0]);
          scene.waves[0].ratio = heir.ratio;
        }
        lead = notes[0];
      }
    } else if ((restIn -= dt) <= 0) lead = 0;
    const first = scene.waves[0];
    first.ratio = calm ? ratioOf(lead) : damp(first.ratio, ratioOf(lead), 16, dt);
    if (Math.abs(first.ratio - ratioOf(lead)) < 0.002) first.ratio = ratioOf(lead);
    for (const note of notes.slice(1)) if (!extras.has(note)) extras.set(note, { ratio: ratioOf(note), gain: 0 });
    for (const [note, w] of extras) {
      const want = note !== lead && held.has(note) ? 1 : 0;
      w.gain = damp(w.gain, want, 18, dt);
      if (!want && w.gain < 0.01) extras.delete(note);
    }
    const total = [...extras.values()].reduce((s, w) => s + w.gain, 0);
    // 疊越多條越高，要壓一點。一個音最高是 1，紙的上下各放得下 1.3，全部的峰頂剛好疊在一起也不能出界
    const share = Math.min(1, 1.2 / (1 + total));
    first.gain = share;
    scene.waves = [first, ...[...extras.values()].map((w) => ({ ratio: w.ratio, gain: w.gain * share }))];

    // 在響就往右流；安靜下來就近停在格線上
    if (showy && !calm) scene.flow += dt * 0.5;
    else if (scene.flow) {
      const stop = Math.ceil(scene.flow - 0.04);
      scene.flow = damp(scene.flow, stop, 7, dt);
      if (Math.abs(scene.flow - stop) < 0.004) scene.flow = 0;
    }
    scene.hum = calm ? 0 : damp(scene.hum, sounding ? 1 : 0, 14, dt);
    if (scene.hum < 0.01) scene.hum = 0;
    scene.rattle = scene.rattle < 0.1 ? 0 : damp(scene.rattle, 0, 2.4, dt);

    let moving = false;
    const bars = now.amp.map((a, i) => {
      const v = calm ? a : damp(scene.bars[i], a, 26, dt);
      if (Math.abs(v - a) < 0.002) return a;
      moving = true;
      return v;
    });
    scene.bars = bars;

    if (sketch) {
      // 配方沒變，草稿就一直留著給人比
      if (sketch.fading) sketch.alpha = damp(sketch.alpha, 0, 9, dt);
      if (sketch.alpha < 0.02) sketch = null;
    }
    if (!drawing) dc = Math.abs(dc) < 0.003 ? 0 : damp(dc, 0, 8, dt);
    const shown = teacher ?? now;
    if (dirty) {
      cycle(shown, SAMPLES * 2, raw);
      // 草稿的尖角比藍線高，也要留在紙上
      if (!drawing) fit = Math.min(1, TALL / Math.max(peak(raw), sketch && !sketch.fading ? peak(sketch.samples) : 0, 0.01));
      const table = cycle(shown, TABLE);
      const g = gain(shown);
      for (let i = 0; i < TABLE; i++) table[i] *= g;
      player.table(table);
      dirty = false;
      if (!morph && !drawing && !teacher && keep === COUNT) {
        sliders.forEach((s, i) => s.setAttribute('aria-valuenow', String(Math.round(now.amp[i] * 100))));
        on.settle?.(now);
      }
    }
    zoom = drawing || calm ? fit : damp(zoom, fit, 11, dt);
    if (Math.abs(zoom - fit) < 0.002) zoom = fit;
    for (let i = 0; i < raw.length; i++) scene.cycle[i] = (raw[i] + dc) * zoom;
    scene.sketch = sketch && { samples: sketch.samples.map((v) => (v + dc) * zoom), alpha: sketch.alpha, upto: sketch.upto };
    scene.down = new Set(notes);
    scene.repeats = repeats(shown);
    scene.hz = hzOf(lead);
    scene.teacher = !!teacher;

    const busy = !!(sounding || morph || keep < COUNT || song || queue.length || moving || drawing || sketch?.fading || dc || scene.hum || scene.flow || scene.rattle || extras.size || zoom !== fit || first.ratio !== 1);
    running = busy;
    return busy;
  }
  const raw = new Float32Array(SAMPLES * 2);
  let fit = 1;

  /* ------------------------------------------------ 畫一圈 */

  let drawing: { cell: number; samples: Float32Array; last: number; moved: number; lo: number; hi: number } | null = null;

  /** samples 是紙上的高度 → 配方。最長的那枝永遠拉到底，畫得矮也不會變得沒聲音 */
  function digest(samples: Float32Array): void {
    const got = analyse(samples);
    const top = Math.max(...got.recipe.amp, 0.12);
    fit = top;
    dc = got.dc / top;
    sketch = { samples: samples.map((v) => (v - got.dc) / top), alpha: 1, upto: sketch?.upto ?? 1, fading: false };
    set({ amp: got.recipe.amp.map((a) => a / top), phase: got.recipe.phase });
  }

  const drawHand = (x: number, y: number) => {
    const w = lay.wave;
    const cell = Math.floor((x - lay.x0) / w.cell);
    morph = null;
    keep = COUNT;
    scene.flow = 0;
    lead = 0;
    scene.waves[0].ratio = 1;
    // 從紙上現在這條線接著改，沒畫到的地方留著
    const samples = new Float32Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) samples[i] = scene.cycle[i * 2];
    drawing = { cell, samples, last: -1, moved: 0, lo: SAMPLES, hi: 0 };
    press(0, 'edit');
    stroke(x, y);
  };
  function stroke(x: number, y: number): void {
    const d = drawing!;
    const w = lay.wave;
    // 鎖在下筆的那一格：一口氣畫過去不會繞回來蓋掉自己
    const at = clamp(Math.round(((x - lay.x0) / w.cell - d.cell) * SAMPLES), 0, SAMPLES - 1);
    const v = clamp((w.mid - y) / w.unit, -TALL, TALL);
    const from = d.last < 0 ? at : d.last;
    const start = d.samples[from];
    const n = Math.abs(at - from);
    for (let k = 0; k <= n; k++) d.samples[from + Math.sign(at - from) * k] = n ? (k ? start + ((v - start) * k) / n : start) : v;
    d.moved += n;
    d.last = at;
    d.lo = Math.min(d.lo, at);
    d.hi = Math.max(d.hi, at);
    // 手很少剛好從格線起筆、在格線收筆。差一點點的地方幫他接上，不然會留一根舊波的刺
    const near = SAMPLES * 0.1;
    if (d.moved > near && d.lo < near) d.samples.fill(d.samples[d.lo], 0, d.lo);
    if (d.moved > near && d.hi > SAMPLES - near) d.samples.fill(d.samples[d.hi], d.hi);
    if (d.moved > 3) digest(d.samples);
    sfx.scratch(Math.min(n / 12, 1));
  }
  function drawn(): void {
    const d = drawing!;
    drawing = null;
    release(0, 'edit');
    dirty = true;
    wake();
    if (d.moved <= 3) return;
    on.draw?.(d.lo / SAMPLES, (d.hi + 1) / SAMPLES);
    setTimeout(() => !drawing && !held.size && !song && next(), 650);
  }

  /* ------------------------------------------------ 拉鉛筆 */

  function pull(n: number, to: number): void {
    morph = null;
    if (sketch) sketch.fading = true;
    const before = now.amp[n - 1];
    set(pulled(now, n, to));
    // 只是木頭碰一下，不能蓋過正在響的音
    if (!before !== !now.amp[n - 1]) sound.click({ freq: 700, gain: 0.05, id: 'pencil', gap: 60 });
  }
  /** 手機只拉得到前排。後排留著的話，他怎麼拉都收不乾淨 */
  function frontOnly(): void {
    if (lay.front < COUNT && tuck(lay.front)) on.tuck?.();
  }
  function pullHand(x: number, y: number) {
    let last: { n: number; v: number } | null = null;
    const touched = new Set<number>();
    if (!held.size) press(0, 'edit');
    frontOnly();
    const move = (px: number, py: number) => {
      const n = clamp(Math.floor((px - lay.x0) / lay.col) + 1, 1, lay.front);
      const v = clamp(ampAt(lay, py), 0, 1);
      // 刷很快會跳過幾枝，中間的補上
      const from = last ?? { n, v };
      const span = Math.abs(n - from.n);
      for (let k = span ? 1 : 0; k <= span; k++) {
        const m = from.n + Math.sign(n - from.n) * k;
        pull(m, span ? from.v + ((v - from.v) * k) / span : v);
        touched.add(m);
      }
      last = { n, v };
      scene.hot = n;
    };
    move(x, y);
    return {
      move,
      end() {
        scene.hot = null;
        release(0, 'edit');
        tuckNow();
        wake();
        on.pull?.([...touched]);
      },
    };
  }

  /* ------------------------------------------------ 彈琴 */

  function keyAt(x: number, y: number): Key | null {
    const hit = (k: Key, spare: number) => {
      const r = keyRect(lay, k);
      return x >= r.x - spare && x < r.x + r.w + spare && y < r.y + r.h + spare;
    };
    return keys.find((k) => k.black && hit(k, 1)) ?? keys.find((k) => !k.black && x >= keyRect(lay, k).x && x < keyRect(lay, k).x + lay.col) ?? null;
  }
  function playHand(id: number, x: number, y: number) {
    const by: Source = `p${id}`;
    let note: number | null = null;
    const move = (px: number, py: number) => {
      const next = keyAt(px, Math.max(py, lay.keys.top))?.note ?? null;
      if (next === note) return;
      if (note !== null) release(note, by);
      note = next;
      if (note === null) return;
      press(note, by);
      on.play?.(note);
    };
    move(x, y);
    return { move, end: () => note !== null && release(note, by) };
  }

  /* ------------------------------------------------ 手 */

  const pad = document.createElement('div');
  pad.className = 'organ-pad';
  paper.el.append(pad);
  type Hand = { move(x: number, y: number): void; end(): void };
  const hands = new Map<number, Hand & { kind: string }>();
  const zone = (y: number) => (y >= lay.keys.top - 4 ? 'play' : y > lay.wave.bottom - 14 ? 'pull' : 'draw');
  const point = (e: PointerEvent) => {
    const r = paper.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };

  /** 有人動手了：自己在彈的、在示範的都讓開 */
  function begin(): void {
    paper.touch();
    stopSong();
    turn++;
    releaseAll('show');
    if (teacher) {
      teacher = null;
      dirty = true;
    }
  }
  pad.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const [x, y] = point(e);
    const kind = zone(y);
    // 畫和拉都只給一隻手；另一隻手可以同時按琴
    if (kind !== 'play' && [...hands.values()].some((h) => h.kind === kind)) return;
    begin();
    let hand: Hand;
    if (kind === 'play') hand = playHand(e.pointerId, x, y);
    else if (kind === 'pull') hand = pullHand(x, y);
    else {
      drawHand(x, y);
      hand = { move: stroke, end: drawn };
    }
    hands.set(e.pointerId, { ...hand, kind });
    pad.setPointerCapture?.(e.pointerId);
  });
  pad.addEventListener('pointermove', (e) => {
    const hand = hands.get(e.pointerId);
    const [x, y] = point(e);
    if (hand) {
      // 畫得快的時候瀏覽器會把中間幾點併掉，要拿回來線才不會變成折線
      const all = hand.kind === 'draw' ? (e.getCoalescedEvents?.() ?? []) : [];
      for (const p of all.length ? all : [e]) hand.move(...point(p));
      return;
    }
    if (e.pointerType !== 'mouse' || !lay) return;
    const kind = zone(y);
    pad.dataset.zone = kind;
    const n = Math.floor((x - lay.x0) / lay.col) + 1;
    const hot = kind === 'pull' && n >= 1 && n <= lay.front ? n : null;
    if (hot !== scene.hot) {
      scene.hot = hot;
      paper.redraw();
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    pad.addEventListener(type, (e) => {
      hands.get(e.pointerId)?.end();
      hands.delete(e.pointerId);
    });
  pad.addEventListener('pointerleave', () => {
    if (hands.size) return;
    scene.hot = null;
    paper.redraw();
  });
  // 長按不要跳出選單、不要捲頁
  pad.addEventListener('contextmenu', (e) => e.preventDefault());
  pad.addEventListener('touchstart', (e) => e.cancelable && e.preventDefault(), { passive: false });

  // 電腦鍵盤。綁滿兩個八度，手機接外接鍵盤也彈得到
  const typed = Object.fromEntries(keyboard(16).map((k) => [String(k.note), [k.code]]));
  createKeys(typed, {
    press: (note) => {
      begin();
      press(Number(note), 'key');
      on.play?.(Number(note));
    },
    release: (note) => release(Number(note), 'key'),
  });

  // 給鍵盤與報讀軟體的 16 個拉桿，疊在鉛筆上，滑鼠和手指不會碰到它
  const sliders = Array.from({ length: COUNT }, (_, i) => {
    const n = i + 1;
    const s = document.createElement('button');
    s.type = 'button';
    s.className = 'organ-bar';
    s.setAttribute('role', 'slider');
    s.setAttribute('aria-label', `第 ${n} 枝鉛筆，${n} 倍快的波`);
    // 十六枝只佔一個 Tab：左右換枝、上下拉長短
    s.tabIndex = i ? -1 : 0;
    s.setAttribute('aria-orientation', 'vertical');
    s.setAttribute('aria-valuemin', '0');
    s.setAttribute('aria-valuemax', '100');
    s.setAttribute('aria-valuenow', '0');
    s.addEventListener('focus', () => {
      if (s.matches(':focus-visible')) scene.hot = n;
      sliders.forEach((other) => (other.tabIndex = other === s ? 0 : -1));
      paper.redraw();
    });
    s.addEventListener('blur', () => {
      scene.hot = null;
      release(0, 'show');
      paper.redraw();
    });
    s.addEventListener('keydown', (e) => {
      const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (side) {
        e.preventDefault();
        return sliders[clamp(i + side, 0, lay.front - 1)].focus();
      }
      const go = { ArrowUp: 0.05, ArrowDown: -0.05, PageUp: 0.25, PageDown: -0.25, Home: -1, End: 1 }[e.key];
      if (!go) return;
      e.preventDefault();
      begin();
      frontOnly();
      pull(n, clamp(Math.round((now.amp[i] + go) * 100) / 100, 0, 1));
      press(0, 'show');
    });
    s.addEventListener('keyup', (e) => {
      release(0, 'show');
      if (!/Up|Down|Home|End/.test(e.key)) return;
      tuckNow();
      on.pull?.([n]);
    });
    paper.el.append(s);
    return s;
  });
  function place(): void {
    // 按鈕和那句紅字跟著「一圈」那一排走
    paper.el.style.setProperty('--row', `${lay.wave.row - 24}px`);
    paper.el.style.setProperty('--say', `${lay.say}px`);
    sliders.forEach((s, i) => {
      s.hidden = i >= lay.front;
      s.style.cssText = `left:${barX(lay, i + 1) - lay.col / 2}px;top:${lay.wave.bottom}px;width:${lay.col}px;height:${lay.bars.base - lay.wave.bottom}px`;
    });
  }

  /* ------------------------------------------------ 沒人碰的時候自己演 */

  const show = [CARDS[2].recipe, mountains, CARDS[3].recipe, ears];
  /** 一幕幾秒：換聲音（或畫一圈）→ 彈一句 */
  const ACT = 5.6;
  const PEN = 1.7;
  let act = -1;
  let sung = false;
  paper.attract((t) => {
    const i = Math.floor(t / ACT);
    const at = t - i * ACT;
    const what = show[i % show.length];
    if (i !== act) {
      act = i;
      sung = false;
      if (typeof what !== 'function') glide(what, 1.1, ease.outCubic);
      else drawing = { cell: 0, samples: Float32Array.from({ length: SAMPLES }, (_, k) => scene.cycle[k * 2]), last: 0, moved: 0, lo: 0, hi: 0 };
    }
    if (typeof what === 'function' && drawing) {
      const to = Math.min(Math.floor((at / PEN) * SAMPLES), SAMPLES);
      for (let k = drawing.last; k < to; k++) drawing.samples[k] = what(k / SAMPLES);
      drawing.last = to;
      scene.nib = [to / SAMPLES, what(Math.min(to, SAMPLES - 1) / SAMPLES)];
      digest(drawing.samples);
      sketch!.upto = to / SAMPLES;
      if (to >= SAMPLES) {
        drawing = null;
        scene.nib = null;
        dirty = true;
      }
    }
    if (!sung && at > PEN + 0.25) {
      sung = true;
      sing([{ phrase: i % SONG.length, own: false, by: 'ghost' }]);
    }
    wake();
  }, 0);
  paper.onTouch(() => {
    if (act < 0) return;
    releaseAll('ghost');
    drawing = scene.nib = null;
    dirty = true;
    if (sketch) sketch.fading = true;
  });

  /* ------------------------------------------------ 給外面用的 */

  let turn = 0;
  /** 響一聲給人聽。中途被別的動作打斷就回傳 false */
  function sample(seconds: number, note = 0): Promise<boolean> {
    releaseAll('show');
    press(note, 'show');
    const mine = ++turn;
    return new Promise((done) =>
      setTimeout(() => {
        if (mine === turn) release(note, 'show');
        done(mine === turn);
      }, seconds * 1000),
    );
  }

  return {
    paper,
    player,
    scene,
    sample,
    next,
    get recipe() {
      return now;
    },
    get layout() {
      return lay;
    },
    use(to: Recipe, seconds?: number): void {
      begin();
      glide(to, seconds);
    },
    /** 只留前 left 枝，回傳收完的樣子 */
    keep(left: number): Recipe {
      begin();
      if (morph) set(copy(morph.to));
      tuck(left);
      return tucked(now, left);
    },
    /** 打亂相位。只有一枝鉛筆時搖了也只是平移，回傳 false */
    shake(): boolean {
      begin();
      if (active(now).length < 2) return false;
      if (!calm) scene.rattle = 5;
      glide(shaken(now), 1.3, ease.inOutQuad);
      void sample(2.2);
      return true;
    },
    /** 大家從零出發 */
    align(): void {
      begin();
      glide(align(now), 0.9);
      void sample(1.5);
    },
    /** 一句一句接著唱，每句用當時的聲音 */
    replay(takes: Recipe[]): void {
      begin();
      sing(takes.map((sound, phrase) => ({ phrase, sound, own: false })));
    },
    /** 聽寫：響老師的，紙上換成紅色的波；done 之後換回自己的 */
    async teach(theirs: Recipe, seconds: number): Promise<boolean> {
      begin();
      teacher = theirs;
      dirty = true;
      const whole = await sample(seconds);
      if (!whole) return false;
      teacher = null;
      dirty = true;
      wake();
      return true;
    },
    /** 借喇叭響一張別的波表（第二張紙用），給 null 就還回來 */
    borrow(other: Float32Array | null): void {
      if (other) {
        if (!held.has(0)) begin();
        player.table(other);
        press(0, 'show');
      } else {
        release(0, 'show');
        dirty = true;
        wake();
      }
    },
  };
}
export type Organ = ReturnType<typeof mountOrgan>;

/* 示範用的兩張塗鴉。u 是一圈裡的 0～1 */
const path = (points: [number, number][]) => (u: number) => {
  const i = Math.max(points.findIndex(([x]) => x > u), 1);
  const [[a, p], [b, q]] = [points[i - 1], points[i]];
  return p + ((q - p) * (u - a)) / (b - a);
};
function mountains(u: number): number {
  return path([[0, -0.75], [0.2, 0.35], [0.27, 0.12], [0.45, 1.05], [0.6, 0.3], [0.66, 0.42], [0.86, -0.7], [1, -0.75]])(u) + 0.03 * Math.sin(u * 60);
}
function ears(u: number): number {
  return path([[0, -0.9], [0.07, 0.1], [0.14, 1], [0.32, 0.45], [0.68, 0.45], [0.86, 1], [0.93, 0.1], [1, -0.9]])(u);
}
