import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inspect, worst } from './check';
import { chin, cover, cropDpi, crown, fitHead, headRange, measure, spill, toImage, toPhoto, whereTo, type Head } from './fit';
import { frameFor } from './finder-view';
import { backdrop, findHead, judgeBackdrop, toGray, type Pixels } from './head';
import { readJpegInfo, setJpegDpi } from './jpeg';
import { calibrate, layoutSheet, px, RULER_BAND, sheetPixels } from './layout';
import { cmText, customSpec, PAPERS, paperById, specById, SPECS } from './specs';

const lab = paperById('lab');
const ibon = paperById('ibon');
const a4 = paperById('a4');

describe('規格照官方原文', () => {
  // 這張表是從官方頁面另外抄的一份，跟 specs.ts 對帳用。改之前先看 specs.ts 裡的 source
  const official: Record<string, { mm: [number, number]; head?: [number, number] }> = {
    passport: { mm: [35, 45], head: [32, 36] },
    'id-card': { mm: [35, 45], head: [32, 36] },
    us: { mm: [50.8, 50.8], head: [25, 35] },
    'jp-visa': { mm: [35, 45] },
    'jp-stay': { mm: [30, 40], head: [22, 28] },
    schengen: { mm: [35, 45], head: [32, 36] },
    cn: { mm: [33, 48], head: [28, 33] },
    ca: { mm: [35, 45], head: [31, 36] },
  };
  for (const [id, { mm, head }] of Object.entries(official)) {
    it(id, () => {
      const s = specById(id);
      expect(s.id).toBe(id);
      expect([s.w, s.h]).toEqual(mm);
      expect(s.head).toEqual(head);
      expect(s.source.url).toMatch(/^https:\/\//);
    });
  }
  it('官方沒寫公分的，畫面上要說是通用尺寸', () => {
    for (const s of SPECS) if (!official[s.id]) expect(s.loose, s.id).toMatch(/公分|通用/);
    expect(cmText(specById('driver'))).toBe('2.8×3.5');
    expect(cmText(specById('resume'))).toBe('4.2×4.7');
    expect(cmText(specById('us'))).toBe('5.1×5.1');
  });
  it('建議的位置本身就合格', () => {
    for (const s of SPECS) {
      const image = { w: 4000, h: 5000 };
      const head: Head = { x: 2000, y: 2200, length: 1300, tilt: 0 };
      const m = measure(head, fitHead(head, s, image), s);
      const [min, max] = headRange(s);
      expect(m.head, s.id).toBeGreaterThanOrEqual(min);
      expect(m.head, s.id).toBeLessThanOrEqual(max);
      expect(m.top, s.id).toBeGreaterThan(1.5);
      expect(m.bottom, s.id).toBeGreaterThan(2);
      expect(inspect(s, { measure: m, spill: 0, dpi: 600, backdrop: null }).filter((v) => !v.ok), s.id).toEqual([]);
    }
  });
});

describe('對齊', () => {
  const image = { w: 3000, h: 4000 };
  const head: Head = { x: 1480, y: 1500, length: 1000, tilt: 0.12 };
  it('兩個座標換來換去不會跑掉，歪的頭會轉正', () => {
    const s = specById('passport');
    const v = fitHead(head, s, image);
    const back = toPhoto(v, s, toImage(v, s, { x: 7, y: 31 }));
    expect(back.x).toBeCloseTo(7);
    expect(back.y).toBeCloseTo(31);
    const [a, b] = [toPhoto(v, s, crown(head)), toPhoto(v, s, chin(head))];
    expect(a.x).toBeCloseTo(17.5);
    expect(b.x).toBeCloseTo(17.5);
    expect(a.y).toBeCloseTo(4);
    expect(b.y - a.y).toBeCloseTo(34);
  });
  it('換一輪用途再換回來，裁切一模一樣', () => {
    const first = fitHead(head, specById('passport'), image);
    for (const s of SPECS) fitHead(head, s, image);
    expect(fitHead(head, specById('passport'), image)).toEqual(first);
  });
  it('照片拍得太緊時留在規定範圍內，框不跑出照片', () => {
    const s = specById('passport');
    const tight: Head = { x: 500, y: 445, length: 780, tilt: 0 };
    const box = { w: 1000, h: 1080 };
    const v = fitHead(tight, s, box);
    expect(spill(v, s, box)).toBeLessThan(0.3);
    expect(measure(tight, v, s).head).toBeLessThanOrEqual(36);
  });
  it('原圖不夠大會算出真正的 DPI', () => {
    const s = specById('passport');
    expect(cropDpi(cover(s, { w: 350, h: 450 }))).toBeCloseTo(254);
  });
});

describe('鏡頭前怎麼坐', () => {
  const s = specById('passport');
  const at = (d: Partial<Head>, image = { w: 1280, h: 960 }) => whereTo({ x: image.w / 2, y: image.h * 0.47, length: 620, tilt: 0, ...d }, s, image);
  it('一句話講出該往哪動', () => {
    expect(at({})).toBeNull();
    expect(at({ length: 850 })).toBe('back');
    expect(at({ length: 300 })).toBe('near');
    expect(at({ y: 320 })).toBe('down');
    expect(at({ y: 700 })).toBe('up');
    expect(at({ x: 200 })).toBe('right');
    expect(at({ x: 1100 })).toBe('left');
  });
  it('放行的一定裁得滿：每種用途、橫的直的鏡頭都一樣', () => {
    let passed = 0;
    for (const spec of SPECS)
      for (const image of [{ w: 1280, h: 960 }, { w: 1280, h: 720 }, { w: 720, h: 1280 }])
        for (let x = 0.2; x < 0.85; x += 0.1)
          for (let y = 0.2; y < 0.85; y += 0.1)
            for (let k = 0.2; k < 1; k += 0.1) {
              const head = { x: image.w * x, y: image.h * y, length: image.h * k, tilt: 0 };
              if (whereTo(head, spec, image)) continue;
              passed++;
              expect(spill(fitHead(head, spec, image), spec, image)).toBeLessThan(0.3);
            }
    expect(passed).toBeGreaterThan(200);
  });
});

describe('排版', () => {
  it('張數', () => {
    const n = (id: string, paper = lab) => layoutSheet(specById(id), paper).cells.length;
    expect(n('passport')).toBe(8);
    expect(n('driver')).toBe(12);
    expect(n('us')).toBe(2);
    expect(n('resume')).toBe(6);
    expect(n('jp-stay')).toBe(9);
    expect(n('passport', ibon)).toBe(6);
    expect(n('passport', a4)).toBeGreaterThanOrEqual(28);
    const [p, q] = layoutSheet(specById('driver'), a4).cells;
    expect(q.x - p.x - (p.turned ? 35 : 28)).toBeCloseTo(2); // A4 夠大，縫一定留著
  });

  const kinds = [...SPECS, customSpec(15, 15), customSpec(50, 70), customSpec(90, 90), customSpec(89, 60)];
  it('不出紙、不重疊、不蓋到尺，量出來是 8–12 公分都一樣', () => {
    for (const paper of PAPERS)
      for (const spec of kinds)
        for (const measured of [80, 92, 96, 100, 104, 120]) {
          const s = layoutSheet(spec, paper, measured);
          const label = `${spec.name} ${paper.id} ${measured}`;
          const boxes = s.cells.map((c) => ({ l: c.x, t: c.y, r: c.x + (c.turned ? s.h : s.w), b: c.y + (c.turned ? s.w : s.h) }));
          const e = 1e-6;
          const outside = boxes.filter((b) => b.l < -e || b.t < -e || b.r > paper.w + e || b.b > paper.h - RULER_BAND + e);
          // 上百張兩兩都比，所以先算完再一次 expect
          const clash = boxes.filter((p, i) => boxes.slice(i + 1).some((q) => p.r > q.l + e && q.r > p.l + e && p.b > q.t + e && q.b > p.t + e));
          expect({ outside, clash }, label).toEqual({ outside: [], clash: [] });
          expect(s.ruler.x, label).toBeGreaterThan(0);
          expect(s.ruler.x + s.ruler.length, label).toBeLessThan(paper.w);
        }
  });
  it('每一種用途在每一種紙上都至少有一張', () => {
    for (const paper of PAPERS) for (const spec of SPECS) expect(layoutSheet(spec, paper).cells.length, `${spec.id} ${paper.id}`).toBeGreaterThan(0);
  });
  it('印表機縮成 0.93 倍，量完填回去就是真正的大小', () => {
    const shrink = 0.93;
    const spec = specById('passport');
    const first = layoutSheet(spec, ibon);
    const seen = first.ruler.length * shrink;
    const next = layoutSheet(spec, ibon, seen);
    expect(next.w * shrink).toBeCloseTo(35);
    expect(next.h * shrink).toBeCloseTo(45);
    expect(next.ruler.length * shrink).toBeCloseTo(100);
  });
  it('亂填的量尺結果不會把相紙弄壞', () => {
    expect(calibrate(NaN)).toBe(1);
    expect(calibrate(1)).toBe(1.25);
    expect(calibrate(9999)).toBeCloseTo(100 / 120);
  });
  it('輸出像素：4×6 是 1800×1200，ibon 是 14×9.2 公分', () => {
    expect(sheetPixels(lab)).toEqual({ w: 1800, h: 1200 });
    expect(sheetPixels(ibon)).toEqual({ w: 1654, h: 1087 });
    expect(sheetPixels(a4)).toEqual({ w: 3508, h: 2480 });
    expect(Math.round(px(35))).toBe(413);
    expect(Math.round(px(45))).toBe(531);
  });
});

describe('退件官', () => {
  const s = specById('passport');
  const good = { head: 34, top: 4, bottom: 7, aside: 0, tilt: 0, eyes: 24 };
  const say = (m: Partial<typeof good>, rest = {}) => worst(inspect(s, { measure: { ...good, ...m }, spill: 0, dpi: 600, backdrop: { light: 240, tint: 4, spread: 8, plain: 0.9 }, ...rest }))?.say;
  it('都對就不囉唆', () => expect(say({})).toBeUndefined());
  it('一次講一件最要緊的', () => {
    expect(say({ head: 30 })).toBe('頭太小，才 3.0 公分。規定至少 3.2。');
    expect(say({ head: 38 })).toBe('頭太大，3.8 公分。規定最多 3.6。');
    expect(say({ aside: 4 })).toBe('人偏右了，往左一點。');
    expect(say({ tilt: -9 })).toBe('頭歪了 9 度。');
    expect(say({}, { spill: 2 })).toContain('白邊');
    expect(say({}, { dpi: 150 })).toContain('150 DPI');
    expect(say({}, { backdrop: { light: 150, tint: 4, spread: 8, plain: 0.9 } })).toBe('背景不夠白。');
    expect(say({}, { backdrop: { light: 240, tint: 4, spread: 8, plain: 0.05 } })).toContain('背景有東西');
  });
  it('範圍邊界上算合格', () => {
    expect(say({ head: 32 })).toBeUndefined();
    expect(say({ head: 36 })).toBeUndefined();
  });
});

describe('找頭', () => {
  /** 素色背景上一顆橢圓的頭，肩膀接在下面 */
  function portrait(bg: [number, number, number], noisy = false): Pixels {
    const [w, h] = [240, 300];
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const inHead = ((x - 120) / 45) ** 2 + ((y - 130) / 60) ** 2 < 1;
        const body = y > 180 && Math.abs(x - 120) < 90;
        const c = inHead ? [60, 40, 30] : body ? [30, 30, 60] : noisy ? [(x * 53 + y * 97) % 255, (x * 31 + y * 17) % 255, (x * 7 + y * 71) % 255] : bg;
        data.set([...c, 255], (y * w + x) * 4);
      }
    return { data, width: w, height: h };
  }
  const face = { x: 120, y: 140, size: 90, tilt: 0, score: 100 };
  it('素色背景量得到頭頂', () => {
    const { head, sure } = findHead(face, portrait([240, 240, 240]));
    expect(sure).toBe(true);
    expect(head.y - head.length / 2).toBeGreaterThan(64);
    expect(head.y - head.length / 2).toBeLessThan(76);
  });
  it('背景太花就承認是猜的', () => expect(findHead(face, portrait([0, 0, 0], true)).sure).toBe(false));
  it('背景：白的、暗的、花的分得出來', () => {
    const s = specById('passport');
    const at = { x: 120, y: 150, perMm: 5, turn: 0 };
    const look = (p: Pixels) => judgeBackdrop(p, at, s, backdrop(p))!;
    expect(look(portrait([240, 240, 240]))).toMatchObject({ tint: 0, spread: 0 });
    expect(look(portrait([240, 240, 240])).plain).toBeGreaterThan(0.8);
    expect(look(portrait([120, 130, 150])).light).toBeLessThan(140);
    expect(look(portrait([0, 0, 0], true)).plain).toBeLessThan(0.3);
  });
  it('灰階尺寸對得上', () => {
    const g = toGray(portrait([255, 255, 255]));
    expect(g.data.length).toBe(g.w * g.h);
    expect(g.data[0]).toBe(255);
  });
});

