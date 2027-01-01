/** 週年慶才有的：兩旁的大布條、沿路跑的人潮、追來追去的探照燈 */
import { BufferAttribute, BufferGeometry, Color, CustomBlending, CylinderGeometry, DoubleSide, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, OneFactor, Quaternion, ShaderMaterial, Vector3, type Scene as World } from 'three';
import { bagShape, sheet } from './goods';
import { lin } from './light';
import type { Shape } from './mall';
import { BANNERS, STRIP, type Tile } from './paint';
import type { Stage } from './shade';
import { Mold, at, ball, lathe, roundBox, tube, v3, warp, type Skin } from './shapes';

const GOLD: Skin = { color: '#ffc21a', gloss: 0.95, sss: 0.3 };

/** 一面布條：上緣釘在橫桿上、整面往鏡頭仰，下襬才飄。part 是飄的幅度 */
function banner(solid: Mold, cloth: Mold, x: number, z: number, w: number, l: number, high: number, tile: Tile) {
  const run = Math.sqrt(l * l - (high - 0.3) ** 2), lean = (Math.atan2(high - 0.3, run) * 180) / Math.PI, n = cloth.count;
  cloth.add(warp(sheet(w, 0.05, l, 8, 16), (a, b, c) => [a, b + Math.sin(c * 1.1) * 0.08, c + l / 2]), { color: '#ffffff', gloss: 0.35, sss: 0.45, tile }, at(x, high, z, lean));
  for (let i = n; i < cloth.count; i++) cloth.part[i] = Math.min(1, Math.hypot(cloth.pos[i * 3 + 1] - high, cloth.pos[i * 3 + 2] - z) / l);
  solid.add(tube([v3(x - w / 2 - 0.35, high + 0.06, z), v3(x + w / 2 + 0.35, high + 0.06, z)], 0.13, 10), GOLD);
  for (const s of [-1, 1]) {
    solid.add(tube([v3(x + s * (w / 2 + 0.2), high + 0.1, z), v3(x + s * (w / 2 + 0.2), 0, z - 0.5)], 0.1, 8, false), GOLD);
    solid.add(ball(0.24, 0.24, 0.24, 14, 10), { color: '#fff4e2', gloss: 1, sss: 0.5 }, at(x + s * (w / 2 + 0.38), high + 0.08, z));
  }
}
/** 探照燈架在哪裡，和布條的柱頭同一個地方 */
const lampsOf = (shape: Shape, w: number, h: number): [number, number, number][] => (shape === 'wide' ? [[-8.1, 3.3, 5.3], [-4.9, 3.3, 5.3], [w + 3.9, 3.3, 5.3], [w + 7.1, 3.3, 5.3]] : [[1.5, 2.9, -9.6], [w - 2.5, 2.9, -9.6], [-0.5, 2, h + 5], [w - 0.5, 2, h + 5]]);

/** 不會動的那些：倒進賣場同一個 Mold。回傳布（另外畫，才飄得起來） */
export function dressUp(solid: Mold, shape: Shape, w: number, h: number): Mold {
  const cloth = new Mold();
  if (shape === 'wide') {
    banner(solid, cloth, -6.5, 5.3, 3, 9, 3.2, BANNERS[1]); banner(solid, cloth, w + 5.5, 5.3, 3, 9, 3.2, BANNERS[0]);
    for (const [x, z, r] of [[-8.9, 16.4, 20], [w + 7.9, 16.2, -24]]) bagShape(solid, at(x, 2.4, z, -8, r), 0, 5.4);
  } else {
    banner(solid, cloth, (w - 1) / 2, -9.6, 14, 4.67, 2.8, STRIP);
    for (const [x, z, r] of [[1.4, h + 7.2, 16], [w - 2.6, h + 7, -18]]) bagShape(solid, at(x, 3.6, z, -8, r), 0, 8);
  }
  for (const [x, y, z] of lampsOf(shape, w, h)) {
    if (shape === 'tall' && z > 0) solid.add(tube([v3(x, 0, z), v3(x, y, z)], 0.09, 8, false), GOLD);
    solid.add(lathe([[0, -0.3], [0.2, -0.3], [0.3, 0.1], [0.36, 0.3], [0.3, 0.3], [0, 0.18]], 14), { color: '#2a2036', gloss: 0.9 }, at(x, y + 0.45, z, 50));
  }
  return cloth;
}

