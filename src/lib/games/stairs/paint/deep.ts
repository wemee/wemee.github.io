/** 地下七樓到十八樓：一層一個念頭，一眼就要看懂 */
import { ABOVE, garbageTruck, laundry } from './above';
import { HAND, INK, type Pen, alpha, mix, noise } from './pen';
import * as is from './props';
import { handrail, storeyNumber } from './shaft';
import type { StoreyArt } from './types';

const PAPER = { size: 13, ink: '#b3271a' };
const X = -700;
const W = 1800;

function fish(p: Pen, x: number, y: number, s: number, c: string, dir: number) {
  p.at(x, y, () => {
    p.path('M-14 0Q-4 -10 10 -3Q14 -1 16 0Q14 2 10 4Q-4 10 -14 0Z', c).poly(c, -12, 0, -21, -7, -18, 0, -21, 7).disc(9, -1.4, 1.4, INK).path('M-2 -5Q1 0 -2 5', null, 'rgba(255,255,255,.55)', 1.6);
  }, { scale: s, flip: dir < 0 });
}

const metro: StoreyArt = {
  outside: 'none',
  wide(p) {
    p.box(X, 0, W, 252, '#d9e2e4').box(X, 0, W, 30, '#4a5a68').box(X, 30, W, 9, '#1f7fbf');
    for (let i = 0; i < 24; i++) p.box(X + i * 76, 39, 1.5, 160, '#c2cdd1');
    p.box(X, 196, W, 56, '#8d99a1').box(X, 196, W, 5, '#ffc61a').box(X, 206, W, 2.4, '#f3f6f6');
    // 車開過去的隧道
    p.box(X, 66, W, 130, '#28303a');
    storeyNumber(p, '#ffffff');
  },
  live(p, t) {
    // 列車一直開過去，永遠不停
    const run = (t * 520) % 236;
    p.clip(X, 66, W, 130, () => {
      for (let i = -1; i < 9; i++) {
        const x = X + i * 236 + run;
        p.box(x, 74, 230, 116, '#eef2f3', 7).box(x, 150, 230, 10, '#1f7fbf').box(x, 164, 230, 3, '#e2321f');
        for (let k = 0; k < 4; k++) p.box(x + 14 + k * 54, 88, 40, 44, '#ffe9b0', 4).disc(x + 28 + k * 54, 116, 7, k % 2 ? '#6d5a4d' : INK).box(x + 20 + k * 54, 122, 16, 10, ['#d8573c', '#4f8a6b', '#8f5fa8', '#4f86a8'][k], 3);
      }
      for (let i = 0; i < 14; i++) p.box(X + ((i * 137 + t * 900) % W), 70 + noise(i) * 120, 90, 1.6, 'rgba(255,255,255,.5)');
    });
    p.box(0, 66, 400, 130, 'rgba(222,232,234,.42)');
    // 等車的人
    for (const [i, c] of ['#d8573c', '#4f8a6b', '#8f5fa8'].entries()) is.person(p, -248 + i * 74, 226, { top: c, h: 92, flip: i === 1, hair: i === 2 ? '#d9d3cc' : INK });
    is.person(p, 474, 226, { top: '#ffc61a', h: 92, bun: true });
    is.person(p, 526, 226, { top: '#4f86a8', h: 60 });
    is.bag(p, 590, 226, '#ff9db5', 1.1);
    handrail(p, '#e2321f');
    p.box(140, 4, 152, 22, INK, 3).text('往 B18　末班車剛走', 216, 15.5, 13, '#ffc61a');
    is.notice(p, 306, 150, ['車廂內', '請勿倒垃圾 ↓'], PAPER);
  },
};

