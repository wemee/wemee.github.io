/** 打烊後的空氣：店員手電筒的光束（撞到櫥櫃就停、照到客人會拖出影子）、薄霧、浮塵 */
import { BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, Mesh, OneFactor, PlaneGeometry, Points, ShaderMaterial, Vector4, type Scene } from 'three';
import type { ClerkId, Floor } from '../types';
import { BEAM, lin } from './light';
import { tileAt } from './mall';
import type { Stage } from './shade';

const ORDER: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];
const ADD = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor } as const;
const RAYS = 56, REACH = 8.5, HALF = 0.44;

export interface Torch { x: number; y: number; z: number; yaw: number; on: boolean }

export function createAir(stage: Stage, world: Scene, flat: Scene) {
  const u = stage.u, verts = 4 * (RAYS + 1) * 2, pos = new Float32Array(verts * 3), ray = new Float32Array(verts * 4), tone = new Float32Array(verts * 3), idx: number[] = [];
  ORDER.forEach((id, k) => {
    const c = lin(BEAM[id]).multiplyScalar(0.28).add(lin('#fff0cc', 0.8));
    for (let i = 0; i <= RAYS; i++) { const v = (k * (RAYS + 1) + i) * 2; c.toArray(tone, v * 3); c.toArray(tone, v * 3 + 3); if (i < RAYS) idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
  });
  const g = new BufferGeometry(), at = new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage), rays = new BufferAttribute(ray, 4).setUsage(DynamicDrawUsage);
  g.setAttribute('position', at); g.setAttribute('ray', rays); g.setAttribute('tone', new BufferAttribute(tone, 3)); g.setIndex(idx);
  const light = (map: boolean) => new ShaderMaterial({
    uniforms: u, ...ADD, side: DoubleSide, depthTest: !map, defines: map ? { MAP: 1 } : {},
    vertexShader: /* glsl */ `attribute vec4 ray; attribute vec3 tone; varying vec4 vR; varying vec3 vT, vW; uniform vec4 uFieldBox;
      void main() { vR = ray; vT = tone; vW = position;
      #ifdef MAP
        gl_Position = vec4((position.xz - uFieldBox.xy) * uFieldBox.zw * 2. - 1., 0., 1.);
      #else
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      #endif
      }`,
    fragmentShader: /* glsl */ `precision highp float; uniform sampler2D uWater; uniform float uTime; varying vec4 vR; varying vec3 vT, vW;
      void main() {
        float a = abs(vR.x), r = vR.y, past = 1. - smoothstep(vR.z, vR.z + .7, r), k;
        #ifdef MAP
          // 光斑：中心最亮，邊緣一圈鏡頭的亮環
          k = smoothstep(1., .62, a) * (.5 + .8 * exp(-a * a * 7.) + .35 * smoothstep(.16, .0, abs(a - .72))) * smoothstep(.15, 1.2, r) * exp(-r * .12) * past * 2.1;
        #else
          float mist = .5 + 1.9 * texture(uWater, vW.xz * .16 + vec2(uTime * .02, uTime * .013)).a * texture(uWater, vW.xz * .31 - vec2(uTime * .017, 0.)).a;
          k = pow(max(1. - a * a, 0.), 1.2) * (.5 / (.24 + r * .36)) * exp(-r * .11) * past * mist * 1.15; // 圓錐中間最厚、邊緣趨近零
        #endif
        gl_FragColor = vec4(vT * k * vR.w * smoothstep(${REACH}, ${REACH * 0.5}, r), 0.);
      }`,
  });
  const beam = new Mesh(g, light(false)), pool = new Mesh(g, light(true)); beam.frustumCulled = pool.frustumCulled = false; beam.renderOrder = 8; world.add(beam); flat.add(pool);
  const power = [0, 0, 0, 0];

  const haze = new Mesh(new PlaneGeometry(46, 48).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: u, ...ADD,
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `precision highp float; uniform sampler2D uWater, uBounce, uField; uniform vec4 uArea, uFieldBox; uniform float uTime, uXray; varying vec3 vW;
      void main() {
        vec2 p = vW.xz; float a = texture(uWater, p * .035 + vec2(uTime * .006, -uTime * .004)).a, b = texture(uWater, p * .081 - vec2(uTime * .009, uTime * .003)).a;
        float mist = smoothstep(.3, .85, a * .62 + b * .48);
        vec3 c = textureLod(uBounce, (p - uArea.xy) * uArea.zw, 3.).rgb * .11 + textureLod(uField, (p - uFieldBox.xy) * uFieldBox.zw, 4.).rgb * .05 + vec3(.002, .005, .009);
        gl_FragColor = vec4(c * mist * (1. - smoothstep(0., .5, uXray)), 0.);
      }`,
  }));
  haze.position.set(9, 1, 10); haze.frustumCulled = false; haze.renderOrder = 9; world.add(haze);

  const N = 240, seed = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) seed[i] = Math.abs(Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1;
  const dots = new BufferGeometry(), size = { value: 1 }, span = { value: new Vector4(-5, -4, 28, 28) };
  dots.setAttribute('position', new BufferAttribute(new Float32Array(N * 3), 3)); dots.setAttribute('seed', new BufferAttribute(seed, 4));
  const dust = new Points(dots, new ShaderMaterial({
    uniforms: { ...u, uPx: size, uSpan: span }, ...ADD,
    vertexShader: /* glsl */ `attribute vec4 seed; uniform float uTime, uPx, uXray; uniform vec4 uSpan, uArea, uFieldBox; uniform sampler2D uBounce, uField; varying vec3 vC;
      void main() {
        float t = uTime * mix(.02, .07, seed.w); vec3 p = vec3(uSpan.x + seed.x * uSpan.z, fract(seed.y + t) * 2.6, uSpan.y + seed.z * uSpan.w);
        p.xz += vec2(sin(uTime * .3 + seed.y * 40.), cos(uTime * .23 + seed.x * 40.)) * .45;
        vC = (textureLod(uBounce, (p.xz - uArea.xy) * uArea.zw, 2.).rgb * (1. - smoothstep(0., .5, uXray)) + textureLod(uField, (p.xz - uFieldBox.xy) * uFieldBox.zw, 2.).rgb * .9) * smoothstep(0., .12, fract(seed.y + t));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); gl_PointSize = uPx * mix(.03, .07, seed.x) / gl_Position.w;
      }`,
    fragmentShader: 'varying vec3 vC; void main() { vec2 p = gl_PointCoord * 2. - 1.; gl_FragColor = vec4(vC * pow(max(1. - dot(p, p), 0.), 2.), 0.); }',
  }));
  dust.frustumCulled = false; dust.renderOrder = 10; world.add(dust);

  let floor: Floor | null = null, night = false;
  const solid = (x: number, z: number) => tileAt(floor!, x, z) === '#';
  return {
    load(next: Floor, dark: boolean) { floor = next; night = dark; haze.visible = dust.visible = beam.visible = pool.visible = dark; power.fill(0); },
    /** px＝一格高的東西在距離 1 的地方是幾個像素 */
    update(list: readonly Torch[], guest: { x: number; z: number }, dt: number, px: number, xray: number, air: boolean) {
      size.value = px; haze.visible = dust.visible = night && air && xray < 0.5; beam.visible = pool.visible = night && xray < 0.5;
      if (!pool.visible) return false;
      list.forEach((t, k) => {
        power[k] += ((t.on ? Math.max(0, 1 - xray * 2.2) : 0) - power[k]) * (dt > 0 ? 1 - Math.exp(-9 * dt) : 0);
        for (let i = 0; i <= RAYS; i++) {
          const s = (i / RAYS) * 2 - 1, a = t.yaw + s * HALF, dx = Math.sin(a), dz = Math.cos(a);
          // 一格一格往前走，直到踩進櫃子
          let x = Math.round(t.x), z = Math.round(t.z), wall = REACH;
          for (let n = 0; n < 18; n++) {
            const tx = dx ? (x + Math.sign(dx) * 0.5 - t.x) / dx : 99, tz = dz ? (z + Math.sign(dz) * 0.5 - t.z) / dz : 99, r = Math.min(tx, tz);
            if (r > REACH) break;
            if (tx < tz) x += Math.sign(dx); else z += Math.sign(dz);
            if (solid(x, z)) { wall = Math.max(0, r) + 0.14; break; }
          }
          let end = Math.min(REACH, wall + 0.7);
          const px2 = guest.x - t.x, pz2 = guest.z - t.z, along = px2 * dx + pz2 * dz;
          if (along > 0.3 && along < wall && Math.abs(px2 * dz - pz2 * dx) < 0.27) end = wall = along;
          const v = (k * (RAYS + 1) + i) * 2;
          pos[v * 3] = t.x; pos[v * 3 + 1] = t.y; pos[v * 3 + 2] = t.z; pos[v * 3 + 3] = t.x + dx * end; pos[v * 3 + 4] = Math.max(0.07, t.y - end * 0.17); pos[v * 3 + 5] = t.z + dz * end;
          ray[v * 4] = ray[v * 4 + 4] = s; ray[v * 4 + 1] = 0; ray[v * 4 + 5] = end; ray[v * 4 + 2] = ray[v * 4 + 6] = wall; ray[v * 4 + 3] = ray[v * 4 + 7] = power[k];
        }
      });
      for (let k = list.length; k < 4; k++) for (let v = k * (RAYS + 1) * 2; v < (k + 1) * (RAYS + 1) * 2; v++) ray[v * 4 + 3] = 0;
      at.needsUpdate = rays.needsUpdate = true; return true;
    },
    dispose() { g.dispose(); dots.dispose(); haze.geometry.dispose(); for (const m of [beam, pool, haze, dust]) (m.material as ShaderMaterial).dispose(); },
  };
}
