/**
 * 所有圖都是程式畫的。單位是「一個箱子」：畫之前先把 ctx 縮放好，原點在圖的正中央。
 * 只用 2D canvas，畫好再交給 Phaser 當材質。
 */
type G = CanvasRenderingContext2D;

export const INK = '#241326';
const CREAM = '#fff6e3';
const SKIN = '#f3b58c';
const LINE = 0.055;

export interface Flavor {
  name: string;
  wall: string;
  /** 牆上的磁磚縫與花紋 */
  tile: string;
  awning: string;
  juice: string;
  /** 果汁的暗面、背光處 */
  deep: string;
  /** 果汁的亮面 */
  light: string;
  blouse: string;
  /** 牆上大數字的顏色 */
  figure: string;
}

export const FLAVORS: Flavor[] = [
  { name: '火龍果', wall: '#bfe9d3', tile: '#a6dcc3', awning: '#e5006e', juice: '#ec0a7c', deep: '#a90058', light: '#ff6fb1', blouse: '#ffc61a', figure: '#17694a' },
  { name: '芒果', wall: '#35b9c4', tile: '#2ba6b1', awning: '#e8431f', juice: '#ffb400', deep: '#e07f00', light: '#ffdc63', blouse: '#ff6f91', figure: '#07424c' },
  { name: '西瓜', wall: '#ffe3a1', tile: '#f8d485', awning: '#0c8a57', juice: '#f8324a', deep: '#b8142e', light: '#ff8590', blouse: '#4fb6e8', figure: '#8f5200' },
  { name: '芭樂', wall: '#ffb8cb', tile: '#f9a2ba', awning: '#2f7d32', juice: '#9ed62b', deep: '#5f9c0e', light: '#d9f587', blouse: '#3b6fe0', figure: '#98204c' },
  { name: '葡萄', wall: '#ffd33d', tile: '#f7c31f', awning: '#5b2a9d', juice: '#7a2bc0', deep: '#4a1484', light: '#b67cf0', blouse: '#19a58c', figure: '#7a4300' },
  { name: '柳丁', wall: '#9fd2f5', tile: '#87c3ec', awning: '#1d56c9', juice: '#ff7f0e', deep: '#cf5200', light: '#ffb566', blouse: '#e5325c', figure: '#174f92' },
];

const TAU = Math.PI * 2;

function ink(g: G, width = LINE) {
  g.strokeStyle = INK;
  g.lineWidth = width;
  g.lineJoin = g.lineCap = 'round';
  g.stroke();
}
function disc(g: G, x: number, y: number, r: number, fill: string) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = fill;
  g.fill();
}
/** 讓形狀有手畫的歪：同一個 seed 永遠同一個樣子 */
function noise(seed: number) {
  const v = Math.sin(seed * 127.1) * 43758.5453;
  return v - Math.floor(v);
}

/* ---------------------------- 水果 ---------------------------- */