const pool: StoreyArt = {
  outside: 'none',
  wide(p) {
    is.tiles(p, X, 0, W, 66, '#dff0ee', 14, '#b9dcd9');
    p.box(X, 56, W, 10, '#4fa8c8').box(X, 66, W, 186, p.fade(66, 252, '#6fd3e2', '#2f9fc4', '#1f7fb0'));
    const { g } = p;
    g.save();
    g.globalAlpha = 0.3;
    for (let i = 0; i < 130; i++) p.line('#e6fbff', 1.6, X + i * 14 - 40, 66, X + i * 14 + noise(i) * 26 - 40, 252);
    g.restore();
    for (let i = 0; i < 46; i++) p.disc(X + i * 40, 72, 9, i % 2 ? '#e2321f' : '#ffffff', 5);
    storeyNumber(p, '#1f7fb0');
  },
  left(p) {
    p.at(80, 74, () => {
      p.ring(0, 0, 24, '#ff6a8a', 13, 10).line('#f3bd90', 9, -6, 6, -10, 40, -4, 62).line('#f3bd90', 9, 8, 6, 14, 38, 24, 56).box(-13, 2, 28, 18, '#ffc61a', 5).disc(2, -24, 11, '#f3bd90').path('M-10 -26Q-8 -40 4 -38Q15 -36 13 -26Q4 -31 -10 -26Z', INK);
    });
    is.person(p, 222, 56, { pose: 'wave', top: '#f3bd90', bottom: '#e2321f', h: 52 });
    p.at(214, 156, () => p.line('#f3bd90', 9, 30, 0, 62, -8).line('#f3bd90', 8, 30, 4, 58, 12).box(-6, -8, 38, 17, '#4f5fd0', 8).disc(-18, -2, 11, '#f3bd90').path('M-28 -6Q-22 -18 -10 -10L-12 -2Z', '#ffc61a').line('#f3bd90', 7, -4, 0, -40, 8), { angle: 0.12 });
  },
  right(p) {
    p.box(210, 40, 8, 26, '#8f9a95').box(248, 40, 8, 26, '#8f9a95').box(194, 34, 78, 14, '#e2321f', 2).text('救生員', 233, 41.5, 10, '#ffffff');
    is.person(p, 230, 36, { pose: 'sit', top: '#ffc61a', bottom: '#e2321f', h: 44 });
    p.at(96, 140, () => p.line('#f3bd90', 9, -20, 0, -50, 12).line('#f3bd90', 8, -20, 4, -46, 24).box(-26, -8, 40, 17, '#d6455f', 8).disc(26, -4, 11, '#f3bd90').line('#f3bd90', 7, 12, 0, 48, -18).path('M16 -8Q24 -20 36 -10L34 -4Z', INK), { angle: -0.24 });
    p.ring(170, 72, 20, '#ffc61a', 11, 8);
  },
  live(p, t) {
    p.box(0, 66, 400, 186, 'rgba(120,214,230,.35)');
    handrail(p, '#e2321f');
    for (let i = 0; i < 50; i++) {
      const u = (t * 0.22 + noise(i)) % 1;
      p.ring(X + noise(i + 9) * W, 252 - u * 180, 1.6 + noise(i) * 3, 'rgba(255,255,255,.65)', 1.2);
    }
    is.notice(p, 306, 150, ['水深請注意', '沒有底 ↓'], PAPER);
  },
};

const sea: StoreyArt = {
  outside: 'none',
  wide(p) {
    p.box(X, 0, W, 252, p.fade(0, 252, '#1f7fb0', '#155f92', '#0f4473'));
    for (let i = 0; i < 9; i++) p.poly('rgba(170,235,255,.07)', X + i * 220, 0, X + i * 220 + 60, 0, X + i * 220 - 60, 252, X + i * 220 - 170, 252);
    for (let i = 0; i < 40; i++) {
      const x = X + i * 47 + noise(i) * 20;
      if (x > -20 && x < 400) continue;
      const h = 34 + noise(i + 4) * 60;
      const c = ['#ff7a6a', '#ffb45a', '#d6609a', '#3fae9a'][i % 4];
      p.line(mix(c, '#0f4473', 0.3), 6, x, 252, x - 6, 252 - h * 0.6, x + 4, 252 - h).line(mix(c, '#0f4473', 0.3), 5, x - 4, 252 - h * 0.5, x - 18, 252 - h * 0.8).line(mix(c, '#0f4473', 0.3), 5, x - 4, 252 - h * 0.4, x + 16, 252 - h * 0.72);
    }
    storeyNumber(p, '#8fe3f0');
  },
  left(p) {
    p.at(150, 232, () => is.scooter(p, 0, 0, '#7f8f9a'), { angle: -0.22, scale: 1.25 });
    for (let i = 0; i < 14; i++) p.disc(112 + noise(i) * 84, 170 + noise(i + 5) * 56, 2.5 + noise(i) * 3, '#5a9a8a');
  },
  right(p) {
    p.at(150, 96, () => {
      p.path('M-54 6Q-50 -34 0 -36Q50 -34 56 4Q30 20 0 20Q-34 20 -54 6Z', '#3f7f5c').path('M-30 -4l14 -16h20l12 16l-14 14h-20ZM16 -20l20 6M-16 -20l-18 6M-18 10l-16 0M22 10l18 -2', null, '#8fc38a', 3);
      p.disc(70, 0, 14, '#8fc38a', 11).disc(75, -3, 1.8, INK).path('M40 12Q60 44 34 50Q26 30 26 16ZM-36 12Q-52 36 -34 42Q-24 28 -22 14Z', '#8fc38a');
    });
  },
  live(p, t) {
    p.box(0, 0, 400, 252, 'rgba(60,150,190,.30)');
    for (let i = 0; i < 26; i++) {
      const dir = i % 3 ? 1 : -1;
      const x = X + ((((noise(i) * W + t * (30 + noise(i + 2) * 40) * dir) % W) + W) % W);
      fish(p, x, 26 + noise(i + 30) * 196 + Math.sin(t * 2 + i) * 4, 0.8 + noise(i + 8) * 0.9, ['#ffc61a', '#ff7a52', '#8fe3f0', '#ff9db5'][i % 4], dir);
    }
    handrail(p, '#ff6a52');
    is.notice(p, 306, 150, ['海是大家的', '垃圾請帶走 ↓'], PAPER);
  },
};

