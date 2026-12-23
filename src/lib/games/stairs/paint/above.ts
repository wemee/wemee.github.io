/** 頂樓到一樓：傍晚六點半，家家戶戶都在 */
import { INK, HAND, type Pen, alpha, mix, noise } from './pen';
import * as is from './props';
import { door, ironWindow, meters, shoes, stairwell, storeyNumber } from './shaft';
import type { StoreyArt } from './types';

const DUSK = ['#8a4f86', '#e8785a', '#ffc27a'];
const LATE = ['#4a3a78', '#a65279', '#ee8c62'];

/** 三個燈箱字一階一階往下掛，招牌自己就是樓梯 */
function title(p: Pen) {
  [...'下樓梯'].forEach((ch, i) => {
    const x = 34 + i * 116;
    const y = -76 + i * 34;
    p.line('#4a3550', 5, x + 18, y + 96, x + 18, 214).line('#4a3550', 5, x + 82, y + 96, x + 82, 214);
    p.line('#4a3550', 2.5, x + 18, 200, x + 82, y + 110).line('#4a3550', 2.5, x + 82, 200, x + 18, y + 110);
    p.box(x + 5, y + 7, 100, 100, alpha(INK, 0.35), 7).box(x, y, 100, 100, INK, 8);
    p.box(x + 4, y + 4, 92, 92, p.fade(y, y + 100, '#fff6d8', '#ffdf94'), 5);
    p.text(ch, x + 50, y + 53, 76, '#d62c1a');
    for (let k = 0; k < 6; k++) p.disc(x + 10 + k * 16, y - 3, 2.6, '#fff3c0');
  });
}

function waterTower(p: Pen, x: number, y: number, s: number) {
  p.at(x, y, () => {
    for (const lx of [-30, 0, 30]) p.line('#5b4a5e', 4, lx, -40, lx, 0);
    p.line('#5b4a5e', 2.5, -30, 0, 30, -40).line('#5b4a5e', 2.5, 30, 0, -30, -40).box(-38, -44, 76, 6, '#5b4a5e');
    p.box(-35, -132, 70, 88, p.side(-35, 35, '#8b7fa0', '#ffe9c9', '#d9b7b0', '#8a6f92', '#4f4467'), 5);
    p.path('M-35 -130Q0 -152 35 -130Z', p.side(-35, 35, '#a497b5', '#fff3dc', '#8a6f92')).box(-7, -146, 14, 5, '#5b4a5e', 2);
    for (let i = 0; i < 4; i++) p.line(alpha(INK, 0.22), 1.4, -35, -116 + i * 20, 35, -116 + i * 20);
    p.line('#5b4a5e', 2, 42, -120, 42, 0).line('#5b4a5e', 2, 50, -120, 50, 0);
    for (let i = 0; i < 9; i++) p.line('#5b4a5e', 1.6, 42, -112 + i * 13, 50, -112 + i * 13);
  }, { scale: s });
}

function pigeonLoft(p: Pen, x: number, y: number) {
  for (const lx of [8, 74, 140]) p.box(x + lx, y - 40, 6, 40, '#4a3550');
  is.planks(p, x, y - 118, 156, 80, '#4e9c93', 13);
  p.poly('#c8452f', x - 12, y - 118, x + 78, y - 152, x + 168, y - 118).poly(alpha('#ffffff', 0.18), x - 12, y - 118, x + 78, y - 152, x + 78, y - 146, x + 4, y - 118);
  p.box(x + 14, y - 104, 82, 46, '#2b2136');
  for (let i = 0; i < 12; i++) p.line('#9fd0c4', 1.1, x + 14 + i * 7.4, y - 104, x + 14 + i * 7.4, y - 58);
  p.box(x + 8, y - 56, 94, 5, '#e8d6ac').box(x + 110, y - 106, 32, 66, mix('#4e9c93', INK, 0.25)).disc(x + 136, y - 74, 2.4, '#e8b53c');
  p.text('冠軍鴿舍', x + 78, y - 126, 11, '#ffe9b0');
  p.line('#4a3550', 2.5, x + 150, y - 118, x + 150, y - 186).poly('#d62c1a', x + 150, y - 186, x + 180, y - 178, x + 150, y - 168);
  for (const [i, dx] of [18, 40, 58, 80].entries()) pigeon(p, x + dx, y - 56, i % 2 ? '#8f8aa8' : '#d9d3e0', i % 2 === 0);
}

export function pigeon(p: Pen, x: number, y: number, c: string, flip = false) {
  p.at(x, y, () => {
    p.path('M-9 -5Q-4 -12 4 -10L6 -15Q10 -18 12 -13L11 -8Q8 0 -2 -1L-14 -2Z', c).disc(9.6, -14, 0.9, INK).poly('#e8913f', 12, -14, 16, -12.6, 12, -12);
    p.line('#d8573c', 1.1, 0, -1, 0, 1).line('#d8573c', 1.1, 3, -1, 3, 1);
  }, { flip });
}