const whole: ((g: G) => void)[] = [
  // 火龍果
  (g) => {
    const scale = (a: number, r: number, len: number) => {
      const x = Math.cos(a) * r * 0.86, y = Math.sin(a) * r;
      g.beginPath();
      g.moveTo(x - Math.sin(a) * 0.12, y + Math.cos(a) * 0.12);
      g.quadraticCurveTo(x + Math.cos(a) * len * 0.7, y + Math.sin(a) * len * 0.5 - 0.02, x + Math.cos(a) * len, y + Math.sin(a) * len - 0.1);
      g.quadraticCurveTo(x + Math.cos(a) * 0.05, y + Math.sin(a) * 0.05 - 0.02, x + Math.sin(a) * 0.12, y - Math.cos(a) * 0.12);
      g.closePath();
      g.fillStyle = '#9ed43a';
      g.fill();
      ink(g, 0.04);
    };
    for (const a of [-1.57, -1.05, -2.09, -0.5, -2.64, 0.1, 3.04, 0.75, 2.39]) scale(a, 0.42, 0.22);
    g.beginPath();
    g.ellipse(0, 0.02, 0.41, 0.46, 0, 0, TAU);
    g.fillStyle = '#ef1c84';
    g.fill();
    ink(g);
    g.save();
    g.clip();
    g.fillStyle = '#b80060';
    g.beginPath();
    g.ellipse(-0.14, 0.12, 0.44, 0.48, 0, 0, TAU);
    g.rect(0.6, -0.6, -1.2, 1.2);
    g.fill('evenodd');
    g.restore();
    for (const [x, y, r] of [[-0.2, -0.16, -0.35], [0.06, -0.27, 0.1], [0.24, 0.0, 0.45], [-0.04, 0.08, -0.05], [-0.25, 0.2, -0.3], [0.13, 0.32, 0.2]]) {
      g.save();
      g.translate(x, y);
      g.rotate(r);
      g.scale(0.86, 0.86);
      g.beginPath();
      g.moveTo(-0.13, 0.08);
      g.quadraticCurveTo(-0.09, -0.06, 0.03, -0.17);
      g.quadraticCurveTo(0.12, -0.04, 0.12, 0.08);
      g.quadraticCurveTo(0, 0.13, -0.13, 0.08);
      g.fillStyle = '#ff5aa8';
      g.fill();
      ink(g, 0.03);
      g.beginPath();
      g.moveTo(-0.045, -0.085);
      g.quadraticCurveTo(-0.01, -0.13, 0.03, -0.17);
      g.quadraticCurveTo(0.07, -0.12, 0.085, -0.07);
      g.closePath();
      g.fillStyle = '#9ed43a';
      g.fill();
      ink(g, 0.03);
      g.restore();
    }
  },
  // 芒果
  (g) => {
    g.save();
    g.rotate(-0.35);
    g.beginPath();
    g.moveTo(-0.02, -0.4);
    g.bezierCurveTo(0.42, -0.48, 0.56, 0, 0.34, 0.3);
    g.bezierCurveTo(0.14, 0.54, -0.3, 0.5, -0.42, 0.14);
    g.bezierCurveTo(-0.52, -0.18, -0.3, -0.4, -0.02, -0.4);
    g.closePath();
    g.fillStyle = '#ffb91e';
    g.fill();
    g.save();
    g.clip();
    disc(g, 0.34, -0.3, 0.42, '#f4603a');
    disc(g, 0.44, -0.38, 0.32, '#d92f3c');
    g.fillStyle = '#ffe07a';
    g.beginPath();
    g.ellipse(-0.24, 0.0, 0.06, 0.16, 0.35, 0, TAU);
    g.fill();
    g.restore();
    g.beginPath();
    g.moveTo(-0.02, -0.4);
    g.bezierCurveTo(0.42, -0.48, 0.56, 0, 0.34, 0.3);
    g.bezierCurveTo(0.14, 0.54, -0.3, 0.5, -0.42, 0.14);
    g.bezierCurveTo(-0.52, -0.18, -0.3, -0.4, -0.02, -0.4);
    g.closePath();
    ink(g);
    g.beginPath();
    g.moveTo(-0.02, -0.4);
    g.lineTo(-0.06, -0.5);
    ink(g, 0.07);
    g.beginPath();
    g.moveTo(-0.05, -0.46);
    g.quadraticCurveTo(-0.3, -0.66, -0.46, -0.44);
    g.quadraticCurveTo(-0.24, -0.34, -0.05, -0.46);
    g.fillStyle = '#3f9b3a';
    g.fill();
    ink(g, 0.04);
    g.restore();
  },
  // 西瓜
  (g) => {
    disc(g, 0, 0, 0.48, '#3fae55');
    g.save();
    g.beginPath();
    g.arc(0, 0, 0.48, 0, TAU);
    g.clip();
    g.strokeStyle = '#14623a';
    g.lineWidth = 0.085;
    g.lineJoin = 'round';
    for (const k of [-0.95, -0.5, 0, 0.5, 0.95]) {
      g.beginPath();
      for (let i = 0; i <= 10; i++) {
        const y = -0.5 + i * 0.1;
        const bow = k * Math.sqrt(Math.max(0, 0.25 - y * y * 0.98));
        g.lineTo(bow + (i % 2 ? 0.03 : -0.03), y);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.beginPath();
    g.ellipse(-0.2, -0.24, 0.13, 0.07, -0.7, 0, TAU);
    g.fill();
    g.restore();
    g.beginPath();
    g.arc(0, 0, 0.48, 0, TAU);
    ink(g);
    g.beginPath();
    g.moveTo(0, -0.47);
    g.quadraticCurveTo(0.02, -0.6, 0.14, -0.6);
    ink(g, 0.06);
  },
  // 芭樂
  (g) => {
    const shape = () => {
      g.beginPath();
      g.moveTo(-0.1, -0.44);
      g.bezierCurveTo(0.12, -0.52, 0.3, -0.36, 0.33, -0.16);
      g.bezierCurveTo(0.37, 0.02, 0.5, 0.1, 0.46, 0.26);
      g.bezierCurveTo(0.42, 0.46, 0.2, 0.5, 0.03, 0.47);
      g.bezierCurveTo(-0.2, 0.52, -0.44, 0.42, -0.46, 0.2);
      g.bezierCurveTo(-0.48, 0.02, -0.36, -0.04, -0.33, -0.2);
      g.bezierCurveTo(-0.3, -0.36, -0.22, -0.42, -0.1, -0.44);
      g.closePath();
    };
    shape();
    g.fillStyle = '#b9e052';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#86b92c';
    g.beginPath();
    g.ellipse(-0.1, -0.04, 0.48, 0.5, 0, 0, TAU);
    g.rect(0.7, -0.7, -1.4, 1.4);
    g.fill('evenodd');
    // 疙瘩
    g.strokeStyle = '#86b92c';
    g.lineWidth = 0.035;
    g.lineCap = 'round';
    for (const [x, y, r] of [[-0.1, -0.24, 0.1], [0.12, -0.02, 0.12], [-0.2, 0.1, 0.11], [0.04, 0.26, 0.1], [-0.26, 0.32, 0.08], [0.3, 0.26, 0.09]]) {
      g.beginPath();
      g.arc(x, y, r, 0.2, 2.2);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.6)';
    g.beginPath();
    g.ellipse(-0.2, -0.16, 0.055, 0.11, 0.35, 0, TAU);
    g.fill();
    g.restore();
    shape();
    ink(g);
    // 尾巴那一圈小花萼
    for (const x of [-0.07, 0.0, 0.07]) {
      g.beginPath();
      g.moveTo(x, 0.46);
      g.lineTo(x * 1.7, 0.54);
      ink(g, 0.045);
    }
    g.beginPath();
    g.moveTo(-0.08, -0.44);
    g.lineTo(-0.05, -0.55);
    ink(g, 0.065);
    g.beginPath();
    g.moveTo(-0.05, -0.5);
    g.quadraticCurveTo(0.18, -0.72, 0.4, -0.54);
    g.quadraticCurveTo(0.2, -0.38, -0.05, -0.5);
    g.fillStyle = '#3f9b3a';
    g.fill();
    ink(g, 0.045);
  },
  // 葡萄
  (g) => {
    g.beginPath();
    g.moveTo(0, -0.34);
    g.quadraticCurveTo(-0.02, -0.5, 0.1, -0.56);
    ink(g, 0.075);
    const berries = [[0, 0.42], [-0.17, 0.25], [0.17, 0.25], [-0.32, 0.03], [0, 0.07], [0.32, 0.03], [-0.17, -0.19], [0.17, -0.19]];
    for (const [x, y] of berries) {
      disc(g, x, y, 0.185, '#7f35c4');
      ink(g, 0.05);
      disc(g, x - 0.055, y - 0.06, 0.045, '#c99cf2');
    }
    g.beginPath();
    g.moveTo(0.02, -0.4);
    g.quadraticCurveTo(-0.16, -0.62, -0.42, -0.44);
    g.quadraticCurveTo(-0.26, -0.22, 0.02, -0.4);
    g.fillStyle = '#56a83b';
    g.fill();
    ink(g, 0.045);
  },
  // 柳丁
  (g) => {
    disc(g, 0, 0.02, 0.46, '#ff8a1c');
    g.save();
    g.beginPath();
    g.arc(0, 0.02, 0.46, 0, TAU);
    g.clip();
    g.fillStyle = '#dd5c00';
    g.beginPath();
    g.arc(-0.12, -0.1, 0.5, 0, TAU);
    g.rect(0.7, -0.7, -1.4, 1.4);
    g.fill('evenodd');
    for (let i = 0; i < 14; i++) disc(g, (noise(i) - 0.55) * 0.7, (noise(i + 40) - 0.45) * 0.7, 0.012, '#c95400');
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.beginPath();
    g.ellipse(-0.2, -0.18, 0.11, 0.06, -0.7, 0, TAU);
    g.fill();
    g.restore();
    g.beginPath();
    g.arc(0, 0.02, 0.46, 0, TAU);
    ink(g);
    g.beginPath();
    g.moveTo(0.02, -0.42);
    g.quadraticCurveTo(0.2, -0.66, 0.44, -0.5);
    g.quadraticCurveTo(0.26, -0.32, 0.02, -0.42);
    g.fillStyle = '#3f9b3a';
    g.fill();
    ink(g, 0.045);
  },
];

/** 打中之後飛出去的是切開的那一面，果肉就是果汁的顏色 */
function cut(g: G, flavor: number) {
  const { juice, light, deep } = FLAVORS[flavor];
  const rind = ['#ef1c84', '#ffb91e', '#2f9a4a', '#6fa81e', '#5b1f97', '#ff8a1c'][flavor];
  const pith = ['#ff9ccb', '#ffd35c', '#eaf7c8', '#cdeb86', '#a868e6', '#fff0cf'][flavor];
  disc(g, 0, 0, 0.48, rind);
  ink(g);
  disc(g, 0, 0, 0.41, pith);
  disc(g, 0, 0, 0.36, juice);
  if (flavor === 5) {
    g.strokeStyle = pith;
    g.lineWidth = 0.035;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * 0.37, Math.sin(a) * 0.37);
      g.stroke();
    }
    disc(g, 0, 0, 0.05, pith);
  } else if (flavor === 1) {
    g.save();
    g.beginPath();
    g.arc(0, 0, 0.36, 0, TAU);
    g.clip();
    g.strokeStyle = deep;
    g.lineWidth = 0.028;
    for (let i = -3; i <= 3; i++) {
      g.beginPath();
      g.moveTo(i * 0.13 - 0.4, -0.4);
      g.lineTo(i * 0.13 + 0.4, 0.4);
      g.moveTo(i * 0.13 + 0.4, -0.4);
      g.lineTo(i * 0.13 - 0.4, 0.4);
      g.stroke();
    }
    g.restore();
  } else if (flavor === 3) {
    disc(g, 0, 0, 0.35, '#f6fbdc');
    disc(g, 0, 0, 0.2, '#e3f3a9');
    g.fillStyle = '#c79a4a';
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4, r = 0.05 + Math.sqrt(i / 22) * 0.16;
      disc(g, Math.cos(a) * r, Math.sin(a) * r, 0.019, '#b98a3a');
    }
  } else if (flavor === 4) {
    disc(g, -0.08, -0.1, 0.16, light);
    for (const [x, y, r] of [[-0.06, 0.08, 0.4], [0.1, 0.05, -0.4]]) {
      g.beginPath();
      g.ellipse(x, y, 0.035, 0.075, r, 0, TAU);
      g.fillStyle = '#3a1a10';
      g.fill();
    }
  } else {
    g.fillStyle = INK;
    const n = flavor === 0 ? 34 : 11;
    for (let i = 0; i < n; i++) {
      const r = flavor === 0 ? Math.sqrt((i + 0.5) / n) * 0.32 : 0.23 + (i % 2) * 0.03;
      const a = flavor === 0 ? i * 2.4 : (i / n) * TAU;
      g.save();
      g.translate(Math.cos(a) * r, Math.sin(a) * r);
      g.rotate(a);
      g.beginPath();
      if (flavor === 0) g.arc(0, 0, 0.017, 0, TAU);
      else g.ellipse(0, 0, 0.042, 0.022, 0, 0, TAU);
      g.fill();
      g.restore();
    }
  }
  g.beginPath();
  g.arc(0, 0, 0.3, -2.7, -1.9);
  g.strokeStyle = light;
  g.lineWidth = 0.05;
  g.lineCap = 'round';
  g.stroke();
}

