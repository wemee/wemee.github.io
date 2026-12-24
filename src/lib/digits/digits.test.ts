import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { count, drop, keep, nextTarget, ORDER, pack, readBook, unpack, worst, type Book, type Catch } from './book';
import { fakeContext } from './fakeCanvas';
import { HAND, write } from './fixtures/hand';
import answers from './fixtures/tfjs-4.17.0.json';
import { suggest } from './hint';
import { BOARD, frame, ink, look, thickness, wipe, type Stroke } from './ink';
import { createNet, PIXELS } from './net';
import { lift } from './photo';
import { EDGE, plan, reach, reachAlong, reachOver, strays, touches, trim, WRIST } from './reach';
import * as words from './words';

const manifest = JSON.parse(readFileSync('public/models/mnist/model.json', 'utf8'));
const bin = readFileSync('public/models/mnist/group1-shard1of1.bin');
const weights = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer;
const net = createNet(manifest, weights);
const bytes = (base64: string) => Buffer.from(base64, 'base64');

const board = fakeContext(BOARD);
const scratch = fakeContext(BOARD);
const small = fakeContext(28);
const guess = (strokes: Stroke[]) => {
  wipe(board);
  strokes.forEach((s) => ink(board, s));
  return net.run(look(board, small)!.pixels);
};

// 「加雜訊」那三張才比梯度：池化遇到四格一樣大時挑哪一格，TF.js 和這裡不同，乾淨的圖會差一格
describe('網路：和 TF.js 4.17.0 算的一樣', () => {
  test.each(answers)('$name', ({ pixels, odds, top, second, pull }) => {
    const mine = net.run(Array.from(bytes(pixels), (v) => v / 255));
    odds.forEach((p, i) => expect(Math.abs(mine[i] - p)).toBeLessThan(1e-5));
    if (!pull) return;
    const raw = bytes(pull);
    const theirs = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const gradient = net.pull(second, top);
    const scale = Math.max(...theirs.map(Math.abs));
    expect(Math.max(...gradient.map((g, i) => Math.abs(g - theirs[i]))) / scale).toBeLessThan(1e-3);
  });
  test('權重檔不完整就直接說', () => {
    expect(() => createNet(manifest, weights.slice(0, -4))).toThrow();
    expect(() => createNet(manifest, new ArrayBuffer(weights.byteLength + 4))).toThrow('大小不對');
  });
});

describe('前處理：舊版的每一個數字', () => {
  /** 舊版 _DigitRecognition.tsx 的算法，照抄 */
  const legacy = (data: Uint8ClampedArray, width: number, height: number) => {
    let [minX, minY, maxX, maxY] = [width, height, 0, 0];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (data[(y * width + x) * 4] > 200) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
    minX = Math.max(0, minX - 20);
    minY = Math.max(0, minY - 20);
    maxX = Math.min(width, maxX + 20);
    maxY = Math.min(height, maxY + 20);
    const size = Math.max(maxX - minX, maxY - minY);
    return { x: minX - (size - (maxX - minX)) / 2, y: minY - (size - (maxY - minY)) / 2, size };
  };
  test.each(HAND.map((path, n) => [n, [60, 150, 280][n % 3], path] as const))('%i，%i 大', (_, size, path) => {
    wipe(board);
    write(path, size).forEach((s) => ink(board, s));
    const image = board.getImageData(0, 0, BOARD, BOARD);
    expect(frame(image)).toMatchObject(legacy(image.data, BOARD, BOARD));
  });
  test('筆寬 15、縮進 (4,4) 的 20×20、黑底', () => {
    wipe(board);
    ink(board, [140, 60, 140, 220]);
    expect(board.lineWidth).toBe(15);
    expect([board.lineCap, board.lineJoin]).toEqual(['round', 'round']);
    const paste = vi.spyOn(small, 'drawImage');
    const { crop, pixels } = look(board, small)!;
    expect(paste).toHaveBeenCalledWith(board.canvas, crop.x, crop.y, crop.size, crop.size, 4, 4, 20, 20);
    for (let i = 0; i < PIXELS; i++) {
      const [x, y] = [i % 28, Math.floor(i / 28)];
      if (x < 4 || x > 23 || y < 4 || y > 23) expect(pixels[i]).toBe(0);
    }
  });
  test('沒寫就沒有答案', () => {
    wipe(board);
    expect(look(board, small)).toBeNull();
  });
});

