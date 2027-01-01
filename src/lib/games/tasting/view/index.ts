/**
 * 畫面引擎：拿到 Frame 就畫，不知道規則。
 * 流程：會動的影子 → 俯視光照圖（看穿、打烊才需要）→ 地板底下的倒影 → 場景 → 移軸模糊與光暈。
 */
import { Color, HalfFloatType, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Quaternion, RGBAFormat, Scene as World, Vector2, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer, type BufferGeometry, type DataTexture, type ShaderMaterial } from 'three';
import { damp, reducedMotion } from '@/lib/kit';
import type { Beyond, ClerkId, Floor, Frame, GameEvent, Inset, Look, Scene, Spot, View } from '../types';
import { createAir, type Torch } from './air';
import { createFest } from './fest';
import { createFx, type Fx } from './fx';
import { BITE, bite, couponShape, heapShape, specialShape, type Heap } from './goods';
import { LIGHT, lin } from './light';
import { buildMall, spillMap, tileAt, zoneAt, type Shape } from './mall';
import { FACE, paintAtlas, paintFaces, signFont } from './paint';
import { Person, type Crew, type Halt } from './people';
import { createStage, type Stage } from './shade';
import { atDetail } from './shapes';
import { createSight } from './sight';

/** 0 全開、1 倒影與解析度降一級、2 直接畫（沒有倒影與後製）。太慢會自己往下降 */
type Tier = 0 | 1 | 2;

const CLERKS: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const gone = new Matrix4().makeScale(0, 0, 0);

