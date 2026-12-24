import { describe, expect, it } from 'vitest';
import { createRng } from '../../../kit/rng';
import type { Pt } from '../../paper/pen';
import { ETA, FLATS, MOST, MOUTH, NOSE, REST, START, STARTS, advise, bend, contour, descend, fell, flatNear, grad, height, kindOf, levelReach, levelStep, placeOf, slide, slopeAlong, steep, verdict, walk, type Place } from './gradient';

/** 臉上到處撒點，不要只測幾個好看的地方 */
const spots: Pt[] = [];
for (let i = 0; i < 400; i++) spots.push([Math.sin(i * 12.9898) * 4.6, Math.cos(i * 78.233) * 5.2]);

describe('地形', () => {
  it('偏導數和數值差分一致，枕頭上也是', () => {
    const e = 1e-5;
    for (const [x, y] of spots) {
      const [fx, fy] = grad([x, y]);
      expect(fx).toBeCloseTo((height([x + e, y]) - height([x - e, y])) / (2 * e), 5);
      expect(fy).toBeCloseTo((height([x, y + e]) - height([x, y - e])) / (2 * e), 5);
    }
  });
  it('左右對稱', () => {
    for (const [x, y] of spots) expect(height([x, y])).toBeCloseTo(height([-x, y]), 12);
  });
  it('整張紙最低的是嘴巴', () => {
    const low = height(MOUTH);
    for (let x = -6; x <= 6; x += 0.1) for (let y = -6.5; y <= 6.5; y += 0.1) expect(height([x, y])).toBeGreaterThanOrEqual(low - 1e-9);
  });
});

describe('平的地方', () => {
  it('每一個的梯度都是 0', () => {
    for (const f of FLATS) expect(steep(f.at), f.name).toBeLessThan(1e-9);
  });
  it('名字和種類對得起來', () => {
    const kinds = Object.fromEntries(FLATS.map((f) => [f.name, f.kind]));
    expect(kinds).toEqual({
      嘴巴: 'pit', 眼窩: 'pit', 鼻孔: 'pit', 耳朵: 'pit',
      鼻尖: 'peak', 額頭: 'peak', 臉頰: 'peak', 眉毛: 'peak', 下巴: 'peak', 人中: 'peak', 下唇: 'peak', 耳殼: 'peak',
      山根: 'saddle', 鼻子旁邊: 'saddle', 眼尾: 'saddle', 鼻中隔: 'saddle', 下巴窩: 'saddle', 鼻孔邊: 'saddle', 眉頭: 'saddle', 嘴角: 'saddle', 耳朵前面: 'saddle', 耳窩邊: 'saddle',
    });
  });
  it('臉上沒有漏掉的：從每一格出發用牛頓法找，找到的都在名單裡', () => {
    let found = 0;
    for (let x0 = -4.2; x0 <= 4.2; x0 += 0.2)
      for (let y0 = -4.4; y0 <= 4; y0 += 0.2) {
        let [x, y] = [x0, y0];
        for (let i = 0; i < 12; i++) {
          const [fx, fy] = grad([x, y]);
          const [a, b, d] = bend([x, y]);
          const det = a * d - b * b || 1e-9;
          x -= (d * fx - b * fy) / det;
          y -= (a * fy - b * fx) / det;
          if (Math.hypot(x - x0, y - y0) > 0.3) break;
        }
        if (Math.hypot(x - x0, y - y0) > 0.3 || steep([x, y]) > 1e-8 || (x / 4.4) ** 2 + (y / 5) ** 2 > 1) continue;
        found++;
        expect(flatNear([x, y], 0.01), `${x.toFixed(2)}, ${y.toFixed(2)}`).toBeDefined();
      }
    expect(found).toBeGreaterThan(40);
  });
  it('山根是鞍點：往左右是下坡，往額頭和鼻尖是上坡', () => {
    const at = FLATS.find((f) => f.name === '山根')!.at;
    const h = height(at);
    for (const s of [-1, 1]) {
      expect(height([at[0] + s * 0.3, at[1]])).toBeLessThan(h);
      expect(height([at[0], at[1] + s * 0.3])).toBeGreaterThan(h);
    }
    expect(kindOf(at)).toBe('saddle');
  });
});

