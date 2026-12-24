import { describe, expect, it } from 'vitest';
import { dbToLinear } from '../radio';
import { beyondLimit, bitrate, chips, COLS, createReceiver, FIRST_NOISE, gainDb, hearSentence, limitBps, loudness, MESSAGE, NEEDS, peak, pile, RADIO_LOSS_DB, shrink, START, straight, spectrum, symbolMs, TREES_DB_PER_M, snrFromMargin, versusNoise, valueOf, wordAt, WORDS, type Heard } from './shannon';
import { PLACES } from '../map/places';
import { link } from '../map/sight';

const SFS = [7, 8, 9, 10, 11, 12];
const atStart = snrFromMargin(link(PLACES.cliff, PLACES.forest).marginDb) - START * TREES_DB_PER_M;

/** 收滿第一個字 */
function first(sf: number, seed: number): Heard {
  const radio = createReceiver({ sf, seed });
  let row = radio.next();
  while (row.symbol.rows.length < row.symbol.size) row = radio.next();
  return row.symbol;
}

describe('字表', () => {
  it('128 個字不重複，每一檔都對得回來', () => {
    expect(new Set(WORDS).size).toBe(128);
    for (const w of MESSAGE) expect(WORDS).toContain(w);
    for (const sf of SFS) for (const w of WORDS) expect(wordAt(valueOf(w, sf), sf)).toBe(w);
  });
});

describe('把一個字疊成一根針', () => {
  it('針比平均雜訊高的倍數，就是 SNR 加上 10·log10(2^SF)', () => {
    for (const sf of SFS) {
      const snr = 6;
      const heights = [1, 2, 3, 4, 5, 6].map((seed) => peak(pile(first(sf, seed), straight(snr))).height);
      const mean = heights.reduce((a, b) => a + b) / heights.length;
      expect(10 * Math.log10(mean)).toBeCloseTo(snr - RADIO_LOSS_DB + gainDb(sf), 0);
    }
  });

  it('SF11 的一個字 8.19 毫秒、增益 33.1 dB；−17.5 dB 時針高 15.6 dB', () => {
    expect(symbolMs(11)).toBeCloseTo(8.192, 3);
    expect(gainDb(11)).toBeCloseTo(33.1, 1);
    expect(NEEDS[11] + gainDb(11)).toBeCloseTo(15.6, 1);
  });

  it('沒有訊號的地方平均是 1，疊幾排都一樣', () => {
    const symbol = first(11, 3);
    for (const rows of [4, 16, 32]) {
      const power = pile(symbol, { ...straight(-300), loud: 0 }, rows);
      expect(power.reduce((a, b) => a + b) / power.length).toBeCloseTo(1, 0);
    }
  });

  it('沒拉直就什麼都沒有', () => {
    const symbol = first(11, 5);
    const loud = loudness(NEEDS[11] + 3);
    const there = peak(pile(symbol, { tilt: 1, slide: 0, loud })).height;
    for (const tilt of [0, 0.9, 1.1, 2]) expect(peak(pile(symbol, { tilt, slide: 0, loud })).height).toBeLessThan(there / 2);
  });

  it('大聲的時候，每一排的訊號都站在同一欄', () => {
    const symbol = first(11, 7);
    const ear = straight(20);
    const cols = symbol.rows.map((row) => peak(Float64Array.from(spectrum(row, ear))).bin);
    const col = peak(Float64Array.from(shrink(pile(symbol, ear), COLS))).bin;
    // 針落在兩欄中間時會左右跳一欄
    for (const c of cols) expect(Math.min(Math.abs(c - col), COLS - Math.abs(c - col))).toBeLessThanOrEqual(1);
  });
});

describe('這一課的安排', () => {
  it('站在林子裡：SF10 還差一點，SF11 剛好', () => {
    expect(atStart).toBeLessThan(NEEDS[10] - 1.5);
    expect(atStart).toBeGreaterThan(NEEDS[11] + 0.4);
  });

  it('頭三句：火裡、井裡、沒貓；同一份雜訊，講慢一格就對了', () => {
    expect(FIRST_NOISE.map((seed) => hearSentence(10, atStart, seed).join(''))).toEqual(['我在火裡，我沒事', '我在井裡，我沒事', '我在這裡，我沒貓']);
    for (const seed of FIRST_NOISE) expect(hearSentence(11, atStart, seed).join('')).toBe(MESSAGE.join(''));
  });

  it('每一檔在自己的門檻上，都還在夏農極限底下', () => {
    for (const sf of SFS) expect(bitrate(sf)).toBeLessThan(limitBps(NEEDS[sf]) * 0.25);
    expect(limitBps(-17.5)).toBeCloseTo(250_000 * Math.log2(1 + dbToLinear(-17.5)), 6);
    expect(chips(12)).toBe(4096);
  });

  it('站在 225 公尺用最快的檔，講得比極限還快；慢一檔就在線的這一邊', () => {
    expect(beyondLimit(7, atStart)).toBe(true);
    expect(Math.round(bitrate(7))).toBe(10_938);
    expect(limitBps(atStart)).toBeLessThan(7600);
    for (const sf of [8, 9, 10, 11, 12]) expect(beyondLimit(sf, atStart)).toBe(false);
    for (const sf of SFS) expect(beyondLimit(sf, NEEDS[sf])).toBe(false);
  });

  it('訊號和雜訊比大小，兩邊都講得通', () => {
    expect(versusNoise(atStart)).toBe('訊號只有雜訊的 1/48');
    expect(versusNoise(-1)).toBe('訊號只有雜訊的 8 成');
    expect(versusNoise(0)).toBe('訊號和雜訊一樣大');
    expect(versusNoise(2.6)).toBe('訊號是雜訊的 1.8 倍');
  });
});