test.each(HAND.map((path, n) => [n, path] as const))('寫 %i 認得', (n, path) => {
  for (const size of [130, 200]) expect(words.rank(guess(write(path, size)))[0]).toBe(n);
});

test('提示說會變幾成，照著補就是幾成', () => {
  for (const n of [0, 4]) {
    const strokes = write(HAND[n], 180);
    guess(strokes);
    const job = suggest(net, board, scratch, small, null);
    let step = job.next();
    while (!step.done) step = job.next();
    const hint = step.value!;
    const after = guess([...strokes, hint.stroke]);
    expect(after[hint.to]).toBeCloseTo(hint.sure, 5);
    expect(words.rank(after)[0] === hint.to).toBe(hint.flips);
    expect(hint.to).not.toBe(n);
  }
});

test('補了還是 0% 就說沒希望，不要伸手', () => {
  guess(write(HAND[4], 180));
  for (let to = 0; to < 10; to++) {
    const job = suggest(net, board, scratch, small, to);
    let step = job.next();
    while (!step.done) step = job.next();
    if (step.value) expect(words.percent(step.value.sure)).not.toBe('0%');
  }
});

describe('手臂', () => {
  const size = 23;
  /** 手機上題目那個數字和右邊的 1/10 */
  const number = { x: 90, y: 180, w: 16, h: 28 };
  const tally = { x: 326, y: 178, w: 46, h: 34 };
  test('十個數字伸到黑板哪裡，都不蓋住題目的數字、不跑出螢幕；指頭來回比也不會換邊', () => {
    let straight = 0;
    const tight = [0, 0]; // 要補的地方緊貼在題目底下：幾種、蓋到幾種
    for (let n = 0; n < 10; n++)
      for (let bx = 40; bx <= 340; bx += 20)
        for (const by of [232, 252, 280, 330, 400, 480, 560]) {
          const ax = 11 + 36.8 * (n + 0.5);
          const ends: [number, number][] = [[bx, by], [bx + 15, by], [bx + 30, by]];
          const detour = plan(ax, 150, ends, size, [number, tally], 390);
          for (const [x, y] of ends) expect(strays(reach(ax, 150, x, y, size, detour).curve, 390, size * 0.36 + EDGE), `${n} 伸到 ${x},${y} 出界`).toBe(false);
          const covers = (area: typeof number) => ends.some(([x, y]) => touches(reach(ax, 150, x, y, size, detour).curve, area, size * 0.36));
          if (touches(reach(ax, 150, bx, by, size).curve, number, size * 0.36)) straight++;
          if (by >= 280) {
            expect([covers(number), covers(tally)], `${n} 伸到 ${bx},${by}`).toEqual([false, false]);
            const [x, y] = reach(ax, 150, bx, by, size, detour).curve.slice(-2);
            expect(Math.hypot(x - bx, y - by)).toBeCloseTo(size * WRIST);
          } else {
            tight[0]++;
            if (covers(number)) tight[1]++;
          }
        }
    expect(straight).toBeGreaterThan(50); // 不繞的話真的會蓋到
    expect(tight[1] / tight[0]).toBeLessThan(0.05);
  });
  test.each([271, 396, 620])('桌機：站在兩旁的沿著黑板上緣滑過去，不橫過標題（寫字那格 %i px）', (s) => {
    // 原點是寫字那格的左上角，比例照 _digits.css
    const thumb = Math.min(32, Math.max(19, s * 0.062));
    const level = thumb * 0.25;
    const title = { x: s * 1.16, y: s * 0.052, w: s * 0.7, h: s * 0.8 };
    const task = { x: -s * 0.97, y: s * 0.052, w: s < 360 ? s * 0.92 : s * 0.56, h: s * 0.9 }; // 小的時候題目排成一行，會寫到底
    let over = 0; // 直接伸過去會橫過標題的有幾種
    for (const n of [0, 1, 2, 7, 8, 9])
      for (let bx = 0.05; bx <= 0.95; bx += 0.05)
        for (let by = 0.03; by <= 0.95; by += 0.04) {
          const ax = s * (0.304 * (n + 0.5) - 1.02);
          const [x, y] = [bx * s, by * s];
          const { curve, tilt } = reachAlong(ax, -18 - s * 0.1, x, y, thumb, level, n < 5 ? 0 : s);
          const covers = [title, task].map((area) => touches(curve, area, thumb * 0.36));
          expect(covers, `${n} 伸到 ${bx.toFixed(2)},${by.toFixed(2)}`).toEqual([false, false]);
          const [wx, wy] = curve.slice(-2);
          expect(wx - x).toBeCloseTo(Math.sin(tilt) * thumb * WRIST);
          expect(Math.hypot(wx - x, wy - y)).toBeCloseTo(thumb * WRIST);
          if (touches(reach(ax, -18 - s * 0.1, x, y, thumb).curve, title, thumb * 0.36)) over++;
        }
    expect(over).toBeGreaterThan(100);
  });
  test('從背後伸過去的那種，過了大家才彎下來；手沿著路伸出去', () => {
    const { curve } = reachOver(700, 150, 120, 260, size, 90, 330);
    const points = trim(curve);
    for (let i = 0; i < points.length; i += 2) if (points[i] < 660 && points[i] > 331) expect(points[i + 1]).toBeCloseTo(90);
    expect(points.slice(-2)).toEqual([120, 260 - size * 1.8]);
    expect(trim(curve, 0).slice(-2)).toEqual([700, 150]);
    expect(trim(curve, 0.5).at(-1)).toBeCloseTo(90);
  });
});

