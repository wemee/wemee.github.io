/** 會碰到你的東西：六種踏板、天花板的碎玻璃、樓下的遮雨棚。都描深色邊，和背景分得開 */
import type { Board } from '../building';
import { FIELD, GLASS } from '../StairwellCore';
import { INK, type Pen, alpha, mix, noise } from './pen';

/** 踏板往下的陰影，讓它浮在牆前面 */
function shadow(p: Pen, x: number, y: number, w: number, h: number) {
  p.box(x + 9, y + 13, w, h, 'rgba(38,20,66,.20)', 4);
}

/**
 * squash：床墊凹下去多少、紙箱被壓扁多少（0～1）。gone：已經踩爛
 */
export function board(p: Pen, b: Board, x: number, t: number, squash = 0): void {
  const { y, width: w } = b;
  if (b.kind === 'step') return step(p, x, y, w, b.row);
  if (b.kind === 'bed') return bed(p, x, y, w, squash, b.row);
  if (b.kind === 'box') return boxes(p, x, y, w, squash, b.row);
  if (b.kind === 'cactus') return cactus(p, x, y, w, b.row);
  if (b.kind === 'treadmill') return treadmill(p, x, y, w, b.dir, t);
  lift(p, x, y, w);
}

/** 磨石子踏階，銅條止滑 */
function step(p: Pen, x: number, y: number, w: number, seed: number) {
  shadow(p, x, y, w, 15);
  p.box(x - 2, y - 2, w + 4, 18, INK, 4).box(x, y, w, 14, p.fade(y, y + 14, '#fbf2dd', '#cdbfa9'), 2.5);
  const stones = ['#8d7f8f', '#b5573a', '#5f8f7e', '#ffffff', '#6b5a78', '#d9a85f'];
  for (let i = 0; i < w / 3.2; i++) {
    const [sx, sy] = [x + 4 + noise(seed * 31 + i) * (w - 8), y + 6 + noise(seed * 17 + i * 3) * 6.5];
    p.disc(sx, sy, 0.8 + noise(i + seed) * 1.5, stones[Math.floor(noise(i * 7 + seed) * 6)], 0.7 + noise(i * 5) * 0.8);
  }
  p.box(x, y, w, 4, '#e3b23f', 2).box(x + 1, y, w - 2, 1.4, '#fff0b8', 1);
}

function bed(p: Pen, x: number, y: number, w: number, squash: number, seed: number) {
  const dip = squash * 9;
  shadow(p, x, y, w, 22);
  const top = `M${x} ${y + 3}Q${x + w / 2} ${y + 3 + dip * 2} ${x + w} ${y + 3}`;
  p.path(`${top}V${y + 21}H${x}Z`, INK, INK, 5);
  p.path(`${top}V${y + 21}H${x}Z`, '#f7c3cf');
  for (let i = 0; i < w / 13; i++) {
    const fx = x + 7 + i * 13;
    const u = (fx - x) / w;
    const fy = y + 12 + (i % 2) * 5 + dip * 4 * u * (1 - u) * 0.6;
    for (let k = 0; k < 5; k++) p.disc(fx + Math.cos(k * 1.257 + seed) * 2.3, fy + Math.sin(k * 1.257 + seed) * 2.3, 1.7, i % 2 ? '#6f8fd0' : '#d6455f');
    p.disc(fx, fy, 1.2, '#ffe9a8');
  }
  p.path(top, null, '#ffffff', 3.4).line('#c9667e', 1.6, x + 1, y + 20, x + w - 1, y + 20);
}

function boxes(p: Pen, x: number, y: number, w: number, squash: number, seed: number) {
  const n = w > 100 ? 3 : 2;
  const cw = w / n;
  const h = 26 * (1 - squash * 0.62);
  shadow(p, x, y + 26 - h, w, h);
  p.box(x - 2, y + 24 - h, w + 4, h + 4, INK, 3);
  for (let i = 0; i < n; i++) {
    const c = mix('#cf9f64', '#b07f48', noise(seed + i));
    const bx = x + i * cw;
    const by = y + 26 - h;
    p.box(bx + 0.8, by, cw - 1.6, h, c).box(bx + cw * 0.4, by, cw * 0.2, h, '#e9d1a0').box(bx + 0.8, by, cw - 1.6, 3, mix(c, '#ffffff', 0.4));
    if (h > 20) p.path(`M${bx + 6} ${by + 19}v-7l3 3m-3 -3l-3 3`, null, mix(c, INK, 0.5), 1.4);
    if (squash > 0.1) p.line(mix(c, INK, 0.45), 1.4, bx + 3, by + h * 0.4, bx + cw * 0.35, by + h * 0.6, bx + cw * 0.7, by + h * 0.35, bx + cw - 3, by + h * 0.62);
  }
}

