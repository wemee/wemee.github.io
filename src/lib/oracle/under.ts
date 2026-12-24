/** 下半頁的互動：機率方塊、一千炷香、臉的十三根拉桿。畫面在 OracleUnder.astro。 */
import type { AnyEmotion, FaceParams } from '@/lib/face/emotions';
import { FaceRigController } from '@/lib/face/FaceRigController';
import { computeGeometry } from '@/lib/face/geometry';
import { clamp, damp, reducedMotion } from '@/lib/kit/juice';
import { odds, resultOf, streakOdds, throwsUntilStreak, type Result } from './blocks';
import { RESULTS } from './mind';

const toss = () => resultOf(Math.random() < 0.5, Math.random() < 0.5);

/** 凹到連三個聖筊為止，每一次的結果 */
export function nagUntilThree(next: () => Result = toss): Result[] {
  const all: Result[] = [];
  for (let run = 0; run < 3; ) {
    const r = next();
    all.push(r);
    run = r === 'sheng' ? run + 1 : 0;
  }
  return all;
}

/** 一片筊平面朝上的機率是 p，用白話講聖筊差多少 */
export function leanText(p: number): string {
  if (Math.round(p * 1000) === 500) return '兩片都公正，剛好一半。';
  const lost = (0.5 - odds(p).sheng) * 100;
  const times = (n: number) => (n * 10).toFixed(1).replace('.0', '');
  const way = p > 0.5 ? `十次有 ${times(p)} 次翻平` : `十次有 ${times(1 - p)} 次翻凸`;
  if (lost < 1) return `歪到${way}，聖筊只少了 ${lost.toFixed(2)} 個百分點，根本感覺不出來。`;
  if (lost < 6) return `歪到${way}，聖筊還是將近一半。`;
  return `歪到${way}，才終於有感。這種筊拿起來就不對勁了。`;
}

/** 香爐從第 3 次畫到第 LAST 次，更久的都算在最後一炷 */
const LAST = 50;

const teethPath = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) =>
  `M${x},${y}h${w}v${h}h${-w}Z` + [1, 2, 3, 4, 5].map((i) => `M${x + (w * i) / 6},${y}v${h}`).join('');

/** 每根拉桿管臉上哪裡，拉的時候那裡會亮 */
const REACHES: Record<keyof FaceParams, string[]> = {
  eyeOpenness: ['leftEye', 'rightEye'],
  eyeCurve: ['leftEye', 'rightEye'],
  browInner: ['leftBrow', 'rightBrow'],
  browOuter: ['leftBrow', 'rightBrow'],
  browRaise: ['leftBrow', 'rightBrow'],
  mouthCurve: ['mouth'],
  mouthOpen: ['mouth'],
  gazeX: ['leftPupil', 'rightPupil'],
  gazeY: ['leftPupil', 'rightPupil'],
  asymmetry: ['leftEye', 'rightBrow'],
  grit: ['mouth', 'teeth'],
  tear: ['tear'],
  glow: ['leftEye', 'rightEye'],
};

