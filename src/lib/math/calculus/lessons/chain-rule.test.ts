import { describe, expect, it } from 'vitest';
import { AVERAGE, BEND_MAX, TAU, Train, distance, type Outline } from './chain-rule';
import { Plot } from '../../paper/plot';
import { NARROW, STEP, TALLY_WIDE, WIDE, hubs, lobeAt, tallyAt, turns } from './chain-rule.draw';
import { MACHINES, VIEW, quietOf, roomOf, slopes, span, stops, tagsOf, written, type Box } from './chain-weave';

const trains = [0, 0.1, BEND_MAX].flatMap((bend) => [WIDE, NARROW].map((l) => new Train(bend, l.a, l.b)));

describe('歪齒輪', () => {
  it('圓的時候就是 2 倍、3 倍、6 倍', () => {
    const m = trains[0].at(1.234);
    expect(m.fy).toBeCloseTo(2, 9);
    expect(m.gz).toBeCloseTo(3, 9);
    expect(m.x).toBeCloseTo(1.234 / 2, 9);
    expect(m.z).toBeCloseTo(1.234 * 3, 9);
  });
  it('怎麼歪，搖一圈都還是 1：2：6，而且轉完又對得上', () => {
    for (const t of trains) {
      expect(t.xOf(TAU * AVERAGE[0])).toBeCloseTo(TAU, 6);
      expect(t.zOf(TAU * AVERAGE[0])).toBeCloseTo(6 * TAU, 6);
    }
  });
  it('畫面上寫的倍率就是角速度的比：和差商差不到千分之五', () => {
    for (const t of trains) for (let y = -7; y < 7; y += 0.21) {
      const [a, m, b] = [t.at(y - 1e-3), t.at(y), t.at(y + 1e-3)];
      expect((b.y - a.y) / (b.x - a.x) / m.fy).toBeCloseTo(1, 2);
      expect((b.z - a.z) / (b.y - a.y) / m.gz).toBeCloseTo(1, 2);
      expect((b.z - a.z) / (b.x - a.x) / (m.fy * m.gz)).toBeCloseTo(1, 2);
    }
  });
  it('反過來從 x 找 y 也對', () => {
    for (const t of trains) for (const y of [-9.1, -0.3, 0, 2.2, 14]) {
      expect(t.yOfX(t.xOf(y))).toBeCloseTo(y, 6);
    }
  });
  it('咬合點兩邊滾過一樣長：半徑加起來是軸距，速度一樣，不會打滑', () => {
    for (const t of trains) for (let y = 0; y < TAU; y += 0.17) {
      const { r, fy, gz } = t.at(y);
      expect(r[0] + r[1]).toBeCloseTo(t.d[0], 9);
      expect(r[2] + r[3]).toBeCloseTo(t.d[1], 9);
      expect(r[0]).toBeCloseTo(fy * r[1], 9);
      expect(r[2]).toBeCloseTo(gz * r[3], 9);
      expect(Math.min(...r)).toBeGreaterThan(0.15);
    }
  });
  it('捏得最歪的時候，快慢差得夠多：總倍率從不到 3 到超過 13', () => {
    for (const { a, b } of [WIDE, NARROW]) {
      const t = new Train(BEND_MAX, a, b);
      const all = Array.from({ length: 200 }, (_, i) => t.at((i / 200) * TAU)).map((m) => m.fy * m.gz);
      expect(Math.min(...all)).toBeLessThan(3);
      expect(Math.max(...all)).toBeGreaterThan(13);
      expect(Math.max(...all) * STEP).toBeLessThan(TAU);
    }
  });
  it('軸距解得夠準', () => {
    expect(distance(0, Math.PI / 3)).toBeCloseTo(3, 9);
    expect(distance(0, TAU)).toBeCloseTo(4 / 3, 9);
  });
});