/** 保麗龍箱種仙人掌，頂樓和陽台的標準配備 */
function cactus(p: Pen, x: number, y: number, w: number, seed: number) {
  shadow(p, x, y, w, 20);
  const n = Math.round(w / 19);
  for (let i = 0; i < n; i++) {
    const cx = x + ((i + 0.5) * w) / n;
    const h = 15 + noise(seed + i * 3) * 9;
    p.box(cx - 7, y - h + 5, 14, h + 6, INK, 7).box(cx - 5.2, y - h + 7, 10.4, h + 4, '#3f9a58', 5).box(cx - 3.4, y - h + 8, 2.6, h, '#7cc873', 1.3);
    for (let k = 0; k < 5; k++) {
      const sy = y - h + 9 + k * 4.4;
      if (sy < y + 2) p.line('#fffbe9', 1.1, cx - 5, sy, cx - 9.5, sy - 2).line('#fffbe9', 1.1, cx + 5, sy, cx + 9.5, sy - 2);
    }
    if (noise(i + seed * 2) > 0.45) p.disc(cx, y - h + 5, 4, '#ff5f86').disc(cx, y - h + 4, 1.6, '#ffe9a8');
  }
  p.box(x - 2, y + 2, w + 4, 20, INK, 4).box(x, y + 4, w, 16, p.fade(y + 4, y + 20, '#ffffff', '#cfd3dc'), 2.5).box(x + 3, y + 4, w - 6, 3, '#6d4438');
  p.box(x + w / 2 - 17, y + 10, 34, 6, '#d6dae3', 1);
}

/** 跑步機：沒人跑，用來曬衣服。皮帶上的箭頭就是它要帶你去的方向 */
function treadmill(p: Pen, x: number, y: number, w: number, dir: number, t: number) {
  shadow(p, x, y, w, 16);
  const end = dir > 0 ? x + w : x;
  p.line(INK, 7, end - dir * 4, y + 8, end + dir * 5, y - 34).line('#8f9a95', 3, end - dir * 4, y + 8, end + dir * 5, y - 34);
  p.box(end + dir * 5 - 9, y - 44, 18, 13, INK, 3).box(end + dir * 5 - 6, y - 41, 12, 7, '#ff5a3c', 1);
  p.box(x - 2, y - 2, w + 4, 20, INK, 9).box(x, y, w, 16, '#4a4358', 8).box(x + 2, y + 1.5, w - 4, 9, '#2b2438', 4);
  p.clip(x + 4, y, w - 8, 12, () => {
    const shift = ((t * 1.7 * dir) % 18 + 18) % 18;
    for (let i = -1; i < w / 18 + 1; i++) {
      const ax = x + i * 18 + shift;
      p.line('#ffc61a', 2.6, ax - 3 * dir, y + 2.5, ax + 3 * dir, y + 6, ax - 3 * dir, y + 9.5);
    }
  });
  p.box(x + 8, y + 12.5, w - 16, 2, '#8f9a95', 1).disc(x + 8, y + 9, 4, '#8f9a95').disc(x + w - 8, y + 9, 4, '#8f9a95');
}

/** 吊著車位的鏈條，要比牆上的告示先畫 */
export function chains(p: Pen, x: number, y: number, w: number): void {
  for (const cx of [x + 9, x + w - 9]) {
    for (let i = 0; i < 9; i++) p.ring(cx, y - 8 - i * 9, 2.4, alpha('#3a3448', 0.75 - i * 0.08), 1.8, 4.2);
  }
}

