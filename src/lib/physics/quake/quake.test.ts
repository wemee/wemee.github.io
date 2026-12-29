import { describe, expect, it } from 'vitest';
import { tune } from './acts/ball';
import { compare, parse, reading, verdict } from './acts/home';
import { Chat, type Message } from './chat';
import { amplify, BALL, cord, home, MM_PER_PX, SNORE, STREET, Street, swing } from './core';
import { HZ, quake, survive } from './waves';

type Hand = (t: number) => number;
const sine = (hz: number, px: number): Hand => (t) => px * Math.sin(2 * Math.PI * hz * t);
/** 笨手笨腳：等速拖過去，到底才掉頭 */
const clumsy = (hz: number, px: number): Hand => (t) => { const p = (t * hz + 0.25) % 1; return px * (p < 0.5 ? 4 * p - 1 : 3 - 4 * p); };
type Said = Message & { at: number };
const scene = (s: Street, shaking = true) => ({ levels: s.levels, feel: s.feel, fits: s.fits, yells: [0, 1, 2].map((k) => s.yells(k)), shaking });

function shake(hand: Hand, seconds: number, chat = new Chat()) {
  const s = new Street(), said: Said[] = [];
  chat.begin();
  for (let t = 0; t < seconds; t += 1 / 60) {
    s.drag(Math.round(hand(t) * Math.min(1, t * 2)) * MM_PER_PX);
    s.step(1 / 60);
    const m = s.tempo > 0 && chat.tick(s.time, scene(s));
    if (m) said.push({ ...m, at: s.time });
  }
  return { s, chat, said, who: (mood: string) => [...new Set(said.filter((m) => m.mood === mood).map((m) => m.who))] };
}

describe('手搖', () => {
  it('三棟的週期和晃動倍數對得上手算', () => {
    expect(STREET.map((b) => +b.period.toFixed(2))).toEqual([0.39, 0.96, 2.21]);
    expect([0, 1, 2].map((k) => +amplify(k, 0.45).toFixed(1))).toEqual([0, 0.2, 9.9]);
    const s = new Street();
    for (let t = 0; t < 60; t += 1 / 60) { s.drag(Math.sin(2 * Math.PI * 0.45 * t)); s.step(1 / 60); }
    expect(s.swing[2]).toBeGreaterThan(9);
    expect(s.swing[2]).toBeLessThan(10.5);
    expect(s.tempo).toBeCloseTo(0.45, 1);
  });

  it.each([[2.5, 25, 0], [2.2, 30, 0], [3.2, 25, 0], [1.04, 40, 1], [0.95, 50, 1], [0.45, 60, 2], [0.45, 110, 2], [0.5, 80, 2]])(
    '每秒 %f 下、%i px：只有第 %i 棟大叫', (hz, px, who) => {
      expect(shake(sine(hz, px), 14).who('shout')).toEqual([who]);
    });

  it('慢搖：大樓先冒「欸？」，撐一陣子才大叫', () => {
    const { said } = shake(sine(0.45, 60), 14);
    const hey = said.find((m) => m.mood === 'murmur')!, loud = said.find((m) => m.mood === 'shout')!;
    expect([hey.who, hey.text]).toEqual([2, '欸？']);
    expect(hey.at).toBeLessThan(4);
    expect(loud.at).toBeGreaterThan(4);
    expect(loud.at).toBeLessThan(11);
  });

  it('手來回一次幾秒，開始搖沒多久就報得準（顯示到小數一位）', () => {
    for (const hz of [1.5, 1.7, 1.9, 2.2, 2.5]) {
      const s = new Street();
      let seen = 0;
      for (let t = 0; t < 4; t += 1 / 60) {
        s.drag(70 * Math.sin(2 * Math.PI * hz * t) * MM_PER_PX); s.step(1 / 60);
        if (s.tempo) { seen++; expect(Math.abs(1 / s.tempo - 1 / hz)).toBeLessThan(0.06); }
      }
      expect(seen).toBeGreaterThan(150);
    }
  });

  it('等速拖、到底才掉頭，也還是大樓先叫', () => {
    expect(shake(clumsy(0.45, 70), 14).said.find((m) => m.mood === 'shout')?.who).toBe(2);
  });

  it('手機搖：十公分慢搖叫醒大樓，三公分快抖叫醒透天', () => {
    for (const [hz, m, who] of [[0.45, 0.1, 2], [0.5, 0.08, 2], [2.5, 0.03, 0]]) {
      const s = new Street(), n = 2 * Math.PI * hz;
      let loud = -1;
      for (let t = 0; t < 14; t += 1 / 60) { s.hand(-m * n * n * Math.sin(n * t)); s.step(1 / 60); if (loud < 0) loud = s.levels.indexOf(3); }
      expect(loud).toBe(who);
      expect(s.tempo).toBeCloseTo(hz, 0);
    }
  });
});