const abyss: StoreyArt = {
  outside: 'none',
  wide(p) {
    p.box(X, 0, W, 252, p.fade(0, 252, '#0f4473', '#0a2850', '#071a38'));
    for (let i = 0; i < 130; i++) p.disc(X + noise(i) * W, noise(i + 60) * 252, 0.8 + noise(i + 3) * 1.4, 'rgba(160,230,255,.5)');
    storeyNumber(p, '#5fb8d8', '再下去沒有訊號');
  },
  // 燈籠魚，近看
  left(p) {
    p.path('M20 130Q34 52 128 50Q214 48 250 116Q286 96 296 70Q300 130 292 180Q272 158 250 146Q214 214 120 212Q42 210 20 130Z', '#1f3a66').path('M30 140Q70 148 110 138Q92 190 60 188Q34 176 30 140Z', '#071a38');
    for (let i = 0; i < 7; i++) p.poly('#e6fbff', 32 + i * 11, 140 + (i % 2), 40 + i * 11, 141, 37 + i * 11, 156 + noise(i) * 9).poly('#e6fbff', 42 + i * 8, 186, 49 + i * 8, 186, 45 + i * 8, 172);
    p.disc(92, 98, 15, '#e6fbff').disc(88, 99, 7, INK).path('M100 52Q90 6 34 20', null, '#1f3a66', 5);
    for (let i = 0; i < 5; i++) p.path(`M${150 + i * 18} ${90 + i * 6}q8 24 0 54`, null, '#2f5488', 3);
  },
  // 鯨魚的眼睛，整間房間都裝不下牠
  right(p) {
    p.path('M0 30Q130 -20 420 20V230Q200 270 0 210Q-26 120 0 30Z', '#2a4a78').path('M0 158Q120 176 420 150V230Q200 270 0 210Z', '#7f9fc0');
    for (let i = 0; i < 7; i++) p.path(`M4 ${168 + i * 8}Q150 ${188 + i * 8} 420 ${160 + i * 9}`, null, '#5f82a8', 2);
    p.disc(108, 116, 30, '#1c355c', 24).disc(108, 117, 21, '#e9f3ef', 17);
  },
  live(p, t, _near, look) {
    // 鯨魚看著你
    const dx = Math.max(-9, Math.min(9, (look.x - 522) / 60));
    const dy = Math.max(-6, Math.min(6, (look.y - 116) / 30));
    p.disc(522 + dx, 117 + dy, 11, INK).disc(525 + dx, 112 + dy, 3.4, '#ffffff');
    const g = 0.6 + 0.3 * Math.sin(t * 3);
    p.disc(-282, 20, 9, '#d9ffe6').glow(-282, 20, 95, `rgba(130,255,210,${g})`);
    for (let i = 0; i < 6; i++) {
      const y = 200 - ((t * 9 + i * 60) % 230);
      const x = 40 + i * 64 + Math.sin(t + i) * 10;
      p.at(x, y, () => {
        p.path('M-15 0Q-14 -20 0 -20Q14 -20 15 0Q8 -4 4 0Q0 -4 -4 0Q-8 -4 -15 0Z', 'rgba(255,160,220,.34)');
        for (let k = -2; k < 3; k++) p.path(`M${k * 5} 0Q${k * 5 + Math.sin(t * 2 + k) * 5} 14 ${k * 5} 30`, null, 'rgba(255,190,235,.28)', 1.6);
      });
    }
    handrail(p, '#e2503a');
    is.notice(p, 306, 150, ['太深了', '光也不想下來 ↓'], PAPER);
  },
};

