/**
 * 什麼時候出聲：球從磁鐵上面掠過，嗡一下；答案定下來（線變色）那一刻，喀一聲。
 * 一大群一起放手的時候不一顆一顆響：放手嗡一聲，整張圖長完喀一聲，就這樣。
 * 只看 show 的狀態，不碰物理。自己演的時候不出聲。
 */
import { sound, type Sound } from '@/lib/kit/sound';
import { MAGNETS, nearest, SPAN } from './pendulum';
import type { Ink, Show } from './show';
import type { Swarm, Swing } from './swing';

/** 進到這麼近算經過，要離開到這麼遠才算走了，在邊上晃才不會一直響 */
const NEAR = 0.5;
const FAR = 0.65;
/** 衝得最快的時候大約每秒多遠 */
const FAST = 7;
/** 三顆各有一個音 */
const NOTES = ['E3', 'A2', 'C3'];

export function createHum(engine: Pick<Sound, 'tone' | 'click' | 'thud'> = sound) {
  let swing: Swing | null = null;
  let swarm: Swarm | null = null;
  let phase = '';
  let over = false;
  let decided = false;
  let before = { x: 0, y: 0 };

  const clack = (pan: number) => {
    engine.click({ freq: 1300, gain: 0.16, pan, id: 'clack', gap: 150 });
    engine.thud({ freq: 210, gain: 0.16, release: 0.06, pan, id: 'clack-body', gap: 150 });
  };

  /** 每一步 show.tick() 之後叫一次 */
  return (show: Show<Ink>, dt: number) => {
    const quiet = show.attract;

    if (show.swarm && show.swarm.now > 0 && show.swarm !== swarm) {
      swarm = show.swarm;
      if (!quiet) engine.tone({ freq: 'E2', type: 'sawtooth', attack: 0.25, hold: 0.1, release: 1.1, gain: 0.07, filter: { freq: 520, to: 160 }, id: 'rush' });
    }
    if (phase === 'swarm' && show.phase === 'map' && !quiet) clack(0);
    phase = show.phase;

    const now = show.swing;
    if (!now) return void (swing = null);
    const { x, y } = now.at;
    const m = MAGNETS[nearest(x, y)];
    const far = Math.hypot(x - m.x, y - m.y);
    const pan = (x / SPAN) * 1.2;
    if (now !== swing) {
      swing = now;
      before = { ...now.start };
      // 本來就在磁鐵旁邊放手的，要出去再回來才算經過
      over = Math.hypot(before.x - m.x, before.y - m.y) < NEAR;
      decided = false;
    }
    if (!decided && far < NEAR && !over) {
      over = true;
      const speed = Math.min(1, Math.hypot(x - before.x, y - before.y) / dt / FAST);
      if (!quiet) engine.tone({ freq: NOTES[nearest(x, y)], type: 'sawtooth', attack: 0.06, hold: 0.04, release: 0.3, gain: 0.04 + 0.06 * speed, pan, filter: { freq: 420 + 500 * speed, to: 220 }, id: 'hum', gap: 90 });
    } else if (far > FAR) over = false;
    before = { x, y };
    if (now.who !== null && !decided) {
      decided = true;
      if (!quiet) clack(pan);
    }
  };
}
