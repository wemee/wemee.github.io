/**
 * 八顆木頭偶頭。原點在脖子，臉的中心在 (0, -25)。
 * turn：0 正面、1 朝右（朝左就整尊鏡射）、-1 背面。
 * 臉譜全部是自己配的，只借「花臉、丑角、小生、旦、道士」這幾個行當的規矩。
 */
import type { Kind } from '../core';
import { GOLD, INK, curl, dot, gilt, line, linear, path, pompom, radial, shape, type G } from './brush';

export type Role = Kind | 'hero';
export type Turn = -1 | 0 | 1;
export type Mood = 'calm' | 'shock' | 'shut';

const FACE = 'M0,-53 C15,-53 24,-43 24,-28 C24,-12 14,0 0,1 C-14,0 -24,-12 -24,-28 C-24,-43 -15,-53 0,-53 Z';

/** 雕過、上過漆的木頭臉：底色、側光、額頭的反光 */
function wood(g: G, base: string, shade: string, turn: Turn): void {
  if (turn >= 0) {
    // 耳朵。朝右的時候只看得到左耳
    dot(g, -23 + turn * 5, -25, 5, base, 2, INK, 7);
    if (!turn) dot(g, 23, -25, 5, base, 2, INK, 7);
  }
  shape(g, FACE, base, 0);
  g.save();
  g.clip(path(FACE));
  g.fillStyle = radial(g, -4 + turn * 6, -34, 40, 'rgba(255,255,255,0)', 'rgba(255,255,255,0)', shade);
  g.fillRect(-30, -60, 60, 70);
  g.restore();
}
/** 五官畫在這裡面：會被臉的外形裁掉，轉頭時整組往旁邊移 */
function features(g: G, turn: Turn, paint: () => void): void {
  g.save();
  g.clip(path(FACE));
  g.translate(turn * 7, 0);
  g.scale(1 - turn * 0.08, 1);
  paint();
  g.restore();
}
function gloss(g: G, turn: Turn): void {
  g.save();
  g.globalAlpha = 0.5;
  shape(g, `M${-15 + turn * 3},-41 Q${-9 + turn * 3},-49 ${1 + turn * 3},-49 Q${-7 + turn * 3},-45 ${-12 + turn * 3},-37 Z`, '#fff', 0);
  g.restore();
  shape(g, FACE, null, 2.2);
}

interface EyeOptions {
  mood: Mood;
  w?: number;
  h?: number;
  /** 眼尾往上挑多少 */
  tilt?: number;
  iris?: string;
  look?: number;
}
function eye(g: G, x: number, y: number, side: -1 | 1, { mood, w = 7, h = 5, tilt = 0.25, iris = '#1b0d08', look = 0 }: EyeOptions): void {
  g.save();
  g.translate(x, y);
  g.rotate(-side * tilt * (mood === 'shock' ? 0.3 : 1));
  if (mood === 'shut') {
    line(g, `M${-w},0 Q0,${h * 0.9} ${w},0`, INK, 2.4);
    g.restore();
    return;
  }
  const r = mood === 'shock' ? Math.max(w, h) * 1.12 : h;
  g.beginPath();
  if (mood === 'shock') g.arc(0, 0, r, 0, Math.PI * 2);
  else {
    g.moveTo(-w, 0.6);
    g.quadraticCurveTo(0, -h * 1.5, w, 0);
    g.quadraticCurveTo(0, h * 1.25, -w, 0.6);
  }
  g.fillStyle = '#fffdf4';
  g.fill();
  g.lineWidth = 1.8;
  g.strokeStyle = INK;
  g.stroke();
  dot(g, look, mood === 'shock' ? 0 : -0.3, mood === 'shock' ? 2 : h * 0.62, iris);
  if (mood !== 'shock') dot(g, look - 1, -1.6, 1, '#fff');
  g.restore();
}
/** 木雕的鼻子：只有側影和鼻翼 */
const nose = (g: G, shade: string, y = -18) => {
  line(g, `M-1.5,${y - 11} Q3.5,${y - 4} 4,${y} Q2,${y + 3} -3,${y + 1.6}`, shade, 1.8);
};
const mouth = (g: G, mood: Mood, color: string, y = -8, w = 6) => {
  if (mood === 'shock') dot(g, 0, y, w * 0.62, '#4a0f0c', 1.8, INK, w * 0.85);
  else {
    shape(g, `M${-w},${y} Q${-w / 2},${y - 3} 0,${y - 1} Q${w / 2},${y - 3} ${w},${y} Q0,${y + 4.5} ${-w},${y} Z`, color, 1.2);
  }
};
const cheeks = (g: G, color: string, y = -18, r = 7) => {
  for (const x of [-14, 14]) dot(g, x, y, r, radial(g, x, y, r, color, 'rgba(255,255,255,0)'));
};
/** 後腦勺 */
const nape = (g: G, hair: string, light: string) => {
  shape(g, FACE, linear(g, 0, -53, 0, 0, light, hair, hair), 2.2);
  g.strokeStyle = light;
  g.lineWidth = 1;
  g.globalAlpha = 0.5;
  for (const x of [-14, -7, 0, 7, 14]) line(g, `M${x * 0.5},-50 Q${x * 1.3},-26 ${x},-4`, light, 1);
  g.globalAlpha = 1;
};

