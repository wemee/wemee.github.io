/**
 * 畫面引擎：拿到 Frame 就畫，不知道規則。
 * 流程：太陽那張影子 → 俯視光照圖（看穿、打烊才需要）→ 場景 → 移軸模糊與光暈。
 */
import { Color, HalfFloatType, InstancedMesh, LinearFilter, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Quaternion, RGBAFormat, Scene as World, Vector2, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer, type DataTexture, type ShaderMaterial } from 'three';
import { damp, reducedMotion } from '@/lib/kit';
import type { Clerk, ClerkId, Floor, Frame, GameEvent, Look, Scene, Spot, View } from '../types';
import { LIGHT, lin } from './light';
import { BITE, bite, buildMall, couponShape, specialShape, spillMap, zoneAt, type Shape } from './mall';
import { paintAtlas, paintFaces, signFont } from './paint';
import { Person, disposePerson, type Crew } from './people';
import { createStage } from './shade';
import { createSight } from './sight';
import { Mold, roundBox } from './shapes';

/** 0 全開（倒影＋後製）、1 沒有倒影、2 直接畫（沒有後製）。太慢會自己往下降 */
export type Tier = 0 | 1 | 2;
export interface TastingView extends View {
  /** 字體到了、場景烤好了才會 resolve；之前 draw 不會畫東西 */
  readonly ready: Promise<void>;
  readonly renderer: WebGLRenderer;
  tier: Tier;
  /** 關掉自動降級（截圖、量效能時用） */
  auto: boolean;
}

const CLERKS: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];
const BURST: Record<ClerkId, string[]> = { jerky: ['#c23a1c', '#ff8a3c'], mochi: ['#ffffff', '#ffb3c8'], milk: ['#ffffff', '#5aa4ff'], orange: ['#ff8a14', '#ffd873'] };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const gone = new Matrix4().makeScale(0, 0, 0);