const fossil: StoreyArt = {
  outside: 'none',
  wide(p) {
    const strata = ['#7a4a3a', '#a8643f', '#c98a4f', '#8f5540', '#b87a4a', '#6a3f38'];
    for (let k = 0; k < 6; k++) {
      const pts = [X, k * 42];
      for (let i = 0; i <= 45; i++) pts.push(X + i * 40, k * 42 + (k ? Math.sin(i * 0.6 + k * 2) * 6 + noise(i + k * 50) * 6 : 0));
      p.poly(strata[k], ...pts, X + W, 252, X, 252);
    }
    for (let i = 0; i < 160; i++) p.disc(X + noise(i) * W, noise(i + 70) * 252, 1.5 + noise(i + 2) * 4, i % 2 ? 'rgba(60,30,30,.28)' : 'rgba(255,225,170,.25)', 1.5 + noise(i) * 2);
    // 恐龍骨頭從左邊房間一路躺到右邊
    const bone = '#fbeed0';
    const spine = (u: number) => [-260 + u * 900, 118 + Math.sin(u * 5.2) * 30 - u * 12];
    for (let i = 0; i < 42; i++) {
      const [x, y] = spine(i / 41);
      const s = Math.sin((i / 41) * Math.PI);
      p.disc(x, y, 5 + s * 5, bone, 5 + s * 4).box(x - 2, y - 12 - s * 10, 4, 10 + s * 8, bone, 2);
      if (i > 12 && i < 27) p.path(`M${x} ${y}Q${x + 18} ${y + 40} ${x - 4} ${y + 74}`, null, bone, 5);
    }
    for (const [x, y] of [[-20, 130], [330, 118]]) p.line(bone, 10, x, y, x + 20, y + 48, x - 6, y + 92).disc(x + 20, y + 48, 8, bone).line(bone, 5, x - 6, y + 92, x + 16, y + 98).line(bone, 5, x - 6, y + 92, x + 6, y + 102);
    storeyNumber(p, '#fbeed0');
    handrail(p, '#e2321f');
    is.notice(p, 306, 150, ['考古中', '請繞路往下 ↓'], PAPER);
  },
  left(p) {
    p.at(58, 104, () => p.path('M-52 6Q-40 -34 10 -36Q48 -36 56 -8L48 10Q10 4 -14 18Q-46 26 -52 6Z', '#fbeed0').disc(14, -14, 9, '#6a3f38').path('M-44 20Q-10 26 40 16L44 26Q0 44 -40 34Z', '#fbeed0').disc(-38, -6, 4, '#6a3f38'));
    for (let i = 0; i < 8; i++) p.poly('#ffffff', 14 + i * 9, 118, 20 + i * 9, 118, 17 + i * 9, 128);
  },
  right(p) {
    is.person(p, 236, 236, { pose: 'work', flip: true, top: '#e8b53c', bottom: '#6d5a4d', h: 84 });
    p.disc(236, 160, 15, '#ffc61a', 9, Math.PI, Math.PI * 2).box(218, 159, 36, 4, '#ffc61a', 2).glow(196, 176, 90, 'rgba(255,220,140,.6)');
    is.bag(p, 176, 232, '#ff9db5', 1);
    p.text('出土：垃圾袋一只', 176, 246, 9, '#fbeed0');
  },
};

/** 5F 整層倒過來 */
const upside: StoreyArt = {
  outside: 'earth',
  shaft(p) {
    const { label } = p;
    p.label = '';
    p.g.save();
    p.g.translate(0, 252);
    p.g.scale(1, -1);
    ABOVE[1].shaft!(p);
    p.g.restore();
    p.label = label;
    storeyNumber(p, '#c8452f', '', 186);
    p.at(306, 118, () => is.notice(p, 0, 0, ['你拿反了', '請往上 ↓'], PAPER), { angle: Math.PI });
  },
  left(p) {
    p.g.translate(0, 240);
    p.g.scale(1, -1);
    ABOVE[1].left!(p);
  },
  right(p) {
    p.g.translate(0, 240);
    p.g.scale(1, -1);
    ABOVE[1].right!(p);
  },
};