/** 機械車位的鋼板 */
function lift(p: Pen, x: number, y: number, w: number) {
  shadow(p, x, y, w, 14);
  p.box(x - 2, y - 2, w + 4, 17, INK, 3).box(x, y, w, 13, '#5f7f8f', 1.5).box(x, y, w, 4, '#dfe9ea', 1);
  p.clip(x, y + 5, w, 8, () => {
    for (let i = -1; i < w / 14 + 1; i++) p.poly('#ffc61a', x + i * 14, y + 13, x + i * 14 + 7, y + 13, x + i * 14 + 13, y + 5, x + i * 14 + 6, y + 5);
  });
}

const BOTTLES = ['#2f8f56', '#2f8f56', '#7a4a1c', '#7a4a1c', '#57b98a', '#c7e6e4', '#b5742a'];

/** 一片碎玻璃：底寬 w、往下 h，尖端歪 lean，有的旁邊還有一個小岔。邊要尖，所以不用 Pen 的圓角筆 */
function shard({ g }: Pen, x: number, y: number, w: number, h: number, lean: number, c: string, spur: number) {
  const s = spur > 0.6 ? 1 : -1;
  const [tx, ty] = [x + lean, y + h];
  const shape = () => {
    g.beginPath();
    g.moveTo(x - w / 2, y - 4);
    g.lineTo(x + w / 2, y - 4);
    if (spur > 0.35 && s > 0) {
      g.lineTo(x + w * 0.56, y + h * 0.56);
      g.lineTo(x + w * 0.2 + lean * 0.3, y + h * 0.34);
    } else g.lineTo(x + w * 0.24 + lean * 0.4, y + h * 0.42);
    g.lineTo(tx, ty);
    if (spur > 0.35 && s < 0) {
      g.lineTo(x - w * 0.2 + lean * 0.3, y + h * 0.36);
      g.lineTo(x - w * 0.56, y + h * 0.6);
    } else g.lineTo(x - w * 0.3 + lean * 0.4, y + h * 0.36);
    g.closePath();
  };
  shape();
  g.lineJoin = 'miter';
  g.miterLimit = 6;
  g.strokeStyle = INK;
  g.lineWidth = 3.4;
  g.stroke();
  g.fillStyle = c;
  g.fill();
  g.save();
  g.clip();
  // 玻璃的厚度：左緣亮、右緣暗，中間透光
  g.lineWidth = 4.5;
  g.strokeStyle = 'rgba(255,255,255,.72)';
  g.beginPath();
  g.moveTo(x - w * 0.5, y - 4);
  g.lineTo(x - w * 0.32 + lean * 0.4, y + h * 0.36);
  g.lineTo(tx, ty);
  g.stroke();
  g.fillStyle = 'rgba(29,24,41,.24)';
  g.beginPath();
  g.moveTo(x + w * 0.12, y - 4);
  g.lineTo(x + w * 0.7, y - 4);
  g.lineTo(x + w * 0.6, y + h * 0.7);
  g.lineTo(tx, ty);
  g.fill();
  g.restore();
}

