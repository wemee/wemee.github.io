import { beforeEach, describe, expect, it } from 'vitest';
import { worksByArea } from '@/data/works';
import { CLAUSES, SPOTS } from '@/components/tools/wall/layout';
import { OUTLINES } from '@/components/tools/wall/outlines';
import { SHEET, THINGS, shadeOf, silKey } from '@/components/tools/wall/things';
import { looksLikeScribble } from '@/components/tools/wall/peek';
import { isStale, pack, unpack } from './handoff';
import { kindOf, kindOfText, maybeTakes, whoTakes, type Kind } from './kinds';
import { ago, recent, touch } from './recent';
import { createSwing, isStill, pushSwing, stepSwing } from './swing';

const ids = worksByArea('tool').map((w) => w.id);

describe('洞洞板', () => {
  it('works.ts 的每個工具都有一個洞、一張圖，沒有多的', () => {
    expect(SPOTS.map((s) => s.id).sort()).toEqual([...ids].sort());
    expect(Object.keys(THINGS).sort()).toEqual([...ids].sort());
  });

  it('掛鉤插在洞裡，標籤的邊落在兩排洞中間，而且在東西下面', () => {
    for (const { id, x, y, label } of SPOTS) {
      expect([id, Number.isInteger(x), Number.isInteger(y), label % 1]).toEqual([id, true, true, 0.5]);
      expect(y + THINGS[id].h / 40, id).toBeLessThan(label);
    }
  });

  it('說明在桌機上排得進兩行，亮起來的那句排得進一行', () => {
    // 牆上一行放得下 13 個全形字；英數大約是 0.6 個
    const width = (text: string) => [...text].reduce((n, c) => n + (c.charCodeAt(0) < 0x2e80 ? 0.6 : 1), 0);
    for (const { id, blurb } of worksByArea('tool')) {
      const clauses = blurb.split(CLAUSES);
      const best = Math.min(...clauses.map((_, i) => Math.max(width(clauses.slice(0, i).join('')), width(clauses.slice(i).join('')))));
      expect(best, `${id} 的 blurb 太長：從標點斷成兩行後，每行不能超過 13 個字`).toBeLessThanOrEqual(13);
    }
    for (const kind of ['image', 'heic', 'tiff', 'svg', 'text', 'url', 'number'] as Kind[]) {
      for (const { id, does } of [...whoTakes(kind, { qr: true, scribble: true, length: 9 }), ...whoTakes(kind)]) {
        expect(width(does), `${id}：${does}`).toBeLessThanOrEqual(12);
      }
    }
  });

  it('剪影改過就要重描（node src/components/tools/wall/outline.mjs）', () => {
    for (const [id, sil] of [...ids.map((i) => [i, THINGS[i].sil]), ['yours', SHEET]]) {
      expect([id, OUTLINES[id]?.key]).toEqual([id, silKey(sil)]);
      expect(OUTLINES[id].line, id).toMatch(/^M[-\d. lMz]+z$/);
    }
  });

  it('影子是單色，而且不含只在正面看得到的細節', () => {
    for (const id of ids) {
      const shade = shadeOf(THINGS[id].art);
      const colors = new Set([...shade.matchAll(/(?:fill|stroke)="(#[^"]+)"/g)].map((m) => m[1]));
      expect([...colors], id).toEqual(['#1c1a2b']);
      expect(shade, id).not.toMatch(/<text|<!--/);
      // 拿掉細節時不能把別的標籤切斷
      expect(shade.match(/<g[\s>]/g)?.length ?? 0, id).toBe(shade.match(/<\/g>/g)?.length ?? 0);
    }
  });
});

describe('kinds：這個東西誰會處理', () => {
  it.each<[string, string, Kind]>([
    ['IMG_2041.HEIC', '', 'heic'],
    ['IMG_2041.HEIC', 'image/heic', 'heic'],
    ['掃描.tif', '', 'tiff'],
    ['大頭照.JPG', 'image/jpeg', 'image'],
    ['', 'image/png', 'image'],
    ['', 'image/heif', 'heic'],
    ['logo.svg', 'image/svg+xml', 'svg'],
    ['筆記.md', '', 'text'],
    ['備份.html', 'text/html', 'text'],
    ['資料.json', 'application/json', 'text'],
    ['報告.pdf', 'application/pdf', 'other'],
    ['IMG_0001.CR2', 'image/x-canon-cr2', 'other'],
    ['沒有副檔名', '', 'other'],
  ])('%s（%s）→ %s', (name, type, kind) => {
    expect(kindOf({ name, type })).toBe(kind);
  });

  it.each<[string, Kind]>([
    ['https://wemee.github.io/tools/', 'url'],
    ['  www.example.com/a?b=1  ', 'url'],
    ['看這個 https://example.com', 'text'],
    ['4242 4242 4242 4242', 'number'],
    ['4242-4242-4242-4242', 'number'],
    ['A123456789', 'number'],
    ['A800000014', 'number'], // 新式居留證
    ['F900000000', 'number'],
    ['A312345678', 'text'],
    ['04595257', 'number'], // 統編
    ['04595258', 'text'], // 檢查碼不對
    ['20261224', 'text'],
    ['20261225', 'text'], // 檢查碼剛好對，可是像日期
    ['20261325', 'text'],
    ['0912345678', 'text'],
    ['2026-12-24', 'text'],
    ['買牛奶', 'text'],
  ])('文字「%s」→ %s', (text, kind) => {
    expect(kindOfText(text)).toBe(kind);
  });

  const takers = (kind: Kind, hint = {}) => whoTakes(kind, hint).map((t) => t.id);

  it('推薦的都是真的有的工具，而且說得出會做什麼', () => {
    for (const kind of ['image', 'heic', 'tiff', 'svg', 'text', 'url', 'number', 'other'] as Kind[]) {
      for (const hint of [{}, { qr: true, scribble: true }, { qr: false, scribble: true }, { length: 20 }]) {
        const list = whoTakes(kind, hint);
        expect(new Set(list.map((t) => t.id)).size).toBe(list.length);
        for (const t of list) {
          expect(ids).toContain(t.id);
          expect(t.does.length).toBeGreaterThan(3);
        }
      }
    }
  });

  it('圖片：掃到 QR 就排第一，確定沒有就不亮；像手寫字才亮數字辨識', () => {
    expect(takers('image')).toContain('qrcode');
    expect(takers('image', { qr: true })[0]).toBe('qrcode');
    expect(takers('image', { qr: false })).toEqual(['image-lab', 'id-photo']);
    expect(takers('image', { qr: false, scribble: true })).toContain('digit-recognition');
    expect(takers('other')).toEqual([]);
  });

  it('還拖在手上：瀏覽器說多少就猜多少', () => {
    const maybe = (...types: string[]) => maybeTakes(types).map((t) => t.id);
    expect(maybe('image/png')).toEqual(['image-lab', 'id-photo', 'qrcode']);
    expect(maybe('application/pdf', 'text/plain')).toEqual(['notepad', 'todo']);
    expect(maybe('application/pdf', '')).toContain('image-lab'); // 空的多半是 HEIC
    expect(maybe('application/pdf')).toEqual([]);
    expect(maybe()).toEqual(['image-lab', 'id-photo', 'qrcode', 'notepad', 'todo']); // Safari 什麼都不說
  });

  it('文字太長就不推薦做成 QR 碼', () => {
    expect(takers('text', { length: 40 })).toEqual(['notepad', 'todo', 'qrcode']);
    expect(takers('text', { length: 5000 })).toEqual(['notepad', 'todo']);
  });
});

describe('looksLikeScribble', () => {
  const image = (pixel: (i: number) => [number, number, number]) => {
    const data = new Uint8ClampedArray(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) data.set([...pixel(i), 255], i * 4);
    return { data };
  };
  it('白紙黑字、黑板白字都算；照片、整片白不算', () => {
    expect(looksLikeScribble(image((i) => (i % 10 === 0 ? [20, 20, 20] : [250, 250, 250])))).toBe(true);
    expect(looksLikeScribble(image((i) => (i % 10 === 0 ? [240, 240, 240] : [15, 15, 20])))).toBe(true);
    expect(looksLikeScribble(image(() => [255, 255, 255]))).toBe(false);
    expect(looksLikeScribble(image((i) => [i % 256, 120, 40]))).toBe(false);
  });
});

describe('handoff：打包與拆開', () => {
  it('檔名、型別、日期、內容一個都不少', async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    const file = new File([bytes], '身分證 正面.HEIC', { type: '', lastModified: 1766505600000 });
    const parcel = await pack('k', 'image-lab', { files: [file, file] }, 1000);
    // 能不能原樣進出 IndexedDB，看的就是 structuredClone
    const { files, text } = unpack(structuredClone(parcel));
    expect(text).toBe('');
    expect(files).toHaveLength(2);
    expect([files[0].name, files[0].type, files[0].lastModified]).toEqual(['身分證 正面.HEIC', '', 1766505600000]);
    expect(new Uint8Array(await files[0].arrayBuffer())).toEqual(bytes);
  });

  it('五分鐘後過期，壞掉的時間也算過期', () => {
    expect(isStale({ at: 0 }, 299_999)).toBe(false);
    expect(isStale({ at: 0 }, 300_000)).toBe(true);
    expect(isStale({ at: NaN }, 0)).toBe(true);
  });
});