const office: StoreyArt = {
  outside: 'none',
  wide(p) {
    p.box(X, 0, W, 252, '#c9d6d2').box(X, 0, W, 22, '#e6ecea');
    for (let i = 0; i < 26; i++) p.box(X + i * 70, 6, 52, 7, '#ffffff', 2).box(X + i * 70 - 9, 0, 1.4, 22, '#aebdb8');
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 18; i++) {
        const x = X + 20 + i * 100 + (r % 2) * 50;
        const y = 96 + r * 70;
        const inside = x > -60 && x < 400;
        p.at(x, y, () => {
          p.box(0, -34, 78, 40, '#8fa8a2', 2).box(0, 0, 78, 5, '#e8e2d2').box(8, 5, 4, 20, '#7a8f8a').box(66, 5, 4, 20, '#7a8f8a').box(30, -24, 28, 20, INK, 2).box(32, -22, 24, 16, noise(i + r * 9) > 0.8 ? '#ffe08a' : '#8fd3d1');
          p.disc(18, -14, 7, SKINS[(i + r) % 3]).path('M10 -14Q10 -24 18 -23Q27 -22 25 -14Q18 -18 10 -14Z', '#2a2033').box(9, -8, 18, 12, ['#ffffff', '#cfe0ee', '#f3dcd0'][i % 3], 4);
          if (noise(i * 3 + r) > 0.6) p.text('z', 28, -28, 12, '#4f6a64');
        }, { alpha: inside ? 0.36 : 1 });
      }
    }
    storeyNumber(p, '#4f6a64', '還沒下班');
    handrail(p, '#d2402c');
    is.notice(p, 306, 150, ['垃圾問題', '下次會議討論 ↓'], PAPER);
  },
};
const SKINS = ['#f3bd90', '#e8a878', '#f6cfa8'];

/** 每一座樓梯都通往下面，包括往上的那幾座 */
const maze: StoreyArt = {
  outside: 'none',
  wide(p) {
    p.box(X, 0, W, 252, '#f6b8a0');
    const run = (x: number, y: number, n: number, dir: 1 | -1, up: 1 | -1, c: string) => {
      const pts = [x, y];
      for (let i = 0; i < n; i++) pts.push(x + dir * 17 * (i + 1), y + up * 13 * i, x + dir * 17 * (i + 1), y + up * 13 * (i + 1));
      pts.push(x + dir * 17 * n, y + up * 13 * n + 40, x, y + 40);
      p.poly(mix(c, INK, 0.18), ...pts);
      for (let i = 0; i < n; i++) p.box(Math.min(x + dir * 17 * i, x + dir * 17 * (i + 1)), y + up * 13 * i, 17, 5, mix(c, '#ffffff', 0.4)).box(x + dir * 17 * (i + 1) - (dir > 0 ? 3 : 0), y + up * 13 * i, 3, 13, c);
    };
    const cs = ['#d6604f', '#5f8fb0', '#e8a84a', '#4f9a8a', '#b0608f'];
    for (let i = 0; i < 38; i++) {
      const x = X + ((i * 397) % W);
      if (x > -110 && x < 410) continue;
      run(x, 20 + ((i * 83) % 200), 6 + (i % 4), i % 2 ? 1 : -1, i % 3 ? 1 : -1, cs[i % 5]);
    }
    for (let i = 0; i < 9; i++) {
      const [x, y] = [X + 60 + i * 210, 40 + ((i * 71) % 170)];
      if (x > -60 && x < 420) continue;
      p.box(x, y, 34, 56, '#7d3d4f', 17).box(x + 4, y + 5, 26, 51, INK, 13);
    }
    p.at(0, 0, () => {
      run(20, 60, 9, 1, 1, '#d6604f');
      run(390, 40, 8, -1, 1, '#5f8fb0');
      run(120, 236, 8, 1, -1, '#4f9a8a');
    }, { alpha: 0.38 });
    storeyNumber(p, '#8f3a3f');
    handrail(p, '#c8321f');
    is.notice(p, 306, 150, ['每個方向', '都是往下 ↓'], PAPER);
  },
};

