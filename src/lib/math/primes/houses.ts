/** 每扇門的房子，(x, y) 是門口的地面，u 是大小倍率 */
import { NIGHT as C, box, dot, poly, text, type G } from './night';

const TAU = Math.PI * 2;
type House = (g: G, x: number, y: number, u: number, sway: number) => void;

/** 撲克牌的花色。用畫的：字型裡不一定有這四個符號 */
function pip(g: G, suit: 'spade' | 'heart' | 'club' | 'diamond', x: number, y: number, r: number) {
  const c = suit === 'heart' || suit === 'diamond' ? C.red : C.ink;
  if (suit === 'diamond') return poly(g, [[x, y - r], [x + r * 0.75, y], [x, y + r], [x - r * 0.75, y]], c);
  if (suit === 'club') {
    for (const [dx, dy] of [[0, -0.45], [-0.48, 0.2], [0.48, 0.2]] as const) dot(g, x + dx * r, y + dy * r, r * 0.45, c);
  } else {
    // 心和黑桃是同一個形狀上下顛倒
    const way = suit === 'heart' ? 1 : -1;
    for (const side of [-1, 1]) dot(g, x + side * r * 0.43, y - way * r * 0.25, r * 0.5, c);
    poly(g, [[x - r * 0.9, y - way * r * 0.08], [x + r * 0.9, y - way * r * 0.08], [x, y + way * r]], c);
    if (suit === 'heart') return;
  }
  poly(g, [[x, y], [x + r * 0.4, y + r], [x - r * 0.4, y + r]], c);
}

