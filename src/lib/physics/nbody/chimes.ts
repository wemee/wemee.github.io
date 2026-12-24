/**
 * 天文台的聲音。兩顆星靠到最近時撥一個音：8 字裡每三分之一圈各靠近兩次，
 * 所以什麼都不做就是一個等間隔的音樂盒；分家之後左右耳各走各的，亂了用聽的就知道。
 */
import { hz, sound, type Voice } from '@/lib/kit/sound';
import { HAND_MASS, type Pass } from './Night';

/** 每一對星一個音。前三個給三顆星用，疊起來是空曠的五度 */
const NOTES = ['D4', 'A4', 'E5', 'G4', 'B4', 'D5', 'F#4', 'A5', 'C5', 'E4'];

let drone: { low: Voice; air: Voice } | null = null;

export const chimes = {
  pass({ universe, pair, distance }: Pass, copies: number, apart: boolean): void {
    // 還疊著的時候兩個宇宙同時撥同一個音，只要響一次
    if (!apart && universe > 0) return;
    const pan = apart && copies > 1 ? (universe / (copies - 1)) * 1.4 - 0.7 : 0;
    const octave = distance < 0.12 ? 4 : distance < 0.36 ? 2 : 1;
    const freq = hz(NOTES[pair % NOTES.length]) * octave * (pan > 0 ? 1.004 : 1);
    const gain = (copies > 2 ? 0.07 : 0.13) * Math.min(1.6, 0.55 / (distance + 0.2)) * (octave > 1 ? 0.6 : 1);
    sound.tone({ freq, gain, pan, attack: 0.004, release: 1.5, id: `pass${pair}:${universe}` });
    sound.tone({ freq: freq * 2.76, gain: gain * 0.22, pan, attack: 0.002, release: 0.28, id: `ting${pair}:${universe}` });
  },

  /** 手在的時候有一股低鳴，越重越響 */
  hand(mass: number): void {
    const weight = mass / HAND_MASS;
    if (weight > 0.02 && !drone && sound.ctx?.state === 'running') {
      drone = {
        low: sound.tone({ freq: 52, type: 'triangle', hold: Infinity, gain: 0.001, id: 'drone' }),
        air: sound.noise({ hold: Infinity, gain: 0.001, filter: { type: 'bandpass', freq: 180, q: 2 }, id: 'air' }),
      };
    }
    if (!drone) return;
    drone.low.volume(0.16 * weight, 0.2);
    drone.low.glide(46 + 14 * weight, 0.3);
    drone.air.volume(0.05 * weight, 0.3);
    if (weight > 0.02) return;
    drone.low.stop(0.4);
    drone.air.stop(0.4);
    drone = null;
  },

  /** 一個音裂成兩個，往兩邊滑開 */
  split(): void {
    sound.tone({ freq: 880, to: 988, gain: 0.14, pan: 0.8, attack: 0.02, release: 2.6 });
    sound.tone({ freq: 880.5, to: 740, gain: 0.14, pan: -0.8, attack: 0.02, release: 2.6 });
    sound.tone({ freq: 110, to: 98, gain: 0.22, attack: 0.05, release: 2.2 });
  },

  lose(side: number): void {
    sound.tone({ freq: 392, to: 98, gain: 0.12, pan: side, attack: 0.03, release: 1.8, id: 'lose', gap: 90 });
  },

  /** 收工：快門闔上 */
  shutter(): void {
    sound.click({ freq: 420, gain: 0.16 });
    setTimeout(() => sound.click({ freq: 260, gain: 0.2 }), 90);
  },

  rewind(seconds: number): void {
    sound.noise({ gain: 0.09, attack: seconds * 0.6, release: seconds * 0.4, filter: { type: 'bandpass', freq: 260, to: 2600, q: 3 } });
    sound.tone({ freq: 98, to: 587, gain: 0.07, type: 'triangle', attack: seconds * 0.7, release: seconds * 0.3 });
  },

  charge(mass: number): void {
    sound.tone({ freq: 160 / Math.sqrt(mass + 0.1), gain: 0.05, release: 0.09, id: 'charge', gap: 70 });
  },

  launch(speed: number): void {
    sound.sweep(180 + speed * 90, 640 + speed * 160, 0.28, { gain: 0.12, type: 'triangle' });
  },

  press: () => sound.click({ freq: 900, gain: 0.12 }),
};
