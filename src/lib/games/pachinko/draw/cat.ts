/**
 * 貓演員。同一隻貓，換不同戲服：財神（假鬍子是用鬆緊帶掛的）、電音三太子。
 * 從正面看牠很投入；看穿機台之後（backstage），牠把鬍子拉到脖子上、一邊喝茶一邊照念劇本。
 * 座標：頭的中心是 (0,0)，頭寬約 92，往下是正。
 */
import type { Cast, Pose } from '../show';

type G = CanvasRenderingContext2D;

const INK = '#2a0d10';
const FUR = '#fff6e6';
const PATCH = '#f0953a';
const PINK = '#ff8f8a';

export interface CatOptions {
  cast: Cast;
  pose: Pose;
  /** 秒，給晃動用 */
  t: number;
  /** 幕後：照念劇本 */
  backstage?: boolean;
}

const fillStroke = (g: G, fill: string, width = 4, stroke = INK) => {
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = width;
  g.strokeStyle = stroke;
  g.stroke();
};
const ellipse = (g: G, x: number, y: number, rx: number, ry: number, a = 0) => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
};

export function drawCat(g: G, o: CatOptions) {
  const { t, backstage = false } = o;
  const pose: Pose = backstage ? 'idle' : o.pose;
  const shaking = pose === 'strain' ? Math.sin(t * 60) * 1.6 : 0;
  const bob = backstage
    ? Math.sin(t * 1.4) * 1
    : pose === 'win' ? -Math.abs(Math.sin(t * 7)) * 12
    : pose === 'shout' ? -Math.abs(Math.sin(t * 9)) * 4
    : pose === 'fall' ? 14 : Math.sin(t * 2.4) * 2;
  const tilt = pose === 'fall' ? 0.2 : pose === 'win' ? Math.sin(t * 7) * 0.09 : pose === 'alert' ? Math.sin(t * 5) * 0.04 : 0;

  g.save();
  g.lineJoin = g.lineCap = 'round';
  g.translate(shaking, bob);
  body(g, o.cast, pose, t, backstage);
  g.rotate(tilt);
  if (o.cast === 'nezha') hairBack(g);
  head(g);
  face(g, pose, t, backstage);
  if (o.cast === 'cai') {
    beard(g, pose, t, backstage);
    hat(g, t, pose);
  } else {
    crown(g, t);
    shades(g, pose, backstage);
  }
  g.rotate(-tilt);
  arms(g, o.cast, pose, t, backstage);
  g.restore();
}

function head(g: G) {
  // 耳朵
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 44, -8);
    g.quadraticCurveTo(s * 50, -40, s * 42, -50);
    g.quadraticCurveTo(s * 26, -44, s * 16, -30);
    g.closePath();
    fillStroke(g, s < 0 ? PATCH : FUR);
    g.beginPath();
    g.moveTo(s * 40, -18);
    g.quadraticCurveTo(s * 43, -34, s * 39, -40);
    g.quadraticCurveTo(s * 32, -36, s * 26, -28);
    g.closePath();
    g.fillStyle = PINK;
    g.fill();
  }
  ellipse(g, 0, 0, 47, 37);
  g.save();
  g.fillStyle = FUR;
  g.fill();
  g.clip();
  // 左眼上一塊橘
  g.fillStyle = PATCH;
  ellipse(g, -32, -20, 28, 24, -0.4);
  g.fill();
  g.fillStyle = 'rgba(160,60,20,.16)';
  ellipse(g, 0, 40, 60, 16);
  g.fill();
  g.restore();
  ellipse(g, 0, 0, 47, 37);
  g.lineWidth = 4;
  g.strokeStyle = INK;
  g.stroke();
  // 鬍鬚
  g.lineWidth = 2;
  for (const s of [-1, 1]) {
    for (const k of [-1, 0, 1]) {
      g.beginPath();
      g.moveTo(s * 34, 10 + k * 5);
      g.quadraticCurveTo(s * 48, 9 + k * 7, s * 60, 6 + k * 10);
      g.stroke();
    }
  }
}