/** 吊嘎、花褲、制服：飄的角度跟時間走 */
export function laundry(p: Pen, x1: number, x2: number, y: number, t: number) {
  p.rope('#4a3550', 1.6, x1, y, x2, y, 7);
  const things = ['undershirt', 'pants', 'towel', 'shirt', 'towel2'];
  things.forEach((kind, i) => {
    const u = (i + 0.7) / (things.length + 0.4);
    const x = x1 + (x2 - x1) * u;
    const top = y + 14 * 4 * u * (1 - u) * 0.5 + 1;
    p.at(x, top, () => {
      if (kind === 'undershirt') p.path('M-13 0H-8Q-7 12 0 12Q7 12 8 0H13Q12 14 16 18V46H-16V18Q-12 14 -13 0Z', '#fbf6ea');
      else if (kind === 'pants') {
        p.path('M-14 0H14L17 48H4L0 16L-4 48H-17Z', '#8f5fa8');
        for (let k = 0; k < 9; k++) p.disc(-10 + noise(k) * 20, 6 + noise(k + 5) * 34, 2.2, k % 2 ? '#ffd27a' : '#f6b1c3');
      } else if (kind === 'towel') p.box(-13, 0, 26, 40, '#6fb5d6').box(-13, 6, 26, 4, '#fbf6ea').box(-13, 32, 26, 3, '#fbf6ea');
      else if (kind === 'shirt') p.path('M-10 0H10L22 10L16 20L12 16V44H-12V16L-16 20L-22 10Z', '#f1dfae').box(2, 14, 7, 8, mix('#f1dfae', INK, 0.12));
      else p.box(-11, 0, 22, 32, '#e87f94').box(-11, 24, 22, 3, '#fbf6ea');
      p.box(-9, -3, 3, 7, '#e8b53c').box(6, -3, 3, 7, '#e8b53c');
    }, { angle: Math.sin(t * 1.6 + i * 0.9) * 0.06 });
  });
}

const roof: StoreyArt = {
  outside: 'dusk',
  shaft(p) {
    title(p);
    // 樓梯口：往下看是燈光
    p.box(230, 210, 170, 42, p.fade(210, 252, '#fff6d8', '#f7efdd')).glow(320, 214, 110, 'rgba(255,236,170,.75)');
    p.box(-14, 210, 244, 42, INK).box(-14, 210, 240, 30, p.fade(210, 240, '#c98d74', '#8d5b63')).box(-14, 210, 240, 4, '#f2c79c').box(226, 206, 6, 46, INK);
  },
  left(p) {
    pigeonLoft(p, 22, 210);
    is.plant(p, 214, 210, 0.95, '#e9efe6', '#5f9a5e');
    is.plant(p, 246, 210, 0.8, '#b5573a', '#3f7f5c');
    p.box(0, 210, 300, 30, p.fade(210, 240, '#c98d74', '#8d5b63')).box(0, 210, 300, 4, '#f2c79c');
  },
  right(p) {
    waterTower(p, 62, 210, 1.04);
    waterTower(p, 168, 210, 0.86);
    // 魚骨天線
    p.line('#4a3550', 3, 244, 210, 244, 38);
    for (let i = 0; i < 7; i++) p.line('#4a3550', 2, 226 + i * 1.6, 48 + i * 9, 264 - i * 1.6, 44 + i * 9);
    p.line('#4a3550', 1.4, 244, 60, 300, 210);
    p.box(0, 210, 300, 30, p.fade(210, 240, '#c98d74', '#8d5b63')).box(0, 210, 300, 4, '#f2c79c');
  },
  live(p, t) {
    laundry(p, -70, 40, 112, t);
    // 一群鴿子繞著樓頂飛
    for (let i = 0; i < 9; i++) {
      const a = t * 0.55 + i * 0.19;
      const x = 200 + Math.cos(a) * (330 + (i % 3) * 26);
      const y = -58 + Math.sin(a) * 44 + (i % 4) * 9;
      const f = Math.sin(t * 13 + i) * 6;
      p.path(`M${x - 9} ${y - f}Q${x - 3} ${y - 2} ${x} ${y}Q${x + 3} ${y - 2} ${x + 9} ${y - f}Q${x + 3} ${y + 3} ${x} ${y + 3}Q${x - 3} ${y + 3} ${x - 9} ${y - f}Z`, Math.sin(a) > 0 ? '#fff1dc' : '#5b4468');
    }
  },
};

