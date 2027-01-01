import { afterEach, describe, expect, it, vi } from 'vitest';
import { paceOf, RULES } from './rules';
import { arrange, auction, auctionChord, BAR, BARS, bite, chordAt, createSound, MELODY, midi, MOTIF, STYLE, type Chord, type Hit, type Tune } from './sound';

const TUNES: Tune[] = ['day', 'sale', 'closing', 'duty'];
const DRUMS = new Set(['kick', 'rim', 'brush', 'shake', 'hat', 'clap', 'snap', 'wood', 'talk']);
const LEADS = new Set(['vibe', 'flute', 'keys', 'brass', 'reed']);
const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** 兩輪（64 小節）的所有音，附上絕對位置 */
const score = (tune: Tune, gone = 0) =>
  Array.from({ length: BARS * BAR * 2 }, (_, step) => arrange(tune, step, gone).map((h) => ({ ...h, at: step + h.late }))).flat();

/** 同時響、又卡在半音或小九度的兩個聲部 */
function clashes(all: (Hit & { at: number })[], chordOf: (step: number) => Chord): string[] {
  const notes = all.filter((h) => !DRUMS.has(h.v)).sort((a, b) => a.at - b.at);
  const bad: string[] = [];
  notes.forEach((a, i) => {
    for (let j = i + 1; j < notes.length && notes[j].at < a.at + a.len; j++) {
      const b = notes[j];
      const [low, high] = a.p < b.p ? [a, b] : [b, a];
      if (mod12(high.p - low.p) !== 1) continue;
      if (Math.min(a.at + a.len, b.at + b.len) - b.at < 1) continue;
      const chord = chordOf(Math.floor(b.at));
      // 屬七降九的降九對根音，是這個和弦本來的味道
      if (chord.name.includes('b9') && mod12(low.p - chord.root) === 0) continue;
      bad.push(`第 ${Math.floor(b.at / BAR) + 1} 小節 ${chord.name} ${low.v}${low.p}-${high.v}${high.p}`);
    }
  });
  return bad;
}

describe('譜', () => {
  it('32 小節，旋律不超出一小節的格子，同一小節裡不重疊', () => {
    expect(MELODY).toHaveLength(BARS);
    for (const bar of MELODY) {
      bar.forEach(([at, pitch, len], i) => {
        expect(at).toBeLessThan(BAR);
        expect(midi(pitch)).toBeGreaterThanOrEqual(midi('E4'));
        expect(midi(pitch)).toBeLessThanOrEqual(midi('G5'));
        if (bar[i + 1]) expect(at + len).toBeLessThanOrEqual(bar[i + 1][0]);
      });
    }
  });

  it('動機照著「我看看就好」的聲調走：低、高、中、高、低', () => {
    const [wo, kan, kan2, jiu, hao] = MOTIF.map(([, pitch]) => midi(pitch));
    expect(wo).toBeLessThan(kan2);
    expect(kan).toBeGreaterThan(kan2);
    expect(jiu).toBe(kan);
    expect(hao).toBeLessThan(kan2);
  });

  it.each(TUNES)('%s 一開頭就聽得到同一個動機', (tune) => {
    const sung = score(tune).filter((h) => h.at < BAR && LEADS.has(h.v)).map((h) => mod12(h.p));
    expect(sung).toEqual(MOTIF.map(([, pitch]) => mod12(midi(pitch))));
  });

  it.each(TUNES.flatMap((t) => [0, 0.5, 0.7, 0.95].map((g) => [t, g] as const)))('%s（吃掉 %s）沒有兩個聲部卡在半音或小九度', (tune, gone) => {
    expect(clashes(score(tune, gone), (step) => chordAt(tune, step))).toEqual([]);
  });

  it.each(TUNES.filter((t) => t !== 'duty'))('%s 剩得越少，同樣的小節裡音越多', (tune) => {
    const busy = [0, 0.5, 0.7, 0.95].map((gone) => score(tune, gone).length);
    expect(busy).toEqual([...busy].sort((a, b) => a - b));
    expect(new Set(busy).size).toBe(busy.length);
  });

  it('第二輪和第一輪不一樣', () => {
    const half = BARS * BAR;
    for (const tune of TUNES) {
      const bars = (from: number) => Array.from({ length: half }, (_, i) => arrange(tune, from + i));
      expect(bars(0)).not.toEqual(bars(half));
    }
  });

  it('直直走著吃，一口剛好一個八分音符', () => {
    const cell = (level: number) => {
      const v = paceOf(level).shopper;
      return RULES.bite + (1 - v * RULES.biteSpeed * RULES.bite) / v;
    };
    expect(30 / STYLE.day.bpm).toBeCloseTo(cell(0), 6);
    expect(30 / STYLE.sale.bpm).toBeCloseTo(cell(1), 6);
    expect(15 / STYLE.closing.bpm).toBeCloseTo(cell(2), 6);
  });
});

describe('殺價', () => {
  it('每小節往上喊半音，只用和弦裡的音', () => {
    expect(auctionChord(BAR).root - auctionChord(0).root).toBe(1);
    for (let step = 0; step < BAR * 6; step++) {
      const { comp, root } = auctionChord(step);
      const ok = [root, ...comp].map(mod12);
      for (const h of auction(step).filter((x: Hit) => x.v === 'stab' || x.v === 'bass')) expect(ok).toContain(mod12(h.p));
    }
  });

  it('喊一小節、銅管用動機回一小節，也沒有撞音', () => {
    const all = Array.from({ length: BAR * 8 }, (_, step) => auction(step).map((h) => ({ ...h, at: step }))).flat();
    expect(clashes(all, auctionChord)).toEqual([]);
    const reply = all.filter((h) => h.v === 'brass' && h.at < BAR * 2).map((h) => h.p - 1);
    expect(reply).toEqual(MOTIF.map(([, pitch]) => midi(pitch)));
  });

  it('最後兩秒喊價的人閉嘴', () => {
    const voices = (last: boolean) => Array.from({ length: BAR * 2 }, (_, i) => auction(i, last)).flat().map((h) => h.v);
    expect(voices(false)).toContain('talk');
    expect(voices(true)).not.toContain('talk');
  });
});

describe('連吃', () => {
  it('都在當下的和弦裡、不連著唱同一個音、不會飆太高', () => {
    let before: number | undefined;
    for (let run = 0; run < 200; run++) {
      const chord = chordAt('day', run * 2);
      const p = bite(run, chord.scale, 2, before);
      expect(chord.scale).toContain(mod12(p - 2));
      expect(p).not.toBe(before);
      expect(p).toBeGreaterThanOrEqual(76);
      expect(p).toBeLessThanOrEqual(100);
      before = p;
    }
  });
});

describe('createSound', () => {
  afterEach(() => vi.useRealTimers());

  it('還沒解鎖之前怎麼叫都安靜地不做事，destroy 之後沒有計時器留著', () => {
    vi.useFakeTimers();
    const sound = createSound();
    sound.scene('day');
    sound.state({ left: 100, haggle: 0, xray: true });
    sound.event({ type: 'eat', at: { x: 1, y: 1 } });
    sound.cue('ding');
    vi.advanceTimersByTime(500);
    sound.scene('closing');
    sound.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