describe('錯題本', () => {
  const entry = (said: number, sure: number): Catch => ({ said, sure, ink: [[1, 2, 3, 4]], seen: '0'.repeat(784) });
  test('只留它最肯定的那一次', () => {
    const first = keep({}, 4, entry(9, 0.6));
    expect(first).toMatchObject({ kept: true, before: undefined });
    expect(keep(first.book, 4, entry(6, 0.4))).toMatchObject({ kept: false, book: first.book });
    expect(keep(first.book, 4, entry(6, 0.9)).book[4]).toMatchObject({ said: 6, sure: 0.9 });
  });
  test('收錯了拿得掉，別格不動', () => {
    const book: Book = { 4: entry(7, 0.97), 0: entry(9, 0.5) };
    expect(drop(book, 4)).toEqual({ 0: book[0] });
    expect(drop(book, 8)).toEqual(book);
    expect(keep(drop(book, 4), 4, entry(5, 0.77))).toMatchObject({ kept: true, before: undefined });
    expect(worst(book)).toBe(4);
  });
  test('下一題是還沒騙到的，十題走完才重來', () => {
    let book: Book = {};
    let now = ORDER[0];
    const seen = [];
    for (let i = 0; i < 10; i++) {
      seen.push(now);
      book = keep(book, now, entry((now + 1) % 10, 0.5)).book;
      now = nextTarget(book, now);
    }
    expect(seen).toEqual(ORDER);
    expect(count(book)).toBe(10);
    expect(now).toBe(ORDER[0]);
  });
  test('存了讀得回來，壞掉的那一格才丟', () => {
    const book: Book = { 4: entry(9, 0.99), 0: entry(9, 0.5) };
    expect(readBook(JSON.parse(JSON.stringify(book)))).toEqual(book);
    expect(readBook({ ...book, 0: { ...book[0], seen: 'x' }, 7: { said: 7 } })).toEqual({ 4: book[4] });
    expect(readBook(null)).toEqual({});
    expect(readBook('亂')).toEqual({});
  });
  test('28×28 壓成一行字再打開，差不到一階', () => {
    const pixels = Float32Array.from({ length: PIXELS }, (_, i) => (i % 256) / 255);
    unpack(pack(pixels)).forEach((v, i) => expect(Math.abs(v - pixels[i])).toBeLessThan(1 / 60));
  });
});