describe('群組會記仇', () => {
  it('先笑阿伯的人，輪到自己叫就被原話奉還；反過來也是', () => {
    for (const [first, second] of [[sine(2.5, 25), sine(0.45, 70)], [sine(0.45, 70), sine(2.5, 25)]]) {
      const one = shake(first, 12), two = shake(second, 14, one.chat);
      const denied = one.said.filter((m) => m.mood === 'deny'), backs = two.said.filter((m) => m.mood === 'deny').map((m) => m.text);
      expect(denied.length).toBeGreaterThan(0);
      expect(backs.some((t) => /你剛剛不是說哪有|酒還好嗎|換你作夢|換你喝|這次也是垃圾車|住那麼矮/.test(t))).toBe(true);
    }
  });
});

/** 放一次地震，誰叫、誰說沒有 */
function play(which: 'near' | 'far', rope = 0) {
  const s = new Street(), chat = new Chat(), said: Said[] = [], top = [0, 0, 0], worst = [0, 0, 0];
  s.rope = rope;
  s.play(quake(which)); chat.begin();
  while (s.wave) {
    s.step(1 / 60);
    s.feel.forEach((f, k) => { top[k] = Math.max(top[k], f); worst[k] = Math.max(worst[k], s.level(k)); });
    const m = chat.tick(s.time, scene(s));
    if (m) said.push({ ...m, at: s.time });
  }
  return { top, worst, shouted: [...new Set(said.filter((m) => m.mood === 'shout').map((m) => m.who))], said };
}
/** 某一段頻率的地面晃動佔多少：數過零次數就夠分快慢 */
const tempo = (a: Float64Array) => { let n = 0; for (let i = 1; i < a.length; i++) if (a[i - 1] < 0 !== a[i] < 0) n++; return n / 2 / (a.length / HZ); };

describe('牛翻身', () => {
  it('巷口地上兩次都是震度 2，但是一快一慢', () => {
    for (const w of ['near', 'far'] as const) {
      const most = Math.max(...quake(w).a.map(Math.abs)) / 10;
      expect(most).toBeGreaterThanOrEqual(2.5);
      expect(most).toBeLessThan(8);
    }
    expect(tempo(quake('near').a)).toBeGreaterThan(3 * tempo(quake('far').a));
  });
  it('近的只有透天叫，遠的只有三十樓叫；公寓兩次都只有一點點', () => {
    const a = play('near'), b = play('far');
    expect(a.shouted).toEqual([0]);
    expect(b.shouted).toEqual([2]);
    expect(a.worst).toEqual([3, 2, 0]);
    expect(b.worst).toEqual([1, 2, 3]);
  });
  it('近的那次，公寓樓頂偏得比透天多，可是感覺小很多', () => {
    const s = new Street(), far = [0, 0, 0], top = [0, 0, 0];
    s.play(quake('near'));
    while (s.wave) { s.step(1 / 60); s.u.forEach((u, k) => { far[k] = Math.max(far[k], Math.abs(u)); top[k] = Math.max(top[k], s.feel[k]); }); }
    expect(far[1]).toBeGreaterThan(far[0] * 1.3);
    expect(top[1]).toBeLessThan(top[0] / 3);
  });
  it('跑五百公里，快的抖動剩下的比慢的少十倍以上', () => {
    expect(survive(0.45, 500) / survive(3, 500)).toBeGreaterThan(10);
  });
});

/** 打呼打到穩定之後，三十樓感覺多少 gal */
function snoring(rope: number) {
  const s = new Street();
  s.rope = rope; s.snore(true);
  let top = 0;
  for (let i = 0; i < 60 * 40; i++) { s.step(1 / 60); if (i > 60 * 28) top = Math.max(top, s.feel[2]); }
  return top;
}