function eye(g: G, x: number, y: number, r: number, lookX: number, lookY: number) {
  ellipse(g, x, y, r, r * 1.12);
  fillStroke(g, '#fff', 3.4);
  ellipse(g, x + lookX, y + lookY, r * 0.58, r * 0.7);
  g.fillStyle = INK;
  g.fill();
  ellipse(g, x + lookX - r * 0.22, y + lookY - r * 0.3, r * 0.22, r * 0.24);
  g.fillStyle = '#fff';
  g.fill();
}

function face(g: G, pose: Pose, t: number, backstage: boolean) {
  const L = -19;
  const R = 19;
  const y = -4;
  g.strokeStyle = INK;
  g.lineWidth = 4;
  if (backstage) {
    // 半睜、眼神往下看劇本
    for (const x of [L, R]) {
      eye(g, x, y, 10.5, 1, 4);
      g.save();
      g.beginPath();
      g.rect(x - 14, y - 16, 28, 14);
      g.clip();
      ellipse(g, x, y, 10.5, 11.8);
      g.fillStyle = x < 0 ? PATCH : FUR;
      g.fill();
      g.restore();
      g.beginPath();
      g.moveTo(x - 12, y - 1.5);
      g.lineTo(x + 12, y - 1.5);
      g.lineWidth = 3.6;
      g.stroke();
    }
  } else if (pose === 'win') {
    for (const x of [L, R]) {
      g.beginPath();
      g.arc(x, y + 4, 10, Math.PI * 1.1, Math.PI * 1.9);
      g.lineWidth = 5;
      g.stroke();
    }
  } else if (pose === 'strain') {
    for (const [x, s] of [[L, 1], [R, -1]] as const) {
      g.beginPath();
      g.moveTo(x - s * 9, y - 8);
      g.lineTo(x + s * 7, y);
      g.lineTo(x - s * 9, y + 8);
      g.lineWidth = 5;
      g.stroke();
    }
  } else if (pose === 'fall') {
    for (const x of [L, R]) {
      g.beginPath();
      g.arc(x, y - 4, 9, Math.PI * 0.12, Math.PI * 0.88);
      g.lineWidth = 4.6;
      g.stroke();
      // 眼淚
      const k = (t * 0.9 + (x > 0 ? 0.4 : 0)) % 1;
      ellipse(g, x + (x > 0 ? 6 : -6), y + 8 + k * 26, 3.4, 5);
      g.fillStyle = `rgba(90,190,255,${1 - k})`;
      g.fill();
    }
  } else {
    const r = pose === 'shout' || pose === 'alert' ? 13 : pose === 'push' ? 11.5 : 10.5;
    const up = pose === 'watch' || pose === 'alert' || pose === 'push' ? -4 : 0;
    const lx = pose === 'watch' ? Math.sin(t * 3) * 3 : 0;
    const blink = pose === 'idle' && t % 3.1 < 0.12;
    for (const x of [L, R]) {
      if (blink) {
        g.beginPath();
        g.moveTo(x - 9, y);
        g.lineTo(x + 9, y);
        g.stroke();
      } else eye(g, x, y, r, lx, up);
    }
    if (pose === 'shout' || pose === 'push') {
      // 眉毛
      g.lineWidth = 5;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(s * 8, y - 15);
        g.lineTo(s * 28, y - 22);
        g.stroke();
      }
    }
  }
  // 腮紅
  g.fillStyle = pose === 'strain' ? 'rgba(255,70,50,.75)' : 'rgba(255,120,100,.42)';
  for (const s of [-1, 1]) {
    ellipse(g, s * 33, 10, 7, 4.5);
    g.fill();
  }
  // 鼻子與嘴
  g.beginPath();
  g.moveTo(-4.5, 6);
  g.lineTo(4.5, 6);
  g.lineTo(0, 11);
  g.closePath();
  g.fillStyle = '#e8584f';
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3.4;
  const open = backstage ? (Math.sin(t * 9) > 0.2 ? 3 : 0) : { win: 15, shout: 15 + Math.sin(t * 14) * 3, alert: 9, strain: 0, push: 6, watch: 4, idle: 0, fall: 0, fake: 0 }[pose];
  if (pose === 'strain' && !backstage) {
    // 咬牙
    g.beginPath();
    g.roundRect(-13, 14, 26, 9, 3);
    fillStroke(g, '#fff', 3);
    g.lineWidth = 2;
    for (const x of [-6, 0, 6]) {
      g.beginPath();
      g.moveTo(x, 14);
      g.lineTo(x, 23);
      g.stroke();
    }
  } else if (pose === 'fall' && !backstage) {
    g.beginPath();
    g.moveTo(-11, 21);
    g.quadraticCurveTo(-5, 14, 0, 19);
    g.quadraticCurveTo(5, 24, 11, 17);
    g.stroke();
  } else if (open > 1) {
    g.beginPath();
    g.moveTo(-open * 0.95 - 3, 13);
    g.quadraticCurveTo(0, 17, open * 0.95 + 3, 13);
    g.quadraticCurveTo(open * 0.9, 13 + open * 1.5, 0, 14 + open * 1.5);
    g.quadraticCurveTo(-open * 0.9, 13 + open * 1.5, -open * 0.95 - 3, 13);
    g.closePath();
    fillStroke(g, '#8c1d1d', 3.2);
    if (open > 8) {
      g.save();
      g.clip();
      ellipse(g, 0, 15 + open * 1.5, open * 0.75, open * 0.6);
      g.fillStyle = PINK;
      g.fill();
      g.restore();
    }
  } else {
    g.beginPath();
    g.moveTo(-9, 13);
    g.quadraticCurveTo(-5, 18, 0, 13);
    g.quadraticCurveTo(5, 18, 9, 13);
    g.stroke();
  }
  if (!backstage && (pose === 'alert' || pose === 'strain' || pose === 'push')) {
    // 汗
    for (const [x, d] of [[-50, 0], [52, 0.35], [46, 0.7]] as const) {
      const k = (t * 1.6 + d) % 1;
      g.save();
      g.translate(x + (x < 0 ? -k * 8 : k * 8), -16 - k * 16);
      g.rotate(x < 0 ? -0.7 : 0.7);
      g.beginPath();
      g.moveTo(0, -7);
      g.quadraticCurveTo(6, 2, 0, 5);
      g.quadraticCurveTo(-6, 2, 0, -7);
      g.globalAlpha = 1 - k;
      fillStroke(g, '#9fe0ff', 2.4);
      g.restore();
    }
  }
}