describe('梯度', () => {
  it('方向導數真的是往那邊走一點點的高度變化', () => {
    const e = 1e-5;
    for (const [i, at] of spots.slice(0, 80).entries()) {
      const t = i * 0.7;
      const there: Pt = [at[0] + Math.cos(t) * e, at[1] + Math.sin(t) * e];
      const back: Pt = [at[0] - Math.cos(t) * e, at[1] - Math.sin(t) * e];
      expect(slopeAlong(at, t)).toBeCloseTo((height(there) - height(back)) / (2 * e), 5);
    }
  });
  it('繞一圈，最陡的上坡就是梯度的方向，陡度就是梯度的長度；轉 90 度剛好是 0', () => {
    for (const at of spots.slice(0, 60)) {
      const [fx, fy] = grad(at);
      const t0 = Math.atan2(fy, fx);
      expect(slopeAlong(at, t0)).toBeCloseTo(steep(at), 10);
      expect(slopeAlong(at, t0 + Math.PI)).toBeCloseTo(-steep(at), 10);
      expect(slopeAlong(at, t0 + Math.PI / 2)).toBeCloseTo(0, 10);
      for (let t = 0; t < 6.3; t += 0.1) expect(slopeAlong(at, t)).toBeLessThanOrEqual(steep(at) + 1e-12);
    }
  });
  it('等高線和梯度垂直，而且線上每一點一樣高', () => {
    const at: Pt = [0.9, 0.2];
    const h = height(at);
    const lines = contour(h);
    expect(lines.length).toBeGreaterThan(40);
    let worst = 0;
    for (const [a, b] of lines) {
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d < 0.05 || steep(mid) < 0.8 || Math.max(...bend(mid).map(Math.abs)) > 6) continue;
      const [fx, fy] = grad(mid);
      worst = Math.max(worst, Math.abs(((b[0] - a[0]) * fx + (b[1] - a[1]) * fy) / (d * steep(mid))));
      expect(Math.abs(height(mid) - h)).toBeLessThan(0.05);
    }
    expect(worst).toBeLessThan(0.15);
  });
});

