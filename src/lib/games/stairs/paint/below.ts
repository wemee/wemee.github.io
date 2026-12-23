/** 地下一到六樓：前三層還說得過去 */
import { HAND, INK, type Pen, alpha, mix, noise } from './pen';
import * as is from './props';
import { door, handrail, stairwell, storeyNumber } from './shaft';
import type { StoreyArt } from './types';


/** 天花板的水管 */
function pipes(p: Pen, w: number, y: number, c = '#8f9a95') {
  p.box(0, y, w, 7, c).box(0, y, w, 2, mix(c, '#ffffff', 0.4)).box(0, y + 12, w, 4, '#c8452f');
  for (let i = 0; i < w / 90; i++) p.box(30 + i * 90, y - 4, 7, 24, mix(c, INK, 0.35));
}

function pillar(p: Pen, x: number, w: number, no: string) {
  p.box(x, 0, w, 240, p.side(x, x + w, '#cfc8bd', '#a79f9b'));
  p.clip(x, 176, w, 46, () => {
    p.box(x, 176, w, 46, '#ffc61a');
    for (let i = -2; i < 6; i++) p.poly(INK, x + i * 20, 222, x + i * 20 + 10, 222, x + i * 20 + 40, 176, x + i * 20 + 30, 176);
  });
  p.text(no, x + w / 2, 110, 19, '#c8452f');
}

const b1: StoreyArt = {
  outside: 'earth',
  note: { x: 262, y: 156, lines: ['垃圾集中處　請往下 ↓'], sign: true },
  shaft(p) {
    stairwell(p, 6, { wall: '#d3cdbf', band: '#b9b0a4' });
    storeyNumber(p, '#c8452f');
    p.box(0, 143, 400, 9, '#ffc61a');
    for (let i = 0; i < 24; i++) p.poly(INK, i * 18, 152, i * 18 + 8, 152, i * 18 + 14, 143, i * 18 + 6, 143);
    p.at(330, 20, () => pipes(p, 70, 0));
    door(p, 34, 240, { frame: '#6d7f86', screen: '#aebcc0' });
    p.box(38, 116, 58, 20, '#2f8a5c', 3).text('停車場', 67, 126, 13, '#ffffff');
  },
  left(p) {
    p.box(0, 0, 300, 240, '#b9b2a8').box(0, 190, 300, 50, '#8a838a');
    pipes(p, 300, 14);
    for (let i = 0; i < 4; i++) p.poly('#fbf5e6', 10 + i * 96, 240, 16 + i * 96, 240, 32 + i * 96, 192, 28 + i * 96, 192);
    is.car(p, 76, 226, '#c8452f');
    is.car(p, 226, 226, '#e8e2d2', true);
    pillar(p, 134, 34, 'A2');
    is.cat(p, 74, 175, '#f3ecd8', false, 0.85);
    is.tube(p, 76, 38, 80);
    is.tube(p, 226, 38, 80);
    is.light(p, 300, 240, 150, 50, 190, 'rgba(255,246,205,.5)', 'rgba(38,24,60,.66)');
  },
  // 機械車位
  right(p) {
    p.box(0, 0, 300, 240, '#a8a5a6').box(0, 222, 300, 18, '#6d6872');
    for (const x of [8, 146, 284]) p.box(x, 0, 9, 222, '#3f7f68').box(x, 0, 3, 222, '#6fae95');
    for (const y of [78, 150, 222]) p.box(8, y, 285, 7, '#5f7f8f').box(8, y, 285, 2, '#c5d5da');
    is.car(p, 82, 78, '#4f86a8');
    is.car(p, 220, 78, '#ffc61a', true);
    is.car(p, 220, 150, '#8f5fa8');
    // 套著車罩的那台
    p.path('M22 222Q18 184 50 180Q70 160 98 164Q122 168 124 186Q144 192 142 222Z', '#aebcd0').path('M50 180Q82 188 124 186M40 222Q46 200 44 186M110 222Q112 204 106 188', null, '#8496b3', 2);
    is.car(p, 220, 222, '#5a8f62', true);
    p.box(262, 100, 26, 40, INK, 3).box(266, 104, 18, 12, '#7fe08a', 1).disc(270, 126, 4, '#d6321f').disc(281, 126, 4, '#4fc36a');
    is.light(p, 300, 240, 110, 20, 210, 'rgba(255,246,205,.5)', 'rgba(38,24,60,.7)');
  },
};