/** mood：石像現在的表情，小圖跟著它 */
export function mountUnder(mood: () => AnyEmotion) {
  const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
  const calm = reducedMotion();
  const under = $<HTMLElement>('under');

  // ── 燈跟著下來 ──
  const lit = $<HTMLElement>('lit');
  const lamp = { x: 0, y: 0, to: { x: innerWidth * 0.62, y: innerHeight * 0.4 }, frame: 0, last: 0 };
  const moveLamp = (now: number) => {
    const dt = clamp((now - lamp.last) / 1000, 0, 0.05);
    lamp.last = now;
    const r = under.getBoundingClientRect();
    const [x, y] = [lamp.to.x - r.left, lamp.to.y - r.top];
    lamp.x = calm ? x : damp(lamp.x, x, 9, dt);
    lamp.y = calm ? y : damp(lamp.y, y, 9, dt);
    const [left, top] = [Math.round(lamp.x - lit.offsetWidth / 2), Math.round(lamp.y - lit.offsetHeight / 2)];
    lit.style.transform = `translate(${left}px, ${top}px)`;
    lit.style.backgroundPosition = `${-left}px ${-top}px`;
    lamp.frame = Math.abs(lamp.x - x) + Math.abs(lamp.y - y) > 0.5 ? requestAnimationFrame(moveLamp) : 0;
  };
  const wakeLamp = () => {
    if (lamp.frame) return;
    lamp.last = performance.now();
    lamp.frame = requestAnimationFrame(moveLamp);
  };
  addEventListener('pointermove', (event) => {
    lamp.to = { x: event.clientX, y: event.clientY };
    wakeLamp();
  }, { passive: true });
  addEventListener('scroll', wakeLamp, { passive: true });
  wakeLamp();

  // ── 機率方塊：釘子沿著對角線走，因為兩片是同一副筊，歪得一樣 ──
  const board = $<HTMLElement>('board');
  const grip = $<HTMLButtonElement>('grip');
  const shares = [...board.querySelectorAll('[data-share]')];
  let p = 0.5;
  const setLean = (next: number) => {
    p = clamp(next, 0.1, 0.9);
    const o = odds(p);
    board.style.setProperty('--p', String(p * 100));
    [o.xiao, o.sheng / 2, o.sheng / 2, o.yin].forEach((v, i) => (shares[i].textContent = `${(v * 100).toFixed(p === 0.5 ? 0 : 1)}%`));
    $('sheng').textContent = (o.sheng * 100).toFixed(1);
    $('lean').textContent = leanText(p);
    grip.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    grip.setAttribute('aria-valuetext', `平面朝上 ${Math.round(p * 100)}%，聖筊 ${(o.sheng * 100).toFixed(1)}%`);
  };
  let glide = 0;
  const follow = (event: PointerEvent) => {
    cancelAnimationFrame(glide);
    const r = board.getBoundingClientRect();
    const at = ((event.clientX - r.left) / r.width + (event.clientY - r.top) / r.height) / 2;
    setLean(Math.abs(at - 0.5) < 0.008 ? 0.5 : at);
  };
  grip.addEventListener('pointerdown', (event) => grip.setPointerCapture(event.pointerId));
  grip.addEventListener('pointermove', (event) => {
    if (grip.hasPointerCapture(event.pointerId)) follow(event);
  });
  grip.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -0.01, ArrowDown: -0.01, ArrowRight: 0.01, ArrowUp: 0.01, PageDown: -0.1, PageUp: 0.1 }[event.key];
    if (step === undefined && event.key !== 'Home') return;
    event.preventDefault();
    setLean(step === undefined ? 0.5 : Math.round((p + step) * 100) / 100);
  });
  $('fair').addEventListener('click', () => {
    cancelAnimationFrame(glide);
    const from = p;
    const goal = 1 - 0.529;
    const start = performance.now();
    const step = (now: number) => {
      const t = calm ? 1 : clamp((now - start) / 500, 0, 1);
      setLean(from + (goal - from) * t * (2 - t));
      if (t < 1) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  });

  // ── 一千炷香 ──
  const chance = streakOdds(0.5, 3, LAST).slice(2);
  chance[chance.length - 1] += 1 - chance.reduce((a, b) => a + b);
  const tall = Math.max(...chance) * 1.12;
  const counts = chance.map(() => 0);
  const sticks = chance.map((v) => {
    const i = document.createElement('i');
    i.style.setProperty('--t', String(v / tall));
    return i;
  });
  $('sticks').append(...sticks);
  const theory = throwsUntilStreak(0.5, 3);
  const at = (n: number) => `${((n - 3 + 0.5) / chance.length) * 100}%`;
  for (const [n, text, name] of [[3, '3 次', ''], [theory, `平均 ${theory} 次`, 'mean'], [30, '30 次', ''], [LAST, `${LAST} 次以上`, '']] as const) {
    const span = document.createElement('span');
    span.textContent = text;
    span.className = name;
    span.style.left = n === 3 ? '0' : n === LAST ? '100%' : at(n);
    $('scale').append(span);
  }

  const marks = $<HTMLElement>('marks');
  const told = $<HTMLElement>('told');
  let rounds = 0;
  let total = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  /** 插幾炷香。只有幾輪的時候，一炷也要看得到 */
  const burn = (runs: number[]) => {
    for (const n of runs) counts[Math.min(n, LAST) - 3]++;
    rounds += runs.length;
    total += runs.reduce((a, b) => a + b);
    sticks.forEach((s, i) => {
      s.style.setProperty('--h', String(Math.min(rounds < 40 ? counts[i] * 0.22 : counts[i] / rounds / tall, 1.05)));
      s.classList.toggle('now', runs.length === 1 && i === Math.min(runs[0], LAST) - 3);
    });
  };
  const soFar = () => (rounds > 1 ? `總共 ${rounds.toLocaleString('zh-TW')} 輪，平均 ${(total / rounds).toFixed(rounds < 100 ? 1 : 2)} 次。` : '') + `算出來應該是 ${theory} 次。`;
  $('one').addEventListener('click', () => {
    clearInterval(timer);
    const run = nagUntilThree();
    const show = (n: number) => {
      const s = document.createElement('span');
      s.className = run[n] + (n >= run.length - 3 ? ' hit' : '');
      s.textContent = RESULTS[run[n]].mark;
      marks.append(s);
    };
    marks.replaceChildren();
    told.textContent = '';
    let n = 0;
    const finish = () => {
      clearInterval(timer);
      burn([run.length]);
      told.textContent = (run.length === 3 ? '三次就中，別太得意。' : `第 ${run.length} 次才連三個。`) + soFar();
    };
    if (calm) {
      run.forEach((_, i) => show(i));
      finish();
      return;
    }
    // 不管多長，三秒內演完
    timer = setInterval(() => {
      show(n++);
      if (n === run.length) finish();
    }, Math.min(110, 3000 / run.length));
  });
  $('many').addEventListener('click', () => {
    clearInterval(timer);
    marks.replaceChildren();
    const runs = Array.from({ length: 1000 }, () => nagUntilThree().length);
    burn(runs);
    told.textContent = `這一千輪裡，最慘的一次凹了 ${Math.max(...runs)} 次。${soFar()}`;
  });

  // ── 你自己擲的 ──
  const tally: Record<Result, number> = { sheng: 0, xiao: 0, yin: 0 };

  // ── 骨架：同一套引擎，表情跟著石像，眼睛看滑鼠，也可以戳 ──
  const bones = $<SVGSVGElement>('bones');
  const parts = Object.fromEntries([...bones.querySelectorAll('[data-bone]')].map((e) => [e.getAttribute('data-bone')!, e]));
  const sockets = [...bones.querySelectorAll<SVGPathElement>('[data-socket]')];
  const dials = [...document.querySelectorAll<HTMLInputElement>('[data-dial]')].map((input) => ({ key: input.dataset.dial as keyof FaceParams, input, pull: 0, held: false, letGo: 0 }));
  const rig = new FaceRigController({ reducedMotion: calm });
  let last = 0;
  let frame = 0;
  const draw = (now: number) => {
    const dt = Math.min(now - last, 100);
    last = now;
    rig.base = mood();
    const f = { ...rig.tick(dt) };
    for (const d of dials) {
      // 拉著的時候聽你的，放手半秒內彈回去
      const weight = d.held ? 1 : clamp(1 - (now - d.letGo) / (calm ? 1 : 500), 0, 1) ** 2;
      if (weight) f[d.key] += (d.pull - f[d.key]) * weight;
      if (!d.held) d.input.value = String(f[d.key]);
    }
    const g = computeGeometry(f);
    for (const name of ['leftEye', 'rightEye', 'leftBrow', 'rightBrow', 'mouth'] as const) parts[name].setAttribute('d', g[name]);
    for (const socket of sockets) socket.setAttribute('d', g[socket.dataset.socket as 'leftEye' | 'rightEye']);
    parts.teeth.setAttribute('d', g.teeth ? teethPath(g.teeth) : '');
    parts.teeth.setAttribute('opacity', String(g.teethOpacity));
    parts.tear.setAttribute('d', g.tear.d);
    parts.tear.setAttribute('opacity', String(g.tear.opacity));
    // 眼神和石像同一套：越亮光暈越大，咬牙就燒紅
    const hot = clamp((f.grit - 0.1) * 1.6, 0, 1);
    bones.style.color = `color-mix(in srgb, #ff5a2e ${Math.round(hot * 100)}%, #5be0c8)`;
    for (const side of ['left', 'right'] as const) {
      const { cx, cy, r } = g[`${side}Pupil`];
      const put = (name: string, values: Record<string, number>) => Object.entries({ cx, cy, ...values }).forEach(([k, v]) => parts[name].setAttribute(k, String(v)));
      put(`${side}Pupil`, { r, opacity: g.pupilOpacity * (0.4 + g.glow * 0.6) });
      put(`${side}Halo`, { r: 14 + g.glow * 34, opacity: g.pupilOpacity * g.glow });
    }
    frame = requestAnimationFrame(draw);
  };
  new IntersectionObserver((entries) => {
    cancelAnimationFrame(frame);
    if (entries[entries.length - 1].isIntersecting) frame = requestAnimationFrame(draw);
  }).observe($('bones-title').closest('section')!);
  for (const d of dials) {
    const mark = (on: boolean) => REACHES[d.key].forEach((name) => parts[name].classList.toggle('now', on));
    const release = () => {
      if (d.held) d.letGo = performance.now();
      d.held = false;
      mark(false);
    };
    d.input.addEventListener('input', () => {
      d.held = true;
      mark(true);
      d.pull = Number(d.input.value);
    });
    for (const name of ['change', 'blur', 'pointercancel'] as const) d.input.addEventListener(name, release);
    // 用鍵盤撥的，離開那一格才彈回去
    d.input.addEventListener('change', () => {
      if (!d.input.matches(':focus-visible')) return;
      d.held = true;
      mark(true);
    });
  }
  addEventListener('pointermove', (event) => {
    const r = bones.getBoundingClientRect();
    rig.look(((event.clientX - r.left) / r.width - 0.5) * 1.6, ((event.clientY - r.top) / r.height - 0.42) * 1.6);
  }, { passive: true });
  bones.addEventListener('pointerdown', () => rig.poke());

  return {
    count(result: Result) {
      tally[result]++;
      const n = tally.sheng + tally.xiao + tally.yin;
      const yours = $<HTMLElement>('yours');
      yours.hidden = false;
      yours.textContent = `你剛才在上面擲了 ${n} 次：聖 ${tally.sheng}、笑 ${tally.xiao}、陰 ${tally.yin}。`;
    },
  };
}
