import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import type { Pt } from '../../paper/pen';
import { BASIC, compare, count, FLIP, glue, hint, neck, PRESS, spell, swappedForFree, TASKS, total, TURN, worth, type Op } from './composition';
import { along, arrange, beside, overlap, type Box } from './labels';
import { act3, camera, push, type Pt3 } from './lift';
import { act, after, det, gap, I, same, undo, type Mat } from './mat';
import { sealWidth } from './stampDraw';
import { layout, sealRow, SIDE } from './stampLayout';
import { judge, MIRROR, moodOf, READ, settle } from './transform';

const r = createRng(11);
const pt = (): Pt => [r.range(-3, 3), r.range(-3, 3)];
const mat = (): Mat => [pt(), pt()];
const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, n) => expect(v).toBeCloseTo(b[n], 9));

describe('矩陣：兩欄就是兩枝箭頭的落點', () => {
  it('î、ĵ 真的停在第一欄、第二欄', () => {
    const m = mat();
    expect(act(m, [1, 0])).toEqual(m[0]);
    expect(act(m, [0, 1])).toEqual(m[1]);
  });
  it('紙再歪，走幾步還是幾步；原點釘著不動', () => {
    for (let n = 0; n < 40; n++) {
      const [m, a, b] = [mat(), pt(), pt()];
      const s = act(m, [a[0] + b[0], a[1] + b[1]]);
      const [p, q] = [act(m, a), act(m, b)];
      close(s, [p[0] + q[0], p[1] + q[1]]);
      close(act(m, [0, 0]), [0, 0]);
    }
  });
  it('A·B 是先 B 再 A，det 相乘，放平就是反矩陣', () => {
    for (let n = 0; n < 40; n++) {
      const [a, b, v] = [mat(), mat(), pt()];
      close(act(after(a, b), v), act(a, act(b, v)));
      expect(det(after(a, b))).toBeCloseTo(det(a) * det(b), 9);
      const back = undo(a);
      if (back) expect(gap(after(back, a), I)).toBeLessThan(1e-9);
    }
    expect(undo([[1, 0.5], [2, 1]])).toBeNull();
  });
  it('推歪不改面積，翻面是負的，壓扁是 0', () => {
    expect(det([[1, 0], [0.7, 1]])).toBe(1);
    expect(moodOf([[1, 0], [0.7, 1]])).toBe('same');
    expect(moodOf(MIRROR)).toBe('flipped');
    expect(moodOf([[1, 0.5], [2, 1]])).toBe('flat');
    expect(moodOf([[1.5, 0], [0, 1]])).toBe('bigger');
    expect(moodOf(I)).toBe('rest');
    expect(moodOf([[0.02, 0], [0, 0.03]])).toBe('point');
  });
});

describe('變換：手和考題', () => {
  it('差一點點會吸到半格上，也會吸到和另一枝同一直線', () => {
    expect(settle([1.03, -0.46], [0, 1])).toEqual([1, -0.5]);
    expect(settle([1.2, 0.7], [0, 1])).toEqual([1.2, 0.7]);
    const other: Pt = [0.83, 0.41];
    const flat = settle([1.3, 1.3 * (0.41 / 0.83) + 0.02], other);
    expect(Math.abs(det([flat, other]))).toBeLessThan(1e-9);
  });
  it('正確答案過關；第二題橫著讀會被抓到', () => {
    expect(judge(0, MIRROR).ok).toBe(true);
    expect(judge(1, READ).ok).toBe(true);
    const sideways: Mat = [[READ[0][0], READ[1][0]], [READ[0][1], READ[1][1]]];
    expect(judge(1, sideways)).toMatchObject({ ok: false });
    expect(judge(1, sideways).say).toContain('橫著讀');
  });
  it('亂拖不會過：隨便放一萬次，前兩題幾乎碰不到，第三題要真的排成一直線', () => {
    const hits = [0, 0, 0];
    for (let n = 0; n < 10000; n++) {
      const m = [[r.range(-1.6, 1.6), r.range(-1.6, 1.6)], [r.range(-1.6, 1.6), r.range(-1.6, 1.6)]] as unknown as Mat;
      hits.forEach((_, k) => judge(k, m).ok && hits[k]++);
    }
    expect(hits[0]).toBeLessThan(5);
    expect(hits[1]).toBeLessThan(5);
    expect(hits[2]).toBe(0);
    expect(judge(2, [[1, 0.5], [-0.5, -0.25]]).ok).toBe(true);
    expect(judge(2, [[0, 0], [0, 0]]).ok).toBe(false);
  });
});

