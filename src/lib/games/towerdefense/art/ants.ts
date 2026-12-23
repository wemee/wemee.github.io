/** 會動的：螞蟻、蟑螂、壁虎、小孩的手。螞蟻一次上百隻，先畫成小圖再貼。 */
import { HAND } from '../config';
import type { Ant, AntKind, Gecko, Hand } from '../types';
import { drawCrumb } from './cake';
import { TAU, noise, oval, sheet, type Ctx } from './pen';

const FRAMES = 8;
const HALF = 26;

interface Look {
  size: number;
  body: string;
  dark: string;
  shine: string;
  /** 兵蟻：頭大得不成比例，兩把大鉗子 */
  major?: boolean;
}
const LOOKS: Record<Exclude<AntKind, 'roach'>, Look> = {
  worker: { size: 1, body: '#2c1a22', dark: '#160b12', shine: 'rgba(255,226,214,.55)' },
  fire: { size: 0.86, body: '#a92c12', dark: '#4d0f0a', shine: 'rgba(255,214,150,.8)' },
  soldier: { size: 1.55, body: '#7a3f14', dark: '#2a1208', shine: 'rgba(255,226,170,.7)', major: true },
};

type Mood = 'walk' | 'zap' | 'dead';

function paintAnt(g: Ctx, look: Look, phase: number, mood: Mood) {
  const { size, major } = look;
  const head = major ? { x: 10, rx: 6.6, ry: 7.2 } : { x: 8.4, rx: 3.7, ry: 3.5 };
  g.save();
  g.scale(size, size);
  const zap = mood === 'zap';
  const body = zap ? '#fffbe0' : look.body;
  const dark = zap ? '#9fdcff' : look.dark;

  const legs = (width: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    [3.4, 1, -1.4].forEach((x, i) => {
      for (const side of [-1, 1]) {
        // 三隻腳一組輪流往前，螞蟻真的是這樣走
        const swing = mood === 'dead' ? 0 : Math.sin(phase + ((i + (side > 0 ? 1 : 0)) % 2) * Math.PI) * 2.6;
        const out = [0.95, 0, -1.05][i];
        const reach = mood === 'dead' ? 0.62 : zap ? 1.12 : 1;
        const kx = x + out * 3.4 + swing * 0.5;
        const ky = side * 5.6 * reach;
        const fx = x + out * 7 + swing;
        const fy = side * (mood === 'dead' ? 2.4 : 10.4 * reach);
        g.moveTo(x, side * 1.6);
        g.lineTo(kx, ky);
        g.lineTo(fx, fy);
      }
    });
    g.stroke();
    // 觸角
    g.lineWidth = width * 0.8;
    g.beginPath();
    for (const side of [-1, 1]) {
      const wave = Math.sin(phase * 0.5 + side) * 1.3;
      const y = major ? 5.4 : 1.6;
      g.moveTo(9.6, side * y);
      g.lineTo(12.6, side * (y + 2.6));
      g.lineTo(17.4, side * (y + 3 + wave));
    }
    g.stroke();
  };
  const parts = () => {
    g.beginPath();
    g.ellipse(-8, 0, 6.4, 4.7, 0, 0, TAU);
    g.ellipse(-1.9, 0, 1.6, 1.4, 0, 0, TAU);
    g.ellipse(2, 0, 4.4, 2.7, 0, 0, TAU);
    g.ellipse(head.x, 0, head.rx, head.ry, 0, 0, TAU);
  };

  // 淡淡一圈亮邊，不管站在深格子還是醬油裡都看得到
  if (!zap) {
    legs(2.9, 'rgba(255,240,218,.34)');
    parts();
    g.strokeStyle = 'rgba(255,240,218,.6)';
    g.lineWidth = 2.2;
    g.stroke();
  } else {
    parts();
    g.strokeStyle = 'rgba(120,200,255,.55)';
    g.lineWidth = 6;
    g.stroke();
  }
  legs(1.25, dark);

  // 大顎
  if (major) {
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(14.6, side * 5.6);
      g.bezierCurveTo(21, side * 7.4, 24.4, side * 3.6, 22.6, side * 0.5);
      g.bezierCurveTo(21.6, side * 2.6, 19, side * 3, 15.8, side * 1.2);
      g.closePath();
      if (!zap) {
        g.strokeStyle = 'rgba(255,240,218,.6)';
        g.lineWidth = 2.2;
        g.stroke();
      }
      g.fillStyle = dark;
      g.fill();
    }
  } else {
    g.strokeStyle = dark;
    g.lineWidth = 1.3;
    g.beginPath();
    for (const side of [-1, 1]) {
      g.moveTo(11.2, side * 1.9);
      g.quadraticCurveTo(15, side * 2.1, 14.8, side * 0.4);
    }
    g.stroke();
  }
  g.beginPath();
  g.ellipse(-8, 0, 6.4, 4.7, 0, 0, TAU);
  g.fillStyle = dark;
  g.fill();
  parts();
  g.fillStyle = body;
  g.globalAlpha = zap ? 1 : 0.86;
  g.fill();
  g.globalAlpha = 1;
  if (!zap) {
    g.strokeStyle = dark;
    g.lineWidth = 0.9;
    for (const x of [-6.2, -8.6, -11]) {
      g.beginPath();
      g.ellipse(x, 0, 1.4, 4.3 - Math.abs(x + 8) * 0.35, 0, -1.4, 1.4);
      g.stroke();
    }
    g.fillStyle = look.shine;
    for (const [x, y, rx, ry] of [[-9.5, -1.9, 2.6, 1], [1.4, -1, 1.8, 0.6], major ? [9, -3.4, 3, 1.3] : [7.9, -1.3, 1.5, 0.8]]) {
      g.beginPath();
      g.ellipse(x, y, rx, ry, -0.1, 0, TAU);
      g.fill();
    }
  } else {
    // 被電到的時候看得到骨頭。螞蟻沒有骨頭，但漫畫裡都有
    g.strokeStyle = '#2a4b8c';
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(-13, 0);
    g.lineTo(9, 0);
    for (const x of [-11, -8.5, -6]) {
      g.moveTo(x, -3);
      g.lineTo(x, 3);
    }
    g.stroke();
    g.fillStyle = '#2a4b8c';
    oval(g, 9, -1.4, 0.95);
    g.fill();
    oval(g, 9, 1.4, 0.95);
    g.fill();
  }
  g.restore();
}