function pineapple(g: G) {
  for (const [a, len] of [[-0.9, 0.34], [0.9, 0.34], [-0.45, 0.46], [0.45, 0.46], [0, 0.52]]) {
    g.save();
    g.translate(0, -0.18);
    g.rotate(a);
    g.beginPath();
    g.moveTo(-0.09, 0);
    g.quadraticCurveTo(-0.08, -len * 0.7, 0, -len);
    g.quadraticCurveTo(0.08, -len * 0.7, 0.09, 0);
    g.closePath();
    g.fillStyle = '#3f9b3a';
    g.fill();
    ink(g, 0.04);
    g.restore();
  }
  const body = () => {
    g.beginPath();
    g.ellipse(0, 0.16, 0.36, 0.42, 0, 0, TAU);
  };
  body();
  g.fillStyle = '#ffc21c';
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = '#c67400';
  g.lineWidth = 0.035;
  for (let i = -5; i <= 5; i++) {
    g.beginPath();
    g.moveTo(i * 0.17 - 0.5, -0.4);
    g.lineTo(i * 0.17 + 0.5, 0.7);
    g.moveTo(i * 0.17 + 0.5, -0.4);
    g.lineTo(i * 0.17 - 0.5, 0.7);
    g.stroke();
  }
  g.restore();
  body();
  ink(g);
}

