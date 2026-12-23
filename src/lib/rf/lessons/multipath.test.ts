import { describe, expect, it } from 'vitest';
import { chanceBelow, createField, DIRECT_DB, dopplerHz, drops, FLAGS, HOLE, lean, marginDb, meanAmp, PATHS, PIT, READY, ride, sheet, SLIP, stripeGap, stroll, tips, WAVE } from './multipath';
import type { Spot } from '../map/terrain';

const field = createField();
const one = (p: Spot) => field(p.x, p.y);
/** 照頁面上的走法走一趟：一步 1.3 公分，身體跟著轉，兩支天線跟著身體。回傳斷了沒 */
function trip(from: Spot, to: Spot, pair: boolean, turn = READY): boolean {
  const n = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 0.0133);
  let at = from;
  let carry = 0;
  for (let i = 1; i <= n; i++) {
    const next = { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n };
    const step = stroll((p) => Math.max(...tips(p, turn, pair).map(one)), at, next, carry);
    if (step.broke) return true;
    carry = step.carry;
    turn = lean(turn, at, next);
    at = next;
  }
  return false;
}

describe('第一關：站在洞裡', () => {
  it('山屋的聲音到得了，但你站的地方加起來剛好抵消', () => {
    expect(DIRECT_DB).toBeGreaterThan(0);
    expect(marginDb(one(PIT))).toBeLessThan(-20);
  });
  it('一半以上的方向，挪一個拳頭（9 公分）就通；最倒楣的方向也不到 30 公分', () => {
    const need = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * 2 * Math.PI;
      let r = 0;
      while (one({ x: PIT.x + Math.cos(a) * r, y: PIT.y + Math.sin(a) * r }) < HOLE) r += 0.002;
      return r;
    }).sort((a, b) => a - b);
    expect(need[0]).toBeGreaterThan(0.04);
    expect(need[12]).toBeLessThan(0.09);
    expect(need[23]).toBeLessThan(0.3);
  });
  it('不走，只轉頻率也行', () => {
    expect(marginDb(createField(923.4)(PIT.x, PIT.y))).toBeGreaterThan(0);
  });
});

describe('第二關：從黃旗走到綠旗', () => {
  it('兩面旗子自己都收得到', () => {
    expect(marginDb(one(FLAGS.from))).toBeGreaterThan(2);
    expect(marginDb(one(FLAGS.to))).toBeGreaterThan(2);
  });
  it('一支天線直直走會斷；兩支就不會，手歪個兩公分也不會', () => {
    const { from, to } = FLAGS;
    expect(trip(from, to, false)).toBe(true);
    for (const a of [-0.02, 0, 0.02]) for (const b of [-0.02, 0, 0.02]) expect(trip({ x: from.x, y: from.y + a }, { x: to.x, y: to.y + b }, true)).toBe(false);
  });
  it('一支天線繞得過去，路有六公分寬以上，而且整條都在手機畫面裡', () => {
    const [step, side] = [0.01, 1.14];
    const n = Math.round(side / step) + 1;
    const amp = sheet(-side / 2, -side / 2, step, n, n);
    // 離洞 3.2 公分以上才算走得過
    const near: [number, number][] = [];
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (Math.hypot(i, j) <= 3.2) near.push([i, j]);
    const free = (i: number, j: number) => near.every(([a, b]) => i + a < 0 || j + b < 0 || i + a >= n || j + b >= n || amp[(j + b) * n + i + a] >= HOLE);
    const cell = (p: Spot) => Math.round((p.y + side / 2) / step) * n + Math.round((p.x + side / 2) / step);
    const queue = [cell(FLAGS.from)];
    const seen = new Set(queue);
    for (const q of queue) {
      const [i, j] = [q % n, Math.floor(q / n)];
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        const k = b * n + a;
        if (a < 0 || b < 0 || a >= n || b >= n || seen.has(k) || !free(a, b)) continue;
        seen.add(k);
        queue.push(k);
      }
    }
    expect(seen.has(cell(FLAGS.to))).toBe(true);
  });
  it('甩很快也跳不過洞：一次走完和分很多小段走，斷在同一個地方', () => {
    const whole = stroll(one, FLAGS.from, FLAGS.to).broke!;
    let carry = 0;
    let at = FLAGS.from;
    let broke: Spot | null = null;
    for (let i = 1; i <= 500 && !broke; i++) {
      const next = { x: FLAGS.from.x + ((FLAGS.to.x - FLAGS.from.x) * i) / 500, y: FLAGS.from.y + ((FLAGS.to.y - FLAGS.from.y) * i) / 500 };
      ({ broke, carry } = stroll(one, at, next, carry));
      at = next;
    }
    expect(Math.hypot(broke!.x - whole.x, broke!.y - whole.y)).toBeLessThan(SLIP);
  });
});

describe('那片洞', () => {
  it('整片一起算和一點一點算一樣', () => {
    const [n, step] = [90, 0.021];
    const all = sheet(-0.9, -0.7, step, n, n, 921.7);
    const single = createField(921.7);
    for (let q = 0; q < all.length; q += 37) expect(all[q]).toBeCloseTo(single(-0.9 + (q % n) * step, -0.7 + Math.floor(q / n) * step), 4);
  });
  it('剩一條路就沒有洞，也沒有特別大聲的地方；剩兩條，洞的間距照公式', () => {
    const alone = createField(923, PATHS.map((_, i) => (i ? 0 : 1)));
    expect(alone(0, 0)).toBeCloseTo(alone(0.37, -0.61), 6);
    const mix = PATHS.map((_, i) => (i === 0 || i === 5 ? 1 : 0));
    const pair = createField(923, mix);
    const gap = stripeGap(PATHS[0], PATHS[5]);
    expect(gap).toBeCloseTo(WAVE / 2, 3);
    const [dx, dy] = [PATHS[0].x - PATHS[5].x, PATHS[0].y - PATHS[5].y].map((v) => v / Math.hypot(PATHS[0].x - PATHS[5].x, PATHS[0].y - PATHS[5].y));
    expect(pair(0.1, 0.1)).toBeCloseTo(pair(0.1 + dx * gap, 0.1 + dy * gap), 6);
  });
  it('平均功率是每條路加起來的功率，不會多也不會少', () => {
    const amp = sheet(-30, -30, 0.25, 240, 240);
    const power = amp.reduce((s, a) => s + a * a, 0) / amp.length;
    expect(power / meanAmp() ** 2).toBeCloseTo(1, 1);
  });
  it('Rayleigh：比平均小十倍的地方佔 9.5%；有一條特別大聲就少很多', () => {
    expect(chanceBelow(10)).toBeCloseTo(1 - Math.exp(-0.1), 3);
    expect(chanceBelow(10, 10)).toBeLessThan(0.002);
  });
  it('越快，一秒掉進越多洞；次數和都卜勒差不多', () => {
    expect(dopplerHz(100)).toBeCloseTo(85.5, 0);
    const slow = drops(ride(20, 4, 20000)) / 4;
    const fast = drops(ride(100, 4, 20000)) / 4;
    expect(fast / slow).toBeGreaterThan(4);
    expect(fast / dopplerHz(100)).toBeGreaterThan(0.4);
    expect(fast / dopplerHz(100)).toBeLessThan(1.6);
  });
});
