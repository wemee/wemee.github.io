import { describe, expect, it } from 'vitest';
import { contentOf, readWifi, wifiText } from './content';
import { capacity, damage, settle } from './damage';
import { encode, LEVELS, QUIET, type Level } from './encode';
import { pixelsPerModule, runs, toSvg } from './output';
import { DEMO } from '@/pages/tools/qrcode/_demo';
import { readPhoto } from './read';
import { jsQR, paint, PX, read, reading, sameAsVendor, swept } from './vendor';

describe('產生', () => {
  const samples = [
    'https://wemee.github.io/tools/qrcode/',
    '你好，挫屎勇',
    '繁體字、emoji 👋🏽、한국어 混在一起',
    '0912345678',
    'HTTPS://EXAMPLE.COM/A-1',
    'WIFI:T:WPA;S:家裡的;P:12345678;;',
    '停好車按一下，回來找車時看地圖走過去。'.repeat(4),
    '7'.repeat(300),
    'a',
  ];
  it.each(LEVELS)('容錯 %s：另一個函式庫解得回一模一樣的內容', (level) => {
    for (const text of samples) expect(read(encode(text, level))).toBe(text);
  });

  // 全部 40 種在 qrcode.sim.test.ts
  it('小、中、大各一種，每一格都和另一個產生器相同', () => {
    for (const [text, level] of [['a', 'H'], ['https://wemee.github.io/tools/qrcode/', 'Q'], ['你好abc'.repeat(20), 'M']] as [string, Level][]) sameAsVendor(encode(text, level), text);
  });

  it('剛好塞滿和多一個字', () => {
    // 規格 Table 7：40-L 的位元組上限 2953、數字 7089，1-H 的位元組上限 7
    expect(encode('a'.repeat(2953), 'L').version).toBe(40);
    expect(() => encode('a'.repeat(2954), 'L')).toThrow(RangeError);
    expect(encode('1'.repeat(7089), 'L').version).toBe(40);
    expect(encode('a'.repeat(7), 'H').version).toBe(1);
    expect(encode('a'.repeat(8), 'H').version).toBe(2);
  });
});

describe('還能壞多少', () => {
  it('等級越高撐得越多，數字落在規格的 7／15／25／30% 附近', () => {
    for (const text of ['https://wemee.github.io/tools/qrcode/', '字'.repeat(200)]) {
      const limits = LEVELS.map((l) => capacity(encode(text, l)));
      expect([...limits].sort((a, b) => a - b)).toEqual(limits);
      const nominal = [0.07, 0.15, 0.25, 0.3];
      limits.forEach((limit, i) => {
        expect(limit).toBeGreaterThan(nominal[i] - 0.02);
        expect(limit).toBeLessThan(nominal[i] + 0.05);
      });
    }
  });

  it('沒塗就沒事；只蓋白格也沒事', () => {
    const qr = encode('https://example.com', 'M');
    const full = qr.size + QUIET * 2;
    const white = (u: number, v: number) => {
      const x = Math.floor(u * full) - QUIET;
      const y = Math.floor(v * full) - QUIET;
      return !qr.dark[y * qr.size + x];
    };
    expect(damage(qr, () => false)).toMatchObject({ hurt: 0, eyes: [0, 0, 0] });
    expect(damage(qr, white).hurt).toBe(0);
  });

  it('蓋掉一隻眼睛：字碼沒壞，但掃不到', () => {
    const qr = encode('https://example.com', 'H');
    const full = qr.size + QUIET * 2;
    const eye = (u: number, v: number) => u * full < QUIET + 7 && v * full < QUIET + 7;
    expect(damage(qr, eye)).toMatchObject({ hurt: 0, eyes: [1, 0, 0] });
    expect(read(qr, eye)).toBeNull();
  });

  it('右下角從小蓋到大：沒超過上限都掃得到，超過就掃不到；同一塊在 H 撐得比 L 久', () => {
    const lastAlive = (level: Level) => {
      const qr = encode('https://wemee.github.io/tools/qrcode/', level);
      let alive = 0;
      for (let side = 0.1; side < 0.7; side += 0.08) {
        const cover = (u: number, v: number) => u > 1 - side && v > 1 - side;
        const { hurt, limit } = damage(qr, cover);
        const found = read(qr, cover) !== null;
        if (hurt > limit) expect(found).toBe(false);
        else expect(found).toBe(true);
        if (found) alive = side;
      }
      return alive;
    };
    const [l, m, q, h] = LEVELS.map(lastAlive);
    expect(l).toBeLessThan(m);
    expect(m).toBeLessThan(q);
    expect(q).toBeLessThanOrEqual(h);
  });
});

