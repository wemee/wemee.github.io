/**
 * 街機廳：走道、鏡頭、螢幕、進出遊戲。
 *
 * 畫面分兩層：three.js 畫店，HTML 畫字幕、投幣鈕、平面圖。
 * 平面圖上的 <a> 就是真的連結，Tab 走到哪、鏡頭就走到哪；沒有 WebGL 時整個 3D 不載，頁面照樣能用。
 */
import { Mesh, PerspectiveCamera, Raycaster, ShaderMaterial, Texture, TextureLoader, Vector2, Vector3, VideoTexture, WebGLRenderer } from 'three';
import { clamp, createLoop, damp, debug, lerp, mountMuteButton, reducedMotion, sound } from '@/lib/kit';
import { build, FONT } from './cabinets';
import { spread } from './layout';
import type { Machine } from './machines';
import { LAMPS, LIGHTING, letters, paint, room, type Model } from './parts';
import { recordOf } from './records';
import { createRoam } from './roam';
import { buildRoom } from './room';
import { createTune, fx } from './tune';

const LAST = 'wemee:hall:last';
/** 沒人站在前面時，螢幕留多少亮度 */
const REST = 0.42;

const SCREEN = /* glsl */ `
  uniform sampler2D uPic; uniform vec2 uFit; uniform float uOn, uRest, uRound, uAspect, uClock;
  varying vec2 vUv; varying vec3 vX; ${LIGHTING}
  void main() {
    vec2 p = vUv * 2. - 1.;
    vec2 q = p * (1. + .035 * dot(p.yx, p.yx) * (1. - uRound));
    float edge = uRound > .5 ? length(p) : max(abs(q.x), abs(q.y));
    vec2 corner = max(abs(q) * vec2(uAspect, 1.) - vec2(uAspect, 1.) + .1, 0.);
    float cut = uRound > .5 ? smoothstep(1., .985, edge) : smoothstep(.105, .085, length(corner));
    if (uRound > .5 && edge > 1.) discard;
    vec2 uv = (q * uFit) * .5 + .5;
    vec3 pic = pow(texture2D(uPic, uv).rgb, vec3(2.2));

    /* 映像管醒來：先是一條橫線，再往上下撐開 */
    float line = clamp(uOn / .28, 0., 1.), open = clamp((uOn - .28) / .5, 0., 1.);
    float band = mix(.006, 1.05, open * open * (3. - 2. * open));
    float inside = smoothstep(band, band - .05 * open - .004, abs(q.y)) * smoothstep(line + .01, line - .02, abs(q.x));
    vec3 awake = pic * 1.32 + (1. - open) * vec3(1.6, 1.9, 2.1);
    vec3 asleep = mix(vec3(dot(pic, vec3(.3, .6, .1))), pic, .8) * uRest;
    /* 剛開始醒的那一瞬間先全黑 */
    vec3 c = uOn <= 0. ? asleep : mix(vec3(0), awake, inside);

    float rows = 150.; float fade = smoothstep(1.1, .35, fwidth(vUv.y) * rows);
    c *= 1. - .16 * fade * (.5 + .5 * sin(vUv.y * rows * 6.2832));
    c *= 1. - .035 * sin(uClock * 60. + vUv.y * 4.);
    c *= mix(.62, 1., smoothstep(1.25, .35, length(p * vec2(.85, .9))));
    /* 玻璃上的一點反光 */
    vec3 v = normalize(cameraPosition - vX);
    c += vec3(.55, .62, .7) * (.006 + .03 * uTube) * smoothstep(.1, .9, vUv.y + v.x * .6) * smoothstep(1.3, .5, vUv.y + v.x * .6);
    c = c * cut + haze(vX) * .5;
    gl_FragColor = vec4(ink(clamp(c, 0., 1.)), 1.);
  }`;
const SCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv; varying vec3 vX;
  void main() { vUv = uv; vec4 x = modelMatrix * vec4(position, 1.); vX = x.xyz; gl_Position = projectionMatrix * viewMatrix * x; }`;

interface Unit {
  spec: Machine;
  x: number;
  model: Model;
  mat: ShaderMaterial;
  still: Texture;
  /** 螢幕目前的平均色（線性），就是這盞燈的顏色 */
  tone: Vector3;
  /** 0 睡著 1 醒著 */
  on: number;
  /** 開店時輪到它亮的時間 */
  boot: number;
  awake: boolean;
  video?: HTMLVideoElement;
  film?: Texture;
  sampled: number;
}

export async function mountHall(root: HTMLElement, machines: Machine[]): Promise<void> {
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const box = $('[data-view]');
  const calm = reducedMotion();
  const links = [...root.querySelectorAll<HTMLAnchorElement>('[data-map] a')];

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    root.dataset.flat = '';
    return;
  }
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  renderer.setClearColor(0x05060a);

  // 招牌的字畫進貼圖之後就改不了，所以先等字體；太慢就用系統字，不讓人對著靜止畫面等
  const text = machines.map((m) => m.title).join('');
  const faces = [...new Set(machines.map((m) => FONT[m.font as keyof typeof FONT]))];
  await Promise.race([
    Promise.all([...faces, FONT.round, FONT.hand].map((f) => document.fonts.load(`900 40px ${f}`, `${text}挫屎勇電動間`).catch(() => []))),
    new Promise((ok) => setTimeout(ok, 2500)),
  ]);

  const { at, from, to, gaps } = spread(machines);
  const always = { value: 1 };
  const hall = buildRoom(from, to, gaps, always);
  const loader = new TextureLoader();
  const blank = new Texture();

  /** 店開好了沒。靜止版靠它決定圖載好時要不要重畫一次 */
  let open = false;
  const units: Unit[] = [];
  for (const [i, spec] of machines.entries()) {
    const model = build(spec.shape, { title: spec.title, color: spec.color });
    model.group.position.x = at[i];
    const { mesh, w, h, round } = model.screen;
    const mat = new ShaderMaterial({
      vertexShader: SCREEN_VERTEX, fragmentShader: SCREEN, defines: { LAMPS },
      uniforms: {
        ...room, uPic: { value: blank }, uFit: { value: new Vector2(1, 1) }, uOn: { value: 0 }, uRest: { value: 0 },
        uRound: { value: round ? 1 : 0 }, uAspect: { value: w / h }, uClock: room.uTime,
      },
    });
    (mesh as Mesh).material = mat;
    hall.scene.add(model.group);
    const unit: Unit = { spec, x: at[i], model, mat, still: blank, tone: new Vector3(0.3, 0.3, 0.3), on: 0, boot: 0.35 + i * 0.13, awake: false, sampled: 0 };
    units.push(unit);
    const show = (picture: Texture, pw: number, ph: number) => {
      unit.still = picture;
      if (!unit.film) mat.uniforms.uPic.value = picture;
      cover(mat, w / h, pw / ph);
    };
    if (spec.poster) {
      loader.load(spec.poster, (t) => {
        t.anisotropy = 4;
        show(t, t.image.width, t.image.height);
        average(t.image, unit.tone);
        if (calm && open) redraw();
      });
    } else {
      const paper = noPicture();
      show(paper, 640, 400);
      unit.tone.set(0.4, 0.38, 0.3);
    }
    // 每蓋兩台讓瀏覽器喘口氣，手機才不會卡住整頁
    if (i % 2) await new Promise((ok) => setTimeout(ok));
  }

  const camera = new PerspectiveCamera(36, 1, 0.05, 60);
  let size = { w: 1, h: 1 };
  /** 站位：直的手機貼近一點看一台，橫的退後一點看一排 */
  let shot = { fov: 36, back: [6, 4.8], eye: [1.4, 1.5], aim: [1, 1.1], side: 0, turn: 0 };
  let ratio = Math.min(devicePixelRatio, 2);

  const measure = () => {
    const r = box.getBoundingClientRect();
    size = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    const aspect = size.w / size.h;
    const wide = clamp((aspect - 0.62) / 0.9, 0, 1);
    // back／eye／aim 都是 [剛走到, 站定之後慢慢推近]
    shot = {
      fov: lerp(42, 36, wide),
      back: [lerp(5.6, 6.1, wide), lerp(4.85, 4.7, wide)],
      eye: [lerp(1.35, 1.3, wide), lerp(1.45, 1.42, wide)],
      aim: [lerp(0.72, 0.84, wide), lerp(0.88, 1, wide)],
      side: lerp(-0.25, -1.05, wide),
      turn: lerp(0.02, 0.5, wide),
    };
    camera.aspect = aspect;
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.w, size.h, false);
    hall.resize(size.w * ratio * 0.5, size.h * ratio * 0.5);
  };

  /* ================= 走路 ================= */

  let here = Math.max(0, machines.findIndex((m) => m.id === recall()));
  const cameBack = recall() !== '';
  /** 鏡頭站的位置（公尺），邏輯步前後兩個值給插值用 */
  let foot = units[here].x, footBefore = foot, speed = 0;
  /** 進門：1 站在門口往裡看 → 0 站到機台前 */
  let entry = calm || cameBack ? 0 : 1;
  /** 衝進螢幕：0 站著 → 1 整個畫面都是螢幕 */
  let dive = cameBack && !calm ? 1 : 0;
  let diving = cameBack && !calm ? -1 : 0;
  /** 站定之後往螢幕靠過去 0–1 */
  let lean = 0;
  let clock = 0;
  const roam = createRoam(cameBack);
  /** 滑鼠在哪。手指不算：點完就不在那裡了 */
  let mouse: { x: number; y: number } | null = null;
  let lights = { on: false, since: -9 };
  let drag: { x: number; foot: number; v: number; moved: boolean; hit: number; front: number } | null = null;
  let spin: { from: number; to: number; t: number; time: number; ticks: number } | null = null;
  let leaving = '';

  const nearest = (x: number) => units.reduce((best, u, i) => (Math.abs(u.x - x) < Math.abs(units[best].x - x) ? i : best), 0);
  const wake = () => {
    const first = !roam.touched;
    roam.wake();
    if (first) {
      root.dataset.touched = '';
      // 有人急著往裡面走，就不要一台一台慢慢開
      for (const u of units) u.boot = Math.min(u.boot, clock + 0.15);
    }
  };

  /**
   * 有人伸手了（按下去、按鍵盤）：從這一刻起機台不會自己換。
   * 要是它零點幾秒前才剛自己換掉，先退回去——那個人按的是換之前看到的那台。
   */
  function settle(): void {
    const i = roam.meant(here);
    wake();
    if (i !== here) go(i);
  }

  /** 有人正要決定：滑鼠停在字幕或按鈕上，或鍵盤焦點在店裡 */
  const zones = ['.caption', '.go', '.wall', '.plan'].map((q) => $(q));
  function deciding(): boolean {
    const m = mouse;
    const over = m && zones.some((z) => {
      const r = z.getBoundingClientRect();
      return m.x > r.left - 12 && m.x < r.right + 12 && m.y > r.top - 12 && m.y < r.bottom + 12;
    });
    return !!over || !!root.querySelector(':focus-visible');
  }

  function go(i: number, byHand = true): void {
    const next = clamp(i, 0, units.length - 1);
    if (byHand) wake();
    if (spin || leaving) return;
    if (!byHand) roam.slipped(here);
    // 自己在逛的時候不要一直唸
    $('[data-caption]').setAttribute('aria-live', byHand ? 'polite' : 'off');
    if (next !== here) {
      here = next;
      caption();
    }
    entry = byHand ? Math.min(entry, 0.35) : entry;
    if (calm) {
      foot = footBefore = units[here].x;
      stand();
      redraw();
    }
  }

  /** 不用走、不用開機：直接站好，這台亮著 */
  function stand(): void {
    lean = 1;
    units.forEach((u, i) => { u.boot = -9; u.awake = i === here; u.on = u.awake ? 1 : 0; });
  }

  /** 隨便一台：一路滑過去，越來越慢，停在哪台就是哪台 */
  function lucky(): void {
    wake();
    if (spin || leaving) return;
    let pick = here;
    while (Math.abs(pick - here) < 3 || units[pick].spec.tool) pick = Math.floor(Math.random() * units.length);
    if (calm) return go(pick);
    entry = 0;
    spin = { from: foot, to: units[pick].x, t: 0, time: 1.5 + Math.abs(units[pick].x - foot) * 0.055, ticks: here };
    root.dataset.spin = '';
  }

  /** 投幣，鏡頭衝進螢幕，換頁 */
  function enter(i: number, href = units[i].spec.href): void {
    if (leaving || spin) return;
    wake();
    here = i;
    remember(units[i].spec.id);
    if (calm) return location.assign(href);
    leaving = href;
    root.dataset.leaving = '';
    // 鏡頭衝進去的這一秒多，先把下一頁抓好
    document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', href }));
    root.style.setProperty('--tone', css(units[i].tone));
    fx.coin();
    setTimeout(() => {
      fx.dive();
      diving = 1;
    }, 260);
    // 分頁被切走時迴圈會停，換頁不能靠它
    setTimeout(() => location.assign(href), 1330);
  }

  /* ================= 每一步 ================= */

  function update(dt: number): void {
    clock += dt;
    footBefore = foot;
    if (diving) {
      dive = clamp(dive + (diving * dt) / (diving > 0 ? 0.95 : 1.1), 0, 1);
      if (diving < 0 && dive === 0) diving = 0;
    }
    if (entry > 0 && clock > 0.5) entry = Math.max(0, entry - dt / 3);
    if (spin) {
      spin.t = Math.min(1, spin.t + dt / spin.time);
      const e = 1 - (1 - spin.t) ** 3;
      // 過頭一點點再彈回來
      foot = lerp(spin.from, spin.to, e) + Math.sign(spin.to - spin.from) * 0.22 * Math.sin(spin.t * Math.PI) ** 2 * spin.t;
      const now = nearest(foot);
      if (now !== spin.ticks) {
        spin.ticks = now;
        fx.pass(1 - spin.t);
      }
      here = now;
      if (spin.t === 1) {
        spin = null;
        delete root.dataset.spin;
        root.dataset.picked = '';
        setTimeout(() => delete root.dataset.picked, 900);
      }
      caption();
    } else if (!drag) {
      const goal = units[here].x;
      const w = 5.2;
      const stiff = dt * w * w;
      speed = (speed + stiff * (goal - foot)) / (1 + 2 * dt * w + dt * stiff);
      foot += speed * dt;
    }
    lean = damp(lean, units[here].on === 1 && !drag ? 1 : 0, units[here].on === 1 ? 0.7 : 3.2, dt);
    for (const [i, u] of units.entries()) {
      const near = Math.abs(u.x - foot);
      const lit = i === here && near < 0.75 && !spin && entry < 0.55 && clock > u.boot;
      if (lit && !u.awake) {
        u.awake = true;
        if (roam.touched) fx.wake(0);
      }
      if (!lit && near > 1.05) u.awake = false;
      u.on = u.awake ? Math.min(1, u.on + dt / 0.55) : Math.max(0, u.on - dt / 0.35);
      if (!u.awake && u.on < 0.75) u.on = 0;
    }
    // 走到第一台前面才開始算時間
    if (!calm && !leaving && !diving && entry === 0 && roam.tick(dt, () => !!drag || deciding() || !!document.querySelector('dialog[open]'))) go((here + 1) % units.length, false);
  }

  const eye = new Vector3(), aim = new Vector3(), tmp = new Vector3(), tmp2 = new Vector3();

  /** 鏡頭擺哪：站位、進門、衝進螢幕三段混起來 */
  function frame(x: number): void {
    const u = units[here];
    // 門口往裡看是一整排，走到最裡面就回頭看一整排
    const depth = clamp((x - at[0]) / (at[at.length - 1] - at[0]), 0, 1);
    const flip = lerp(1, -1, ramp(depth, 0.62, 0.95));
    const [back, high, target] = [shot.back, shot.eye, shot.aim].map(([a, b]) => lerp(a, b, lean));
    eye.set(x + shot.side * flip, high, back);
    aim.set(x + shot.turn * flip, target, 0);
    if (entry > 0) {
      const e = smooth(entry);
      tmp.set(from + 1.15, 1.46, 2.75);
      tmp2.set(from + 6.6, 1.1, 0.7);
      eye.lerp(tmp, e);
      aim.lerp(tmp2, e);
    }
    let fov = shot.fov;
    if (dive > 0) {
      const e = dive ** 2.2;
      const s = u.model.screen;
      const c = tmp.copy(s.center).add(u.model.group.position);
      // 停在螢幕剛好蓋滿畫面的距離
      const half = Math.tan((fov * Math.PI) / 360);
      const far = Math.min(s.h / 2 / half, s.w / 2 / (half * camera.aspect)) * 0.86;
      tmp2.copy(s.normal).multiplyScalar(far).add(c);
      eye.lerp(tmp2, e);
      aim.lerp(c, Math.min(1, e * 1.6));
    }
    // 站著也有一點呼吸
    if (!calm) {
      eye.x += Math.sin(clock * 0.41) * 0.022 * (1 - dive);
      eye.y += Math.sin(clock * 0.57) * 0.012 * (1 - dive);
    }
    camera.fov = fov;
    camera.position.copy(eye);
    camera.lookAt(aim);
    camera.updateProjectionMatrix();
  }

  const order: { u: Unit; d: number }[] = units.map((u) => ({ u, d: 0 }));

  function light(x: number, t: number): void {
    for (const u of units) {
      // 進門：本來微亮（和門口那張圖接得起來），輪到它就閃一下變亮
      const age = calm ? 9 : t - u.boot;
      const start = age < 0 ? 0.62 : age < 0.08 ? 0.05 : age < 0.15 ? 1.7 : age < 0.21 ? 0.3 : 1 + 0.9 * Math.exp(-(age - 0.21) * 2.6);
      const doze = 0.9 + 0.1 * Math.sin(t * 0.9 + u.x * 2);
      // 剛進門時整排都亮一點，才看得到裡面有多長
      const rest = REST * start * doze * (1 + smooth(entry) * 0.8 + (spin ? 0.9 : 0));
      u.mat.uniforms.uRest.value = rest;
      u.mat.uniforms.uOn.value = u.on;
      u.model.power.value = lerp((0.3 + entry * 0.35) * start * doze, 1, u.on);
    }
    for (const o of order) o.d = Math.abs(o.u.x - x);
    order.sort((a, b) => a.d - b.d);
    for (let i = 0; i < LAMPS; i++) {
      const { u, d } = order[i] ?? order[0];
      const s = u.model.screen;
      room.uLp.value[i].copy(s.center).add(u.model.group.position).addScaledVector(s.normal, 0.06);
      room.uLn.value[i].copy(s.normal);
      const edge = order[LAMPS]?.d ?? 99;
      const fade = order[i] ? 1 - ramp(d, edge * 0.82, edge) : 0;
      const flash = u.on > 0 && u.on < 1 ? 0.6 + u.on * 0.6 : u.on;
      const power = lerp(0.9 * (u.mat.uniforms.uRest.value / REST), 4.2, flash) * Math.sqrt(s.w * s.h) * fade;
      room.uLc.value[i].copy(u.tone).multiplyScalar(power);
    }
    room.uSpot.value.x = units[here].x;
    // 衝過去的時候一盞一盞閃過
    room.uSpotOn.value = spin ? 0.7 : units[here].on ** 2;
    // 總電源：啟動器閃三次才亮
    const since = t - lights.since;
    const steps = [0, 0.12, 0.7, 0.2, 0.34, 0.9, 0.42, 0.62, 0.15, 0.7];
    let level = 1;
    if (!calm) for (let i = 0; i < steps.length - 1; i += 1) if (since < steps[i]) { level = i % 2 ? 0.55 : 0.04; break; }
    room.uTube.value = lights.on ? level : calm ? 0 : Math.max(0, 0.25 - since) * 2;
  }

  /** 走近的那台（和兩旁）才放短片；走遠就把影片收掉 */
  function films(): void {
    const paused = !!spin;
    for (const [i, u] of units.entries()) {
      const near = Math.abs(i - here);
      if (calm || !u.spec.video) continue;
      if (near <= 1 && !u.video && !paused && entry < 0.6) {
        const v = document.createElement('video');
        v.muted = v.loop = v.playsInline = true;
        v.preload = 'auto';
        v.src = u.spec.video;
        const film = new VideoTexture(v);
        u.video = v;
        v.addEventListener('loadeddata', () => { u.film = film; }, { once: true });
        v.play().catch(() => {});
      }
      if (near > 3 && u.video) {
        u.video.pause();
        u.video.removeAttribute('src');
        u.video.load();
        u.mat.uniforms.uPic.value = u.still;
        u.film?.dispose();
        u.film = u.video = undefined;
      }
      if (u.video) {
        // 只有正前面那台真的在跑，旁邊的停在最後看到的那格
        const run = near === 0 && u.on > 0;
        if (run && u.video.paused) u.video.play().catch(() => {});
        if (!run && !u.video.paused && u.film) u.video.pause();
        if (u.film) u.mat.uniforms.uPic.value = u.film;
        if (run && clock - u.sampled > 0.09 && u.video.readyState >= 2) {
          u.sampled = clock;
          average(u.video, tmp);
          u.tone.lerp(tmp, 0.45);
        }
      }
    }
  }

  function draw(alpha = 1): void {
    const x = lerp(footBefore, foot, alpha);
    hall.tick(clock);
    light(x, clock);
    films();
    frame(x);
    hall.draw(renderer, camera);
    pointer(x);
  }
  const redraw = () => { footBefore = foot; draw(); };

  /* ================= 字幕、平面圖 ================= */

  const title = $('[data-title]'), blurb = $('[data-blurb]'), meta = $('[data-meta]'), play = $<HTMLAnchorElement>('[data-play]'), you = $('[data-you]');
  let shown = -1;

  function caption(): void {
    if (shown === here) return;
    shown = here;
    const { spec } = units[here];
    root.style.setProperty('--c', spec.color);
    title.textContent = spec.title;
    title.dataset.font = spec.font;
    title.style.setProperty('--n', String([...spec.title].length));
    blurb.textContent = spec.blurb;
    const record = recordOf(spec.id, localStorage);
    meta.replaceChildren(...[spec.time, record].filter(Boolean).map((t, i) => Object.assign(document.createElement(i ? 'b' : 'span'), { textContent: t })));
    play.href = spec.href;
    play.setAttribute('aria-label', `投幣，玩${spec.title}`);
    links.forEach((a, i) => (i === here ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    const cap = $('[data-caption]');
    cap.classList.remove('in');
    void cap.offsetWidth;
    cap.classList.add('in');
  }

  const span = to - from;
  function pointer(x: number): void {
    you.style.left = `${(((x - from) / span) * 100).toFixed(2)}%`;
  }

  /* ================= 操作 ================= */

  const ray = new Raycaster();
  const hit = (e: { clientX: number; clientY: number }): number => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    // 用外框判斷就好，不必打中每個三角形
    let best = -1, near = 99;
    units.forEach((u, i) => {
      const half = u.spec.width / 2;
      const o = ray.ray.origin, d = ray.ray.direction;
      const t = (0.2 - o.z) / d.z;
      if (t < 0 || t > near) return;
      const px = o.x + d.x * t, py = o.y + d.y * t;
      if (Math.abs(px - u.x) < half && py > -0.1 && py < 2.5) { best = i; near = t; }
    });
    return best;
  };
  const metersPerPixel = () => (2 * Math.tan((shot.fov * Math.PI) / 360) * shot.back[0]) / size.h;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button || leaving) return;
    // 按下去那一刻指到誰就是誰，放開時鏡頭可能已經走掉了。這裡還不能算操作：手機捲頁面也是從按下去開始
    drag = { x: e.clientX, foot, v: 0, moved: false, hit: hit(e), front: roam.meant(here) };
  });
  addEventListener('pointermove', (e) => {
    if (!drag || spin) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 7) return;
      drag.moved = true;
      drag.x = e.clientX;
      drag.foot = foot;
      canvas.setPointerCapture(e.pointerId);
      root.dataset.drag = '';
      wake();
      entry = Math.min(entry, 0.2);
      return;
    }
    const next = clamp(drag.foot - dx * metersPerPixel() * 1.25, at[0] - 0.5, at[at.length - 1] + 0.5);
    drag.v = lerp(drag.v, next - foot, 0.5);
    foot = next;
    const n = nearest(foot);
    if (n !== here) { here = n; caption(); }
  });
  const drop = (e: PointerEvent) => {
    if (!drag) return;
    const { moved, v, hit: i, front } = drag;
    const cancelled = e.type === 'pointercancel';
    drag = null;
    delete root.dataset.drag;
    if (moved) {
      speed = v * 60;
      const flick = Math.abs(v) > 0.018 ? Math.sign(v) : 0;
      const lands = nearest(foot + v * 14);
      // 輕輕一撥至少走一台
      const start = here;
      go(lands === start && flick && Math.sign(units[start].x - foot) !== flick ? start + flick : lands);
      return;
    }
    if (cancelled || e.target !== canvas) return;
    if (i < 0) return wake();
    if (i === front && entry < 0.3) enter(i);
    else go(i);
  };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !drag) canvas.style.cursor = hit(e) >= 0 ? 'pointer' : 'grab';
  });

  // 觸控板左右滑；直的滾動留給頁面
  let push = 0, lastPush = 0;
  box.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (e.timeStamp - lastPush > 220) push = 0;
    lastPush = e.timeStamp;
    push += e.deltaX;
    if (Math.abs(push) > 90) { go(here + Math.sign(push)); push = 0; }
  }, { passive: false });

  addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input, textarea, select, dialog, [contenteditable]')) return;
    // 往下看檢查表的時候，左右鍵不要偷偷動上面
    if (root.getBoundingClientRect().bottom < innerHeight * 0.35) return;
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step) {
      e.preventDefault();
      settle();
      go(here + step);
      if (t.closest('[data-map]')) links[here].focus({ preventScroll: true });
    } else if (e.key === 'Enter' && (t === document.body || t === root)) { settle(); enter(here); }
    else if (e.key === 'Home' && t.closest('[data-map]')) { e.preventDefault(); links[0].focus({ preventScroll: true }); }
    else if (e.key === 'End' && t.closest('[data-map]')) { e.preventDefault(); links.at(-1)!.focus({ preventScroll: true }); }
  });

  const plainClick = (e: MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button);
  links.forEach((a, i) => {
    a.addEventListener('focus', () => a.matches(':focus-visible') && go(i));
    a.addEventListener('click', (e) => {
      if (!plainClick(e)) return;
      e.preventDefault();
      // 手指或滑鼠在平面圖上只會走路（下面那段處理）；鍵盤 Enter 或報讀軟體的點擊是直接進去
      if (!e.detail) enter(i);
    });
  });
  // 平面圖可以按著拖：一格只有十幾 px，用點的手指點不準
  const plan = $('[data-map]');
  const walkTo = (e: PointerEvent) => {
    const r = plan.getBoundingClientRect();
    go(nearest(from + clamp((e.clientX - r.left) / r.width, 0, 1) * span));
  };
  plan.addEventListener('pointerdown', (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    walkTo(e);
    plan.setPointerCapture(e.pointerId);
  });
  plan.addEventListener('pointermove', (e) => plan.hasPointerCapture(e.pointerId) && walkTo(e));
  plan.addEventListener('dragstart', (e) => e.preventDefault());
  // 投幣和左右鈕以按下去那一刻為準；網址也一起退回去，中鍵、⌘ 點、長按開新分頁才不會跑掉
  $('.go').addEventListener('pointerdown', settle, true);
  // 滑鼠還在動就是有人在看。pointerover 是給滑鼠沒動、東西自己移到它底下的時候
  for (const type of ['pointermove', 'pointerover'] as const) {
    root.addEventListener(type, (e) => {
      if (e.pointerType !== 'mouse') return;
      if (mouse && mouse.x === e.clientX && mouse.y === e.clientY) return;
      mouse = { x: e.clientX, y: e.clientY };
      roam.stir();
    });
  }
  root.addEventListener('pointerleave', () => { mouse = null; });
  // 按下的那顆亮一下。不用 :active：觸控要等一下才算，快快點一下會整個跳過
  for (const b of root.querySelectorAll<HTMLElement>('.go > *, .wall > *')) {
    b.addEventListener('pointerdown', () => { b.dataset.press = ''; });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(type, () => setTimeout(() => delete b.dataset.press, 90));
  }
  play.addEventListener('click', (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    enter(here);
  });
  $('[data-prev]').addEventListener('click', () => go(here - 1));
  $('[data-next]').addEventListener('click', () => go(here + 1));
  $('[data-lucky]').addEventListener('click', lucky);
  const setLights = (on: boolean, since = clock) => {
    lights = { on, since };
    root.toggleAttribute('data-lit', on);
    $('[data-lights-word]').textContent = on ? '關燈' : '開燈';
  };
  $('[data-lights]').addEventListener('click', () => {
    wake();
    root.dataset.lamp = '';
    setLights(!lights.on);
    fx.breaker();
    if (lights.on) for (const s of [80, 300, 560]) setTimeout(fx.strike, s);
    if (calm) redraw();
  });
  mountMuteButton($<HTMLButtonElement>('[data-mute]'));
  $('[data-mute]').addEventListener('click', wake);

  /* ================= 聲音 ================= */

  const tune = createTune(() => {
    if (!roam.touched || spin || leaving) return [];
    return units.flatMap((u) => {
      const d = (u.x - foot) / 1.5;
      const gain = Math.exp(-d * d * 0.62) * (u.on > 0 ? 1 : 0.42);
      return gain > 0.035 ? [{ part: u.spec.part, gain, pan: d * 0.42 }] : [];
    });
  });

  /* ================= 開店 ================= */

  let slow = 0, frames = 0;
  const loop = createLoop({
    element: box,
    update,
    render(alpha, dt) {
      draw(alpha);
      // 跟不上就降解析度，不要讓走路卡
      if (dt > 0) { frames++; if (dt > 0.026) slow++; }
      if (frames >= 60) {
        if (slow > 34 && ratio > 1) { ratio = Math.max(1, ratio - 0.35); measure(); }
        frames = slow = 0;
      }
    },
    onVisible(visible) {
      if (visible) tune.start();
      else tune.stop();
      if (!visible) for (const u of units) u.video?.pause();
    },
  });

  if (cameBack) {
    root.dataset.back = '';
    stand();
  }
  measure();
  new ResizeObserver(() => { measure(); if (calm) redraw(); else loop.step(0); }).observe(box);
  caption();
  box.append(canvas);
  open = true;
  if (calm) {
    // 靜止版：沒有迴圈，走到哪台就畫一次
    clock = 9;
    stand();
    redraw();
  } else {
    loop.start();
    tune.start();
  }
  requestAnimationFrame(() => (root.dataset.ready = ''));

  // 從遊戲按上一頁回來：頁面可能是整個凍住再解凍的
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    leaving = '';
    mouse = null;
    delete root.dataset.leaving;
    shown = -1;
    caption();
    stand();
    if (calm) return redraw();
    dive = 1;
    diving = -1;
    loop.start();
  });

  debug({
    loop, units, renderer, camera, room, go, lucky, enter, sound,
    lights: (on: boolean) => setLights(on, clock - 9),
    /** 立刻站到第 i 台前面，螢幕亮好 */
    jump: (i: number) => { roam.wake(); entry = 0; dive = 0; diving = 0; here = i; foot = footBefore = units[i].x; speed = 0; caption(); },
    lean: (v: number) => { lean = v; },
    entry: (v: number) => { entry = v; },
    /** 擺拍：指定燈亮的台、站哪、看哪，畫一張就停住（門口圖與分享圖用） */
    photo(eyeAt: number[], aimAt: number[], fov: number, awake: number[], x = eyeAt[0]) {
      loop.pause();
      units.forEach((u, i) => { u.boot = -9; u.on = awake.includes(i) ? 1 : 0; });
      hall.tick(clock);
      light(x, clock);
      room.uSpot.value.x = units[awake[0] ?? 0].x;
      room.uSpotOn.value = awake.length ? 1 : 0;
      camera.fov = fov;
      camera.position.fromArray(eyeAt);
      camera.lookAt(new Vector3().fromArray(aimAt));
      camera.updateProjectionMatrix();
      hall.draw(renderer, camera);
    },
    /** 進門第一格的樣子 */
    door() {
      loop.pause();
      entry = 1;
      clock = 0;
      units.forEach((u, i) => { u.boot = 0.35 + i * 0.13; u.on = 0; });
      draw();
    },
    get state() { return { here, foot, entry, dive, ratio, spin: !!spin, lit: units.filter((u) => u.awake).map((u) => u.spec.id) }; },
  });

  function recall(): string {
    try { return sessionStorage.getItem(LAST) ?? ''; } catch { return ''; }
  }
  function remember(id: string): void {
    try { sessionStorage.setItem(LAST, id); } catch { /* 無痕模式：下次從第一台開始就好 */ }
  }
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const ramp = (v: number, a: number, b: number) => smooth(clamp((v - a) / (b - a), 0, 1));
const css = (v: Vector3) => `rgb(${[v.x, v.y, v.z].map((c) => Math.round(255 * Math.min(1, c) ** (1 / 2.2))).join(' ')})`;

/** 圖塞滿螢幕，多的裁掉 */
function cover(mat: ShaderMaterial, screen: number, picture: number): void {
  (mat.uniforms.uFit.value as Vector2).set(Math.min(1, screen / picture), Math.min(1, picture / screen));
}

const probe = typeof document === 'undefined' ? null : document.createElement('canvas');
let probePen: CanvasRenderingContext2D | null = null;
/** 畫面的平均色，轉成線性並把彩度拉高一點，打在地上才看得出是什麼顏色 */
function average(source: CanvasImageSource, out: Vector3): void {
  if (!probePen) {
    probe!.width = 8;
    probe!.height = 6;
    probePen = probe!.getContext('2d', { willReadFrequently: true })!;
  }
  probePen.drawImage(source, 0, 0, 8, 6);
  const d = probePen.getImageData(0, 0, 8, 6).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += (d[i] / 255) ** 2.2; g += (d[i + 1] / 255) ** 2.2; b += (d[i + 2] / 255) ** 2.2; }
  out.set(r, g, b).divideScalar(d.length / 4);
  const mid = (out.x + out.y + out.z) / 3;
  out.set(Math.max(0, mid + (out.x - mid) * 1.45), Math.max(0, mid + (out.y - mid) * 1.45), Math.max(0, mid + (out.z - mid) * 1.45));
  // 暗的遊戲（神諭）也要照得到地板，亮的（報紙）不要蓋過去
  const loud = Math.max(out.x, out.y, out.z, 0.001);
  out.multiplyScalar((0.45 * Math.min(1, loud * 3) + 0.4 * loud) / loud);
}

/** 還沒有畫面的機台：貼一張紙條。遊戲是好的，不能讓人以為壞了 */
function noPicture(): Texture {
  return paint(640, 400, (g, w, h) => {
    g.fillStyle = '#10131a';
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(-0.05);
    g.fillStyle = '#f3ecd8';
    g.fillRect(-190, -120, 380, 240);
    letters(g, '投幣就能玩', -180, -110, 360, 150, { font: FONT.hand, weight: 400, fill: '#b8261a', fit: 0.9 });
    letters(g, '只是海報還沒貼', -180, 40, 360, 60, { font: FONT.hand, weight: 400, fill: '#17151f', fit: 0.7 });
    g.restore();
  });
}