const b2: StoreyArt = {
  outside: 'earth',
  note: { x: 296, y: 153, lines: ['子母車已滿', '請再往下 ↓'] },
  shaft(p) {
    stairwell(p, 7, { wall: '#cbc6b4', band: '#94a88c' });
    storeyNumber(p, '#2f7a4f');
    p.at(330, 20, () => pipes(p, 70, 0, '#7f9a8a'));
    // 回收分類桶
    for (const [i, [c, s]] of ([['#4f86a8', '瓶'], ['#e8b53c', '紙'], ['#c8452f', '罐']] as const).entries()) p.box(18 + i * 36, 178, 32, 62, c, 4).box(16 + i * 36, 172, 36, 9, mix(c, INK, 0.25), 3).text(s, 34 + i * 36, 210, 17, '#fffbe9');
    is.bag(p, 372, 240, '#ff9db5', 0.9);
  },
  // 回收山
  left(p) {
    p.box(0, 0, 300, 240, '#8fa58c').box(0, 222, 300, 18, '#5a6a5a');
    p.box(0, 0, 300, 46, '#7d947c');
    p.box(26, 16, 92, 26, '#2f7a4f', 3).text('資源回收', 72, 29, 16, '#ffffff');
    const colors = ['#6fb5d6', '#d9efe9', '#8fc34f', '#e8b53c', '#d6321f', '#fbf6ea', '#c99a62', '#b9c1c4'];
    for (let i = 0; i < 230; i++) {
      const u = noise(i);
      const x = 6 + u * 200;
      const peak = 120 * Math.exp(-(((x - 96) / 70) ** 2)) + 18;
      const y = 222 - noise(i * 3 + 1) * peak;
      const c = colors[i % colors.length];
      p.at(x, y, () => {
        if (i % 3 === 0) p.box(-3.5, -13, 7, 14, c, 3).box(-1.6, -17, 3.4, 5, mix(c, INK, 0.2));
        else if (i % 3 === 1) p.box(-5, -7, 10, 8, c, 1.5).box(-5, -5, 10, 2, mix(c, INK, 0.2));
        else p.poly(c, -7, 0, 6, -2, 8, -8, -5, -7);
      }, { angle: (noise(i + 7) - 0.5) * 2.4 });
    }
    for (let i = 0; i < 9; i++) p.box(214, 214 - i * 9, 44, 8, i % 2 ? '#e6dfcd' : '#d6cdb8').line('#c8452f', 1.2, 236, 214 - i * 9, 236, 222 - i * 9);
    is.person(p, 270, 226, { pose: 'work', flip: true, top: '#e8b53c', bottom: '#3f5a4a', h: 88, bun: true });
    is.light(p, 300, 240, 160, 40, 200, 'rgba(240,255,215,.5)');
  },
  // 子母車滿了
  right(p) {
    p.box(0, 0, 300, 240, '#7f9384').box(0, 222, 300, 18, '#4f5a55');
    for (let y = 0; y < 8; y++) for (let x = 0; x < 11; x++) p.box(x * 30 + (y % 2) * 15 - 15, y * 28, 28, 26, mix('#7f9384', y % 3 ? '#6f8576' : '#8da292', noise(x + y * 11)));
    const pile = (x: number) => {
      for (let i = 0; i < 17; i++) is.bag(p, x + 14 + noise(i + x) * 96, 146 - noise(i * 5 + x) * 44 * (1 - Math.abs(noise(i + x) - 0.5)), ['#ff9db5', '#7cc4e8', '#fbf6ea', '#4a4358', '#ffd27a'][i % 5], 0.86);
      p.path(`M${x} 138H${x + 124}L${x + 116} 214H${x + 8}Z`, '#2f8a5c').box(x - 4, 134, 132, 9, '#3fa873', 2).box(x + 10, 154, 104, 5, '#26704b').box(x + 10, 170, 104, 5, '#26704b');
      p.text('滿', x + 62, 190, 26, '#fffbe9').disc(x + 22, 217, 7, INK).disc(x + 102, 217, 7, INK);
    };
    pile(14);
    pile(160);
    is.cat(p, 70, 96, '#e0913f');
    is.cat(p, 246, 100, '#3a3448', true);
    is.bag(p, 150, 224, '#ff9db5');
    is.bulb(p, 150, 0, 26);
    is.light(p, 300, 240, 150, 50, 180, 'rgba(255,240,190,.5)', 'rgba(20,30,50,.7)');
  },
};