const fifth: StoreyArt = {
  outside: 'dusk',
  shaft(p) {
    stairwell(p, 1, { wall: '#efe3ca', band: '#a5ccb3' });
    storeyNumber(p, '#c8452f');
    ironWindow(p, 334, 10, 56, 66, DUSK, 'flower');
    door(p, 34, 240, { couplets: true, no: '5-1' });
    is.gas(p, 352, 240);
    is.gas(p, 376, 240, '#b9c1c4');
  },
  // 客廳：三夾板牆、電視、電風扇、阿公
  left(p) {
    is.planks(p, 0, 0, 300, 240, '#c78f4f', 21);
    p.box(0, 222, 300, 18, '#8c5a44').box(0, 216, 300, 6, '#6d4438');
    p.box(34, 30, 60, 74, '#6d4438').box(38, 34, 52, 66, p.fade(34, 100, '#7fa7a0', '#e9d5a0')).poly('#4f7d78', 38, 78, 58, 50, 72, 72, 82, 58, 90, 70, 90, 100, 38, 100);
    is.calendar(p, 112, 44);
    p.disc(190, 52, 15, '#fbf5e6').ring(190, 52, 15, '#6d4438', 3).line(INK, 2, 190, 52, 190, 42).line(INK, 2, 190, 52, 197, 56);
    is.lampshade(p, 150, 0, 32, '#d6321f');
    // 沙發
    p.box(16, 164, 104, 44, '#7d3d2f', 10).box(8, 180, 22, 46, '#93493a', 7).box(108, 180, 22, 46, '#93493a', 7).box(28, 188, 82, 26, '#a75845', 5).box(28, 210, 82, 14, '#7d3d2f');
    for (let i = 0; i < 6; i++) p.line('#e2c48a', 1, 34 + i * 14, 166, 34 + i * 14, 206);
    is.person(p, 70, 214, { pose: 'sit', top: '#fbf6ea', bottom: '#5d7a8c', hair: '#d9d3cc', h: 84 });
    // 電視櫃
    p.box(202, 178, 88, 44, '#6d4438').box(206, 184, 38, 34, '#8c5a44').box(248, 184, 38, 34, '#8c5a44');
    is.crt(p, 246, 178, 68);
    p.poly('#fbf6ea', 208, 126, 284, 126, 276, 134, 216, 134);
    p.box(236, 112, 5, 14, '#25507c').disc(238, 110, 6, '#d6321f').box(258, 116, 12, 10, '#e8b53c');
    is.fan(p, 164, 226);
    is.light(p, 300, 240, 150, 56, 170);
  },
  // 小孩房：寫功課
  right(p) {
    p.box(0, 0, 300, 240, '#7ba6c4').box(0, 222, 300, 18, '#5d5d86');
    for (let i = 0; i < 40; i++) p.disc((i % 10) * 32 + ((i / 10) & 1) * 16, 14 + Math.floor(i / 10) * 52, 2.4, '#a9cbe0');
    ironWindow(p, 30, 34, 74, 70, DUSK, 'music');
    p.poly('#f3ecd8', 20, 28, 46, 28, 32, 110, 20, 114).poly('#f3ecd8', 114, 28, 88, 28, 102, 110, 114, 114);
    // 上下舖
    p.box(196, 96, 6, 130, '#c8452f').box(290, 96, 6, 130, '#c8452f').box(196, 124, 100, 8, '#c8452f').box(202, 112, 88, 12, '#ffe9b0', 4).box(196, 190, 100, 8, '#c8452f').box(202, 176, 88, 14, '#8fc3a4', 4).box(268, 104, 24, 12, '#ffffff', 5).box(268, 168, 24, 12, '#ffffff', 5);
    for (let i = 0; i < 4; i++) p.line('#c8452f', 3, 182, 138 + i * 22, 198, 138 + i * 22);
    p.line('#c8452f', 3, 183, 100, 183, 224);
    is.cat(p, 232, 112, '#4a4358', false, 0.9);
    // 書桌
    p.box(46, 176, 112, 6, '#a5673f').box(50, 182, 6, 44, '#a5673f').box(148, 182, 6, 44, '#a5673f').box(112, 182, 36, 26, '#8c5334');
    p.box(60, 166, 34, 10, '#fbf6ea').box(110, 160, 8, 16, '#d6321f').box(119, 156, 7, 20, '#4f8a56').box(127, 162, 9, 14, '#e8b53c');
    p.line(INK, 2.4, 142, 176, 146, 152, 130, 142).poly('#e8b53c', 122, 138, 138, 136, 142, 150, 118, 152);
    is.person(p, 66, 226, { pose: 'work', top: '#fbf6ea', bottom: '#2f3a5c', h: 74 });
    p.box(140, 40, 34, 48, '#ffd97a').disc(157, 58, 10, '#d8573c').text('90 分', 157, 80, 8, INK);
    is.light(p, 300, 240, 128, 140, 150, 'rgba(255,226,150,.6)');
  },
  live(p, t) {
    // 電視閃、電扇轉
    const flick = 0.12 + 0.1 * noise(Math.floor(t * 9));
    p.glow(-74, 156, 60, `rgba(150,230,235,${flick})`);
    for (let i = 0; i < 3; i++) p.disc(-150 + Math.cos(t * 16 + i * 2.1) * 8, 172 + Math.sin(t * 16 + i * 2.1) * 8, 7, alpha('#d9efe9', 0.35), 4);
  },
};