export function createView(host: HTMLElement): View {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.info.autoReset = false;
  const canvas = renderer.domElement; canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
  host.append(canvas);

  const still = reducedMotion(), world = new World(), under = new World(), shadows = new World(), camera = new PerspectiveCamera(16, 1, 8, 220), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let stage: Stage, crew: Crew, sight: ReturnType<typeof createSight>, air: ReturnType<typeof createAir>, fest: ReturnType<typeof createFest>, fx: Fx;
  let floorNow: Floor | null = null, sceneNow: Scene = 'day', shape: Shape | null = null, built = false, dead = false, stale = true, /** 影子圖至少要畫過一次，沒畫過的深度貼圖一查，整個 draw call 就不見 */ shadowed = false, /** 手機把繪圖資源收走了，還沒還 */ lost = false;
  let tier: Tier = 0, width = 1, height = 1, time = 0, slow = 0, count = 0, haggle = 0, cheer = 0, shake = 0, haltT = -1;
  let inset: Inset = { top: 0, right: 0, bottom: 0, left: 0 };

  /** 倒影裡沒東西的地方、看穿後的底色、暗角的顏色 */
  const SKY = new Color(), SEA = new Color(0.002, 0.001, 0.014), RIM = new Vector3(1, 1, 1), rgb = [0, 0, 0];

  /* ---------- 不會動的賣場 ---------- */
  let ground: Mesh, solid: Mesh, mirrored: Mesh, glass: Mesh, spill: DataTexture | null = null;
  /** 櫥櫃裡的食物：每種各捏粗細兩份，推近才換細的 */
  const shelf = new Map<Heap, { rough: BufferGeometry; fine: BufferGeometry | null }>(); let heaps: { kind: Heap; mesh: InstancedMesh }[] = [], heapSkin: ShaderMaterial;

  /* ---------- 走道上的試吃 ---------- */
  let looseSkin: ShaderMaterial, looseShade: ShaderMaterial, biteShapes: BufferGeometry[], couponGeo: BufferGeometry, specials: BufferGeometry[];
  let trays: { mesh: InstancedMesh; shade: InstancedMesh; dirty: boolean }[] = [], special: Mesh, specialShade: Mesh, slotTray = new Int8Array(0), slotAt = new Int16Array(0), shown = new Uint8Array(0), hadSpecial = false;
  const place = new Matrix4(), turn = new Quaternion(), UP = new Vector3(0, 1, 0), tmp = new Vector3(), one = new Vector3(1, 1, 1), tint = new Color();

  const edge = { value: new Vector2() }, edgeThin = { value: new Vector2() };
  const ready = (async () => {
    await signFont(); if (dead) return;
    stage = createStage(renderer, paintAtlas(), paintFaces());
    const add = (m: Mesh, order: number, to = world) => { m.frustumCulled = false; m.renderOrder = order; to.add(m); return m; };
    ground = add(new Mesh(new PlaneGeometry(220, 200).rotateX(-Math.PI / 2), stage.floor), 9); ground.position.set(9, 0, 10); // 地板最後畫，被擋住的就不用算
    const empty = new Mesh().geometry;
    solid = add(new Mesh(empty, stage.toy('baked')), 1); mirrored = add(new Mesh(empty, stage.toy('below', {}, true)), 0, under); glass = add(new Mesh(empty, stage.glass), 6);
    heapSkin = stage.toy('heap'); looseSkin = stage.toy('loose'); looseShade = stage.depth();
    biteShapes = BITE.map((id) => atDetail(0.7, () => bite(id))); couponGeo = couponShape(); specials = [0, 1, 2, 3].map((k) => atDetail(0.8, () => specialShape(k)));
    special = add(new Mesh(specials[0], looseSkin), 2); specialShade = add(new Mesh(specials[0], looseShade), 0, shadows); special.visible = specialShade.visible = false;
    const make = (who: 'shopper' | ClerkId, i: number) => new Person(who, stage, world, under, shadows, i, who === 'shopper' ? edge : edgeThin);
    crew = { shopper: make('shopper', 0), jerky: make('jerky', 1), mochi: make('mochi', 2), milk: make('milk', 3), orange: make('orange', 4) };
    sight = createSight(stage, world, crew); air = createAir(stage, world, sight.flat); fest = createFest(stage, world, shadows, sight.flat, still); fx = createFx(stage, world, still);
    built = true; resize(); if (floorNow) construct();
    warmUp();
  })();

  /** 櫥櫃、點心、招牌一次捏好、烤好光。換地圖、換樓層、直橫翻轉才會重來 */
  function construct() {
    if (!built || !floorNow) return;
    const floor = floorNow, night = sceneNow === 'closing'; shape = wanted();
    for (const m of [solid, mirrored, glass]) m.geometry.dispose();
    for (const { mesh } of heaps) { world.remove(mesh); mesh.dispose(); } heaps = [];
    for (const t of trays) { world.remove(t.mesh); shadows.remove(t.shade); t.mesh.dispose(); } trays = [];
    stage.setMood(sceneNow); fx.clear();
    const l = LIGHT[sceneNow]; lin(l.sky).toArray(rgb); SKY.fromArray(rgb); RIM.copy(lin(l.vignette)).multiplyScalar(0.5).addScalar(0.42);

    const mall = buildMall(floor, sceneNow, shape), body = mall.solid.build();
    // 濕地板上的光會往下拖長，照實的鏡像反而看不見
    solid.geometry = body; mirrored.geometry = mall.below.build(); (mirrored.material as ShaderMaterial).uniforms.uFlip.value = night ? -2.7 : -1; glass.geometry = mall.glass.build();
    for (const kind of new Set(mall.dishes.map((d) => d.kind))) {
      const list = mall.dishes.filter((d) => d.kind === kind); let g = shelf.get(kind); if (!g) shelf.set(kind, (g = { rough: atDetail(0.6, () => heapShape(kind)), fine: null }));
      const mesh = new InstancedMesh(g.rough, heapSkin, list.length); mesh.frustumCulled = false; mesh.renderOrder = 2; world.add(mesh); heaps.push({ kind, mesh });
      list.forEach((d, i) => { mesh.setMatrixAt(i, d.m); mesh.setColorAt(i, tint.setStyle(d.color).convertLinearToSRGB().multiplyScalar(d.lit ** 0.35)); });
    }
    fest.load(mall.cloth && { shape, cloth: mall.cloth, w: floor.rows[0].length, h: floor.rows.length });
    stage.bakeStill(body, mall.cloth ? [...heaps.map((h) => h.mesh), fest.cloth] : heaps.map((h) => h.mesh), tier === 2 ? 0.4 : 1, !night);
    spill?.dispose(); spill = spillMap(mall.lamps, night); stage.u.uBounce.value = spill; air.load(floor, night);

    const w = floor.rows[0].length, h = floor.rows.length; stage.floorU.uSize.value.set(w, h, floor.rows.findIndex((r) => r[0] === 'T'), 0);
    slotTray = new Int8Array(w * h).fill(-1); slotAt = new Int16Array(w * h); shown = new Uint8Array(w * h).fill(9);
    const n = [0, 0, 0, 0, 0];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = floor.rows[y][x], k = c === 'o' ? 4 : c === '.' ? BITE.indexOf(zoneAt(floor, x, y)) : -1; if (k < 0) continue; slotTray[y * w + x] = k; slotAt[y * w + x] = n[k]++; }
    trays = [...biteShapes, couponGeo].map((g, k) => {
      const mesh = new InstancedMesh(g, looseSkin, Math.max(1, n[k])), shade = new InstancedMesh(g, looseShade, Math.max(1, n[k])); shade.instanceMatrix = mesh.instanceMatrix; mesh.frustumCulled = shade.frustumCulled = false; mesh.renderOrder = 2;
      if (!n[k]) mesh.setMatrixAt(0, gone); world.add(mesh); shadows.add(shade); return { mesh, shade, dirty: true };
    });
    fx.rain = sceneNow === 'sale'; for (const p of Object.values(crew)) p.cut(); hadSpecial = false; for (const g of going) g.at = -1; haltT = -1; cheer = shake = 0;
    sight.clear(); stale = true; fit();
  }

  /* ---------- 鏡頭 ---------- */
  const home = { target: new Vector3(9, 0, 10), dist: 60, pitch: 1 }, eye = { target: new Vector3(9, 0, 10), dist: 60, pitch: 1, set: false };
  /** 只看畫面本身的形狀（介面上下大約佔 200px）：介面收放時不換，不然玩到一半會重擺整個場子 */
  const wanted = (): Shape => (width / Math.max(1, height - 200) > 0.95 ? 'wide' : 'tall');
  const aim = (t: Vector3, dist: number, pitch: number) => {
    camera.position.set(t.x, t.y + Math.sin(pitch) * dist, t.z + Math.cos(pitch) * dist); camera.up.set(0, 1, 0); camera.lookAt(t); camera.updateMatrixWorld();
  };
  /** 把整個迷宮塞進介面留給我們的範圍 */
  function fit() {
    if (!floorNow) return;
    const w = floorNow.rows[0].length, h = floorNow.rows.length, tall = wanted() === 'tall';
    camera.fov = tall ? 15 : 16; camera.aspect = width / height; camera.updateProjectionMatrix();
    home.pitch = ((tall ? 62 : 56) * Math.PI) / 180; home.target.set((w - 1) / 2, 0, (h - 1) / 2);
    const rect = { x: inset.left, y: inset.top, w: width - inset.left - inset.right, h: height - inset.top - inset.bottom }, out = 0.36;
    const corner = [[-out, 0], [w - 1 + out, 0], [-out, h - 1 + out], [w - 1 + out, h - 1 + out]].map(([x, z]) => new Vector3(x, 0.4, z)).concat(new Vector3((w - 1) / 2, 2, 0.6));
    for (let i = 0; i < 14; i++) {
      aim(home.target, home.dist, home.pitch);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const c of corner) { tmp.copy(c).project(camera); const x = (tmp.x * 0.5 + 0.5) * width, y = (0.5 - tmp.y * 0.5) * height; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      home.dist *= Math.max((x1 - x0) / rect.w, (y1 - y0) / (rect.h * (tall ? 1 : 0.965)));
      const unit = (2 * home.dist * Math.tan((camera.fov * Math.PI) / 360)) / height;
      home.target.x += ((x0 + x1) / 2 - rect.x - rect.w / 2) * unit; home.target.z += (((y0 + y1) / 2 - rect.y - rect.h / 2) * unit) / Math.sin(home.pitch);
    }
  }
  const scout = new PerspectiveCamera(), closeUp = (zoom: number) => lerp(home.pitch, 0.72, Math.min(1, (zoom - 1) / 2.2));
  /** 一個人佔多大：左右各多寬、頭上的東西多高（格） */
  const WIDE = 0.8, TALL = 2.5;
  function embrace(people: readonly Spot[], keep: Inset, most: number): Look['focus'] {
    const room = { w: width - keep.left - keep.right, h: height - keep.top - keep.bottom }, cx = keep.left + room.w / 2, cy = keep.top + room.h / 2;
    scout.fov = camera.fov; scout.aspect = camera.aspect; scout.updateProjectionMatrix();
    for (let zoom = most; zoom > 1.04; zoom -= 0.03) {
      const dist = home.dist / zoom, pitch = closeUp(zoom), unit = (2 * dist * Math.tan((camera.fov * Math.PI) / 360)) / height, lift = Math.min(1, (zoom - 1) / 2.2) * 0.75;
      let x = home.target.x, z = home.target.z;
      for (let i = 0; i < 5; i++) {
        scout.position.set(x, lift + Math.sin(pitch) * dist, z + Math.cos(pitch) * dist); scout.lookAt(x, lift, z); scout.updateMatrixWorld();
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const p of people) for (const [dx, up] of [[-WIDE, 0], [WIDE, 0], [-WIDE, TALL], [WIDE, TALL]]) {
          tmp.set(p.x + dx, up, p.y).project(scout); const px = (tmp.x * 0.5 + 0.5) * width, py = (0.5 - tmp.y * 0.5) * height;
          x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
        }
        if (i === 4 && x1 - x0 <= room.w && y1 - y0 <= room.h) return { x, y: z, zoom };
        x += ((x0 + x1) / 2 - cx) * unit; z += (((y0 + y1) / 2 - cy) * unit) / Math.sin(pitch);
      }
    }
    return null;
  }
  function look(at: Look, me: Spot, dt: number) {
    const f = at.focus, k = f ? Math.min(1, (f.zoom - 1) / 2.2) : 0, tall = shape === 'tall', drift = still ? 0 : 1, c = floorNow!.rows[0].length / 2 - 0.5, m = floorNow!.rows.length / 2 - 0.5;
    const tx = f ? f.x : home.target.x + (tall ? 0 : (me.x - c) * 0.045) * drift + Math.sin(time * 0.31) * 0.07 * drift * (tall ? 0.4 : 1);
    const tz = f ? f.y : home.target.z + (me.y - m) * 0.03 * drift + Math.sin(time * 0.23 + 1) * 0.07 * drift;
    const dist = f ? home.dist / f.zoom : home.dist * (1 - (1 - Math.cos(time * 0.4)) * 0.004 * drift), pitch = closeUp(f?.zoom ?? 1), ty = k * 0.75;
    if (!eye.set || at.cut) { eye.target.set(tx, ty, tz); eye.dist = dist; eye.pitch = pitch; eye.set = true; }
    eye.target.set(damp(eye.target.x, tx, 5, dt), damp(eye.target.y, ty, 5, dt), damp(eye.target.z, tz, 5, dt)); eye.dist = damp(eye.dist, dist, 5, dt); eye.pitch = damp(eye.pitch, pitch, 5, dt);
    tmp.copy(eye.target); if (shake > 0.001 && !still) { tmp.x += Math.sin(time * 71) * shake * 0.16; tmp.z += Math.sin(time * 57) * shake * 0.12; }
    aim(tmp, eye.dist, eye.pitch);
  }

  /* ---------- 後製 ---------- */
  let full: WebGLRenderTarget | null = null, reflect: WebGLRenderTarget | null = null, half: WebGLRenderTarget[] = [], blur: ShaderMaterial, mix: ShaderMaterial;
  const BLUR = `uniform sampler2D uMap; uniform vec2 uStep; void main() { vec3 c = texture(uMap, vUv).rgb * .2; for (int i = 1; i <= 6; i++) { float f = float(i); vec2 o = uStep * (f * 1.35 - .5); float w = exp(-f * f * .085) * .135; c += (min(texture(uMap, vUv + o).rgb, 4.) + min(texture(uMap, vUv - o).rgb, 4.)) * w; } gl_FragColor = vec4(c / 1.08, 1.); }`;
  const MIX = `uniform sampler2D uMap, uSoft; uniform vec4 uBand; uniform vec3 uVignette; uniform float uBloom;
    vec3 finish(vec3 c) { float m = max(c.r, max(c.g, c.b)), a = .86, k = m <= a ? m : a + (1. - a) * (1. - exp(-(m - a) / (1. - a) * 1.1)); c = m > 0. ? c * (k / m) : c; c = mix(c, vec3(k), smoothstep(2.4, 8., m) * .8);
      return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    void main() { vec3 c = texture(uMap, vUv).rgb, s = texture(uSoft, vUv).rgb;
      // 移軸：迷宮保持銳利，往上下兩頭糊掉，整個賣場就縮成一盒玩具
      float t = max(smoothstep(uBand.x, uBand.x - uBand.z, vUv.y), smoothstep(uBand.y, uBand.y + uBand.w, vUv.y));
      c = mix(c, s, t * .92); c += s * s * uBloom;
      vec2 v = (vUv - .5) * vec2(1., .9); float e = smoothstep(.34, .85, length(v)); c = mix(c, c * uVignette, e * .5);
      c = finish(c); c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 200.; gl_FragColor = vec4(c, 1.); }`;
  const SIZE = new Vector2();
  function targets() {
    full?.dispose(); reflect?.dispose(); for (const t of half) t.dispose(); half = []; full = reflect = null;
    if (!stage) return;
    stage.dry(tier === 2); stage.floorU.uUnder.value = null; if (tier === 2) return;
    const d = renderer.getDrawingBufferSize(SIZE), k = tier ? 0.35 : 0.5;
    full = new WebGLRenderTarget(d.x, d.y, { type: HalfFloatType, format: RGBAFormat, samples: 4, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    reflect = new WebGLRenderTarget(Math.ceil(d.x * k), Math.ceil(d.y * k), { type: HalfFloatType, format: RGBAFormat, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true });
    half = [0, 1].map(() => new WebGLRenderTarget(Math.ceil(d.x / 4), Math.ceil(d.y / 4), { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }));
    blur ??= stage.filter(BLUR, { uMap: { value: null }, uStep: { value: new Vector2() } });
    mix ??= stage.filter(MIX, { uMap: { value: null }, uSoft: { value: null }, uBand: { value: new Vector4() }, uVignette: { value: new Vector3(1, 1, 1) }, uBloom: { value: 0 } });
    stage.floorU.uRes.value.copy(d);
  }

  /** 看穿、手電筒、價格標的著色器先編好，第一次按下去才不會卡一下。要對著真正會畫的目標編，不然編出來的是另一份 */
  function warmUp() { renderer.setRenderTarget(full); renderer.compile(world, camera); renderer.compile(sight.flat, flat); renderer.setRenderTarget(null); }

  function resize() {
    width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, [2, 1.5, 1.25][tier])); renderer.setSize(width, height, false);
    if (!built) return;
    targets(); fit(); eye.set = false; if (floorNow && shape && shape !== wanted()) construct();
  }

  /* ---------- 每一幀 ---------- */
  const present: Record<ClerkId, boolean> = { jerky: true, mochi: true, milk: true, orange: true };
  const spots = Array.from({ length: 5 }, () => ({ x: 0, y: 0 })), torches: Torch[] = CLERKS.map(() => ({ x: 0, y: 0, z: 0, yaw: 0, on: false })), guest = { x: 0, z: 0 }, none: Halt = { t: -1, toward: 0, mine: false }, halt: Halt = { t: -1, toward: 0, mine: true }, away: Halt = { t: -1, toward: 0, mine: false };
  const between = (a: Spot, b: Spot, t: number, out: Spot) => { if (Math.hypot(a.x - b.x, a.y - b.y) > 1.5) t = 1; out.x = lerp(a.x, b.x, t); out.y = lerp(a.y, b.y, t); return out; };

  const going = Array.from({ length: 4 }, () => ({ at: -1, t: 0 })), SWELL = new Vector3(); let nextGoing = 0;
  function food(now: Frame, dt: number) {
    const w = floorNow!.rows[0].length;
    for (let i = 0; i < slotTray.length; i++) {
      const k = slotTray[i], v = now.food[i]; if (k < 0 || (shown[i] === v && v !== 2)) continue;
      const x = i % w, y = (i / w) | 0, t = trays[k]; t.dirty = true; shown[i] = v;
      if (!v) { t.mesh.setMatrixAt(slotAt[i], gone); if (k < 4 && Math.hypot(x - spots[0].x, y - spots[0].y) < 1.2) { const g = going[nextGoing++ % going.length]; if (g.at >= 0) trays[slotTray[g.at]].mesh.setMatrixAt(slotAt[g.at], gone); g.at = i; g.t = 0; } continue; }
      if (v === 2) place.compose(tmp.set(x, 0.52 + (still ? 0 : Math.sin(time * 2.6 + y) * 0.05), y), turn.setFromAxisAngle(UP, Math.sin(still ? 0.3 : time * 1.7 + x) * 0.75), one);
      else place.compose(tmp.set(x, 0.01, y), turn.setFromAxisAngle(UP, ((x * 5 + y * 11) % 7) * 0.22 - 0.6), one);
      t.mesh.setMatrixAt(slotAt[i], place);
    }
    // 被吃掉的那一份：先彈起來，再飛進嘴裡
    for (const g of going) {
      if (g.at < 0) continue; g.t += dt / 0.17; const x = g.at % w, y = (g.at / w) | 0, t = trays[slotTray[g.at]], k = Math.min(1, g.t), f = k * k, me = crew.shopper; t.dirty = true;
      if (k >= 1 || now.food[g.at]) { if (!now.food[g.at]) t.mesh.setMatrixAt(slotAt[g.at], gone); g.at = -1; continue; }
      place.compose(tmp.set(lerp(x, me.x, f), 0.01 + Math.sin(k * Math.PI * 0.6) * 1.15, lerp(y, me.z + 0.5, f)), turn.setFromAxisAngle(UP, k * 4), SWELL.setScalar(1 + Math.sin(k * Math.PI) * 0.55 - f * 0.5)); t.mesh.setMatrixAt(slotAt[g.at], place);
    }
    for (const t of trays) if (t.dirty) { t.mesh.instanceMatrix.needsUpdate = true; t.dirty = false; }
  }
  /** 店員擠在同一格時畫面上往左右讓開：左右錯開才兩張臉都看得到。只動畫面，座標不動 */
  function spread(now: Frame, dt: number) {
    const k = dt > 0 ? 1 - Math.exp(-8 * dt) : 0;
    for (let i = 0; i < now.clerks.length; i++) {
      let push = 0, crowd = 0; const a = spots[i + 1];
      for (let j = 0; j < now.clerks.length; j++) {
        if (i === j) continue; const b = spots[j + 1], dx = a.x - b.x, dz = Math.abs(a.y - b.y); if (dz > 0.75 || Math.abs(dx) > 0.66) continue;
        const k = (1 - Math.abs(dx) / 0.66) * (1 - dz / 0.75); push += (Math.abs(dx) > 0.02 ? Math.sign(dx) : i > j ? 1 : -1) * k; crowd += k;
      }
      // 三個以上擠一起，左右排不下，就再分前後兩排
      const p = crew[now.clerks[i].id]; p.nudgeX += (Math.max(-0.6, Math.min(0.6, push * 0.31)) - p.nudgeX) * k; p.nudgeZ += ((i % 2 ? 0.26 : -0.26) * Math.min(1, Math.max(0, crowd - 1)) - p.nudgeZ) * k;
    }
  }

  function draw(before: Frame, now: Frame, alpha: number, dt: number, at: Look) {
    if (!built || !shape || !floorNow || dead || lost) return;
    const started = performance.now(); dt = Math.min(dt, 0.1); time += dt; stage.u.uTime.value = still ? time * 0.25 : time; renderer.info.reset();
    if (now.scene !== sceneNow) { sceneNow = now.scene; construct(); }
    if (at.cut) { for (const p of Object.values(crew)) p.cut(); fx.clear(); }
    const w = floorNow.rows[0].length, h = floorNow.rows.length, night = sceneNow === 'closing', s = now.shopper, left = now.haggle;
    // 快結束時整個賣場的爆炸框一閃一閃地斷電
    const ending = left > 0 && left < Math.min(2, now.haggleFull * 0.35), want = left <= 0 ? 0 : ending && !still && Math.sin(time * 19) < 0 ? 0.25 : 1;
    haggle = at.cut ? want : damp(haggle, want, ending ? 22 : 7, dt); cheer = Math.max(0, cheer - dt); shake *= Math.exp(-7 * dt);

    const stopped = now.caughtBy !== null, last = haltT; haltT = stopped ? (haltT < 0 ? 0 : haltT + dt) : -1;
    between(before.shopper, s, alpha, spots[0]); now.clerks.forEach((c, i) => between(before.clerks[i] ?? c, c, alpha, spots[i + 1]));
    spread(now, dt);
    const by = stopped ? now.clerks.findIndex((c) => c.id === now.caughtBy) : -1, me = spots[0];
    if (by >= 0) {
      // 兩個人疊在同一格：各退半步面對面，才看得到東西怎麼塞過來
      const c = crew[now.caughtBy!], k = ramp(0, 0.14, haltT), dx = spots[by + 1].x - me.x, dz = spots[by + 1].y - me.y, cx = Math.round(me.x), cy = Math.round(me.y), open = (s: number) => tileAt(floorNow!, cx + s, cy) !== '#';
      const first = dx < -0.05 || (Math.abs(dx) <= 0.05 && me.x > w / 2) ? -1 : 1, side = open(first) ? first : open(-first) ? -first : 0; halt.t = away.t = haltT;
      // 直的走道左右是櫃子：改成店員站後面，從客人頭上遞過來
      if (side) { crew.shopper.nudgeX = -side * 0.42 * k; c.nudgeX = (side * 0.84 - dx) * k; c.nudgeZ = -dz * k; halt.toward = -side * 1.1; away.toward = side * 1.15; }
      else { crew.shopper.nudgeZ = 0.4 * k; c.nudgeX = -dx * k; c.nudgeZ = (-1.15 - dz) * k; halt.toward = 0; away.toward = 0.5; }
    } else { crew.shopper.nudgeX *= Math.exp(-10 * dt); crew.shopper.nudgeZ *= Math.exp(-10 * dt); }
    const drop = haltT < 0 ? 0 : haltT < 0.44 ? 1 : 1 - ramp(0.44, 0.62, haltT); if (last >= 0 && last < 0.62 && haltT >= 0.62) { fx.landed({ x: crew.shopper.x, y: crew.shopper.z }); crew.shopper.pop(-3); }
    crew.shopper.shopper(s, lerp(before.shopper.chew, s.chew, alpha), me.x, me.y, dt, by >= 0 ? away : none, now.phase === 'cleared' ? 'win' : cheer > 0 ? 'shout' : 'calm', drop);
    for (const t of torches) t.on = false; for (const id of CLERKS) present[id] = false;
    for (let i = 0; i < now.clerks.length; i++) {
      const c = now.clerks[i], p = crew[c.id], spot = spots[i + 1]; present[c.id] = true;
      if (i === by) p.clerk(c, spot.x, spot.y, dt, night, ending, halt); else { none.t = -1; p.clerk(c, spot.x, spot.y, dt, night, ending, none); }
      const t = torches[CLERKS.indexOf(c.id)]; t.yaw = p.yaw; t.x = p.x + Math.sin(p.yaw) * 0.5 + Math.cos(p.yaw) * 0.26; t.z = p.z + Math.cos(p.yaw) * 0.5 - Math.sin(p.yaw) * 0.26 + 0.05; t.y = 0.9; t.on = !stopped && (c.mood === 'work' || c.mood === 'stall' || c.mood === 'leaving');
    }
    guest.x = crew.shopper.x; guest.z = crew.shopper.z;
    if (by >= 0) { const f = fx.parcel, c = crew[now.caughtBy!]; f.who = now.caughtBy!; f.t = haltT; f.x = c.x; f.z = c.z; f.X = guest.x; f.Z = guest.z; } else fx.parcel.t = -1;
    look(at, me, dt); food(now, dt);

    const sp = now.special; special.visible = specialShade.visible = !!sp && !(sp.left < 2 && !still && Math.sin(time * 16) < 0);
    if (sp) {
      special.geometry = specialShade.geometry = specials[sp.kind] ?? specials[0]; if (!hadSpecial && dt > 0) fx.arrive(sp);
      special.position.set(sp.x, 0.05 + (still ? 0 : Math.abs(Math.sin(time * 3)) * 0.1), sp.y); special.rotation.y = still ? 0 : Math.sin(time * 1.4) * 0.3; specialShade.position.copy(special.position); specialShade.rotation.copy(special.rotation);
    }
    hadSpecial = !!sp; fx.update(dt, time, eye.pitch, at.xray);

    const px = Math.min(2.6, Math.max(1.5, (width / eye.dist) * 0.055)), cell = height / (2 * eye.dist * Math.tan((camera.fov * Math.PI) / 360)), close = eye.dist < home.dist / 1.5;
    edge.value.set((px * 2) / width, (px * 2) / height); edgeThin.value.copy(edge.value).multiplyScalar(0.42);
    const u = stage.u, men = stage.floorU.uMen.value as Vector4[], lit = Math.min(1, Math.max(0, (at.xray - 0.8) * 20));
    u.uXray.value = at.xray; u.uHaggle.value = haggle * (1 - at.xray); u.uDirect.value = tier === 2 ? 1 : 0;
    men[0].set(guest.x, guest.z, 1 + s.full * 0.5, 0);
    for (const h of heaps) { const g = shelf.get(h.kind)!; h.mesh.geometry = close ? (g.fine ??= atDetail(1.3, () => heapShape(h.kind))) : g.rough; }

    if (at.xray < 0.99 || !shadowed) { shadowed = true; const f = close && at.focus; stage.shadowMoving(shadows, f ? f.x : (w - 1) / 2, f ? f.y : (h - 1) / 2, f ? Math.max(5, 15 / f.zoom) : Math.hypot(w, h) * 0.5); }
    outlook(now, at); const lines = sight.update(now.clerks, guest, at, night, dt, floorNow, coupons(now, w), cell, time, out), beams = air.update(torches, guest, dt, (renderer.getPixelRatio() * height) / (2 * Math.tan((camera.fov * Math.PI) / 360)), at.xray, tier < 2), party = fest.update(time, dt, left > 0 ? 1 : 0, now.phase === 'cleared' || cheer > 0, at.xray);
    if (lines || beams || party) { renderer.autoClear = false; sight.render(renderer, flat); renderer.autoClear = true; stale = true; } else if (stale) { sight.clear(); stale = false; }
    u.uField.value = sight.texture;
    crew.shopper.uniforms.uLit.value = 1; CLERKS.forEach((id, i) => { crew[id].uniforms.uLit.value = lerp(1, 0.16 + 0.84 * sight.share[i], u.uSolo.value as number); men[i + 1].set(present[id] ? crew[id].x : -99, crew[id].z, 1, 0); crew[id].show(present[id], tier < 2, close); });
    crew.shopper.show(true, tier < 2, close);

    tint.copy(SKY).lerp(SEA, lit);
    if (reflect) { u.uDirect.value = 0; renderer.setClearColor(tint, 1); renderer.setRenderTarget(reflect); renderer.render(under, camera); }
    renderer.setClearColor(tint, 1); renderer.setRenderTarget(full); renderer.render(world, camera);
    if (full) {
      blur.uniforms.uMap.value = full.texture; blur.uniforms.uStep.value.set(1.15 / half[0].width, 0); stage.pass(blur, half[0]);
      blur.uniforms.uMap.value = half[0].texture; blur.uniforms.uStep.value.set(0, 1.15 / half[0].height); stage.pass(blur, half[1]);
      const top = 0.5 - tmp.set((w - 1) / 2, 0, shape === 'tall' && sceneNow === 'sale' ? -12 : -2.2).project(camera).y * 0.5, low = 0.5 - tmp.set((w - 1) / 2, 0, h + (shape === 'tall' ? 2.6 : 1.4)).project(camera).y * 0.5, m = mix.uniforms, near = at.focus ? 0.4 : 0;
      m.uMap.value = full.texture; m.uSoft.value = half[1].texture; m.uBand.value.set(1 - low - near * 0.3, 1 - top + near * 0.3, 0.22, 0.22); m.uVignette.value.copy(RIM);
      m.uBloom.value = lerp(night ? 0.5 : 0.035, 0.75, at.xray); stage.pass(mix, null);
    }
    renderer.setRenderTarget(null); drawn = true;

    if (dt > 0) {
      // 連續慢才降，一次卡頓不算；分頁剛回來的第一幀也不算
      const ms = Math.max(dt * 1000, performance.now() - started); slow = Math.max(0, slow + (ms > 23 ? 1 : -0.5)); if (++count > 40 && slow > 30 && tier < 2) lower();
    }
  }
  /** 誰瞄到畫面外面去了：那條線在哪裡離開畫面，牌子就貼在哪裡 */
  const beyond: Beyond[] = [], out = [false, false, false, false];
  /** 讓開客人時選了哪一邊：選定就不換，不然他貼著邊跑，牌子會一直從他身上跳過去 */
  const side: Record<ClerkId, number> = { jerky: 0, mochi: 0, milk: 0, orange: 0 };
  function outlook(now: Frame, at: Look) {
    beyond.length = 0; out.fill(false); if (at.xray < 0.5) return;
    const cell = height / (2 * eye.dist * Math.tan((camera.fov * Math.PI) / 360)), L = inset.left + 40, R = width - 40, T = inset.top + 34, you = project(now.shopper.x, now.shopper.y, 0.9);
    // 下緣不是整排都被佔掉：重播時只有中間有字幕，平常只有兩個角落有按鈕。手機窄，兩種都算整排
    const reel = !!(at.only || at.focus), open = (x: number) => (reel ? Math.abs(x - width / 2) > 290 : x > 330 && x < width - 330), low = Math.max(0, inset.bottom - (reel ? 40 : 0)), floor = (x: number) => height - (open(x) ? 0 : low);
    for (const c of now.clerks) {
      if (c.mood !== 'work' && c.mood !== 'stall') continue;
      const to = project(c.target.x, c.target.y, 0.9); if (Math.hypot(to.x - you.x, to.y - you.y) < cell) continue;
      if (to.x > cell * 0.7 && to.x < width - cell * 0.7 && to.y > cell * 1.3 && to.y < floor(to.x)) continue;
      // 回攤位的人瞄的是自己的攤位，假人收起來就好，不用指路
      out[CLERKS.indexOf(c.id)] = true; if (c.mood === 'stall' || (at.only && !at.only.includes(c.id))) continue;
      const from = c.via ? project(c.via.mid.x, c.via.mid.y) : project(now.shopper.x, now.shopper.y), spot: Beyond = { id: c.id, x: 0, y: 0, angle: 0 };
      const put = (B: number) => {
        let t = 1;
        if (from.x > L && from.x < R && from.y > T && from.y < B) for (const [a, b, low, high] of [[from.x, to.x, L, R], [from.y, to.y, T, B]]) { if (b < low) t = Math.min(t, (a - low) / (a - b)); if (b > high) t = Math.min(t, (high - a) / (b - a)); }
        spot.x = Math.min(R, Math.max(L, from.x + (to.x - from.x) * t)); spot.y = Math.min(B, Math.max(T, from.y + (to.y - from.y) * t));
      };
      put(height - 34); if (spot.y > height - low - 34 && !open(spot.x)) put(height - low - 34);
      // 沿著邊讓開：不蓋到你，兩塊牌子也不疊；誰的線在上面誰就在上面
      const k = spot.x <= L || spot.x >= R ? 'y' : 'x', near = (o: { x: number; y: number }) => Math.hypot(o.x - spot.x, o.y - spot.y) < 58;
      const [first, last] = k === 'x' ? [L, R] : [T, height - (open(spot.x) ? 0 : low) - 34], push = (o: { x: number; y: number }, way: number, far: number) => { const at = o[k] + way * far; if (at < first || at > last) way = -way; spot[k] = o[k] + way * far; return way; };
      let way = 0; if (near(you)) way = side[c.id] = push(you, side[c.id] || (to[k] > you[k] ? 1 : -1), 62); else side[c.id] = 0;
      for (const o of beyond) if (near(o)) push(o, way || (spot[k] < o[k] ? -1 : 1), 58);
      spot.angle = Math.atan2(to.y - spot.y, to.x - spot.x); beyond.push(spot);
    }
  }
  const gold: Spot[] = [], spare = Array.from({ length: 8 }, () => ({ x: 0, y: 0 }));
  function coupons(now: Frame, w: number) {
    gold.length = 0; for (let i = 0; i < slotTray.length && gold.length < spare.length; i++) if (slotTray[i] === 4 && now.food[i]) { const s = spare[gold.length]; s.x = i % w; s.y = (i / w) | 0; gold.push(s); }
    return gold;
  }

  function project(x: number, y: number, lift = 0) { const p = tmp.set(x, lift, y).project(camera); return { x: (p.x * 0.5 + 0.5) * width, y: (0.5 - p.y * 0.5) * height }; }

  function play(event: GameEvent) {
    if (!built || !floorNow) return;
    const me = { x: crew.shopper.x, y: crew.shopper.z };
    if (event.type === 'eat') { fx.eat(event.at, zoneAt(floorNow, event.at.x, event.at.y), me); crew.shopper.pop(1.1); }
    if (event.type === 'coupon') { fx.coupon(event.at); crew.shopper.pop(3.2); cheer = 1.6; shake = 0.7; }
    if (event.type === 'deal') { fx.deal(event.at, event.clerk, event.count); crew[event.clerk].pop(4); cheer = 0.9; shake = 0.35 + event.count * 0.15; }
    if (event.type === 'caught') { fx.caught(event.at); crew.shopper.pop(-4); crew[event.clerk].pop(3); shake = 1; }
    if (event.type === 'special') { fx.special(event.at, event.kind); crew.shopper.pop(2.4); cheer = 0.8; }
    if (event.type === 'turn') for (const id of CLERKS) crew[id].pop(event.to === 'scared' ? 4 : 2);
    if (event.type === 'fooled') crew[event.clerk].pop(1.4);
    if (event.type === 'trick') for (const id of event.clerks) { crew[id].pop(2.6); fx.nudge({ x: crew[id].x, y: crew[id].z }); }
    if (event.type === 'cleared') fx.cleared(me, floorNow.rows[0].length, floorNow.rows.length);
  }

  const photos = new Map<ClerkId, string>(); /** 畫過第一幀，貼圖與影子都上去了，大頭照才拍得到東西 */ let drawn = false;
  /** 大頭照：到場外用白天的光拍一張，再像貼紙一樣沿著輪廓留一圈白 */
  function portrait(id: ClerkId) {
    const done = photos.get(id); if (done || !drawn || dead || lost) return done ?? '';
    const BIG = 960, OUT = 320, FAR = 500, p = crew[id], u = stage.u, keep = { xray: u.uXray.value, direct: u.uDirect.value, haggle: u.uHaggle.value, wave: (u.uWave.value as Vector4).w };
    p.sit(FAR, { jerky: FACE.shout, mochi: FACE.look, milk: FACE.look, orange: FACE.sorry }[id], { jerky: 0.2, mochi: -0.16, milk: 0.14, orange: -0.18 }[id]); stage.setMood('day'); u.uXray.value = u.uHaggle.value = 0; u.uDirect.value = 1; (u.uWave.value as Vector4).w = 0;
    const booth = new World(), figure = new Mesh(p.detailed(), p.mesh.material), lens = new PerspectiveCamera(8.3, 1, 1, 40), film = new WebGLRenderTarget(BIG, BIG, { samples: 4 });
    figure.matrixAutoUpdate = false; figure.matrix.copy(p.mesh.matrix); figure.frustumCulled = false; booth.add(figure); lens.position.set(FAR, 1.5 + 14 * Math.sin(0.3), 14 * Math.cos(0.3)); lens.lookAt(FAR, 1.62, 0);
    renderer.setClearColor(0xffffff, 0); renderer.setRenderTarget(film); renderer.render(booth, lens); const px = new Uint8Array(BIG * BIG * 4); renderer.readRenderTargetPixels(film, 0, 0, BIG, BIG, px); renderer.setRenderTarget(null); film.dispose();
    stage.setMood(sceneNow); u.uXray.value = keep.xray; u.uDirect.value = keep.direct; u.uHaggle.value = keep.haggle; (u.uWave.value as Vector4).w = keep.wave;

    const sheet = () => { const c = document.createElement('canvas'); c.width = c.height = BIG; return c.getContext('2d')!; }, shot = sheet(), white = sheet(), flip = new ImageData(BIG, BIG);
    for (let y = 0; y < BIG; y++) flip.data.set(px.subarray((BIG - 1 - y) * BIG * 4, (BIG - y) * BIG * 4), y * BIG * 4);
    shot.putImageData(flip, 0, 0);
    // 胸口收成一道弧，貼紙的白邊才圍得起來
    shot.globalCompositeOperation = 'destination-in'; shot.beginPath(); shot.ellipse(BIG / 2, BIG * 0.4, BIG * 0.56, BIG * 0.54, 0, 0, Math.PI * 2); shot.rect(0, 0, BIG, BIG * 0.4); shot.fill();
    for (let i = 0; i < 40; i++) white.drawImage(shot.canvas, Math.cos((i / 40) * Math.PI * 2) * 20, Math.sin((i / 40) * Math.PI * 2) * 20);
    white.globalCompositeOperation = 'source-in'; white.fillStyle = '#fff'; white.fillRect(0, 0, BIG, BIG); white.globalCompositeOperation = 'source-over'; white.drawImage(shot.canvas, 0, 0);
    const out = document.createElement('canvas'); out.width = out.height = OUT; const c = out.getContext('2d')!; c.imageSmoothingQuality = 'high'; c.drawImage(white.canvas, 0, 0, OUT, OUT);
    const url = out.toDataURL('image/png'); photos.set(id, url); return url;
  }

  /** 太慢就降一級 */
  function lower() { tier = (tier + 1) as Tier; slow = count = 0; if (tier === 2) { stage.shrink(); shadowed = false; } resize(); }

  // 手機把背景分頁的繪圖資源收走：three 會把自己接回來，烤好的光照、影子是畫出來的，要重畫一次
  canvas.addEventListener('webglcontextlost', () => { lost = true; drawn = false; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; if (!built || dead) return; shadowed = false; targets(); construct(); warmUp(); });

  return {
    canvas, ready, beyond, embrace,
    load(floor, scene) { floorNow = floor; sceneNow = scene; eye.set = false; construct(); },
    draw, play, project,
    frame(next) { inset = { ...next }; if (!built) return; fit(); eye.set = false; },
    resize,
    portrait,
    destroy() {
      dead = true;
      if (built) {
        for (const p of Object.values(crew)) p.dispose(); sight.dispose(); air.dispose(); fest.dispose(); fx.dispose();
        for (const { mesh } of heaps) mesh.dispose(); for (const t of trays) { t.mesh.dispose(); t.shade.dispose(); }
        for (const g of [ground.geometry, solid.geometry, mirrored.geometry, glass.geometry, ...biteShapes, couponGeo, ...specials, ...[...shelf.values()].flatMap((s) => [s.rough, s.fine])]) g?.dispose();
        for (const m of [solid.material, mirrored.material, heapSkin, looseSkin, looseShade, blur, mix]) (m as ShaderMaterial | undefined)?.dispose();
        full?.dispose(); reflect?.dispose(); for (const t of half) t.dispose(); spill?.dispose(); stage.dispose();
      }
      renderer.dispose(); canvas.remove();
    },
  };
}