const b3: StoreyArt = {
  outside: 'earth',
  note: { x: 296, y: 153, lines: ['星期三不收', '請往下 ↓'] },
  shaft(p) {
    stairwell(p, 8, { wall: '#bdb6b4', band: '#8b8492' });
    storeyNumber(p, '#ffe08a');
    p.at(330, 20, () => pipes(p, 70, 0));
    door(p, 34, 240, { frame: '#5a6472', screen: '#6d7886' });
    p.ring(67, 176, 14, '#c5ccd4', 4).line('#c5ccd4', 3, 53, 176, 81, 176).line('#c5ccd4', 3, 67, 162, 67, 190);
    p.box(30, 108, 74, 19, '#ffc61a', 2).text('防空避難室', 67, 118, 12, INK);
  },
  // 防空避難室：現在是雜物間加桌球室
  left(p) {
    p.box(0, 0, 300, 240, '#8f8a96').path('M0 60Q150 -40 300 60V0H0Z', '#6a6474').box(0, 222, 300, 18, '#5a5464');
    for (let i = 0; i < 6; i++) p.box(0, 60 + i * 27, 300, 1.4, '#7b7584');
    p.box(12, 88, 74, 6, '#5a6472').box(12, 128, 74, 6, '#5a6472').box(12, 168, 74, 6, '#5a6472').box(12, 88, 5, 134, '#4a5260').box(82, 88, 5, 134, '#4a5260');
    for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) p.box(19 + i * 13, 74 + r * 40, 11, 14, ['#c8452f', '#e8b53c', '#4f8a56'][(i + r) % 3], 1).box(19 + i * 13, 79 + r * 40, 11, 4, '#fbf6ea');
    is.carton(p, 18, 222, 60, 34, '#a98350');
    p.box(122, 168, 150, 8, '#2f7a6a').box(122, 168, 150, 2.5, '#ffffff').box(134, 176, 6, 46, '#4a4358').box(254, 176, 6, 46, '#4a4358').box(195, 152, 3, 18, '#fbf6ea').disc(216, 128, 3.4, '#ffffff');
    is.person(p, 112, 226, { pose: 'work', top: '#6fb5d6', h: 90 });
    is.person(p, 284, 226, { pose: 'work', top: '#c8452f', h: 90, flip: true, hair: '#d9d3cc' });
    is.lampshade(p, 197, 24, 34, '#e8b53c');
    is.light(p, 300, 240, 196, 90, 150, 'rgba(255,220,150,.6)', 'rgba(28,16,52,.78)');
  },
  // 地下卡拉 OK
  right(p) {
    p.box(0, 0, 300, 240, '#5a2a6a').box(0, 222, 300, 18, '#33184a');
    for (let i = 0; i < 9; i++) p.path(`M${i * 36 - 6} 0Q${i * 36 + 16} 110 ${i * 36 - 2} 222H${i * 36 + 30}Q${i * 36 + 42} 110 ${i * 36 + 30} 0Z`, i % 2 ? '#7a2f6a' : '#6a2660');
    p.box(18, 56, 100, 70, INK, 4).box(23, 61, 90, 60, p.fade(61, 121, '#ff8fc0', '#7a5fe0'), 2);
    p.box(33, 104, 70, 3, 'rgba(255,255,255,.4)').text('愛你一萬樓', 68, 96, 13, '#ffffff').box(33, 104, 38, 3, '#ffe08a');
    p.box(158, 170, 130, 38, '#c8452f', 12).box(150, 184, 22, 40, '#d9573f', 8).box(276, 184, 22, 40, '#d9573f', 8).box(170, 196, 108, 22, '#e06a50', 5);
    is.person(p, 202, 216, { pose: 'sit', top: '#4fc3b5', bottom: INK, h: 86, bun: true });
    is.person(p, 252, 216, { pose: 'sit', top: '#ffc61a', bottom: INK, h: 86, flip: true });
    p.box(110, 214, 50, 10, '#8f5fa8', 4);
    is.person(p, 132, 216, { pose: 'sing', top: '#ffffff', bottom: '#d6321f', h: 100, hair: INK });
    p.line(INK, 1.4, 150, 0, 150, 26).disc(150, 40, 15, '#cfd6ea');
    for (let i = 0; i < 24; i++) p.box(137 + (i % 6) * 4.6, 29 + Math.floor(i / 6) * 6, 3.6, 4.6, noise(i) > 0.5 ? '#ffffff' : '#9fa8d0');
    is.light(p, 300, 240, 150, 100, 200, 'rgba(255,120,200,.5)', 'rgba(24,8,56,.7)');
  },
  live(p, t) {
    // 霓虹球的光點
    p.clip(414, 0, 300, 240, () => {
      for (let i = 0; i < 22; i++) {
        const a = t * 0.5 + i * 0.9;
        p.disc(564 + Math.cos(a) * (60 + (i % 5) * 26), 120 + Math.sin(a * 1.3 + i) * 96, 5, alpha(['#ffe08a', '#7fe0d8', '#ff8fc0'][i % 3], 0.4), 3.4);
      }
    });
  },
};