describe('量尺以解碼器為準', () => {
  const text = 'https://www.instagram.com/some.shop.tw/';
  /** 把第一個區塊的前 n 個字碼整組塗掉 */
  const ruin = (level: Level, n: number) => {
    const qr = encode(text, level);
    const doomed = new Set([...qr.blockOf.keys()].filter((c) => qr.blockOf[c] === 0 && qr.dark.some((d, i) => d && qr.codeword[i] === c)).slice(0, n));
    const full = qr.size + QUIET * 2;
    const cover = (u: number, v: number) => doomed.has(qr.codeword[(Math.floor(v * full) - QUIET) * qr.size + Math.floor(u * full) - QUIET]);
    return { qr, cover, ...reading(qr, cover) };
  };
  it.each(LEVELS)('容錯 %s：壞幾個，解碼器就回報補了幾個；多一個就補不回來', (level) => {
    const { fix } = ruin(level, 0).qr.blocks[0];
    for (const n of [0, 1, fix]) {
      const got = ruin(level, n);
      expect(got.text).toBe(text);
      // 淺色堆裡的漆會被看成黑的，所以可能少算，不會多算
      expect(got.fixed).toBeLessThanOrEqual(n);
      if (n) expect(got.fixed).toBeGreaterThan(0);
      const { hurt, limit, left } = settle(damage(got.qr, got.cover), got.qr, true, got.fixed);
      expect(hurt).toBeLessThanOrEqual(limit);
      expect(left).toBe(fix - got.fixed);
    }
  });
  it('讀不到就一定超過上限；眼睛被蓋住的不算壞太多', () => {
    const { qr, cover } = ruin('M', 0);
    const guess = damage(qr, cover);
    expect(settle(guess, qr, false, 0).hurt).toBeGreaterThan(guess.limit);
    expect(settle(guess, qr, false, -1).hurt).toBe(0);
    const full = qr.size + QUIET * 2;
    const eye = (u: number, v: number) => u * full < QUIET + 7 && v * full < QUIET + 7;
    const got = reading(qr, eye);
    expect(got.text).toBeNull();
    expect(settle(damage(qr, eye), qr, false, got.fixed).hurt).toBe(0);
  });
});

describe('自己示範的那一筆', () => {
  it('M 掛掉、拉到 H 又活過來，而且沒碰到三個角', () => {
    const cover = swept(DEMO);
    const at = (level: Level) => encode('https://wemee.github.io/tools/qrcode/', level);
    expect(read(at('M'), cover)).toBeNull();
    expect(read(at('H'), cover)).toBe('https://wemee.github.io/tools/qrcode/');
    expect(damage(at('M'), cover).left).toBeLessThan(-2);
    expect(damage(at('H'), cover).left).toBeGreaterThan(0);
    for (const l of LEVELS) expect(damage(at(l), cover).eyes).toEqual([0, 0, 0]);
  });
  it('不要動畫的人看到的前半筆，M 還掃得到', () => {
    const half = swept(DEMO.slice(0, Math.floor(DEMO.length * 0.45)));
    expect(read(encode('https://wemee.github.io/tools/qrcode/', 'M'), half)).not.toBeNull();
  });
});

describe('讀照片', () => {
  it('一張圖裡有三個碼，全部找出來，位置也對', () => {
    const texts = ['https://example.com/a', '你好，挫屎勇', 'https://example.org/b'];
    const width = 900;
    const height = 420;
    const data = new Uint8ClampedArray(width * height * 4).fill(235);
    texts.forEach((text, i) => {
      const { data: one, width: side } = paint(encode(text, 'Q'));
      for (let y = 0; y < side; y++) data.set(one.subarray(y * side * 4, (y + 1) * side * 4), ((40 + i * 90 + y) * width + 30 + i * 290) * 4);
    });
    const found = readPhoto(jsQR, { data, width, height });
    expect(found.map((f) => f.text).sort()).toEqual([...texts].sort());
    const second = found.find((f) => f.text === texts[1])!.corners[0];
    expect(Math.abs(second.x - (30 + 290 + QUIET * PX))).toBeLessThan(PX);
    expect(Math.abs(second.y - (40 + 90 + QUIET * PX))).toBeLessThan(PX);
  });
});

describe('輸出', () => {
  it('PNG 至少 1024 px，SVG 含 4 格白邊', () => {
    for (const text of ['a', '字'.repeat(300)]) {
      const qr = encode(text, 'M');
      expect(pixelsPerModule(qr) * (qr.size + QUIET * 2)).toBeGreaterThanOrEqual(1024);
      const svg = toSvg(qr);
      expect(svg).toContain(`viewBox="0 0 ${qr.size + 8} ${qr.size + 8}"`);
      expect(svg).toContain('M4 4h7v1h-7z'); // 左上角的定位點從第 4 格開始
      const black = runs(qr).reduce((n, r) => n + r[2], 0);
      expect(black).toBe(qr.dark.reduce((a, b) => a + b, 0));
    }
  });
});

describe('內容', () => {
  it('只有 http(s) 網址才給開', () => {
    expect(contentOf(' https://例子.tw/路徑 ')).toMatchObject({ kind: 'url', host: 'xn--fsqu00a.tw' });
    for (const text of ['javascript:alert(1)', 'tel:0912', 'http://', 'https://a b', '你好']) expect(contentOf(text).kind).toBe('text');
  });
  it('Wi-Fi：名稱和密碼有特殊字元也來回一致', () => {
    const tricky = { name: '我家;5G', password: 'a\\b:c,"d"' };
    expect(readWifi(wifiText(tricky))).toEqual(tricky);
    expect(readWifi(wifiText({ name: 'free', password: '' }))).toEqual({ name: 'free', password: '' });
    expect(readWifi('WIFI:S:咖啡店;T:WPA;P:12345678;H:true;;')).toEqual({ name: '咖啡店', password: '12345678' });
    expect(readWifi('https://a.tw')).toBeNull();
  });
});