const fourth: StoreyArt = {
  outside: 'dusk',
  shaft(p) {
    stairwell(p, 2, { wall: '#f1e1cf', band: '#e3a79b' });
    storeyNumber(p, '#3f7f68');
    ironWindow(p, 334, 10, 56, 66, DUSK, 'fan');
    door(p, 34, 240, { frame: '#a83a2c', screen: '#d98a6c', no: '4-1' });
    shoes(p, 348, 240, 3);
    p.box(340, 196, 56, 5, '#a5673f').box(340, 218, 56, 5, '#a5673f').box(340, 196, 4, 44, '#8c5334').box(392, 196, 4, 44, '#8c5334');
    shoes(p, 346, 218, 9);
    shoes(p, 346, 196, 21);
  },
  // 神明廳
  left(p) {
    p.box(0, 0, 300, 240, '#9c2f2a').box(0, 222, 300, 18, '#5d2430');
    for (let i = 0; i < 7; i++) p.box(i * 44, 0, 2, 222, '#852424');
    p.box(62, 18, 176, 130, '#5d1d22').box(68, 24, 164, 118, p.fade(24, 142, '#d6321f', '#e8913f'));
    p.box(62, 14, 176, 12, '#e8b53c').text('金玉滿堂', 150, 38, 17, '#ffe9b0');
    // 神像與光環
    p.disc(150, 88, 32, '#ffd97a').disc(150, 88, 25, '#ffe9b0');
    p.path('M128 128Q126 96 142 90Q138 72 150 70Q162 72 158 90Q174 96 172 128Z', '#7d2320').disc(150, 80, 8, '#efb98d').path('M139 76Q140 60 150 58Q160 60 161 76Z', '#e8b53c').box(145, 98, 10, 22, '#e8b53c', 3);
    for (const x of [96, 204]) p.box(x - 5, 96, 10, 32, '#e8b53c', 3).disc(x, 90, 8, '#ff7a52').glow(x, 88, 44, 'rgba(255,90,50,.6)');
    // 供桌
    p.box(28, 148, 244, 12, '#c8452f').box(28, 148, 244, 3, '#e8b53c').box(40, 160, 220, 62, '#7d2320').box(54, 168, 192, 46, '#a83a2c');
    p.path('M60 190q20 -22 40 0t40 0t40 0t40 0', null, '#e8b53c', 3);
    p.box(138, 132, 24, 16, '#e8b53c', 3);
    for (const x of [144, 150, 156]) p.line('#d6321f', 1.6, x, 132, x, 110);
    for (const [i, c] of ['#f0a63a', '#f0a63a', '#d6321f', '#8fc34f'].entries()) p.disc(78 + i * 13, 140, 7.5, c);
    p.disc(84, 130, 7.5, '#f0a63a').box(196, 126, 9, 22, '#4f8a56', 2).box(210, 130, 9, 18, '#6fb5d6', 2);
    is.lantern(p, 32, 14, 1.05, '福');
    is.lantern(p, 268, 14, 1.05, '安');
    is.person(p, 262, 226, { top: '#6a4a86', bottom: '#3a2c46', hair: '#cfc6cc', bun: true, h: 72, pose: 'work', flip: true });
    is.light(p, 300, 240, 150, 96, 160, 'rgba(255,140,60,.55)', 'rgba(60,8,40,.7)');
  },
  // 麻將間，三缺一
  right(p) {
    p.box(0, 0, 300, 240, '#4c8a6b').box(0, 222, 300, 18, '#2f4a4a').box(0, 132, 300, 4, '#3b7058').box(0, 136, 300, 86, '#3b7058');
    is.tube(p, 150, 14, 110);
    p.box(24, 40, 54, 66, '#d9c7a3').text('自', 51, 60, 24, '#c8321f', { font: HAND }).text('摸', 51, 86, 24, '#c8321f', { font: HAND });
    p.disc(238, 60, 17, '#fbf5e6').ring(238, 60, 17, INK, 3).line(INK, 2.2, 238, 60, 238, 48).line(INK, 2.2, 238, 60, 229, 64);
    is.person(p, 150, 214, { pose: 'stand', top: '#e8b53c', h: 96, hair: '#5b4a5e' });
    p.box(84, 168, 132, 10, '#8c5334').poly('#2f7f5c', 92, 158, 208, 158, 216, 168, 84, 168).box(94, 178, 7, 48, '#6d4438').box(199, 178, 7, 48, '#6d4438');
    for (let i = 0; i < 12; i++) p.box(100 + i * 8.4, 150, 7, 9, '#fffbe9', 1).box(100 + i * 8.4, 157, 7, 2.5, '#3f7f68');
    is.person(p, 58, 230, { pose: 'work', top: '#c8452f', h: 92, bun: true });
    is.person(p, 242, 230, { pose: 'work', top: '#4f6fa5', h: 92, flip: true, hair: '#d9d3cc' });
    p.box(262, 190, 30, 36, '#c8452f', 4).box(266, 176, 8, 14, '#6fb5d6', 2).box(278, 180, 8, 10, '#e8b53c', 2);
    is.light(p, 300, 240, 150, 60, 190, 'rgba(230,255,220,.5)');
  },
  live(p, t) {
    // 香的煙
    for (let k = 0; k < 3; k++) {
      const pts: number[] = [];
      for (let i = 0; i < 9; i++) pts.push(-170 + k * 6 + Math.sin(t * 1.3 + i * 0.7 + k) * i * 1.1, 110 - i * 11);
      p.line('rgba(255,235,215,.22)', 3, ...pts);
    }
  },
};