/* ---------------------------- 頭家娘 ---------------------------- */

export type Face = 'idle' | 'hit' | 'great' | 'oops' | 'blink';

/** 上半身，原點在肩膀中間；左手插腰，右手另外畫 */
function body(g: G, flavor: number) {
  const { blouse, awning } = FLAVORS[flavor];
  // 插腰的手在身體後面
  g.beginPath();
  g.moveTo(-0.62, 0.12);
  g.quadraticCurveTo(-1.18, 0.5, -0.98, 0.82);
  g.quadraticCurveTo(-0.86, 1, -0.56, 0.98);
  g.lineWidth = 0.36;
  g.strokeStyle = INK;
  g.lineJoin = g.lineCap = 'round';
  g.stroke();
  g.lineWidth = 0.25;
  g.strokeStyle = SKIN;
  g.stroke();
  g.beginPath();
  g.moveTo(-0.6, 0.1);
  g.quadraticCurveTo(-0.92, 0.28, -0.98, 0.52);
  g.lineWidth = 0.44;
  g.strokeStyle = INK;
  g.stroke();
  g.lineWidth = 0.33;
  g.strokeStyle = blouse;
  g.stroke();

  const torso = () => {
    g.beginPath();
    g.moveTo(-0.3, -0.16);
    g.quadraticCurveTo(-0.8, -0.1, -0.8, 0.26);
    g.quadraticCurveTo(-0.72, 0.8, -0.86, 1.9);
    g.lineTo(0.86, 1.9);
    g.quadraticCurveTo(0.74, 0.8, 0.76, 0.24);
    g.quadraticCurveTo(0.76, -0.1, 0.3, -0.16);
    g.closePath();
  };
  torso();
  g.fillStyle = blouse;
  g.fill();
  g.save();
  g.clip();
  // 碎花
  for (let i = 0; i < 26; i++) {
    const x = -0.85 + (i % 6) * 0.34 + (Math.floor(i / 6) % 2) * 0.17;
    const y = -0.02 + Math.floor(i / 6) * 0.32;
    for (let p = 0; p < 5; p++) disc(g, x + Math.cos((p / 5) * TAU) * 0.055, y + Math.sin((p / 5) * TAU) * 0.055, 0.04, CREAM);
    disc(g, x, y, 0.03, awning);
  }
  // 圍裙
  g.beginPath();
  g.moveTo(-0.36, 0.22);
  g.lineTo(0.36, 0.22);
  g.quadraticCurveTo(0.4, 0.62, 0.66, 0.78);
  g.lineTo(0.74, 1.95);
  g.lineTo(-0.74, 1.95);
  g.lineTo(-0.66, 0.78);
  g.quadraticCurveTo(-0.4, 0.62, -0.36, 0.22);
  g.closePath();
  g.fillStyle = CREAM;
  g.fill();
  ink(g, 0.045);
  g.beginPath();
  g.moveTo(-0.34, 0.24);
  g.lineTo(-0.24, -0.2);
  g.moveTo(0.34, 0.24);
  g.lineTo(0.24, -0.2);
  ink(g, 0.12);
  g.lineWidth = 0.06;
  g.strokeStyle = CREAM;
  g.stroke();
  // 口袋
  g.beginPath();
  g.roundRect(-0.36, 0.86, 0.72, 0.42, [0.02, 0.02, 0.14, 0.14]);
  ink(g, 0.04);
  g.restore();
  torso();
  ink(g);
}