export const HOUSES: Record<number, House> = {
  // 書店
  11(g, x, y, u) {
    box(g, x - 62, y - 112 * u, 124, 112 * u, C.wall);
    box(g, x - 50, y - 74 * u, 100, 50 * u, C.ink);
    [C.red, C.cream, C.dim, C.wall2, C.cream, C.red, C.dim, C.cream].forEach((c, i) => box(g, x - 46 + i * 12, y - (62 - ((i * 7) % 16)) * u, 9, (38 - ((i * 7) % 16)) * u, c));
    for (let i = 0; i < 6; i++) box(g, x - 66 + i * 22, y - 100 * u, 22, 20 * u, i % 2 ? C.cream : C.red);
  },
  // 窗戶是正十七邊形的塔
  17(g, x, y, u) {
    box(g, x - 48, y - 214 * u, 96, 214 * u, C.wall);
    poly(g, [[x - 60, y - 214 * u], [x + 60, y - 214 * u], [x, y - 284 * u]], C.wall2);
    const at = (i: number): [number, number] => [x + Math.sin((i / 17) * TAU) * 38, y - 150 * u - Math.cos((i / 17) * TAU) * 38];
    poly(g, Array.from({ length: 17 }, (_, i) => at(i)), C.cream);
    g.strokeStyle = C.wall;
    g.lineWidth = 1.5;
    for (let i = 0; i < 17; i++) { g.beginPath(); g.moveTo(...at(i)); g.lineTo(...at(i + 5)); g.stroke(); }
    box(g, x - 15, y - 52 * u, 30, 52 * u, C.ink);
  },
  // 牌桌：桌上撐開一手撲克牌
  53(g, x, y, u, sway) {
    x += 74; // 站在燈的旁邊，牌才不會被燈桿切開；再往右，窄手機會出畫面
    const suits = ['spade', 'heart', 'club', 'diamond', 'spade'] as const;
    suits.forEach((suit, i) => {
      g.save();
      g.translate(x, y - 48 * u);
      g.rotate((i - 2) * 0.23 + sway * 0.012 * (i - 2));
      box(g, -20, -122 * u, 40, 92 * u, C.wall2); // 深色的邊，疊在一起才分得出幾張
      box(g, -18.5, -122 * u + 1.5, 37, 92 * u - 3, C.cream);
      pip(g, suit, -8, -108 * u, 7);
      if (i === 4) pip(g, suit, 0, -82 * u, 13);
      g.restore();
    });
    for (const side of [-1, 1]) box(g, x + side * 48 - 5, y - 58 * u, 10, 58 * u, C.wood);
    box(g, x - 66, y - 64 * u, 132, 12 * u, C.wood);
    box(g, x - 46, y - 52 * u, 92, 28 * u, C.red);
    text(g, '洗 牌', x, y - 38 * u, 18 * u, C.cream);
  },
  // 開著的打擊場
  91(g, x, y, u, sway) {
    box(g, x - 74, y - 128 * u, 148, 128 * u, C.wall);
    box(g, x - 28, y - 78 * u, 56, 78 * u, C.yellow);
    box(g, x - 86, y - 150 * u, 172, 40 * u, C.red);
    text(g, '敲 敲 看', x, y - 129 * u, 23 * u, C.cream);
    g.save();
    g.translate(x, y - 176 * u);
    g.rotate(-0.5 + sway * 0.16);
    box(g, -4, -4, 8, 44 * u, C.wood);
    box(g, -24, -20, 48, 24, C.cream);
    g.restore();
  },
  // 吐號碼牌的機器，紙一路拖到地上
  127(g, x, y, u, sway) {
    x += 72; // 站在燈的旁邊，招牌才不會被燈桿切開
    box(g, x - 44, y - 176 * u, 88, 176 * u, C.red);
    box(g, x - 52, y - 192 * u, 104, 22 * u, C.cream);
    text(g, '抽一張', x, y - 181 * u, 17 * u, C.ink);
    box(g, x - 30, y - 152 * u, 60, 44 * u, C.ink);
    text(g, '127', x, y - 129 * u, 25 * u, C.yellow);
    box(g, x - 28, y - 92 * u, 56, 8 * u, C.ink);
    const wag = sway * 3;
    poly(g, [[x - 22, y - 88 * u], [x + 22, y - 88 * u], [x + 26 + wag, y - 40 * u], [x + 20, y - 2], [x - 24, y - 2], [x - 18 + wag, y - 40 * u]], C.cream);
    for (let i = 0; i < 4; i++) box(g, x - 13 + wag * 0.6, y - (74 - i * 16) * u, i % 2 ? 18 : 28, 4 * u, C.dim);
  },
  // 畫架，畫的是一盞用格子拼出來的燈
  181(g, x, y, u) {
    x += 84;
    for (const [from, to] of [[-16, -52], [16, 52], [0, 0]] as const) poly(g, [[x + from - 4, y - 190 * u], [x + from + 4, y - 190 * u], [x + to + 4, y], [x + to - 4, y]], C.wood);
    box(g, x - 58, y - 176 * u, 116, 122 * u, C.cream);
    box(g, x - 64, y - 56 * u, 128, 9 * u, C.wood);
    ['....yyy.', '...yyyyy', '...yyyyy', '....yyy.', '.kkk.k..', '.k......', '.k......', '.k......'].forEach((row, r) => [...row].forEach((c, i) => {
      if (c !== '.') box(g, x - 50 + i * 12.5, y - (168 - r * 13.5) * u, 11.5, 12.5 * u, c === 'y' ? C.yellow : C.wall);
    }));
  },
  // 面具攤
  561(g, x, y, u) {
    box(g, x - 60, y - 60 * u, 120, 60 * u, C.wall);
    poly(g, [[x - 78, y - 116 * u], [x + 78, y - 116 * u], [x, y - 168 * u]], C.wall2);
    box(g, x - 66, y - 116 * u, 5, 116 * u, C.wall2);
    box(g, x + 61, y - 116 * u, 5, 116 * u, C.wall2);
    [C.cream, C.red, C.cream].forEach((c, i) => {
      const mx = x + (i - 1) * 38, my = y - 88 * u;
      g.beginPath(); g.ellipse(mx, my, 15, 19, 0, 0, TAU); g.fillStyle = c; g.fill();
      dot(g, mx - 6, my - 3, 3, C.ink);
      dot(g, mx + 6, my - 3, 3, C.ink);
    });
  },
  // 繞著柱子爬的數字蛇：頭在上面，由上往下唸是 7393
  7393(g, x, y, u, sway) {
    x += 78;
    box(g, x - 6, y - 236 * u, 12, 236 * u, C.wood);
    dot(g, x, y - 238 * u, 10 * u, C.wood);
    box(g, x - 34, y - 12 * u, 68, 12 * u, C.wall2);
    const body: [number, number][] = [[x + 22 + sway * 2, y - 188 * u], [x - 22, y - 140 * u], [x + 22, y - 92 * u], [x - 22, y - 44 * u]];
    g.strokeStyle = '#c9c3b0'; // 和門裡那條同一種蛇皮
    g.lineWidth = 20 * u;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(...body[0]!);
    for (let i = 1; i < body.length; i++) {
      const [ax, ay] = body[i - 1]!, [bx, by] = body[i]!;
      g.bezierCurveTo(ax + (ax - x) * 1.5, ay + 14 * u, bx + (bx - x) * 1.5, by - 14 * u, bx, by);
    }
    g.quadraticCurveTo(x - 48, y - 18 * u, x - 12, y - 16 * u); // 尾巴尖
    g.stroke();
    g.lineCap = 'butt';
    const [hx, hy] = body[0]!;
    // 舌頭先畫，根部藏在頭後面
    poly(g, [[hx + 18, hy - 3], [hx + 44, hy - 4], [hx + 52, hy - 11], [hx + 48, hy - 1], [hx + 53, hy + 8], [hx + 43, hy + 2], [hx + 18, hy + 3]], C.red);
    body.forEach(([bx, by], i) => {
      const head = i === 0, half = head ? 23 : 19;
      g.beginPath();
      g.roundRect(bx - half, by - half * u, half * 2, half * 2 * u, head ? 15 : 7);
      g.fillStyle = C.yellow;
      g.fill();
      text(g, '7393'[i]!, bx, by + (head ? 4 : 1) * u, (head ? 30 : 27) * u, C.ink);
    });
    for (const side of [-1, 1]) {
      dot(g, hx + side * 12, hy - 24 * u, 8 * u, C.cream);
      dot(g, hx + side * 12 + 2, hy - 25 * u, 3.5 * u, C.ink);
    }
  },
  // 掛滿鎖的金庫
  65537(g, x, y, u) {
    box(g, x - 120, y - 216 * u, 240, 216 * u, C.wall);
    const cy = y - 108 * u;
    dot(g, x, cy, 88 * u, C.wall2);
    dot(g, x, cy, 70 * u, C.wall);
    for (let i = 0; i < 12; i++) dot(g, x + Math.cos((i / 12) * TAU) * 79 * u, cy + Math.sin((i / 12) * TAU) * 79 * u, 4, C.cream);
    dot(g, x, cy - 10 * u, 17 * u, C.ink);
    poly(g, [[x - 8, cy], [x + 8, cy], [x + 15, cy + 38 * u], [x - 15, cy + 38 * u]], C.ink);
  },
};