const third: StoreyArt = {
  outside: 'late',
  shaft(p) {
    stairwell(p, 3, { wall: '#ece6d4', band: '#9cc1d4' });
    storeyNumber(p, '#25507c');
    ironWindow(p, 334, 10, 56, 66, LATE, 'mountain');
    door(p, 34, 240, { frame: '#5d7a8c', screen: '#a9c7cf', no: '3-1' });
    meters(p, 334, 146);
    // 腳踏車
    p.at(352, 240, () => {
      p.ring(-16, -13, 13, INK, 2.4).ring(22, -13, 13, INK, 2.4).line('#c8452f', 3, -16, -13, -4, -30, 14, -30, 22, -13).line('#c8452f', 3, -4, -30, 4, -13, -16, -13).line(INK, 2.4, -4, -30, -6, -36).line(INK, 3, -11, -37, 0, -37).line(INK, 2.4, 14, -30, 12, -40, 20, -42);
    });
  },
  // 廚房大火快炒
  left(p) {
    is.tiles(p, 0, 0, 300, 222, '#f1ece0', 16, '#d9d3c4');
    p.box(0, 222, 300, 18, '#7a5a5e');
    for (let i = 0; i < 19; i++) p.box(i * 16, 112, 15, 15, i % 2 ? '#4f86a8' : '#e8b53c').disc(i * 16 + 7.5, 119.5, 4, '#f1ece0');
    p.poly('#b9c1c4', 92, 40, 196, 40, 214, 70, 74, 70).box(74, 70, 140, 7, '#8f9a95').box(130, 0, 28, 40, '#a9b3ac');
    p.box(0, 168, 226, 8, '#d9d3c4').box(0, 176, 226, 46, '#c8a06a').box(6, 182, 50, 36, '#b98b52').box(62, 182, 50, 36, '#b98b52').box(118, 182, 50, 36, '#b98b52').box(174, 182, 46, 36, '#5b4a5e');
    p.box(104, 158, 76, 10, INK, 2);
    p.path('M108 146Q142 176 176 146Z', '#3a3440').line('#3a3440', 5, 176, 146, 198, 138);
    p.box(20, 142, 32, 26, '#3f7f68', 6).box(18, 140, 36, 5, '#5fa388', 2).disc(36, 158, 3, '#ffe9b0').box(62, 150, 9, 18, '#c8452f').box(74, 146, 8, 22, '#4a2f2a').box(85, 152, 8, 16, '#e8b53c');
    for (let i = 0; i < 3; i++) p.line('#8f9a95', 2, 24 + i * 20, 92, 24 + i * 20, 100).disc(24 + i * 20, 108, 8 + i, '#5b4a5e');
    p.line('#8f9a95', 3, 14, 92, 76, 92);
    // 冰箱
    p.box(236, 84, 58, 140, '#8fb9a8', 5).box(236, 128, 58, 3, '#5f8f7e').box(242, 100, 4, 18, '#5f8f7e').box(242, 138, 4, 26, '#5f8f7e').box(258, 96, 14, 18, '#ffd97a').box(268, 142, 16, 12, '#f6b1c3').box(256, 150, 12, 16, '#fffbe9');
    is.person(p, 206, 226, { pose: 'work', flip: true, top: '#e87f94', bottom: '#5d5d86', h: 96, bun: true });
    is.light(p, 300, 240, 140, 128, 170, 'rgba(255,190,110,.6)');
  },
  // 浴室，有人在唱歌
  right(p) {
    is.tiles(p, 0, 0, 300, 222, '#f0b3b0', 18, '#fbdcd6');
    p.box(0, 222, 300, 18, '#8d5b7a');
    for (let i = 0; i < 17; i++) p.box(i * 18, 90, 17, 17, i % 2 ? '#c9677c' : '#f6d3c8');
    p.box(22, 26, 48, 58, '#e9efe6', 3).box(26, 30, 40, 50, p.fade(30, 80, '#a9d4dc', '#dff0ee'));
    is.bulb(p, 180, 0, 20);
    // 浴缸
    p.box(106, 160, 176, 62, '#d9738a', 12).box(100, 154, 188, 11, '#f1a0ae', 5).box(114, 172, 160, 3, '#e98a9c');
    p.at(188, 160, () => {
      p.path('M-22 0Q-20 -20 0 -22Q20 -20 22 0Z', '#efb98d').disc(0, -34, 14, '#efb98d').path('M-14 -36Q-12 -52 2 -51Q15 -50 14 -38Q6 -44 -14 -36Z', INK).disc(5, -29, 4, '#7d2320', 5).line(INK, 1.6, -6, -38, -1, -37).line(INK, 1.6, 6, -38, 11, -39).line('#efb98d', 7, 18, -10, 34, -34).disc(36, -38, 4.5, '#efb98d');
    });
    for (let i = 0; i < 16; i++) p.disc(116 + i * 10.4, 154 - noise(i) * 5, 5 + noise(i + 3) * 5, '#fffafa');
    p.line('#b9c1c4', 4, 276, 154, 276, 70, 256, 70).poly('#b9c1c4', 248, 70, 264, 70, 268, 80, 244, 80);
    p.line('#8f9a95', 3, 96, 38, 300, 38);
    for (let i = 0; i < 4; i++) p.path(`M${98 + i * 9} 38Q${92 + i * 9} 100 ${98 + i * 7} 152`, null, i % 2 ? '#ffffff' : '#6fb5d6', 9);
    // 馬桶
    p.box(24, 168, 34, 20, '#ffffff', 4).path('M20 188H64Q62 206 48 208V222H30V208Q22 204 20 188Z', '#fbf6ea').box(28, 140, 26, 30, '#ffffff', 3);
    is.light(p, 300, 240, 180, 60, 180, 'rgba(255,240,200,.55)');
  },
  live(p, t) {
    // 鍋子下的火與鍋氣
    for (let i = 0; i < 7; i++) {
      const h = 7 + 7 * noise(Math.floor(t * 14) + i * 3);
      p.path(`M${-201 + i * 9} 157q4 ${-h} 8 0Z`, i % 2 ? '#ff9a3d' : '#5fb0e8');
    }
    for (let i = 0; i < 5; i++) {
      const u = (t * 0.6 + i * 0.2) % 1;
      p.disc(-172 + Math.sin(i * 2 + t) * 14, 140 - u * 60, 6 + u * 10, `rgba(255,250,240,${0.24 * (1 - u)})`);
      p.disc(580 + i * 24 + Math.sin(t + i) * 6, 146 - u * 70, 8 + u * 12, `rgba(255,255,255,${0.22 * (1 - u)})`);
    }
    // 唱歌
    for (let i = 0; i < 2; i++) {
      const u = (t * 0.45 + i * 0.5) % 1;
      p.text('♪', 640 + u * 34, 110 - u * 44, 17, `rgba(120,30,60,${0.9 - u * 0.9})`);
    }
  },
};