describe('JPEG 的 DPI', () => {
  const frame = [0xff, 0xc0, 0, 17, 8, 0x04, 0xb0, 0x07, 0x08, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const jfif = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  it('有 JFIF 檔頭就改，沒有就補', () => {
    for (const body of [[...jfif, ...frame], frame]) {
      const out = setJpegDpi(new Uint8Array([0xff, 0xd8, ...body]), 300);
      expect(readJpegInfo(out)).toEqual({ w: 1800, h: 1200, dpi: 300 });
    }
  });
  it('不是 JPEG 就不要亂寫', () => expect(() => setJpegDpi(new Uint8Array([1, 2, 3]), 300)).toThrow());
});

it('取景框照規格的比例，不出畫面', () => {
  for (const s of [...SPECS, customSpec(90, 15), customSpec(15, 90)])
    for (const [w, h, l, r] of [[390, 352, 44, 98], [438, 440, 64, 112]]) {
      const f = frameFor(s, w, h, l, r, 16);
      expect(f.w / f.h).toBeCloseTo(s.w / s.h);
      expect(f.x).toBeGreaterThanOrEqual(l - 0.01);
      expect(f.x + f.w).toBeLessThanOrEqual(w - r + 0.01);
      expect(f.h).toBeLessThanOrEqual(h);
    }
});

it('特粗字體的子集檔在，而且夠小', () => {
  const file = 'public/fonts/noto-black-id-photo.woff2';
  expect(existsSync(file)).toBe(true);
  expect(readFileSync(file).length).toBeLessThan(90_000);
});