describe('第二幕：平移是高一維的推歪', () => {
  it('高度 1 的紙剛好平移，高度 0 的不動，中間照比例', () => {
    const t: Pt = [1.5, -1];
    const m = push(t);
    for (let n = 0; n < 20; n++) {
      const [x, y] = pt();
      close(act3(m, [x, y, 1]), [x + t[0], y + t[1], 1]);
      close(act3(m, [x, y, 0]), [x, y, 0]);
      close(act3(m, [x, y, 0.4]), [x + t[0] * 0.4, y + t[1] * 0.4, 0.4]);
    }
  });
  it('是線性的：兩個向量先加再推，和先推再加一樣', () => {
    const m = push([0.7, 1.2]);
    const [a, b]: Pt3[] = [[1, 2, 1], [-0.5, 0.3, 1]];
    const [p, q] = [act3(m, a), act3(m, b)];
    close(act3(m, [a[0] + b[0], a[1] + b[1], a[2] + b[2]]), p.map((v, n) => v + q[n]));
  });
  it('從正上方看，高度看不出來；斜著看，抓得回同一個點', () => {
    const top = camera(0);
    close(top.see([1.2, -0.7, 0]), [1.2, -0.7]);
    close(top.see([1.2, -0.7, 1]), [1.2, -0.7]);
    for (const k of [0, 0.3, 0.7, 1]) {
      const eye = camera(k);
      const [x, y] = pt();
      close(eye.pick(eye.see([x, y, 1]), 1), [x, y]);
    }
  });
});

describe('組合：印章', () => {
  it('動畫的終點就是那顆章的矩陣，起點什麼都沒做', () => {
    for (const op of [...BASIC, glue([TURN, PRESS])]) {
      expect(same(op.at(0), I)).toBe(true);
      expect(same(op.at(1), op.m)).toBe(true);
    }
  });
  it('頁面上寫的兩條算式', () => {
    expect(total([TURN, PRESS])).toEqual([[0, 0.5], [-1, 0]]);
    expect(total([PRESS, TURN])).toEqual([[0, 1], [-0.5, 0]]);
    expect(neck(total([TURN, PRESS]))).toBe(1);
    expect(neck(total([PRESS, TURN]))).toBe(0.5);
    expect(compare(total([TURN, PRESS]), total([PRESS, TURN]))).toBe('脖子：藍的 1，紅的 ½');
  });
  it('黏成一顆和分開蓋一樣，先黏哪兩顆都行', () => {
    for (let n = 0; n < 30; n++) {
      const seq = Array.from({ length: 3 }, () => r.pick(BASIC));
      const [a, b, c] = seq;
      expect(same(glue(seq).m, total(seq))).toBe(true);
      expect(same(total([glue([a, b]), c]), total([a, glue([b, c])]))).toBe(true);
    }
    expect(glue([TURN, PRESS]).name).toBe('壓轉');
  });
  it('一直黏下去，刻的字也不會超過三個，裡面有哪幾顆還是查得到', () => {
    const three = glue([TURN, PRESS, FLIP]);
    expect([three.name, three.short, worth(three)]).toEqual(['翻壓轉', '黏3', '一顆抵三顆']);
    let op = glue([glue([glue([TURN, PRESS]), FLIP, TURN]), PRESS]);
    expect([op.name, spell(op), worth(op)]).toEqual(['黏5', '壓轉翻壓轉', '一顆抵五顆']);
    for (let n = 0; n < 5; n++) {
      op = glue([op, op, op, op]);
      expect(op.name.length).toBeLessThanOrEqual(3);
    }
    expect(count(op)).toBe(5 * 4 ** 5);
    expect(op.name).toBe('黏爆');
  });
  it('兩顆不同的章裡，只有「壓」和「翻」可以對調', () => {
    const free = [[TURN, PRESS], [TURN, FLIP], [PRESS, FLIP]].filter(([a, b]) => swappedForFree([a, b], [b, a]));
    expect(free).toEqual([[PRESS, FLIP]]);
    expect(swappedForFree([TURN, TURN], [TURN, TURN])).toBe(false);
  });
  it('兩題都只有一種順序對，錯的順序都有話說', () => {
    const orders = (ops: readonly Op[]): Op[][] => (ops.length < 2 ? [[...ops]] : ops.flatMap((op, n) => orders(ops.filter((_, k) => k !== n)).map((rest) => [op, ...rest])));
    for (const task of TASKS) {
      const all = orders(task.ops);
      const right = all.filter((seq) => same(total(seq), task.goal));
      expect(right).toHaveLength(1);
      for (const seq of all) expect(hint(task, seq) === null).toBe(seq === right[0]);
    }
    expect(hint(TASKS[0], [TURN, FLIP])!.see).toBe('這題不用「翻」');
  });
});