describe('樓頂的球', () => {
  const BEST = cord(SNORE.period);
  it('掛上去繩子太短反而更晃，調對剩不到四分之一，太長又晃回來', () => {
    const none = snoring(0), short = snoring(BALL.start), right = snoring(BEST), long = snoring(BALL.longest);
    expect(short).toBeGreaterThan(none * 1.25);
    expect(right).toBeLessThan(none / 4);
    expect(long).toBeGreaterThan(right * 2.5);
    expect(swing(BEST)).toBeCloseTo(SNORE.period, 5);
  });
  it('第一幕說三十樓是 2.2 秒，球調成 2.2 秒就要過關；尺上標的 2.3 秒也是', () => {
    expect(STREET[2].period.toFixed(1)).toBe('2.2');
    for (const seconds of [2.15, 2.2, 2.249, 2.3, 2.349, 2.4]) {
      expect(tune(cord(seconds))).toBe('snug');
      expect(snoring(cord(seconds))).toBeLessThan(snoring(0) * 0.4);
    }
  });
  it('住戶講的話跟真的晃多少對得上', () => {
    const none = snoring(0), gal = (s: number) => snoring(cord(s));
    for (const s of [1.55, 1.7, 1.85]) { expect(tune(cord(s))).toBe('short'); expect(gal(s)).toBeGreaterThan(none); }
    for (const s of [1.95, 2.05, 2.1]) { expect(tune(cord(s))).toBe('close'); expect(gal(s)).toBeLessThan(none); }
    for (const s of [2.6, 3, 3.5]) { expect(tune(cord(s))).toBe('long'); expect(gal(s)).toBeGreaterThan(gal(2.32) * 2); }
  });
  it('101 的擺：節奏七秒，算出來大約十二公尺', () => {
    expect((9.81 * 7 ** 2) / (4 * Math.PI ** 2)).toBeCloseTo(12.2, 1);
    expect(swing(12.2)).toBeCloseTo(7, 1);
  });
  it('同一顆球碰上翻身，幫的忙小很多', () => {
    // 頁面下方寫的「八成多」「兩成多」
    const roll = 1 - play('far', BEST).top[2] / play('far').top[2], snore = 1 - snoring(BEST) / snoring(0);
    expect(roll).toBeGreaterThan(0.2);
    expect(roll).toBeLessThan(0.3);
    expect(snore).toBeGreaterThan(0.8);
    expect(snore).toBeLessThan(0.9);
  });
});

describe('你家', () => {
  it('文章裡的倒推：1.2 秒大約十三、四層樓', () => {
    expect(home(13).period).toBeLessThan(1.2);
    expect(home(14).period).toBeGreaterThan(1.2);
  });
  it('矮的怕近、高的怕遠', () => {
    for (const floors of [1, 2, 3, 4, 5]) expect(reading({ floors, floor: floors }).lean).toBe('near');
    for (const floors of [12, 14, 18, 24, 30, 40]) expect(reading({ floors, floor: floors }).lean).toBe('far');
  });
  it('住一樓的感覺就是地面', () => {
    const r = reading({ floors: 24, floor: 1 });
    expect(r.gal.near).toBeCloseTo(6, 0);
  });
  it('收到網址的人：他家在叫的時候，照你家真的感覺說', () => {
    const he = { floors: 24, floor: 12 }, tall = { floors: 40, floor: 40 }, low = { floors: 3, floor: 3 };
    expect(compare(he, { floors: 5, floor: 5 })).toContain(['哪有', '哪有', '一點', '也在叫'][reading({ floors: 5, floor: 5 }).level.far]);
    expect(compare(tall, low)).toBe('傳來的那家住 40 樓。他在叫的時候，你多半說「哪有」。');
    expect(compare(tall, tall)).toContain('你也在叫');
  });
  it('說「兩種都只有一點點」的，真的兩種都不會叫', () => {
    for (let floors = 5; floors <= 32; floors++) for (let floor = 1; floor <= floors; floor++) {
      const r = reading({ floors, floor }), few = /一點點/.test(verdict({ floors, floor }));
      expect(few).toBe(r.lean === 'both' && Math.max(r.level.near, r.level.far) < 3);
    }
  });
  it('網址亂寫就當沒有', () => {
    expect(parse('#14-12')).toEqual({ floors: 14, floor: 12 });
    for (const bad of ['', '#14', '#14-15', '#0-0', '#99-1', '#a-b']) expect(parse(bad)).toBeNull();
  });
});