export interface AntSprites {
  draw(g: Ctx, kind: AntKind, x: number, y: number, angle: number, walked: number, mood?: Mood, squash?: number): void;
}

/** scale 是一個世界單位等於幾個裝置像素 */
export function createAntSprites(scale: number): AntSprites {
  const cache = new Map<string, HTMLCanvasElement>();
  const px = HALF * 2 * scale;
  const get = (kind: keyof typeof LOOKS, frame: number, mood: Mood) => {
    const key = `${kind}:${frame}:${mood}`;
    let c = cache.get(key);
    if (!c) {
      const size = LOOKS[kind].size > 1 ? 1.5 : 1;
      const [canvas, g] = sheet(px * size, px * size);
      g.scale(scale, scale);
      g.translate(HALF * size, HALF * size);
      paintAnt(g, LOOKS[kind], (frame / FRAMES) * TAU, mood);
      cache.set(key, (c = canvas));
    }
    return c;
  };
  return {
    draw(g, kind, x, y, angle, walked, mood = 'walk', squash = 1) {
      if (kind === 'roach') return;
      const stride = 15 * LOOKS[kind].size;
      const frame = mood === 'walk' ? Math.floor((((walked / stride) % 1) + 1) * FRAMES) % FRAMES : 0;
      const c = get(kind, frame, mood);
      const half = c.width / scale / 2;
      g.save();
      g.translate(x, y);
      g.rotate(angle);
      if (squash !== 1) g.scale(squash, 1 / squash);
      g.drawImage(c, -half, -half, half * 2, half * 2);
      g.restore();
    },
  };
}

export function antShadow(g: Ctx, kind: AntKind, x: number, y: number) {
  const k = kind === 'soldier' ? 1.5 : kind === 'fire' ? 0.85 : 1;
  g.beginPath();
  g.ellipse(x + 3.4 * k, y + 3 * k, 11 * k, 6 * k, 0.4, 0, TAU);
}

