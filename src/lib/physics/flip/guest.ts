/** 坐在對面的客人：帽子、手機、奶茶，還有一雙會伸過來偷夾的筷子 */
import * as THREE from 'three';
import { pad, paint } from './paint';

const HEAD = 24;
/** 燈在煎台正上方，照不太到他的臉，所以自己亮一點 */
const matte = (color: string, roughness = 0.75, glow = 0.3) => new THREE.MeshStandardMaterial({ color, roughness, emissive: color, emissiveIntensity: glow });

export function createPhone() {
  const phone = new THREE.Group();
  const shell = new THREE.Mesh(pad(7.16, 14.76, 0.78, { corner: 1.1 }), new THREE.MeshPhysicalMaterial({ color: '#7b98b8', roughness: 0.35, clearcoat: 0.6 }));
  const glass = new THREE.Mesh(pad(6.6, 14.2, 0.1, { corner: 0.9 }), new THREE.MeshStandardMaterial({
    roughness: 0.15,
    map: paint(256, 512, (c) => {
      c.fillStyle = '#10151c';
      c.fillRect(0, 0, 256, 512);
      c.fillStyle = '#27405e';
      c.fillRect(14, 70, 228, 210);
      c.fillStyle = '#dfe7ee';
      for (const [y, w] of [[310, 200], [338, 160], [366, 184]]) c.fillRect(20, y, w, 12);
      c.beginPath();
      c.moveTo(110, 140); c.lineTo(156, 172); c.lineTo(110, 204);
      c.fill();
    }),
  }));
  glass.position.z = 0.38;
  const bump = new THREE.Mesh(pad(3, 3, 0.4, { corner: 0.8 }), matte('#58738f', 0.4));
  bump.position.set(1.7, 5.4, -0.42);
  phone.add(shell, glass, bump);
  for (const [x, y] of [[1.1, 6], [2.3, 4.8], [2.3, 6]]) {
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.2, 24), matte('#0d1218', 0.1));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(x, y, -0.66);
    phone.add(lens);
  }
  return phone;
}

