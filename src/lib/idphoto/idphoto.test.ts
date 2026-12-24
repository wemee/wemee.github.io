import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import faces from './chin.fixture.json';
import { inspect, worst } from './check';
import { chin, cover, cropDpi, crown, fitHead, headRange, measure, spill, tightSides, toImage, toPhoto, whereTo, type Head } from './fit';
import { frameFor } from './finder-view';
import { backdrop, findHead, judgeBackdrop, toGray, type Pixels } from './head';
import { readJpegInfo, setJpegDpi } from './jpeg';
import { createMesh, isFace, SIDE, type Marks } from './marks';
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
  it('拍太近的說得出是哪幾邊；重新對齊救得回來的不算', () => {
    const s = specById('passport');
    const box = { w: 1000, h: 1080 };
    expect(tightSides({ x: 500, y: 445, length: 780, tilt: 0 }, s, box)).toEqual([]);
    expect(tightSides({ x: 500, y: 500, length: 960, tilt: 0 }, s, box)).toContain('top');
    expect(tightSides({ x: 180, y: 445, length: 600, tilt: 0 }, s, box)).toEqual(['left']);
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
  const say = (m: Partial<typeof good>, rest = {}) => worst(inspect(s, { measure: { ...good, ...m }, spill: 0, dpi: 600, backdrop: { light: 240, tint: 4, spread: 8, plain: 0.9, clutter: 0 }, ...rest }))?.say;
  it('都對就不囉唆', () => expect(say({})).toBeUndefined());
  it('一次講一件最要緊的', () => {
    expect(say({ head: 30 })).toBe('頭太小，才 3.0 公分。規定至少 3.2。');
    expect(say({ head: 38 })).toBe('頭太大，3.8 公分。規定最多 3.6。');
    expect(say({ aside: 4 })).toBe('人偏右了，往左一點。');
    expect(say({ tilt: -9 })).toBe('頭歪了 9 度。');
    expect(say({}, { spill: 2 })).toContain('白邊');
    expect(say({}, { backdrop: { light: 150, tint: 4, spread: 8, plain: 0.9, clutter: 0 } })).toBe('背景不夠白。');
    expect(say({}, { backdrop: { light: 240, tint: 4, spread: 8, plain: 0.05, clutter: 0 } })).toContain('背景有東西');
  });
  it('只超過一點點時，不會寫出「3.6 公分，最多 3.6」', () => {
    expect(say({ head: 36.4 })).toBe('頭太大，比規定的 3.6 公分多一點點。');
    expect(say({ head: 31.6 })).toBe('頭太小，比規定的 3.2 公分少一點點。');
    const clash: string[] = [];
    for (const spec of SPECS)
      for (let head = 15; head < 45; head += 0.03) {
        const text = inspect(spec, { measure: { ...good, head }, spill: 0, dpi: 600, backdrop: null })[0].say;
        const [a, b] = text.match(/\d\.\d/g) ?? [];
        if (a === b) clash.push(text);
      }
    expect(clash).toEqual([]);
  });
  it('照片拍太近就叫人換一張，說得出哪邊要留多一點', () => {
    expect(say({}, { spill: 2, tight: ['top', 'right', 'left'] })).toBe('照片拍太近，換一張頭上和兩旁留多一點的。');
    expect(say({}, { spill: 2, tight: ['bottom'] })).toBe('照片拍太近，換一張下巴下面留多一點的。');
  });
  it('兩側有東西只提醒，沒規定背景的不講', () => {
    const beside = (id: string) => inspect(specById(id), { measure: null, spill: 0, dpi: 600, backdrop: { light: 240, tint: 4, spread: 8, plain: 0.9, clutter: 0.2 } }).find((v) => v.id === 'backdrop');
    expect(beside('driver')).toMatchObject({ ok: false, soft: true, say: expect.stringContaining('旁邊') });
    expect(beside('nhi')).toBeUndefined();
  });
  it('線是猜的就不會說過了，超出範圍時照樣退', () => {
    const list = (m = {}) => inspect(s, { measure: { ...good, ...m }, spill: 0, dpi: 600, backdrop: null, guessed: 'chin' });
    expect(worst(list())).toMatchObject({ id: 'head', ok: false, ask: 'chin' });
    expect(worst(list({ head: 38 }))).toMatchObject({ soft: false, say: expect.stringContaining('頭太大') });
    expect(worst(list({ head: 38 }))?.ask).toBeUndefined();
  });
  it('畫質：250 以上算可以，200 到 250 是有點小，200 以下才說會糊', () => {
    const sharp = (dpi: number) => inspect(s, { measure: good, spill: 0, dpi, backdrop: null }).find((v) => v.id === 'sharp')!;
    for (const dpi of [250, 291, 292, 300, 600]) expect(sharp(dpi).ok, String(dpi)).toBe(true);
    for (const dpi of [200, 249]) expect(sharp(dpi), String(dpi)).toMatchObject({ ok: false, soft: true, say: expect.not.stringContaining('糊') });
    expect(sharp(150)).toMatchObject({ ok: false, soft: false, say: expect.stringContaining('會糊') });
  });
  it('背景照每種用途自己的規定退，沒規定的不退', () => {
    const wall = { white: { light: 240, tint: 4, spread: 8, plain: 0.9, clutter: 0 }, grey: { light: 185, tint: 14, spread: 20, plain: 0.9, clutter: 0 }, blue: { light: 110, tint: 80, spread: 20, plain: 0.9, clutter: 0 }, shelf: { light: 150, tint: 30, spread: 90, plain: 0.1, clutter: 0 } };
    const passes = (id: string) => Object.entries(wall).filter(([, backdrop]) => inspect(specById(id), { measure: null, spill: 0, dpi: 600, backdrop }).every((v) => v.ok)).map(([name]) => name);
    for (const id of ['passport', 'id-card', 'us', 'jp-visa', 'cn']) expect(passes(id), id).toEqual(['white']);
    for (const id of ['jp-stay', 'ca']) expect(passes(id), id).toEqual(['white', 'grey']);
    for (const id of ['driver', 'intl-driver', 'schengen']) expect(passes(id), id).toEqual(['white', 'grey', 'blue']);
    for (const id of ['nhi', 'resume']) expect(passes(id), id).toEqual(['white', 'grey', 'blue', 'shelf']);
  });
  it('露牙齒只退有規定的，看不準的不講', () => {
    const turned = (n?: number) => inspect(specById('passport'), { measure: good, spill: 0, dpi: 600, backdrop: null, turned: n }).some((v) => v.id === 'turned');
    expect([turned(0.11), turned(0.147), turned(0.27), turned()]).toEqual([false, true, true, false]);
    const soft = (n: number) => inspect(specById('passport'), { measure: good, spill: 0, dpi: 600, backdrop: null, turned: n }).find((v) => v.id === 'turned')?.soft;
    expect([soft(0.147), soft(0.27)]).toEqual([true, false]); // 稍微轉開只提醒
    const mouth = (id: string, lips: number | null) => inspect(specById(id), { measure: null, spill: 0, dpi: 600, backdrop: null, lips }).find((v) => v.id === 'mouth')?.ok;
    expect(mouth('passport', 0.08)).toBe(false);
    expect(mouth('passport', 0.005)).toBe(true);
    expect(mouth('passport', 0.025)).toBeUndefined();
    expect(mouth('passport', null)).toBeUndefined();
    expect(mouth('driver', 0.08)).toBeUndefined();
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
    const { head, guessed } = findHead(face, portrait([240, 240, 240]));
    expect(guessed).toEqual(['chin']); // 只有臉框、沒有五官，下巴就是猜的
    expect(head.y - head.length / 2).toBeGreaterThan(64);
    expect(head.y - head.length / 2).toBeLessThan(76);
  });
  it('背景太花就承認是猜的', () => expect(findHead(face, portrait([0, 0, 0], true)).guessed).toEqual(['chin', 'crown']));
  it('頭頂被照片切掉，不會把照片邊緣當成頭頂', () => {
    const { data, width, height } = portrait([240, 240, 240]);
    const cut = { data: data.slice(width * 4 * 90), width, height: height - 90 };
    expect(findHead({ ...face, y: face.y - 90 }, cut).guessed).toContain('crown');
  });
  it('背景：白的、暗的、花的分得出來', () => {
    const s = specById('passport');
    const at = { x: 120, y: 150, perMm: 5, turn: 0 };
    const look = (p: Pixels) => judgeBackdrop(p, at, s, { x: 120, y: 130, length: 120, tilt: 0 }, backdrop(p))!;
    expect(look(portrait([240, 240, 240]))).toMatchObject({ tint: 0, spread: 0 });
    expect(look(portrait([240, 240, 240])).plain).toBeGreaterThan(0.8);
    expect(look(portrait([120, 130, 150])).light).toBeLessThan(140);
    expect(look(portrait([0, 0, 0], true)).plain).toBeLessThan(0.3);
  });
  it('肩膀旁邊的旗子看得到，肩膀自己和垂下來的長頭髮不算', () => {
    const s = specById('passport');
    const head: Head = { x: 120, y: 130, length: 120, tilt: 0 };
    const paint = (p: Pixels, color: number[], where: (x: number, y: number) => boolean) => {
      for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (where(x, y)) p.data.set(color, (y * p.width + x) * 4);
      return p;
    };
    const look = (p: Pixels) => judgeBackdrop(p, fitHead(head, s, { w: 240, h: 300 }), s, head)!;
    const wall = () => portrait([90, 140, 200]);
    expect(look(wall()).clutter).toBe(0);
    const flag = look(paint(wall(), [170, 30, 40], (x, y) => y > 110 && y < 180 && x < 66));
    expect(flag.plain).toBeGreaterThan(0.8); // 只看上面兩角的話是素的
    expect(flag.clutter).toBeGreaterThan(0.06);
    expect(look(paint(wall(), [60, 40, 30], (x, y) => y > 110 && y < 185 && Math.abs(x - 120) < 60)).clutter).toBeLessThan(0.02);
    // 背景本來就有漸層
    const shade = wall();
    for (let y = 0; y < 300; y++) for (let x = 0; x < 240; x++) if (shade.data[(y * 240 + x) * 4] === 90) for (let c = 0; c < 3; c++) shade.data[(y * 240 + x) * 4 + c] -= y / 5;
    expect(look(shade).clutter).toBeLessThan(0.02);
  });
  it('灰階尺寸對得上', () => {
    const g = toGray(portrait([255, 255, 255]));
    expect(g.data.length).toBe(g.w * g.h);
    expect(g.data[0]).toBe(255);
  });
});