describe('齒', () => {
  const place = (o: Outline, [cx, cy]: readonly [number, number], t: number) =>
    o.map(([x, y]) => [cx + x * Math.cos(t) - y * Math.sin(t), cy + x * Math.sin(t) + y * Math.cos(t)] as const);
  /** 點在多邊形裡面多深（在外面是負的） */
  const depth = ([x, y]: readonly [number, number], poly: readonly (readonly [number, number])[]) => {
    let inside = false;
    let near = Infinity;
    for (let i = 1; i < poly.length; i++) {
      const [[ax, ay], [bx, by]] = [poly[i - 1], poly[i]];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const k = Math.min(Math.max(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0), 1);
      near = Math.min(near, Math.hypot(ax + (bx - ax) * k - x, ay + (by - ay) * k - y));
    }
    return inside ? near : -near;
  };
  it('輪廓接得起來', () => {
    for (const t of trains) for (const o of t.outline) for (let i = 1; i < o.length; i++)
      expect(Math.hypot(o[i][0] - o[i - 1][0], o[i][1] - o[i - 1][1])).toBeLessThan(0.1);
  });
  it('一路咬著，不會吃進對方裡面：最多疊到一筆寬（紙上 5px）', () => {
    for (const t of [trains[0], trains[4], trains[5]]) for (let y = 0; y < TAU / 3; y += 0.19) {
      const at = hubs(t);
      const by = turns(t.at(y));
      const gears = t.outline.map((o, i) => place(o, at[i], by[i]));
      for (const [i, j] of [[0, 1], [1, 2]]) {
        const near = gears[j].filter((q) => Math.hypot(q[0] - at[i][0], q[1] - at[i][1]) < t.d[i] - 0.1 * j);
        expect(Math.max(-1, ...near.map((q) => depth(q, gears[i])))).toBeLessThan(0.05);
      }
    }
  });
  it('第一顆和第三顆不會撞在一起', () => {
    for (const t of trains) {
      const [a, , c] = hubs(t);
      const reach = (o: Outline) => Math.max(...o.map(([x, y]) => Math.hypot(x, y)));
      expect(Math.hypot(a[0] - c[0], a[1] - c[1])).toBeGreaterThan(reach(t.outline[0]) + reach(t.outline[2]));
    }
  });
  it('拉環挑的那一瓣離咬合點夠遠', () => {
    for (const t of trains) for (let y = 0; y < TAU; y += 0.1) {
      const v = lobeAt(t, y);
      for (const w of [t.a, t.b]) expect(Math.abs(Math.atan2(Math.sin(v - w), Math.cos(v - w)))).toBeGreaterThan(0.45);
    }
  });
});

describe('正字記號', () => {
  // [紙寬, 紙高, 紙邊蓋住多寬]：手機、平板直拿、平板橫拿、桌機
  it.each([[320, 318, 0], [375, 310, 0], [360, 358, 0], [390, 472, 0], [700, 560, 0], [768, 573, 0], [861, 649, 320], [900, 649, 320], [1024, 717, 320], [1280, 748, 371], [1920, 1028, 400]])('紙寬 %i：六個正寫滿了也不會疊到齒輪，也不會寫出紙外', (w, h, covered) => {
    const layout = w < 700 ? NARROW : WIDE;
    const p = new Plot(null as never).fit(w, h, layout.view, { top: 24, bottom: layout.bottom, left: 24, right: 24 + covered });
    p.covered = covered;
    const { left, top, size, gap } = tallyAt(p, layout);
    const box = { l: left, t: top - Math.max(gap, 23), r: left + TALLY_WIDE * size, b: top + 2 * gap + size };
    expect(box.r).toBeLessThan(w - covered);
    expect(box.b).toBeLessThan(h);
    for (const t of trains.filter((t) => t.a === layout.a)) for (const [i, at] of hubs(t).entries()) {
      const [cx, cy] = p.px(at);
      const reach = Math.max(...t.outline[i].map(([x, y]) => Math.hypot(x, y))) * p.ux;
      const [nx, ny] = [Math.min(Math.max(cx, box.l), box.r), Math.min(Math.max(cy, box.t), box.b)];
      expect(Math.hypot(nx - cx, ny - cy)).toBeGreaterThan(reach + 4);
      // 窄的紙，算式寫在圖的最下面 58px
      expect(cy + reach).toBeLessThan(h - (layout === NARROW ? 58 : 0));
    }
  });
});

describe('三把尺', () => {
  const pairs = MACHINES.flatMap((f) => MACHINES.map((g) => [f, g] as const));
  it('三個倍率都和差商一致', () => {
    for (const [f, g] of pairs) {
      const [from, to] = span(f, g);
      for (let i = 1; i < 20; i++) {
        const x = from + ((to - from) * i) / 20;
        const all = (g.at(f.at(x + 1e-6)) - g.at(f.at(x - 1e-6))) / 2e-6;
        expect(slopes(f, g, x).all).toBeCloseTo(all, 3);
      }
    }
  });
  it('寫在紙上的總倍率就是紙上兩個數的乘積，和真的差不到 0.05', () => {
    for (const [f, g] of pairs) {
      const [from, to] = span(f, g);
      for (let x = from; x <= to; x += 0.05) {
        const m = slopes(f, g, x);
        expect(Math.abs(written(m) - m.all)).toBeLessThan(0.05);
      }
    }
  });
  it('走到底，y 和 z 都還在尺上', () => {
    for (const [f, g] of pairs) {
      const [from, to] = span(f, g);
      expect(to - from).toBeGreaterThan(1);
      for (let x = from; x <= to; x += 0.05) for (const v of [f.at(x), g.at(f.at(x))]) expect(Math.abs(v)).toBeLessThan(3.2);
    }
  });
  it('停住的地方真的停住，理由也沒寫錯', () => {
    for (const [f, g] of pairs) for (const s of stops(f, g)) {
      const m = slopes(f, g, s.x);
      expect(Math.abs(m.all)).toBeLessThan(1e-6);
      expect(Math.abs(s.why === 'f' ? m.f : m.g)).toBeLessThan(1e-6);
    }
  });
  it('一開始的 sin(x²) 兩種理由都找得到；x=1 的倍率是 1.08', () => {
    const [f, g] = MACHINES;
    expect(new Set(stops(f, g).map((s) => s.why))).toEqual(new Set(['f', 'g']));
    expect(stops(f, g).find((s) => s.x > 0.1)!.x).toBeCloseTo(Math.sqrt(Math.PI / 2), 6);
    expect(slopes(f, g, 1).all).toBeCloseTo(1.08, 2);
  });
});