/** 還沒上漆的素體公仔，一隻一色，不會和主角搶 */
function blank(): BufferGeometry {
  const d = new Mold(), skin: Skin = { color: '#ffffff', gloss: 0.8, sss: 0.7 };
  d.add(ball(0.42, 0.4, 0.4, 14, 10), skin, at(0, 1.17, 0)); d.add(lathe([[0.2, 0.02], [0.285, 0.42], [0.275, 0.56], [0.2, 0.76], [0, 0.86]], 12), skin);
  for (const s of [-1, 1]) { d.add(tube([v3(s * 0.23, 0.74, 0.02), v3(s * 0.33, 0.52, 0.08), v3(s * 0.31, 0.38, 0.2)], 0.075, 6), skin); d.add(ball(0.04, 0.055, 0.02, 6, 5), { color: '#3a1b2c', gloss: 0.9 }, at(s * 0.15, 1.14, 0.385)); }
  d.add(roundBox(0.34, 0.4, 0.2, 0.03, 1), { color: '#ffd9a0', gloss: 0.4, sss: 0.3 }, at(0.34, 0.22, 0.26, 0, 20)); return d.build();
}
const N = 32, PAINT = ['#ffcf2e', '#fff4e2', '#ff8fb5', '#ff6a4a', '#ffe27a', '#ff9ed0'], BEAMS = ['#ffe9a0', '#ff7ab8', '#ffd24a', '#8ff0ff'];
/** 人潮的路線：從外面湧進來、往電梯口擠；另一條剛買完往外走 */
const routes = (shape: Shape, w: number, h: number): number[][][] => (shape === 'wide'
  ? [[[-10, 17.4], [-6, 15.6], [-2.6, 14.6], [-2.1, 12], [-2, 10.2]], [[-3.6, 7.8], [-3.9, 4], [-2, 2.4], [-1.9, -1], [-5, -3.4]], [[w + 9, 17.4], [w + 5, 15.6], [w + 1.6, 14.6], [w + 1.1, 12], [w + 1, 10.2]], [[w + 2.6, 7.8], [w + 2.9, 4], [w + 1, 2.4], [w + 0.9, -1], [w + 4, -3.4]], [[-9, h + 2.6], [w / 2, h + 1.7], [w + 8, h + 2.6]]]
  : [[[-3, -5.1], [w / 2, -4.7], [w + 2, -5.1]], [[w / 2, -1.5], [w / 2 - 0.4, -4], [w + 2, -6]], [[w + 2, h + 3.6], [w / 2, h + 3.3], [-3, h + 3.6]], [[-3, h + 5.3], [w / 2, h + 5], [w + 2, h + 5.3]]]);