describe('量下巴', () => {
  const bytes = readFileSync('src/lib/idphoto/facemesh.bin');
  const mesh = createMesh(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer);
  /** 算出來的一張假臉。scripts/idphoto/facemesh.py 用官方的執行環境對同一張圖算過 */
  function drawn(): Float32Array {
    const image = new Float32Array(SIDE * SIDE * 3).fill(0.85);
    const oval = (cx: number, cy: number, rx: number, ry: number, c: number[]) => {
      for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) image.set(c, (y * SIDE + x) * 3);
    };
    oval(96, 60, 46, 44, [0.2, 0.15, 0.12]);
    oval(96, 96, 38, 52, [0.9, 0.72, 0.6]);
    for (const x of [80, 112]) {
      oval(x, 86, 7, 3.5, [1, 1, 1]);
      oval(x, 86, 3, 3, [0.1, 0.08, 0.05]);
      oval(x, 76, 9, 2, [0.2, 0.12, 0.1]);
    }
    oval(96, 104, 5, 4, [0.75, 0.5, 0.42]);
    oval(96, 122, 13, 4, [0.7, 0.25, 0.25]);
    return image;
  }
  const pixelsOf = (rgb: Float32Array): Pixels => {
    const data = new Uint8ClampedArray(SIDE * SIDE * 4).fill(255);
    for (let i = 0; i < SIDE * SIDE; i++) for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(rgb[i * 3 + c] * 255);
    return { data, width: SIDE, height: SIDE };
  };
  it('自己算的和官方執行環境算的一樣', () => {
    const { xy, score } = mesh.read(drawn());
    expect(score).toBeGreaterThan(0.999);
    OFFICIAL.forEach((v, i) => expect(Math.abs(xy[i] - v), `第 ${i} 個數字`).toBeLessThan(0.6)); // 192 裡的 0.6
  });
  it('從一整張圖裡找到下巴尖，框給歪了也找得到；沒有臉就說沒有', () => {
    const image = pixelsOf(drawn()); // 下巴尖畫在 (96, 148)
    const marks = mesh.find(image, { x: 84, y: 88, size: 150, tilt: 0.15 });
    expect(isFace(marks)).toBe(true);
    expect(Math.hypot(marks.at(152).x - 96, marks.at(152).y - 148)).toBeLessThan(9);
    expect(mesh.hunt(pixelsOf(new Float32Array(SIDE * SIDE * 3).fill(0.5)))).toBeNull();
  });
  it(`${faces.length} 張正面照，下巴誤差都在 0.12 公分以內`, () => {
    // 每張：FaceMesh 給的幾個點（額頭到下巴當作 1），和放大照片用眼睛標的下巴尖。照片是真人的，不放進來；怎麼標的見 README
    const errors = faces.map(({ marks, chin: truth }) => {
      const at = Object.fromEntries(Object.entries(marks).map(([id, [x, y]]) => [id, { x: x * 100 + 200, y: y * 100 + 200 }]));
      const blank = { data: new Uint8ClampedArray(400 * 400 * 4).fill(255), width: 400, height: 400 };
      const { head, guessed } = findHead({ score: 1, at: (id: number) => at[id] } as Marks, blank);
      expect(guessed).not.toContain('chin');
      const tip = chin(head);
      const off = (tip.y - 200) * Math.cos(head.tilt) - (tip.x - 200) * Math.sin(head.tilt) - truth * 100;
      return (off / 100) * FOREHEAD_TO_CHIN;
    });
    const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
    expect(Math.max(...errors.map(Math.abs))).toBeLessThan(1.2);
    expect(mean(errors.map(Math.abs))).toBeLessThan(0.5);
    expect(Math.abs(mean(errors))).toBeLessThan(0.2); // 不偏高也不偏低
  });
});
/** 頭印成 3.4 公分時，額頭到下巴大約幾公釐 */
const FOREHEAD_TO_CHIN = 25;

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