const space: StoreyArt = {
  outside: 'none',
  wide(p) {
    p.box(X, 0, W, 252, p.fade(0, 252, '#141030', '#0d0b22'));
    for (let i = 0; i < 340; i++) p.disc(X + noise(i) * W, noise(i + 400) * 252, 0.5 + noise(i + 2) ** 4 * 2, i % 5 ? '#ffffff' : '#ffd97a');
    storeyNumber(p, '#ffd97a');
  },
  left(p) {
    // 月球，有人在曬衣服
    p.disc(110, 250, 178, '#cfc9d6', 130).disc(60, 176, 16, '#b3acbd', 7).disc(150, 158, 22, '#b3acbd', 9).disc(196, 196, 14, '#b3acbd', 6).disc(98, 206, 18, '#b3acbd', 8);
    p.line('#8f8a9f', 3, 60, 146, 60, 76).line('#8f8a9f', 3, 196, 142, 196, 76);
    p.at(130, 128, () => p.box(-14, -36, 28, 30, '#ffffff', 9).box(-12, -10, 10, 20, '#ffffff', 4).box(3, -10, 10, 20, '#ffffff', 4).disc(0, -46, 15, '#ffffff').disc(3, -46, 10, '#e8913f', 9).box(-20, -34, 8, 24, '#d9d3e0', 3).line('#ffffff', 8, 10, -28, 24, -44).box(-6, -30, 12, 7, '#e2321f', 1));
  },
  right(p) {
    // 很遠的地球
    p.disc(196, 88, 52, '#3f8fd0').path('M160 62Q184 44 206 56Q198 78 176 80Q162 82 160 62ZM204 92Q232 84 240 104Q226 128 206 118ZM168 104Q184 98 190 116Q182 130 172 122Z', '#5fae6a').path('M148 78Q190 66 240 82M156 118Q200 112 236 124', null, 'rgba(255,255,255,.8)', 5).disc(214, 96, 52, 'rgba(13,11,34,.42)');
    p.at(76, 178, () => p.box(-16, -10, 32, 20, '#d9d3cc').box(-54, -8, 34, 16, '#4f6fd0').box(20, -8, 34, 16, '#4f6fd0').line('#d9d3cc', 3, 0, -10, 0, -24).disc(0, -27, 9, '#d9d3cc', 5).text('台', 0, 0, 12, '#e2321f'), { angle: -0.3 });
  },
  live(p, t) {
    laundry(p, -254, -118, 80, t * 0.3);
    // 太空垃圾
    for (let i = 0; i < 9; i++) {
      const x = 20 + ((noise(i) * 380 + t * (4 + i)) % 380);
      p.at(x, 40 + noise(i + 3) * 170, () => (i % 3 ? is.bag(p, 0, 9, ['#ff9db5', '#7cc4e8'][i % 2], 0.62) : p.box(-7, -3, 14, 6, '#ffffff', 3).line('#2f6fd0', 3, 0, -1, 4, -4)), { angle: t * 0.4 + i, alpha: 0.55 });
    }
    handrail(p, '#e2321f');
    is.notice(p, 306, 150, ['太空垃圾', '也是垃圾 ↓'], PAPER);
  },
};

/** 眼睛離中間多遠、多大：手機只看得到樓梯間，就擠進樓梯間裡 */
const eyes = (p: Pen) => (p.narrow ? { d: 112, r: 70 } : { d: 302, r: 99 });

