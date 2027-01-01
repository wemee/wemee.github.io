/**
 * 看穿：地上的軟糖光條、瞄準的那一格、店員想像中的你。
 * 同一份幾何畫兩次：一次畫在畫面上，一次畫進俯視的小張光照圖，櫥櫃和人才會被線照亮。
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DataTexture, DynamicDrawUsage, HalfFloatType, LinearFilter, Matrix4, Mesh, OrthographicCamera, RGBAFormat, RedFormat, Scene, ShaderMaterial, UnsignedByteType, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';
import type { Clerk, ClerkId, Floor, Look, Spot } from '../types';
import { BEAM, lin } from './light';
import { tileAt } from './mall';
import type { Person } from './people';
import { FIELD, PARTS, type Stage } from './shade';

const ORDER: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];
/** 四條線各走一線道，疊在同一條走道也分得開 */
const LANE = [-0.3, -0.1, 0.1, 0.3];
const MAX = 9000;
const enum Kind { Path, Ring, Via, Bubble, Spot }

const INK_VERTEX = /* glsl */ `
attribute vec4 data; attribute vec4 ink; varying vec4 vData, vInk; uniform float uFlat; uniform vec4 uFieldBox;
void main() { vData = data; vInk = ink; vec2 f = (position.xz - uFieldBox.xy) * uFieldBox.zw * 2. - 1.; gl_Position = uFlat > .5 ? vec4(f, 0., 1.) : projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const INK_FRAGMENT = /* glsl */ `
precision highp float; varying vec4 vData, vInk; uniform float uFlat, uTime, uShow;
float tube(float d, float w) { return 1. - smoothstep(w * .82, w, abs(d)); }
vec3 candy(vec3 c, float d, float w) { float v = clamp(d / w, -1., 1.), b = sqrt(1. - v * v); return c * (.6 + .95 * b) + vec3(1.) * (smoothstep(.2, .0, abs(v + .34)) * .55 + b * b * .05); }
void main() {
  float d = vData.x, s = vData.y, kind = vData.z, n = vData.w, a = vInk.a; vec3 c = vInk.rgb, o = vec3(0.);
  if (kind < .5) { // 路
    float glow = exp(-abs(d) * 7.5);
    if (uFlat > .5) { gl_FragColor = vec4(c * exp(-d * d * 16.) * a * 1.15, 1.); return; }
    float w = .084, run = s * 1.15 - uTime * 2.1, pulse = .78 + .75 * smoothstep(.5, 1., fract(run));
    if (n < .5) { float k = smoothstep(.0, .08, abs(fract(s * 1.9 + abs(d) * 1.6 - uTime * 2.4) - .5) - .07); o = candy(c, d, w) * tube(d, w) * mix(.32, 1.2, k); }
    else if (n < 1.5) { float q = (fract(s * 2.9 - uTime * 2.) - .5) / 2.9; float r = length(vec2(d, q)); o = candy(c, r * sign(d), .112) * (1. - smoothstep(.1, .112, r)) * 1.1 + c * tube(d, .022) * .7; }
    else if (n < 2.5) { float e = abs(d) - .066; o = candy(c, e, .038) * tube(e, .038) * pulse * 1.15; }
    else { float k = smoothstep(.02, .06, .5 - abs(fract(s * 1.9 - uTime * 1.6) - .5) - .12); o = candy(c, d, w) * tube(d, w) * k * 1.1; }
    o += c * glow * .15;
  } else if (kind < 1.5) { // 瞄準的那一格
    vec2 p = vec2(d, s); float r = length(p), t = atan(p.y, p.x), R = .66 - .115 * n;
    if (uFlat > .5) { gl_FragColor = vec4(c * exp(-r * r * 2.2) * a * .9, 1.); return; }
    float beat = fract(uTime * .8 + n * .25);
    float cut = smoothstep(.0, .09, abs(sin(t * 2. + uTime * 1.3 * (mod(n, 2.) < .5 ? 1. : -1.))) - .22);
    o = candy(c, r - R, .05) * tube(r - R, .05) * cut * 1.25 + c * exp(-abs(r - R) * 11.) * .35;
    o += c * tube(r - mix(.1, R, beat), .018) * (1. - beat) * .7 + c * smoothstep(.2, .0, r) * .25;
  } else if (kind < 2.5) { // 從肉乾姐拉過來、再延長一倍：前半虛、後半實
    if (uFlat > .5) { gl_FragColor = vec4(c * exp(-d * d * 30.) * a * .25, 1.); return; }
    float k = n < .5 ? smoothstep(.0, .05, .5 - abs(fract(s * 2.2 - uTime * 1.5) - .5) - .16) : 1.;
    o = candy(c, d, .05) * tube(d, .05) * k * 1.1 + c * exp(-abs(d) * 10.) * .22;
  } else if (kind < 3.5) { // 柳丁弟的八格圈：一片攤在地上的大柳丁
    vec2 p = vec2(d, s); float r = length(p), t = atan(p.y, p.x), seg = abs(fract(t / 6.2831853 * 10. + .5) - .5) * r * .628;
    if (uFlat > .5) { gl_FragColor = vec4(c * (exp(-abs(r - n) * 2.4) * .35) * a, 1.); return; }
    float in_ = 1. - smoothstep(n - .34, n - .3, r);
    o = candy(c, r - n, .07) * tube(r - n, .055) * .6 + c * tube(r - n + .26, .022) * .45 + c * exp(-abs(r - n) * 6.) * .2;
    o += c * in_ * smoothstep(1.2, 3.2, r) * (1. - smoothstep(.015, .04, seg)) * .17;
  } else { // 圓光
    float r = length(vec2(d, s)); o = uFlat > .5 ? c * exp(-r * r * n) * a : vec3(0.); gl_FragColor = vec4(o, 1.); return;
  }
  gl_FragColor = vec4(o * a * uShow, 1.);
}`;

const TORCH_FRAGMENT = /* glsl */ `
precision highp float; varying vec4 vData, vInk; uniform sampler2D uWall; uniform vec4 uFieldBox; varying vec2 vWorld;
void main() {
  // 沿著光路往回走，撞到櫥櫃就是暗的：手電筒轉過轉角之前照不到你
  vec2 from = vData.zw, to = vWorld, d = to - from; float l = length(d); vec2 n = d / max(l, 1e-3);
  float side = dot(n, normalize(vInk.xy)); if (side < .5) discard;
  float seen = 1.; for (int i = 1; i <= 18; i++) { vec2 q = mix(from, to, float(i) / 19.); seen = min(seen, 1. - texture2D(uWall, (q - uFieldBox.xy) * uFieldBox.zw).r); }
  float angle = acos(clamp(side, -1., 1.)), cone = smoothstep(.44, .34, angle), ring = .82 + .3 * smoothstep(.07, .0, abs(angle - .29)) + .5 * smoothstep(.16, .0, angle);
  float reach = smoothstep(8.5, 4., l) / (1. + l * .08) * smoothstep(.2, .5, l);
  gl_FragColor = vec4(vec3(1., .80, .42) * cone * ring * reach * smoothstep(.25, .8, seen) * 4.2, 1.);
}`;

const GHOST_FRAGMENT = /* glsl */ `
uniform vec3 uTone; uniform float uShow, uTime; varying vec3 vP, vN; varying vec2 vUv; varying vec4 vTint, vMat; varying float vAo;
void main() { vec3 N = normalize(vN), V = normalize(cameraPosition - vP); float f = pow(1. - abs(dot(N, V)), 1.6), line = .72 + .28 * sin(vP.y * 42. - uTime * 5.);
  gl_FragColor = vec4(uTone * (f * 1.25 + .10) * line * uShow, 1.); }`;

export function createSight(stage: Stage, world: Scene, shopper: Person) {
  const position = new Float32Array(MAX * 3), data = new Float32Array(MAX * 4), ink = new Float32Array(MAX * 4);
  const g = new BufferGeometry();
  const attrs = [new BufferAttribute(position, 3), new BufferAttribute(data, 4), new BufferAttribute(ink, 4)];
  attrs.forEach((a, i) => { a.setUsage(DynamicDrawUsage); g.setAttribute(['position', 'data', 'ink'][i], a); });
  let n = 0;
  const show = { value: 0 }, wall = { value: null as DataTexture | null };
  const shared = { uTime: stage.u.uTime, uFieldBox: stage.u.uFieldBox, uShow: show };
  const line = (flat: number) => new ShaderMaterial({ vertexShader: INK_VERTEX, fragmentShader: INK_FRAGMENT, uniforms: { ...shared, uFlat: { value: flat } }, blending: AdditiveBlending, transparent: flat === 1, depthTest: false, depthWrite: false, side: 2 });
  const mesh = new Mesh(g, line(0)); mesh.frustumCulled = false; mesh.renderOrder = 3; world.add(mesh);

  // 俯視的光照圖
  const target = new WebGLRenderTarget(FIELD.w * 8, FIELD.h * 8, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  stage.u.uField.value = target.texture;
  const flatScene = new Scene(), flatMesh = new Mesh(g, line(1)); flatMesh.frustumCulled = false; flatScene.add(flatMesh);
  const torchG = new BufferGeometry(), tp = new Float32Array(4 * 6 * 3), td = new Float32Array(4 * 6 * 4), ti = new Float32Array(4 * 6 * 4);
  torchG.setAttribute('position', new BufferAttribute(tp, 3).setUsage(DynamicDrawUsage)); torchG.setAttribute('data', new BufferAttribute(td, 4).setUsage(DynamicDrawUsage)); torchG.setAttribute('ink', new BufferAttribute(ti, 4).setUsage(DynamicDrawUsage));
  const torch = new Mesh(torchG, new ShaderMaterial({ vertexShader: 'varying vec2 vWorld;' + INK_VERTEX.replace('void main() {', 'void main() { vWorld = position.xz;'), fragmentShader: TORCH_FRAGMENT, uniforms: { ...shared, uFlat: { value: 1 }, uWall: wall }, blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, side: 2 }));
  torch.frustumCulled = false; flatScene.add(torch);

  // 店員想像中的客人：站在他瞄準的那一格
  const pose = Array.from({ length: PARTS }, () => new Matrix4());
  const ghosts = ORDER.map((id) => {
    const m = stage.toy('rig', { uParts: { value: pose }, uTone: { value: lin(BEAM[id], 1.35) }, uShow: { value: 0 }, uChew: { value: 0 } });
    m.fragmentShader = `precision highp float;${GHOST_FRAGMENT}`; m.blending = AdditiveBlending; m.depthTest = false; m.depthWrite = false;
    const mesh = new Mesh(shopper.geometry, m); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; world.add(mesh); return mesh;
  });
  const seen = ORDER.map(() => ({ x: NaN, z: NaN, show: 0 }));

  const color = ORDER.map((id) => lin(BEAM[id], 1.25));
  const quad = (c: { x: number; y: number; z: number }[], d: number[][], kind: number, phase: number, tone: Vector3, a: number[]) => {
    if (n + 6 > MAX) return;
    for (const i of [0, 1, 2, 2, 1, 3]) {
      position.set([c[i].x, c[i].y, c[i].z], n * 3); data.set([d[i][0], d[i][1], kind, phase], n * 4); ink.set([tone.x, tone.y, tone.z, a[i]], n * 4); n++;
    }
  };
  const plate = (x: number, z: number, r: number, kind: number, phase: number, tone: Vector3, a: number, y = 0.03) =>
    quad([{ x: x - r, y, z: z - r }, { x: x + r, y, z: z - r }, { x: x - r, y, z: z + r }, { x: x + r, y, z: z + r }], [[-r, -r], [r, -r], [-r, r], [r, r]], kind, phase, tone, [a, a, a, a]);
  const ribbon = (pts: Vector3[], half: number, kind: number, phase: number, tone: Vector3, alpha: (s: number) => number, s0 = 0) => {
    let s = s0;
    const side = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [-(b.z - a.z) / l, (b.x - a.x) / l]; });
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], l = a.distanceTo(b), [ax, az] = side[i], [bx, bz] = side[i + 1], e = s + l;
      quad([{ x: a.x - ax * half, y: a.y, z: a.z - az * half }, { x: a.x + ax * half, y: a.y, z: a.z + az * half }, { x: b.x - bx * half, y: b.y, z: b.z - bz * half }, { x: b.x + bx * half, y: b.y, z: b.z + bz * half }],
        [[-half, s], [half, s], [-half, e], [half, e]], kind, phase, tone, [alpha(s), alpha(s), alpha(e), alpha(e)]);
      s = e;
    }
    return s;
  };
  /** 格子路徑 → 走在自己那一道、轉角收圓的折線；穿電梯就斷開 */
  const smooth = (spots: Spot[], lane: number): Vector3[][] => {
    const runs: Spot[][] = [[]];
    spots.forEach((s, i) => { if (i && Math.hypot(s.x - spots[i - 1].x, s.y - spots[i - 1].y) > 1.6) runs.push([]); runs.at(-1)!.push(s); });
    return runs.filter((r) => r.length > 1).map((r) => {
      const at = (s: Spot) => new Vector3(s.x + lane, 0.05, s.y + lane), out = [at(r[0])];
      for (let i = 1; i < r.length - 1; i++) {
        const a = at(r[i - 1]), b = at(r[i]), c = at(r[i + 1]), ab = a.clone().sub(b), cb = c.clone().sub(b);
        if (ab.clone().cross(cb).length() < 0.01) { out.push(b); continue; }
        const k = 0.3, p = b.clone().addScaledVector(ab.normalize(), Math.min(k, a.distanceTo(b) / 2)), q = b.clone().addScaledVector(cb.normalize(), k);
        for (let t = 0; t <= 5; t++) { const u = t / 5; out.push(p.clone().multiplyScalar((1 - u) ** 2).addScaledVector(b, 2 * u * (1 - u)).addScaledVector(q, u * u)); }
      }
      out.push(at(r.at(-1)!)); return out;
    });
  };

  return {
    texture: target.texture,
    load(floor: Floor) {
      const K = 8, w = FIELD.w * K, h = FIELD.h * K, d = new Uint8Array(w * h);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const x = FIELD.x + (i + 0.5) / K, y = FIELD.z + (j + 0.5) / K, cx = Math.round(x), cy = Math.round(y);
        if (tileAt(floor, cx, cy) !== '#') continue;
        const gx = x - cx, gy = y - cy, near = (dx: number, dy: number) => tileAt(floor, cx + dx, cy + dy) === '#';
        if ((gx < -0.37 && !near(-1, 0)) || (gx > 0.37 && !near(1, 0)) || (gy < -0.37 && !near(0, -1)) || (gy > 0.37 && !near(0, 1))) continue;
        d[j * w + i] = 255;
      }
      wall.value?.dispose(); wall.value = new DataTexture(d, w, h, RedFormat, UnsignedByteType); wall.value.minFilter = wall.value.magFilter = LinearFilter; wall.value.unpackAlignment = 1; wall.value.needsUpdate = true;
    },
    update(clerks: Clerk[], where: Record<ClerkId, { x: number; z: number; yaw: number }>, me: { x: number; z: number }, look: Look, night: boolean, dt: number, floor: Floor) {
      n = 0; const k = look.xray, lit = Math.min(1, Math.max(0, (k - 0.4) / 0.55)), ease = lit * lit * (3 - 2 * lit);
      show.value = ease;
      if (k > 0.01 || night) plate(me.x, me.z, 2.4, Kind.Spot, night && k < 0.5 ? 1.5 : 1.7, lin(night && k < 0.5 ? '#cfe0ff' : '#fff0c8'), night ? 0.36 + 0.3 * k : 0.75 * k);
      torch.visible = night && k < 0.99;
      const from = (id: ClerkId) => ({ x: where[id].x, y: where[id].z });
      for (const c of clerks) {
        const i = ORDER.indexOf(c.id), ghost = ghosts[i], s = seen[i], on = ease * (!look.only || look.only.includes(c.id) ? 1 : 0.1), spot = from(c.id);
        ghost.visible = false;
        const fade = (c.mood === 'scared' || c.mood === 'counter' ? 0.15 : 1) * on;
        s.show += (fade - s.show) * (1 - Math.exp(-10 * dt));
        if (ease <= 0.001 || fade <= 0.001) continue;
        const reach = ease * 14;
        if (c.order === 'shy' && c.mood === 'work') plate(spot.x, spot.y, 8.5, Kind.Bubble, 8, color[i], 0.8 * fade, 0.025);
        const path = [spot, ...c.path.filter((p, j) => j || Math.hypot(p.x - spot.x, p.y - spot.y) > 0.05)];
        let at = 0;
        for (const run of smooth(path, LANE[i])) at = ribbon(run, 0.5, Kind.Path, i, color[i], (d) => fade * Math.min(1, Math.max(0, reach - d)) * (1 - 0.55 * Math.min(1, d / 12)), at);
        plate(c.target.x, c.target.y, 0.95, Kind.Ring, i, color[i], fade, 0.045);
        if (c.via) {
          const a = new Vector3(where.jerky.x, 0.06, where.jerky.z), m = new Vector3(c.via.mid.x, 0.06, c.via.mid.y), b = new Vector3(c.target.x, 0.06, c.target.y);
          ribbon([a, m], 0.34, Kind.Via, 0, color[i], () => fade); ribbon([m, b], 0.34, Kind.Via, 1, color[i], () => fade);
          plate(m.x, m.z, 0.5, Kind.Ring, 3.9, color[i], fade * 1.3, 0.06);
        }
        // 瞄準的就是你本人、或是回自己的攤位時，不必再站一個假人
        const self = Math.hypot(c.target.x - me.x, c.target.y - me.z) < 1.2, home = floor.stalls[c.id].x === c.target.x && floor.stalls[c.id].y === c.target.y;
        if (!self && !home && c.mood === 'work') {
          const t = 1 - Math.exp(-40 * dt);
          if (Number.isNaN(s.x) || Math.hypot(s.x - c.target.x, s.z - c.target.y) > 5) { s.x = c.target.x; s.z = c.target.y; }
          s.x += (c.target.x - s.x) * t; s.z += (c.target.y - s.z) * t;
          ghost.visible = true; (ghost.material as ShaderMaterial).uniforms.uShow.value = fade;
          shopper.parts.forEach((p, j) => pose[j].copy(p));
          ghost.matrixAutoUpdate = false; ghost.matrix.copy(shopper.mesh.matrix).setPosition(s.x, 0.02, s.z + 0.1);
        }
      }
      g.setDrawRange(0, n); mesh.visible = ease > 0.001;
      for (const a of attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }

      if (torch.visible) {
        clerks.forEach((c, i) => {
          const p = where[c.id], dx = Math.sin(p.yaw), dz = Math.cos(p.yaw), on = c.mood === 'work' || c.mood === 'stall' || c.mood === 'leaving' ? 1 - k : 0, x = p.x + dx * 0.25, z = p.z + dz * 0.25;
          // 櫃角很窄，光從人中間發出去會先撞牆；起點略往前
          const nx = -dz, nz = dx, L = 9 * on, W = 4.6 * on, corner = [[x + nx * W - dx * 0.3, z + nz * W - dz * 0.3], [x - nx * W - dx * 0.3, z - nz * W - dz * 0.3], [x + nx * W + dx * L, z + nz * W + dz * L], [x - nx * W + dx * L, z - nz * W + dz * L]];
          [0, 1, 2, 2, 1, 3].forEach((j, t) => { const v = i * 6 + t; tp.set([corner[j][0], 0, corner[j][1]], v * 3); td.set([0, 0, x, z], v * 4); ti.set([dx, dz, 0, 1], v * 4); });
        });
        for (const name of ['position', 'data', 'ink']) torchG.getAttribute(name).needsUpdate = true;
      }
      return n > 0 || torch.visible;
    },
    render(renderer: WebGLRenderer, camera: OrthographicCamera) { stage.clearTo(target); flatMesh.visible = n > 0; renderer.render(flatScene, camera); },
    clear() { stage.clearTo(target); },
    dispose() { g.dispose(); torchG.dispose(); target.dispose(); wall.value?.dispose(); for (const m of [mesh, flatMesh, torch, ...ghosts]) (m.material as ShaderMaterial).dispose(); },
  };
}