describe('三把尺的版面', () => {
  // [圖寬, 圖高, 左邊被紙邊蓋住多寬]。手機的圖高是畫面的 56%：網址列一出來就矮一截
  const sizes = [[320, 318, 0], [375, 310, 0], [360, 358, 0], [390, 372, 0], [390, 472, 0], [430, 522, 0], [700, 560, 0], [768, 573, 0], [844, 335, 0], [861, 649, 320], [900, 649, 320], [960, 540, 320], [1024, 717, 320], [1280, 748, 371], [1920, 1028, 400]] as const;
  const HALF = 15;
  const board = (w: number, h: number, left: number) => {
    const room = roomOf(w, h, left);
    const p = new Plot(null as never).fit(w, h, VIEW, { ...room.pad, left: room.pad.left + left });
    const rulers = [2, 1, 0].map((row): Box => ({ l: p.px([-3.25, 0])[0], r: p.px([3.25, 0])[0], t: p.px([0, row])[1] - HALF, b: p.px([0, row])[1] + HALF }));
    return { room, p, rulers };
  };
  const meet = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  /** 字的上下多給一點，連筆畫的毛邊都算 */
  const boxOf = ({ x, y, w, size }: { x: number; y: number; w: number; size: number }): Box => ({ l: x, r: x + w, t: y - size * 0.55, b: y + size * 0.55 });

  it.each(sizes)('%i×%i：按鈕、評語、尺各佔各的，三把尺中間還放得下字', (w, h, left) => {
    const { room, rulers } = board(w, h, left);
    const said: Box = { l: left, r: w, t: room.side ? 10 : 56, b: room.side ? 40 : 80 };
    expect(rulers[1].t - rulers[0].b).toBeGreaterThan(room.size * 1.4);
    for (const b of room.buttons) {
      expect(b.b - b.t).toBeGreaterThanOrEqual(44);
      expect(b.l).toBeGreaterThanOrEqual(left);
      expect(b.r).toBeLessThanOrEqual(w);
      for (const r of rulers) expect(meet(b, { ...r, l: r.l - 28 })).toBe(false);
      expect(meet(b, said)).toBe(false);
    }
    expect(said.b).toBeLessThan(rulers[0].t);
    expect(meet(...(room.buttons as [Box, Box]))).toBe(false);
  });
  it.each(sizes)('%i×%i：每一種函數、推到哪裡，三個倍率都整個看得到，不躲在按鈕和尺後面', (w, h, left) => {
    const { room, p, rulers } = board(w, h, left);
    let over = 0;
    let all = 0;
    for (const f of MACHINES) for (const g of MACHINES) {
      const [from, to] = span(f, g);
      for (let x = from; x <= to; x += 0.06) {
        for (const tag of tagsOf(p, { f, g, x, d: room.d, size: room.size })) {
          const box = boxOf(tag);
          if (box.l < left || box.r > w || box.t < 0 || box.b > h - 3) throw new Error(`${f.name} ${g.name} x=${x.toFixed(2)} 的「${tag.text}」跑出紙外`);
          for (const other of [...room.buttons, ...rulers]) if (meet(box, other)) throw new Error(`${f.name} ${g.name} x=${x.toFixed(2)} 的「${tag.text}」被蓋住`);
          all++;
          if (tag.over) over++;
        }
      }
    }
    // 帶子鋪滿整把尺的時候只好寫在帶子上，但那要很少見
    expect(over / all).toBeLessThan(0.03);
  });
  it.each(sizes)('%i×%i：過關的章不壓到倍率，也不跑出紙外', (w, h, left) => {
    const { room, p } = board(w, h, left);
    const r = w > 860 ? 67 : 47;
    for (const f of MACHINES) for (const g of MACHINES) for (const { x } of stops(f, g)) {
      const look = { f, g, x, d: room.d, size: room.size };
      const [cx, cy] = quietOf(p, look);
      const seal: Box = { l: cx - r, r: cx + r, t: cy - r, b: cy + r };
      expect(seal.l).toBeGreaterThan(left);
      expect(seal.r).toBeLessThan(w);
      for (const tag of tagsOf(p, look).slice(1)) expect(meet(seal, boxOf(tag))).toBe(false);
    }
  });
});