const b4: StoreyArt = {
  outside: 'earth',
  note: { x: 318, y: 153, lines: ['本大樓沒有四樓', '請往下 ↓'] },
  shaft(p) {
    stairwell(p, 9, { wall: '#c9d2c2', band: '#5f8f7e' });
    storeyNumber(p, '#5f8f7e');
    // 台灣很多大樓沒有四樓。深夜版叫 B28，沒有 4 可以劃掉
    if (p.label) {
      p.line('#d6321f', 5, 9, 10, 70, 33).line('#d6321f', 5, 11, 35, 68, 9);
      p.text('B3 之 1', 82, 23, 21, '#c42a18', { font: HAND, align: 'left' });
    }
    door(p, 34, 240, { no: '4' });
    is.tube(p, 360, 10, 60);
  },
  left(p) {
    corridor(p);
  },
  right(p) {
    corridor(p);
  },
};

/** 一模一樣的門，一直到看不見 */
function corridor(p: Pen) {
  p.box(0, 0, 300, 240, '#1d2a2e');
  const [cx, cy] = [150, 112];
  for (let i = 0; i < 9; i++) {
    const s = 0.76 ** i;
    const [x, y, w, h] = [cx - 150 * s, cy - 112 * s, 300 * s, 240 * s];
    const c = mix('#c9d2c2', '#24343a', Math.min(i / 9, 1));
    p.box(x, y, w, h, c).poly(mix('#6d7f7a', '#1d2a2e', i / 9), x, y + h, x + w, y + h, x + w * 0.88, y + h * 0.88, x + w * 0.12, y + h * 0.88);
    for (const side of [0, 1]) {
      const dx = side ? x + w * 0.885 : x + w * 0.015;
      p.box(dx, y + h * 0.3, w * 0.1, h * 0.62, mix('#3f7f68', '#16242a', i / 9)).box(dx + w * 0.03, y + h * 0.37, w * 0.045, h * 0.05, '#e9efe6');
      p.text('4', dx + w * 0.052, y + h * 0.396, Math.max(11 * s, 2), INK);
    }
    p.box(cx - 40 * s, y + 5 * s, 80 * s, 6 * s, '#ffffff').box(x, y + h * 0.62, w * 0.015, 1, INK);
  }
  p.disc(cx, cy + 7, 5, '#e9efe6', 8).glow(cx, cy, 70, 'rgba(215,255,235,.5)');
  is.light(p, 300, 240, 150, 100, 210, 'rgba(215,255,225,.4)', 'rgba(8,16,40,.6)');
}

// ── 從這裡開始不合理 ──