export function createGuest() {
  const body = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D = body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    into.add(mesh);
    return mesh;
  };
  const ball = (r: number) => new THREE.SphereGeometry(r, 32, 24);
  const skin = matte('#f0b48e', 0.7, 0.34);
  const eyelid = matte('#dc9a74', 0.7, 0.3);
  const hair = matte('#2b2320', 0.8, 0.1);
  const shirt = new THREE.MeshStandardMaterial({
    roughness: 0.9,
    map: paint(64, 256, (c) => {
      for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#f2ead8' : '#4a7fb0'; c.fillRect(0, i * 16, 64, 16); }
    }),
  });

  const chest = add(new THREE.CapsuleGeometry(7.5, 9, 8, 32), shirt, 0, 43, 3);
  chest.rotation.z = Math.PI / 2;
  chest.scale.set(1.2, 1, 0.8);
  add(new THREE.CylinderGeometry(3, 3.4, 5, 24), skin, 0, 42, 13.5).rotation.x = Math.PI / 2;

  const head = new THREE.Group();
  head.position.set(0, 40, HEAD);
  body.add(head);
  add(ball(8), skin, 0, 0, 0, head).scale.set(0.95, 0.92, 1.12);
  add(ball(8.2), hair, 0, 1.5, 1.3, head).scale.set(0.97, 0.9, 1.08);
  const tufts: THREE.Mesh[] = [];
  for (const [x, y, g] of [[-2, 0.5, 0.35], [0.5, 1, -0.1], [2.6, 0.8, -0.5]]) {
    const tuft = add(new THREE.ConeGeometry(0.9, 4, 10), hair, x, y, 10.6, head);
    tuft.rotation.set(Math.PI / 2, 0, g);
    tufts.push(tuft);
  }
  for (const x of [-7.7, 7.7]) add(ball(1.7), skin, x, 0, -0.5, head).scale.set(0.6, 0.8, 1.2);
  add(ball(1.35), matte('#e58f73', 0.5), 0, -7.7, -0.7, head);
  for (const x of [-4.7, 4.7]) add(ball(1.5), matte('#ee9d84', 0.9), x, -5.4, -2.1, head).scale.set(1, 0.45, 0.75);

  const pupils: THREE.Mesh[] = [], lids: THREE.Mesh[] = [], brows: THREE.Mesh[] = [];
  for (const x of [-2.35, 2.35]) {
    add(ball(1.95), matte('#fff', 0.3, 0.35), x, -6.1, 1.9, head);
    pupils.push(add(ball(0.8), matte('#1a1412', 0.2, 0), x * 0.94, -7.55, 1.9, head));
    const lid = add(new THREE.SphereGeometry(2.08, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), eyelid, x, -6.1, 1.9, head);
    lids.push(lid);
    const brow = add(new THREE.CapsuleGeometry(0.42, 2.4, 6, 12), hair, x * 1.05, -6.7, 4.9, head);
    brow.rotation.z = Math.PI / 2;
    brows.push(brow);
  }
  const mouth = add(new THREE.CapsuleGeometry(0.42, 1.9, 6, 14), matte('#9a3b34', 0.5), 0, -6.9, -4.1, head);
  mouth.rotation.z = Math.PI / 2;

  // 帽子戴在頭上，但不掛在頭底下：關掉重力時它要自己飄
  const cap = new THREE.Group();
  const cloth = matte('#c8352c', 0.8);
  const dome = add(new THREE.SphereGeometry(8.7, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), cloth, 0, 0.7, 0, cap);
  dome.rotation.x = Math.PI / 2;
  dome.scale.set(1, 0.72, 0.98);
  const brim = add(pad(12, 7, 0.5, { corner: 3.4 }), cloth, 0, -9.6, 0.4, cap);
  brim.rotation.x = 0.18;
  const badge = add(new THREE.PlaneGeometry(8.4, 3.6), new THREE.MeshStandardMaterial({
    roughness: 0.8, transparent: true,
    map: paint(420, 180, (c) => {
      c.fillStyle = '#ffd84a';
      c.font = '900 120px "Noto Sans TC","PingFang TC",sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('進香團', 210, 96);
    }),
  }), 0, -7.85, 3.4, cap);
  badge.rotation.x = Math.PI / 2 - 0.42;
  const CAP: [number, number, number] = [0, 40, HEAD + 4.6];
  cap.position.set(...CAP);

  const phone = createPhone();
  const PHONE: [number, number, number] = [0, 31, 12.6];
  phone.position.set(...PHONE);
  phone.rotation.set(-1.15, 0, Math.PI);

  const arms = new THREE.Group();
  body.add(arms);
  for (const side of [-1, 1]) {
    const [from, to] = [new THREE.Vector3(side * 13, 42, 4), new THREE.Vector3(side * 4.4, 31.5, 11)];
    const arm = add(new THREE.CapsuleGeometry(2, from.distanceTo(to), 6, 18), skin, 0, 0, 0, arms);
    arm.position.lerpVectors(from, to, 0.5);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    add(ball(2.3), skin, to.x, to.y, to.z, arms).scale.set(0.8, 1, 1.15);
  }

  const cup = new THREE.Group();
  const tea = new THREE.MeshPhysicalMaterial({ color: '#c99566', roughness: 0.3, clearcoat: 0.7 });
  add(new THREE.CylinderGeometry(3.1, 2.5, 8.6, 32), tea, 0, 0, 0, cup).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(3.25, 3.25, 0.3, 32), matte('#f6f0e0', 0.4), 0, 0, 4.4, cup).rotation.x = Math.PI / 2;
  const straw = add(new THREE.CylinderGeometry(0.42, 0.42, 7, 14), matte('#e0567a', 0.4), 0.9, 0, 6.6, cup);
  straw.rotation.set(Math.PI / 2, 0, 0.18);
  const CUP: [number, number, number] = [10.4, 31, 10.9];
  cup.position.set(...CUP);
  const drops = [1.5, 1.1, 0.8, 0.6, 0.45].map((r) => { const d = new THREE.Mesh(ball(r), tea); d.visible = false; return d; });

  // 筷子和手：原點在筷子尖端
  const reachIn = new THREE.Group();
  const wood = matte('#a8663a', 0.5);
  const sticks = [-1, 1].map((side) => {
    const s = add(new THREE.CylinderGeometry(0.42, 0.24, 21, 14), wood, side * 0.7, 8.4, 6.2, reachIn);
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.8, 0.6));
    return s;
  });
  add(ball(2.6), skin, 0.6, 15, 10, reachIn).scale.set(1.2, 1, 0.9);
  const sleeve = add(new THREE.CapsuleGeometry(2.2, 16, 6, 18), skin, 1.2, 25, 13.5, reachIn);
  sleeve.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.05, 0.94, 0.34).normalize());
  reachIn.visible = false;

  let awake = 0;
  let wide = 0;
  let talking = 0;
  let clock = 0;
  return {
    body, cap, phone, cup, drops, reachIn, arms,
    rest: { cap: CAP, phone: PHONE, cup: CUP },
    /** 0＝在滑手機，1＝抬頭看你 */
    wake(k: 0 | 1) { wide = k; },
    talk(seconds: number) { talking = seconds; },
    pinch(k: number) { sticks.forEach((s, i) => { s.position.x = (i ? 1 : -1) * (0.7 + (1 - k) * 0.9); }); },
    update(frame: number, hatted: boolean) {
      tufts.forEach((t) => { t.visible = !hatted; });
      clock += frame;
      talking = Math.max(0, talking - frame);
      awake += (wide - awake) * (1 - Math.exp(-frame * 7));
      const blink = clock % 3.7 < 0.13 ? 1 : 0;
      head.rotation.x = 0.3 * (1 - awake);
      head.rotation.z = awake * Math.sin(clock * 0.9) * 0.05;
      pupils.forEach((p) => { p.position.z = 1.9 - 1.1 * (1 - awake); p.position.y = -7.55 + 0.2 * (1 - awake); });
      lids.forEach((l) => { l.rotation.x = Math.PI / 2 - 0.15 + Math.max(0.95 * (1 - awake), blink * 1.5); });
      brows.forEach((b, i) => { b.position.z = 4.5 + awake * 0.6; b.rotation.y = (i ? -1 : 1) * 0.18 * awake; });
      const open = talking > 0 ? 0.6 + Math.abs(Math.sin(clock * 13)) * 1.7 : 0.45;
      mouth.scale.set(open, 1, 1);
    },
  };
}
export type Guest = ReturnType<typeof createGuest>;