/** 二次爬上來的會戴工地安全帽 */
export function drawHelmet(g: Ctx, ant: Ant, x: number, y: number) {
  const k = ant.kind === 'soldier' ? 2.1 : 1;
  const at = ant.kind === 'soldier' ? 14 : 8.4;
  g.save();
  g.translate(x + Math.cos(ant.a) * at, y + Math.sin(ant.a) * at);
  g.rotate(ant.a);
  g.scale(k, k);
  oval(g, 0.4, 0, 5.4, 4.9);
  g.fillStyle = '#d99a0c';
  g.fill();
  oval(g, -0.4, 0, 4.4, 4.2);
  g.fillStyle = '#ffd02e';
  g.fill();
  g.fillStyle = '#fff2b0';
  g.fillRect(-4, -0.8, 7.6, 1.6);
  g.restore();
}

export function drawRoach(g: Ctx, x: number, y: number, a: number, walked: number, t: number, flying: boolean, height = 0) {
  g.save();
  g.fillStyle = `rgba(30,10,40,${flying ? 0.24 : 0.36})`;
  g.beginPath();
  g.ellipse(x + 5 + height * 0.8, y + 6 + height * 0.55, 31, 13, a, 0, TAU);
  g.fill();
  g.translate(x, y - height * 0.6);
  g.rotate(a);
  const k = 1 + height * 0.008;
  g.scale(k, k);
  if (flying) {
    // 翅膀糊成一片
    const f = Math.sin(t * 90);
    for (const side of [-1, 1]) {
      for (const [open, alpha] of [[1.05 + f * 0.2, 0.55], [0.6 - f * 0.25, 0.35]]) {
        g.save();
        g.translate(6, side * 5);
        g.rotate(side * open);
        g.fillStyle = `rgba(214,150,86,${alpha})`;
        g.beginPath();
        g.ellipse(-22, side * 2, 27, 10.5, 0, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(110,54,20,.5)';
        g.lineWidth = 0.9;
        for (const r of [0.5, 0.75]) {
          g.beginPath();
          g.ellipse(-22, side * 2, 27 * r, 10.5 * r, 0, 0, TAU);
          g.stroke();
        }
        g.restore();
      }
    }
  }
  g.strokeStyle = '#43180c';
  g.lineCap = g.lineJoin = 'round';
  [12, 3, -7].forEach((lx, i) => {
    for (const side of [-1, 1]) {
      const swing = flying ? -4 : Math.sin(walked * 0.16 + ((i + (side > 0 ? 1 : 0)) % 2) * Math.PI) * 5;
      const out = [0.8, -0.35, -1.1][i];
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(lx, side * 6);
      g.lineTo(lx + out * 10 + swing * 0.5, side * 16);
      g.stroke();
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(lx + out * 10 + swing * 0.5, side * 16);
      g.lineTo(lx + out * 22 + swing, side * 25);
      g.stroke();
      // 腳上的刺
      g.lineWidth = 0.8;
      for (const u of [0.3, 0.6]) {
        const px = lx + out * (10 + 12 * u) + swing * (0.5 + 0.5 * u);
        const py = side * (16 + 9 * u);
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + 3, py + side * 2.6);
        g.stroke();
      }
    }
  });
  g.lineWidth = 1.2;
  g.beginPath();
  for (const side of [-1, 1]) {
    const w = Math.sin(t * 5 + side * 1.4) * 9;
    g.moveTo(25, side * 3);
    g.bezierCurveTo(38, side * 7, 50, side * 14 + w * 0.5, 62, side * 17 + w);
  }
  g.stroke();
  const shell = g.createLinearGradient(0, -14, 0, 14);
  shell.addColorStop(0, '#c26a2c');
  shell.addColorStop(0.45, '#8a3a16');
  shell.addColorStop(1, '#4e1a0c');
  g.beginPath();
  g.moveTo(16, -11.5);
  g.bezierCurveTo(0, -15.5, -22, -13, -32, -3.4);
  g.quadraticCurveTo(-34, 0, -32, 3.4);
  g.bezierCurveTo(-22, 13, 0, 15.5, 16, 11.5);
  g.closePath();
  g.fillStyle = shell;
  g.fill();
  g.strokeStyle = 'rgba(40,10,6,.8)';
  g.lineWidth = 1.2;
  g.stroke();
  g.beginPath();
  g.moveTo(14, 1);
  g.quadraticCurveTo(-8, -1, -31, 2);
  for (const v of [-6, 6]) {
    g.moveTo(12, v);
    g.quadraticCurveTo(-8, v * 1.2, -27, v * 0.4);
  }
  g.strokeStyle = 'rgba(50,14,8,.55)';
  g.stroke();
  // 前胸背板
  g.beginPath();
  g.ellipse(18, 0, 9.5, 12, 0, 0, TAU);
  g.fillStyle = '#a5532a';
  g.fill();
  g.stroke();
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse(18, side * 5, 4.4, 4, 0, 0, TAU);
    g.fillStyle = '#4a190c';
    g.fill();
  }
  oval(g, 27, 0, 4, 5.4);
  g.fillStyle = '#3c140a';
  g.fill();
  g.fillStyle = 'rgba(255,226,190,.6)';
  g.beginPath();
  g.ellipse(-6, -7.5, 15, 1.9, 0.06, 0, TAU);
  g.fill();
  g.beginPath();
  g.ellipse(17, -8, 4.5, 1.4, 0, 0, TAU);
  g.fill();
  g.restore();
}