describe('組合：版面', () => {
  const PHONES = [[390, 473], [390, 372], [360, 347], [430, 520], [320, 318]] as const;
  const big = glue([TURN, PRESS, FLIP]);

  it('手機上長頸鹿至少佔圖寬的一半，躺下來也不會碰到章', () => {
    for (const [w, h] of PHONES) {
      const L = layout(w, h);
      expect(L.side).toBe(true);
      const unit = Math.min((w - L.pad.left - L.pad.right) / 3.6, (h - L.pad.top - L.pad.bottom) / 3.56);
      expect((unit * 3.4) / w).toBeGreaterThan(0.5);
      expect(L.cx + unit * 1.8).toBeLessThanOrEqual(w - SIDE.shelf + 0.5);
    }
    // 桌機一般視窗章在下面，矮的才換到旁邊
    expect(layout(1280, 748, 371).side).toBe(false);
    expect(layout(1280, 560, 371).side).toBe(true);
  });
  it('架上四顆章都在紙裡，彼此不疊', () => {
    for (const [w, h] of PHONES) {
      const L = layout(w, h);
      const ys = [0, 1, 2, 3].map((n) => L.slot(n, 4)[1]);
      expect(ys[0] - 100 * L.scale).toBeGreaterThan(48);
      expect(ys[3]).toBeLessThan(h);
      ys.slice(1).forEach((y, n) => expect(y - ys[n]).toBeGreaterThanOrEqual(100 * L.scale));
    }
  });
  it('上面那排印怎麼蓋都碰不到靜音鈕和「黏成一顆」，字也看得到', () => {
    for (const [w, h] of PHONES)
      for (const ops of [[TURN], [PRESS, TURN], [big, FLIP, TURN, PRESS], [big, big, big, big]]) {
        const L = layout(w, h);
        const row = sealRow(L, ops);
        const last = ops.length - 1;
        expect(row.xs[last] - sealWidth(row.names[last], row.size) / 2).toBeGreaterThanOrEqual(56);
        expect(row.icon + row.size / 2).toBeLessThanOrEqual(w - 100);
        if (w >= 360) expect(row.size).toBeGreaterThan(22);
      }
  });
});

describe('變換：步數寫在哪裡', () => {
  const paper: Box = { x: 195, y: 236, w: 378, h: 460 };
  const spots = (a: Pt, b: Pt, w: number) => [0.5, 0.3, 0.7].flatMap((t) => ([-1, 1] as const).map((s) => beside(a, b, t, s, w, 21, 8)));
  const inside = (b: Box) => Math.abs(b.x - paper.x) <= (paper.w - b.w) / 2 + 1e-9 && Math.abs(b.y - paper.y) <= (paper.h - b.h) / 2 + 1e-9;

  it('線在紙的右緣：字換到左邊，不裁字也不壓線', () => {
    const [a, b]: Pt[] = [[342, 236], [342, 292]];
    const [box] = arrange([{ w: 67, h: 21, spots: spots(a, b, 67) }], along(a, b), paper);
    expect(box.x).toBeLessThan(342);
    expect(inside(box)).toBe(true);
    along(a, b).forEach((dot) => expect(overlap(box, dot)).toBe(0));
  });
  it('隨便一條線：字都在紙裡，離線至少有空隙', () => {
    for (let n = 0; n < 200; n++) {
      const a: Pt = [r.range(120, 270), r.range(120, 350)];
      const t = r.range(0, 6.28);
      const b: Pt = [a[0] + Math.cos(t) * 90, a[1] + Math.sin(t) * 90];
      const [box] = arrange([{ w: 67, h: 21, spots: spots(a, b, 67) }], along(a, b), paper);
      expect(inside(box)).toBe(true);
      expect(along(a, b).reduce((s, dot) => s + overlap(box, dot), 0)).toBe(0);
    }
  });
});