/** who 站在攤子後面，goods 擺在檯面上 */
function stall(p: Pen, x: number, y: number, c: string, name: string, who: () => void, goods: () => void) {
  p.box(x + 4, y - 132, 132, 80, mix('#ffb45a', '#5a2f55', 0.45)).glow(x + 70, y - 100, 74, 'rgba(255,205,120,.75)');
  p.box(x + 4, y - 128, 5, 128, '#4a3550').box(x + 131, y - 128, 5, 128, '#4a3550');
  who();
  p.box(x + 6, y - 54, 128, 54, mix(c, INK, 0.2)).box(x + 2, y - 60, 136, 8, '#e8d6ac');
  goods();
  p.box(x + 14, y - 44, 112, 32, '#fff6d8', 2).text(name, x + 70, y - 28, 20, '#d6321f');
  for (let i = 0; i < 7; i++) p.path(`M${x - 6 + i * 21.7} ${y - 136}h21.7v18q-10.8 11 -21.7 0Z`, i % 2 ? '#fff6e6' : c);
  p.box(x - 8, y - 144, 156, 9, mix(c, INK, 0.12), 2);
}

const b5: StoreyArt = {
  outside: 'none',
  note: { x: 306, y: 153, lines: ['夜市垃圾', '請自行帶走 ↓'] },
  wide(p) {
    p.box(-700, 0, 1800, 252, p.fade(0, 252, '#241a4a', '#3d2459', '#5a2f55')).box(-700, 226, 1800, 26, '#2a1a3a');
    for (let i = 0; i < 90; i++) p.disc(-700 + noise(i) * 1800, 100 + noise(i + 5) * 90, 9 + noise(i) * 17, alpha(['#ff9a3d', '#ff5f86', '#ffd97a', '#7fe0d8'][i % 4], 0.09));
    // 人潮
    for (let i = 0; i < 46; i++) p.disc(-690 + i * 39 + noise(i) * 16, 184 + noise(i + 2) * 12, 11, '#33204c', 13).box(-704 + i * 39 + noise(i) * 16, 194 + noise(i + 2) * 12, 28, 60, '#33204c', 11);
    storeyNumber(p, '#ffd97a');
    handrail(p, alpha('#e2503a', 0.8));
    for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) p.rope('#6a4a7a', 1.4, -700 + i * 224, 6 + k * 12, -476 + i * 224, 6 + k * 12, 11);
    for (const x of [30, 118, 206, 294, 372]) is.lantern(p, x, 74 + noise(x) * 16, 0.8, '夜');
  },
  left(p) {
    stall(p, 8, 226, '#d6321f', '大腸包小腸', () => is.person(p, 82, 208, { pose: 'work', top: '#fbf6ea', h: 100 }), () => {
      p.box(18, 160, 60, 7, INK);
      for (let i = 0; i < 5; i++) p.box(21 + i * 11.4, 150, 9, 13, i % 3 ? '#a8382a' : '#e6cfa0', 4.5);
    });
    stall(p, 158, 226, '#2f8a7a', '現搖紅茶', () => is.person(p, 262, 208, { pose: 'wave', top: '#ffc61a', h: 98, bun: true, flip: true }), () => {
      for (let i = 0; i < 4; i++) p.box(172 + i * 19, 140, 14, 26, ['#8c4a2e', '#c98a3a', '#6f8f4f', '#d98a9c'][i], 3).box(171 + i * 19, 137, 16, 4, '#ffffff', 1);
    });
  },
  right(p) {
    stall(p, 6, 226, '#e08a1e', '射氣球', () => {
      for (let i = 0; i < 24; i++) p.disc(22 + (i % 8) * 14.6, 116 + Math.floor(i / 8) * 17, 6.6, ['#ff5f86', '#ffc61a', '#5fb0e8', '#8fc34f'][Math.floor(noise(i) * 4)], 7.4);
    }, () => p.line('#5b6470', 5, 40, 160, 66, 150).box(34, 156, 12, 8, '#8c5334', 2));
    stall(p, 158, 226, '#4f6fd0', '撈金魚', () => is.person(p, 222, 208, { pose: 'work', top: '#ff8fb0', h: 88 }), () => {
      p.box(166, 152, 124, 16, '#6fd0e8', 3);
      for (let i = 0; i < 9; i++) p.disc(174 + noise(i) * 104, 157 + noise(i + 3) * 7, 5, i % 3 ? '#ff6a3c' : '#fffbe9', 2.6);
    });
  },
  live(p, t) {
    // 燈泡串一閃一閃
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 62; i++) {
        const x = -640 + i * 28;
        if (x > 6 && x < 76) continue;
        const u = ((x + 700) % 224) / 224;
        const y = 6 + k * 12 + 4 * 22 * u * (1 - u);
        p.disc(x, y, 3, Math.sin(t * 4 + i * 1.9 + k) > -0.4 ? ['#ffe9a8', '#ff9a6a', '#8ff0e0'][i % 3] : '#6a4a6a');
      }
    }
    for (let i = 0; i < 6; i++) {
      const u = (t * 0.5 + i / 6) % 1;
      p.disc(-236 + Math.sin(i * 2.2 + t) * 22, 148 - u * 80, 6 + u * 13, `rgba(255,236,214,${0.2 * (1 - u)})`);
    }
  },
};

