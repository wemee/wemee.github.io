/** 煎台、蛋餅、刀、鏡頭。只負責畫，方向和高度都由外面給（公分，z 往上） */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { at, box, reach, SIZE, step, turn, type Body, type Quat, type Track, type Vec } from './core';
import { createGuest } from './guest';
import { between, blot, pad, paint, rng } from './paint';
import { createNut, createThings } from './props';
const crust = () => paint(512, 1024, (c) => {
  c.fillStyle = '#f5bb52';
  c.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 60; i++) blot(c, between(0, 512), between(0, 1024), between(40, 120), i % 3 ? '255,216,112' : '220,136,34', 0.42);
  // 煎出來的焦斑：大片淡的，裡面再有深的
  for (let i = 0; i < 34; i++) {
    const [x, y, r] = [between(0, 512), between(0, 1024), between(18, 56)];
    blot(c, x, y, r, '176,88,22', 0.6);
    for (let k = 0; k < 6; k++) blot(c, x + between(-r, r) * 0.6, y + between(-r, r) * 0.6, between(4, 15), '116,50,14', 0.62);
  }
  for (const [x, y, w, h] of [[0, 0, 26, 1024], [486, 0, 26, 1024], [0, 0, 512, 26], [0, 998, 512, 26]]) {
    c.fillStyle = 'rgba(150,72,18,.32)';
    c.fillRect(x, y, w, h);
  }
  // 蔥花
  for (let i = 0; i < 105; i++) {
    c.save();
    c.translate(between(16, 496), between(16, 1008));
    c.rotate(between(0, 6.3));
    const s = between(7, 14);
    c.fillStyle = ['#3f7d24', '#5c9c31', '#86b84a', '#2f6620'][i % 4];
    c.beginPath();
    c.ellipse(0, 0, s, s * between(0.35, 0.8), 0, 0, 7);
    c.fill();
    if (i % 3 === 0) { c.strokeStyle = '#c9dd8a'; c.lineWidth = 2.5; c.stroke(); }
    c.restore();
  }
});
const meat = () => paint(256, 1024, (c) => {
  c.fillStyle = '#ee7079';
  c.fillRect(0, 0, 256, 1024);
  for (let i = 0; i < 120; i++) blot(c, between(0, 256), between(0, 1024), between(8, 40), i % 2 ? '255,164,160' : '204,66,82', 0.4);
  c.fillStyle = 'rgba(178,48,62,.55)';
  c.fillRect(0, 0, 11, 1024);
});
const plate = (color: boolean) => paint(1024, 1024, (c) => {
  c.fillStyle = color ? '#3a3b3c' : '#8a8a8a';
  c.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 1500; i++) {
    c.strokeStyle = `rgba(${rng.next() < 0.5 ? '255,240,220' : '0,0,0'},${between(0.015, 0.05)})`;
    c.lineWidth = between(0.5, 1.8);
    const [x, y, g, n] = [between(0, 1024), between(0, 1024), between(-0.25, 0.25), between(30, 260)];
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(g) * n, y + Math.sin(g) * n);
    c.stroke();
  }
  // 油：有油的地方比較亮、比較滑
  for (let i = 0; i < 46; i++) blot(c, 512 + between(-330, 330), 512 + between(-330, 330), between(20, 120), color ? '14,12,10' : '20,20,20', 0.4);
});
const puff = () => paint(128, 128, (c) => blot(c, 64, 64, 64, '255,250,240', 0.9));

export type View = 'table' | 'air' | 'slow' | 'watch' | 'float' | 'guest' | 'seat' | 'tray';
type Spot = [number, number, number];
const HALF = SIZE[1] / 2;

