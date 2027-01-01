/**
 * 看穿：地上四種筆觸的光條、瞄準的那一格、站在那一格上「他想像中的你」。
 * 同一份線畫兩次：一次畫在畫面上，一次畫進俯視的光照圖，海面、櫥櫃和人才會被線照亮。
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, CustomBlending, CylinderGeometry, DoubleSide, DynamicDrawUsage, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, RGBAFormat, Scene, ShaderMaterial, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';
import type { Clerk, ClerkId, Floor, Look } from '../types';
import { BEAM, lin } from './light';
import { isDesk, tileAt } from './mall';
import type { Crew } from './people';
import { FIELD, type Stage } from './shade';

const ORDER: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];
/** 四條線各走一條車道，疊在同一條走道也分得開。整組往上偏，才不會被下面那排櫥櫃擋住 */
const LANE = [[-0.25, -0.37], [-0.085, -0.205], [0.085, -0.035], [0.25, 0.135]] as const;
const MAX = 9000, FAR = 1e3;
const enum Kind { Path, Mark, Via, Bubble, Pool, Node }

const INK_VERTEX = /* glsl */ `
attribute vec4 data; attribute vec4 ink; varying vec4 vData, vInk; uniform float uFlat; uniform vec4 uFieldBox;
void main() { vData = data; vInk = ink; vec2 f = (position.xz - uFieldBox.xy) * uFieldBox.zw * 2. - 1.; gl_Position = uFlat > .5 ? vec4(f, 0., 1.) : projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const INK_FRAGMENT = /* glsl */ `
precision highp float; varying vec4 vData, vInk; uniform float uFlat, uTime, uShow, uFat, uSolo;
float body(float d, float w) { float e = fwidth(d) + .002; return smoothstep(w + e * .5, w - e * .5, abs(d)); }
/** 軟糖：中間最亮，左上一道白反光 */
vec3 candy(vec3 c, float d, float w) { float v = clamp(d / w, -1., 1.), b = sqrt(1. - v * v); return c * (.75 + 1.05 * b) + vec3(1.) * (smoothstep(.24, .0, abs(v + .3)) * .6 + b * b * .12); }
void main() {
  float d = vData.x, s = vData.y, kind = vData.z, n = vData.w, a = vInk.a; vec3 c = vInk.rgb, o = vec3(0.), white = vec3(1., .97, .92);
  if (kind < .5) { // 路。四個人四種筆觸，只看形狀也知道是誰
    float w = .078 * uFat, run = s * .55 - uTime * 1.15, pulse = smoothstep(.55, .95, fract(run)) * smoothstep(1., .97, fract(run));
    if (uFlat > .5) { gl_FragColor = vec4(c * exp(-d * d * 15.) * a * (1.1 + 1.3 * pulse), 1.); return; }
    if (n < .5) { // 肉乾姐：一條粗的直線，箭頭一直往前推
      float v = fract(s * 1.25 + abs(d) * 2.6 - uTime * 2.2); o = candy(c, d, w * 1.15) * body(d, w * 1.15) * 1.1 + white * body(d, w * .95) * smoothstep(.62, .7, v) * smoothstep(1., .92, v) * .9;
    } else if (n < 1.5) { // 麻糬妹：一顆一顆
      float q = (fract(s * 2.5 - uTime * 1.7) - .5) / 2.5, r = length(vec2(d, q)), R = .112 * uFat; o = candy(c, r * sign(d + .0001), R) * body(r, R) * 1.15 + c * body(d, w * .22) * .7;
    } else if (n < 2.5) { // 鮮乳哥：一格長、一格短
      float q = fract(s * .8 - uTime * .95) / .8, e = max(abs(q - .36) - .30, 0.), f = max(abs(q - .985) - .055, 0.); float r = min(length(vec2(d, e)), length(vec2(d, f))); o = candy(c, d, w * 1.05) * body(r, w * 1.05) * 1.2;
    } else { // 柳丁弟：抖抖的
      float k = d - sin(s * 15. - uTime * 11.) * .062 * uFat; o = candy(c, k, w * .72) * body(k, w * .72) * 1.25;
    }
    o += c * (exp(-d * d * 26.) * .42 + exp(-abs(d) * 6.) * .12) * (1. + pulse * .9) + white * pulse * body(d, w * .5) * .25;
  } else if (kind < 1.5) { // 瞄準的那一格：四個角咬住，裡面一圈一圈的漣漪
    vec2 p = vec2(d, s), q = abs(p); float r = max(q.x, q.y), l = length(p), R = .60 - .095 * mod(n, 4.), T = .05 * uFat;
    if (uFlat > .5) { gl_FragColor = vec4(c * (exp(-l * l * 2.) * 1.15 + exp(-l * l * .6) * .2) * a, 1.); return; }
    float beat = fract(uTime * .75 + n * .25), lock = R + .06 * exp(-beat * 6.);
    float frame = body(r - lock, T) * smoothstep(R * .36, R * .36 + .04, min(q.x, q.y));
    o = candy(c, r - lock, T) * frame * 1.5 + c * exp(-abs(r - lock) * 13.) * .28 * smoothstep(R * .2, R * .6, min(q.x, q.y));
    o += c * body(l - beat * R * 1.5, .014 + .01 * uFat) * (1. - beat) * (1. - beat) * 1.3 + c * exp(-l * l * 9.) * .5;
  } else if (kind < 2.5) { // 從同事身上拉過來的那條線：前半虛（借來的），後半實（自己延長的），兩截一樣長
    if (uFlat > .5) { gl_FragColor = vec4(c * exp(-d * d * 30.) * a * .3, 1.); return; }
    float w = .046 * uFat, k = n < .5 ? body(fract(s * 2.3 - uTime * 1.5) - .5, .3) : 1., bead = length(vec2(d, (fract(s * .28 - uTime * .55) - .5) / .28));
    o = candy(c, d, w) * body(d, w) * k * 1.25 + c * exp(-abs(d) * 9.) * .2 + white * body(bead, w * 1.8) * 1.3 + c * exp(-bead * bead * 30.) * .8;
  } else if (kind < 3.5) { // 柳丁弟的八格圈：一片攤在海上的大柳丁。n 帶著半徑，小數＝你在不在裡面
    vec2 p = vec2(d, s); float R = floor(n), in_ = fract(n) > .2 ? 1. : 0., l = length(p), t = atan(p.y, p.x) + uTime * .05, seg = abs(fract(t / 6.2831853 * 10.) - .5) * l * .628;
    float alarm = in_ * (.5 + .5 * sin(uTime * 7.));
    if (uFlat > .5) { gl_FragColor = vec4(c * exp(-abs(l - R) * 2.2) * (.3 + .35 * alarm) * a, 1.); return; }
    float peel = l - R, dash = body(fract(t / 6.2831853 * 60.) - .5, .33), w = .062 * uFat;
    o = candy(c, peel, w) * body(peel, w) * dash * (.85 + .5 * alarm) + c * body(peel + .3, .022) * .4 + c * exp(-abs(peel) * 5.) * (.14 + .2 * alarm);
    o += c * smoothstep(R - .3, R - .36, l) * smoothstep(1.4, 4., l) * smoothstep(.045, .015, seg) * .16;
  } else if (kind < 4.5) { float l = length(vec2(d, s)); gl_FragColor = vec4(uFlat > .5 ? c * exp(-l * l * n) * a : vec3(0.), 1.); return; }
  else { // 線的中點：前後兩截一樣長，靠它看出來
    float l = length(vec2(d, s)); if (uFlat > .5) discard; o = candy(white, l - .17, .045) * body(l - .17, .045) + c * body(l, .085) * 1.6 + c * exp(-l * l * 16.) * .5;
  }
  gl_FragColor = vec4(o * a * uShow, 1.);
}`;

/** 想像中的你：全息的搪膠人，看得出帽子和臉，一條一條的掃描線往上跑 */
const GHOST_FRAGMENT = /* glsl */ `
uniform vec3 uTone; uniform float uShow, uTime; uniform sampler2D uAtlas, uFaces; uniform vec2 uFace; varying vec3 vP, vN; varying vec2 vUv; varying vec4 vTint, vMat; varying float vAo, vEdge;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP), paint = vTint.a < .5 ? texture(uFaces, vUv + uFace).rgb : texture(uAtlas, vUv).rgb;
  float lum = dot(pow(vTint.rgb, vec3(2.2)) * paint, vec3(.34, .5, .16)), f = pow(1. - abs(dot(N, V)), 1.8), lit = .45 + .75 * max(dot(N, normalize(vec3(-.3, .75, .55))), 0.);
  float scan = .78 + .22 * sin(vP.y * 46. - uTime * 6.), sweep = smoothstep(.12, .0, abs(fract(vP.y * .4 - uTime * .45) - .5)) * .5;
  vec3 c = uTone * (.10 + 1.15 * sqrt(lum) * lit) * scan + uTone * (f * 1.5 + sweep) + vec3(1.) * (f * f * .5 + lum * lum * .22);
  gl_FragColor = vec4(c * uShow, .78 * uShow);
}`;

export function createSight(stage: Stage, world: Scene, crew: Crew) {
  const position = new Float32Array(MAX * 3), data = new Float32Array(MAX * 4), ink = new Float32Array(MAX * 4), g = new BufferGeometry();
  const attrs = [new BufferAttribute(position, 3), new BufferAttribute(data, 4), new BufferAttribute(ink, 4)];
  attrs.forEach((a, i) => { a.setUsage(DynamicDrawUsage); g.setAttribute(['position', 'data', 'ink'][i], a); });
  let n = 0;
  const show = { value: 0 }, fat = { value: 1 };
  const line = (flat: number, strength: { value: number }, depthTest: boolean) => new ShaderMaterial({ vertexShader: INK_VERTEX, fragmentShader: INK_FRAGMENT, uniforms: { uTime: stage.u.uTime, uFieldBox: stage.u.uFieldBox, uSolo: stage.u.uSolo, uShow: strength, uFat: fat, uFlat: { value: flat } }, blending: AdditiveBlending, transparent: true, depthTest, depthWrite: false, side: DoubleSide });
  // 被櫥櫃擋住的那一段也看得到，只是淡一點：畫兩次，一次認深度、一次不認
  const near = { value: 0 }, through = { value: 0 }, mesh = new Mesh(g, line(0, near, true)), hidden = new Mesh(g, line(0, through, false));
  for (const m of [hidden, mesh]) { m.frustumCulled = false; m.renderOrder = 3; world.add(m); }

  // 俯視的光照圖。有 mipmap，海面才有得查「遠一點的光」
  const target = new WebGLRenderTarget(FIELD.w * 10, FIELD.h * 10, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true });
  const flatScene = new Scene(), flatMesh = new Mesh(g, line(1, show, false)); flatMesh.frustumCulled = false; flatScene.add(flatMesh);

  const ghosts = ORDER.map((id) => {
    const parts = { value: crew.shopper.parts }, strength = { value: 0 }, face = { value: crew.shopper.uniforms.uFace.value }, extra = { uParts: parts, uTone: { value: lin(BEAM[id], 1.1) }, uShow: strength, uFace: face, uChew: { value: 0 } };
    const skin = stage.toy('rig', extra), mask = stage.toy('rig', extra);
    // 深度往鏡頭靠一格：站在櫃子裡的時候，上半身不會被自己腳下那個櫃子吃掉
    for (const m of [skin, mask]) m.vertexShader = m.vertexShader.replace('gl_Position = projectionMatrix * viewMatrix * w;', 'gl_Position = projectionMatrix * viewMatrix * w; vec4 fore = viewMatrix * w; fore.z += 1.1; fore = projectionMatrix * fore; gl_Position.z = fore.z / fore.w * gl_Position.w;');
    skin.fragmentShader = `precision highp float;${GHOST_FRAGMENT}`; skin.transparent = true; skin.depthWrite = false; skin.blending = CustomBlending; skin.blendSrc = OneFactor; skin.blendDst = OneMinusSrcAlphaFactor;
    mask.fragmentShader = 'void main() { gl_FragColor = vec4(0.); }'; mask.colorWrite = false;
    const pair = [new Mesh(crew.shopper.geometry, mask), new Mesh(crew.shopper.geometry, skin)];
    pair.forEach((m, i) => { m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 6.4 + i * 0.1; m.visible = false; world.add(m); });
    return { pair, parts, strength, face, x: NaN, z: NaN, y: 0 };
  });

  // 只講一個人的時候：天花板打下來一盞追蹤燈
  const coneShape = new CylinderGeometry(0.22, 1.05, 11, 40, 1, true).translate(0, 5.5, 0);
  const cones = ORDER.map((id) => {
    const m = new Mesh(coneShape, new ShaderMaterial({
      uniforms: { uTone: { value: lin(BEAM[id], 0.25).add(lin('#fff2d8', 0.75)) }, uShow: { value: 0 } }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: 'varying vec3 vP, vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 uTone; uniform float uShow; varying vec3 vP, vN; void main() { float e = abs(normalize((viewMatrix * vec4(vN, 0.)).xyz).z); gl_FragColor = vec4(uTone * pow(e, 2.4) * smoothstep(10.5, 0., vP.y) * smoothstep(0., .5, vP.y + .2) * uShow * .62, 1.); }',
    }));
    m.frustumCulled = false; m.renderOrder = 7; m.visible = false; world.add(m); return m;
  });

  const tone = ORDER.map((id) => lin(BEAM[id], 1.25)), share = [0, 0, 0, 0], GUEST = lin('#fff0c8'), MOON = lin('#cfe0ff'), GOLD = lin('#ffc23a'), LAMP = lin('#ffe9c4');
  const put = (x: number, y: number, z: number, d: number, s: number, kind: number, phase: number, c: Vector3, a: number) => {
    const i = n * 3, j = n * 4; position[i] = x; position[i + 1] = y; position[i + 2] = z;
    data[j] = d; data[j + 1] = s; data[j + 2] = kind; data[j + 3] = phase; ink[j] = c.x; ink[j + 1] = c.y; ink[j + 2] = c.z; ink[j + 3] = a; n++;
  };
  const plate = (x: number, y: number, z: number, r: number, kind: number, phase: number, c: Vector3, a: number) => {
    if (n + 6 > MAX || a < 0.002) return;
    put(x - r, y, z - r, -r, -r, kind, phase, c, a); put(x + r, y, z - r, r, -r, kind, phase, c, a); put(x - r, y, z + r, -r, r, kind, phase, c, a);
    put(x - r, y, z + r, -r, r, kind, phase, c, a); put(x + r, y, z - r, r, -r, kind, phase, c, a); put(x + r, y, z + r, r, r, kind, phase, c, a);
  };
  /** 折線暫存：原始的點、圓過角的點 */
  const rx = new Float32Array(20), rz = new Float32Array(20), ox = new Float32Array(160), oy = new Float32Array(160), oz = new Float32Array(160); let raw = 0, run = 0;
  const point = (x: number, y: number, z: number) => { ox[run] = x; oy[run] = y; oz[run++] = z; };
  /** 把 ox/oy/oz 裡的折線變成一條帶子；reach 之後淡掉 */
  function ribbon(half: number, kind: number, phase: number, c: Vector3, a: number, s: number, reach: number, fall: number) {
    let lx = 0, lz = 0, la = 0;
    for (let i = 0; i < run; i++) {
      const p = Math.max(0, i - 1), q = Math.min(run - 1, i + 1), dx = ox[q] - ox[p], dz = oz[q] - oz[p], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * half, nz = (dx / l) * half;
      const e = i ? s + Math.hypot(ox[i] - ox[i - 1], oz[i] - oz[i - 1]) : s, b = a * Math.min(1, Math.max(0, reach - e)) * (1 - fall * Math.min(1, e / 12));
      if (i && n + 6 <= MAX) {
        const X = ox[i - 1], Y = oy[i - 1], Z = oz[i - 1];
        put(X - lx, Y, Z - lz, -half, s, kind, phase, c, la); put(X + lx, Y, Z + lz, half, s, kind, phase, c, la); put(ox[i] - nx, oy[i], oz[i] - nz, -half, e, kind, phase, c, b);
        put(ox[i] - nx, oy[i], oz[i] - nz, -half, e, kind, phase, c, b); put(X + lx, Y, Z + lz, half, s, kind, phase, c, la); put(ox[i] + nx, oy[i], oz[i] + nz, half, e, kind, phase, c, b);
      }
      lx = nx; lz = nz; la = b; s = e;
    }
    return s;
  }
  /** rx/rz 的格子 → 走在自己那條車道、轉角收圓 */
  function soften(i: number) {
    run = 0; const [ax, az] = LANE[i], y = 0.05;
    for (let k = 0; k < raw; k++) {
      const x = rx[k] + ax, z = rz[k] + az;
      if (!k || k === raw - 1) { point(x, y, z); continue; }
      const px = rx[k - 1] - rx[k], pz = rz[k - 1] - rz[k], qx = rx[k + 1] - rx[k], qz = rz[k + 1] - rz[k];
      if (Math.abs(px * qz - pz * qx) < 0.01) { point(x, y, z); continue; }
      const lp = Math.hypot(px, pz), lq = Math.hypot(qx, qz), a = Math.min(0.32, lp * 0.9) / lp, b = Math.min(0.32, lq * 0.5) / lq;
      for (let t = 0; t <= 5; t++) { const v = t / 5, w = 1 - v; point(x + w * w * px * a + v * v * qx * b, y, z + w * w * pz * a + v * v * qz * b); }
    }
  }
  /** 那一格的地面多高：櫃子上、服務台上、還是地上 */
  const ground = (floor: Floor, x: number, y: number) => (tileAt(floor, x, y) !== '#' ? 0.05 : isDesk(floor, x, y) ? 0.62 : 0.98);

  return {
    flat: flatScene, texture: target.texture,
    /** 每個人現在該多亮：only 沒點到的退成暗影 */
    share,
    update(clerks: readonly Clerk[], me: { x: number; z: number }, look: Look, night: boolean, dt: number, floor: Floor, coupons: readonly { x: number; y: number }[], cellPx: number, time: number, /** 瞄到畫面外面的，假人不站了 */ out: readonly boolean[]) {
      n = 0; const k = look.xray, lit = Math.min(1, Math.max(0, (k - 0.62) / 0.36)), ease = lit * lit * (3 - 2 * lit), solo = look.only && look.only.length ? 1 : 0, follow = dt > 0 ? 1 - Math.exp(-9 * dt) : 0;
      show.value = 1; near.value = 0.72 * ease; through.value = 0.4 * ease; fat.value = Math.min(1.5, Math.max(1, 30 / cellPx));
      stage.u.uSolo.value += ((ease > 0 ? solo : 0) - stage.u.uSolo.value) * (look.cut ? 1 : follow); const alone = stage.u.uSolo.value as number;
      if (k > 0.01 || night) {
        plate(me.x, 0, me.z, 2.6, Kind.Pool, night && k < 0.5 ? 1.5 : 1.6, night && k < 0.5 ? MOON : GUEST, night ? 0.3 + 0.35 * k : 0.7 * k);
        for (const c of coupons) plate(c.x, 0, c.y, 2, Kind.Pool, 2.2, GOLD, (night ? 0.5 : 0) + (0.55 * (1 - 0.6 * alone) - (night ? 0.5 : 0)) * k);
      }
      for (let i = 0; i < 4; i++) { ghosts[i].pair[0].visible = ghosts[i].pair[1].visible = false; cones[i].visible = false; }
      for (const c of clerks) {
        const i = ORDER.indexOf(c.id), ghost = ghosts[i], spot = crew[c.id], chosen = !look.only || look.only.includes(c.id);
        share[i] += ((chosen ? 1 : 0) - share[i]) * (look.cut ? 1 : follow);
        const on = ease * (0.07 + 0.93 * share[i]), duty = c.mood === 'work' || c.mood === 'stall' || c.mood === 'leaving';
        if (night || k > 0.01) plate(spot.x, 0, spot.z, 2.2, Kind.Pool, 2, tone[i], (night ? 0.22 : 0) * (1 - k) + k * 0.75 * (0.15 + 0.85 * share[i]) * (1 + 0.5 * alone));
        if (ease <= 0.001) continue;
        if (alone > 0.01 && share[i] > 0.02) {
          cones[i].visible = true; cones[i].position.set(spot.x, 0, spot.z); (cones[i].material as ShaderMaterial).uniforms.uShow.value = alone * share[i] * ease;
          plate(spot.x, 0, spot.z, 1.6, Kind.Pool, 3, LAMP, 2.1 * alone * share[i] * ease);
        }
        if (!duty) continue;
        const working = c.mood !== 'stall', bold = on * (1 + 0.35 * alone * share[i]);
        if (c.order === 'shy' && working) { const inside = Math.hypot(me.x - spot.x, me.z - spot.z) <= 8; plate(spot.x, 0.04, spot.z, 8.6, Kind.Bubble, inside ? 8.5 : 8, tone[i], (inside ? 0.95 : 0.6) * bold); }
        // 路：穿電梯的地方斷開
        const reach = ease * 14; let s = 0; raw = 0; rx[raw] = spot.x; rz[raw++] = spot.z;
        for (const p of c.path) {
          const gap = Math.hypot(p.x - rx[raw - 1], p.y - rz[raw - 1]); if (gap < 0.05) continue;
          if (gap > 1.6) { if (raw > 1) { soften(i); s = ribbon(0.5, Kind.Path, i, tone[i], bold, s, reach, 0.5); } raw = 0; }
          rx[raw] = p.x; rz[raw++] = p.y;
        }
        if (raw > 1) { soften(i); ribbon(0.5, Kind.Path, i, tone[i], bold, s, reach, 0.5); }

        const X = c.target.x, Z = c.target.y, high = ground(floor, X, Z);
        plate(X, high, Z, 1.1, Kind.Mark, i, tone[i], bold);
        if (c.via) {
          // 線頭綁在那位同事身上，不是他踩的那一格，走起來才不會一跳一跳
          const mate = clerks.find((o) => o.id !== c.id && Math.hypot(o.x - c.via!.from.x, o.y - c.via!.from.y) < 0.8), m = mate ? crew[mate.id] : null, j = mate ? ORDER.indexOf(mate.id) : i, mx = c.via.mid.x, mz = c.via.mid.y, my = ground(floor, mx, mz) + 0.03;
          run = 0; point(m ? m.x : c.via.from.x, 0.08, m ? m.z : c.via.from.y); point(mx, my, mz); ribbon(0.36, Kind.Via, 0, tone[j], bold, 0, FAR, 0);
          run = 0; point(mx, my, mz); point(X, high + 0.03, Z); ribbon(0.36, Kind.Via, 1, tone[i], bold, 0, FAR, 0);
          plate(mx, my + 0.02, mz, 0.5, Kind.Node, 0, tone[i], bold);
        }
        // 瞄準的就是你本人時不必再站一個；要躲回攤位的，站的是他自己
        const self = Math.hypot(X - me.x, Z - me.z) < 1.2, home = floor.stalls[c.id].x === X && floor.stalls[c.id].y === Z;
        if ((self && !home) || out[i]) { ghost.x = NaN; continue; }
        const body = home ? spot : crew.shopper, t = dt > 0 ? 1 - Math.exp(-26 * dt) : 0;
        if (Number.isNaN(ghost.x) || look.cut || Math.hypot(ghost.x - X, ghost.z - Z) > 9) { ghost.x = X; ghost.z = Z; ghost.y = high; }
        ghost.x += (X - ghost.x) * t; ghost.z += (Z - ghost.z) * t; ghost.y += (high - ghost.y) * t;
        ghost.parts.value = body.parts; ghost.face.value = body.uniforms.uFace.value; ghost.strength.value = Math.min(1, bold) * (home ? 0.6 : 0.95);
        for (const m of ghost.pair) { m.visible = true; m.geometry = body.geometry; m.matrix.copy(body.mesh.matrix).setPosition(ghost.x, ghost.y + 0.05 + Math.sin(time * 2.2 + i) * 0.04, ghost.z + 0.1); }
      }
      g.setDrawRange(0, n); mesh.visible = hidden.visible = ease > 0.001 && n > 0;
      for (const a of attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
      return n > 0;
    },
    render(renderer: WebGLRenderer, camera: OrthographicCamera) { const keep = stage.u.uField.value; stage.u.uField.value = null; stage.clearTo(target); flatMesh.visible = n > 0; renderer.render(flatScene, camera); stage.u.uField.value = keep; },
    clear() { stage.clearTo(target); },
    dispose() { g.dispose(); coneShape.dispose(); target.dispose(); for (const m of [mesh, hidden, flatMesh, ...cones, ...ghosts.flatMap((x) => x.pair)]) (m.material as ShaderMaterial).dispose(); },
  };
}