// ── 八個人 ──

type Head = (g: G, turn: Turn, mood: Mood) => void;

/** 你：挨打的丑角。白鼻子、兩撇小鬍子、一頂歪帽子 */
const hero: Head = (g, turn, mood) => {
  if (turn < 0) nape(g, '#2a1a16', '#5a3a2c');
  else {
    wood(g, '#f1c190', 'rgba(150,70,30,.45)', turn);
    features(g, turn, () => {
      cheeks(g, 'rgba(226,80,50,.75)', -15, 8);
      // 豆腐塊：丑角的招牌，鼻子中間一塊白
      shape(g, 'M-13,-33 Q0,-38 13,-33 L9,-15 Q0,-10 -9,-15 Z', '#fffaf0', 0);
      const up = mood === 'shock' ? -4 : 0;
      line(g, `M-17,${-38 + up} Q-10,${-46 + up} -4,${-39 + up}`, INK, 3.2);
      line(g, `M17,${-38 + up} Q10,${-46 + up} 4,${-39 + up}`, INK, 3.2);
      eye(g, -8, -28, -1, { mood, w: 6, h: 5.6, tilt: -0.15, look: turn * 1.6 });
      eye(g, 8, -28, 1, { mood, w: 6, h: 5.6, tilt: -0.15, look: turn * 1.6 });
      dot(g, 0, -19, 4.2, radial(g, -1, -21, 6, '#ff9d7a', '#e2321f'), 1.6);
      line(g, 'M-3,-13.5 Q-9,-10 -14,-15', INK, 2.4);
      line(g, 'M3,-13.5 Q9,-10 14,-15', INK, 2.4);
      if (mood === 'shock') dot(g, 0, -6, 3.6, '#4a0f0c', 1.6, INK, 4.4);
      else line(g, 'M-5,-7 Q0,-3.5 5,-7', INK, 2);
    });
    gloss(g, turn);
  }
  // 歪帽：軟的，帽尖垂到一邊，掛一顆紅絨球
  shape(g, 'M-26,-38 Q-24,-58 -6,-62 Q14,-68 26,-58 Q33,-52 30,-44 Q24,-52 17,-51 Q27,-46 26,-37 Q0,-47 -26,-38 Z', linear(g, 0, -66, 0, -38, '#ffe07a', '#ffc61a', '#c98207'), 2.4);
  line(g, 'M-10,-58 Q4,-60 16,-51', '#a86505', 1.6);
  shape(g, 'M-27,-36 Q0,-47 27,-36 L26,-43 Q0,-54 -26,-43 Z', '#1c1a2b', 2);
  for (const x of [-16, -5, 6, 17]) dot(g, x, -44 + Math.abs(x) * 0.14, 1.6, '#ffc61a');
  pompom(g, 31, -43, 6, '#c81d10', '#ff8a6a');
};

