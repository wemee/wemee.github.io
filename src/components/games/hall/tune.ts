/**
 * 整間店在演奏同一首曲子：每台機器是一個聲部，同速度、同一組和弦（Dm－Bb－F－C），
 * 所以走到哪、哪幾台混在一起都是合的。走路就是在推混音台。
 */
import { hz, sound, type Pitch } from '@/lib/kit';

/** 一格是十六分音符。g 音量、pan 左右、c 這一小節的和弦音（由低到高） */
type Part = (step: number, at: number, g: number, pan: number, c: string[]) => void;

const CHORDS = [
  ['D', 'F', 'A'],
  ['Bb', 'D', 'F'],
  ['F', 'A', 'C'],
  ['C', 'E', 'G'],
];
const ROOT = ['D2', 'Bb1', 'F2', 'C2'];
const SCALE = ['D', 'F', 'G', 'A', 'C'];
const bar = (step: number) => Math.floor(step / 16) % 4;
const beat = (step: number, ...on: number[]) => on.includes(step % 16);
/** 每 64 格重複的固定骰子，聽起來隨機但會回來 */
const roll = (step: number, salt: number) => {
  const x = Math.sin((step % 64) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const note = (names: string[], i: number, octave: number): Pitch => names[i % names.length] + (octave + Math.floor(i / names.length));

export const PARTS: Record<string, Part> = {
  // 我看看就好：遊戲主題的五個音（低、高、中、高、低，一字一音），其餘小節是牙籤輕敲盤子
  nibble(s, at, g, pan, c) {
    const motif: Record<number, [string, number]> = { 2: ['E4', 0.13], 4: ['C5', 0.13], 6: ['A4', 0.3], 10: ['C5', 0.13], 12: ['G4', 0.5] };
    const n = bar(s) % 2 === 0 ? motif[s % 16] : undefined;
    if (n) for (const [k, v] of [[1, 0.15], [4, 0.025]]) sound.tone({ freq: hz(n[0]) * k, type: 'sine', attack: 0.003, release: k > 1 ? 0.06 : n[1], gain: v * g, pan, at, id: `nibble${k}` });
    if (bar(s) % 2 && beat(s, 3, 6, 11, 14)) sound.tone({ freq: 2900, to: 2300, type: 'triangle', attack: 0.001, release: 0.03, gain: 0.05 * g, pan, at, id: 'pick' });
    if (beat(s, 0, 6, 8, 14)) sound.pluck(note(c, beat(s, 0, 8) ? 0 : 2, 3), { release: 0.25, gain: 0.14 * g, pan, at, id: 'bossa' });
  },
  // 打磚塊：一直往上爬的琶音
  bricks(s, at, g, pan, c) {
    const i = [0, 1, 2, 3, 4, 3, 2, 1][Math.floor(s / 2) % 8];
    if (s % 2 === 0) sound.tone({ freq: note(c, i, 4), type: 'square', attack: 0.002, release: 0.11, gain: 0.05 * g, pan, at, id: `bricks${s % 4}` });
    if (beat(s, 6, 14)) sound.noise({ release: 0.05, gain: 0.07 * g, pan, at, filter: { type: 'bandpass', freq: 2600, q: 1.4 }, id: 'brick' });
  },
  // 神諭：石室裡的低音，加兩聲筊
  stone(s, at, g, pan) {
    // 手機喇叭放不出最低那一層，所以疊一個高八度的泛音
    if (beat(s, 0)) for (const [k, v] of [[1, 0.075], [2, 0.05], [3, 0.03]]) sound.tone({ freq: hz(ROOT[bar(s)]) * k, type: 'sine', attack: 0.3, hold: 0.9, release: 1.1, gain: v * g, pan, at, id: `stone${k}` });
    if (bar(s) % 2 && beat(s, 10, 12)) sound.tone({ freq: beat(s, 10) ? 620 : 540, to: 300, type: 'triangle', attack: 0.001, release: 0.09, gain: 0.2 * g, pan, at, id: 'cup' });
  },
  // 柏青哥：珠子打在釘子上
  pins(s, at, g, pan, c) {
    const r = roll(s, 3);
    if (r < 0.62) sound.tone({ freq: note([...c, ...SCALE], Math.floor(r * 13), 6), type: 'triangle', attack: 0.001, release: 0.12 + r * 0.2, gain: (0.03 + r * 0.05) * g, pan: pan + (r - 0.3) * 0.4, at, id: `pin${s % 8}` });
  },
  // 下樓梯：垃圾車的給愛麗絲，移到 D 小調
  truck(s, at, g, pan) {
    const tune = ['A5', 'G#5', 'A5', 'G#5', 'A5', 'E5', 'G5', 'F5', 'D5', '', 'F4', 'A4', 'D5', '', '', ''];
    const n = bar(s) % 2 === 0 ? tune[s % 16] : ['E5', '', 'A4', 'D5', 'E5', '', '', '', 'F5', '', 'A4', 'E5', 'D5', '', '', ''][s % 16];
    if (n) sound.tone({ freq: n, type: 'triangle', attack: 0.004, release: 0.34, gain: 0.13 * g, pan, at, id: 'truck' });
  },
  // 推演：小鑼往上、大鑼往下、板鼓
  gong(s, at, g, pan) {
    if (beat(s, 4, 12)) sound.tone({ freq: 880, to: 1046, glide: 0.16, type: 'triangle', attack: 0.001, release: 0.38, gain: 0.13 * g, pan, at, id: 'gong' });
    if (bar(s) === 3 && beat(s, 8)) { sound.tone({ freq: 392, to: 294, glide: 0.5, type: 'triangle', attack: 0.002, release: 1.1, gain: 0.16 * g, pan, at, id: 'big' }); sound.noise({ release: 0.5, gain: 0.05 * g, pan, at, filter: { type: 'bandpass', freq: 3400, q: 0.8 }, id: 'bigN' }); }
    if (beat(s, 0, 2, 3, 6, 8, 10, 11, 14)) sound.tone({ freq: 1500, to: 900, type: 'square', attack: 0.001, release: 0.025, gain: 0.05 * g, pan, at, id: 'clap' });
  },
  // 俄羅斯方塊：低音號和小鼓
  march(s, at, g, pan, c) {
    if (beat(s, 0, 8)) sound.tone({ freq: beat(s, 0) ? ROOT[bar(s)] : note(c, 2, 2), type: 'sawtooth', attack: 0.012, hold: 0.06, release: 0.16, gain: 0.17 * g, pan, at, filter: { freq: 620 }, id: 'tuba' });
    if (beat(s, 4, 12, 14, 15)) sound.noise({ release: 0.07, gain: (beat(s, 4, 12) ? 0.15 : 0.07) * g, pan, at, filter: { type: 'highpass', freq: 1500 }, id: 'snare' });
  },
  // 防線：躡手躡腳的撥弦
  tiptoe(s, at, g, pan, c) {
    if (s % 4 === 0) sound.pluck(note(c, [0, 2, 1, 2][(s / 4) % 4], 3), { release: 0.22, gain: 0.2 * g, pan, at, id: 'toe' });
    if (beat(s, 6, 14)) sound.pluck(note(c, 1, 4), { release: 0.13, gain: 0.16 * g, pan, at, id: 'toe2' });
  },
  // 貪吃蛇：在五聲音階上慢慢滑
  pluck(s, at, g, pan) {
    const line = [0, -1, 2, -1, 3, 2, -1, 1, 4, -1, 3, -1, 2, -1, 1, 0];
    const i = line[(s / 2) % 16 | 0];
    if (s % 2 === 0 && i >= 0) sound.pluck(note(SCALE, i + bar(s) % 2, 4), { release: 0.75, gain: 0.2 * g, pan, at, id: 'pluck' });
  },
  // 辦公室亂砸：第二、四拍就是有東西破掉
  smash(s, at, g, pan) {
    if (beat(s, 4, 12)) { sound.noise({ release: 0.2, gain: 0.2 * g, pan, at, filter: { freq: 2600, to: 420 }, id: 'smash' }); sound.tone({ freq: 150, to: 52, attack: 0.001, release: 0.16, gain: 0.2 * g, pan, at, id: 'smashT' }); }
    if (bar(s) === 3 && s % 16 >= 12) sound.tone({ freq: 2400 + roll(s, 9) * 2600, type: 'triangle', attack: 0.001, release: 0.14, gain: 0.06 * g, pan: pan + roll(s, 2) - 0.5, at, id: `glass${s % 4}` });
  },
  // 彈道對決：第四小節飛過去，第一拍落地
  shell(s, at, g, pan) {
    if (bar(s) === 3 && beat(s, 4)) sound.tone({ freq: 1250, to: 330, glide: 1.6, attack: 0.25, hold: 0.9, release: 0.35, gain: 0.07 * g, pan, at, id: 'whistle' });
    if (s % 64 === 0) { sound.tone({ freq: 92, to: 30, attack: 0.002, release: 0.8, gain: 0.3 * g, pan, at, id: 'boom' }); sound.noise({ release: 0.9, gain: 0.18 * g, pan, at, filter: { freq: 900, to: 90 }, id: 'boomN' }); }
    if (beat(s, 0, 7) && s % 64) sound.pluck(ROOT[bar(s)], { release: 0.7, gain: 0.24 * g, pan, at, id: 'low' });
  },
  // 狼煙：戰鼓
  drum(s, at, g, pan) {
    if (beat(s, 0, 3, 6, 10, 12)) sound.tone({ freq: beat(s, 0, 6) ? 98 : 78, to: 46, attack: 0.001, release: 0.26, gain: (beat(s, 0) ? 0.26 : 0.17) * g, pan, at, id: 'drum' });
    if (bar(s) === 3 && s % 16 > 11) sound.tone({ freq: 190, to: 120, attack: 0.001, release: 0.08, gain: 0.16 * g, pan, at, id: 'rim' });
  },
  // 現打果汁：慢、慢、恰恰恰
  chacha(s, at, g, pan, c) {
    if (beat(s, 0, 4, 8, 10, 12)) sound.tone({ freq: beat(s, 0) ? 830 : 620, type: 'square', attack: 0.001, release: 0.07, gain: 0.06 * g, pan, at, filter: { type: 'bandpass', freq: 900, q: 2 }, id: 'bell' });
    if (beat(s, 2, 6, 14)) sound.chord(c.map((n) => `${n}4`), { type: 'triangle', attack: 0.004, release: 0.12, gain: 0.16 * g, pan, at, id: 'comp' });
    if (beat(s, 0, 3, 6)) sound.tone({ freq: ROOT[bar(s)], type: 'triangle', attack: 0.005, release: 0.2, gain: 0.26 * g, pan, at, id: 'bass' });
  },
  // 數獨：鉛筆沙沙沙，偶爾一聲腳踏車鈴
  pencil(s, at, g, pan) {
    if (s % 2 === 0 || beat(s, 7, 13)) sound.noise({ attack: 0.01, release: s % 4 ? 0.05 : 0.09, gain: (s % 4 ? 0.07 : 0.12) * g, pan, at, filter: { type: 'bandpass', freq: 4800 + roll(s, 5) * 1800, q: 1.1 }, id: 'pencil' });
    if (bar(s) === 1 && beat(s, 0, 2)) sound.tone({ freq: 'A6', type: 'sine', attack: 0.001, release: 0.5, gain: 0.08 * g, pan, at, id: `ring${s % 4}` });
  },
  // 基礎碰撞：越撞越密
  clank(s, at, g, pan) {
    if ([0, 8, 14, 18, 21, 23, 25, 26, 27, 28, 29, 30].includes(s % 32)) for (const [f, k] of [[1174, 1], [1761, 0.6], [3100, 0.35]]) sound.tone({ freq: f, type: 'triangle', attack: 0.001, release: 0.13, gain: 0.08 * k * g, pan, at, id: `clank${f}` });
  },
  // 迷宮：水泡
  water(s, at, g, pan) {
    const r = roll(s, 21);
    if (r < 0.42) sound.tone({ freq: note(SCALE, Math.floor(r * 24), 4), to: note(SCALE, Math.floor(r * 24) + 1, 4), glide: 0.07, type: 'sine', attack: 0.004, release: 0.1, gain: 0.13 * g, pan: pan + r - 0.2, at, id: `drop${s % 4}` });
  },
  clock(s, at, g, pan) {
    if (s % 4 === 0) sound.tone({ freq: (s / 4) % 2 ? 1480 : 1760, type: 'square', attack: 0.001, release: 0.02, gain: 0.07 * g, pan, at, id: 'tick' });
    if (s % 64 === 48) sound.chord(['D5', 'A5', 'D6'], { strum: 0.06, type: 'triangle', release: 0.4, gain: 0.16 * g, pan, at, id: 'pop' });
  },
  beep(s, at, g, pan) {
    if (s % 32 === 0 || s % 32 === 4) sound.tone({ freq: s % 32 ? 'A5' : 'D6', type: 'square', attack: 0.004, hold: 0.09, release: 0.05, gain: 0.05 * g, pan, at, id: 'beep' });
  },
};

/** 整首一起推多大。各台之間的平衡寫在 PARTS 裡 */
const LOUD = 2.4;

export interface Channel { part: string; gain: number; pan: number }

/** mix 每一格問一次：現在聽得到哪幾台、各多大聲 */
export function createTune(mix: () => Channel[]) {
  return sound.sequence({
    bpm: 104,
    play(step, at) {
      const b = bar(step);
      // 底下一直有一層很輕的和弦，換位置時才不會斷掉
      if (step % 16 === 0) for (const n of CHORDS[b]) sound.tone({ freq: `${n}3`, type: 'triangle', attack: 0.5, hold: 1, release: 1.2, gain: 0.05, at, filter: { freq: 700 }, id: `pad${n}` });
      for (const { part, gain, pan } of mix()) PARTS[part]?.(step, at, gain * LOUD, Math.max(-0.8, Math.min(0.8, pan)), CHORDS[b]);
    },
  });
}

/* ── 店裡的雜音 ── */
export const fx = {
  /** 映像管醒過來 */
  wake(pan: number) {
    sound.click({ freq: 900, gain: 0.1, pan });
    sound.tone({ freq: 70, to: 190, type: 'sawtooth', attack: 0.01, release: 0.2, gain: 0.05, pan, filter: { freq: 900 } });
  },
  coin() {
    sound.tone({ freq: 1975, type: 'square', attack: 0.001, hold: 0.05, release: 0.04, gain: 0.09 });
    sound.tone({ freq: 2637, type: 'square', attack: 0.001, hold: 0.06, release: 0.42, gain: 0.09, delay: 0.085 });
    sound.thud({ freq: 210, gain: 0.25, release: 0.1, delay: 0.02 });
  },
  dive() {
    sound.sweep(110, 720, 0.8, { type: 'sawtooth', gain: 0.07, filter: { freq: 500, to: 3200 } });
    sound.noise({ attack: 0.5, release: 0.3, gain: 0.12, filter: { type: 'bandpass', freq: 400, to: 3800, q: 0.8 } });
  },
  /** 日光燈啟動器 */
  strike() {
    sound.tone({ freq: 3400, type: 'triangle', attack: 0.001, release: 0.05, gain: 0.1 });
    sound.noise({ release: 0.05, gain: 0.1, filter: { type: 'highpass', freq: 4000 } });
  },
  breaker() {
    sound.thud({ freq: 120, gain: 0.5 });
    sound.click({ freq: 1200, gain: 0.2 });
  },
  pass(speed: number) {
    sound.click({ freq: 700 + speed * 900, gain: 0.12, id: 'pass' });
  },
};