function claw(p: Pen, x: number, y: number, c: string, seed: number) {
  const w = 84;
  p.box(x, y - 176, w, 176, mix(c, INK, 0.25), 6).box(x, y - 176, w, 22, c, 6).text('保證取物', x + w / 2, y - 165, 12, '#ffffff');
  p.box(x + 6, y - 150, w - 12, 92, p.fade(y - 150, y - 58, '#fffdf4', mix(c, '#ffffff', 0.66)), 3);
  for (let i = 0; i < 15; i++) {
    const row = Math.floor(i / 5);
    const [bx, by] = [x + 14 + (i % 5) * 14 + (row % 2) * 5 - 2, y - 66 - row * 12];
    const bc = ['#ffc61a', '#ff8fb0', '#8fd0e8', '#a8d86a', '#fbf6ea'][Math.floor(noise(seed + i) * 5)];
    p.disc(bx, by, 8, bc).disc(bx - 5, by - 7, 3, bc).disc(bx + 5, by - 7, 3, bc).disc(bx - 2.6, by - 1, 1.1, INK).disc(bx + 2.6, by - 1, 1.1, INK).disc(bx, by + 2, 1.2, '#e2321f');
  }
  p.poly('rgba(255,255,255,.4)', x + 12, y - 58, x + 34, y - 150, x + 46, y - 150, x + 24, y - 58);
  p.box(x + 6, y - 52, w - 12, 15, INK, 3).disc(x + 24, y - 46, 5, '#ff4a34').line('#e9efe6', 2.6, x + 56, y - 45, x + 59, y - 59).disc(x + 59, y - 61, 4.4, '#ffc61a').box(x + 11, y - 29, 30, 21, INK, 3).box(x + 52, y - 29, 20, 12, '#ffe08a', 1);
}

const b6: StoreyArt = {
  outside: 'none',
  note: { x: 306, y: 153, lines: ['娃娃機', '不收垃圾 ↓'] },
  wide(p) {
    p.box(-700, 0, 1800, 252, '#ffd23f');
    for (let i = 0; i < 42; i++) p.poly('#ffc01f', 200, -40, 200 + Math.cos(i * 0.15) * 1500, -40 + Math.sin(i * 0.15) * 1500, 200 + Math.cos(i * 0.15 + 0.075) * 1500, -40 + Math.sin(i * 0.15 + 0.075) * 1500);
    p.box(-700, 238, 1800, 14, '#d6455f');
    for (let i = 0; i < 120; i++) p.box(-700 + i * 15, i % 2 ? 238 : 245, 15, 7, '#fff6e6');
    for (let i = 0; i < 19; i++) {
      const x = -686 + i * 94;
      // 樓梯間裡的淡一點，不要搶走踏板
      const inside = x > -70 && x < 396;
      p.at(0, 0, () => claw(p, x, 238, ['#ff5f9a', '#2fb8a8', '#ff7a3d', '#4f7fe0'][i % 4], i * 9), { alpha: inside ? 0.34 : 1 });
    }
    storeyNumber(p, '#d6321f');
    handrail(p, '#e2321f');
  },
  live(p, t) {
    for (let i = 0; i < 40; i++) p.disc(-680 + i * 45, 8, 4, Math.floor(t * 5 + i) % 3 ? '#fffbe9' : '#ff5f9a');
    for (let i = 0; i < 19; i++) {
      const x = -686 + i * 94 + 42;
      if (x > -30 && x < 440) continue;
      const cx = x + Math.sin(t * 0.9 + i) * 22;
      p.line('#5b6470', 2.4, cx, 88, cx, 104).line('#5b6470', 3, cx - 9, 118, cx - 6, 104, cx + 6, 104, cx + 9, 118);
    }
  },
};

export const BELOW: StoreyArt[] = [b1, b2, b3, b4, b5, b6];