const second: StoreyArt = {
  outside: 'late',
  shaft(p) {
    stairwell(p, 4, { wall: '#f3e6c8', band: '#e2c06f' });
    storeyNumber(p, '#8f5fa8');
    ironWindow(p, 334, 10, 56, 66, LATE, 'diamond');
    p.box(26, 96, 84, 144, INK).box(30, 100, 76, 140, '#c9d9d6').box(66, 100, 4, 140, INK).box(34, 104, 30, 132, '#e6efe9').box(72, 104, 30, 132, '#e6efe9');
    p.column('麗美', 49, 128, 17, '#d6321f', 22).column('髮廊', 87, 128, 17, '#d6321f', 22).box(58, 172, 5, 26, '#8f9a95').box(73, 172, 5, 26, '#8f9a95');
    is.carton(p, 336, 240, 58, 34);
    is.carton(p, 342, 206, 44, 28, '#b98b52');
    is.carton(p, 350, 178, 32, 22);
  },
  // 家庭美髮
  left(p) {
    p.box(0, 0, 300, 240, '#d8a5bd').box(0, 222, 300, 18, '#7a5a7e');
    for (let i = 0; i < 12; i++) p.box(i * 26, 0, 13, 222, '#cf98b2');
    for (const x of [30, 158]) {
      p.box(x, 34, 104, 98, '#f3d27a', 6).box(x + 6, 40, 92, 86, p.fade(40, 126, '#a9c7cf', '#e9f3ef'), 4).poly('rgba(255,255,255,.5)', x + 20, 126, x + 54, 40, x + 72, 40, x + 38, 126);
      for (let k = 0; k < 5; k++) p.disc(x + 14 + k * 19, 34, 4, '#fff6cf').glow(x + 14 + k * 19, 34, 15, 'rgba(255,240,170,.6)');
    }
    p.box(20, 142, 262, 7, '#8f5fa8').box(40, 128, 8, 14, '#6fb5d6', 2).box(52, 122, 8, 20, '#d6321f', 2).box(64, 130, 12, 12, '#fffbe9', 2).box(176, 126, 9, 16, '#e8b53c', 2).box(190, 120, 8, 22, '#4f8a56', 2);
    // 蒸頭的客人
    p.box(56, 184, 44, 9, INK, 3).box(74, 193, 8, 24, '#8f9a95').box(60, 216, 36, 6, '#8f9a95', 3);
    is.person(p, 72, 214, { pose: 'sit', top: '#fbf6ea', bottom: '#fbf6ea', h: 92 });
    p.path('M50 122Q50 92 74 92Q98 92 98 122Z', '#8fc3c0').box(50, 120, 48, 5, '#5f9a97').line('#8f9a95', 4, 98, 110, 116, 110, 116, 220);
    p.box(76, 160, 26, 18, '#ffd97a').line(INK, 1, 89, 160, 89, 178);
    is.person(p, 214, 226, { pose: 'work', top: '#d6321f', bottom: INK, h: 98, bun: true, flip: true, hair: '#8c4a2e' });
    p.box(150, 184, 34, 9, INK, 3).box(163, 193, 8, 24, '#8f9a95').box(150, 216, 34, 6, '#8f9a95', 3);
    is.person(p, 164, 214, { pose: 'sit', top: '#f3ecd8', bottom: '#f3ecd8', h: 90, hair: '#d8a63c' });
    is.light(p, 300, 240, 150, 86, 190, 'rgba(255,235,190,.55)');
  },
  // 網拍套房
  right(p) {
    p.box(0, 0, 300, 240, '#5a4a86').box(0, 222, 300, 18, '#33294f');
    for (let i = 0; i < 17; i++) {
      const [w, h] = [34 + noise(i) * 20, 24 + noise(i + 5) * 12];
      const col = i % 4;
      is.carton(p, 178 + col * 31, 222 - Math.floor(i / 4) * 36, Math.min(w, 32), h, i % 3 ? '#c99a62' : '#b98b52');
    }
    p.box(20, 166, 128, 7, '#c99a62').box(26, 173, 6, 50, '#a5673f').box(136, 173, 6, 50, '#a5673f');
    p.box(34, 112, 62, 42, INK, 3).box(38, 116, 54, 34, p.fade(116, 150, '#7fe0d8', '#5f8fe0')).box(60, 154, 10, 12, INK);
    for (let i = 0; i < 4; i++) p.box(43, 121 + i * 7, 20 + noise(i) * 24, 3, 'rgba(255,255,255,.75)');
    p.box(104, 138, 34, 28, '#c99a62').box(116, 138, 9, 28, '#e8d6ac');
    is.person(p, 116, 228, { pose: 'work', flip: true, top: '#8fc3a4', h: 94 });
    p.box(24, 24, 60, 40, '#fffbe9').text('今日出貨', 54, 36, 11, INK, { font: HAND }).text('87 件', 54, 52, 15, '#d6321f', { font: HAND });
    p.line('#ff7ac0', 4, 0, 6, 300, 6).glow(150, 4, 160, 'rgba(255,90,190,.4)');
    is.light(p, 300, 240, 78, 130, 150, 'rgba(140,225,255,.6)', 'rgba(30,12,60,.55)');
  },
  live(p, t) {
    // 三色柱
    p.clip(-30, 60, 12, 54, () => {
      p.box(-30, 60, 12, 54, '#ffffff');
      for (let i = -2; i < 6; i++) p.line(i % 2 ? '#d6321f' : '#25507c', 5, -36, 60 + i * 13 + ((t * 18) % 26), -12, 50 + i * 13 + ((t * 18) % 26));
    });
    p.box(-32, 56, 16, 5, '#8f9a95').box(-32, 113, 16, 5, '#8f9a95');
  },
};