const bigCat: StoreyArt = {
  outside: 'none',
  wide(p) {
    p.box(X, 0, W, 252, '#f0a24a');
    for (let i = 0; i < 380; i++) {
      const [x, y] = [X + noise(i) * W, noise(i + 90) * 252];
      p.line(i % 2 ? '#e08f38' : '#f8ba6a', 2.4, x, y, x + (x - 200) * 0.03, y + 14);
    }
    // 額頭的條紋
    for (const x of [150, 200, 250]) p.path(`M${x - 12} 0Q${x} 60 ${x} 74Q${x + 4} 40 ${x + 12} 0Z`, '#b8622a');
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.path(`M${200 + s * (560 + i * 16)} ${40 + i * 62}Q${200 + s * 490} ${54 + i * 58} ${200 + s * 418} ${70 + i * 52}Q${200 + s * 490} ${70 + i * 58} ${200 + s * (560 + i * 16)} ${66 + i * 62}Z`, '#b8622a');
    const { d, r } = eyes(p);
    for (const s of [-1, 1]) {
      const x = 200 + s * d;
      p.disc(x, 118, r * 1.07, '#7d3d1f', r * 0.9).disc(x, 118, r, '#d9e86a', r * 0.83).disc(x, 118, r, p.fade(38, 200, 'rgba(60,140,60,.55)', 'rgba(255,240,140,.1)'), r * 0.83);
    }
    p.path('M168 168Q200 150 232 168Q226 194 200 200Q174 194 168 168Z', '#f08a9a').line('#7d3d1f', 5, 200, 200, 200, 216).path('M200 216Q170 246 134 230M200 216Q230 246 266 230', null, '#7d3d1f', 5);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.path(`M${200 + s * 84} ${196 + i * 12}Q${200 + s * 260} ${190 + i * 20} ${200 + s * 420} ${214 + i * 26}`, null, '#fff6e6', 2.6);
    storeyNumber(p, '#7d3d1f');
  },
  live(p, t, _near, look) {
    const blink = t % 4.6 < 0.16;
    const { d, r } = eyes(p);
    for (const s of [-1, 1]) {
      const ex = 200 + s * d;
      const dx = Math.max(-0.46, Math.min(0.46, (look.x - ex) * 0.0016)) * r;
      const dy = Math.max(-0.34, Math.min(0.34, (look.y - 118) * 0.0024)) * r;
      if (blink) p.disc(ex, 118, r + 2, '#f0a24a', r * 0.86).path(`M${ex - r * 0.9} 122Q${ex} ${122 + r * 0.4} ${ex + r * 0.9} 122`, null, '#7d3d1f', 6);
      else p.disc(ex + dx, 118 + dy, r * 0.24, INK, r * 0.56).disc(ex + dx + r * 0.12, 118 - r * 0.24 + dy, r * 0.09, '#ffffff', r * 0.12);
    }
    // 扶手在牠眼裡是毛線
    handrail(p, '#e2321f', 7);
    p.disc(322, 78, 17, '#e2321f').path('M308 72Q322 60 336 74M306 80Q322 70 338 84M312 90Q324 78 334 92', null, '#ff8a7a', 2);
    is.notice(p, p.narrow ? 200 : 312, p.narrow ? 66 : 150, ['貓在看你', '別看牠 ↓'], PAPER);
  },
};

/** 還沒蓋的樓層：只有線 */
const blueprint: StoreyArt = {
  outside: 'none',
  wide(p) {
    p.box(X, 0, W, 252, '#2456a8');
    for (let i = 0; i < 151; i++) p.box(X + i * 12, 0, i % 5 ? 0.6 : 1.4, 252, 'rgba(255,255,255,.2)');
    for (let i = 0; i < 22; i++) p.box(X, i * 12, W, i % 5 ? 0.6 : 1.4, 'rgba(255,255,255,.2)');
    const w = '#e6f0ff';
    const { g } = p;
    const rect = (x: number, y: number, a: number, b: number) => p.line(w, 1.8, x, y, x + a, y, x + a, y + b, x, y + b, x, y);
    rect(-314, 6, 300, 234);
    rect(414, 6, 300, 234);
    rect(-286, 126, 84, 114);
    p.path('M-202 240A84 84 0 0 0 -286 156', null, w, 1.4);
    rect(-150, 176, 110, 40);
    rect(-142, 150, 94, 26);
    rect(446, 40, 90, 70);
    p.line(w, 1.4, 446, 40, 536, 110).line(w, 1.4, 536, 40, 446, 110);
    rect(576, 120, 96, 120);
    p.text('沙發？', -95, 196, 17, w, { font: HAND }).text('窗', 491, 128, 15, w, { font: HAND }).text('垃圾車？', 624, 176, 18, w, { font: HAND }).text('門', -244, 112, 15, w, { font: HAND });
    // 尺寸線
    p.line(w, 1.2, -314, 230, -14, 230).line(w, 1.2, -314, 224, -314, 236).line(w, 1.2, -14, 224, -14, 236).text('一個人住剛好', -120, 60, 15, w, { font: HAND });
    g.setLineDash([7, 6]);
    p.line(w, 1.6, 128, -12, 318, 114, 128, 240).line(w, 1.6, 0, 240, 128, 240).line(w, 1.6, 318, 114, 400, 114);
    g.setLineDash([]);
    storeyNumber(p, '#e6f0ff');
    p.box(140, 168, 120, 24, '#2456a8').text('此層尚未畫完', 200, 180, 18, w, { font: HAND });
    handrail(p, '#ff8a7a', 4, [10, 8]);
  },
  live(p, t) {
    // 一枝鉛筆還在畫
    const u = (t * 0.25) % 1;
    const x = 446 + u * 230;
    p.line('#e6f0ff', 2, 446, 218, x, 218 + Math.sin(u * 30) * 1.5);
    p.at(x, 218, () => p.poly('#ffc61a', 4, -8, 34, -52, 42, -46, 12, -2).poly('#f3bd90', 0, 0, 4, -8, 12, -2).poly('#e2321f', 34, -52, 38, -58, 46, -52, 42, -46));
  },
};