/** 劈山王：大花臉，黑鬍子蓋到胸口 */
const blade: Head = (g, turn, mood) => {
  if (turn < 0) nape(g, '#17100f', '#4b3a36');
  else {
    wood(g, '#f7efdf', 'rgba(120,60,40,.35)', turn);
    features(g, turn, () => {
      // 臉譜：黑眼窩往太陽穴飛出去，額頭一把紅火
      shape(g, 'M-3,-24 C-6,-33 -13,-37 -26,-46 C-27,-33 -24,-22 -14,-20 C-9,-19 -4,-20 -3,-24 Z', '#16100e', 0);
      shape(g, 'M3,-24 C6,-33 13,-37 26,-46 C27,-33 24,-22 14,-20 C9,-19 4,-20 3,-24 Z', '#16100e', 0);
      shape(g, 'M0,-31 C-5,-38 -7,-44 -3,-54 L3,-54 C7,-44 5,-38 0,-31 Z', '#d3230f', 1.2);
      shape(g, 'M-7,-14 Q0,-26 7,-14 Q0,-9 -7,-14 Z', '#d3230f', 1.4);
      eye(g, -11, -28, -1, { mood, w: 6.4, h: 5, tilt: 0.4, look: turn * 1.5 });
      eye(g, 11, -28, 1, { mood, w: 6.4, h: 5, tilt: 0.4, look: turn * 1.5 });
    });
    gloss(g, turn);
    // 滿髯
    const x = turn * 6;
    shape(g, `M${-23 + x * 0.6},-17 Q${-12 + x},-12 ${x},-11 Q${12 + x},-12 ${23 + x * 0.5},-17 C${27 + x},2 ${19 + x},24 ${9 + x},33 Q${5 + x},27 ${2 + x},36 Q${-3 + x},28 ${-8 + x},33 C${-19 + x},22 ${-27 + x * 0.5},2 ${-23 + x * 0.6},-17 Z`, linear(g, 0, -14, 0, 36, '#3a2a28', '#120c0b', '#2a1d1b'), 2.2);
    for (const k of [-13, -7, -1, 6, 12]) line(g, `M${k + x},-8 Q${k * 1.3 + x},10 ${k * 0.8 + x},26`, '#5d4844', 1.1);
    if (mood === 'shock') dot(g, x, -8, 4.4, '#7d1410', 1.6, INK, 5.4);
  }
  // 金盔
  const t = turn > 0 ? 3 : 0;
  shape(g, 'M-27,-40 C-28,-62 -14,-70 0,-71 C14,-70 28,-62 27,-40 Q0,-51 -27,-40 Z', gilt(g, -72, -40), 2.4);
  g.strokeStyle = GOLD[0];
  g.lineWidth = 1.3;
  curl(g, -14, -53, 6, 1, 0.5);
  curl(g, 14, -53, 6, -1, 2.6);
  shape(g, 'M-29,-37 Q0,-50 29,-37 L28,-44 Q0,-57 -28,-44 Z', '#a81c10', 2);
  for (const k of [-20, -10, 0, 10, 20]) pompom(g, k + t, -47 + Math.abs(k) * 0.24, 3.8, '#d62a16', '#ffb08a');
  shape(g, `M${t - 6},-68 Q${t},-86 ${t + 6},-68 Z`, gilt(g, -84, -66), 1.8);
  pompom(g, t, -84, 7, '#d62a16', '#ffb79a');
  for (const s of turn > 0 ? [-1] : [-1, 1]) shape(g, `M${s * 26},-41 q${s * 13},-7 ${s * 9},6 q${s * 1},12 ${s * -8},9 Z`, gilt(g, -48, -26), 1.8);
};