/** 財神的假鬍子：兩撇八字鬍、三綹長鬚，鬆緊帶掛在耳朵上 */
function beard(g: G, pose: Pose, t: number, backstage: boolean) {
  const sway = Math.sin(t * 2.6) * 3 + (pose === 'win' ? Math.sin(t * 14) * 5 : 0);
  g.save();
  // 鬆緊帶
  g.strokeStyle = '#d8d2c4';
  g.lineWidth = 1.8;
  const drop = backstage ? 26 : 0;
  g.beginPath();
  g.moveTo(-44, -12);
  g.quadraticCurveTo(-40, 8 + drop, -12, 14 + drop);
  g.moveTo(44, -12);
  g.quadraticCurveTo(40, 8 + drop, 12, 14 + drop);
  g.stroke();
  g.translate(0, drop);
  const open = pose === 'shout' || pose === 'win' ? 12 : pose === 'alert' ? 7 : 0;
  g.fillStyle = '#241417';
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  // 三綹
  for (const [x, len, w] of [[-24, 34, 8], [24, 34, 8], [0, 50, 12]] as const) {
    const top = x === 0 ? 24 + open : 20;
    g.beginPath();
    g.moveTo(x - w * 0.8, top);
    g.quadraticCurveTo(x - w * 0.9 + sway * 0.4, top + len * 0.6, x + sway, top + len);
    g.quadraticCurveTo(x + w * 0.9 + sway * 0.4, top + len * 0.6, x + w * 0.8, top);
    g.closePath();
    g.fill();
    g.stroke();
  }
  // 八字鬍
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 1, 11);
    g.quadraticCurveTo(s * 18, 6, s * 30, 18 + sway * 0.3);
    g.quadraticCurveTo(s * 34, 24, s * 40, 20 + sway * 0.3);
    g.quadraticCurveTo(s * 32, 32, s * 20, 22);
    g.quadraticCurveTo(s * 10, 15, s * 1, 16);
    g.closePath();
    g.fill();
  }
  g.restore();
}