export function createFest(stage: Stage, world: World, shadows: World, flat: World, calm: boolean) {
  const skin = stage.toy('loose'), shadeSkin = stage.depth(), cloth = new Mesh(new BufferGeometry(), stage.toy('cloth')), body = blank();
  const crowd = new InstancedMesh(body, skin, N), shade = new InstancedMesh(body, shadeSkin, N); shade.instanceMatrix = crowd.instanceMatrix;
  const paint = new Color(); for (let i = 0; i < N; i++) crowd.setColorAt(i, paint.setStyle(PAINT[i % PAINT.length]).convertLinearToSRGB());
  for (const m of [cloth, crowd, shade]) { m.frustumCulled = false; m.renderOrder = 2; } world.add(cloth, crowd); shadows.add(shade);

  const spot = new BufferGeometry(), at3 = new BufferAttribute(new Float32Array(72), 3).setUsage(DynamicDrawUsage), tone = new Float32Array(72), uv = new Float32Array(48), corner = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1];
  BEAMS.forEach((c, k) => { const t = lin(c, 0.62); for (let i = 0; i < 6; i++) { t.toArray(tone, (k * 6 + i) * 3); uv[(k * 6 + i) * 2] = corner[i * 2]; uv[(k * 6 + i) * 2 + 1] = corner[i * 2 + 1]; } });
  spot.setAttribute('position', at3); spot.setAttribute('tone', new BufferAttribute(tone, 3)); spot.setAttribute('uv', new BufferAttribute(uv, 2));
  const add = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, side: DoubleSide } as const;
  const pools = new Mesh(spot, new ShaderMaterial({
    ...add, depthTest: false, uniforms: { uFieldBox: stage.u.uFieldBox }, vertexShader: 'attribute vec3 tone; uniform vec4 uFieldBox; varying vec3 vT; varying vec2 vQ; void main() { vT = tone; vQ = uv; gl_Position = vec4((position.xz - uFieldBox.xy) * uFieldBox.zw * 2. - 1., 0., 1.); }',
    fragmentShader: 'varying vec3 vT; varying vec2 vQ; void main() { float l = length(vQ); gl_FragColor = vec4(vT * smoothstep(1., .82, l) * (.75 + .5 * smoothstep(.5, .9, l)), 0.); }',
  })); pools.frustumCulled = false; flat.add(pools);
  const tubeShape = new CylinderGeometry(1, 0.1, 1, 28, 1, true).translate(0, 0.5, 0);
  const rays = BEAMS.map((c) => {
    const m = new Mesh(tubeShape, new ShaderMaterial({
      ...add, uniforms: { uTone: { value: lin(c, 0.34) }, uXray: stage.u.uXray }, vertexShader: 'varying vec3 vP, vN; void main() { vP = position; vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 uTone; uniform float uXray; varying vec3 vP, vN; void main() { float e = abs(normalize(vN).z); gl_FragColor = vec4(uTone * e * e * mix(1., .1, vP.y) * smoothstep(0., .03, vP.y) * (1. - smoothstep(0., .5, uXray)), 0.); }',
    })); m.frustumCulled = false; m.renderOrder = 8; world.add(m); return m;
  });

  let on = false, lamps: [number, number, number][] = [], lines: number[][][] = [], long: number[] = [], w = 19, h = 21;
  const gone = Array.from({ length: N }, (_, i) => i * 1.31), place = new Matrix4(), turn = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), q = new Vector3(), size = new Vector3();
  const show = (yes: boolean) => { for (const m of [cloth, crowd, shade, pools, ...rays]) m.visible = yes; };
  show(false);
  return {
    cloth,
    /** 不是週年慶就給 null */
    load(next: { shape: Shape; cloth: Mold; w: number; h: number } | null) {
      on = !!next; show(on); if (!next) return;
      ({ w, h } = next); cloth.geometry.dispose(); cloth.geometry = next.cloth.build(); lamps = lampsOf(next.shape, w, h); lines = routes(next.shape, w, h);
      long = lines.map((l) => l.reduce((s, v, i) => (i ? s + Math.hypot(v[0] - l[i - 1][0], v[1] - l[i - 1][1]) : 0), 0));
      for (let i = 0; i < N; i++) { const k = i % lines.length, per = Math.ceil((N - k) / lines.length); gone[i] = (Math.floor(i / lines.length) / per) * long[k] + ((i * 7) % 5) * 0.06; }
    },
    /** rush：殺價的時候大家用跑的；回傳「光照圖要重畫」 */
    update(time: number, dt: number, rush: number, cheer: boolean, xray: number) {
      if (!on) return false;
      for (let i = 0; i < N; i++) {
        const k = i % lines.length, line = lines[k]; gone[i] = (gone[i] + dt * (calm ? 0.25 : 1) * (1.05 + rush * 1.9) * (0.96 + (k % 3) * 0.05)) % long[k];
        let d = gone[i], s = 1; while (s < line.length - 1) { const l = Math.hypot(line[s][0] - line[s - 1][0], line[s][1] - line[s - 1][1]); if (d <= l) break; d -= l; s++; }
        const a = line[s - 1], b = line[s], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.min(1, d / l), beat = gone[i] * 4.2 + i, hop = Math.abs(Math.sin(beat)) * (0.13 + rush * 0.16) + (cheer && !calm ? Math.abs(Math.sin(time * 8 + i * 1.7)) * 0.7 : 0);
        const edge = Math.min(1, gone[i] * 1.6, (long[k] - gone[i]) * 1.6), big = 1.16 * (0.9 + ((i * 5) % 4) * 0.06) * edge;
        place.compose(p.set(a[0] + (b[0] - a[0]) * t + Math.sin(i * 2.4) * 0.34, hop, a[1] + (b[1] - a[1]) * t + Math.cos(i * 3.1) * 0.3), turn.setFromAxisAngle(up, Math.atan2(b[0] - a[0], b[1] - a[1]) * 0.72 + Math.sin(beat) * 0.12), size.setScalar(Math.max(big, 0.001))); crowd.setMatrixAt(i, place);
      }
      crowd.instanceMatrix.needsUpdate = true;
      const lit = xray < 0.5; pools.visible = lit;
      lamps.forEach((from, k) => {
        rays[k].visible = lit; if (!lit) return;
        const s = calm ? 1 : time * (0.42 + k * 0.05), x = w * (0.5 + 0.46 * Math.sin(s + k * 1.9)), z = h * (0.5 + 0.44 * Math.sin(s * 1.37 + k * 2.6)), r = 1.7;
        for (let i = 0; i < 6; i++) at3.setXYZ(k * 6 + i, x + corner[i * 2] * r, 0, z + corner[i * 2 + 1] * r);
        p.set(from[0], from[1] + 0.45, from[2]); q.set(x, 0, z).sub(p); const far = q.length(); rays[k].position.copy(p); rays[k].quaternion.setFromUnitVectors(up, q.normalize()); rays[k].scale.set(r, far, r);
      });
      at3.needsUpdate = true; return lit;
    },
    dispose() { for (const g of [body, cloth.geometry, spot, tubeShape]) g.dispose(); crowd.dispose(); shade.dispose(); for (const m of [skin, shadeSkin, cloth.material, pools.material, ...rays.map((r) => r.material)]) (m as ShaderMaterial).dispose(); },
  };
}
