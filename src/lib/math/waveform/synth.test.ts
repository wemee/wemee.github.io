import { describe, expect, it } from 'vitest';
import { CARDS, COUNT, cycle, gain, peak, recipe, shaken, type Recipe } from './recipe';
import { Synth, TABLE } from './synth';
import { MAX_KEYS, hzOf, keyboard } from './keys';

const RATE = 44100;
const table = (r: Recipe) => cycle(r, TABLE).map((v) => v * gain(r));
/** 照瀏覽器的方式，一次 128 格 */
function run(synth: Synth, seconds: number, each?: (block: number) => void): Float32Array {
  const blocks = Math.round((seconds * RATE) / 128);
  const out = new Float32Array(blocks * 128);
  for (let b = 0; b < blocks; b++) {
    each?.(b);
    synth.render(out.subarray(b * 128, b * 128 + 128));
  }
  return out;
}
const jump = (a: Float32Array) => {
  let m = 0;
  for (let i = 1; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - a[i - 1]));
  return m;
};
/** 某個頻率有多強 */
function level(a: Float32Array, freq: number): number {
  let [s, c] = [0, 0];
  for (let i = 0; i < a.length; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / a.length);
    s += a[i] * w * Math.sin((2 * Math.PI * freq * i) / RATE);
    c += a[i] * w * Math.cos((2 * Math.PI * freq * i) / RATE);
  }
  return (4 / a.length) * Math.hypot(s, c);
}
const sine = recipe((n) => (n === 1 ? 1 : 0));
const square = CARDS[3].recipe;

describe('紙上畫什麼，喇叭就唱什麼', () => {
  it('頻譜和鉛筆的長短一樣', () => {
    const synth = new Synth(RATE);
    synth.handle({ type: 'table', table: table(square) });
    synth.handle({ type: 'on', id: 1, freq: 200, gain: 1 });
    // 抖音還沒開始之前量
    const sound = run(synth, 0.34).subarray(RATE * 0.05);
    const first = level(sound, 200);
    for (let n = 1; n <= COUNT; n++) expect(level(sound, 200 * n) / first).toBeCloseTo(square.amp[n - 1], 1);
  });
});

describe('不爆音', () => {
  // 一條乾淨的波自己就有這麼陡；多出來的才是爆音
  const steepest = (r: Recipe, freq: number) => (r.amp.reduce((s, a, i) => s + a * (i + 1), 0) * gain(r) * 2 * Math.PI * freq) / RATE;
  it('按下、放開、連按都沒有斷點', () => {
    const synth = new Synth(RATE);
    synth.handle({ type: 'table', table: table(square) });
    const out = run(synth, 1, (b) => {
      if (b % 60 === 0) synth.handle({ type: 'on', id: 1, freq: 262, gain: 1 });
      if (b % 60 === 37) synth.handle({ type: 'off', id: 1 });
    });
    expect(jump(out)).toBeLessThan(steepest(square, 262) + 0.004);
  });
  it('邊響邊換波（每一幀換一張）也沒有斷點', () => {
    const synth = new Synth(RATE);
    synth.handle({ type: 'table', table: table(sine) });
    synth.handle({ type: 'on', id: 1, freq: 262, gain: 1 });
    let k = 0;
    const out = run(synth, 0.5, (b) => {
      if (b % 6) return;
      const r = k++ % 2 ? shaken(square, () => (k * 0.37) % 1) : square;
      synth.handle({ type: 'table', table: table(r) });
    });
    expect(jump(out)).toBeLessThan(steepest(square, 262) + 0.004);
  });
  it('放開之後真的安靜，聲音也收掉', () => {
    const synth = new Synth(RATE);
    synth.handle({ type: 'table', table: table(square) });
    synth.handle({ type: 'on', id: 1, freq: 262, gain: 1 });
    run(synth, 0.5);
    synth.handle({ type: 'quiet' });
    run(synth, 1);
    expect(synth.count).toBe(0);
    expect(peak(run(synth, 0.1))).toBe(0);
  });
});

describe('琴鍵', () => {
  it('兩種寬度都從 Do 開始，白鍵和黑鍵排對位置', () => {
    const small = keyboard(8);
    expect(small.filter((k) => !k.black).map((k) => k.note)).toEqual([0, 2, 4, 5, 7, 9, 11, 12]);
    expect(small.filter((k) => k.black).map((k) => k.note)).toEqual([1, 3, 6, 8, 10]);
    expect(small.filter((k) => !k.black).map((k) => k.label)).toEqual(['1', '2', '3', '4', '5', '6', '7', '1']);
  });
  it('每個鍵都有自己的電腦按鍵', () => {
    const codes = keyboard(16).map((k) => k.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).not.toContain(undefined);
  });
  it('音高：高八度是兩倍，La 是 440', () => {
    expect(hzOf(9)).toBeCloseTo(440, 6);
    expect(hzOf(12) / hzOf(0)).toBeCloseTo(2, 9);
  });
  it('最高的鍵配最高的泛音，也在取樣率的一半以下（不會有走音的假頻率）', () => {
    const top = Math.max(...keyboard(MAX_KEYS).map((k) => k.note));
    expect(hzOf(top) * COUNT).toBeLessThan(RATE / 2);
  });
});
