/** 狼煙的聲音。鼓、木、弦、風，全部合成；左右位置跟著畫面，越遠越小聲。 */
import { createRng } from '@/lib/kit/rng';
import { sound, type Voice } from '@/lib/kit/sound';
import { ROAD, WarCore, type Event, type Kind } from './core';

/** 羽調式五聲音階，聽起來是古琴，不是哪一首曲子 */
const SCALE = [110, 130.8, 146.8, 164.8, 196, 220, 261.6, 293.7, 329.6, 392, 440];

export function createAudio() {
  const rng = createRng(12);
  let wind: Voice | null = null;
  let hoof = 0;
  let scrape = 0;
  let crackle = 0;
  /** 0～1，前線離你多近、是不是天黑了 */
  let tension = 0;
  let on = false;

  const pan = (at: number) => (at / ROAD) * 1.4 - 0.7;
  /** 從你的城聽過去 */
  const near = (at: number) => 1 - 0.72 * (at / ROAD);

  const beat = sound.sequence({
    bpm: 56,
    stepsPerBeat: 4,
    play(step, at) {
      if (!on) return;
      const s = step % 32;
      if (tension > 0.35 && (s % 8 === 0 || (tension > 0.7 && s % 8 === 3))) {
        sound.tone({ at, freq: 62, to: 38, release: 0.32, gain: 0.1 + tension * 0.16, id: 'pulse' });
      }
      // 弦音稀稀落落，大多數時間是安靜的
      if (s % 4 === 0 && rng.chance(0.2)) {
        const i = rng.int(0, SCALE.length - 1);
        sound.pluck(SCALE[i], { at, gain: 0.07, release: 1.4, pan: rng.range(-0.4, 0.4) });
        if (rng.chance(0.3)) sound.pluck(SCALE[Math.max(0, i - 2)], { at: at + 0.16, gain: 0.05, release: 1.4 });
      }
    },
  });

  const drum = (delay: number, gain: number, freq = 74) => {
    sound.tone({ freq: freq * 1.5, to: freq * 0.62, glide: 0.12, release: 0.42, gain, delay, id: `drum${delay}` });
    sound.noise({ release: 0.07, gain: gain * 0.35, delay, filter: { freq: 900, to: 200 }, id: `skin${delay}` });
  };
  const gong = (gain: number) => [98, 147.6, 233.5, 311].forEach((f, i) => sound.tone({ freq: f, to: f * 0.985, attack: 0.02, release: 3.6 - i * 0.5, gain: gain / (i + 1), type: 'sine', id: `gong${i}` }));

  return {
    start() {
      on = true;
      if (!beat.playing) beat.start();
    },
    stop() {
      on = false;
      beat.stop();
    },
    /** 每一步：馬蹄、磨墨聲、火的劈啪 */
    tick(core: WarCore, dt: number) {
      if (!wind && sound.ctx?.state === 'running') wind = sound.noise({ hold: Infinity, attack: 2, gain: 0.018, filter: { type: 'bandpass', freq: 420, q: 0.7 } });
      if (wind && rng.chance(dt * 0.5)) wind.glide(rng.range(260, 760), 3);
      if (core.winner !== null) return;
      tension = Math.max(Math.min(1, Math.max(0, core.front(1) - 350) / 450), core.t > 205 ? 1 : 0);
      hoof -= dt;
      if (hoof <= 0) {
        hoof = 0.115;
        const riders = core.squads.filter((s) => (s.kind === 'horse' || s.kind === 'general') && !s.fighting && (s.side === 0 || core.canSee(0, WarCore.at(s))));
        for (const s of riders.slice(0, 2)) if (rng.chance(0.75)) {
          const at = WarCore.at(s);
          sound.tone({ freq: rng.range(150, 210), to: 80, release: 0.045, gain: 0.085 * near(at), pan: pan(at), id: `hoof${s.id}`, gap: 60 });
          sound.noise({ release: 0.03, gain: 0.05 * near(at), pan: pan(at), filter: { freq: rng.range(900, 1500) }, id: `dirt${s.id}`, gap: 60 });
        }
      }
      if (core.t < core.armies[0].busyUntil) {
        scrape -= dt;
        if (scrape <= 0) {
          scrape = 0.62;
          sound.noise({ attack: 0.16, release: 0.34, gain: 0.045, filter: { type: 'bandpass', freq: 700, to: 1300, q: 1.4 }, id: 'scrape' });
        }
      }
      if (core.fires.some((f) => core.t > f.from)) {
        crackle -= dt;
        if (crackle <= 0) {
          crackle = rng.range(0.03, 0.16);
          sound.noise({ release: 0.02, gain: rng.range(0.03, 0.1), filter: { type: 'highpass', freq: rng.range(1200, 3600) }, id: 'crackle' });
        }
      }
    },
    /** 木印敲在紙上 */
    stamp(kind: Kind) {
      sound.thud({ freq: { shield: 82, bow: 118, horse: 98 }[kind], gain: 0.62, release: 0.16 });
      sound.click({ freq: { shield: 700, bow: 1300, horse: 950 }[kind], gain: 0.16 });
    },
    /** 省下來的墨滴回墨池 */
    drop() {
      sound.tone({ freq: 620, to: 1180, glide: 0.07, release: 0.12, gain: 0.16, type: 'sine', id: 'drop' });
      sound.pluck(440, { gain: 0.12, delay: 0.05, release: 0.6 });
    },
    refuse() {
      sound.noise({ release: 0.09, gain: 0.08, filter: { freq: 500 } });
    },
    brush(speed: number) {
      sound.noise({ attack: 0.02, release: 0.09, gain: Math.min(0.07, 0.015 + speed * 0.002), filter: { type: 'highpass', freq: 2400 }, id: 'bristle', gap: 55 });
    },
    on(e: Event, core: WarCore) {
      const heard = (at: number) => core.canSee(0, at) || core.winner !== null;
      switch (e.type) {
        case 'smoke': {
          if (e.viewer !== 0 || !e.fresh) break;
          const at = [260, 380, 500, 620, 740][e.beacon];
          const loud = near(at);
          sound.noise({ attack: 0.05, release: 0.7, gain: 0.2 * loud, pan: pan(at), filter: { type: 'bandpass', freq: 380, to: 1500, q: 0.8 }, id: `whoosh${e.beacon}` });
          // 越近的那座鼓聲越低越重
          drum(0.05, 0.34 * loud + 0.1, 60 + e.beacon * 13);
          if (e.smoke.kind === 'horse') for (const d of [0.3, 0.4, 0.5]) sound.tone({ freq: 190, to: 90, release: 0.05, gain: 0.12 * loud, delay: d, pan: pan(at), id: `clop${d}` });
          if (e.smoke.kind === 'shield') for (const d of [0.32, 0.62]) drum(d, 0.16 * loud, 96);
          if (e.smoke.kind === 'bow') sound.pluck(392, { delay: 0.3, gain: 0.16 * loud, release: 0.5, pan: pan(at) });
          if (e.smoke.kind === 'general') gong(0.16);
          break;
        }
        case 'hit':
          if (!heard(e.at)) break;
          if (e.kind === 'bow') sound.noise({ release: 0.05, gain: 0.1, pan: pan(e.at), filter: { freq: 1400 }, id: 'thunk', gap: 70 });
          else {
            sound.noise({ release: 0.05, gain: e.strong ? 0.2 : 0.12, pan: pan(e.at), filter: { type: 'bandpass', freq: rng.range(2200, 4200), q: 3 }, id: 'clash', gap: 90 });
            if (rng.chance(0.5)) sound.tone({ type: 'triangle', freq: rng.range(1500, 2600), release: 0.07, gain: 0.06, pan: pan(e.at), id: 'ring', gap: 120 });
          }
          break;
        case 'charge':
          if (heard(e.at)) sound.thud({ freq: e.blocked ? 150 : 88, gain: 0.55, release: 0.2, pan: pan(e.at) });
          break;
        case 'shoot':
          if (e.side === 0 || heard(e.at)) sound.noise({ attack: 0.02, release: 0.16, gain: 0.08, pan: pan(e.at), filter: { type: 'bandpass', freq: 3200, to: 1100, q: 1.2 }, id: 'arrow', gap: 80 });
          break;
        case 'fall':
          if (heard(e.at)) sound.noise({ release: 0.22, gain: 0.09, pan: pan(e.at), filter: { freq: 420, to: 120 }, id: 'fall', gap: 90 });
          break;
        case 'ram':
          sound.thud({ freq: 52, gain: e.side === 0 ? 0.9 : 0.45, release: 0.5, pan: e.side === 0 ? -0.4 : 0.6 });
          sound.noise({ release: 0.3, gain: e.side === 0 ? 0.24 : 0.12, filter: { freq: 1100, to: 160 }, id: 'gate' });
          break;
        case 'read':
          // 看對：筆在煙上劃一道；看錯：木頭悶一聲
          if (e.side !== 0) break;
          if (e.ok) {
            sound.noise({ attack: 0.03, release: 0.16, gain: 0.16, delay: 0.1, filter: { type: 'bandpass', freq: 900, to: 3200, q: 0.9 }, id: 'slash' });
            sound.pluck(329.6, { gain: 0.2, delay: 0.16, release: 0.9 });
          } else sound.thud({ freq: 62, gain: 0.34, release: 0.2, delay: 0.12 });
          break;
        case 'grind':
          if (e.side === 0 && e.done) sound.chord([220, 329.6], { strum: 0.09, gain: 0.16, type: 'triangle', release: 0.7 });
          break;
        case 'fire':
          sound.noise({ attack: 0.5, release: 1.1, gain: 0.22, pan: pan(e.at), filter: { freq: 300, to: 1700 }, id: 'blaze' });
          break;
        case 'drum':
          if (e.side === 0 || heard(e.at)) [0, 0.24, 0.48, 0.6, 0.72].forEach((d, i) => drum(d, (e.side === 0 ? 0.5 : 0.26) * (i === 4 ? 1.2 : 0.85)));
          break;
        case 'scout':
          if (e.side === 0) {
            sound.noise({ attack: 0.08, release: 0.4, gain: 0.1, filter: { type: 'highpass', freq: 1800 }, id: 'sweep' });
            sound.pluck(329.6, { gain: 0.14, delay: 0.1 });
          }
          break;
        case 'general':
          if (e.side === 0) {
            for (const [f, d] of [[110, 0], [146.8, 0.42]]) sound.tone({ type: 'sawtooth', freq: f, attack: 0.06, hold: 0.28, release: 0.4, gain: 0.13, delay: d, filter: { freq: 900 }, id: `horn${d}` });
            drum(0, 0.6);
            drum(0.42, 0.7);
          }
          break;
        case 'dusk':
          sound.pluck(110, { gain: 0.22 });
          break;
        case 'night':
          gong(0.34);
          break;
        case 'over':
          if (e.winner === 0) {
            gong(0.26);
            [220, 261.6, 293.7, 329.6, 440].forEach((f, i) => {
              // 對著畫面上一座一座傳過去的烽火
              sound.pluck(f, { gain: 0.3, delay: 0.9 + i * 0.55 });
              drum(0.9 + i * 0.55, 0.4, 66 + i * 6);
            });
          } else {
            sound.thud({ freq: 44, gain: 0.9, release: 0.9 });
            [220, 196, 146.8, 110].forEach((f, i) => sound.pluck(f, { gain: 0.24, delay: 0.7 + i * 0.5 }));
          }
          break;
        default:
          break;
      }
    },
  };
}