export function drawGecko(g: Ctx, k: Gecko, t: number) {
  const bend = Math.sin(k.walked * 0.09) * (k.state === 'sit' ? 0.12 : 0.34);
  const tail = k.state === 'sit' ? Math.sin(t * 2.2) * 0.3 : -bend * 1.4;
  const pose = (dx: number, dy: number, shadow: boolean) => {
    g.save();
    g.translate(k.x + dx, k.y + dy);
    g.rotate(k.a);
    const skin = shadow ? 'rgba(46,18,52,.3)' : '#e2bd98';
    const spine = (u: number) => {
      // u：1 鼻尖 → 0 屁股 → -1 尾巴尖
      const x = u >= 0 ? u * 46 : u * 58;
      const y = u >= 0 ? Math.sin(u * 3) * bend * 12 : Math.sin(-u * 2.6) * tail * 26;
      return { x, y };
    };
    g.strokeStyle = g.fillStyle = skin;
    g.lineCap = g.lineJoin = 'round';
    // 腳
    [[0.62, 0.9], [0.1, -0.7]].forEach(([u, dir], i) => {
      const p = spine(u);
      for (const side of [-1, 1]) {
        const swing = Math.sin(k.walked * 0.09 + (i + (side > 0 ? 1 : 0)) * Math.PI) * 7;
        const [kx, ky] = [p.x + dir * 4 + swing * 0.5, p.y + side * 15];
        const [fx, fy] = [p.x + dir * 14 + swing, p.y + side * 22];
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(p.x, p.y + side * 4);
        g.lineTo(kx, ky);
        g.lineTo(fx, fy);
        g.stroke();
        if (!shadow) for (let toe = -2; toe <= 2; toe++) {
          const a = side * 1.1 * (dir > 0 ? 0.6 : 1.7) + toe * 0.46;
          g.lineWidth = 1.8;
          g.beginPath();
          g.moveTo(fx, fy);
          g.lineTo(fx + Math.cos(a) * 7, fy + Math.sin(a) * 7);
          g.stroke();
          oval(g, fx + Math.cos(a) * 7.4, fy + Math.sin(a) * 7.4, 1.9);
          g.fill();
        }
      }
    });
    const head = spine(0.98);
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = -1 + i / 20;
      const p = spine(u);
      const r = u < 0 ? 6.6 * (1 + u) ** 0.8 + 0.8 : 7 + Math.sin(u * 3.1) * 3 - (u > 0.72 ? 2 : 0);
      g.moveTo(p.x + r, p.y);
      g.arc(p.x, p.y, r, 0, TAU);
    }
    g.moveTo(head.x + 16, head.y);
    g.ellipse(head.x + 2, head.y, 14, 9.6, 0, 0, TAU);
    g.fill();
    if (!shadow) {
      g.fillStyle = 'rgba(120,70,44,.5)';
      for (let i = 0; i < 20; i++) {
        const u = -0.9 + (i / 20) * 1.7;
        const p = spine(u);
        oval(g, p.x + noise(i) * 4, p.y + (noise(i * 3) - 0.5) * 11 * (u < 0 ? 1 + u : 1), 1.3 + noise(i + 0.6) * 1.4);
        g.fill();
      }
      g.fillStyle = 'rgba(255,244,226,.5)';
      for (let i = 14; i <= 22; i++) {
        const p = spine(-1 + i / 13);
        oval(g, p.x, p.y - 4, 2.6, 1.2);
        g.fill();
      }
      for (const side of [-1, 1]) {
        oval(g, head.x + 2, head.y + side * 6.8, 4.6);
        g.fillStyle = '#f7e2a0';
        g.fill();
        oval(g, head.x + 2.8, head.y + side * 7.2, 3.6);
        g.fillStyle = '#1b1020';
        g.fill();
        oval(g, head.x + 3.8, head.y + side * 7.2 - 1.2, 1.1);
        g.fillStyle = '#fff';
        g.fill();
      }
      g.strokeStyle = 'rgba(120,60,50,.6)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(head.x + 6, head.y, 9, -0.75, 0.75);
      g.stroke();
    }
    g.restore();
  };
  pose(7, 7, true);
  pose(0, 0, false);
}

