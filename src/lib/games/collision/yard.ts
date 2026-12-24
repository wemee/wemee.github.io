/** 第一站：把鋼塊推向牆，數撞了幾下。物理在 PiCore，畫法在 yardArt，這裡管節奏、手、聲音 */
import { fitCanvas } from '../../kit/canvas';
import { clamp, createParticles, createShake, createSpring, ease, reducedMotion } from '../../kit/juice';
import { createLoop } from '../../kit/loop';
import { sound, type Voice } from '../../kit/sound';
import { clank } from './clank';
import { MAX_LEVEL, PiRun, ratioOf } from './PiCore';
import { onSlide } from './slide';
import { steady } from './steady';
import { createYardArt, drawBoard, drawYard, layoutYard, TIMES, type Layout, type WallRow, type YardArt, type YardState } from './yardArt';

/** 公尺；小的離牆、大的離牆（已扣掉小的寬度） */
const GAP = 0.2;
const PARKED = 1;
/** 公尺／秒 */
const PUSH = 0.55;
const PI_TEXT = '3.14159265358979';

type Phase = 'park' | 'fall' | 'run' | 'held' | 'after' | 'back';

/** 換上這塊時說的話 */
const BEFORE = [
  '兩塊都是 1 公斤。',
  '100 公斤，保特瓶那麼高。猜幾下？',
  '10 噸。先猜再看。',
  '1000 噸，旁邊那個人是照比例畫的。',
  '10 萬噸。八層樓高。',
  '1000 萬噸。那棟是三樓半的透天厝。',
  '10 億噸，跟台北 101 差不多高。',
];
/** 撞完說的話。speed 是小的那塊最快的時候 */
const AFTER: ((speed: string) => string)[] = [
  () => '一樣重，撞三下就各走各的。',
  () => '重 100 倍，多撞了 28 下。再重 100 倍呢？',
  () => '小數點往後推，又是它。',
  (speed) => `不是巧合。擠最緊的時候，1 公斤那塊每秒跑 ${speed}。`,
  () => '又多一位。也可以自己抓著鋼塊丟，快慢都一樣。',
  () => '大部分人背圓周率就背到這裡。',
  (speed) => `剛剛那塊 1 公斤的，每秒跑 ${speed}。`,
];

/** 接下來該補哪一排：先往重的找，上面都有了再回頭補輕的。-1 是七排都滿了 */
export function nextEmpty(rows: { spray: number }[], level: number): number {
  const above = rows.findIndex((row, i) => i >= level && !row.spray);
  return above >= 0 ? above : rows.findLastIndex((row) => !row.spray);
}

/** 還沒撞完就按加重，牆上會留空格。說清楚少哪一排；少太多就只講幾排，手機上才放得下兩行 */
export function gapHint(rows: { spray: number }[]): string {
  const missing = TIMES.filter((_, i) => !rows[i].spray);
  if (!missing.length) return '';
  const names = missing.join('、');
  const which = missing.length > 2 ? ` ${missing.length} 排` : `${/^\d/.test(names) ? ' ' : ''}${names}${missing.length > 1 ? '兩排' : '那排'}`;
  return `牆上還差${which}，按「減輕」回去補。`;
}

export interface YardUi {
  stage: HTMLElement;
  /** 地板：說明與按鈕。多高由 CSS 決定，牆就是剩下的 */
  floor: HTMLElement;
  say: HTMLElement;
  heavier: HTMLButtonElement;
  lighter: HTMLButtonElement;
  again: HTMLButtonElement;
  /** 往「為什麼」那一段的連結，說破了才出現 */
  because: HTMLElement;
}