/** 一條槍：銀盔小將，兩根雉尾翎 */
const spear: Head = (g, turn, mood) => {
  if (turn < 0) nape(g, '#17141c', '#4a4658');
  else {
    wood(g, '#fbe3cf', 'rgba(190,90,70,.35)', turn);
    features(g, turn, () => {
      cheeks(g, 'rgba(240,110,100,.7)', -17, 9);
      // 額頭一道紅，武生的英雄印
      shape(g, 'M0,-34 Q-3.4,-43 0,-52 Q3.4,-43 0,-34 Z', '#e0402c', 0);
      line(g, 'M-19,-40 Q-12,-39 -5,-33', INK, 3.6);
      line(g, 'M19,-40 Q12,-39 5,-33', INK, 3.6);
      eye(g, -10, -26, -1, { mood, w: 7, h: 4.6, tilt: 0.42, look: turn * 1.6 });
      eye(g, 10, -26, 1, { mood, w: 7, h: 4.6, tilt: 0.42, look: turn * 1.6 });
      nose(g, '#c98066');
      mouth(g, mood, '#cf3a2c', -8, 5);
    });
    gloss(g, turn);
  }
  const t = turn > 0 ? 4 : 0;
  const silver = linear(g, 0, -72, 0, -38, '#ffffff', '#c9d8e2', '#7d95a6', '#4c6374');
  shape(g, 'M-26,-38 C-28,-58 -15,-68 0,-70 C15,-68 28,-58 26,-38 Q0,-47 -26,-38 Z', silver, 2.4);
  shape(g, `M${-20 + t},-42 Q${-16 + t},-62 ${t},-62 Q${16 + t},-62 ${20 + t},-42 Q${t},-52 ${-20 + t},-42 Z`, '#2d6ea8', 1.8);
  g.strokeStyle = '#e8f2f8';
  g.lineWidth = 1.4;
  curl(g, t - 8, -51, 4.4, 1);
  curl(g, t + 8, -51, 4.4, -1, Math.PI);
  shape(g, 'M-28,-35 Q0,-46 28,-35 L27,-41 Q0,-52 -27,-41 Z', gilt(g, -50, -36), 1.8);
  pompom(g, t, -68, 6.4, '#2b7fc4', '#bfe6ff');
  for (const k of [-17, -9, 9, 17]) pompom(g, k + t, -58 + Math.abs(k) * 0.42, 3.4, '#f4f7fa', '#ffffff');
};

/** 飛刀阿嬌：額子上一整排絨球 */
const dart: Head = (g, turn, mood) => {
  if (turn < 0) nape(g, '#160f14', '#4d3a48');
  else {
    wood(g, '#ffeadd', 'rgba(210,90,110,.3)', turn);
    features(g, turn, () => {
      // 旦角的桃紅眼影，一路染到太陽穴
      for (const s of [-1, 1]) dot(g, s * 13, -28, 13, radial(g, s * 13, -29, 13, 'rgba(236,72,110,.85)', 'rgba(236,72,110,.35)', 'rgba(255,255,255,0)'));
      line(g, 'M-19,-39 Q-11,-43 -5,-36', INK, 2.6);
      line(g, 'M19,-39 Q11,-43 5,-36', INK, 2.6);
      eye(g, -10, -27, -1, { mood, w: 7.4, h: 4.8, tilt: 0.38, look: turn * 1.6 });
      eye(g, 10, -27, 1, { mood, w: 7.4, h: 4.8, tilt: 0.38, look: turn * 1.6 });
      nose(g, '#d98a7c', -17);
      if (mood === 'shock') mouth(g, mood, '', -8, 5);
      else shape(g, 'M-4.4,-9 Q-2,-11.6 0,-10 Q2,-11.6 4.4,-9 Q0,-4 -4.4,-9 Z', '#d3203a', 0);
      dot(g, 7, -9, 1, INK);
    });
    gloss(g, turn);
    // 貼片子：兩鬢的水滴髮片
    for (const s of turn > 0 ? [-1] : [-1, 1]) shape(g, `M${s * 23},-42 C${s * 14},-40 ${s * 15},-26 ${s * 20},-16 C${s * 26},-22 ${s * 27},-36 ${s * 23},-42 Z`, '#160f14', 1.4);
  }
  const t = turn > 0 ? 3 : 0;
  shape(g, 'M-29,-37 C-34,-62 -18,-78 0,-79 C18,-78 34,-62 29,-37 Q0,-50 -29,-37 Z', linear(g, 0, -80, 0, -38, '#ff9cbc', '#d8306a', '#7e1240'), 2.4);
  for (const [n, y, r, spread] of [[7, -46, 4.6, 25], [6, -56, 4.8, 21], [4, -66, 4.8, 13]] as const) {
    for (let i = 0; i < n; i++) {
      const k = (i / (n - 1)) * 2 - 1;
      pompom(g, k * spread + t, y + k * k * 7, r, (i + n) % 2 ? '#15a29a' : '#f2e6d0', (i + n) % 2 ? '#c4fff4' : '#ffffff');
    }
  }
  pompom(g, t, -79, 7, '#ffcf3d', '#fff6cc');
  shape(g, 'M-30,-34 Q0,-46 30,-34 L29,-39 Q0,-51 -29,-39 Z', gilt(g, -48, -34), 1.6);
  for (const s of turn > 0 ? [-1] : [-1, 1]) {
    line(g, `M${s * 28},-34 L${s * 29},-12`, '#ffcf3d', 1.6);
    pompom(g, s * 29, -10, 3.6, '#d8306a', '#ffc3d6');
  }
};