export function garbageTruck(p: Pen, x: number, y: number, s = 1, blink = 0) {
  p.at(x, y, () => {
    p.box(-92, -86, 124, 70, '#f2b81d', 6).box(-92, -86, 124, 9, mix('#f2b81d', '#ffffff', 0.4), 4).box(-92, -40, 124, 7, '#3f7f5c');
    p.text('垃圾不落地', -32, -60, 17, INK);
    p.path('M-92 -84L-112 -74V-22H-92Z', '#c98f12').box(-116, -58, 8, 34, INK, 2).box(-119, -30, 16, 8, '#8f9a95', 2);
    p.path('M34 -72H60Q70 -72 74 -60L82 -42V-16H34Z', '#fbf6ea').path('M42 -64H60Q64 -64 67 -56L72 -44H42Z', '#35506e').box(34, -28, 48, 7, '#3f7f5c');
    for (const wx of [-70, -44, 56]) p.disc(wx, -12, 13, INK).disc(wx, -12, 5.5, '#aab1b8');
    p.box(-2, -98, 22, 12, '#8f9a95', 3).poly('#d9d3c4', 20, -100, 32, -106, 32, -84, 20, -90);
    p.disc(40, -76, 5, blink ? '#ff7a2a' : '#a8541a').box(-110, -20, 8, 6, '#d6321f');
    if (blink) p.glow(40, -78, 34, 'rgba(255,140,40,.8)');
  }, { scale: s });
}

