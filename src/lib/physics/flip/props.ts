/** 檯面上的五樣東西，左邊都貼一小塊粉紅膠帶；還有太空站那顆蝶形螺帽 */
import * as THREE from 'three';
import type { Vec } from './core';
import { createPhone } from './guest';
import { between, blot, pad, paint } from './paint';

const matte = (color: string, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness });
const tapeMaterial = new THREE.MeshStandardMaterial({ color: '#ff5f86', roughness: 0.55, side: THREE.DoubleSide, emissive: '#ff5f86', emissiveIntensity: 0.18 });

/** 包在左邊的膠帶，多一小截露在外面，翻過去還看得到 */
function tape(half: number, thick: number, length = 2.2) {
  const g = new THREE.Group();
  g.name = 'tape';
  const wrap = new THREE.Mesh(new THREE.BoxGeometry(1.5, length, thick + 0.16), tapeMaterial);
  wrap.position.x = -half + 0.68;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1, length, 0.12), tapeMaterial);
  tail.position.x = -half - 0.45;
  g.add(wrap, tail);
  return g;
}

function remote() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(pad(4.5, 18, 2, { corner: 0.9 }), matte('#2b2d31', 0.5)));
  const colors = ['#e5483a', '#e9e4d6', '#e9e4d6', '#4b7bd1'];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 3; c++) {
    if (r === 0 && c === 1) continue;
    const key = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.3, 18), matte(r === 0 ? colors[c && 3] : r > 5 ? '#8c9096' : '#e9e4d6', 0.5));
    key.rotation.x = Math.PI / 2;
    key.position.set((c - 1) * 1.25, 6.9 - r * 1.55, 1.02);
    g.add(key);
  }
  // 包著保鮮膜
  g.add(new THREE.Mesh(pad(4.75, 18.7, 2.2, { corner: 1, rim: 0.05, seed: 3 }), new THREE.MeshPhysicalMaterial({ color: '#fff', transparent: true, opacity: 0.16, roughness: 0.12, clearcoat: 1, depthWrite: false })));
  g.add(tape(2.25, 2.1));
  return g;
}
function stick() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, 22, 20), matte('#d9a766', 0.6)));
  for (const y of [-9.6, -9]) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.25, 20), matte('#a63a2c')); ring.position.y = y; g.add(ring); }
  g.add(tape(0.4, 0.8, 2.2));
  return g;
}
function radish(material: THREE.Material) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(pad(6, 6, 1.5, { corner: 0.5 }), material), tape(3, 1.5));
  return g;
}
function egg() {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(2.2, 40, 28), new THREE.MeshPhysicalMaterial({
    roughness: 0.4, clearcoat: 0.5,
    map: paint(512, 256, (c) => {
      c.fillStyle = '#b9824e';
      c.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 24; i++) blot(c, between(0, 512), between(0, 256), between(20, 60), i % 2 ? '224,176,122' : '120,70,34', 0.4);
      // 敲過的裂紋
      c.strokeStyle = 'rgba(66,30,12,.75)';
      c.lineCap = 'round';
      for (let i = 0; i < 46; i++) {
        let [x, y, a] = [between(0, 512), between(0, 256), between(0, 6.3)];
        c.lineWidth = between(1.2, 3.6);
        c.beginPath();
        c.moveTo(x, y);
        for (let k = 0; k < 5; k++) { a += between(-0.8, 0.8); x += Math.cos(a) * 17; y += Math.sin(a) * 17; c.lineTo(x, y); }
        c.stroke();
      }
    }),
  }));
  shell.scale.y = 2.9 / 2.2;
  const flag = tape(2.2, 0.9, 2);
  g.add(shell, flag);
  return g;
}

export function createThings(cake: THREE.Material) {
  const phone = new THREE.Group();
  phone.add(createPhone(), tape(3.58, 0.8));
  const all: Record<string, THREE.Group> = { phone, remote: remote(), stick: stick(), radish: radish(cake), egg: egg() };
  for (const g of Object.values(all)) { g.traverse((o) => { o.castShadow = true; }); g.visible = false; }
  return all;
}

/** 蝶形螺帽：螺絲孔朝左右（x），兩片翅膀在前後（y）。轉動慣量用一個圓柱加兩片方塊算 */
const HUB = { r: 1.9, h: 4.2 }, WING = { x: 3.2, y: 5.2, z: 0.9, out: 4 };
export const nutInertia = (): Vec => {
  const hub = Math.PI * HUB.r ** 2 * HUB.h, wing = 2 * WING.x * WING.y * WING.z;
  const side = hub * (HUB.r ** 2 / 4 + HUB.h ** 2 / 12);
  return [
    hub * HUB.r ** 2 / 2 + wing * ((WING.y ** 2 + WING.z ** 2) / 12 + WING.out ** 2),
    side + wing * ((WING.x ** 2 + WING.z ** 2) / 12),
    side + wing * ((WING.x ** 2 + WING.y ** 2) / 12 + WING.out ** 2),
  ];
};
export function createNut() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#c3c8cc', metalness: 0.85, roughness: 0.32 });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(HUB.r, HUB.r + 0.25, HUB.h, 40), steel);
  hub.rotation.z = -Math.PI / 2;
  g.add(hub);
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, HUB.h + 0.06, 28), new THREE.MeshStandardMaterial({ color: '#17191c', roughness: 0.9 }));
  hole.rotation.z = Math.PI / 2;
  g.add(hole);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(pad(WING.x, WING.y, WING.z, { corner: 1.2 }), steel);
    wing.position.y = s * WING.out;
    g.add(wing);
  }
  // 塗紅的那一頭，跟火腿一樣從左邊開始
  const mark = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.42, 16, 40), new THREE.MeshStandardMaterial({ color: '#e5483a', roughness: 0.5 }));
  mark.rotation.y = Math.PI / 2;
  mark.position.x = -HUB.h / 2;
  g.add(mark);
  g.traverse((o) => { o.castShadow = true; });
  g.visible = false;
  return g;
}