function hat(g: G, t: number, pose: Pose) {
  const shake = Math.sin(t * (pose === 'win' || pose === 'shout' ? 16 : 5)) * (pose === 'win' || pose === 'shout' ? 0.16 : 0.05);
  g.save();
  g.translate(0, -27);
  if (pose === 'fall') g.rotate(0.12);
  // 帽翅
  for (const s of [-1, 1]) {
    g.save();
    g.translate(s * 30, -8);
    g.rotate(s * shake);
    g.beginPath();
    g.moveTo(0, -3);
    g.lineTo(s * 34, -6);
    g.quadraticCurveTo(s * 52, -14, s * 54, -2);
    g.quadraticCurveTo(s * 52, 8, s * 34, 3);
    g.lineTo(0, 3);
    g.closePath();
    fillStroke(g, '#f7b733', 3.4);
    ellipse(g, s * 45, -2.5, 3.6, 3.6);
    g.fillStyle = '#d8321f';
    g.fill();
    g.restore();
  }
  // 後冠
  g.beginPath();
  g.moveTo(-27, -4);
  g.quadraticCurveTo(-30, -38, 0, -42);
  g.quadraticCurveTo(30, -38, 27, -4);
  g.closePath();
  fillStroke(g, '#c4221a', 4);
  // 金紋
  g.strokeStyle = '#f7b733';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, -23, 9, Math.PI * 0.1, Math.PI * 1.5);
  g.arc(-3, -23, 4, Math.PI * 1.5, Math.PI * 0.4, true);
  g.stroke();
  // 帽圈
  g.beginPath();
  g.moveTo(-39, 4);
  g.quadraticCurveTo(0, -14, 39, 4);
  g.lineTo(37, -9);
  g.quadraticCurveTo(0, -27, -37, -9);
  g.closePath();
  fillStroke(g, '#f7b733', 3.6);
  ellipse(g, 0, -13, 7, 7);
  fillStroke(g, '#13a07c', 3);
  ellipse(g, -2, -15.5, 2, 2);
  g.fillStyle = '#d9fff0';
  g.fill();
  g.restore();
}

function hairBack(g: G) {
  for (const s of [-1, 1]) {
    ellipse(g, s * 34, -40, 14, 14);
    fillStroke(g, '#1b1420', 4);
    // 緞帶
    g.beginPath();
    g.moveTo(s * 40, -32);
    g.quadraticCurveTo(s * 64, -30, s * 60, -6);
    g.quadraticCurveTo(s * 54, -16, s * 38, -22);
    g.closePath();
    fillStroke(g, '#e8ff3a', 3);
  }
}

function crown(g: G, t: number) {
  g.save();
  g.translate(0, -28);
  g.beginPath();
  g.moveTo(-37, 2);
  g.quadraticCurveTo(0, -16, 37, 2);
  g.lineTo(35, -13);
  g.quadraticCurveTo(20, -18, 18, -28);
  g.quadraticCurveTo(8, -22, 0, -40);
  g.quadraticCurveTo(-8, -22, -18, -28);
  g.quadraticCurveTo(-20, -18, -35, -13);
  g.closePath();
  fillStroke(g, '#ffd23a', 3.6);
  // 冠上的燈泡一顆一顆亮
  [-24, -12, 0, 12, 24].forEach((x, i) => {
    ellipse(g, x, -10 - (24 - Math.abs(x)) * 0.12, 3.6, 3.6);
    fillStroke(g, Math.floor(t * 8) % 5 === i ? '#fff' : ['#ff2d86', '#2ae6c8'][i % 2], 2);
  });
  ellipse(g, 0, -44, 6, 6);
  fillStroke(g, '#ff2d86', 3);
  g.restore();
}

function shades(g: G, pose: Pose, backstage: boolean) {
  // 演的時候戴墨鏡，嚇到就滑下來；幕後推到額頭上
  const y = backstage ? -24 : pose === 'alert' || pose === 'fall' ? 7 : -4;
  g.save();
  g.translate(0, y);
  g.beginPath();
  g.roundRect(-36, -10, 32, 19, 7);
  g.roundRect(4, -10, 32, 19, 7);
  fillStroke(g, '#15101c', 3.6);
  g.beginPath();
  g.moveTo(-5, -4);
  g.lineTo(5, -4);
  g.lineWidth = 4;
  g.stroke();
  g.strokeStyle = '#ff2d86';
  g.lineWidth = 3;
  for (const x of [-27, 13]) {
    g.beginPath();
    g.moveTo(x, 4);
    g.lineTo(x + 8, -5);
    g.stroke();
  }
  g.restore();
}

