/** 聲音全部即時合成。連鎖的音高一隻一隻往上爬，是這個遊戲最重要的一個聲音。 */
import { sound } from '@/lib/kit/sound';
import type { TowerDefense } from './core';
import type { GameEvent } from './types';

/** 五聲音階，爬到頂就留在高處來回 */
const SCALE = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6', 'G6', 'A6', 'C7'];
const climb = (n: number) => SCALE[n < SCALE.length ? n : SCALE.length - 5 + ((n - SCALE.length) % 5)];

// 躡手躡腳的小進行曲，A 小調，八小節
const LEAD = [
  'A4', '', '', 'C5', '', 'B4', '', '', 'E4', '', '', 'G#4', '', 'A4', '', '',
  'A4', '', '', 'C5', '', 'D5', '', 'D#5', 'E5', '', '', '', 'E4', '', 'E4', '',
  'F5', '', '', 'E5', '', 'D5', '', '', 'C5', '', '', 'B4', '', 'A4', '', '',
  'G#4', '', 'B4', '', 'D5', '', 'C5', 'B4', 'A4', '', '', '', 'A3', '', '', '',
];
const BASS = ['A2', 'E3', 'A2', 'E3', 'A2', 'E3', 'E2', 'B2', 'D3', 'A2', 'A2', 'E3', 'E2', 'B2', 'A2', 'E2'];