/** 鐵頭陀：頭真的是鐵的，鉚釘都還在 */
const ram: Head = (g, turn, mood) => {
  const iron = linear(g, -20, -56, 18, 0, '#f4f8f9', '#a9b6bc', '#6c7a82', '#434e55');
  if (turn >= 0) {
    dot(g, -23 + turn * 5, -22, 5.5, '#6d7980', 2, INK, 7);
    if (!turn) dot(g, 23, -22, 5.5, '#6d7980', 2, INK, 7);
  }
  const HEAD = 'M0,-60 C18,-60 28,-47 27,-29 C27,-11 16,1 0,2 C-16,1 -27,-11 -27,-29 C-28,-47 -18,-60 0,-60 Z';
  shape(g, HEAD, iron, 2.4);
  if (turn >= 0) {
    g.save();
    g.clip(path(HEAD));
    g.translate(turn * 7, 0);
    // 撞凹的痕跡
    line(g, 'M-15,-50 l5,5 l-2,4 l6,3', '#39444a', 1.8);
    shape(g, 'M-20,-31 Q-10,-39 -2,-29 L-4,-25 Q-11,-32 -19,-26 Z', INK, 0);
    shape(g, 'M20,-31 Q10,-39 2,-29 L4,-25 Q11,-32 19,-26 Z', INK, 0);
    eye(g, -10, -22, -1, { mood, w: 6, h: 4.8, tilt: -0.1, look: turn * 1.6 });
    eye(g, 10, -22, 1, { mood, w: 6, h: 4.8, tilt: -0.1, look: turn * 1.6 });
    shape(g, 'M-6,-12 Q0,-20 6,-12 Q0,-8 -6,-12 Z', '#77848a', 1.6);
    // 喘氣的大嘴
    if (mood === 'shock') dot(g, 0, -3, 5, '#4a0f0c', 1.8, INK, 5);
    else {
      shape(g, 'M-10,-6 Q0,-9 10,-6 Q8,2 0,2 Q-8,2 -10,-6 Z', '#4a0f0c', 1.8);
      shape(g, 'M-7,-6.4 L7,-6.4 L6,-3 L-6,-3 Z', '#fff7e0', 1);
    }
    g.restore();
  }
  g.save();
  g.globalAlpha = 0.75;
  shape(g, 'M-17,-46 Q-9,-57 3,-57 Q-8,-51 -13,-41 Z', '#fff', 0);
  g.restore();
  // 戒箍
  shape(g, 'M-28,-36 Q0,-49 28,-36 L27,-43 Q0,-56 -27,-43 Z', gilt(g, -54, -38), 2);
  const t = turn > 0 ? 6 : 0;
  shape(g, `M${t - 6},-46 Q${t},-60 ${t + 6},-46 Q${t},-41 ${t - 6},-46 Z`, '#b8281a', 1.8);
  for (const s of [-1, 1]) for (const k of [0, 1]) dot(g, s * (15 + k * 7), -44 + k * 3.4, 1.5, GOLD[0]);
  // 兩邊的亂髮
  for (const s of turn > 0 ? [-1] : [-1, 1]) shape(g, `M${s * 25},-38 q${s * 12},2 ${s * 10},12 q${s * 3},8 ${s * -3},14 q${s * 2},7 ${s * -5},9 q${s * 1},-10 ${s * -4},-14 Z`, '#2a1a14', 1.8);
};