function body(g: G, cast: Cast, pose: Pose, t: number, backstage: boolean) {
  const cai = cast === 'cai';
  if (!cai) {
    // 靠旗
    for (const [a, c] of [[-0.95, '#ff2d86'], [-0.45, '#2ae6c8'], [0.45, '#e8ff3a'], [0.95, '#ff2d86']] as const) {
      g.save();
      g.translate(0, 46);
      g.rotate(a + Math.sin(t * 6 + a * 3) * 0.05);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -108);
      g.lineWidth = 4;
      g.strokeStyle = INK;
      g.stroke();
      g.beginPath();
      g.moveTo(0, -108);
      g.lineTo(Math.sign(a) * 40, -92 + Math.sin(t * 9 + a) * 5);
      g.lineTo(0, -66);
      g.closePath();
      fillStroke(g, c, 3.4);
      g.restore();
    }
  }
  g.beginPath();
  g.moveTo(-30, 28);
  g.quadraticCurveTo(-60, 56, -62, 112);
  g.lineTo(62, 112);
  g.quadraticCurveTo(60, 56, 30, 28);
  g.closePath();
  fillStroke(g, cai ? '#d8321f' : '#ff2d86', 4.4);
  if (cai) {
    // 補子與玉帶
    ellipse(g, 0, 78, 22, 20);
    fillStroke(g, '#f7b733', 3.4);
    g.fillStyle = '#c4221a';
    g.fillRect(-6, 72, 12, 12);
    g.beginPath();
    g.moveTo(-59, 98);
    g.quadraticCurveTo(0, 110, 59, 98);
    g.lineWidth = 11;
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = 6;
    g.strokeStyle = '#13a07c';
    g.stroke();
    g.beginPath();
    g.moveTo(-22, 32);
    g.quadraticCurveTo(0, 54, 22, 32);
    g.lineWidth = 8;
    g.strokeStyle = '#fff1cf';
    g.stroke();
  } else {
    // 鱗甲
    g.save();
    g.clip();
    for (let r = 0; r < 5; r++) {
      for (let c = -4; c <= 4; c++) {
        g.beginPath();
        g.arc(c * 16 + (r % 2) * 8, 52 + r * 14, 9, 0, Math.PI);
        g.fillStyle = r % 2 ? '#ffd23a' : '#ffe88a';
        g.fill();
        g.lineWidth = 2.6;
        g.strokeStyle = INK;
        g.stroke();
      }
    }
    g.restore();
    ellipse(g, 0, 66, 13, 13);
    fillStroke(g, '#2ae6c8', 3.4);
  }
  void backstage;
  void pose;
}

function arm(g: G, x0: number, y0: number, x1: number, y1: number, sleeve: string, paw: string, bend = 0) {
  const mx = (x0 + x1) / 2 + bend;
  const my = (y0 + y1) / 2;
  g.lineCap = 'round';
  for (const [w, c] of [[27, INK], [19, sleeve]] as const) {
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(mx, my, x1, y1);
    g.lineWidth = w;
    g.strokeStyle = c;
    g.stroke();
  }
  ellipse(g, x1, y1, 13, 12.5);
  fillStroke(g, paw, 4);
  g.lineWidth = 2.4;
  for (const k of [-4, 1.5]) {
    g.beginPath();
    g.moveTo(x1 + k, y1 - 11);
    g.lineTo(x1 + k, y1 - 6);
    g.stroke();
  }
}

function ingot(g: G, x: number, y: number, s = 1) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.beginPath();
  g.moveTo(-24, -9);
  g.quadraticCurveTo(-14, 0, -11, -3);
  g.quadraticCurveTo(0, -17, 11, -3);
  g.quadraticCurveTo(14, 0, 24, -9);
  g.quadraticCurveTo(22, 13, 0, 13);
  g.quadraticCurveTo(-22, 13, -24, -9);
  g.closePath();
  fillStroke(g, '#ffd23a', 3.6);
  g.beginPath();
  g.ellipse(0, -2, 13, 4, 0, 0.2, Math.PI - 0.2);
  g.lineWidth = 2.4;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.7)';
  g.fillRect(-14, 3, 7, 3);
  g.restore();
}