/** 天花板下面那一排：老圍牆上插的碎酒瓶，倒過來長。top 是這塊水泥的頂 */
export function ceiling(p: Pen, bottom: number, top: number, t: number, rumble: number): void {
  const shiver = rumble ? Math.sin(t * 2.4) * rumble * 1.8 : 0;
  p.clip(0, top, 400, bottom - top + GLASS + 20, () => {
    p.g.translate(shiver, 0);
    p.box(-8, top, 416, bottom - top, p.fade(bottom - 260, bottom, '#cfc4b8', '#ad9f98'));
    // 模板灌出來的水泥，一截一截的接縫
    for (let y = bottom - 108; y > top; y -= 92) p.line('rgba(80,66,84,.35)', 2, 0, y, 400, y);
    for (let i = 0; i < 40; i++) {
      const y = bottom - 9 - noise(i + 40) * 130;
      if (y > top) p.disc(noise(i) * 400, y, 1 + noise(i + 7) * 2.4, i % 2 ? '#75687a' : '#d8cdbd');
    }
    // 噴在水泥上的字，砸得夠深才看得到
    if (bottom - top > 110) {
      p.text('頭別碰到玻璃', 200, bottom - 62, 27, '#8a2318').text('樓上又在跳了', 200, bottom - 152, 50, '#8a2318');
      for (const s of [-1, 1]) p.poly('#8a2318', 200 + s * 118, bottom - 76, 200 + s * 142, bottom - 76, 200 + s * 130, bottom - 50);
    }
    // 砸太多次裂掉的地方
    for (const [x, y] of [[70, 34], [230, 60], [330, 26]]) if (bottom - y > top) p.line('#5f5365', 1.6, x, bottom - y, x + 9, bottom - y + 10, x + 4, bottom - y + 17, x + 16, bottom - 6);

    // 後面一排短的，顏色暗
    for (let i = 0; i < 20; i++) {
      const c = mix(BOTTLES[Math.floor(noise(i * 9 + 5) * 7)], INK, 0.45);
      shard(p, 5 + i * 20 + noise(i + 3) * 6, bottom, 13 + noise(i) * 5, GLASS * (0.42 + noise(i * 4) * 0.28), (noise(i + 9) - 0.5) * 8, c, 0);
    }
    for (let i = 0; i < 19; i++) {
      const x = 6 + i * 20.8 + noise(i) * 9;
      const h = GLASS * (0.62 + noise(i * 3 + 1) * 0.4);
      shard(p, x, bottom, 12 + noise(i + 11) * 9, h, (noise(i + 23) - 0.5) * 12, BOTTLES[Math.floor(noise(i * 5 + 2) * 7)], noise(i * 13 + 4));
      const glint = Math.max(0, Math.sin(t * 0.05 + i * 1.7) - 0.8) * 5;
      if (glint > 0) p.g.save(), (p.g.globalAlpha *= Math.min(glint, 1)), p.poly('#ffffff', x, bottom + h * 0.3 - 7, x + 1.6, bottom + h * 0.3 - 1.6, x + 7, bottom + h * 0.3, x + 1.6, bottom + h * 0.3 + 1.6, x, bottom + h * 0.3 + 7, x - 1.6, bottom + h * 0.3 + 1.6, x - 7, bottom + h * 0.3, x - 1.6, bottom + h * 0.3 - 1.6), p.g.restore();
    }
    p.line(INK, 5, 1, top, 1, bottom).line(INK, 5, 399, top, 399, bottom);
    // 糊玻璃的水泥，一坨一坨
    let lumps = `M0 ${bottom - 3}`;
    for (let i = 0; i < 25; i++) {
      const x = i * 16;
      lumps += `Q${x + 8} ${bottom + 3 + noise(i + 70) * 6} ${x + 16} ${bottom - 2 + noise(i + 31) * 3}`;
    }
    p.path(`${lumps}V${bottom - 12}H0Z`, '#b9aca3').path(lumps, null, INK, 2.6);
  });
}

/** 砸下來之前的灰塵與要砸到哪裡 */
export function stompWarning(p: Pen, cam: number, reach: number, rumble: number, t: number): void {
  if (!rumble) return;
  const y = cam + GLASS + reach;
  for (let i = 0; i < 18; i++) {
    const u = (t * 0.028 + noise(i)) % 1;
    p.disc(noise(i + 60) * 400, cam + GLASS + u * (reach + 60), 1.4 + noise(i) * 2.2, `rgba(240,226,205,${0.85 * (1 - u) * rumble})`);
  }
  p.box(0, cam, 400, reach + GLASS, p.fade(cam, y, `rgba(200,40,25,${0.3 * rumble})`, `rgba(200,40,25,${0.06 * rumble})`));
  for (let i = 0; i < 20; i++) p.box(4 + i * 20, y, 11, 2.6, `rgba(200,40,25,${0.85 * rumble})`);
}

/** 樓下鄰居的遮雨棚。hit 0～1：剛被砸到是 1 */
export function awning(p: Pen, x: number, cam: number, hit: number): void {
  if (hit <= 0) return;
  const y = cam + FIELD - 8 + (1 - hit) * 46;
  const dent = Math.sin(hit * 9) * 13 * hit;
  const w = 74;
  p.path(`M${x - w} ${y + 18}Q${x} ${y - 14 + dent} ${x + w} ${y + 18}L${x + w - 8} ${y + 34}Q${x} ${y + 4 + dent} ${x - w + 8} ${y + 34}Z`, '#3fae9a', INK, 5);
  for (let i = -5; i <= 5; i++) p.line('#a8ead6', 2.4, x + i * 13, y + 9 + Math.abs(i) * 1.8 + dent * 0.5 * (1 - Math.abs(i) / 6), x + i * 12, y + 22 + Math.abs(i) * 1.8);
}