type Limb = [x0: number, y0: number, x1: number, y1: number, w0: number, w1: number];

/**
 * 小孩的手，從桌邊伸進來。hurt 0～1 剛被打；shade 0～1 還沒伸進來，只看得到影子。
 * 座標以指尖為原點、x 朝指尖：食指伸長去捏，拇指張開在旁邊，另外三根收著（收著的看不到指甲）。
 */
export function drawHand(g: Ctx, h: Hand, hurt: number, shade = 0) {
  const a = Math.atan2(h.y - h.from.y, h.x - h.from.x);
  const holding = h.state === 'back' && h.carry.length > 0;
  const pinch = holding ? 1 : h.state === 'grab' ? 1 - Math.max(h.timer, 0) / HAND.grab : 0;
  const line = 'rgba(158,74,56,.9)';
  // 整隻手往上挪，從桌邊到指尖的那條線才會穿過手背正中間（打不打得到看的是那條線）
  const UP = -12;
  const mix = (open: number, closed: number) => open + (closed - open) * pinch;
  const knuckle = { x: mix(-14, -12), y: mix(1, -3) };
  const tip = { x: mix(21, 13), y: mix(6, 0) };
  const thumbJoint = { x: mix(-29, -24), y: mix(-37, -30) };
  const thumb = { x: mix(-3, 7), y: mix(-34, -14) };
  const fingers: Limb[] = [
    [-50, 36, -31, 43, 9, 8],
    [-46, 27, -20, 34, 10, 9],
    [-44, 17, -14, 22, 10.5, 9.6],
    [-46, 6, knuckle.x, knuckle.y, 11, 9],
    [knuckle.x, knuckle.y, tip.x, tip.y, 9, 7],
    [-66, -2, thumbJoint.x, thumbJoint.y, 15, 9.6],
    [thumbJoint.x, thumbJoint.y, thumb.x, thumb.y, 9.6, 7.8],
  ];
  const limb = ([x0, y0, x1, y1, w0, w1]: Limb) => {
    const n = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
    const [nx, ny] = [Math.cos(n), Math.sin(n)];
    g.moveTo(x0 + nx * w0, y0 + ny * w0);
    g.arc(x0, y0, w0, n, n + Math.PI);
    g.lineTo(x1 - nx * w1, y1 - ny * w1);
    g.arc(x1, y1, w1, n + Math.PI, n + TAU);
    g.closePath();
  };
  /** 整隻手一條路徑，描邊與影子才不會在關節處疊出線 */
  const skin = () => {
    g.beginPath();
    for (const f of fingers) limb(f);
    limb([-120, 10, -78, 13, 21, 21]);
    g.moveTo(-34, 17);
    g.ellipse(-61, 15, 27, 27, 0, 0, TAU);
  };
  const sleeve = () => {
    g.beginPath();
    g.moveTo(-470, -40);
    g.quadraticCurveTo(-240, -30, -104, -19);
    g.quadraticCurveTo(-98, 12, -104, 42);
    g.quadraticCurveTo(-240, 56, -470, 66);
    g.closePath();
  };
  g.save();
  g.translate(h.x, h.y);
  g.lineJoin = g.lineCap = 'round';

  g.save();
  g.translate(16, 18);
  g.rotate(a);
  g.translate(0, UP);
  g.fillStyle = `rgba(46,18,52,${shade ? 0.42 * shade : 0.3})`;
  skin();
  g.fill();
  sleeve();
  g.fill();
  g.restore();
  if (shade) return g.restore();

  g.rotate(a);
  g.translate(0, UP);
  if (hurt > 0) g.rotate(Math.sin(hurt * 40) * 0.06 * hurt);
  // 捏走的蛋糕夾在兩根指頭中間
  h.carry.forEach((id, i) => drawCrumb(g, id, 19 - i * 3, -8 + (i - 1) * 10, 1.35, i));
  skin();
  g.strokeStyle = line;
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = '#f6c3a0';
  g.fill();

  // 收著的三根手指中間的縫、食指關節的皺褶
  g.strokeStyle = 'rgba(178,92,70,.75)';
  g.lineWidth = 2;
  g.beginPath();
  for (const [x0, y0, x1, y1] of [[-33, 13, -7, 13.5], [-35, 23, -13, 29], [-40, 33, -25, 39]]) {
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
  }
  g.moveTo(knuckle.x + 1, knuckle.y - 5);
  g.quadraticCurveTo(knuckle.x + 4, knuckle.y, knuckle.x + 2, knuckle.y + 5);
  // 虎口
  g.moveTo(-47, -9);
  g.quadraticCurveTo(-38, -10, -33, -6);
  g.stroke();
  // 手背的小窩窩，小孩才有
  g.fillStyle = 'rgba(214,120,98,.5)';
  for (const [x, y] of [[-45, 5], [-43, 17], [-45, 28], [-50, 37]]) {
    oval(g, x, y, 2.6, 1.9);
    g.fill();
  }
  g.fillStyle = 'rgba(255,240,226,.55)';
  oval(g, -66, 2, 12, 5, -0.35);
  g.fill();
  // 指甲只有伸出去的兩根看得到，貼著指尖
  for (const [end, from, r] of [[tip, knuckle, 1], [thumb, thumbJoint, 1.1]] as const) {
    const n = Math.atan2(end.y - from.y, end.x - from.x);
    oval(g, end.x + Math.cos(n) * 1.6, end.y + Math.sin(n) * 1.6, 4.6 * r, 3.5 * r, n);
    g.fillStyle = '#ffe9dc';
    g.fill();
    g.strokeStyle = 'rgba(206,120,98,.8)';
    g.lineWidth = 1.1;
    g.stroke();
  }
  if (hurt > 0) {
    g.fillStyle = `rgba(226,50,40,${0.55 * hurt})`;
    oval(g, -60, 15, 23, 22);
    g.fill();
  }

  // 條紋睡衣，袖口就在手腕上：手一伸進來就看得出是人
  sleeve();
  g.fillStyle = '#2d6db5';
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#fff3dc';
  for (let x = -462; x < -136; x += 32) g.fillRect(x, -60, 14, 140);
  g.fillStyle = '#1f4f8c';
  g.fillRect(-119, -60, 24, 140);
  g.strokeStyle = 'rgba(255,243,220,.35)';
  g.lineWidth = 1.6;
  g.beginPath();
  for (let y = -16; y < 44; y += 7) {
    g.moveTo(-117, y);
    g.lineTo(-100, y);
  }
  g.stroke();
  g.restore();
  g.strokeStyle = 'rgba(24,34,80,.85)';
  g.lineWidth = 2.6;
  sleeve();
  g.stroke();
  g.restore();
}
