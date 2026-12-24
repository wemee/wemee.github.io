/**
 * 店面本身：會倒影的磨石子地、牆、天花板、兩頭的鐵門與逃生口，還有貼在牆上的字。
 * 倒影是真的把場景從地板下面再畫一次（半解析度＋mipmap 模糊），不是貼圖。
 */
import {
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Plane, PlaneGeometry, Scene, ShaderMaterial, Texture,
  Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { FONT } from './cabinets';
import { dice, letters, LAMPS, LIGHTING, Model, paint, puff, room, type Power } from './parts';

const PLAIN = /* glsl */ `
  varying vec3 vX, vN;
  void main() { vec4 x = modelMatrix * vec4(position, 1.); vX = x.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * x; }`;

const FLOOR = /* glsl */ `
  uniform sampler2D uMirror; uniform mat4 uMirrorAt; varying vec3 vX, vN;
  ${LIGHTING}
  void main() {
    vec3 v = normalize(cameraPosition - vX); float far = length(cameraPosition - vX);
    const float S = .5; vec2 cell = floor(vX.xz / S), f = fract(vX.xz / S);
    float px = fwidth(vX.x) / S + fwidth(vX.z) / S;
    float line = smoothstep(.012 + px, .012, min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)));
    float odd = mod(cell.x + cell.y, 2.);
    vec3 stone = mix(vec3(.30, .275, .235), vec3(.085, .125, .105), odd);
    /* 磨石子的碎石，遠了就平均掉免得閃 */
    float near = smoothstep(.03, .006, px * S);
    vec2 g = vX.xz * 46.; float chip = hash(floor(g + noise(g * .7) * 1.6));
    stone *= mix(1., .62 + .8 * chip, near * .7);
    /* 走道中間被踩得比較霧 */
    float worn = noise(vX.xz * .9) * .6 + noise(vX.xz * 3.7) * .4;
    float walk = exp(-pow((vX.z - 1.5) * 1.1, 2.)) * .3;
    vec3 spec; vec3 lit = lamps(vX, vec3(0, 1, 0), v, 0., spec);
    /* 機台腳邊的陰影 */
    float foot = smoothstep(-.1, .75, vX.z);
    vec3 c = stone * (lit * 1.15 + night(vX, vec3(0, 1, 0)) + tubes(vX + vec3(0, 1.2, 0), vec3(0, 1, 0))) * mix(.35, 1., foot);
    vec4 m = uMirrorAt * vec4(vX, 1.); vec2 uv = m.xy / m.w;
    vec2 tilt = (vec2(hash(cell), hash(cell + 7.)) - .5) * vec2(.010, .016);
    tilt += (vec2(noise(vX.xz * 7.), noise(vX.xz * 7. + 31.)) - .5) * .006;
    float lod = 1. + 2. * worn + walk * 2.;
    /* 打過蠟的地：亮的東西會往腳邊拖出一條，越遠越淡 */
    vec3 refl = vec3(0); float sum = 0.;
    for (int i = 0; i < 9; i++) {
      float k = float(i), w = exp(-k * .34);
      refl += pow(textureLod(uMirror, uv + tilt + vec2(0, -.0016 * k * k * (1. + worn)), lod + k * .28).rgb, vec3(2.2)) * w; sum += w;
    }
    refl /= sum;
    float grazing = pow(1. - max(v.y, 0.), 3.);
    float shine = mix(.42, .95, grazing) * (1. - walk * .7) * (.76 + .45 * (1. - worn)) * mix(1., .5, uTube);
    c = c * (1. - shine * .4) + refl * shine * 1.5;
    c *= 1. - .62 * line * smoothstep(9., 2., far);
    c += haze(vX);
    gl_FragColor = vec4(ink(film(c)), 1.);
  }`;

const WALL = /* glsl */ `
  varying vec3 vX, vN; ${LIGHTING}
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vX);
    /* 公家機關綠牆裙，上面是黃掉的白牆 */
    float along = vX.x + vX.z, dirt = noise(vec2(along, vX.y) * 1.7) * .6 + noise(vec2(along, vX.y) * 9.) * .4;
    vec3 low = vec3(.055, .15, .115), high = vec3(.40, .37, .29);
    vec3 skin = vX.y < 1.18 ? low : vX.y < 1.225 ? vec3(.02, .05, .04) : high;
    skin *= .72 + .45 * dirt; skin *= mix(1., .8, smoothstep(.6, .95, noise(vec2(along * 5., vX.y * .5))));
    vec3 spec; vec3 lit = lamps(vX, n, v, .3, spec);
    /* 每台機器自己擋住身後那塊牆 */
    float hide = mix(.45, 1., smoothstep(1.6, 2.6, vX.y));
    vec3 c = skin * (lit * hide + night(vX, n) + tubes(vX, n)) + spec * .2 + haze(vX);
    gl_FragColor = vec4(ink(film(c)), 1.);
  }`;

const CEILING = /* glsl */ `
  varying vec3 vX, vN; ${LIGHTING}
  void main() {
    vec3 v = normalize(cameraPosition - vX); vec2 f = abs(fract(vX.xz / .6) - .5);
    float seam = smoothstep(.488, .497, max(f.x, f.y));
    vec3 skin = vec3(.30, .30, .28) * (.75 + .35 * noise(vX.xz * 2.3)) * (1. - .6 * seam);
    vec3 spec; vec3 lit = lamps(vX, vec3(0, -1, 0), v, 0., spec);
    vec3 c = skin * (lit * .7 + night(vX, vec3(0, -1, 0)) + uTube * .42) + haze(vX);
    gl_FragColor = vec4(ink(film(c)), 1.);
  }`;

const plain = (fragmentShader: string, extra = {}) => new ShaderMaterial({ vertexShader: PLAIN, fragmentShader, defines: { LAMPS }, uniforms: { ...room, ...extra } });

export const CEIL = 3.05;
export const BACK = -0.5;

/** 牆上的手寫公告，像老闆會貼的那種 */
const NOTICES: [text: string[], paper: string, ink: string][] = [
  [['機台很貴', '請勿拍打'], '#f3e9cf', '#b8261a'],
  [['吃銅板', '找老闆', '（下班了）'], '#fff', '#1b2a5a'],
  [['沒破關', '也不要', '踢機器'], '#ffe066', '#17151f'],
  [['兌幣機', '故障中', '反正不用錢'], '#fff', '#b8261a'],
  [['離開前', '請把椅子', '推回去'], '#cfe8d8', '#17402f'],
  [['廁所', '在外面', '左轉'], '#fff', '#17151f'],
];

export interface Hall {
  scene: Scene;
  /** 先畫倒影再畫畫面 */
  draw(renderer: WebGLRenderer, camera: PerspectiveCamera): void;
  resize(width: number, height: number): void;
  tick(t: number): void;
}

export function buildRoom(from: number, to: number, gaps: number[], glow: Power): Hall {
  const scene = new Scene();
  const mirror = new WebGLRenderTarget(256, 256, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  const mirrorAt = { value: new Matrix4() };
  const width = to - from, mid = (from + to) / 2;

  const floor = new Mesh(new PlaneGeometry(width + 8, 9).rotateX(-Math.PI / 2), plain(FLOOR, { uMirror: { value: mirror.texture }, uMirrorAt: mirrorAt }));
  floor.position.set(mid, 0, 2.5);
  const wall = new Mesh(new PlaneGeometry(width, CEIL), plain(WALL));
  wall.position.set(mid, CEIL / 2, BACK);
  const ends = [from, to].map((x, i) => {
    const end = new Mesh(new PlaneGeometry(8, CEIL), plain(WALL));
    end.position.set(x, CEIL / 2, BACK + 4);
    end.rotation.y = i ? -Math.PI / 2 : Math.PI / 2;
    return end;
  });
  const ceiling = new Mesh(new PlaneGeometry(width, 9).rotateX(Math.PI / 2), plain(CEILING));
  ceiling.position.set(mid, CEIL, 3);
  scene.add(floor, wall, ...ends, ceiling);

  /* 日光燈：跟著總電源亮 */
  const tubes = new Model(room.uTube);
  for (let x = from + 1.6; x < to; x += 2.6) {
    tubes.box(1.5, 0.05, 0.2, x, CEIL - 0.06, 1.1, '#c9cbc6', { gloss: 0.4 });
    for (const dz of [-0.05, 0.05]) tubes.rod([x - 0.68, CEIL - 0.085, 1.1 + dz], [x + 0.68, CEIL - 0.085, 1.1 + dz], 0.017, '#f2fff6', { glow: 3.4 }, 8);
  }
  scene.add(tubes.build().group);

  /* 一直亮著的東西 */
  const fixed = new Model(glow);
  // 門口：拉到一半的鐵捲門
  const door = 2.6;
  fixed.add(new PlaneGeometry(door, 2.3), '#0a0c12', { ry: Math.PI / 2 }, from + 0.012, 1.15, 1.7);
  for (let y = 0.62; y < 2.3; y += 0.062) fixed.box(0.03, 0.052, door, from + 0.03, y, 1.7, '#7d868c', { gloss: 0.55 });
  fixed.box(0.05, 0.08, door + 0.04, from + 0.04, 0.55, 1.7, '#5a6167', { gloss: 0.6 });
  fixed.box(0.34, 0.3, door + 0.3, from + 0.17, 2.3, 1.7, '#59615f', { gloss: 0.4 });
  for (const z of [1.7 - door / 2 - 0.05, 1.7 + door / 2 + 0.05]) fixed.box(0.09, 2.3, 0.09, from + 0.045, 0, z, '#4c5457', { gloss: 0.5 });
  // 門縫外面：路燈、騎樓柱子、停在外面的機車
  fixed.sign(door, 0.5, from + 0.014, 0.27, 1.7, paint(1040, 200, (g, w, h) => {
    const dusk = g.createRadialGradient(w * 0.62, -40, 10, w * 0.62, 40, w * 0.62);
    dusk.addColorStop(0, '#ffc37a'); dusk.addColorStop(0.35, '#c96a26'); dusk.addColorStop(1, '#2a1410');
    g.fillStyle = dusk;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1a0d0c';
    g.fillRect(0, h - 26, w, 26);
    g.fillRect(150, 0, 74, h);
    g.lineWidth = 17;
    g.strokeStyle = '#1a0d0c';
    for (const x of [486, 742]) { g.beginPath(); g.arc(x, h - 78, 52, 0, 7); g.stroke(); g.beginPath(); g.arc(x, h - 78, 14, 0, 7); g.fill(); }
    g.beginPath(); g.moveTo(470, 0); g.lineTo(492, h - 84); g.lineTo(560, h - 66); g.lineTo(690, h - 66); g.lineTo(800, 0); g.fill();
  }), { ry: Math.PI / 2, glow: 0.55 });
  // 另一頭：逃生口
  fixed.box(0.04, 2.06, 1.0, to - 0.02, 0, 1.4, '#66706a', { gloss: 0.4 });
  fixed.box(0.05, 0.05, 0.5, to - 0.06, 1.0, 1.4, '#b9bec0', { gloss: 0.9 });
  fixed.sign(0.62, 0.24, to - 0.03, 2.33, 1.4, paint(620, 240, (g, w, h) => {
    g.fillStyle = '#0d8a4c';
    g.fillRect(0, 0, w, h);
    letters(g, '出口', 10, 0, 340, h, { font: FONT.sans, fill: '#fff', fit: 0.8 });
    // 逃生的小人
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 22;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.arc(496, 54, 23, 0, 7); g.fill();
    g.beginPath(); g.moveTo(482, 92); g.lineTo(462, 146); g.lineTo(508, 168); g.lineTo(502, 212); g.stroke();
    g.beginPath(); g.moveTo(462, 146); g.lineTo(428, 176); g.lineTo(394, 172); g.stroke();
    g.lineWidth = 15;
    g.beginPath(); g.moveTo(428, 122); g.lineTo(446, 88); g.lineTo(486, 92); g.lineTo(512, 126); g.lineTo(548, 116); g.stroke();
  }), { ry: -Math.PI / 2, glow: 1.6 });
  // 進門那面牆上的霓虹
  fixed.group.add(neon('挫屎勇', from + 1.68, 2.02, 1.16, 0.42, '#ffb21a', glow), neon('電動間', from + 1.84, 1.66, 0.84, 0.29, '#ff3a5c', glow));
  // 公告、線、滅火器：塞在機台之間
  const roll = dice(41);
  gaps.forEach((x, i) => {
    const [text, paper, color] = NOTICES[i % NOTICES.length];
    if (i % 3 !== 2) {
      const h = 0.13 * text.length + 0.08, rz = (roll() - 0.5) * 0.09;
      fixed.sign(0.42, h, x, 1.98 + roll() * 0.16, BACK + 0.012, paint(420, Math.round(h * 1000), (g, w, H) => {
        g.fillStyle = paper;
        g.fillRect(0, 0, w, H);
        text.forEach((line, k) => letters(g, line, 20, 34 + (k * (H - 60)) / text.length, w - 40, (H - 60) / text.length, { font: FONT.hand, weight: 400, fill: color, fit: 0.92 }));
        g.fillStyle = 'rgba(210,190,120,.8)';
        for (const tx of [30, w - 90]) g.fillRect(tx, 0, 60, 22);
      }), { rz, gloss: 0.1 });
    } else {
      fixed.cyl(0.075, 0.075, 0.42, x, 0.02, BACK + 0.16, '#c2201a', { gloss: 0.8 });
      fixed.cyl(0.03, 0.06, 0.08, x, 0.44, BACK + 0.16, '#c2201a', { gloss: 0.8 });
      fixed.box(0.11, 0.03, 0.03, x + 0.02, 0.53, BACK + 0.16, '#1a1a1e', { gloss: 0.6 });
      fixed.tube([[x + 0.03, 0.53, BACK + 0.17], [x + 0.12, 0.46, BACK + 0.2], [x + 0.1, 0.2, BACK + 0.24]], 0.012, '#141416', { gloss: 0.5 }, 16, 7);
    }
    // 地上的電線
    fixed.tube([[x, 0.3, BACK + 0.03], [x + 0.05, 0.02, BACK + 0.12], [x - 0.12, 0.015, 0.2 + roll() * 0.2], [x + 0.18, 0.014, 0.1], [x + 0.34, 0.02, -0.2]], 0.009, '#0d0d10', { gloss: 0.6 }, 40, 6);
    fixed.box(0.09, 0.13, 0.03, x, 0.27, BACK + 0.015, '#d9d4c4', { gloss: 0.4 });
  });
  scene.add(fixed.build().group);

  /* 倒影用的鏡頭：把鏡頭照地板翻到下面去 */
  const under = new PerspectiveCamera();
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  const eye = new Vector3(), look = new Vector3(), up = new Vector3();
  const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  return {
    scene,
    resize(w, h) {
      mirror.setSize(Math.max(64, Math.round(w)), Math.max(64, Math.round(h)));
    },
    tick(t) {
      room.uTime.value = t;
    },
    draw(renderer, camera) {
      camera.updateMatrixWorld();
      eye.setFromMatrixPosition(camera.matrixWorld);
      camera.getWorldDirection(look);
      up.set(0, 1, 0).transformDirection(camera.matrixWorld);
      under.position.copy(eye.reflect(ground.normal));
      under.up.copy(up.reflect(ground.normal));
      under.lookAt(look.reflect(ground.normal).add(under.position));
      under.projectionMatrix.copy(camera.projectionMatrix);
      under.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      under.updateMatrixWorld();
      mirrorAt.value.copy(bias).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
      floor.visible = false;
      renderer.setRenderTarget(mirror);
      renderer.clear();
      renderer.render(scene, under);
      renderer.setRenderTarget(null);
      floor.visible = true;
      renderer.render(scene, camera);
    },
  };
}

/** 霓虹燈管字：畫成細管加暈光，直接疊在牆上 */
function neon(text: string, x: number, y: number, w: number, h: number, color: string, power: Power): Mesh {
  const map = paint(1024, Math.round((1024 * h) / w), (g, W, H) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    for (const [blur, alpha] of [[46, 0.8], [16, 0.9]]) {
      g.shadowColor = color;
      g.shadowBlur = blur;
      g.globalAlpha = alpha;
      letters(g, text, 40, 10, W - 80, H - 20, { font: FONT.round, fill: 'rgba(0,0,0,0)', outline: [[color, 0.05]], fit: 0.82, track: 0.12 });
    }
    g.shadowBlur = 0;
    g.globalAlpha = 1;
    letters(g, text, 40, 10, W - 80, H - 20, { font: FONT.round, fill: 'rgba(0,0,0,0)', outline: [[color, 0.055], ['#fff6e0', 0.022]], fit: 0.82, track: 0.12 });
  });
  const mesh = puff('halo', power, '#ffffff', w, h, x, y, BACK + 0.05);
  const material = mesh.material as ShaderMaterial;
  material.uniforms.uMap = { value: map as Texture };
  material.vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
  material.fragmentShader = /* glsl */ `uniform sampler2D uMap; uniform float uPower; varying vec2 vUv;
    void main() { vec3 c = texture2D(uMap, vUv).rgb; gl_FragColor = vec4(c * uPower, 1.); }`;
  mesh.scale.set(w, h, 1);
  return mesh;
}