describe('說的話', () => {
  const odds = (a: number, p: number, b = (a + 1) % 10) => Array.from({ length: 10 }, (_, i) => (i === a ? p : i === b ? 1 - p : 0));
  test('越沒把握越心虛，但一定會喊一個數字', () => {
    expect(words.shout(odds(4, 0.99))).toBe('4！一定是 4！');
    expect(words.shout(odds(4, 0.9))).toBe('是 4。');
    expect(words.shout(odds(4, 0.55, 9))).toBe('4……還是 9？');
    expect(words.shout(Array(10).fill(0.1))).toMatch(/\d/);
  });
  test('不把 99.6% 說成 100%', () => {
    expect(words.percent(0.996)).toBe('99%');
    expect(words.percent(0.9999)).toBe('100%');
  });
  test('原因照實際的縮放講', () => {
    const reason = (strokes: Stroke[]) => {
      const p = guess(strokes);
      const { crop } = look(board, small)!;
      return [words.why(crop, strokes, p), thickness(crop)] as const;
    };
    expect(reason(write(HAND[4], 60))[0]).toContain('寫得小');
    expect(reason(write(HAND[4], 280))[0]).toContain('寫得大');
    expect(reason([[20, 140, 260, 150]])[0]).toContain('太寬');
    expect(reason([...write(HAND[1], 110), [250, 250]])[0]).toContain('旁邊那一點');
    expect(reason([[140, 140]])[0]).toContain('一個點');
  });
  test('照片那句斷在句號後面', () => {
    expect(words.copied(5)).toBe('照片抄過來了。\n不是 5？到錯題本點對的那格。');
  });
  test('粉筆字型下載的字夠用', () => {
    const lines = [
      ...Object.values(words.LINES).flat(), ...words.ask(1, true), ...words.ask(1, false), words.knew(3), words.fell(9), words.turned(9), words.agree(9), words.kept(9, 0.9), words.worst(6, 5, 0.99), words.worst(6, 5, 0.99, true),
      ...[true, false].flatMap((brief) => [words.bribe(9, 0.83, true, brief), words.bribe(9, 0.2, false, brief), words.hopeless(2, brief)]), words.caught(9, 0.9), words.better(0.5, 0.9), words.better(0.5, 0.9, true), words.same(0.9),
      ...[60, 180, 280].map((size) => words.why(look((guess(write(HAND[4], size)), board), small)!.crop, write(HAND[4], size), odds(4, 0.9))),
      words.why(null, [], null), words.why({ x: 0, y: 0, size: 180, ink: { x: 20, y: 20, w: 140, h: 140 } }, [], Array(10).fill(0.1)),
    ];
    for (const c of lines.join('')) if (!/\s/.test(c)) expect(words.CHALK_TEXT).toContain(c);
    for (const p of [1, 0.9, 0.7, 0.5, 0.2]) for (const c of words.shout(odds(4, p, 9))) if (c !== ' ') expect(words.SHOUT_TEXT).toContain(c);
    // 喊話的字型檔只有這些字。這行紅了就要重抓 _shout.woff2（Google Fonts，Noto Sans TC 900，text= 帶 SHOUT_TEXT）
    expect(words.SHOUT_TEXT).toBe('0123456789%！。，？…一定是吧還好啦其實那我補這裡先');
  });
});

describe('照片', () => {
  /** 一張紙：底色隨位置變暗（檯燈在左邊），中間一條線 */
  const paper = (inkValue: number, bg: (x: number) => number) => {
    const [w, h] = [200, 160];
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const stroke = x >= 96 && x < 102 && y >= 30 && y < 130;
        const speck = x === 20 && y === 20;
        data.fill(stroke || speck ? inkValue : bg(x), (y * w + x) * 4, (y * w + x) * 4 + 3);
        data[(y * w + x) * 4 + 3] = 255;
      }
    return { data, width: w, height: h };
  };
  test('光線不均勻也找得到字，灰塵不算', () => {
    expect(lift(paper(50, (x) => 235 - x * 0.4))!.box).toEqual({ x: 96, y: 30, w: 6, h: 100 });
  });
  test('黑底白字也行', () => {
    expect(lift(paper(240, () => 30))!.box).toEqual({ x: 96, y: 30, w: 6, h: 100 });
  });
  test('白紙一張就說沒有', () => {
    expect(lift(paper(228, () => 230))).toBeNull();
  });
});