function curls(g: G, points: number[][], shade: string) {
  for (const [x, y, r] of points) disc(g, x, y, r + 0.05, INK);
  for (const [x, y, r] of points) {
    disc(g, x, y, r, '#4a2a55');
    g.beginPath();
    g.arc(x - r * 0.1, y - r * 0.1, r * 0.55, -2.8, -0.9);
    g.strokeStyle = shade;
    g.lineWidth = 0.045;
    g.lineCap = 'round';
    g.stroke();
  }
}

/** 頭，原點在臉中央，臉朝右邊看 */
function head(g: G, face: Face, flavor: number) {
  curls(g, [[-0.56, 0.12, 0.2], [-0.62, -0.14, 0.22], [-0.52, -0.42, 0.24], [-0.24, -0.62, 0.25], [0.1, -0.66, 0.25], [0.42, -0.52, 0.22], [-0.48, 0.34, 0.16]], '#7d5190');
  // 脖子
  g.beginPath();
  g.roundRect(-0.2, 0.3, 0.4, 0.5, 0.1);
  g.fillStyle = '#dd9a72';
  g.fill();
  ink(g, 0.045);
  const face_ = () => {
    g.beginPath();
    g.moveTo(-0.46, -0.2);
    g.bezierCurveTo(-0.5, 0.36, -0.28, 0.56, 0.06, 0.56);
    g.bezierCurveTo(0.44, 0.56, 0.56, 0.3, 0.52, -0.06);
    g.bezierCurveTo(0.5, -0.46, 0.3, -0.52, 0, -0.52);
    g.bezierCurveTo(-0.3, -0.52, -0.46, -0.44, -0.46, -0.2);
    g.closePath();
  };
  face_();
  g.fillStyle = SKIN;
  g.fill();
  ink(g);
  // 耳朵與玉耳環
  disc(g, -0.42, 0.1, 0.11, SKIN);
  ink(g, 0.045);
  disc(g, -0.42, 0.29, 0.06, '#23a06b');
  ink(g, 0.03);
  // 腮紅
  g.fillStyle = 'rgba(238,86,86,.45)';
  g.beginPath();
  g.ellipse(-0.06, 0.2, 0.11, 0.07, 0, 0, TAU);
  g.ellipse(0.42, 0.18, 0.07, 0.07, 0, 0, TAU);
  g.fill();

  const eyes = (draw: (x: number, w: number) => void) => {
    draw(0.06, 1);
    draw(0.36, 0.85);
  };
  const brow = (x: number, y: number, tilt: number, w: number) => {
    g.beginPath();
    g.moveTo(x - 0.1 * w, y + tilt);
    g.quadraticCurveTo(x, y - 0.05, x + 0.1 * w, y - tilt);
    ink(g, 0.06);
  };
  if (face === 'idle' || face === 'blink') {
    brow(0.05, -0.17, 0, 1);
    brow(0.37, -0.17, 0, 0.9);
    if (face === 'blink') eyes((x, w) => { g.beginPath(); g.moveTo(x - 0.07 * w, 0.02); g.lineTo(x + 0.07 * w, 0.02); ink(g, 0.055); });
    else eyes((x, w) => { g.beginPath(); g.ellipse(x, 0, 0.055 * w, 0.085, 0, 0, TAU); g.fillStyle = INK; g.fill(); disc(g, x + 0.02, -0.035, 0.02, '#fff'); });
    g.beginPath();
    g.moveTo(0.1, 0.32);
    g.quadraticCurveTo(0.22, 0.38, 0.36, 0.3);
    ink(g, 0.05);
  } else if (face === 'hit') {
    brow(0.05, -0.13, -0.07, 1.1);
    brow(0.37, -0.13, 0.07, 1);
    eyes((x, w) => { g.beginPath(); g.ellipse(x, 0.01, 0.065 * w, 0.075, 0, 0, TAU); g.fillStyle = INK; g.fill(); disc(g, x + 0.025, -0.02, 0.022, '#fff'); });
    g.beginPath();
    g.roundRect(0.08, 0.24, 0.3, 0.16, 0.05);
    g.fillStyle = '#fff';
    g.fill();
    ink(g, 0.045);
    g.beginPath();
    g.moveTo(0.18, 0.25); g.lineTo(0.18, 0.39);
    g.moveTo(0.28, 0.25); g.lineTo(0.28, 0.39);
    g.moveTo(0.09, 0.32); g.lineTo(0.37, 0.32);
    ink(g, 0.022);
  } else if (face === 'great') {
    brow(0.05, -0.2, 0.01, 1.1);
    brow(0.37, -0.2, -0.01, 1);
    eyes((x, w) => { g.beginPath(); g.moveTo(x - 0.09 * w, 0.05); g.quadraticCurveTo(x, -0.1, x + 0.09 * w, 0.05); ink(g, 0.06); });
    const mouth = () => {
      g.beginPath();
      g.moveTo(0.02, 0.2);
      g.quadraticCurveTo(0.24, 0.25, 0.44, 0.17);
      g.quadraticCurveTo(0.42, 0.49, 0.22, 0.48);
      g.quadraticCurveTo(0.04, 0.47, 0.02, 0.2);
      g.closePath();
    };
    mouth();
    g.fillStyle = '#8f1230';
    g.fill();
    g.save();
    g.clip();
    disc(g, 0.22, 0.52, 0.13, '#ff7c8d');
    // 金牙
    g.fillStyle = '#fff';
    g.fillRect(0, 0.14, 0.5, 0.13);
    g.fillStyle = '#ffc61a';
    g.fillRect(0.3, 0.14, 0.075, 0.13);
    g.restore();
    mouth();
    ink(g, 0.045);
  } else {
    brow(0.05, -0.2, 0.06, 1);
    brow(0.37, -0.2, -0.06, 0.9);
    eyes((x, w) => { g.beginPath(); g.arc(x, 0, 0.1 * w, 0, TAU); g.fillStyle = '#fff'; g.fill(); ink(g, 0.035); disc(g, x + 0.01, 0.04, 0.035, INK); });
    g.beginPath();
    g.ellipse(0.23, 0.35, 0.07, 0.1, 0, 0, TAU);
    g.fillStyle = '#8f1230';
    g.fill();
    ink(g, 0.045);
  }
  // 瀏海
  curls(g, [[-0.36, -0.4, 0.17], [-0.08, -0.5, 0.18], [0.21, -0.5, 0.16], [0.42, -0.4, 0.12]], '#7d5190');
  // 頭巾結
  g.fillStyle = FLAVORS[flavor].awning;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(-0.42, -0.62);
    g.quadraticCurveTo(-0.42 + s * 0.3, -0.98, -0.42 + s * 0.34, -0.66);
    g.quadraticCurveTo(-0.42 + s * 0.3, -0.52, -0.42, -0.62);
    g.fill();
    ink(g, 0.045);
  }
  disc(g, -0.42, -0.63, 0.085, FLAVORS[flavor].awning);
  ink(g, 0.045);
}