export function createScene(box_: HTMLElement, calm: boolean) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  box_.prepend(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#17211f');
  const room = new THREE.PMREMGenerator(renderer);
  scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;
  room.dispose();
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
  camera.up.set(0, 0, 1);

  const lamp = new THREE.DirectionalLight('#ffe9c8', 2.1);
  lamp.position.set(-16, -10, 42);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  Object.assign(lamp.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 5, far: 90 });
  lamp.shadow.radius = 5;
  lamp.shadow.bias = -0.0006;
  lamp.shadow.normalBias = 0.05;
  const sky = new THREE.HemisphereLight('#fff3dc', '#5b3a22', 0.55);
  sky.position.set(0, 0, 1);
  scene.add(lamp, sky);

  // 煎台
  const steel = new THREE.MeshStandardMaterial({ map: plate(true), roughnessMap: plate(false), metalness: 0.15, roughness: 0.95, envMapIntensity: 0.35 });
  const table = new THREE.Mesh(new THREE.PlaneGeometry(92, 46), steel);
  table.receiveShadow = true;
  table.position.y = 3;
  const chrome = new THREE.MeshStandardMaterial({ color: '#c9cdca', metalness: 0.9, roughness: 0.34 });
  const lip = new THREE.Mesh(new THREE.BoxGeometry(92, 1.6, 1.4), chrome);
  lip.position.set(0, -20.5, 0.1);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(92, 0.6, 7), chrome);
  guard.position.set(0, 26, 3);
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(92, 8, 0.8), chrome);
  ledge.position.set(0, 30, 6.1);
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 90),
    new THREE.MeshStandardMaterial({
      roughness: 0.35,
      map: paint(1024, 512, (c) => {
        c.fillStyle = '#5f8c80';
        c.fillRect(0, 0, 1024, 512);
        for (let x = 0; x < 32; x++) for (let y = 0; y < 16; y++) {
          c.fillStyle = `hsl(${between(158, 168)} ${between(20, 27)}% ${between(68, 75)}%)`;
          c.fillRect(x * 32 + 1.5, y * 32 + 1.5, 29, 29);
        }
      }),
    }),
  );
  wall.rotation.x = Math.PI / 2;
  wall.position.set(0, 58, 38);
  scene.add(table, lip, guard, ledge, wall);

  // 旁邊的荷包蛋和蘿蔔糕
  const fried = new THREE.Group();
  const white = new THREE.Mesh(pad(9, 8.4, 0.5, { corner: 4.1, rim: 0.3, waves: 5, bump: 0.05, seed: 4 }), new THREE.MeshPhysicalMaterial({ color: '#fff8e8', roughness: 0.42, clearcoat: 0.4 }));
  const yolk = new THREE.Mesh(new THREE.SphereGeometry(1.75, 32, 20), new THREE.MeshPhysicalMaterial({ color: '#ffab14', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.15 }));
  yolk.scale.z = 0.55;
  yolk.position.set(0.4, -0.3, 0.28);
  fried.add(white, yolk);
  fried.position.set(-11.5, 15, 0.22);
  scene.add(fried);
  const radish = new THREE.MeshStandardMaterial({
    roughness: 0.6,
    map: paint(256, 256, (c) => {
      c.fillStyle = '#efe3c6';
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 26; i++) blot(c, between(0, 256), between(0, 256), between(14, 44), '186,112,40', 0.55);
      for (let i = 0; i < 14; i++) blot(c, between(0, 256), between(0, 256), between(5, 12), '110,54,18', 0.6);
    }),
  });
  const pieces = [[9, 16.5, 0.12], [14.2, 13.3, -0.1]].map(([x, y, g]) => {
    const piece = new THREE.Mesh(pad(4.6, 6.2, 1.5, { corner: 0.45 }), radish);
    piece.position.set(x, y, 0.72);
    piece.rotation.z = g;
    scene.add(piece);
    return piece;
  });

  // 蛋餅：長寬照手機的比例，火腿從左邊露出來，兩面都看得到
  const skin = crust();
  const [left, right] = [-SIZE[0] / 2, SIZE[0] / 2];
  const wide = 5.75;
  // 醬油膏，擠在朝上那一面
  const squeeze = new THREE.CatmullRomCurve3(Array.from({ length: 61 }, (_, i) => new THREE.Vector3(Math.sin((i / 60) * Math.PI * 9 + 0.4) * (1.7 + 0.2 * Math.sin(i)) + 0.75, -5.7 + i * 0.19, 0)));
  const ham = meat();
  const layers: [THREE.BufferGeometry, () => THREE.Material, number, number, number][] = [];
  const dough = () => new THREE.MeshPhysicalMaterial({ map: skin, bumpMap: skin, bumpScale: 1.2, roughness: 0.55, clearcoat: 0.18, clearcoatRoughness: 0.45 });
  layers.push(
    [pad(wide, SIZE[1], 0.42, { corner: 0.8, rim: 0.05, bump: 0.035, seed: 1 }), dough, right - wide / 2, 0.24, 1],
    [pad(wide, SIZE[1], 0.42, { corner: 0.8, rim: 0.05, bump: 0.035, seed: 2 }), dough, right - wide / 2, -0.24, 1],
    [pad(1.1, SIZE[1] - 0.1, 0.84, { corner: 0.5 }), dough, right - 0.54, 0, 1],
    [pad(5.6, SIZE[1] - 0.5, 0.2, { corner: 0.6, rim: 0.12, seed: 5 }), () => new THREE.MeshStandardMaterial({ color: '#ffd451', roughness: 0.5 }), left + 1.12 + 2.8, 0.1, 1],
    [pad(4.4, SIZE[1] - 0.7, 0.26, { corner: 0.7, rim: 0.07, seed: 7 }), () => new THREE.MeshPhysicalMaterial({ map: ham, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.35 }), left + 2.24, -0.06, 1],
    [new THREE.TubeGeometry(squeeze, 320, 0.2, 10), () => new THREE.MeshPhysicalMaterial({ color: '#4a1705', roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.25 }), 0, 0.45, 0.55],
  );
  // 切口：餅皮、蛋、火腿一層一層
  const slice = paint(716, 100, (c) => {
    const band = (x: number, y: number, w: number, h: number, color: string) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.fill(); };
    band(136, 4, 578, 92, '#d88f36');
    band(140, 8, 566, 34, '#f8dc9a');
    band(140, 58, 566, 34, '#f8dc9a');
    band(64, 38, 600, 16, '#ffd451');
    band(4, 48, 440, 22, '#f0808a');
    for (let i = 0; i < 40; i++) blot(c, between(160, 700), i % 2 ? between(12, 36) : between(62, 88), between(3, 7), i % 5 ? '214,160,84' : '80,140,50', 0.8);
  });
  /** 一塊蛋餅，可以只露出 from～to 那一段；轉的時候繞那一段自己的中心 */
  function makeCake() {
    const group = new THREE.Group();
    const inner = new THREE.Group();
    group.add(inner);
    const local = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 99), new THREE.Plane(new THREE.Vector3(0, -1, 0), 99)];
    const planes = local.map((p) => p.clone());
    for (const [geometry, make, x, z, flat] of layers) {
      const mesh = new THREE.Mesh(geometry, make());
      Object.assign(mesh.material, { clippingPlanes: planes, clipShadows: true });
      mesh.position.set(x, 0, z);
      mesh.scale.z = flat;
      mesh.castShadow = mesh.receiveShadow = true;
      inner.add(mesh);
    }
    const faces = [1, -1].map((side) => {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(7.16, 1), new THREE.MeshStandardMaterial({ map: slice, alphaTest: 0.5, roughness: 0.7, side: THREE.DoubleSide }));
      face.rotation.x = side * -Math.PI / 2;
      if (side < 0) face.rotation.set(Math.PI / 2, 0, 0);
      inner.add(face);
      return face;
    });
    scene.add(group);
    return {
      group,
      cut(from: number, end: number) {
        const to = Math.min(end, HALF);
        inner.position.y = -(from + to) / 2;
        local[0].constant = from <= -HALF ? 99 : -from;
        local[1].constant = to >= HALF ? 99 : to;
        faces[0].position.y = to;
        faces[0].visible = to < HALF;
        faces[1].position.y = from;
        faces[1].visible = from > -HALF;
      },
      pose(q: Quat, z: number, x = 0, y = 0) {
        group.quaternion.set(q[1], q[2], q[3], q[0]);
        group.position.set(x, y, z + 0.14);
        this.sync();
      },
      sync() {
        group.updateMatrixWorld();
        local.forEach((p, i) => planes[i].copy(p).applyMatrix4(inner.matrixWorld));
      },
    };
  }
  const cake = makeCake();
  const scrap = makeCake();
  // 插在切口那一頭的紙旗。切短的蛋餅滾一滾，前後調頭了火腿還是在左邊，看旗子才知道
  const flag = new THREE.Group();
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 4.6, 10), new THREE.MeshStandardMaterial({ color: '#f2d9a2', roughness: 0.7 }));
  pin.position.y = 1.7;
  const cloth = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[0, 0], [0, 2.1], [2.9, 1.05]].map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.MeshStandardMaterial({ color: '#2f78d6', roughness: 0.8, side: THREE.DoubleSide, emissive: '#2f78d6', emissiveIntensity: 0.25 }));
  cloth.position.set(0.1, 1.75, 0);
  flag.add(pin, cloth);
  flag.traverse((o) => { o.castShadow = true; });
  flag.visible = false;
  cake.group.add(flag);
  let pop = 1;
  cake.cut(-HALF, HALF);
  scrap.group.visible = false;

  // 刀：刀背朝上，刀刃貼著左右方向
  const knife = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.16, 4.4), new THREE.MeshStandardMaterial({ color: '#e3e8ea', metalness: 0.75, roughness: 0.24 }));
  blade.position.z = 2.2;
  const edge = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.4, roughness: 0.2 }));
  edge.position.z = 0.25;
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.95, 9, 8, 20), new THREE.MeshStandardMaterial({ color: '#6b3a20', roughness: 0.6 }));
  grip.rotation.z = Math.PI / 2;
  grip.position.set(11, 0, 3.4);
  knife.add(blade, edge, grip);
  knife.traverse((o) => { o.castShadow = true; });
  knife.visible = false;
  scene.add(knife);

  // 對面的客人
  const guest = createGuest();
  scene.add(guest.body, guest.cap, guest.phone, guest.cup, guest.reachIn, ...guest.drops);
  /** 最後他是回來拿手機的，手上空空 */
  let empty = false;
  const present = (on: boolean) => { for (const o of [guest.body, guest.cap, guest.phone, guest.cup]) o.visible = on && !(empty && o === guest.phone); };
  present(false);

  const things = createThings(radish);
  const nut = createNut();
  scene.add(...Object.values(things), nut);

  // 關掉重力會浮起來的東西：在半空中也是用同一套算式轉
  interface Loose { mesh: THREE.Object3D; home: THREE.Vector3; rest: THREE.Quaternion; inertia: Vec; body: Body; v: THREE.Vector3; state: 'home' | 'up' | 'down'; drift: Spot; spin: Vec; pace: number }
  const loose = (mesh: THREE.Object3D, size: Vec, drift: Spot, spin: Vec, pace = 1.5): Loose => ({
    mesh, home: mesh.position.clone(), rest: mesh.quaternion.clone(), inertia: box(size), body: { q: [1, 0, 0, 0], w: [0, 0, 0] }, v: new THREE.Vector3(), state: 'home', drift, spin, pace,
  });
  const floats = [
    loose(fried, [9, 8.4, 1], [2.4, -2, 13], [0.5, 0.3, 0.8]),
    loose(pieces[0], [4.6, 6.2, 1.5], [-0.8, -1.5, 17], [2.4, 0.2, 0.3]),
    loose(pieces[1], [4.6, 6.2, 1.5], [-2.6, -1, 9], [0.4, 1.3, 1.5]),
    // 帽子先直直往上離開頭，才不會從頭髮裡穿出來
    loose(guest.cap, [16, 18, 7], [-5, -3, 8.5], [-0.06, 0.14, 0.3], 4),
    loose(guest.phone, SIZE, [-9.5, -4, 2], [1.7, 0.1, 0.4]),
    loose(guest.cup, [6, 6, 10], [0.6, -3, 9], [0.7, 0.4, 0.2]),
  ];
  let weightless = false;
  let treating: 'you' | 'him' | null = null;
  const TEA = { you: new THREE.Vector3(3.5, -0.5, 4.4), him: new THREE.Vector3(0, 27.6, 10.9) };
  let clatter = () => {};

  // 火腿經過的地方
  const MOST = 260;
  const ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOST * 6), 3));
  ribbon.setIndex(Array.from({ length: MOST - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
  const trail = new THREE.Mesh(ribbon, new THREE.MeshBasicMaterial({ color: '#ff7f8c', side: THREE.DoubleSide, transparent: true, opacity: 0.8, depthWrite: false }));
  trail.frustumCulled = false;
  trail.visible = false;
  scene.add(trail);

  // 熱氣和油花
  const cloud = puff();
  const steam = Array.from({ length: 9 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloud, transparent: true, opacity: 0, depthWrite: false }));
    scene.add(s);
    return { s, age: i / 9, x: between(-6, 6), y: between(-6, 10) };
  });
  let burst = 0;
  const drops = Array.from({ length: 60 }, () => ({ p: new THREE.Vector3(0, 0, -9), v: new THREE.Vector3() }));
  const dropGeometry = new THREE.BufferGeometry();
  dropGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(180), 3));
  const oil = new THREE.Points(dropGeometry, new THREE.PointsMaterial({ map: cloud, color: '#ffd98a', size: 0.62, transparent: true, depthWrite: false }));
  oil.frustumCulled = false;
  scene.add(oil);

  // 慢動作時整間店暗下來，只留半空中的東西
  const dimmed = [wall, table, guest.body, guest.cap, guest.phone, guest.cup, ledge].flatMap((o) => {
    const found: THREE.MeshStandardMaterial[] = [];
    o.traverse((m) => { if (m instanceof THREE.Mesh) found.push(m.material); });
    return found;
  }).filter((m, i, all) => all.indexOf(m) === i).map((m) => ({ m, base: m.color.clone(), glow: m.emissiveIntensity }));
  let shade = 1;

  let view: View = 'table';
  let shake = 0;
  let clock = 0;
  let steal = -1;
  let slide = 0;
  let bitten = () => {};
  const scrapAt = new THREE.Vector3();
  const eye = { up: 52, far: 1, high: 0, y: 0, turn: 0 };
  const size = { w: 1, h: 1 };
  const fit = () => {
    size.w = box_.clientWidth || 1;
    size.h = box_.clientHeight || 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(size.w, size.h, false);
    camera.aspect = size.w / size.h;
    camera.updateProjectionMatrix();
  };
  fit();
  const quat = (o: THREE.Object3D): Quat => [o.quaternion.w, o.quaternion.x, o.quaternion.y, o.quaternion.z];

  function settle(f: Loose) {
    f.state = 'home';
    f.mesh.position.copy(f.home);
    f.mesh.quaternion.copy(f.rest);
  }
  function drift(f: Loose, frame: number) {
    if (f.state === 'home') return;
    f.body = step(f.body, frame, f.inertia);
    const [w, x, y, z] = f.body.q;
    f.mesh.quaternion.set(x, y, z, w);
    if (f.state === 'up') {
      const k = 1 - Math.exp(-frame * f.pace);
      const aside = 1 - Math.exp(-frame * 1);
      const [dx, dy, dz] = f.drift;
      const goal = [f.home.x + dx, f.home.y + dy, f.home.z + dz + Math.sin(clock * 0.8 + f.home.x) * 0.7];
      f.mesh.position.x += (goal[0] - f.mesh.position.x) * aside;
      f.mesh.position.y += (goal[1] - f.mesh.position.y) * aside;
      f.mesh.position.z += (goal[2] - f.mesh.position.z) * k;
      return;
    }
    f.v.z -= 260 * frame;
    f.mesh.position.addScaledVector(f.v, frame);
    const k = 1 - Math.exp(-frame * 16);
    f.mesh.position.x += (f.home.x - f.mesh.position.x) * k;
    f.mesh.position.y += (f.home.y - f.mesh.position.y) * k;
    f.mesh.quaternion.slerp(f.rest, k);
    f.body.q = quat(f.mesh);
    if (f.mesh.position.z <= f.home.z) { settle(f); clatter(); }
  }

  /** 筷子伸進來、夾住、抽走 */
  function stealing(frame: number) {
    if (steal < 0) return;
    steal += frame;
    const tip = guest.reachIn.position;
    const [from, over, down] = [new THREE.Vector3(5, 44, 26), scrapAt.clone().setZ(4), scrapAt.clone().setZ(0.7)];
    const smooth = (a: number, b: number) => { const k = Math.min(Math.max((steal - a) / (b - a), 0), 1); return k * k * (3 - 2 * k); };
    guest.reachIn.visible = true;
    if (steal < 0.55) tip.lerpVectors(from, over, smooth(0, 0.5));
    else if (steal < 0.8) tip.lerpVectors(over, down, smooth(0.55, 0.72));
    else tip.lerpVectors(down, from, smooth(0.85, 1.45));
    guest.pinch(smooth(0.66, 0.8));
    if (steal > 0.8) {
      scrap.pose([Math.cos(0.12), Math.sin(0.12) * smooth(0.85, 1.2), 0, 0], tip.z - 0.1, tip.x, tip.y);
    }
    if (steal > 1.45) { steal = -1; guest.reachIn.visible = scrap.group.visible = false; bitten(); }
  }

  const ray = new THREE.Vector3();
  return {
    guest,
    present,
    pose: (q: Quat, z: number, x = 0, y = 0) => cake.pose(q, z, x, y),
    look(next: View) { view = next; box_.dataset.view = next; },
    show(on: boolean) { cake.group.visible = on; },
    /** 只留 length 公分，切掉的是遠的那一頭 */
    trim(length: number) { cake.cut(-HALF, -HALF + length); flag.position.y = Math.min(length, SIZE[1]) / 2; },
    flag(on: boolean) { flag.visible = on; pop = on && !calm ? 0 : 1; },
    /** 旗子尖端在畫面上的位置（px） */
    flagTip() { cloth.localToWorld(ray.set(0, 2.3, 0)); return this.spot(ray.x, ray.y, ray.z); },
    knife(y: number | null, z = 1.7) {
      knife.visible = y !== null;
      knife.position.set(0, y ?? 0, z);
    },
    /** 切下來的那塊往前滑開，客人的筷子伸過來夾走 */
    chop(length: number, done: () => void, whole = SIZE[1]) {
      scrap.cut(-HALF + length, -HALF + whole);
      scrap.group.visible = length < whole - 0.05;
      scrapAt.set(0.6, length / 2 + 1.6, 0.4);
      scrap.pose([1, 0, 0, 0], 0.4, 0, length / 2);
      bitten = done;
      slide = 0;
      steal = scrap.group.visible ? 0 : -1;
      if (steal < 0) done();
    },
    weight(on: boolean, onClatter = () => {}) {
      weightless = !on;
      clatter = onClatter;
      for (const f of floats) {
        if (on) { if (f.state === 'up') { f.state = 'down'; f.v.set(0, 0, 0); } }
        else { f.state = 'up'; f.body = { q: quat(f.mesh), w: f.spin }; }
      }
      guest.drops.forEach((d, i) => { d.visible = !on && guest.body.visible; d.position.set(10.4 + i * 0.4, 31, 17); });
    },
    /** 客人的手機掉到煎台邊上；back 是還給他 */
    dropPhone(back = false) {
      const f = floats[4];
      if (back) { f.home.set(...guest.rest.phone); f.rest.setFromEuler(new THREE.Euler(-1.15, 0, Math.PI)); }
      else { f.home.set(1.5, 15.6, 0.5); f.rest.setFromEuler(new THREE.Euler(0, 0, -1.2)); }
      if (f.state === 'home') settle(f);
    },
    tidy() { weightless = false; for (const f of floats) settle(f); guest.drops.forEach((d) => { d.visible = false; }); },
    things,
    tape(on: boolean) { for (const t of Object.values(things)) t.getObjectByName('tape')!.visible = on; },
    noPhone(on: boolean) { empty = on; },
    /** 奶茶推到你面前，或他自己喝 */
    treat(to: 'you' | 'him' | null) { treating = to; },
    nut,
    sides(on: boolean) { fried.visible = on; for (const p of pieces) p.visible = on; guest.phone.visible = on && guest.body.visible && !empty; },
    place(o: THREE.Object3D, q: Quat, x: number, y: number, z: number) {
      o.quaternion.set(q[1], q[2], q[3], q[0]);
      o.position.set(x, y, z);
    },
    /** 桌上某一點在畫面上的位置（px） */
    spot(x: number, y: number, z: number) {
      ray.set(x, y, z).project(camera);
      return { x: (ray.x * 0.5 + 0.5) * size.w, y: (0.5 - ray.y * 0.5) * size.h };
    },
    /** 桌面上 1 公分大約幾 px，拖刀用 */
    scale() {
      const y = (v: number) => ray.set(0, v, 0).project(camera).y;
      return (Math.abs(y(2) - y(0)) / 4) * size.h;
    },
    /** 先把整條彩帶算好，之後只決定露出多少 */
    trace(track: Track, height: (k: number) => number) {
      const p = ribbon.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < MOST; i++) {
        const k = i / (MOST - 1);
        const q = at(track, k * track.time);
        const z = Math.max(height(k), reach(q)) + 0.14;
        [-1.1, 1.1].forEach((y, side) => {
          const v = turn(q, [left, y, 0] as Vec);
          p.setXYZ(i * 2 + side, v[0], v[1], v[2] + z);
        });
      }
      p.needsUpdate = true;
    },
    reveal(k: number | null) {
      trail.visible = k !== null;
      ribbon.setDrawRange(0, Math.max(0, Math.floor((k ?? 0) * (MOST - 1))) * 6);
    },
    splash(power = 1, half: [number, number] = [SIZE[0] * 0.56, SIZE[1] * 0.53]) {
      burst = 1;
      if (calm) return;
      shake = power;
      for (const d of drops) {
        const g = Math.random() * 6.283;
        d.p.set(Math.cos(g) * half[0], Math.sin(g) * half[1], 0.2);
        d.v.set(Math.cos(g) * (5 + Math.random() * 16), Math.sin(g) * (5 + Math.random() * 16), 12 + Math.random() * 30).multiplyScalar(power);
      }
    },
    resize: fit,
    render(frame: number, high = cake.group.position.z) {
      clock += frame;
      const ease = 1 - Math.exp(-frame * (view === 'slow' || view === 'watch' ? 5 : view === 'seat' || eye.turn > 0.01 ? 2.2 : view === 'guest' || view === 'float' ? 4 : 9));
      const narrow = Math.max(17 / camera.aspect, 23) / 0.536;
      const goals: Record<View, typeof eye> = {
        table: { up: 52, far: narrow, high: 0, y: 0, turn: 0 },
        air: { up: 46, far: narrow * 1.2, high: high * 0.8, y: 0, turn: 0 },
        slow: { up: 24, far: Math.max(17.5 / camera.aspect, 20) / 0.536, high, y: 0, turn: 0 },
        // 慢動作，但客人整張臉都在後面
        watch: { up: 22, far: Math.max(18.5 / camera.aspect, 28) / 0.536, high: high + 2.5, y: 0, turn: 0 },
        float: { up: 15, far: Math.max(27 / camera.aspect, 36) / 0.536, high: 20.5, y: 0, turn: 0 },
        guest: { up: 9, far: Math.max(25 / camera.aspect, 33) / 0.536, high: 17, y: 30, turn: 0 },
        seat: { up: 52, far: narrow, high: 0, y: 0, turn: Math.PI },
        tray: { up: 58, far: Math.max(29 / camera.aspect, 40) / 0.536, high: high * 0.4, y: 2.6, turn: 0 },
      };
      const goal = goals[view];
      if (eye.far === 1) Object.assign(eye, goal);
      for (const key of ['up', 'far', 'high', 'y', 'turn'] as const) eye[key] += (goal[key] - eye[key]) * (calm ? 1 : ease);
      shake = Math.max(0, shake - frame * 4);
      const g = (eye.up * Math.PI) / 180;
      const jolt = shake * shake * 0.35 * Math.sin(clock * 90);
      const flat = Math.cos(g) * eye.far;
      camera.position.set(Math.sin(eye.turn) * flat, eye.y - Math.cos(eye.turn) * flat, eye.high + Math.sin(g) * eye.far + jolt);
      camera.lookAt(0, eye.y, eye.high + jolt + (view === 'slow' ? 0 : 0.6));
      const dim = view === 'slow' ? 0.34 : view === 'watch' ? 0.45 : view === 'float' && weightless ? 0.62 : 1;
      shade += (dim - shade) * ease;
      for (const { m, base, glow } of dimmed) { m.color.copy(base).multiplyScalar(shade); m.emissiveIntensity = glow * shade; }

      if (steal >= 0 && steal < 0.8) {
        slide = Math.min(1, slide + frame * 4);
        const k = 1 - (1 - slide) ** 2;
        scrap.pose([1, 0, 0, 0], 0.4, scrapAt.x * k, scrapAt.y - 1.6 * (1 - k));
      }
      stealing(frame);
      if (guest.body.visible) guest.update(frame, floats[3].state === 'home');
      for (const f of floats) drift(f, frame);
      if (floats[5].state === 'home') guest.cup.position.lerp(treating ? TEA[treating] : floats[5].home, calm || !treating ? 1 : 1 - Math.exp(-frame * 6));
      guest.drops.forEach((d, i) => {
        if (!d.visible) return;
        d.position.z = 18.5 + i * 2.2 + Math.sin(clock * 1.1 + i) * 0.6;
        d.position.x = 11 + Math.sin(clock * 0.5 + i * 2) * 1.6 - i * 0.5;
        d.scale.set(1 + Math.sin(clock * 5 + i) * 0.08, 1, 1 - Math.sin(clock * 5 + i) * 0.08);
      });

      if (pop < 1) pop = Math.min(1, pop + frame * 5);
      flag.scale.setScalar(0.01 + 0.99 * pop + Math.sin(pop * Math.PI) * 0.35);

      burst = Math.max(0, burst - frame * 0.7);
      for (const p of steam) {
        p.age += frame * (0.16 + burst * 0.25);
        if (p.age > 1) { p.age = 0; p.x = (Math.random() - 0.5) * 12; p.y = (Math.random() - 0.3) * 14; }
        p.s.position.set(p.x + Math.sin(clock * 0.7 + p.x) * 0.8, p.y, 1 + p.age * 15);
        p.s.scale.setScalar(4 + p.age * 9);
        p.s.material.opacity = view !== 'table' && view !== 'air' ? 0 : Math.sin(p.age * Math.PI) * (0.045 + burst * 0.16);
      }
      const spots = dropGeometry.attributes.position as THREE.BufferAttribute;
      drops.forEach((d, i) => {
        d.v.z -= 110 * frame;
        d.p.addScaledVector(d.v, frame);
        spots.setXYZ(i, d.p.x, d.p.y, d.p.z < 0 ? -9 : d.p.z);
      });
      spots.needsUpdate = true;
      renderer.render(scene, camera);
    },
  };
}
export type FlipScene = ReturnType<typeof createScene>;