describe('recent', () => {
  beforeEach(() => localStorage.removeItem('wemee:tools:recent'));

  it('新到舊，同一支只留最後一次', () => {
    touch('todo', 1000);
    touch('qrcode', 2000);
    touch('todo', 3000);
    expect(recent()).toEqual([{ id: 'todo', at: 3000 }, { id: 'qrcode', at: 2000 }]);
  });

  it('存檔壞掉就當沒有，不會丟錯', () => {
    for (const broken of ['[1,2]', 'null', '{"a":"昨天"}', '{']) {
      localStorage.setItem('wemee:tools:recent', broken);
      expect(recent()).toEqual([]);
    }
  });

  it('時間說法照日曆算', () => {
    const noon = new Date(2026, 11, 24, 12, 0).getTime();
    const H = 3_600_000;
    expect(ago(noon - 20_000, noon)).toBe('剛剛');
    expect(ago(noon - 20 * 60_000, noon)).toBe('20 分鐘前');
    expect(ago(noon - 5 * H, noon)).toBe('5 小時前');
    expect(ago(noon - 13 * H, noon)).toBe('昨天');
    expect(ago(noon - 3 * 24 * H, noon)).toBe('3 天前');
  });
});

describe('swing', () => {
  const run = (s: ReturnType<typeof createSwing>, seconds: number, each = () => {}) => {
    for (let i = 0; i < seconds * 60; i++) {
      stepSwing(s, 1 / 60);
      each();
    }
  };

  it('不管多用力，都不會甩超過 30 度，也不會越甩越大', () => {
    for (const period of [0.95, 1.6]) {
      const s = createSwing(period);
      for (let i = 0; i < 20; i++) pushSwing(s, 500);
      let widest = 0;
      run(s, 3, () => (widest = Math.max(widest, Math.abs(s.angle), Math.abs(s.lag))));
      expect(widest).toBeLessThanOrEqual(30);
    }
  });

  it('推一下會慢慢停在原位，停了才算停', () => {
    const s = createSwing(1.3);
    pushSwing(s, 90);
    expect(isStill(s)).toBe(false);
    run(s, 2);
    expect(isStill(s)).toBe(false); // 兩秒還在晃，才有重量
    run(s, 7);
    expect(isStill(s)).toBe(true); // 尾巴不能拖太長，迴圈要能停
  });

  it('擺動週期就是設定的秒數（誤差 3% 內）', () => {
    const s = createSwing(1.2);
    s.angle = 20;
    const crossings: number[] = [];
    let before = s.angle;
    for (let i = 1; i < 600 && crossings.length < 5; i++) {
      stepSwing(s, 1 / 60);
      if (before > 0 && s.angle <= 0) crossings.push(i / 60);
      before = s.angle;
    }
    const period = (crossings[4] - crossings[0]) / 4;
    expect(Math.abs(period - 1.2)).toBeLessThan(0.036);
  });

  it('掛歪的輕輕掃過還是歪的，推一把才會正', () => {
    const s = createSwing(1.3, -7);
    pushSwing(s, 6);
    run(s, 16);
    expect(s.angle).toBeCloseTo(-7, 0);
    pushSwing(s, 30);
    run(s, 16);
    expect(s.angle).toBeCloseTo(0, 0);
  });
});