/** 拳頭，原點在拳頭中央，往右打 */
function fist(g: G) {
  g.beginPath();
  g.roundRect(-0.52, -0.16, 0.36, 0.32, 0.06);
  g.fillStyle = SKIN;
  g.fill();
  ink(g, 0.05);
  // 玉鐲
  g.beginPath();
  g.roundRect(-0.42, -0.22, 0.12, 0.44, 0.06);
  g.fillStyle = '#23a06b';
  g.fill();
  ink(g, 0.04);
  // 四根指節朝右，拇指壓在下面
  g.beginPath();
  g.moveTo(-0.28, -0.12);
  g.quadraticCurveTo(-0.26, -0.33, -0.04, -0.34);
  g.lineTo(0.1, -0.34);
  for (const y of [-0.34, -0.17, 0, 0.17]) g.bezierCurveTo(0.36, y - 0.01, 0.36, y + 0.18, 0.2, y + 0.17);
  g.lineTo(-0.08, 0.34);
  g.quadraticCurveTo(-0.28, 0.32, -0.28, 0.12);
  g.closePath();
  g.fillStyle = SKIN;
  g.fill();
  ink(g);
  for (const y of [-0.17, 0, 0.17]) {
    g.beginPath();
    g.moveTo(0.02, y);
    g.lineTo(0.2, y);
    ink(g, 0.035);
  }
  g.beginPath();
  g.moveTo(-0.24, 0.04);
  g.bezierCurveTo(-0.1, -0.06, 0.12, 0.0, 0.1, 0.12);
  g.bezierCurveTo(0.08, 0.22, -0.08, 0.2, -0.22, 0.2);
  g.fillStyle = '#ffcaa6';
  g.fill();
  ink(g, 0.04);
}

/* ---------------------------- 果汁機的杯子 ---------------------------- */

export const JAR = { top: 0.86, bottom: 0.62, height: 2.7, base: 0.42 };
/** 杯子內壁在高度 h（0 底～1 口）的半寬 */
export const jarHalf = (h: number) => JAR.bottom + (JAR.top - JAR.bottom) * h;

function jarShape(g: G, inset = 0) {
  const { top, bottom, height } = JAR;
  g.beginPath();
  g.moveTo(-top + inset, -height);
  g.lineTo(-bottom + inset, -0.12);
  g.quadraticCurveTo(-bottom + inset, 0, -bottom + 0.14, 0);
  g.lineTo(bottom - 0.14, 0);
  g.quadraticCurveTo(bottom - inset, 0, bottom - inset, -0.12);
  g.lineTo(top - inset, -height);
}
/** 原點在杯底中央；後半部在果汁後面 */
function jarBack(g: G) {
  // 把手
  g.beginPath();
  g.moveTo(JAR.top - 0.06, -2.2);
  g.bezierCurveTo(1.5, -2.3, 1.42, -0.8, JAR.bottom + 0.1, -0.7);
  g.lineWidth = 0.27;
  g.strokeStyle = INK;
  g.stroke();
  g.lineWidth = 0.16;
  g.strokeStyle = '#e8fbff';
  g.stroke();
  jarShape(g);
  g.closePath();
  g.fillStyle = 'rgba(255,255,255,.5)';
  g.fill();
}
function jarFront(g: G) {
  // 刀片
  g.fillStyle = '#c4d0d6';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, -0.1);
    g.lineTo(s * 0.34, -0.26);
    g.lineTo(s * 0.12, -0.06);
    g.closePath();
    g.fill();
    ink(g, 0.03);
  }
  // 反光
  g.beginPath();
  g.moveTo(-JAR.top + 0.16, -JAR.height + 0.2);
  g.lineTo(-JAR.bottom + 0.15, -0.35);
  g.lineWidth = 0.1;
  g.strokeStyle = 'rgba(255,255,255,.75)';
  g.lineCap = 'round';
  g.stroke();
  // 刻度
  g.strokeStyle = INK;
  for (let i = 1; i <= 10; i++) {
    const y = -(i / 10) * (JAR.height - 0.3) - 0.02;
    const half = jarHalf(-y / JAR.height);
    g.beginPath();
    g.moveTo(half - 0.04, y);
    g.lineTo(half - (i % 5 ? 0.17 : 0.3), y);
    g.lineWidth = 0.035;
    g.stroke();
  }
  jarShape(g);
  ink(g, 0.065);
  g.beginPath();
  g.roundRect(-JAR.top - 0.06, -JAR.height - 0.07, JAR.top * 2 + 0.12, 0.14, 0.07);
  g.fillStyle = '#e8fbff';
  g.fill();
  ink(g, 0.05);
  // 底座
  g.beginPath();
  g.moveTo(-0.6, 0);
  g.lineTo(0.6, 0);
  g.lineTo(0.78, JAR.base);
  g.lineTo(-0.78, JAR.base);
  g.closePath();
  g.fillStyle = '#d7e0e4';
  g.fill();
  ink(g);
  g.beginPath();
  g.moveTo(-0.62, 0.14);
  g.lineTo(0.62, 0.14);
  ink(g, 0.03);
}