const first: StoreyArt = {
  outside: 'street',
  shaft(p) {
    stairwell(p, 5, { wall: '#eae0c9', band: '#8bb79c' });
    storeyNumber(p, '#c8452f', '', 42);
    // 紅色大門和信箱
    p.box(22, 88, 88, 152, mix('#c8321f', INK, 0.5)).box(27, 93, 38, 147, '#c8321f').box(67, 93, 38, 147, '#c8321f');
    for (const x of [32, 72]) p.box(x, 102, 28, 50, mix('#c8321f', '#ffffff', 0.16)).box(x, 162, 28, 66, mix('#c8321f', INK, 0.14)).ring(x + 14, 127, 9, '#f0a08c', 2);
    p.disc(61, 166, 3, '#e8b53c').disc(71, 166, 3, '#e8b53c');
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) p.box(334 + c * 30, 140 + r * 27, 27, 23, '#4f8a6b', 2).box(338 + c * 30, 146 + r * 27, 19, 3.5, INK).box(341 + c * 30, 142 + r * 27, 9 + noise(r + c) * 6, 6, '#fffbe9');
    is.notice(p, 364, 24, ['隨手關門'], { size: 12, angle: 0.04 });
  },
  // 柑仔店
  left(p) {
    p.box(0, 0, 300, 240, '#d9a85f').box(0, 222, 300, 18, '#8c5a44');
    for (let r = 0; r < 4; r++) {
      p.box(10, 62 + r * 34, 186, 5, '#8c5334');
      for (let i = 0; i < 15; i++) {
        const c = ['#d6321f', '#4f8a56', '#e8b53c', '#4f86a8', '#f3ecd8', '#e87f94'][Math.floor(noise(r * 20 + i) * 6)];
        const h = 14 + noise(r * 9 + i) * 11;
        p.box(14 + i * 12.2, 62 + r * 34 - h, 10, h, c, 2).box(15 + i * 12.2, 62 + r * 34 - h * 0.62, 8, 4, '#fffbe9');
      }
    }
    p.box(0, 0, 300, 30, '#c8321f').text('福 氣 商 店', 118, 16, 19, '#fff3c0');
    p.box(196, 118, 100, 106, '#e9efe6', 5).box(200, 124, 92, 40, p.fade(124, 164, '#bfe3ec', '#8fc7dc'), 3).box(196, 168, 100, 5, '#4f86a8').text('冰', 246, 196, 30, '#4f86a8');
    for (let i = 0; i < 7; i++) p.box(205 + i * 12, 138 + noise(i) * 6, 9, 22, ['#e87f94', '#8fc34f', '#f0a63a'][i % 3], 3);
    p.box(20, 178, 120, 46, '#8c5334').box(16, 172, 128, 8, '#a5673f');
    for (let i = 0; i < 4; i++) p.box(24 + i * 23, 146, 19, 26, 'rgba(230,245,240,.75)', 4).box(25 + i * 23, 142, 17, 6, '#d6321f', 2).disc(30 + i * 23, 165, 4, ['#e87f94', '#8fc34f', '#f0a63a', '#8f5fa8'][i]).disc(38 + i * 23, 163, 4, ['#f0a63a', '#e87f94', '#6fb5d6', '#e8b53c'][i]);
    is.person(p, 158, 228, { top: '#6fb5d6', bottom: '#5b4a5e', h: 92, hair: '#d9d3cc', flip: true });
    is.bulb(p, 90, 30, 16);
    is.bulb(p, 210, 30, 16);
    is.light(p, 300, 240, 130, 80, 200);
  },
  // 騎樓外面：車要走了
  right(p) {
    p.box(0, 0, 300, 240, p.fade(0, 240, '#4a3a78', '#a65279', '#f0935f'));
    p.box(18, 20, 74, 180, '#3a2a50').box(96, 54, 60, 150, '#46305a').box(160, 6, 84, 200, '#33254a').box(248, 40, 60, 160, '#46305a');
    for (let i = 0; i < 46; i++) if (noise(i) > 0.42) p.box(24 + (i % 12) * 23, 28 + Math.floor(i / 12) * 30, 8, 11, noise(i + 2) > 0.5 ? '#ffd97a' : '#ff9d6b');
    const sign = (x: number, y: number, s: string, c: string) => p.box(x, y, 21, s.length * 19 + 8, c, 2).column(s, x + 10.5, y + 4, 15, '#fffbe9', 19);
    sign(78, 58, '牙科', '#3f7f68');
    sign(150, 74, '當舖', '#d6321f');
    sign(238, 52, '米粉湯', '#e08a1e');
    p.box(0, 200, 300, 40, '#4a3f58').box(0, 200, 300, 4, '#8d7a92');
    for (let i = 0; i < 6; i++) p.box(8 + i * 54, 222, 30, 4, '#e9dcc0');
    is.scooter(p, 40, 214, '#4f86a8');
    p.glow(230, 190, 120, 'rgba(255,170,90,.35)');
  },
  live(p, t, near) {
    // 你快到的時候它就開走
    const go = Math.max(0, near) ** 2 * 420;
    p.clip(414, 0, 300 + 400, 240, () => {
      garbageTruck(p, 560 + go, 216 + Math.sin(t * 22) * 0.6, 1, Math.floor(t * 3) % 2);
      is.person(p, 468, 226, { pose: 'wave', top: '#e87f94', h: 74, bun: true });
      is.bag(p, 456, 226, '#6fb5d6', 0.9);
      is.person(p, 500 + Math.min(go, 60) * 0.5, 228, { pose: 'wave', top: '#8fc3a4', bottom: '#5b4a5e', h: 78 });
    });
  },
};

export const ABOVE: StoreyArt[] = [roof, fifth, fourth, third, second, first];