describe('照規則走', () => {
  it('步子小的時候，每一步都更低', () => {
    for (const from of spots.slice(0, 60)) {
      const path = walk(from, 0.01, 200);
      for (let i = 1; i < path.length; i++) expect(height(path[i])).toBeLessThan(height(path[i - 1]));
    }
  });
  /** 在霧裡往下坡走，每一步 stride() 遠、歪 off() 弧度，走到自己滑下去為止 */
  const grope = (from: Pt, stride: () => number, off: () => number): { place: Place; steps: number } => {
    let p = from;
    for (let steps = 1; steps <= 40; steps++) {
      const [x, y] = grad(p);
      const a = Math.atan2(-y, -x) + off();
      const d = stride();
      p = [p[0] + d * Math.cos(a), p[1] + d * Math.sin(a)];
      const end = slide(p)?.at(-1);
      if (end) return { place: placeOf(end), steps };
    }
    return { place: '', steps: 40 };
  };
  const ENDS: Place[] = ['眼窩', '嘴巴', '枕頭', '眼窩'];
  it('每一輪都一樣：照最陡的下坡走，步子踩滿、踩小都到得了底', () => {
    STARTS.forEach((from, i) => {
      for (const d of [0.62, 0.55, 0.45, 0.35, 0.25]) {
        const { place, steps } = grope(from, () => d, () => 0);
        expect(place, `第 ${i + 1} 輪，一步 ${d}`).toBe(ENDS[i]);
        expect(steps).toBeLessThanOrEqual(10);
      }
    });
  });
  it('用手一步一步走：方向歪個 20 度、步子有大有小，4～8 步會到底', () => {
    const rng = createRng(3);
    STARTS.forEach((from, i) => {
      const runs = Array.from({ length: 120 }, () => grope(from, () => rng.range(0.3, 0.62), () => rng.gauss(0, 0.35)));
      const mean = runs.reduce((n, r) => n + r.steps, 0) / runs.length;
      expect(runs.filter((r) => r.place === ENDS[i]).length, `第 ${i + 1} 輪`).toBeGreaterThan(100);
      expect(mean).toBeGreaterThan(3);
      expect(mean).toBeLessThan(8);
    });
  });
  it('從霧裡的起點一路下坡，會走進眼窩，走不到嘴巴', () => {
    for (const eta of [0.02, 0.05, 0.1, 0.15]) expect(placeOf(walk(START, eta, 2000).at(-1)!)).toBe('眼窩');
  });
  it('在谷底停不停得下來，看最彎的方向：曲率 λ，步子要小於 2/λ', () => {
    const [a, , d] = bend(MOUTH);
    const limit = 2 / Math.max(a, d);
    const nudge: Pt = [MOUTH[0], MOUTH[1] + 0.02];
    const run = (eta: number) => {
      let p = nudge;
      for (let i = 0; i < 40; i++) p = descend(p, eta);
      return Math.hypot(p[0] - MOUTH[0], p[1] - MOUTH[1]);
    };
    // 從離谷底 0.02 的地方放手：小於就越走越近，大於就越跳越開
    expect(run(limit * 0.8)).toBeLessThan(0.0001);
    expect(run(limit * 1.2)).toBeGreaterThan(0.04);
  });
  it('從鼻頭下緣出發：步子小卡在鼻孔，大一點才跳得進嘴巴', () => {
    const starts: Pt[] = [];
    for (let x = -0.3; x <= 0.31; x += 0.1) for (let y = -0.42; y >= -0.72; y -= 0.1) starts.push([NOSE[0] + x + 0.01, NOSE[1] + y + 0.25]);
    const share = (eta: number, place: string) => starts.filter((s) => placeOf(walk(s, eta).at(-1)!) === place).length / starts.length;
    expect(share(0.015, '鼻孔')).toBeGreaterThan(0.5);
    for (const eta of [0.015, 0.03]) expect(share(eta, '嘴巴')).toBe(0);
    for (const eta of [0.09, 0.12, 0.15, 0.18]) expect(share(eta, '嘴巴'), `η=${eta}`).toBeGreaterThan(0.6);
    expect(share(0.45, '嘴巴')).toBeLessThan(0.3);
  });
  it('紅筆叫人往哪邊改，照做真的走得進嘴巴', () => {
    const seen = new Set<string>();
    for (const x of [-0.35, 0.05, 0.2])
      for (const y of [0.2, -0.2, -0.4])
        for (const eta of [0.01, 0.03, 0.07, 0.3, 0.5]) {
          const from: Pt = [NOSE[0] + x, NOSE[1] + y];
          const path = walk(from, eta, MOST);
          if (placeOf(path.at(-1)!) === '嘴巴') continue;
          const way = advise(from, eta);
          const text = verdict(path, eta);
          const range = Array.from({ length: 13 }, (_, i) => (way > 0 ? eta * (ETA.max / eta) ** (i / 12) : eta * (ETA.min / eta) ** (i / 12)));
          if (way) expect(range.some((e) => placeOf(walk(from, e, MOST).at(-1)!) === '嘴巴'), `${from} η=${eta} ${text}`).toBe(true);
          if (eta === 0.5) expect(text).not.toContain('大一點');
          if (eta < 0.05) expect(text).not.toContain('太大');
          seen.add(text);
        }
    expect([...seen]).toEqual(expect.arrayContaining(['掉進鼻孔了。步子再大一點', '滾到枕頭上了。步子太大，跳過頭了', '往上走掉了。放在鼻尖正下面一點點']));
  });
  it('筆記寫的是真的掉在哪', () => {
    expect(fell('枕頭')).toBe('你只是掉在枕頭上而已。');
    expect(fell('耳朵')).toBe('你只是掉在耳朵裡而已。');
    expect(fell('嘴巴')).toContain('算你運氣好');
  });
  it('停下來的定義：梯度小到看不出來', () => {
    expect(steep(MOUTH)).toBeLessThan(REST);
    expect(placeOf(MOUTH)).toBe('嘴巴');
    expect(placeOf(NOSE)).toBe('');
  });

  it('每次起霧的地方，都有辦法平走三步：一樣高、不會先滑進坑裡', () => {
    /** 每一步盡量伸到 most 那麼遠，往 side 那邊平走三步 */
    const walkable = (from: Pt, side: number, most: number) => {
      let p = from;
      for (let i = 0; i < 3; i++) {
        const [fx, fy] = grad(p);
        const t = Math.atan2(fx * side, -fy * side);
        if (steep(p) <= 0.1 || (i && slide(p))) return false;
        const d = levelReach(p, t, most);
        const to: Pt = [p[0] + d * Math.cos(t), p[1] + d * Math.sin(t)];
        p = levelStep(p, to);
        expect(d).toBeGreaterThan(0.2);
        expect(Math.hypot(p[0] - to[0], p[1] - to[1])).toBeLessThan(0.14);
        expect(height(p)).toBeCloseTo(height(from), 2);
      }
      return true;
    };
    for (const from of STARTS) expect(walkable(from, 1, 0.6) || walkable(from, -1, 0.6), `${from}`).toBe(true);
  });
});