/* ---------------------------- 噴濺 ---------------------------- */

export const SPLATS = 5;
/** 一坨往右甩出去的果汁漬，白色的，用的時候再染色。每一條都是圓頭的長尾巴 */
function splat(g: G, seed: number) {
  g.fillStyle = '#fff';
  g.beginPath();
  g.ellipse(-0.08, 0, 0.3, 0.26, 0, 0, TAU);
  g.fill();
  const arms = 11;
  for (let i = 0; i < arms; i++) {
    const a = ((i + noise(seed * 5 + i) * 0.7) / arms) * TAU;
    const forward = 0.35 + 0.65 * Math.max(0, Math.cos(a)) ** 1.5;
    const len = 0.3 + forward * (0.18 + noise(seed * 13 + i) * 0.42);
    const tip = 0.03 + noise(seed * 3 + i) * 0.055;
    const neck = tip * 0.45;
    g.save();
    g.translate(-0.08, 0);
    g.rotate(a);
    g.beginPath();
    g.moveTo(0.1, -0.17);
    g.quadraticCurveTo(0.27, -neck, len, -neck);
    g.arc(len + tip * 0.7, 0, tip, -2.4, 2.4);
    g.quadraticCurveTo(0.27, neck, 0.1, 0.17);
    g.closePath();
    g.fill();
    if (i % 3 === 0) {
      g.beginPath();
      g.ellipse(len + tip * 2 + 0.09, 0, tip * 0.8, tip * 0.55, 0, 0, TAU);
      g.fill();
    }
    g.restore();
  }
}

/** 打中瞬間的爆閃 */
function star(g: G) {
  g.beginPath();
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU;
    const r = i % 2 ? 0.42 : 0.74 + noise(i) * 0.26;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fillStyle = '#fff';
  g.fill();
}

/* ---------------------------- 箱子 ---------------------------- */

/** 灰方塊。刻意什麼都不加 */
function graybox(g: G) {
  g.fillStyle = '#8b8b8b';
  g.fillRect(-0.44, -0.44, 0.88, 0.88);
  g.strokeStyle = '#6a6a6a';
  g.lineWidth = 0.03;
  g.strokeRect(-0.425, -0.425, 0.85, 0.85);
}
/** 有顏色的箱子：把開關裝在裡面。字另外疊 */
function giftbox(g: G, color: string) {
  g.fillStyle = color;
  g.fillRect(-0.5, -0.5, 1, 1);
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.fillRect(-0.5, 0.42, 1, 0.08);
}
function crate(g: G, color: string) {
  g.beginPath();
  g.roundRect(-0.52, -0.5, 1.04, 1, 0.05);
  g.fillStyle = color;
  g.fill();
  ink(g, 0.065);
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.fillRect(-0.44, -0.42, 0.88, 0.1);
  g.fillStyle = 'rgba(36,19,38,.25)';
  g.fillRect(-0.45, 0.3, 0.9, 0.12);
}

/* ---------------------------- 字 ---------------------------- */

/** 招牌字很黑，macOS 又會再把字加粗，筆畫中間的縫會糊掉。用底色描一圈細線把縫找回來 */
function crisp(g: G, text: string, x: number, y: number, size: number, fill: string, ground: string) {
  g.fillStyle = fill;
  g.fillText(text, x, y);
  g.strokeStyle = ground;
  g.lineWidth = size * 0.026;
  g.lineJoin = 'round';
  g.strokeText(text, x, y);
}

