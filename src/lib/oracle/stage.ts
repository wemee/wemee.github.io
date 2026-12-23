/**
 * 石室的總管：把手（滑鼠、手指、鍵盤）、心情、物理、刻字、聲音、畫面接在一起。
 * 規則在 mind.ts，機率與物理在 blocks.ts，畫面在 scene.ts。
 */
import { FaceRigController } from '@/lib/face/FaceRigController';
import { clamp, damp, ease, lerp, reducedMotion } from '@/lib/kit/juice';
import { createKeys, onDrag } from '@/lib/kit/input';
import { createLoop } from '@/lib/kit/loop';
import { createRng, type Rng } from '@/lib/kit/rng';
import { FRAME, heldPose, poseAt, searchThrow, slerp, type Pose, type Result, type Throw, type Vec3 } from './blocks';
import { FONT, Inscription, type Target } from './glyphs';
import { across, atDepth, beside, besideFace, columns, faceToWall, layoutFor, project, wallToFace, onWall, type Cell, type Layout } from './layout';
import { Mind, RESULTS, type Beat, type Look } from './mind';
import { createScene, MAX_DUST } from './scene';
import { voices } from './sounds';

export interface StageParts {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  input: HTMLInputElement;
  toss: HTMLButtonElement;
  fresh: HTMLButtonElement;
  caption: HTMLElement;
  /** 只給報讀軟體 */
  live: HTMLElement;
}

export interface StageHooks {
  onResult?(result: Result, byYou: boolean): void;
}

const DEMO = ['今天會準時下班嗎', '要不要再買一杯', '該不該回他訊息', '明天爬得起來嗎', '這件衣服會後悔嗎'];
const PLACEHOLDER = '你想問什麼';
const LIMIT = 18;
const MARK_PAINT = { sheng: 'red', xiao: 'gold', yin: 'pale' } as const;
const SLEEP_AFTER = 24;