const hell: StoreyArt = {
  outside: 'none',
  wide(p) {
    p.box(X, 0, W, 252, p.fade(0, 252, '#4a0f1c', '#8f1d1a', '#d6401f'));
    for (let i = 0; i < 46; i++) {
      const x = X + i * 40;
      const h = 40 + noise(i) * 60;
      p.path(`M${x - 26} 252Q${x - 18} ${252 - h * 0.6} ${x} ${252 - h}Q${x + 2} ${252 - h * 0.5} ${x + 26} 252Z`, i % 2 ? '#ff8a2a' : '#ffb63d');
    }
    p.box(X, 236, W, 16, '#2a0f1c');
    p.box(X, 0, W, 12, '#2a0f1c').box(X, 12, W, 4, '#e8b53c');
    p.box(8, 1, 100, 37, 'rgba(60,10,22,.6)', 4);
    storeyNumber(p, '#ffd23f');
    handrail(p, '#ffd23f');
    p.box(142, 4, 196, 32, '#2f8a5c', 4).text('垃圾集中處　到了', 240, 20.5, 19, '#ffffff');
    p.g.strokeStyle = '#ffffff';
    p.g.lineWidth = 1.6;
    p.g.strokeRect(145, 7, 190, 26);
  },
  // 管委會：閻羅王在蓋章
  left(p) {
    for (const x of [16, 262]) p.box(x, 14, 22, 226, '#c8321f').box(x - 4, 14, 30, 12, '#e8b53c').box(x - 4, 226, 30, 14, '#5a1a1a');
    p.box(56, 14, 188, 27, '#2a0f1c', 3).text('十八樓管理委員會', 150, 28, 17, '#ffd23f');
    // 主委
    p.path('M96 170Q100 104 150 100Q200 104 204 170Z', '#5a2a8a').disc(150, 88, 24, '#c8452f', 25).path('M126 92Q128 126 150 132Q172 126 174 92Q162 108 150 106Q138 108 126 92Z', INK);
    p.box(120, 58, 60, 12, INK, 3).box(132, 44, 36, 18, INK, 4).box(108, 60, 84, 5, INK, 2).disc(150, 50, 4, '#ffd23f');
    p.line(INK, 4, 134, 80, 144, 84).line(INK, 4, 166, 80, 156, 84).disc(141, 89, 3, '#ffffff').disc(159, 89, 3, '#ffffff').disc(141, 89, 1.5, INK).disc(159, 89, 1.5, INK);
    p.box(52, 164, 196, 12, '#e8b53c').box(60, 176, 180, 64, '#a8241a').text('準', 150, 208, 40, '#ffd23f');
    p.box(68, 146, 40, 18, '#fbf6ea').box(72, 142, 40, 18, '#fffef6').line('#5a2a8a', 14, 184, 128, 212, 146).box(206, 136, 16, 26, '#d6321f', 2);
  },
  right(p) {
    for (const [i, c] of ['#4a5a68', '#7a4a3a'].entries()) {
      // 牛頭馬面也來倒垃圾
      is.person(p, 238 + i * 44, 236, { top: c, bottom: INK, h: 96, flip: true, skin: i ? '#8c5a3a' : '#5a4a50' });
      p.poly('#fbf6ea', 226 + i * 44, 146, 220 + i * 44, 126, 232 + i * 44, 140).poly('#fbf6ea', 246 + i * 44, 144, 252 + i * 44, 126, 240 + i * 44, 140);
      is.bag(p, 226 + i * 44, 238, i ? '#4a4358' : '#ff9db5', 0.9);
    }
  },
  live(p, t) {
    garbageTruck(p, 292, 238, 1.12, Math.floor(t * 3) % 2);
    for (let i = 0; i < 26; i++) {
      const u = (t * 0.35 + noise(i)) % 1;
      p.disc(X + noise(i + 3) * W, 240 - u * 220, 2.2 * (1 - u) + 0.6, `rgba(255,220,120,${1 - u})`);
    }
    for (const x of [440, 520, 600, 680]) is.lantern(p, x, 18 + Math.sin(t * 1.4 + x) * 2, 0.9, '倒');
  },
};

export const DEEP: StoreyArt[] = [metro, pool, sea, abyss, fossil, upside, office, maze, space, bigCat, blueprint, hell];