export function createAudio(world: () => TowerDefense) {
  let busy = 0;
  const music = sound.sequence({
    bpm: 104,
    stepsPerBeat: 4,
    swing: 0.16,
    play(step, at) {
      const s = step % 64;
      if (s % 4 === 0) sound.pluck(BASS[s / 4], { at, gain: 0.2, release: 0.5, id: 'bass', filter: { freq: 900 } });
      if (LEAD[s] && (busy > 0.05 || step % 128 < 64)) sound.pluck(LEAD[s], { at, gain: 0.085 + busy * 0.05, release: 0.35, id: 'lead', pan: 0.15 });
      // 螞蟻越多，腳步越密
      if (busy > 0.15 && s % 2 === 0) sound.noise({ at, gain: 0.02 + busy * 0.03, release: 0.03, id: 'step', pan: s % 4 ? 0.3 : -0.3, filter: { type: 'highpass', freq: 5200 } });
      if (busy > 0.45 && s % 8 === 4) sound.tone({ at, freq: 180, to: 90, release: 0.09, gain: 0.09, id: 'drum' });
      if (busy > 0.7 && s % 16 === 14) sound.click({ at, freq: 900, gain: 0.05 });
    },
  });

  const pan = (x: number) => (x / world().layout.w - 0.5) * 1.1;

  return {
    music,
    /** 每一步叫一次，讓音樂跟著場面走 */
    follow(dt: number) {
      const g = world();
      const want = Math.min(g.ants.length / 26, 1);
      busy += (want - busy) * Math.min(dt * 1.5, 1);
      music.bpm = 102 + Math.min(g.wave, 20) * 1.5 + busy * 8;
    },
    event(e: GameEvent) {
      switch (e.type) {
        case 'zap':
          sound.tone({ type: 'square', freq: climb(e.n), release: 0.09, gain: 0.075, pan: pan(e.to.x), id: `zap${e.n % 4}`, filter: { freq: 5200, to: 900 } });
          sound.noise({ release: 0.05, gain: 0.13, pan: pan(e.to.x), id: 'crackle', gap: 18, filter: { type: 'bandpass', freq: 3800, to: 1600, q: 2 } });
          if (e.n === 0) sound.tone({ type: 'sawtooth', freq: 110, to: 55, release: 0.32, gain: 0.12, filter: { freq: 1400, to: 200 } });
          break;
        case 'charge':
          sound.sweep(700, 1500, 0.12, { gain: 0.025, type: 'triangle' });
          break;
        case 'chain':
          if (e.n % 5 === 0) sound.chord(['C5', 'E5', 'G5', 'C6'], { strum: 0.03, gain: 0.16, release: 0.35, type: 'triangle' });
          break;
        case 'salt':
          for (const d of [0, 0.07]) sound.noise({ delay: d, release: 0.05, gain: 0.06, id: `shake${d}`, pan: pan(e.item.x), filter: { type: 'highpass', freq: 5000 } });
          break;
        case 'gust':
          sound.noise({ attack: 0.12, hold: 0.1, release: 0.45, gain: e.fire ? 0.28 : 0.17, id: 'gust', pan: pan(e.item.x), filter: { type: 'bandpass', freq: 500, to: e.fire ? 260 : 1500, q: 0.7 } });
          break;
        case 'ignite':
          sound.noise({ release: 0.22, gain: 0.05, id: 'sizzle', gap: 60, pan: pan(e.ant.x), filter: { type: 'highpass', freq: 2600 } });
          break;
        case 'die':
          if (e.cause === 'gecko') break;
          if (e.ant.kind === 'roach') {
            sound.noise({ release: 0.22, gain: 0.35, filter: { freq: 2400, to: 300 } });
            sound.chord(['A3', 'C#4', 'E4', 'A4'], { strum: 0.05, gain: 0.3, type: 'triangle' });
          } else if (e.cause !== 'zap') sound.tone({ type: 'triangle', freq: 520 + Math.random() * 160, to: 180, release: 0.07, gain: 0.08, id: 'squish', gap: 30, pan: pan(e.ant.x) });
          break;
        case 'bite':
          // 咬蛋糕：軟的、低的、不太妙的
          for (let i = 0; i < 3; i++) sound.noise({ delay: i * 0.07, release: 0.045, gain: 0.16, id: `munch${i}`, filter: { freq: 1400, to: 500 } });
          sound.tone({ freq: 'D#3', to: 'D3', release: 0.25, gain: 0.12, type: 'triangle' });
          break;
        case 'steal':
          sound.sweep('A3', 'E3', 0.3, { gain: 0.16, type: 'triangle' });
          break;
        case 'rescue':
          if (e.auto) break;
          sound.pluck('E5', { gain: 0.3, release: 0.3, id: 'res1' });
          sound.pluck('A5', { gain: 0.3, release: 0.4, delay: 0.09, id: 'res2' });
          break;
        case 'place':
        case 'move':
          if (e.item.kind === 'soy') {
            for (let i = 0; i < 3; i++) sound.sweep(180 + i * 70, 420 + i * 90, 0.09, { delay: i * 0.08, gain: 0.16 });
          } else {
            sound.thud({ freq: 190, gain: 0.34, release: 0.1 });
            sound.click({ freq: 1500, gain: 0.12 });
          }
          break;
        case 'upgrade':
          sound.chord(['E4', 'A4', 'C#5', 'E5'], { strum: 0.045, gain: 0.3, release: 0.3, type: 'triangle' });
          break;
        case 'sell':
          sound.click({ freq: 700 });
          sound.pluck('C6', { gain: 0.16, release: 0.2, delay: 0.05 });
          break;
        case 'wave':
          sound.tone({ type: 'triangle', freq: 'E4', release: 0.12, gain: 0.2 });
          sound.tone({ type: 'triangle', freq: 'A4', release: 0.3, gain: 0.2, delay: 0.13 });
          break;
        case 'clear':
          sound.chord(['A4', 'C#5', 'E5', 'A5'], { strum: 0.07, gain: 0.26, release: 0.5, type: 'triangle' });
          break;
        case 'recipe':
          sound.thud({ freq: 120, gain: 0.45, release: 0.14 });
          sound.pluck('A5', { gain: 0.2, delay: 0.08 });
          break;
        case 'guest':
          if (e.kind === 'roach') {
            for (let i = 0; i < 7; i++) sound.tone({ type: 'sawtooth', freq: i % 2 ? 92 : 87, release: 0.13, delay: i * 0.1, gain: 0.13, id: `dread${i}`, filter: { freq: 800 } });
          } else if (e.kind === 'gecko') {
            // 壁虎叫：嗒嗒嗒嗒嗒
            for (let i = 0; i < 6; i++) sound.click({ freq: 1300 - i * 40, gain: 0.3, delay: i * 0.13, id: `gek${i}` });
          } else sound.sweep(220, 660, 0.7, { gain: 0.13, type: 'sine' });
          break;
        case 'slap':
          sound.noise({ release: 0.07, gain: 0.42, filter: { freq: 3200, to: 700 } });
          if (e.left <= 0) sound.sweep(620, 300, 0.4, { gain: 0.2, type: 'triangle' });
          break;
        case 'tongue':
          sound.sweep(300, 1100, 0.08, { gain: 0.12 });
          break;
        case 'topple':
          sound.thud({ freq: 240, gain: 0.35 });
          sound.click({ freq: 900, delay: 0.09 });
          break;
        case 'takeoff':
          // 拍翅膀
          for (let i = 0; i < 26; i++) sound.noise({ delay: i * 0.032, release: 0.022, gain: 0.2, id: `flap${i}`, filter: { type: 'bandpass', freq: 420, q: 1.4 } });
          break;
        case 'slam':
          sound.thud({ freq: 85, gain: 0.95, release: 0.32 });
          sound.noise({ release: 0.12, gain: 0.55, filter: { freq: 5200, to: 500 } });
          break;
        case 'fall':
          sound.sweep(900, 240, 0.35, { gain: 0.07, id: 'fall' });
          break;
        case 'over':
          music.stop();
          ['A4', 'G#4', 'G4', 'F#4', 'F4', 'E4'].forEach((n, i) => sound.pluck(n, { delay: i * 0.2, gain: 0.32, release: 0.6 }));
          sound.pluck('A5', { delay: 1.75, gain: 0.3 });
          sound.pluck('E6', { delay: 1.9, gain: 0.25 });
          break;
      }
    },
    /** 拖到湊得起來的地方 */
    match: () => sound.pluck('E6', { gain: 0.12, release: 0.2, id: 'match', gap: 400 }),
    pick: () => sound.click({ freq: 1200, gain: 0.16 }),
    nope: () => sound.tone({ type: 'triangle', freq: 'E3', to: 'D#3', release: 0.13, gain: 0.2 }),
  };
}
