import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import want from './fixtures.json';
import { crop, flip, hueOf, jitter, type Tile } from './augment';
import { parseFeatures, train } from './fewshot';
import { merge, parseMasks, SEG_NAMES } from './masks';
import { iou, nms } from './nms';
import { REJECTED } from './rejected';
import { normalize, shrink, SmallNet, ZH } from './smallnet';
import { talker, touched } from './talk';
import { createRng } from '@/lib/kit';
import type { CellDef } from '../live/cell';
import { defaults, stopOf } from '../live/params';
import { parseCode } from '../live/parse';
import { columns } from '../live/render';
import { softmax } from '../torch';
import { DOG, parseBoxes, type Size } from '../cells/cv/deep-vision/05-object-detection';
import { layout as cutting, within } from '../cells/cv/deep-vision/06-segmentation';
import { CLASSES, parseTable, stateOf } from '../cells/cv/deep-vision/07-grad-cam';
import { layout as finder, lookingAt, spread, START, THINGS } from '../cells/cv/deep-vision/08-project';

// fixtures.json 是 PyTorch、torchvision、ultralytics 自己算的答案（notebooks/cv/browser/fixtures.py）
const asset = (name: string): ArrayBuffer => {
  const b = readFileSync(`public/lab/cv/deep-vision/${name}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** 兩邊都用這條算式造出同一張假圖 */
const noise = (n: number) => Array.from({ length: n }, (_, i) => (i * 37 + i * i * 11) % 256);

describe('資料增強：和 torchvision 對', () => {
  const tile: Tile = { n: 8, rgb: Uint8ClampedArray.from(noise(192)) };
  // 我們存成 0～255 的整數，torchvision 是浮點數，每一步最多差 1
  const near = (got: Tile, name: keyof typeof want.augment, slack: number) => {
    const worst = Math.max(...want.augment[name].map((v, i) => Math.abs(v - got.rgb[i])));
    expect(worst, name).toBeLessThanOrEqual(slack);
  };
  it('裁切補黑邊、水平翻轉', () => {
    near(crop(tile, 1, -2), 'crop', 0.01);
    near(flip(tile), 'flip', 0.01);
  });
  it('亮度、對比、飽和度、色相', () => {
    near(jitter(tile, { b: 1.3 }), 'bright', 0.51);
    near(jitter(tile, { c: 0.6 }), 'contrast', 0.51);
    near(jitter(tile, { s: 1.4 }), 'sat', 0.51);
    near(jitter(tile, { hue: 0.3 }), 'hue', 0.51);
    near(jitter(tile, { b: 1.2, c: 0.8, s: 1.3, hue: -0.2 }), 'all', 0.6);
  });
  it('紅燈轉三分之一圈變綠燈', () => {
    const red: Tile = { n: 1, rgb: Uint8ClampedArray.from([230, 40, 30]) };
    const [r, g, b] = jitter(red, { hue: 1 / 3 }).rgb;
    expect(g).toBeGreaterThan(r + 100);
    expect(hueOf(r, g, b)).toBeCloseTo(hueOf(230, 40, 30) + 1 / 3, 1);
  });
});

describe('物件偵測：和 ultralytics 對', () => {
  const all = parseBoxes(asset('boxes.bin'));
  const count = (size: Size, conf: number, limit: number) => {
    const out = new Array(16).fill(0);
    nms(all[size], conf, limit).forEach((o, i) => o === i && out[all[size][i].cls]++);
    return out;
  };
  it('每一種 conf、iou，每一類留下的框數都一樣', () => {
    let checked = 0;
    for (const size of ['n', 's', 'm'] as const) {
      for (const [key, counts] of Object.entries(want.yolo[size])) {
        const [conf, limit] = key.split(',').map(Number);
        const got = count(size, conf, limit).slice(0, counts.length);
        const off = got.reduce((n, v, i) => n + Math.abs(v - counts[i]), 0);
        // 它先去重、再把超出照片的框裁齊，我們拿到的是裁齊以後的，貼邊的框會重疊得多一點；iou 到 0.95 才看得出差別
        expect(off, `${size} ${key}：${got} 對 ${counts}`).toBeLessThanOrEqual(limit > 0.9 ? 3 : 0);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
  it('課文的說法：n 在預設值看不到狗，壓到 0.05 才有；s、m 本來就看得到', () => {
    expect(count('n', 0.25, 0.7)[DOG]).toBe(0);
    expect(count('n', 0.06, 0.7)[DOG]).toBe(0);
    expect(count('n', 0.05, 0.7)[DOG]).toBe(1);
    expect(count('s', 0.25, 0.7)[DOG]).toBe(1);
    expect(count('m', 0.25, 0.7)[DOG]).toBe(1);
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    expect(sum(count('n', 0.25, 0.7))).toBe(15);
    expect(sum(count('n', 0.05, 0.7))).toBe(43);
  });
  it('IoU 的手算例子', () => {
    const box = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2, conf: 1, cls: 0 });
    expect(iou(box(0, 0, 10, 10), box(5, 0, 15, 10))).toBeCloseTo(1 / 3);
    expect(iou(box(0, 0, 10, 10), box(10, 0, 20, 10))).toBe(0);
  });
});

describe('分割遮罩', () => {
  const all = parseMasks(asset('masks.bin'), 1024, 768);
  it('解回來的像素數和 YOLO 給的一樣', () => {
    const got = (['x', 'n'] as const).flatMap((m) => all[m].map((q) => [m, SEG_NAMES[q.cls], q.area]));
    const zh: Record<string, string> = { person: '人', bicycle: '腳踏車', motorcycle: '機車', car: '汽車', truck: '卡車', dog: '狗' };
    expect(got).toEqual(want.masks.map(([m, name, area]) => [m, zh[name as string], area]));
  });
  it('大模型有狗；小模型沒有，還把狗算進機車', () => {
    const dog = all.x.find((m) => m.cls === 6)!;
    expect(all.n.some((m) => m.cls === 6)).toBe(false);
    const scooter = all.n.filter((m) => m.cls === 2).sort((a, b) => b.area - a.area)[0];
    const both = dog.bits.reduce((n, v, i) => n + (v & scooter.bits[i]), 0);
    expect(both / dog.area).toBeGreaterThan(0.85);
  });
  it('語意分割：同類的聯集，不會比加總大', () => {
    const people = all.x.filter((m) => m.cls === 0);
    const one = merge(all.x, 0, 1024, 768);
    expect(people.length).toBe(9);
    expect(one.area).toBeLessThanOrEqual(people.reduce((n, m) => n + m.area, 0));
    expect(one.area).toBeGreaterThan(Math.max(...people.map((m) => m.area)));
  });
});

describe('瘦身 CNN：和 PyTorch 對', () => {
  const net = new SmallNet(asset('smallnet.bin'));
  it('同一張假圖，十個 logits 一樣', () => {
    const got = net.forward(Float32Array.from(noise(3072), (v) => (v / 255 - 0.4914) / 0.247));
    want.logits.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 2));
  });
  it('縮成 32×32 是每格取平均', () => {
    const data = new Uint8ClampedArray(64 * 64 * 4);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) data[(y * 64 + x) * 4] = x % 2 ? 200 : 100;
    const out = shrink({ w: 64, h: 64, data }, 0, 0, 64);
    expect(out[0]).toBe(150);
    expect(out[1024]).toBe(0);
    expect(normalize(out)[0]).toBeCloseTo((150 / 255 - 0.4914) / 0.247);
  });
  it('門檻越高退掉越多', () => {
    expect(REJECTED).toHaveLength(100);
    REJECTED.forEach((v, i) => i && expect(v).toBeGreaterThanOrEqual(REJECTED[i - 1]));
    expect(REJECTED[90]).toBeCloseTo(0.447, 2);
  });
});

describe('遷移學習：瀏覽器裡訓練的新頭，和 PyTorch 逐步對', () => {
  for (const [name, file] of [['yes', 'resnet-yes.bin'], ['no', 'resnet-no.bin']] as const) {
    const f = parseFeatures(asset(file));
    it(`${name === 'yes' ? '看過 ImageNet' : '亂數'}的 backbone`, () => {
      for (const k of [1, 5]) {
        const steps = train(f, k, 30);
        for (const ep of ['0', '10', '30'] as const) {
          const [right, dog] = want.few[`${name}-${k}` as keyof typeof want.few][ep];
          const got = steps[Number(ep)].slice(0, 100).reduce((n, g, i) => n + Number(g === Math.floor(i / 10)), 0);
          expect(Math.abs(got - right), `k=${k} ep=${ep}：${got} 對 ${right}`).toBeLessThanOrEqual(1);
          expect(steps[Number(ep)][100]).toBe(dog);
        }
      }
    });
  }
});

describe('Grad-CAM 的便利貼表', () => {
  const t = parseTable(asset('sticky.bin'));
  const names = (s: number) => CLASSES[t.prob(s).indexOf(Math.max(...t.prob(s)))].en;
  it('沒貼：第一名是瑪利諾犬 25.5%，熱區最熱的一格在狗身上', () => {
    expect(names(0)).toBe('malinois');
    expect(t.prob(0)[0]).toBeCloseTo(0.255, 2);
    const cam = t.cam(0, 0);
    const hot = cam.indexOf(1);
    // 狗在 224×224 裡大約是 x 76～162、y 92～140
    const [x, y] = [(hot % 7) * 32 + 16, Math.floor(hot / 7) * 32 + 16];
    expect(x).toBeGreaterThan(70);
    expect(x).toBeLessThan(170);
    expect(y).toBeGreaterThan(80);
    expect(y).toBeLessThan(150);
  });
  it('蓋住狗：改口說速克達', () => {
    expect(names(stateOf(72, 96))).toBe('motor scooter');
    expect(t.prob(stateOf(72, 96))[0]).toBeLessThan(0.01);
  });
  it('一開始貼的角落不影響答案', () => {
    expect(names(stateOf(8, 160))).toBe('malinois');
  });
});

describe('08 堂：拿紅燈考它', () => {
  const net = new SmallNet(asset('smallnet.bin'));
  let photo: { w: number; h: number; data: Uint8ClampedArray };
  beforeAll(async () => {
    const { data, info } = await sharp('public/lab/cv/deep-vision/red-light.webp').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    photo = { w: info.width, h: info.height, data: new Uint8ClampedArray(data) };
  });
  const ask = (x: number, y: number) => {
    const p = softmax(Array.from(net.forward(normalize(shrink(photo, x, y, START.side)))));
    const best = p.indexOf(Math.max(...p));
    return { said: ZH[best], p: p[best], thing: THINGS[lookingAt(x, y, START.side)]?.name };
  };
  it('一開始框著狗，它說是鹿 81%', () => {
    const { said, p, thing } = ask(START.left, START.top);
    expect([thing, said]).toEqual(['狗', '鹿']);
    expect(p).toBeCloseTo(0.81, 1);
  });
  it('用預設的框直接拖到左上角，就是紅燈，它說是船，九成的門檻退得掉', () => {
    for (let y = 0; y <= 48; y += 8) {
      const { said, p, thing } = ask(0, y);
      expect([thing, said], `上邊 ${y}`).toEqual(['紅燈', '船']);
      expect(p).toBeLessThan(0.9);
    }
  });
  it('天空貼著上緣也算天空；磚道它說是鳥；招牌有 98% 的把握說是卡車', () => {
    for (let x = 160; x <= 520; x += 40) expect(ask(x, 0).thing, `左邊 ${x}`).toBe('天空');
    const bricks = [760, 800, 840].flatMap((x) => [480, 530, 580].map((y) => ask(x, y)));
    expect(bricks.every((r) => r.thing === '磚道')).toBe(true);
    expect(bricks.filter((r) => r.said === '鳥').length).toBeGreaterThanOrEqual(7);
    const sign = ask(128, 112);
    expect([sign.thing, sign.said]).toEqual(['招牌', '卡車']);
    expect(sign.p).toBeGreaterThan(0.97);
  });
  it('框太大就什麼都有，不硬說它在看哪一樣', () => {
    expect(lookingAt(0, 0, 768)).toBe(-1);
    expect(lookingAt(300, 560, START.side)).toBe(-1); // 柏油路
  });
});

describe('08 堂：貼在照片上的答案不互相蓋住', () => {
  // 每一樣東西，框從哪些位置看它都算數
  const spots = THINGS.map((_, i) => {
    const at: { x: number; y: number }[] = [];
    for (let x = 0; x <= 872; x += 24) for (let y = 0; y <= 616; y += 24) if (lookingAt(x, y, START.side) === i) at.push({ x: x + 76, y: y + 76 });
    return at;
  });
  // 手機與桌機；「不知道」是最寬的標籤
  it.each([[358, 293, 52, 20], [848, 420, 61, 26]])('照片區 %i×%i', (w, h, tw, th) => {
    const { k, pw, ph } = finder(w, h);
    const rng = createRng(8);
    const far: number[] = [];
    for (let run = 0; run < 300; run++) {
      const home = rng.shuffle(spots.filter((s) => s.length)).slice(0, run % 2 ? 6 : 14).map((s) => rng.pick(s)).map((p) => ({ x: p.x * k, y: p.y * k }));
      const tags = spread(home.map((p) => ({ ...p, w: tw, h: th })), pw, ph);
      tags.forEach((a, i) => {
        if (run % 2) far.push(Math.hypot(a.x - home[i].x, a.y - home[i].y));
        for (const b of tags.slice(i + 1)) expect(Math.abs(a.x - b.x) >= tw || Math.abs(a.y - b.y) >= th, `第 ${run} 次`).toBe(true);
      });
    }
    // 考六樣的時候，九成的標籤挪不到一個字高
    expect(far.sort((a, b) => a - b)[Math.floor(far.length * 0.9)]).toBeLessThan(16);
  });
  it('不擠的時候留在原位', () => {
    expect(spread([{ x: 40, y: 40, w: 50, h: 20 }, { x: 140, y: 40, w: 50, h: 20 }], 258, 193)).toEqual([{ x: 40, y: 40, w: 50, h: 20 }, { x: 140, y: 40, w: 50, h: 20 }]);
  });
});

describe('06 堂：抱出來的東西不會整片躲到說明字後面', () => {
  // 狗、和九個人併成的一大片
  for (const art of [{ x: 378, y: 304, w: 308, h: 186 }, { x: -14, y: 120, w: 820, h: 660 }]) {
    for (const [w, h] of [[848, 384], [700, 300], [358, 280]]) {
      it(`${art.w}×${art.h} 在 ${w}×${h}`, () => {
        const { wide, k, pw, ph } = cutting(w, h);
        const at = within(art, 9999, 9999, w, h);
        const middle = (art.y + at.dy + art.h / 2) * k;
        const right = (art.x + at.dx + art.w / 2) * k;
        expect(right).toBeGreaterThan(pw * 0.9);
        expect(middle).toBeLessThan(wide ? h - 112 : ph);
        // 沒動就留在原位
        const still = within(art, 0, 0, w, h);
        expect(still.dx).toBeCloseTo(0);
        expect(still.dy).toBeCloseTo(0);
      });
    }
  }
});

describe('示範到一半被接手', () => {
  const setup = () => {
    const cell = document.createElement('section');
    cell.className = 'cell';
    const el = cell.appendChild(document.createElement('div'));
    const out = { el, values: { depth: 1 }, say: vi.fn(), signal: new AbortController().signal };
    return { cell, out, say: talker(out as any) };
  };
  it('值停在半路：一碰就把那句發現補上，只補一次', () => {
    const { cell, out, say } = setup();
    out.values = { depth: 3 };
    say('九張全是狗');
    out.say.mockClear();
    cell.dispatchEvent(new Event('pointerdown'));
    cell.dispatchEvent(new Event('pointerdown'));
    expect(out.say.mock.calls).toEqual([['九張全是狗']]);
  });
  it('還沒示範、或示範完回到原位：邀請句留著', () => {
    const { cell, out, say } = setup();
    say('它框了人和機車');
    out.say.mockClear();
    cell.dispatchEvent(new Event('pointerdown'));
    expect(out.say).not.toHaveBeenCalled();
  });
  it('示範不算碰過', () => {
    const { cell, out } = setup();
    expect(touched(out)).toBe(false);
    cell.dataset.touched = '';
    expect(touched(out)).toBe(true);
  });
});

describe('手機：選單裡的每個選項都放得進一行', () => {
  // 黃字自己不折行，太長就會把整頁撐寬
  const cells = import.meta.glob<{ default: CellDef<any> }>('../cells/cv/deep-vision/*.ts', { eager: true });
  /** 360px 寬的手機扣掉左右留白，15px 等寬字放得下幾個 */
  const PHONE = 36;
  it.each(Object.keys(cells))('%s', (file) => {
    const { code, params } = cells[file].default;
    for (const [name, p] of Object.entries(params as Record<string, any>)) {
      if (p.kind !== 'pick') continue;
      const line = code.split('\n').find((l) => l.includes(`[[${name}]]`))!;
      const indent = line.length - line.trimStart().length - (code.match(/^\n( *)/)?.[1].length ?? 0);
      for (const o of p.options) {
        const shown = p.show(o, { ...defaults(params), [name]: o });
        expect(indent + 2 + shown.length, shown).toBeLessThanOrEqual(PHONE);
      }
    }
  });
});

describe('手機：一根手指拖一次，數字就到得了兩端', () => {
  // live/mount.ts：離螢幕邊不到 74px，路就壓成 64px。剩下的比這還短，拖到螢幕邊也到不了底
  const cells = import.meta.glob<{ default: CellDef<any> }>('../cells/cv/deep-vision/*.ts', { eager: true });
  /** 15px 等寬字一格 9px，左右留白 16px，手機上的數字至少 28px 寬，黃字前後都可以折行 */
  const places = ({ code, params }: CellDef<any>, screen: number) => {
    const at: Record<string, { left: number; right: number }> = {};
    for (const { indent, pieces } of parseCode(code, params)) {
      let x = 16 + indent * 9;
      const runs = pieces.flatMap((p) => p.runs).filter((r) => r.kind !== 'com');
      // 空白以外的地方不折行，除非碰到黃字
      const atoms = runs.reduce<{ text: string; slot?: string }[]>((all, r) => {
        const last = all.at(-1);
        if (r.slot || !last || last.slot) all.push({ text: r.text, slot: r.slot });
        else last.text += r.text;
        return all;
      }, []);
      for (const { text, slot } of atoms) {
        for (const word of slot ? [text] : text.match(/\S*\s*/g)!.filter(Boolean)) {
          const px = Math.max(slot && params[slot].kind === 'num' ? 28 : 0, columns(word.trimEnd()) * 9);
          if (x + px > screen - 16) x = 16 + (indent + 2) * 9;
          if (slot) at[slot] ??= { left: x, right: x + px };
          x += px + (word.length - word.trimEnd().length) * 9;
        }
      }
    }
    return at;
  };
  const check = (def: CellDef<any>, screen: number, names: string[]) => {
    const at = places(def, screen);
    for (const name of names) {
      const p = def.params[name];
      const from = stopOf(p, p.value);
      for (const [side, room, steps] of [['左', at[name].left, from], ['右', screen - at[name].right, p.stops.length - 1 - from]] as const) {
        if (steps) expect(room, `${name} 往${side}，螢幕寬 ${screen}`).toBeGreaterThan(64 * (1 - 0.5 / steps) + 4);
      }
    }
  };
  it.each(Object.keys(cells))('%s', (file) => {
    const def = cells[file].default;
    check(def, 390, Object.keys(def.params).filter((k) => def.params[k].kind === 'num'));
  });
  // 每種寬度折行的地方都不一樣，390 可以不代表 402 可以
  it.each([360, 375, 393, 402, 412, 430])('邀請句要人拖的那幾個，%i 寬也行', (screen) => {
    for (const [lesson, name] of [['01-images-as-tensors', 'n'], ['02-cnn-cifar', 'depth'], ['03-transfer-learning', 'epochs'], ['04-data-augmentation', 'hue'], ['05-object-detection', 'conf']]) {
      check(cells[`../cells/cv/deep-vision/${lesson}.ts`].default, screen, [name]);
    }
  });
});