export function createView(host: HTMLElement): TastingView {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.autoClear = true; renderer.info.autoReset = false;
  const canvas = renderer.domElement; canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
  host.append(canvas);

  const still = reducedMotion(), world = new World(), shadows = new World(), camera = new PerspectiveCamera(16, 1, 8, 220), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let stage: ReturnType<typeof createStage>, crew: Crew, sight: ReturnType<typeof createSight>;
  let floorNow: Floor | null = null, sceneNow: Scene = 'day', shape: Shape | null = null, built = false, dead = false, stale = true;
  let tier: Tier = 0, width = 1, height = 1, time = 0, slow = 0, count = 0, haggle = 0, caught = 0, cheer = 0, shake = 0;
  let inset = { top: 0, right: 0, bottom: 0, left: 0 };
  const statics: Mesh[] = []; let mirrored: Mesh | null = null, spill: DataTexture | null = null;

  /* ---------- 走道上的試吃 ---------- */
  let bites: InstancedMesh[] = [], coupons: InstancedMesh | null = null, special: Mesh | null = null, slot: { mesh: InstancedMesh; i: number }[] = [], shown = new Uint8Array(0);
  let crumbs: InstancedMesh, confetti: InstancedMesh | null = null;
  const bits = Array.from({ length: 90 }, () => ({ p: new Vector3(0, -9, 0), v: new Vector3(), r: 0, s: 0, life: 0 })); let bitNext = 0;
  const place = new Matrix4(), turn = new Quaternion(), UP = new Vector3(0, 1, 0), tmp = new Vector3(), one = new Vector3(1, 1, 1);

  const edge = { value: new Vector2() }, edgeThin = { value: new Vector2() };
  const ready = (async () => {
    await signFont(); if (dead) return;
    stage = createStage(renderer, paintAtlas(), paintFaces());
    const ground = new Mesh(new PlaneGeometry(220, 200).rotateX(-Math.PI / 2), stage.floor); ground.position.set(9, 0, 10); ground.renderOrder = 1; world.add(ground);
    const make = (who: 'shopper' | ClerkId, i: number) => new Person(who, stage, world, shadows, i, who === 'shopper' ? edge : edgeThin);
    crew = { shopper: make('shopper', 0), jerky: make('jerky', 1), mochi: make('mochi', 2), milk: make('milk', 3), orange: make('orange', 4) };
    sight = createSight(stage, world, crew.shopper);
    const dot = new Mold(); dot.add(roundBox(0.13, 0.1, 0.13, 0.04, 2), { color: '#ffffff', gloss: 0.7, sss: 0.5 });
    crumbs = new InstancedMesh(dot.build(), stage.toy('loose'), bits.length); crumbs.frustumCulled = false; crumbs.renderOrder = 4; bits.forEach((_, i) => { crumbs.setMatrixAt(i, gone); crumbs.setColorAt(i, new Color(1, 1, 1)); }); world.add(crumbs);
    built = true; resize(); if (floorNow) construct();
  })();

  /** 櫥櫃、點心、招牌一次捏好、烤好光。換地圖、換樓層、直橫翻轉才會重來 */
  function construct() {
    if (!built || !floorNow) return;
    const floor = floorNow, q = tier === 2 ? 0.4 : 1;
    shape = wanted();
    for (const m of statics) { world.remove(m); m.geometry.dispose(); (m.material as ShaderMaterial).dispose(); } statics.length = 0;
    for (const m of [...bites, coupons, special, confetti]) if (m) { world.remove(m); m.geometry.dispose(); (m.material as ShaderMaterial).dispose(); if (m instanceof InstancedMesh) m.dispose(); }
    for (const m of [...shadows.children]) if (!CLERKS.some((id) => crew[id].shade === m) && crew.shopper.shade !== m) shadows.remove(m);
    stage.setMood(sceneNow);
    const mall = buildMall(floor, sceneNow, shape), solid = mall.solid.build(), glass = mall.glass.build();
    stage.bakeStill(solid, q);
    const add = (m: Mesh, order: number) => { m.frustumCulled = false; m.renderOrder = order; world.add(m); statics.push(m); return m; };
    const below = solid.clone(); for (const k of Object.keys(solid.attributes)) below.setAttribute(k, solid.getAttribute(k)); below.setIndex(solid.index); below.setDrawRange(0, mall.mirror);
    add(new Mesh(solid, stage.toy('baked')), 2); mirrored = add(new Mesh(below, stage.toy('baked', {}, true)), 0); add(new Mesh(glass, stage.glass.clone()), 6);
    Object.assign((statics[2].material as ShaderMaterial).uniforms, { ...stage.u, uFlip: { value: 1 } });
    spill?.dispose(); spill = spillMap(floor); stage.u.uBounce.value = spill; sight.load(floor);
    const w = floor.rows[0].length, h = floor.rows.length, lift = floor.rows.findIndex((r) => r[0] === 'T');
    stage.floorU.uSize.value.set(w, h, lift, 0);

    const cells: Record<ClerkId | 'coupon', number> = { jerky: 0, mochi: 0, milk: 0, orange: 0, coupon: 0 }; slot = []; shown = new Uint8Array(w * h).fill(9);
    const kindAt = (x: number, y: number) => (floor.rows[y][x] === 'o' ? 'coupon' : floor.rows[y][x] === '.' ? zoneAt(floor, x, y) : null);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = kindAt(x, y); if (k) cells[k]++; }
    const instanced = (geometry: ReturnType<typeof bite>, n: number) => {
      const m = new InstancedMesh(geometry, stage.toy('loose'), Math.max(1, n)); m.frustumCulled = false; m.renderOrder = 4; world.add(m);
      const s = new InstancedMesh(geometry, stage.depth(), Math.max(1, n)); s.instanceMatrix = m.instanceMatrix; s.frustumCulled = false; shadows.add(s); return m;
    };
    bites = BITE.map((id) => instanced(bite(id), cells[id])); coupons = instanced(couponShape(), cells.coupon);
    special = new Mesh(specialShape(), stage.toy('loose')); special.visible = false; world.add(special);
    const next: Record<string, number> = {};
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = kindAt(x, y); if (!k) continue; const i = (next[k] = (next[k] ?? -1) + 1); slot[y * w + x] = { mesh: k === 'coupon' ? coupons : bites[BITE.indexOf(k)], i }; }
    confetti = null;
    if (sceneNow === 'sale') {
      const chip = new Mold(); chip.add(roundBox(0.34, 0.02, 0.2, 0.01, 1), { color: '#ffffff', gloss: 0.9, sss: 0.4 });
      confetti = new InstancedMesh(chip.build(), stage.toy('loose'), 130); confetti.frustumCulled = false; confetti.renderOrder = 7; const c = new Color();
      for (let i = 0; i < 130; i++) confetti.setColorAt(i, c.setStyle(['#ffcf2e', '#ffffff', '#ff6f9f', '#ffcf2e', '#1fae9c'][i % 5]).convertLinearToSRGB()); world.add(confetti);
    }
    sight.clear(); stale = true; fit();
  }

  /* ---------- 鏡頭 ---------- */
  const home = { target: new Vector3(9, 0, 10), dist: 60, pitch: 1 }, eye = { target: new Vector3(9, 0, 10), dist: 60, pitch: 1, set: false };
  const wanted = (): Shape => ((width - inset.left - inset.right) / Math.max(1, height - inset.top - inset.bottom) > 0.95 ? 'wide' : 'tall');
  const aim = (t: Vector3, dist: number, pitch: number) => {
    camera.position.set(t.x, t.y + Math.sin(pitch) * dist, t.z + Math.cos(pitch) * dist); camera.up.set(0, 1, 0); camera.lookAt(t); camera.updateMatrixWorld();
  };
  /** 把整個迷宮塞進介面留給我們的範圍 */
  function fit() {
    if (!floorNow) return;
    const w = floorNow.rows[0].length, h = floorNow.rows.length, tall = wanted() === 'tall';
    camera.fov = tall ? 15 : 16; camera.aspect = width / height; camera.updateProjectionMatrix();
    home.pitch = ((tall ? 62 : 56) * Math.PI) / 180; home.target.set((w - 1) / 2, 0, (h - 1) / 2);
    const rect = { x: inset.left, y: inset.top, w: width - inset.left - inset.right, h: height - inset.top - inset.bottom }, edge = 0.36;
    const corner = [[-edge, 0], [w - 1 + edge, 0], [-edge, h - 1 + edge], [w - 1 + edge, h - 1 + edge]].map(([x, z]) => new Vector3(x, 0.4, z)).concat(new Vector3((w - 1) / 2, 2, 0.6));
    for (let i = 0; i < 14; i++) {
      aim(home.target, home.dist, home.pitch);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const c of corner) { tmp.copy(c).project(camera); const x = (tmp.x * 0.5 + 0.5) * width, y = (0.5 - tmp.y * 0.5) * height; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      home.dist *= Math.max((x1 - x0) / rect.w, (y1 - y0) / (rect.h * (tall ? 1 : 0.965)));
      const unit = (2 * home.dist * Math.tan((camera.fov * Math.PI) / 360)) / height;
      home.target.x += ((x0 + x1) / 2 - rect.x - rect.w / 2) * unit; home.target.z += (((y0 + y1) / 2 - rect.y - rect.h / 2) * unit) / Math.sin(home.pitch);
    }
  }
  function look(at: Look, me: { x: number; z: number }, dt: number) {
    const f = at.focus, k = f ? Math.min(1, (f.zoom - 1) / 2.2) : 0, tall = shape === 'tall', drift = still ? 0 : 1, c = floorNow!.rows[0].length / 2 - 0.5, m = floorNow!.rows.length / 2 - 0.5;
    const tx = f ? f.x : home.target.x + (tall ? 0 : (me.x - c) * 0.045) * drift + Math.sin(time * 0.31) * 0.07 * drift * (tall ? 0.4 : 1);
    const tz = f ? f.y : home.target.z + (me.z - m) * 0.03 * drift + Math.sin(time * 0.23 + 1) * 0.07 * drift;
    const dist = f ? home.dist / f.zoom : home.dist * (1 - (1 - Math.cos(time * 0.4)) * 0.004 * drift), pitch = lerp(home.pitch, 0.72, k), ty = k * 0.75;
    if (!eye.set) { eye.target.set(tx, ty, tz); eye.dist = dist; eye.pitch = pitch; eye.set = true; }
    eye.target.set(damp(eye.target.x, tx, 5, dt), damp(eye.target.y, ty, 5, dt), damp(eye.target.z, tz, 5, dt)); eye.dist = damp(eye.dist, dist, 5, dt); eye.pitch = damp(eye.pitch, pitch, 5, dt);
    tmp.copy(eye.target); if (shake > 0.001 && !still) { tmp.x += Math.sin(time * 71) * shake * 0.16; tmp.z += Math.sin(time * 57) * shake * 0.12; }
    aim(tmp, eye.dist, eye.pitch);
  }

  /* ---------- 後製 ---------- */
  let full: WebGLRenderTarget | null = null, half: WebGLRenderTarget[] = [], blur: ShaderMaterial, mix: ShaderMaterial;
  const BLUR = `uniform sampler2D uMap; uniform vec2 uStep; void main() { vec3 c = texture(uMap, vUv).rgb * .2; for (int i = 1; i <= 6; i++) { float f = float(i); vec2 o = uStep * (f * 1.35 - .5); float w = exp(-f * f * .085) * .135; c += (min(texture(uMap, vUv + o).rgb, 4.) + min(texture(uMap, vUv - o).rgb, 4.)) * w; } gl_FragColor = vec4(c / 1.08, 1.); }`;
  const MIX = `uniform sampler2D uMap, uSoft; uniform vec4 uBand; uniform vec3 uVignette; uniform float uBloom, uTime, uAspect;
    vec3 finish(vec3 c) { float m = max(c.r, max(c.g, c.b)), a = .86, k = m <= a ? m : a + (1. - a) * (1. - exp(-(m - a) / (1. - a) * 1.1)); c = m > 0. ? c * (k / m) : c; c = mix(c, vec3(k), smoothstep(2.4, 8., m) * .8);
      return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    void main() { vec3 c = texture(uMap, vUv).rgb, s = texture(uSoft, vUv).rgb;
      // 移軸：迷宮保持銳利，往上下兩頭糊掉，整個賣場就縮成一盒玩具
      float t = max(smoothstep(uBand.x, uBand.x - uBand.z, vUv.y), smoothstep(uBand.y, uBand.y + uBand.w, vUv.y));
      c = mix(c, s, t * .92); c += s * s * uBloom;
      vec2 v = (vUv - .5) * vec2(1., .9); float e = smoothstep(.34, .85, length(v)); c = mix(c, c * uVignette, e * .5);
      c = finish(c); c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 200.; gl_FragColor = vec4(c, 1.); }`;
  function targets() {
    full?.dispose(); for (const t of half) t.dispose(); half = []; full = null;
    if (!stage || tier === 2) return;
    const d = renderer.getDrawingBufferSize(new Vector2());
    full = new WebGLRenderTarget(d.x, d.y, { type: HalfFloatType, format: RGBAFormat, samples: 4, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    half = [0, 1].map(() => new WebGLRenderTarget(Math.ceil(d.x / 4), Math.ceil(d.y / 4), { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }));
    blur ??= stage.filter(BLUR, { uMap: { value: null }, uStep: { value: new Vector2() } });
    mix ??= stage.filter(MIX, { uMap: { value: null }, uSoft: { value: null }, uBand: { value: new Vector4() }, uVignette: { value: new Vector3(1, 1, 1) }, uBloom: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 } });
  }

  function resize() {
    width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, [2, 1.5, 1.25][tier])); renderer.setSize(width, height, false);
    if (!built) return;
    targets(); fit(); eye.set = false; if (floorNow && shape && shape !== wanted()) construct();
  }

  /* ---------- 每一幀 ---------- */
  function between(a: Spot, b: Spot, t: number) { return Math.hypot(a.x - b.x, a.y - b.y) > 1.5 ? { x: b.x, z: b.y } : { x: lerp(a.x, b.x, t), z: lerp(a.y, b.y, t) }; }

  function food(now: Frame) {
    const w = floorNow!.rows[0].length, dirty = new Set<InstancedMesh>();
    now.food.forEach((v, i) => {
      const s = slot[i]; if (!s || (shown[i] === v && v !== 2)) return;
      const x = i % w, y = (i / w) | 0; dirty.add(s.mesh); shown[i] = v;
      if (!v) { s.mesh.setMatrixAt(s.i, gone); return; }
      if (v === 2) { const a = still ? 0.3 : time * 1.7 + x; place.compose(tmp.set(x, 0.52 + Math.sin(time * 2.6 + y) * 0.05, y), turn.setFromAxisAngle(UP, Math.sin(a) * 0.75), one); }
      else place.compose(tmp.set(x, 0.01, y), turn.setFromAxisAngle(UP, ((x * 5 + y * 11) % 7) * 0.22 - 0.6), one);
      s.mesh.setMatrixAt(s.i, place);
    });
    for (const m of dirty) m.instanceMatrix.needsUpdate = true;
  }
  function burst(at: Spot, colors: string[], n: number, power: number) {
    const c = new Color(); n = still ? Math.ceil(n / 3) : n;
    for (let i = 0; i < n; i++) {
      const k = bitNext++ % bits.length, b = bits[k], a = (i / n) * Math.PI * 2 + k; b.p.set(at.x, 0.5, at.y); b.v.set(Math.cos(a) * power * (0.5 + ((k * 7) % 5) / 6), 2.4 + ((k * 3) % 7) * 0.35 * power * 0.5, Math.sin(a) * power * (0.5 + ((k * 7) % 5) / 6)); b.r = k; b.s = 0.5 + ((k * 5) % 4) * 0.2; b.life = 0.75;
      crumbs.setColorAt(k, c.setStyle(colors[i % colors.length]).convertLinearToSRGB());
    }
    crumbs.instanceColor!.needsUpdate = true;
  }

  function draw(before: Frame, now: Frame, alpha: number, dt: number, at: Look) {
    if (!built || !shape || !floorNow || dead) return;
    const started = performance.now(); dt = Math.min(dt, 0.1); time += dt; stage.u.uTime.value = time; renderer.info.reset();
    if (now.scene !== sceneNow) { sceneNow = now.scene; construct(); }
    haggle = damp(haggle, now.haggle > 0 ? 1 : 0, 7, dt); caught = damp(caught, now.phase === 'caught' ? 1 : 0, 12, dt); cheer = Math.max(0, cheer - dt); shake *= Math.exp(-7 * dt);

    const me = between(before.shopper, now.shopper, alpha), s = now.shopper;
    crew.shopper.shopper({ ...s, chew: lerp(before.shopper.chew, s.chew, alpha) }, me.x, me.z, dt, caught, now.haggle > 0 && cheer > 0);
    now.clerks.forEach((c: Clerk, i) => { const b = before.clerks[i] ?? c, p = between(b, c, alpha); crew[c.id].clerk(c, p.x, p.z, dt, now.scene === 'closing', now.haggle, now.phase === 'caught'); });
    look(at, me, dt); food(now);

    const sp = now.special;
    if (special) { special.visible = !!sp && !(sp.left < 2 && Math.sin(time * 16) < 0); if (sp) { special.position.set(sp.x, 0.05 + Math.abs(Math.sin(time * 3)) * 0.1, sp.y); special.rotation.y = Math.sin(time * 1.4) * 0.3; } }
    bits.forEach((b, i) => {
      if (b.life <= 0) return; b.life -= dt; b.v.y -= 9 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.05) { b.p.y = 0.05; b.v.multiplyScalar(0.4); b.v.y = Math.abs(b.v.y); }
      if (b.life <= 0) crumbs.setMatrixAt(i, gone); else { const k = b.s * Math.min(1, b.life * 4); crumbs.setMatrixAt(i, place.compose(b.p, turn.setFromAxisAngle(tmp.set(1, 0.4, 0.3).normalize(), b.r + b.life * 9), tmp.set(k, k, k))); }
      crumbs.instanceMatrix.needsUpdate = true;
    });
    if (confetti) {
      for (let i = 0; i < 130; i++) { const t = (still ? 3 : time) * (0.55 + (i % 7) * 0.06) + i * 1.37, y = 9 - (t % 9), a = i * 12.9898; confetti.setMatrixAt(i, place.compose(tmp.set(((a * 7.13) % 34) - 8 + Math.sin(t * 1.9) * 0.4, y, ((a * 3.77) % 30) - 5), turn.setFromAxisAngle(new Vector3(Math.sin(i), 0.5, Math.cos(i)).normalize(), t * 3.1), one)); }
      confetti.instanceMatrix.needsUpdate = true; confetti.visible = at.xray < 0.5;
    }

    const px = Math.min(2.6, Math.max(1.5, (width / eye.dist) * 0.055)); edge.value.set((px * 2) / width, (px * 2) / height); edgeThin.value.copy(edge.value).multiplyScalar(0.42);
    const u = stage.u, l = LIGHT[sceneNow], men = stage.floorU.uMen.value as Vector4[];
    u.uXray.value = at.xray; u.uHaggle.value = haggle * (1 - at.xray); u.uDirect.value = tier === 2 ? 1 : 0;
    men[0].set(me.x, me.z, 1 + s.full * 0.3, 0); CLERKS.forEach((id, i) => men[i + 1].set(crew[id].x, crew[id].z, 1, 0));
    const mirror = tier === 0; if (mirrored) mirrored.visible = mirror; for (const p of [crew.shopper, ...CLERKS.map((id) => crew[id])]) p.show(mirror, !!at.focus && at.focus.zoom > 1.5);

    const w = floorNow.rows[0].length, h = floorNow.rows.length;
    renderer.setClearColor(0xffffff, 1);
    if (at.xray < 0.99 || stale) { const close = at.focus && at.focus.zoom > 1.8; stage.shadowMoving(shadows, close ? at.focus!.x : (w - 1) / 2, close ? at.focus!.y : (h - 1) / 2, close ? Math.max(5, 15 / at.focus!.zoom) : Math.hypot(w, h) * 0.5); }
    if (sight.update(now.clerks, crew, me, at, sceneNow === 'closing', dt, floorNow)) { renderer.autoClear = false; sight.render(renderer, flat); renderer.autoClear = true; stale = true; } else if (stale) { sight.clear(); stale = false; }

    const sky = lin(l.sky).lerp(tmp.set(0.002, 0.001, 0.014), Math.min(1, Math.max(0, (at.xray - 0.57) * 20))); renderer.setClearColor(new Color(sky.x, sky.y, sky.z), 1);
    renderer.setRenderTarget(full); renderer.render(world, camera);
    if (full) {
      blur.uniforms.uMap.value = full.texture; blur.uniforms.uStep.value.set(1.15 / half[0].width, 0); stage.pass(blur, half[0]);
      blur.uniforms.uMap.value = half[0].texture; blur.uniforms.uStep.value.set(0, 1.15 / half[0].height); stage.pass(blur, half[1]);
      const top = project((w - 1) / 2, -2.2).y / height, low = project((w - 1) / 2, h + (shape === 'tall' ? 2.6 : 1.4)).y / height, m = mix.uniforms;
      const near = at.focus ? 0.4 : 0;
      m.uMap.value = full.texture; m.uSoft.value = half[1].texture; m.uBand.value.set(1 - low - near * 0.3, 1 - top + near * 0.3, 0.22, 0.22); m.uVignette.value = lin(l.vignette).multiplyScalar(0.5).addScalar(0.42);
      m.uBloom.value = lerp(l.night ? 0.5 : 0.035, 0.75, at.xray); stage.pass(mix, null);
    }
    renderer.setRenderTarget(null);

    if (view.auto && dt > 0) {
      // 連續慢才降，一次卡頓不算；分頁剛回來的第一幀也不算
      const ms = Math.max(dt * 1000, performance.now() - started); slow += ms > 23 ? 1 : -0.5; slow = Math.max(0, slow); if (++count > 40 && slow > 30 && tier < 2) view.tier = (tier + 1) as Tier;
    }
  }

  function project(x: number, y: number, lift = 0) { const p = new Vector3(x, lift, y).project(camera); return { x: (p.x * 0.5 + 0.5) * width, y: (0.5 - p.y * 0.5) * height }; }

  function play(event: GameEvent) {
    if (!built) return;
    if (event.type === 'eat') { const k = floorNow ? zoneAt(floorNow, event.at.x, event.at.y) : 'jerky'; burst(event.at, BURST[k], 4, 1.3); crew.shopper.pop(1.1); }
    if (event.type === 'coupon') { burst(event.at, ['#ffd21f', '#e5281f', '#ffffff'], 26, 3); crew.shopper.pop(3.2); cheer = 1.6; shake = 0.7; }
    if (event.type === 'deal') { burst(event.at, ['#ffffff', '#ffd21f', ...BURST[event.clerk]], 18, 2.4); crew[event.clerk].pop(4); cheer = 0.9; shake = 0.5; }
    if (event.type === 'caught') { crew.shopper.bags = Math.min(3, crew.shopper.bags + 1); crew.shopper.pop(-4); crew[event.clerk].pop(3); burst(event.at, ['#ff5a6a', '#ffffff'], 14, 2); shake = 1; }
    if (event.type === 'special') { burst(event.at, ['#ffd21f', '#ff6f9f', '#ffffff'], 20, 2.4); crew.shopper.pop(2.4); }
    if (event.type === 'turn') for (const id of CLERKS) crew[id].pop(event.to === 'scared' ? 4 : 2);
    if (event.type === 'fooled') crew[event.clerk].pop(1.4);
    if (event.type === 'cleared' && floorNow) for (const x of [4, 9, 14]) burst({ x, y: 10 }, ['#ffd21f', '#ff6f9f', '#ffffff', '#1fae9c'], 28, 4);
  }

  const view: TastingView = {
    canvas, ready, renderer, auto: true,
    get tier() { return tier; },
    set tier(t: Tier) { tier = t; slow = count = 0; if (t === 2 && built) stage.shrink(); resize(); },
    load(floor, scene) { floorNow = floor; sceneNow = scene; eye.set = false; if (built) { crew.shopper.bags = 0; construct(); } },
    draw, play, project,
    frame(next) { inset = { ...next }; if (!built) return; fit(); eye.set = false; if (shape && shape !== wanted()) construct(); },
    resize,
    portrait: () => '',
    destroy() {
      dead = true; if (built) { for (const p of Object.values(crew)) disposePerson(p); for (const m of [...statics, ...bites, coupons, special, confetti, crumbs]) if (m) { m.geometry.dispose(); (m.material as ShaderMaterial).dispose(); } sight.dispose(); stage.dispose(); spill?.dispose(); full?.dispose(); for (const t of half) t.dispose(); blur?.dispose(); mix?.dispose(); }
      renderer.dispose(); canvas.remove();
    },
  };
  return view;
}