/** 官方的 TFLite 執行環境對 drawn() 那張圖的答案，順序同 marks.ts 的 KEEP */
const OFFICIAL = [
  96.22, 50.08, 107.57, 50.8, 117.36, 53.25, 126.6, 57.94, 132.92, 64.26, 136.71, 71.93,
  138.29, 79.87, 138.36, 89.46, 137.47, 98.31, 136.4, 106.98, 134.47, 115.98, 131.4, 125.44,
  127.51, 132.99, 123.23, 138.5, 117.78, 143.43, 113.01, 146.94, 107.69, 150.08, 101.5, 152.44,
  93.79, 153.08, 86.61, 151.59, 81.45, 148.58, 77.47, 144.85, 74.08, 140.89, 70.13, 135.52,
  67.11, 129.87, 64.45, 122.22, 62.27, 112.74, 60.99, 103.88, 60.45, 95.31, 59.79, 86.57,
  59.3, 77.18, 60.28, 69.48, 63.36, 62.21, 68.46, 56.36, 76.23, 52.19, 85.21, 50.31,
  93.89, 119.27, 93.73, 123.68, 80.81, 120.88, 109.91, 122.44, 69.32, 84.43, 84.77, 84.22,
  123.99, 85.92, 107.31, 84.88, 76.97, 82.91, 77.3, 85.68, 115.81, 84.06, 114.87, 86.84,
  92.64, 100.29, 93.56, 130.55, 93.57, 114.28, 78.22, 121.21, 112.37, 123.14,
];