export function startYard(ui: YardUi) {
  let layout!: Layout;
  let art!: YardArt;
  const build = () => {
    layout = layoutYard(view.width, view.height, ui.floor.offsetHeight);
    art = createYardArt(layout, view.canvas.width / view.canvas.clientWidth);
  };
  const view = fitCanvas(ui.stage, {
    onResize() {
      build();
      loop.step(0);
    },
  });
  build();

  const calm = reducedMotion();
  const sparks = createParticles(260);
  const dust = createParticles(90);
  const shake = createShake();
  const swing = createSpring({ hz: 0.9, damping: 0.13 });
  const hop = createSpring({ hz: 3.2, damping: 0.42 });

  let phase: Phase = 'park';
  /** 這個階段過了幾秒 */
  let t = 0;
  let time = 0;
  let level = 0;
  let run: PiRun | null = null;
  let small = GAP;
  let big = PARKED;
  let lift = 0;
  let fallSpeed = 0;
  let thrown = false;
  let from = { small: GAP, big: PARKED };
  let settled = true;
  let touched = false;
  let idle = 0;
  let buzz: Voice | null = null;
  const rows: WallRow[] = Array.from({ length: MAX_LEVEL + 1 }, () => ({ spray: 0, count: 0, dot: 0 }));
  /** 圓周率說破了沒。說破之前不放小數點 */
  let revealed = false;
  const wheels = Array<number>(MAX_LEVEL + 1).fill(0);
  const blur = Array<number>(MAX_LEVEL + 1).fill(0);
  /** 排好時間要做的事：蓋章、噴漆 */
  let cues: { at: number; run(): void }[] = [];
  /** 正在落下的小數點 */
  const stamps = new Map<'board' | 'seal' | number, number>();
  let seal = 0;

  const enter = (next: Phase) => {
    phase = next;
    t = 0;
  };
  const say = (text: string) => (ui.say.textContent = text);
  const smallX = () => layout.wall + small * layout.meter;
  const bigX = () => layout.wall + layout.small + big * layout.meter;
  const pan = (x: number) => clamp((x / layout.w) * 1.6 - 0.8, -0.8, 0.8);
  /** 越大塊越低 */
  const pitch = () => 620 * 0.8 ** level;

  /* ---------------- 流程 ---------------- */

  /** 換一塊大的，從天上放下來 */
  function drop(next: number) {
    interrupt();
    level = clamp(next, 0, MAX_LEVEL);
    small = GAP;
    big = PARKED;
    lift = layout.rail + 30;
    fallSpeed = 500;
    thrown = false;
    say(BEFORE[level]);
    nudge(false);
    ui.heavier.disabled = level === MAX_LEVEL;
    ui.lighter.disabled = level === 0;
    enter('fall');
  }

  /** 牆上記好這一趟了，就讓能補到下一排的那顆按鈕亮起來 */
  function nudge(on: boolean) {
    const next = on ? nextEmpty(rows, level) : level;
    ui.heavier.classList.toggle('nudge', next > level);
    ui.lighter.classList.toggle('nudge', next >= 0 && next < level);
  }

  function launch(speed: number) {
    run = new PiRun({ ratio: ratioOf(level), gap: small, start: Math.max(big, small + 0.02), speed });
    settled = false;
    stamps.clear();
    enter('run');
    sound.noise({ attack: 0.05, release: 0.35, gain: 0.16, pan: 0.5, filter: { freq: 260, to: 90 } });
  }

  function again() {
    if (phase === 'fall') return;
    interrupt();
    from = { small, big };
    thrown = false;
    enter('back');
    cue(0.75, () => launch(PUSH));
  }

  /** 有人插手：手上這趟撞完了就先記下來，還沒演完的直接定位 */
  function interrupt() {
    if (run?.done && !settled) record();
    settled = true;
    run = null;
    cues = [];
    stamps.clear();
    for (const row of rows) {
      if (!row.spray) continue;
      row.spray = 1;
      if (revealed) row.dot = 1;
    }
    if (rows.every((r) => r.spray)) seal = 1;
    ui.because.hidden = !revealed;
    hush();
  }

  /** 寫進紀錄，回傳是不是第一次 */
  function record() {
    const row = rows[level];
    const fresh = !row.spray;
    row.count = run!.total;
    row.spray ||= 0.001;
    const first = level >= 2 && !revealed;
    if (first) revealed = true;
    return { row, fresh, first };
  }

  /** 撞完了：噴上牆、蓋小數點、說一句話 */
  function settle() {
    settled = true;
    const { row, fresh, first } = record();
    const isThrown = thrown;
    const peak = run!.setup.speed * Math.sqrt(ratioOf(level));
    const full = !seal && rows.every((r) => r.spray);
    if (fresh) {
      sound.noise({ attack: 0.04, hold: 0.3, release: 0.16, gain: 0.2, pan: 0.45, filter: { type: 'bandpass', freq: 5200, q: 0.7 } });
    }
    // 最重的撞過了才催人回頭補；一路往上按的時候先不囉嗦
    const hint = rows[MAX_LEVEL].spray ? gapHint(rows) : '';
    const line = () => {
      if (first) return rows[0].spray && rows[1].spray ? '等一下。回頭看牆上前面那兩排。' : '等一下，這個數字很眼熟。';
      if (full) return `牆滿了。${level === MAX_LEVEL ? AFTER[level](metres(peak)) : '從 3 到 3141592，全是你撞出來的。'}`;
      if (hint) return `${!fresh ? `還是 ${row.count} 下。` : level === MAX_LEVEL ? '最重的撞完了。' : `${row.count} 下，補上了。`}${hint}`;
      if (!fresh) return `${isThrown ? '快慢都一樣，還是 ' : '再撞幾次都一樣，'}${row.count} 下。`;
      return AFTER[level](metres(peak));
    };
    const talk = () => say(line());
    if (revealed) {
      cue(first ? 0.75 : 0.35, () => stampDot('board'));
      if (fresh) cue(first ? 1.35 : 0.7, () => stampDot(level));
      if (first) {
        // 前面兩排也補上小數點，慢慢來，讓人回頭看
        for (let i = level - 1; i >= 0; i--) if (rows[i].spray && i) cue(1.35 + 0.3 * (level - i), () => stampDot(i));
      }
      cue(first ? 0.9 : 0.4, talk);
      if (full) cue(1.5, () => stampDot('seal'));
    } else talk();
    cue(first || full ? 2.6 : 1.5, () => {
      nudge(true);
      ui.because.hidden = !revealed;
      from = { small, big };
      run = null;
      enter('back');
    });
  }

  function cue(after: number, act: () => void) {
    cues.push({ at: time + after, run: act });
  }

  function stampDot(where: 'board' | 'seal' | number) {
    stamps.set(where, 0);
  }

  function landDot(where: 'board' | 'seal' | number) {
    if (where === 'seal') {
      sound.thud({ freq: 70, gain: 0.9, release: 0.35, pan: -0.2 });
      sound.noise({ release: 0.12, gain: 0.3, pan: -0.2, filter: { freq: 900, to: 200 } });
      sound.chord(['C4', 'E4', 'G4', 'C5'], { delay: 0.35, strum: 0.09, type: 'triangle', gain: 0.3, release: 0.9 });
      shake.hit(0.6);
      return;
    }
    if (where === 'board') {
      sound.thud({ freq: 110, gain: 0.7, pan: -0.3 });
      clank({ freq: 300, gain: 0.3, pan: -0.3 });
      swing.kick(0.32);
      shake.hit(0.3);
      const { board } = layout;
      const digits = String(run?.total ?? rows[level].count).length;
      const drum = art.board.drums[art.board.drums.length - digits];
      sparks.burst({ x: board.x + drum.x + drum.w, y: board.y + drum.y + drum.h * 0.9, count: calm ? 0 : 14, speed: [60, 240], color: ['#e2321f', '#b8200f'], size: [2, 5], life: [0.25, 0.6], gravity: 700, drag: 1 });
    } else {
      sound.thud({ freq: 180, gain: 0.35, pan: 0.4 });
    }
  }

  function land() {
    lift = 0;
    fallSpeed = 0;
    const weight = level / MAX_LEVEL;
    shake.hit(0.15 + weight * 0.75);
    swing.kick(0.06 + weight * 0.3);
    if (level) hop.kick(140 + weight * 520);
    sound.thud({ freq: 150 - weight * 105, gain: 0.45 + weight * 0.5, release: 0.2 + weight * 0.7, pan: 0.5 });
    clank({ freq: pitch(), gain: 0.32, pan: 0.5 });
    const size = layout.big[level];
    const edge = Math.min(bigX() + size, layout.w);
    dust.burst({ x: bigX(), y: layout.rail - 3, count: calm ? 0 : 7 + level * 4, angle: Math.PI * 1.1, spread: 0.8, speed: [40, 130 + level * 60], color: ['#cfc6b4', '#a79f90'], size: [4, 10 + level * 3], life: [0.4, 1], gravity: -30, drag: 3.2 });
    dust.burst({ x: edge, y: layout.rail - 3, count: calm ? 0 : 4 + level * 2, angle: -Math.PI * 0.1, spread: 0.8, speed: [40, 130 + level * 40], color: ['#cfc6b4', '#a79f90'], size: [4, 10 + level * 3], life: [0.4, 1], gravity: -30, drag: 3.2 });
  }

  /* ---------------- 撞擊的聲光 ---------------- */

  function hush() {
    buzz?.stop(0.12);
    buzz = null;
  }

  function hits(before: number, now: number, dt: number) {
    const made = now - before;
    const rate = run!.rate;
    // 一秒 30 下以內，耳朵分得出每一下，就照順序一下一下響
    const shown = Math.min(made, 3);
    const thin = clamp(1 - (rate - 12) / 60, 0.25, 1);
    for (let i = 0; i < shown; i++) {
      const wall = PiRun.kind(before + i + 1) === 'wall';
      const x = wall ? layout.wall : bigX();
      clank({
        freq: wall ? 480 : pitch() * 1.5,
        gain: (wall ? 0.42 : 0.5) * (0.4 + thin * 0.6),
        ring: thin,
        pan: pan(x),
        delay: (i / shown) * dt,
      });
    }
    if (!made) return;
    const heat = clamp(rate / 60, 0, 1);
    const wall = PiRun.kind(now) === 'wall';
    const y = layout.rail - layout.small * (0.3 + Math.random() * 0.6);
    const spray = { count: calm ? 0 : Math.round(3 + heat * 6), speed: [90, 280 + heat * (300 + level * 70)] as [number, number], color: ['#fff6d2', '#ffc61a', '#ff8b2c'], size: [1.6, 4.2] as [number, number], life: [0.12, 0.42] as [number, number], gravity: 900, drag: 1.6 };
    if (wall || heat > 0.5) sparks.burst({ x: layout.wall + 1, y, angle: -0.9, spread: 1.5, ...spray });
    if (!wall || heat > 0.5) sparks.burst({ x: bigX(), y, angle: Math.PI + 0.9, spread: 1.5, ...spray });
  }

  /** 密到分不開時，一連串的喀會變成一個音，音高就是每秒幾下 */
  function drone() {
    const rate = run && phase === 'run' ? run.rate : 0;
    const loud = clamp((rate - 24) / 90, 0, 1);
    if (loud <= 0) return hush();
    buzz ??= sound.tone({ freq: 40, type: 'sawtooth', hold: Infinity, gain: 0.0001, attack: 0.02, pan: -0.4, filter: { freq: 2600, q: 0.6 } });
    buzz.glide(rate < 700 ? rate : 700 * (rate / 700) ** 0.16, 0.03);
    buzz.volume(loud * 0.085, 0.05);
  }

  /* ---------------- 每一步 ---------------- */

  function update(dt: number) {
    t += dt;
    time += dt;
    const due = cues.filter((c) => c.at <= time);
    cues = cues.filter((c) => c.at > time);
    due.forEach((c) => c.run());

    if (phase === 'fall') {
      fallSpeed += 5200 * dt;
      lift = Math.max(0, lift - fallSpeed * dt);
      if (lift === 0) {
        land();
        enter('park');
        cue(0.55, () => launch(PUSH));
      }
    } else if (phase === 'run' || phase === 'after') {
      const before = run!.count;
      run!.advance(dt);
      if (run!.count > before) hits(before, run!.count, dt);
      ({ small, big } = run!.pose());
      if (phase === 'run' && run!.done) {
        enter('after');
        hush();
        cue(0.5, () => settle());
      }
    } else if (phase === 'back') {
      const k = ease.inOutCubic(clamp(t / 0.55, 0, 1));
      small = from.small + (GAP - from.small) * k;
      big = from.big + (PARKED - from.big) * k;
      if (t > 0.65) {
        enter('park');
        idle = 0;
      }
    } else if (phase === 'park') attract(dt);

    turnWheels(dt);
    drone();
    for (const row of rows) if (row.spray > 0 && row.spray < 1) row.spray = Math.min(1, row.spray + dt / 0.42);
    for (const [where, age] of stamps) {
      if (age < 0.14 && age + dt >= 0.14) landDot(where);
      stamps.set(where, age + dt);
      if (where === 'seal') seal = dotSize(age + dt, 3);
      else if (where !== 'board') rows[where].dot = dotSize(age + dt);
    }
    sparks.update(dt);
    dust.update(dt);
    swing.update(dt);
    hop.update(dt);
  }

  /** 小數點和驗收章落下：從很大縮到剛好，落地彈一下 */
  function dotSize(age: number, from = 6) {
    if (age < 0.14) return from - (from - 1) * (age / 0.14) ** 2;
    return 1 + 0.35 * Math.exp(-(age - 0.14) * 16) * Math.cos((age - 0.14) * 40);
  }

  /** 沒人碰的時候自己示範到 31 為止；314 留給人自己按 */
  function attract(dt: number) {
    if (touched || cues.length) return;
    idle += dt;
    if (level === 0 && idle > 3.2) drop(1);
    else if (level === 1 && idle > 9) again();
  }

  function turnWheels(dt: number) {
    const count = shown();
    const rate = run && phase === 'run' ? run.rate : 0;
    for (let i = 0; i < wheels.length; i++) {
      const place = 10 ** i;
      const target = Math.floor(count / place);
      blur[i] = rate / place > 16 ? 1 : 0;
      const behind = target - wheels[i];
      if (blur[i]) wheels[i] = target + ((time * 13 * (1 + i * 0.13)) % 1);
      else if (behind > 1.6 || behind < 0) wheels[i] = target;
      else wheels[i] = Math.min(target, wheels[i] + Math.max(behind * 14, 5) * dt);
    }
  }

  /** 看板上的數字：停在原地時留著這塊上一趟的，正在掉下來或被抓著就歸零 */
  const shown = () => (run ? run.count : phase === 'back' || phase === 'park' ? rows[level].count : 0);

  /** 看板小數點現在多大：正在蓋的看動畫，停著的就是定位 */
  const boardDot = () => {
    const age = stamps.get('board');
    if (age !== undefined) return dotSize(age);
    return !run && revealed && shown() > 9 ? 1 : 0;
  };

  function strip(): { text: string; faint?: string } {
    if (run && phase === 'run' && run.slow > 1.8) return { text: `慢動作，放慢 ${Math.round(run.slow).toLocaleString('en-US')} 倍` };
    const digits = String(shown()).length;
    if (boardDot() && digits > 1) return { text: `圓周率 ${PI_TEXT.slice(0, digits + 1)}`, faint: PI_TEXT.slice(digits + 1) };
    return { text: level ? `大的是小的 ${TIMES[level]}重` : '兩塊一樣重' };
  }

  function render(_alpha: number, frame: number) {
    shake.update(frame);
    const { ctx } = view;
    const state: YardState = {
      level, small, big, lift, time, rows, wheels, blur,
      hop: Math.max(0, hop.value),
      jitter: run && run.slow > 6 && phase === 'run' ? (Math.random() - 0.3) * 3 : 0,
      count: shown(),
      dot: boardDot(),
      swing: swing.value * 0.05,
      seal,
      next: nextEmpty(rows, level),
    };
    ctx.save();
    // 震動時整張會位移，先墊一張不動的，邊緣才不會露出來
    if (run || shake.x || shake.y) ctx.drawImage(art.back, 0, 0, layout.w, layout.h);
    // 擠最緊的時候整面牆一直細細地抖，越重越明顯
    const press = run && phase === 'run' && !calm ? clamp(Math.log10(run.slow) / 5, 0, 1) * 2.6 : 0;
    ctx.translate(shake.x + Math.sin(time * 171) * press, shake.y + Math.sin(time * 133 + 1) * press);
    drawYard(ctx, layout, art, state);
    dust.each((p, k) => {
      ctx.globalAlpha = (1 - k) * 0.5;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.6 + k), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalCompositeOperation = 'lighter';
    if (press > 0.3) {
      const x = layout.wall + layout.small / 2;
      const y = layout.rail - layout.small * 0.6;
      const r = layout.small * (1.4 + press * 0.7 + Math.random() * 0.3);
      const heat = ctx.createRadialGradient(x, y, 0, x, y, r);
      heat.addColorStop(0, `rgba(255,176,60,${0.1 + press * 0.07})`);
      heat.addColorStop(1, 'rgba(255,120,20,0)');
      ctx.fillStyle = heat;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    sparks.each((p, k) => {
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size * 0.7;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022);
      ctx.stroke();
    });
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    drawBoard(ctx, layout, art, state, strip());
    ctx.restore();
  }

  const loop = createLoop({ element: ui.stage, update, render: steady(view.ctx, render), onVisible: (on) => on || hush() });

  /* ---------------- 手 ---------------- */

  const touch = () => (touched = true);
  let grip: { who: 'big' | 'small'; trail: { x: number; at: number }[] } | null = null;

  const over = (x: number, y: number): 'big' | 'small' | null => {
    if (phase === 'fall' || y > layout.rail + 26) return null;
    const pad = 12;
    const size = layout.big[level];
    if (x > smallX() - pad && x < smallX() + layout.small + pad / 2 && y > layout.rail - layout.small - pad * 2) return 'small';
    if (x > bigX() - pad && x < bigX() + size + pad && y > layout.rail - size - pad) return 'big';
    return null;
  };

  onSlide(view.canvas, {
    point: view.point,
    start(p) {
      const who = over(p.x, p.y);
      if (!who) return false;
      touch();
      interrupt();
      grip = { who, trail: [{ x: p.x, at: performance.now() }] };
      small = clamp(small, 0.06, 0.32);
      big = Math.max(big, small + 0.05);
      enter('held');
      view.canvas.classList.add('holding');
      clank({ freq: who === 'big' ? pitch() : 900, gain: 0.12, ring: 0.4 });
      if (who === 'big') say('往左丟。大力、小力都可以。');
      else say('小的放哪裡都可以。');
    },
    move(p) {
      if (!grip) return;
      const step = p.dx / layout.meter;
      if (grip.who === 'big') big = clamp(big + step, small + 0.05, PARKED + 0.12);
      else small = clamp(small + step, 0.06, Math.min(0.32, big - 0.05));
      grip.trail.push({ x: p.x, at: performance.now() });
      if (grip.trail.length > 12) grip.trail.shift();
    },
    end(p, cancelled) {
      if (!grip) return;
      const now = performance.now();
      // 最近 90 毫秒的平均。手機忙的時候一段可能只收到一點，就跟它的前一點比
      const { trail } = grip;
      const recent = trail.findIndex((point) => now - point.at < 90);
      const start = recent < 0 ? null : trail[Math.max(0, Math.min(recent, trail.length - 2))];
      const speed = start ? (start.x - p.x) / Math.max(now - start.at, 16) / layout.meter * 1000 : 0;
      const flung = grip.who === 'big' && !cancelled && speed > 0.12;
      grip = null;
      view.canvas.classList.remove('holding');
      // 用手丟的可以比平常慢一半、快四倍，再極端就等太久或看不到
      thrown = flung;
      launch(flung ? clamp(speed, 0.28, 2.4) : PUSH);
    },
  });
  view.canvas.addEventListener('pointermove', (event) => {
    if (grip || event.pointerType === 'touch') return;
    const p = view.point(event);
    view.canvas.style.cursor = over(p.x, p.y) ? 'grab' : '';
  });

  const press = (button: HTMLButtonElement, act: () => void) =>
    button.addEventListener('click', () => {
      touch();
      sound.click({ freq: 900, gain: 0.25 });
      act();
    });
  press(ui.heavier, () => drop(level + 1));
  press(ui.lighter, () => drop(level - 1));
  press(ui.again, again);

  // 字體晚到的話，畫在離屏畫布上的字要重畫
  Promise.all(['Yard Digits', 'Yard Gothic'].map((name) => document.fonts.load(`40px "${name}"`, '1噸'))).then(() => {
    build();
    loop.step(0);
  });

  drop(0);
  loop.start();
  return { loop, drop, get state() { return { phase, level, count: run?.count, small, big, rows, revealed }; } };
}

function metres(perSecond: number): string {
  if (perSecond < 5000) return `${Math.round(perSecond).toLocaleString('en-US')} 公尺`;
  return `${Math.round(perSecond / 1000).toLocaleString('en-US')} 公里`;
}