/** 打中時跳出來的字。粗黑框加奶油色 */
export function drawWord(g: G, text: string, w: number, h: number, size: number, font: string) {
  g.font = `${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = size * 0.24;
  g.strokeStyle = INK;
  g.strokeText(text, w / 2, h / 2);
  crisp(g, text, w / 2, h / 2, size, CREAM, INK);
}

/* ---------------------------- 店面 ---------------------------- */

/** 牆：小磁磚加一圈腰帶 */
export function drawWall(g: G, w: number, h: number, u: number, flavor: number) {
  const { wall, tile } = FLAVORS[flavor];
  g.fillStyle = wall;
  g.fillRect(0, 0, w, h);
  g.fillStyle = tile;
  const s = u * 0.62;
  const gap = Math.max(1.5, u * 0.03);
  for (let y = h % s; y < h; y += s) g.fillRect(0, y, w, gap);
  for (let x = (w / 2) % s; x < w; x += s) g.fillRect(x, 0, gap, h);
}

/** 遮雨棚：一條一條，下緣是半圓的裙邊 */
export function drawAwning(g: G, w: number, h: number, u: number, flavor: number) {
  const stripe = u * 0.62;
  const n = Math.ceil(w / stripe / 2) * 2 + 1;
  const x0 = (w - n * stripe) / 2;
  const drop = stripe * 0.5;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * stripe;
    g.beginPath();
    g.moveTo(x, -4);
    g.lineTo(x, h - drop);
    g.arc(x + stripe / 2, h - drop, stripe / 2, Math.PI, 0, true);
    g.lineTo(x + stripe, -4);
    g.closePath();
    g.fillStyle = i % 2 ? CREAM : FLAVORS[flavor].awning;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = u * 0.045;
    g.stroke();
  }
  g.fillStyle = 'rgba(36,19,38,.16)';
  g.fillRect(0, 0, w, h * 0.16);
}

/** 不鏽鋼檯面 */
export function drawCounter(g: G, w: number, h: number, u: number) {
  g.fillStyle = '#d5dfe3';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#f4f9fa';
  g.fillRect(0, u * 0.06, w, u * 0.1);
  g.fillStyle = '#b6c4ca';
  g.fillRect(0, h - u * 0.1, w, u * 0.1);
  g.fillStyle = INK;
  g.fillRect(0, 0, w, u * 0.055);
}

/** 掛在牆上的直式價目條 */
export function drawStrip(g: G, text: string, w: number, h: number, u: number, font: string, color: string) {
  g.fillStyle = CREAM;
  g.strokeStyle = INK;
  g.lineWidth = u * 0.045;
  g.beginPath();
  g.rect(u * 0.03, u * 0.03, w - u * 0.06, h - u * 0.06);
  g.fill();
  g.stroke();
  g.fillStyle = color;
  const chars = [...text];
  // 最上面塞在遮雨棚裡，字從下面一點開始
  const top = u * 0.26;
  const step = (h - top - u * 0.1) / chars.length;
  const size = Math.min(w * 0.68, step * 0.94);
  g.font = `${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  chars.forEach((c, i) => crisp(g, c, w / 2, top + step * (i + 0.5), size, color, CREAM));
}

/** 材質清單：名稱 → 寬高（單位）與畫法 */
export function sprites(flavor: number): Record<string, { w: number; h: number; draw(g: G): void }> {
  const faces: Face[] = ['idle', 'blink', 'hit', 'great', 'oops'];
  return {
    whole: { w: 1.4, h: 1.5, draw: whole[flavor] },
    cut: { w: 1.1, h: 1.1, draw: (g) => cut(g, flavor) },
    body: { w: 2.6, h: 4.2, draw: (g) => body(g, flavor) },
    ...Object.fromEntries(faces.map((f) => [`head-${f}`, { w: 2, h: 2.2, draw: (g: G) => head(g, f, flavor) }])),
  };
}
export const common: Record<string, { w: number; h: number; draw(g: G): void }> = {
  pineapple: { w: 1.2, h: 1.5, draw: pineapple },
  fist: { w: 1.2, h: 0.8, draw: fist },
  jarBack: { w: 3.2, h: 6.4, draw: jarBack },
  jarFront: { w: 3.2, h: 6.4, draw: jarFront },
  star: { w: 2.1, h: 2.1, draw: star },
  graybox: { w: 1, h: 1, draw: graybox },
  drop: { w: 0.24, h: 0.24, draw: (g) => disc(g, 0, 0, 0.1, '#fff') },
  ...Object.fromEntries(Array.from({ length: SPLATS }, (_, i) => [`splat${i}`, { w: 2, h: 2, draw: (g: G) => splat(g, i + 1) }])),
};
export { giftbox, crate };

/** 招牌。寬的橫著寫，窄的直著寫 */
export function drawSign(g: G, w: number, h: number, u: number, flavor: number, font: string) {
  const { awning } = FLAVORS[flavor];
  const line = u * 0.06;
  g.beginPath();
  g.roundRect(line, line, w - line * 2, h - line * 2, u * 0.1);
  g.fillStyle = awning;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = line;
  g.stroke();
  g.beginPath();
  g.roundRect(u * 0.17, u * 0.17, w - u * 0.34, h - u * 0.34, u * 0.04);
  g.strokeStyle = CREAM;
  g.lineWidth = u * 0.03;
  g.stroke();
  g.fillStyle = CREAM;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const chars = [...'現打果汁'];
  const across = w > h;
  const step = ((across ? w : h) - u * 0.55) / 4;
  const size = Math.min(step * 0.98, (across ? h : w) * 0.72);
  g.font = `${size}px ${font}`;
  chars.forEach((c, i) => {
    const at = u * 0.275 + step * (i + 0.5);
    crisp(g, c, across ? at : w / 2, (across ? h / 2 : at) + u * 0.02, size, CREAM, awning);
  });
}