function arms(g: G, cast: Cast, pose: Pose, t: number, backstage: boolean) {
  const sleeve = cast === 'cai' ? '#e8452f' : '#ff5c9f';
  const paw = cast === 'cai' ? FUR : '#fff';
  if (backstage) {
    // 一手劇本、一手茶
    arm(g, 40, 58, 50, 76, sleeve, paw, 10);
    g.save();
    g.translate(56, 62);
    g.beginPath();
    g.roundRect(-11, -12, 22, 22, 4);
    fillStroke(g, '#f4f7f2', 3.4);
    g.beginPath();
    g.arc(13, -1, 6, -1.4, 1.4);
    g.lineWidth = 3.4;
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.75)';
    g.lineWidth = 2.4;
    for (const k of [-4, 4]) {
      g.beginPath();
      g.moveTo(k, -17);
      g.quadraticCurveTo(k + Math.sin(t * 2 + k) * 5, -24, k, -31);
      g.stroke();
    }
    g.restore();
    arm(g, -40, 58, -22, 80, sleeve, paw, -10);
    g.save();
    g.translate(-10, 66);
    g.rotate(-0.12);
    g.beginPath();
    g.rect(-20, -24, 38, 48);
    fillStroke(g, '#fffdf4', 3.4);
    g.strokeStyle = '#a59c8c';
    g.lineWidth = 2.4;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(-14, -15 + i * 8);
      g.lineTo(i === 4 ? -2 : 12, -15 + i * 8);
      g.stroke();
    }
    g.restore();
    return;
  }
  const w = Math.sin(t * 11);
  if (pose === 'win') {
    arm(g, -44, 56, -66, 4 + w * 6, sleeve, paw, -14);
    arm(g, 44, 56, 66, 4 - w * 6, sleeve, paw, 14);
    if (cast === 'cai') {
      ingot(g, -66, -18 + w * 6, 0.9);
      ingot(g, 66, -18 - w * 6, 0.9);
    } else {
      glow(g, -66, 0 + w * 6, -0.3 + w * 0.4);
      glow(g, 66, 0 - w * 6, 0.3 + w * 0.4);
    }
  } else if (pose === 'shout') {
    arm(g, -44, 58, -64, 22 + w * 3, sleeve, paw, -12);
    arm(g, 44, 58, 64, 22 - w * 3, sleeve, paw, 12);
  } else if (pose === 'push' || pose === 'strain') {
    const p = pose === 'strain' ? Math.sin(t * 40) * 2 : w * 3;
    arm(g, -44, 58, -34, -66 + p, sleeve, paw, -34);
    arm(g, 44, 58, 34, -66 - p, sleeve, paw, 34);
  } else if (pose === 'fall') {
    arm(g, -40, 58, -40, 98, sleeve, paw, -12);
    arm(g, 40, 58, 40, 98, sleeve, paw, 12);
  } else if (pose === 'alert') {
    arm(g, -44, 58, -50, 34, sleeve, paw, -16);
    arm(g, 44, 58, 50, 34, sleeve, paw, 16);
  } else if (cast === 'cai') {
    arm(g, -42, 58, -20, 82, sleeve, paw, -14);
    arm(g, 42, 58, 20, 82, sleeve, paw, 14);
    ingot(g, 0, 74, 1.05);
  } else {
    arm(g, -44, 58, -56, 50 + w * 5, sleeve, paw, -14);
    arm(g, 44, 58, 56, 50 - w * 5, sleeve, paw, 14);
    glow(g, -56, 46 + w * 5, -0.5);
    glow(g, 56, 46 - w * 5, 0.5);
  }
}

/** 螢光棒 */
function glow(g: G, x: number, y: number, a: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  g.roundRect(-4.5, -46, 9, 40, 4.5);
  fillStroke(g, '#e8ff3a', 3);
  g.restore();
}