export function createStage(parts: StageParts, hooks: StageHooks = {}) {
  const { stage, canvas, input } = parts;
  const first = createScene(canvas);
  if (!first) return null;
  let scene = first;

  const calm = reducedMotion();
  const debugging = new URLSearchParams(location.search).has('debug');
  let rng: Rng = createRng();
  let mind = new Mind({ rng, hour: new Date().getHours() });
  const rig = new FaceRigController({ reducedMotion: calm });
  rig.snap('asleep');

  let L: Layout = layoutFor(stage.clientWidth, stage.clientHeight);
  let target: Target;
  let ratio = Math.min(devicePixelRatio || 1, 2);

  // ── 刻字 ──

  const question = new Inscription();
  const answers = new Inscription();
  const lintel = new Inscription();
  const walls = [question, answers, lintel];
  let asked = '';
  let banner = '';
  let caret: Cell | null = null;
  /** 這一題擲過了：整題選著，再打一個字就是換一題。用方向鍵移過游標的，才是真的要改原本那題 */
  let spent = false;

  const writeQuestion = (instant = false) => {
    const chars = [...asked];
    const hint = !chars.length && !demo;
    const shown = hint ? [...PLACEHOLDER] : chars;
    const cells = columns(L.question, Math.max(shown.length, 1), hint ? 0.5 : 0.86);
    question.write(shown.map((char) => ({ char, paint: hint ? 'pale' : 'gold', depth: hint ? 0.34 : 1 })), cells, instant, demo ? 0.13 : 0.05);
    const [top, last] = [cells[0], cells[chars.length - 1]];
    if (document.activeElement !== input) caret = null;
    else if (!last) caret = { ...top, y: top.y + 0.04 };
    // 下一個字會從頭刻起，游標就停在第一個字上面
    else if (spent) caret = { ...top, y: top.y + top.size * 0.12 + 0.01 };
    else caret = { ...last, y: last.y - last.size };
  };
  const offerNew = () => {
    if (!spent || document.activeElement !== input) return;
    input.select();
    writeQuestion();
  };
  const writeAnswers = (instant = false) => {
    const marks = mind.tosses.slice(-14);
    answers.write(marks.map((r) => ({ char: RESULTS[r].mark, paint: MARK_PAINT[r] })), columns(L.marks, Math.max(marks.length, 1), 0.72), instant);
  };
  const writeLintel = (text: string, instant = false) => {
    banner = text;
    lintel.write([...text].map((char) => ({ char, paint: 'gold' })), across(L.lintel), instant, 0.06);
  };

  /** 字型是切片下載的：沒出現過的字先用系統楷體刻，下載好再換 */
  const known = new Set<string>();
  const needFont = (text: string) => {
    const fresh = [...text].filter((c) => !known.has(c)).join('');
    if (!fresh) return Promise.resolve();
    for (const c of fresh) known.add(c);
    return document.fonts.load(`700 60px ${FONT}`, fresh).then((faces) => {
      if (faces.length) walls.forEach((w) => w.refresh());
    }, () => {});
  };

  // ── 灰塵 ──

  const dust = { p: new Float32Array(MAX_DUST * 8), next: 0, out: new Float32Array(MAX_DUST * 5), count: 0 };
  /** x y z、速度、壽命、大小 */
  const puff = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number) => {
    dust.p.set([x, y, z, vx, vy, vz, life, size], dust.next * 8);
    dust.next = (dust.next + 1) % MAX_DUST;
  };
  const spread = (n: number) => (Math.random() - 0.5) * 2 * n;
  const updateDust = (dt: number) => {
    let n = 0;
    const { p, out } = dust;
    for (let i = 0; i < MAX_DUST; i++) {
      const o = i * 8;
      if (p[o + 6] <= 0) continue;
      p[o + 6] -= dt;
      p[o + 4] -= 9 * dt;
      p[o] += p[o + 3] * dt;
      p[o + 1] += p[o + 4] * dt;
      p[o + 2] += p[o + 5] * dt;
      if (p[o + 1] < 0.01) {
        p[o + 1] = 0.01;
        p[o + 3] *= 0.8;
        p[o + 4] *= -0.25;
        p[o + 5] *= 0.8;
      }
      out.set([p[o], p[o + 1], p[o + 2], p[o + 7], Math.min(p[o + 6] * 2.5, 1)], n++ * 5);
    }
    dust.count = n;
  };
  for (const wall of walls) {
    wall.onChip = ({ x, y }) => {
      for (let i = 0; i < 3; i++) puff(x + spread(0.12), y, 0.2, spread(0.5), Math.random() * 0.4, 0.3 + Math.random() * 0.8, 0.5 + Math.random() * 0.5, 1.6 + Math.random() * 2);
    };
  }
  question.onStrike = () => voices.chisel(0.5);
  answers.onStrike = () => voices.chisel(-0.5);
  lintel.onStrike = () => voices.chisel(0);

  // ── 燈 ──

  const lamp = { at: [1.7, 2.6, 1.7] as Vec3, to: [1.7, 2.6, 1.7] as Vec3, flame: 0, goal: 0, lean: 0, pull: 2.6 };
  /** 滑鼠或手指在哪；null 表示沒有人在石室裡 */
  let hand: { x: number; y: number } | null = null;
  /** 手在按鈕上。燈不跟過去：會蓋住字，臉也暗了 */
  let parked = false;
  /** 手停了幾秒 */
  let still = 0;
  /** 表情演到幾點（用 clock 算） */
  let curtain = 0;
  let light: 'high' | 'low' = 'high';
  let sway: [number, number] = [0, 0];
  let flash = 0;
  let seal = 0;
  let sealed = false;

  /** 指標打到牆上，燈就懸在那裡的石頭前面一點；指到地上就降到快貼地 */
  const lampSpot = (x: number, y: number): Vec3 => {
    const w = onWall(L, x, y);
    const f = wallToFace(L, w.x, w.y);
    const bulge = Math.exp(-(((f.x - 200) / 105) ** 4) - ((f.y - 270) / 215) ** 4);
    const z = 0.95 + 1.1 * bulge;
    const p = atDepth(L, x, y, z);
    if (p[1] >= 0.34) return p;
    // 沿著同一條視線往前拉，直到離地 0.34
    const k = (L.eye[1] - 0.34) / (L.eye[1] - w.y);
    return [L.eye[0] + (w.x - L.eye[0]) * k, 0.34, L.eye[2] * (1 - k)];
  };

  // ── 筊 ──

  let phase: 'held' | 'air' | 'down' = 'held';
  let poses = heldPose(L.held);
  const palm = { at: [...L.held] as Vec3, to: [...L.held] as Vec3, turn: 0.62, tilt: 0, lift: 1 };
  let liftFrom: [Pose, Pose] = poses;
  let grabbing = false;
  let hover = false;
  let pick = 0;
  let queuedToss = false;
  let flight: { throw: Throw; at: number; hits: { t: number; speed: number; flat: boolean; x: number; z: number }[]; byYou: boolean } | null = null;

  /** 起手：手往上一揚，同時分幾幀把丟法挑好，慢的手機才不會頓住 */
  let windup: { search: ReturnType<typeof searchThrow>; at: number; from: [Pose, Pose]; to: [Pose, Pose]; found?: Throw } | null = null;
  const WINDUP = 0.15;

  const pickUp = () => {
    if (phase !== 'down') return;
    phase = 'held';
    liftFrom = poses;
    palm.lift = 0;
    voices.rattle(0.4);
  };

  const release = (flick?: { x: number; up: number; z: number }) => {
    if (phase === 'air') return;
    if (phase === 'down' || palm.lift < 1) {
      pickUp();
      queuedToss = true;
      return;
    }
    queuedToss = false;
    grabbing = false;
    cueQueue = [];
    const blessed = mind.blessed;
    play(mind.release(asked));
    if (blessed >= 3 || !mind.tosses.length) sealed = false;
    parts.caption.replaceChildren();
    const { at } = palm;
    const to = heldPose([at[0] + (flick?.x ?? 0) * 0.1, at[1] + 0.26, at[2]], palm.turn, palm.tilt * 0.5);
    windup = { search: searchThrow({ rng, from: to, area: L.area, flick }), at: 0, from: poses, to };
    windup.search.next(); // 放手這一刻就抽好了
    phase = 'air';
    look = 'blocks';
    light = 'high';
    writeAnswers();
    spent = !demo && asked !== '';
    offerNew();
  };

  const updateWindup = (dt: number) => {
    const w = windup!;
    w.at += dt;
    const k = calm ? 1 : ease.outCubic(Math.min(w.at / WINDUP, 1));
    // 還沒挑到就在手裡多搖兩下
    const jiggle = !calm && w.at > WINDUP ? Math.sin(w.at * 46) * 0.018 : 0;
    poses = w.to.map((t, i) => ({
      p: t.p.map((v, n) => lerp(w.from[i].p[n], v, k) + (n === 1 ? jiggle : 0)) as Vec3,
      q: slerp(w.from[i].q, t.q, k),
    })) as [Pose, Pose];
    for (const until = performance.now() + 7; !w.found && performance.now() < until; ) {
      const step = w.search.next();
      if (step.done) w.found = step.value;
    }
    if (!w.found || (!calm && w.at < WINDUP)) return;
    const t = w.found;
    windup = null;
    const hits = t.flights.flatMap((f) => f.hits.map((h) => ({ t: h.t, speed: h.speed, flat: h.flat, x: h.at[0], z: h.at[2] }))).sort((a, b) => a.t - b.t);
    flight = { throw: t, at: 0, hits, byYou: !demo };
    if (calm) {
      // 減少動態：不翻滾，直接看到落地的樣子
      flight.at = t.seconds;
      flight.hits = hits.slice(0, 2).map((h, i) => ({ ...h, t: i * 0.09 }));
    }
  };

  const landed = () => {
    const { throw: t, byYou } = flight!;
    flight = null;
    phase = 'down';
    // 筊還在空中就開始寫下一題：結果算上一題的，它轉頭聽新的
    const { movedOn } = mind;
    const beats = mind.land(t.result);
    play(movedOn ? mind.listen() : beats);
    curtain = movedOn ? 0 : clock + Math.max(...beats.map((b) => b.at + (b.hold ?? 2)));
    writeAnswers();
    const r = RESULTS[t.result];
    const strong = document.createElement('strong');
    const granted = t.result === 'sheng' && mind.blessed >= 3 && !movedOn;
    strong.textContent = granted ? '三聖筊' : r.name;
    const span = document.createElement('span');
    span.textContent = granted ? '連三個聖筊，准了。' : `${movedOn ? '剛才那題' : r.how}，${r.means}`;
    parts.caption.replaceChildren(strong, span);
    if (byYou) {
      const said = cueQueue.map((c) => c.beat.lintel).filter(Boolean).join('、');
      parts.live.textContent = `${r.name}，${r.how}。${r.means}橫批：${said}。`;
    }
    hooks.onResult?.(t.result, byYou);
  };

  // ── 心情 ──

  let look: Look = 'light';
  let clock = 0;
  let cueQueue: { t: number; beat: Beat }[] = [];
  let shakeTime = 0;

  const play = (beats: Beat[], delay = 0) => {
    for (const beat of beats) cueQueue.push({ t: clock + delay + beat.at, beat });
    cueQueue.sort((a, b) => a.t - b.t);
  };

  const feel = (mood: Beat['mood'], hold?: number) => {
    if (!mood) return;
    if (rig.mood !== mood) voices.grind(mood === 'surprised' || mood === 'angry' ? 1 : 0.6);
    rig.feel(mood, hold ? hold * 1000 : Infinity, mood === 'surprised' ? 200 : 420);
  };

  const perform = (b: Beat) => {
    feel(b.mood, b.hold);
    // 生氣從下巴往上照才兇；張嘴倒沙也要看得到嘴
    if (b.mood) light = b.mood === 'angry' || b.mood === 'yawn' ? 'low' : 'high';
    if (b.look) look = b.look;
    if (b.lintel) {
      writeLintel(b.lintel);
      needFont(b.lintel);
    }
    if (b.tremble) rig.tremble(b.tremble * 1000);
    if (b.cue === 'bell') voices.bell();
    if (b.cue === 'chuckle') voices.chuckle();
    if (b.cue === 'drum') voices.drum();
    if (b.cue === 'mumble') voices.mumble();
    if (b.cue === 'gong') {
      voices.gong();
      flash = 1;
      shakeTime = calm ? 0 : 0.9;
      // 樑上積了很久的灰
      for (let i = 0; i < 150; i++) puff(spread(3.4), L.view.y1 + Math.random() * 1.5, 0.3 + Math.random() * 2.4, spread(0.1), -Math.random(), spread(0.1), 1.2 + Math.random() * 1.6, 1.2 + Math.random() * 2.6);
    }
    if (b.cue === 'seal') {
      sealed = true;
      voices.stamp();
      shakeTime = calm ? 0 : Math.max(shakeTime, 0.35);
    }
    if (b.cue === 'sand') {
      voices.sand();
      pouring = 1.9;
    }
  };

  let pouring = 0;
  const pourSand = (dt: number) => {
    if (pouring <= 0) return;
    pouring -= dt;
    const m = faceToWall(L, 200, 343);
    // 從下唇倒出來一道，落地堆著，慢慢散掉
    const n = Math.round(dt * 1000);
    for (let i = 0; i < n; i++) {
      const wide = spread(0.24) * Math.sqrt(Math.random());
      puff(m.x + wide, m.y - Math.random() * 0.08, 1.2 * L.headScale, wide * 0.5 + spread(0.1), -Math.random() * 0.5, 0.2 + Math.random() * 0.45, 2.2 + Math.random() * 2.2, 2 + Math.random() * 3);
    }
  };

  // ── 戳、噴嚏 ──

  let sneezing = -1;
  const poke = (x: number, y: number) => {
    if (phase === 'air' || sneezing >= 0) return;
    const w = onWall(L, x, y);
    // 鼻子凸在前面，視差要扣掉
    const f = wallToFace(L, w.x, w.y);
    if (Math.abs(f.x - 200) > 108 || f.y < 60 || f.y > 446) return;
    const nose = Math.abs(f.x - 200) < 30 && f.y > 205 && f.y < 335;
    const beats = mind.poke(nose);
    voices.poke();
    cueQueue = [];
    for (let i = 0; i < 10; i++) puff(w.x + spread(0.05), w.y, 1, spread(0.8), Math.random() * 1.2, 0.4 + Math.random(), 0.5 + Math.random() * 0.4, 1.5 + Math.random() * 2);
    if (beats === 'sneeze') {
      sneezing = 0;
      feel('sneeze');
      voices.inhale();
    } else play(beats);
  };
  const sneeze = (dt: number) => {
    if (sneezing < 0) return;
    const before = sneezing;
    sneezing += dt;
    const passed = (t: number) => before < t && sneezing >= t;
    if (sneezing < 1.05) rig.tremble(200);
    if (passed(1.05)) {
      voices.sneeze();
      rig.feel('yawn', Infinity, 70);
      lamp.goal = 0;
      lamp.flame *= 0.15;
      shakeTime = calm ? 0 : 0.5;
      const n = faceToWall(L, 200, 325);
      for (let i = 0; i < 130; i++) puff(n.x + spread(0.12), n.y, 1.3 * L.headScale, spread(2.6), spread(1.4) - 0.4, 2 + Math.random() * 5, 0.5 + Math.random() * 0.7, 1.4 + Math.random() * 3);
    }
    // 黑漆漆的只剩兩隻眼睛，眨兩下，很尷尬
    if (passed(1.5)) rig.feel('surprised', Infinity, 120);
    if (passed(2.1) || passed(2.45)) rig.blink();
    if (passed(2.9)) {
      look = 'away';
      rig.feel('sideeye', Infinity);
    }
    if (passed(3.7)) {
      lamp.goal = 1;
      voices.ignite();
      play(mind.apologize(), 0.35);
      sneezing = -1;
    }
  };

  // ── 沒人的時候 ──

  let demo = true;
  let demos = 0;
  let idle = 0;
  let nextDemo = calm ? Infinity : 2.2;
  let demoToss = -1;
  let asleep = false;
  let sleepClock = 0;

  /** 有人來了：燈交出去、叫醒它 */
  const notice = () => {
    idle = 0;
    if (asleep) {
      asleep = false;
      cueQueue = [];
      play(mind.wake());
    }
  };
  /** 真的動手了：示範的那題擦掉，從頭算 */
  const takeOver = () => {
    notice();
    if (!demo) return;
    demo = false;
    demoToss = -1;
    asked = [...input.value].slice(0, LIMIT).join('');
    mind = new Mind({ rng, hour: new Date().getHours() });
    sealed = false;
    if (phase !== 'air') cueQueue = [];
    flight = windup = null;
    if (phase === 'air') phase = 'down';
    parts.caption.replaceChildren();
    rig.base = mind.base;
    rig.rest();
    writeQuestion();
    writeAnswers();
    writeLintel('有事請問');
  };

  const runIdle = (dt: number) => {
    idle += dt;
    const busy = phase === 'air' || cueQueue.length > 0 || sneezing >= 0 || grabbing || document.activeElement === input;
    if (demo && !hand) {
      if (demoToss > 0 && (demoToss -= dt) <= 0) release({ x: rng.range(-0.5, 0.5), up: rng.range(0.1, 0.6), z: 0 });
      if (!busy && demoToss <= 0 && (nextDemo -= dt) <= 0) {
        if (demos === 3) {
          nextDemo = Infinity;
          fallAsleep();
        } else {
          // 上一題是聖筊就接著擲（要連三個），不然換一題
          if (!demos || mind.blessed === 0) {
            asked = DEMO[(demos + Math.floor(clock * 7)) % DEMO.length];
            needFont(asked);
            mind.turnTo(asked);
            writeQuestion();
            writeAnswers();
          }
          demos++;
          demoToss = demos === 1 ? 2 : 2.4;
          nextDemo = 3.4;
        }
      }
    } else if (!asleep && !busy && idle > SLEEP_AFTER) fallAsleep();

    if (!asleep) return;
    const before = sleepClock;
    sleepClock += dt;
    const every = (period: number, at: number) => Math.floor((before - at) / period) !== Math.floor((sleepClock - at) / period) && sleepClock > at;
    if (sleepClock > 6 && every(4, 2)) {
      voices.snore();
      for (const side of [-1, 1]) {
        const n = faceToWall(L, 200 + side * 14, 322);
        for (let i = 0; i < 5; i++) puff(n.x, n.y, 1.05, side * 0.2 + spread(0.1), -0.1, 0.3 + Math.random() * 0.3, 0.5, 1.4 + Math.random());
      }
    }
    // 偷看一眼你還在不在
    if (every(11, 9)) {
      look = 'you';
      rig.feel('peek', 1500, 300);
      rig.base = 'asleep';
    }
  };
  const fallAsleep = () => {
    asleep = true;
    sleepClock = 0;
    play(mind.sleep());
  };

  // ── 一步 ──

  const gazeAt = ([x, y, z]: Vec3, rate?: number) => {
    const eyes = faceToWall(L, 200, 222);
    const depth = Math.max(z - 0.4, 0.5);
    rig.look(((x - eyes.x) / depth) * 0.62, ((eyes.y - y) / depth) * 0.62, rate);
  };

  let face = rig.tick(0);
  const update = (dt: number) => {
    clock += dt;
    while (cueQueue.length && cueQueue[0].t <= clock) perform(cueQueue.shift()!.beat);
    runIdle(dt);
    sneeze(dt);
    pourSand(dt);

    // 燈
    still += dt;
    const acting = phase === 'air' || clock < curtain;
    const writing = document.activeElement === input;
    // 手在動，燈就在手上。手停下來看戲、打字的時候，燈自己讓到臉旁邊；手一動又接回來
    const carried = hand && (grabbing || !(parked || ((acting || writing) && still > 0.4)));
    const drift = calm ? 0.9 : clock * 0.42;
    if (carried) {
      lamp.to = lampSpot(hand!.x, hand!.y);
      if (grabbing) lamp.to = [clamp(lamp.to[0] - 0.75, L.view.x0 + 0.3, L.view.x1), Math.max(lamp.to[1], 0.4) + 0.75, lamp.to[2] + 0.1];
    } else if (acting || writing) {
      const [x, y, z] = beside(L.portrait)[acting ? light : 'write'];
      lamp.to = besideFace(L, x + (calm ? 0 : Math.sin(clock * 0.9) * 6), y + (calm ? 0 : Math.sin(clock * 1.3) * 5), z);
    } else {
      // 沒事就繞過額頭，在左右兩柱之間慢慢來回；直幅兩邊沒那麼寬，走遠就出畫面了
      const x = Math.sin(drift);
      const [wide, deep] = demo && !L.portrait ? [150, 150] : [105, 85];
      lamp.to = besideFace(L, 200 + x * wide, 125 + x * x * deep + Math.sin(drift * 1.7) * 12, 1.95);
    }
    const before = lamp.at[0];
    lamp.pull = damp(lamp.pull, carried ? 13 : 2.8, 7, dt);
    lamp.at = lamp.at.map((v, i) => damp(v, lamp.to[i], lamp.pull, dt)) as Vec3;
    lamp.lean = damp(lamp.lean, clamp((before - lamp.at[0]) / dt / 7, -1, 1), 7, dt);
    lamp.flame = damp(lamp.flame, lamp.goal, lamp.goal ? 3.2 : 9, dt);
    flash = damp(flash, 0, 1.1, dt);
    seal = sealed ? Math.min(seal + dt / 0.14, 1) : Math.max(seal - dt / 0.5, 0);
    shakeTime = Math.max(shakeTime - dt, 0);
    const lean = calm ? [0, 0] : [lamp.at[0] * 0.13, (lamp.at[1] - 2.4) * 0.1];
    sway = [damp(sway[0], lean[0], 3, dt), damp(sway[1], lean[1], 3, dt)];

    // 筊
    if (windup) updateWindup(dt);
    else if (phase === 'air' && flight) {
      const { throw: t } = flight;
      // 前面已經兩個聖筊，最後這一搖放慢
      const slow = !calm && mind.blessed === 2 && flight.at > 0.62 && t.seconds - flight.at > 0.12 ? 0.4 : 1;
      flight.at += dt * slow;
      while (flight.hits.length && flight.hits[0].t <= flight.at) {
        const h = flight.hits.shift()!;
        voices.clack(h.speed, h.flat, clamp(h.x / 2.4, -1, 1));
        if (h.speed > 1.6) {
          rig.blink();
          for (let i = 0; i < h.speed * 2; i++) puff(h.x + spread(0.2), 0.03, h.z + spread(0.15), spread(1), Math.random() * 0.9, spread(0.7), 0.35 + Math.random() * 0.4, 1.4 + Math.random() * 2);
        }
      }
      poses = [poseAt(t.flights[0], flight.at), poseAt(t.flights[1], flight.at)];
      if (flight.at >= t.seconds + FRAME && !flight.hits.length) landed();
    } else if (phase === 'held') {
      const speed = grabbing ? 20 : 5;
      const old = palm.at;
      palm.at = old.map((v, i) => damp(v, palm.to[i], speed, dt)) as Vec3;
      palm.tilt = damp(palm.tilt, clamp((old[0] - palm.at[0]) / dt / 6, -0.9, 0.9), 9, dt);
      const bob = calm || grabbing ? 0 : Math.sin(clock * 2) * 0.035;
      const turn = palm.turn + (calm ? 0 : Math.sin(clock * 0.9) * 0.28);
      const goal = heldPose([palm.at[0], palm.at[1] + bob, palm.at[2]], turn, palm.tilt);
      palm.lift = Math.min(palm.lift + dt / 0.34, 1);
      const k = ease.inOutCubic(palm.lift);
      poses = goal.map((g, i) => ({
        p: g.p.map((v, n) => lerp(liftFrom[i].p[n], v, k) + (n === 1 ? Math.sin(k * Math.PI) * 0.25 : 0)) as Vec3,
        q: slerp(liftFrom[i].q, g.q, k),
      })) as [Pose, Pose];
      if (palm.lift === 1 && queuedToss) release({ x: rng.range(-0.3, 0.3), up: 0.3, z: 0 });
    }
    pick = damp(pick, hover && phase !== 'air' ? 1 : 0, 10, dt);

    // 眼睛
    const middle = [0, 1, 2].map((n) => (poses[0].p[n] + poses[1].p[n]) / 2) as Vec3;
    if (phase === 'air' && rig.mood !== 'ignore') gazeAt(middle, 14);
    else if (look === 'blocks') gazeAt(middle);
    else if (look === 'you') rig.look(clamp((lamp.at[0] / 4) * 0.25, -0.2, 0.2), 0.02, 10);
    else if (look === 'away') rig.look(lamp.at[0] > 0 ? -0.95 : 0.95, -0.15, 12);
    else gazeAt(lamp.at, 7);
    face = rig.tick(dt * 1000);

    for (const w of walls) w.update(dt);
    updateDust(dt);
  };

  // ── 畫 ──

  let slowFrames = 0;
  const render = (_: number, frame: number) => {
    // 手機跑不動就降解析度，不要掉格
    if (!debugging && frame > 0) {
      slowFrames = clamp(slowFrames + (frame > 0.024 ? 1 : -0.7), 0, 60);
      if (slowFrames >= 45 && ratio > 0.8) {
        ratio = Math.max(ratio * 0.75, 0.75);
        slowFrames = 0;
        fit();
      }
    }
    const breathe = calm ? 1 : 0.94 + 0.05 * Math.sin(clock * 11) * Math.sin(clock * 3.7) + 0.05 * Math.sin(clock * 23 + 1);
    const quake = shakeTime * shakeTime * 0.09;
    scene.draw({
      time: clock,
      lamp: lamp.at,
      flame: lamp.flame * breathe,
      lean: lamp.lean,
      face,
      blocks: poses,
      sway: [sway[0] + Math.sin(clock * 73) * quake, sway[1] + Math.sin(clock * 91) * quake],
      caret,
      seal,
      flash,
      pick,
      dust: dust.out,
      dustCount: dust.count,
    });
  };

  function fit() {
    L = layoutFor(stage.clientWidth, stage.clientHeight);
    target = scene.resize(L, ratio);
    walls.forEach((w) => w.attach(target));
    writeQuestion(true);
    writeAnswers(true);
    if (banner) writeLintel(banner, true);
    palm.to = [...L.held];
    // 輸入框剛好蓋在石柱上，手機點下去鍵盤才會出來
    const a = project(L, [L.question.x0, L.question.y1, 0]);
    const b = project(L, [L.question.x1, L.question.y0, 0]);
    Object.assign(input.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
  }
  fit();
  const observer = new ResizeObserver(() => {
    if (stage.clientWidth === L.width && stage.clientHeight === L.height) return;
    fit();
    loop.step(0);
  });
  observer.observe(stage);

  const loop = createLoop({ element: stage, update, render });

  // ── 手 ──

  const abort = new AbortController();
  const { signal } = abort;
  const local = (event: { clientX: number; clientY: number }) => {
    const r = stage.getBoundingClientRect();
    return { x: event.clientX - r.left, y: event.clientY - r.top };
  };
  const onBlocks = (p: { x: number; y: number }, touch: boolean) => {
    if (phase === 'air') return false;
    const near = (touch ? 0.5 : 0.42) * L.unit * 1.25;
    return poses.some((pose) => {
      const s = project(L, pose.p, sway[0], sway[1]);
      return Math.hypot(s.x - p.x, s.y - p.y) < near;
    });
  };
  const onControl = (event: Event) => (event.target as Element).closest('button, a, input') !== null;

  let anchor = { x: 0, y: 0 };
  const reach = (event: PointerEvent) => {
    hand = local(event);
    parked = (event.target as Element).closest('.hand') !== null;
    // 手放在桌上本來就會抖
    if (Math.hypot(hand.x - anchor.x, hand.y - anchor.y) < 5) return;
    anchor = hand;
    still = 0;
  };

  stage.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch' && !event.buttons) return;
      const p = local(event);
      reach(event);
      notice();
      hover = !grabbing && !onControl(event) && onBlocks(p, false);
      stage.classList.toggle('grabbable', hover);
    },
    { signal },
  );
  // 手指離開螢幕也會有 pointerleave
  stage.addEventListener('pointerleave', () => {
    hand = null;
    hover = false;
  }, { signal });

  let trail: { x: number; y: number; t: number }[] = [];
  let shaken = 0;
  onDrag(stage, {
    point: local,
    start(p) {
      reach(p.event);
      if (onControl(p.event)) return false;
      if (!onBlocks(p, p.event.pointerType === 'touch')) return false;
      takeOver();
      input.blur();
      pickUp();
      grabbing = true;
      hover = true;
      trail = [{ x: p.x, y: p.y, t: p.event.timeStamp }];
      drag(p);
      stage.classList.add('grabbing');
    },
    move(p) {
      drag(p);
      trail.push({ x: p.x, y: p.y, t: p.event.timeStamp });
      trail = trail.filter((q) => p.event.timeStamp - q.t < 90);
      // 在手心裡搖兩下會喀喀響
      shaken += Math.abs(p.dx) + Math.abs(p.dy);
      if (shaken > 150) {
        shaken = 0;
        voices.rattle(0.7);
      }
    },
    end(p, cancelled) {
      stage.classList.remove('grabbing');
      grabbing = false;
      palm.to = [...L.held];
      if (cancelled) return;
      const a = trail[0];
      const seconds = Math.max((p.event.timeStamp - a.t) / 1000, 0.016);
      const speed = 1 / seconds / L.unit / 9;
      const flick = { x: clamp((p.x - a.x) * speed, -1, 1), up: clamp((a.y - p.y) * speed, 0, 1), z: clamp((a.y - p.y) * speed, -1, 1) };
      if (palm.lift < 1) queuedToss = true;
      else release(flick);
    },
  });
  const drag = (p: { x: number; y: number }) => {
    const w = atDepth(L, p.x, p.y, L.held[2]);
    palm.to = [w[0], Math.max(w[1], 0.42), w[2]];
  };

  // 點臉（不是拖、不是捲動）
  let pressed: { x: number; y: number; t: number } | null = null;
  stage.addEventListener('pointerdown', (event) => {
    pressed = grabbing || onControl(event) ? null : { ...local(event), t: event.timeStamp };
    notice();
  }, { signal });
  stage.addEventListener('pointerup', (event) => {
    const p = local(event);
    if (pressed && Math.hypot(p.x - pressed.x, p.y - pressed.y) < 10 && event.timeStamp - pressed.t < 500) {
      if (demo && phase !== 'air') takeOver();
      poke(p.x, p.y);
    }
    pressed = null;
  }, { signal });
  stage.addEventListener('pointercancel', () => (pressed = null), { signal });

  // ── 寫問題 ──

  let composing = false;
  const typed = () => {
    if (!composing && [...input.value].length > LIMIT) input.value = [...input.value].slice(0, LIMIT).join('');
    const text = [...input.value].slice(0, LIMIT).join('').trimStart();
    if (text !== asked || demo) ask(text);
  };
  const ask = (text: string) => {
    takeOver();
    const fresh = spent || !asked;
    const had = mind.tosses.length;
    if (spent) mind.anew();
    spent = false;
    asked = text;
    needFont(text);
    writeQuestion();
    // 注音還沒組完的字不算，不然每拼一個音都是一題
    if (!composing) mind.turnTo(asked);
    if (had || mind.tosses.length) {
      writeAnswers();
      parts.caption.replaceChildren();
      sealed = mind.blessed >= 3;
    }
    if (!fresh || !text || phase === 'air') return;
    cueQueue = [];
    curtain = 0;
    play(mind.listen());
  };
  input.addEventListener('compositionstart', () => (composing = true), { signal });
  input.addEventListener('compositionend', () => {
    composing = false;
    typed();
  }, { signal });
  input.addEventListener('input', typed, { signal });
  input.addEventListener('focus', () => {
    takeOver();
    spent = mind.tosses.length > 0 && asked !== '';
    writeQuestion();
    offerNew();
  }, { signal });
  // 點下去瀏覽器會改成放游標，而且有時候排在 click 之後才做
  input.addEventListener('click', () => setTimeout(offerNew), { signal });
  input.addEventListener('blur', () => writeQuestion(), { signal });
  input.addEventListener('keydown', (event) => {
    notice();
    if (spent && /^(Arrow|Home|End)/.test(event.key)) {
      spent = false;
      writeQuestion();
    }
    if (event.key !== 'Enter' || event.isComposing || composing) return;
    event.preventDefault();
    if (matchMedia('(pointer: coarse)').matches) input.blur();
    throwNow();
  }, { signal });

  const throwNow = () => {
    takeOver();
    release({ x: rng.range(-0.4, 0.4), up: rng.range(0.1, 0.5), z: 0 });
  };
  parts.toss.addEventListener('click', throwNow, { signal });
  parts.fresh.addEventListener('click', () => {
    takeOver();
    input.value = '';
    spent = true;
    ask('');
    input.focus({ preventScroll: true });
  }, { signal });

  const inSight = () => stage.getBoundingClientRect().bottom > innerHeight * 0.45;
  const keys = createKeys({ toss: ['Space', 'Enter'] }, { press: throwNow });
  const watchScroll = () => (keys.enabled = inSight());
  addEventListener('scroll', watchScroll, { signal, passive: true });
  // 直接打字就是在寫問題
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !inSight() || !/^(Key|Digit)/.test(event.code)) return;
    if ((event.target as Element).closest?.('input, textarea, select, dialog, [contenteditable]')) return;
    input.focus({ preventScroll: true });
  }, { signal });

  // ── 開場 ──

  const opening = Promise.race([needFont('有事請問' + PLACEHOLDER + '聖笑陰'), new Promise((r) => setTimeout(r, 900))]);
  opening.then(() => {
    if (signal.aborted) return;
    writeAnswers(true);
    lamp.goal = 1;
    if (calm) {
      lamp.flame = 1;
      demo = false;
      writeQuestion(true);
    }
    rig.base = mind.base;
    setTimeout(() => rig.rest(900), calm ? 0 : 700);
    play(mind.greet(), 0.5);
    loop.start();
  });

  // 分頁放在背景太久，手機會收回顯示卡記憶體；還回來時整個場景重建
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault(), { signal });
  canvas.addEventListener('webglcontextrestored', () => {
    scene = createScene(canvas) ?? scene;
    fit();
  }, { signal });

  return {
    loop,
    rig,
    /** 驗收用：指定接下來的結果（true 平面朝上） */
    rigged(flats: boolean[]) {
      const queue = [...flats];
      const real = rng;
      rng = { ...real, chance: (p) => (queue.length ? queue.shift()! : real.chance(p)) };
    },
    get mind() {
      return mind;
    },
    get layout() {
      return L;
    },
    /** 第一片筊現在在螢幕哪裡 */
    where: () => project(L, poses[0].p, sway[0], sway[1]),
    ask(text: string) {
      input.value = text;
      typed();
    },
    toss: throwNow,
    perform,
    sleepNow: () => fallAsleep(),
    setHour(hour: number) {
      mind = new Mind({ rng, hour });
      rig.base = mind.base;
      play(mind.greet());
    },
    lamp,
    destroy() {
      abort.abort();
      keys.destroy();
      observer.disconnect();
      loop.destroy();
      scene.destroy();
    },
  };
}
