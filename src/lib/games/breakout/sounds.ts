/**
 * 聲音。磚聲走 C 大調五聲音階，連得越多音越高，底下的節奏和貝斯也在同一個調上，
 * 所以怎麼打都像在跟著音樂敲。週末節奏停掉，只剩長和弦和鳥叫。
 */
import { sound } from '@/lib/kit/sound';
import type { GameEvent } from './core';
import type { LookId } from './scene';

const SCALE = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6', 'G6'];
const BASS = ['C2', 'C2', 'A1', 'G1'];
const NIGHT_BASS = ['A1', 'A1', 'F1', 'E1'];
const REST = [['C3', 'G3', 'E4', 'B4'], ['A2', 'E3', 'C4', 'G4'], ['F2', 'C3', 'A3', 'E4'], ['G2', 'D3', 'B3', 'E4']];

export function createSounds() {
  let look: LookId = 'day';
  let heat = 0;

  const music = sound.sequence({
    bpm: 108,
    play(step, at) {
      const s = step % 16;
      const bar = Math.floor(step / 16) % 4;
      if (look === 'holiday') {
        if (step % 32 === 0) sound.chord(REST[Math.floor(step / 32) % 4], { at, strum: 0.09, attack: 0.9, hold: 1.2, release: 2.6, gain: 0.16, filter: { freq: 900 } });
        if (step % 32 === 19 || step % 64 === 23) for (const k of [0, 1, 2]) sound.tone({ freq: 3100 + k * 260, to: 3900, release: 0.05, gain: 0.018, at, delay: k * 0.09, pan: 0.5, id: `bird${k}` });
        return;
      }
      const night = look === 'night';
      heat *= 0.985;
      if (s === 0 || s === 8 || (heat > 0.5 && s === 14)) sound.tone({ freq: 118, to: 44, release: 0.16, gain: 0.26, at, id: 'kick' });
      if (!night && (s === 4 || s === 12)) sound.noise({ release: 0.05, gain: 0.05, at, id: 'rim', filter: { type: 'bandpass', freq: 2100, q: 4 } });
      if (s % 4 === 2 || (heat > 0.3 && s % 2 === 0)) sound.noise({ release: 0.03, gain: night ? 0.014 : 0.022, at, id: 'hat', filter: { type: 'highpass', freq: 7000 } });
      const root = (night ? NIGHT_BASS : BASS)[bar];
      if ([0, 3, 6, 10].includes(s)) sound.tone({ freq: root, type: 'triangle', release: night ? 0.42 : 0.24, gain: 0.17, at, id: 'bass' });
    },
  });

  return {
    music,
    setLook(next: LookId) {
      look = next;
      music.bpm = next === 'night' ? 92 : next === 'holiday' ? 72 : 108;
    },
    /** 砌磚：一排喀喀喀 */
    lay(count: number) {
      for (let i = 0; i < Math.min(14, count / 8); i++) sound.click({ delay: 0.1 + i * 0.045, freq: 700 + (i % 5) * 140, gain: 0.07, id: `lay${i}` });
    },
    /** 打字時每變一次，敲一下 */
    type: () => sound.thud({ freq: 210, gain: 0.22, release: 0.07 }),
    react(events: GameEvent[], width: number) {
      const pan = (x: number) => Math.max(-0.7, Math.min(0.7, (x / width) * 1.4 - 0.7));
      for (const e of events) {
        if (e.type === 'brick') {
          heat = Math.min(1, heat + 0.04);
          const note = SCALE[Math.min(SCALE.length - 1, Math.floor(e.combo / 2))];
          sound.tone({ freq: note, type: 'triangle', attack: 0.002, release: 0.13, gain: e.by === 'ball' ? 0.24 : 0.15, id: 'brick', gap: 45 });
          sound.noise({ release: 0.06, gain: 0.17, id: 'chip', gap: 45, filter: { freq: 2600, to: 500 } });
        } else if (e.type === 'nail') {
          sound.tone({ freq: 1244, to: 1180, type: 'square', attack: 0.001, release: 0.22, gain: 0.07, id: 'nail' });
          sound.tone({ freq: 2093, release: 0.3, gain: 0.08, id: 'nail2' });
        } else if (e.type === 'collapse') {
          heat = Math.min(1, heat + e.count * 0.03);
          const weight = Math.min(1, e.count / 30);
          sound.noise({ attack: 0.05, hold: 0.1, release: 0.35 + weight * 0.7, gain: 0.12 + weight * 0.34, id: 'fall', filter: { freq: 700, to: 70 } });
          sound.thud({ freq: 80, gain: 0.3 + weight * 0.4, release: 0.3, delay: 0.06 });
        } else if (e.type === 'land') {
          sound.click({ freq: 260 + Math.random() * 340, gain: 0.12, pan: pan(e.x), id: 'land', gap: 34 });
        } else if (e.type === 'header') {
          sound.tone({ freq: 'G4', to: 'D5', type: 'square', release: 0.09, gain: 0.07, pan: pan(e.x), id: 'header', gap: 50 });
        } else if (e.type === 'paddle') {
          sound.tone({ freq: e.sweet ? 392 : 262, to: e.sweet ? 523 : 196, type: 'triangle', attack: 0.001, release: 0.11, gain: 0.34, pan: pan(e.x), id: 'paddle' });
          sound.noise({ release: 0.03, gain: 0.16, id: 'wood', filter: { type: 'bandpass', freq: 900, q: 3 } });
        } else if (e.type === 'heavy') {
          sound.thud({ freq: 120, gain: 0.7, release: 0.22 });
        } else if (e.type === 'crack') {
          sound.click({ freq: 1300, gain: 0.11, id: 'crack', gap: 45 });
        } else if (e.type === 'bounce') {
          sound.click({ freq: 520, gain: 0.07, pan: pan(e.x), id: 'bounce' });
        } else if (e.type === 'caught') {
          sound.chord(e.kind === 'hammer' ? ['C3', 'G3', 'C4'] : ['E5', 'G5', 'C6'], { strum: 0.06, type: 'triangle', release: 0.3, gain: 0.3 });
        } else if (e.type === 'regrow') {
          sound.sweep(180, 330, 0.12, { type: 'triangle', gain: 0.16 });
        } else if (e.type === 'extend') {
          sound.chord(['C4', 'Eb4', 'Gb4'], { type: 'square', release: 0.5, gain: 0.12 });
        } else if (e.type === 'miss') {
          sound.sweep(300, 70, 0.5, { type: 'triangle', gain: 0.3 });
        }
      }
    },
    clear: () => sound.chord(['C4', 'E4', 'G4', 'C5', 'E5'], { strum: 0.07, type: 'triangle', release: 0.9, gain: 0.42 }),
    over: () => sound.chord(['A3', 'F3', 'D3'], { strum: 0.16, type: 'triangle', release: 0.8, gain: 0.34 }),
  };
}