/** 白眉仙：眉毛比鬍子還長 */
const palm: Head = (g, turn, mood) => {
  if (turn < 0) nape(g, '#cfd3d6', '#ffffff');
  else {
    wood(g, '#efb99b', 'rgba(150,60,40,.4)', turn);
    features(g, turn, () => {
      cheeks(g, 'rgba(220,70,50,.6)', -20, 9);
      line(g, 'M-7,-48 Q0,-45 7,-48', '#b5714f', 1.6);
      line(g, 'M-6,-43 Q0,-40 6,-43', '#b5714f', 1.6);
      eye(g, -9, -27, -1, { mood, w: 6, h: 3.6, tilt: -0.1, look: turn * 1.6 });
      eye(g, 9, -27, 1, { mood, w: 6, h: 3.6, tilt: -0.1, look: turn * 1.6 });
      nose(g, '#a45b40', -17);
    });
    gloss(g, turn);
    const x = turn * 6;
    const white = linear(g, 0, -14, 0, 44, '#ffffff', '#eef2f4', '#b9c4ca');
    shape(g, `M${-19 + x},-16 Q${-9 + x},-14 ${x},-16 Q${9 + x},-14 ${19 + x},-16 C${23 + x},6 ${14 + x},26 ${3 + x},45 Q${x},38 ${-4 + x},41 C${-16 + x},24 ${-23 + x},6 ${-19 + x},-16 Z`, white, 2);
    for (const k of [-9, -3, 4, 10]) line(g, `M${k + x},-9 Q${k * 1.1 + x},12 ${k * 0.5 + x},31`, '#aab6bd', 1.1);
    if (mood === 'shock') dot(g, x, -8, 4, '#7d2a18', 1.5, INK, 5);
    // 垂到胸口的長眉
    for (const s of [-1, 1]) shape(g, `M${s * 4 + x},-33 Q${s * 13 + x},-42 ${s * 20 + x * 0.8},-34 C${s * 27 + x * 0.6},-24 ${s * 25 + x * 0.6},-6 ${s * 23 + x * 0.6},6 C${s * 20 + x * 0.6},-8 ${s * 19 + x * 0.7},-22 ${s * 14 + x},-30 Q${s * 9 + x},-34 ${s * 4 + x},-33 Z`, '#ffffff', 1.7);
  }
  // 道冠
  const t = turn > 0 ? 3 : 0;
  shape(g, 'M-24,-42 C-24,-54 -14,-60 0,-60 C14,-60 24,-54 24,-42 Q0,-52 -24,-42 Z', linear(g, 0, -60, 0, -42, '#8fa0ad', '#e8edf0'), 2);
  shape(g, `M${-15 + t},-52 L${-19 + t},-78 Q${-9 + t},-74 ${-7 + t},-84 Q${t},-78 ${7 + t},-84 Q${9 + t},-74 ${19 + t},-78 L${15 + t},-52 Q${t},-58 ${-15 + t},-52 Z`, linear(g, 0, -84, 0, -52, '#4f6fc4', '#27398a', '#141d52'), 2.3);
  shape(g, `M${-15 + t},-54 Q${t},-61 ${15 + t},-54 L${16 + t},-60 Q${t},-67 ${-16 + t},-60 Z`, gilt(g, -66, -54), 1.5);
  dot(g, t, -70, 4.2, radial(g, t - 1, -72, 6, '#eafff4', '#2fae8a'), 1.6);
  line(g, `M${-25 + t},-62 L${25 + t},-66`, INK, 4.4);
  line(g, `M${-25 + t},-62 L${25 + t},-66`, GOLD[2], 2.2);
};

/** 雙斧鬼：青面、獠牙、沖天紅髮 */
const spin: Head = (g, turn, mood) => {
  const hair = linear(g, 0, -92, 0, -20, '#ffb13d', '#ee5a1c', '#8c1d0c');
  shape(g, 'M-26,-26 C-40,-34 -38,-50 -33,-56 C-34,-66 -27,-76 -20,-78 C-18,-86 -8,-92 -3,-96 C-2,-90 6,-90 9,-94 C12,-86 22,-84 23,-75 C32,-72 35,-62 33,-55 C40,-48 39,-33 26,-26 Z', hair, 2.4);
  for (const [a, b] of [[-26, -60], [-14, -76], [0, -84], [14, -76], [26, -60]]) line(g, `M${a * 0.6},-46 Q${a * 0.8},${(b - 46) / 2} ${a},${b}`, '#ffd88a', 1.5);
  if (turn < 0) {
    shape(g, 'M-24,-46 C-28,-20 -18,-2 0,0 C18,-2 28,-20 24,-46 Z', hair, 2.2);
    return;
  }
  wood(g, '#3fae9e', 'rgba(6,60,70,.6)', turn);
  features(g, turn, () => {
    for (const s of [-1, 1]) {
      dot(g, s * 11, -27, 10, '#0d3f43', 0, INK, 9);
      line(g, `M${s * 20},-43 Q${s * 11},-41 ${s * 3},-32`, '#f4c13f', 4.4);
      line(g, `M${s * 20},-43 Q${s * 11},-41 ${s * 3},-32`, INK, 1);
    }
    eye(g, -10, -26, -1, { mood, w: 7, h: 6, tilt: 0.3, iris: '#c2170b', look: turn * 1.6 });
    eye(g, 10, -26, 1, { mood, w: 7, h: 6, tilt: 0.3, iris: '#c2170b', look: turn * 1.6 });
    shape(g, 'M-6,-15 Q0,-24 6,-15 Q0,-11 -6,-15 Z', '#2a857a', 1.6);
    shape(g, 'M-14,-10 Q0,-14 14,-10 Q11,-1 0,-1 Q-11,-1 -14,-10 Z', '#4a0f0c', 1.8);
    for (const s of [-1, 1]) shape(g, `M${s * 11},-9.5 L${s * 9},-20 L${s * 5.5},-10.5 Z`, '#fff8e0', 1.4);
    shape(g, 'M-4,-11.4 L4,-11.4 L3,-7 L-3,-7 Z', '#fff8e0', 1);
  });
  gloss(g, turn);
  // 兩根小角
  for (const s of [-1, 1]) shape(g, `M${s * 8 + turn * 4},-49 Q${s * 13 + turn * 4},-60 ${s * 21 + turn * 3},-61 Q${s * 21 + turn * 3},-51 ${s * 16 + turn * 4},-46 Z`, linear(g, 0, -61, 0, -46, '#fff3cf', '#c98a25'), 1.9);
};

/** 鞭炮童子：兩個包包頭，笑得出來是因為不知道等一下會怎樣 */
const bomb: Head = (g, turn, mood) => {
  for (const s of [-1, 1]) {
    dot(g, s * 19, -50, 10.5, radial(g, s * 19 - 3, -54, 14, '#5b4148', '#1d1216'), 2.2);
    line(g, `M${s * 19 - 6},-54 q6,-5 12,0`, '#8a6a72', 1.4);
    pompom(g, s * 15, -43, 4.4, '#d62a16', '#ffb08a');
  }
  if (turn < 0) {
    nape(g, '#1d1216', '#5b4148');
    return;
  }
  wood(g, '#ffe4d0', 'rgba(230,110,80,.35)', turn);
  features(g, turn, () => {
    cheeks(g, 'rgba(240,60,50,.95)', -14, 8.5);
    shape(g, 'M-26,-60 L26,-60 L26,-44 Q16,-40 11,-46 Q6,-37 0,-44 Q-6,-37 -11,-46 Q-16,-40 -26,-44 Z', '#1d1216', 0);
    const up = mood === 'shock' ? -3 : 0;
    line(g, `M-14,${-36 + up} q4,-3 8,0`, INK, 2.2);
    line(g, `M14,${-36 + up} q-4,-3 -8,0`, INK, 2.2);
    if (mood === 'calm') {
      // 瞇瞇眼
      line(g, 'M-15,-25 Q-9.5,-32 -4,-25', INK, 2.8);
      line(g, 'M15,-25 Q9.5,-32 4,-25', INK, 2.8);
    } else {
      eye(g, -9.5, -26, -1, { mood, w: 6, h: 6, tilt: 0 });
      eye(g, 9.5, -26, 1, { mood, w: 6, h: 6, tilt: 0 });
    }
    dot(g, 0, -40, 2.4, '#e0301c');
    line(g, 'M-2,-18 q2,2 4,0', '#d08468', 1.6);
    if (mood === 'shock') dot(g, 0, -9, 4, '#4a0f0c', 1.6, INK, 5);
    else shape(g, 'M-7,-13 Q0,-10 7,-13 Q5,-4 0,-4 Q-5,-4 -7,-13 Z', '#a5180f', 1.5);
  });
  gloss(g, turn);
};

export const HEADS: Record<Role, Head> = { hero, blade, spear, dart, ram, palm, spin, bomb };
