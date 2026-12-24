import { describe, expect, it, vi } from 'vitest';
import page from '@/pages/game/breakout.astro?raw';
import { createAutopilot } from './ai';
import { BreakoutCore, type Twist } from './core';
import { fieldFor } from './field';
import { GLYPHS } from './glyphs';
import { LOOKS, NOTE_GROW, Scene, noteBorder } from './scene';
import { buildWall, toGlyphs } from './wall';

vi.setConfig({ testTimeout: 60_000 });

const DT = 1 / 60;
const SCREENS = [[1280, 800], [390, 844], [320, 568], [844, 390]] as const;

function start(word: string, [w, h]: readonly [number, number], twist?: Twist, seed = 1) {
  const { field, mask } = fieldFor(w, h, toGlyphs(word, GLYPHS, () => {
    throw new Error(word);
  }));
  const core = new BreakoutCore(field, buildWall(mask), { seed, twist });
  return { core, scene: new Scene(core, LOOKS.day) };
}

/** 磚的四個角最低到哪 */
const bottomOf = (s: { y: number; w: number; h: number; turn: number }) => s.y + (Math.abs(Math.sin(s.turn)) * s.w + Math.abs(Math.cos(s.turn)) * s.h) / 2;

describe('瓦礫', () => {
  it.each(SCREENS)('%i×%i 房租打到底，每一塊都有東西墊著，不會浮起來', (...size) => {
    const { core, scene } = start('房租', size, 'regrow');
    const pilot = createAutopilot();
    for (let t = 0; t < 60 * 90; t++) {
      core.step(DT, { x: pilot.think(core), launch: core.held });
      scene.react(core.events);
      scene.update(DT);
    }
    const { rubble } = scene;
    const floor = core.field.h;
    expect(rubble.length).toBeGreaterThan(40);
    for (const [i, s] of rubble.entries()) {
      const under = rubble.slice(0, i).filter((o) => Math.abs(o.x - s.x) < (o.w + s.w) / 2 + 9);
      const ground = Math.min(floor, ...under.map((o) => o.y - o.h));
      expect(bottomOf(s)).toBeGreaterThan(ground - 1);
    }
    // 第一層貼著地板
    expect(Math.max(...rubble.map(bottomOf))).toBeGreaterThanOrEqual(floor - 0.5);
    expect(Math.min(...rubble.map((s) => s.y))).toBeGreaterThan(floor - 40);
    expect(rubble.length).toBeLessThan(1200);
  });
});

describe('貼紙', () => {
  it.each(SCREENS)('%i×%i 不管垮在哪、垮多大，整張都在畫面裡', (...size) => {
    const { core, scene } = start('失眠', size);
    const { w } = core.field;
    for (const x of [-20, 0, w * 0.3, w * 0.5, w * 0.8, w, w + 40])
      for (const count of [8, 53, 140])
        for (const spread of [40, w * 0.5, w]) {
          scene.notes = [];
          scene.react([{ type: 'collapse', count, x, y: 300, w: spread }]);
          const [note] = scene.notes;
          const half = ((scene.measure(note.text, note.size) + noteBorder(note.size)) * NOTE_GROW) / 2;
          expect(note.x - half).toBeGreaterThanOrEqual(0);
          expect(note.x + half).toBeLessThanOrEqual(w);
          expect(note.size).toBeGreaterThan(20);
        }
  });

  it.each(SCREENS)('%i×%i 垮在牆腳也不會蓋到牆下面那行字，牆往下壓就跟著走', (...size) => {
    const { core, scene } = start('主管', size, 'lower');
    const { field, wall } = core;
    core.drop = 40;
    const foot = field.oy + core.drop + wall.rows * field.cell;
    for (const count of [8, 53, 140]) {
      scene.notes = [];
      scene.react([{ type: 'collapse', count, x: field.w * 0.7, y: foot - 5, w: field.w }]);
      const [note] = scene.notes;
      const tilt = Math.abs(Math.sin(note.turn)) * note.half;
      expect(note.y + core.drop + note.size / 2 + tilt).toBeLessThanOrEqual(foot);
    }
  });
});

describe('顏色', () => {
  const light = (hex: string) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).reduce((sum, v, i) => sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), 0);
  const contrast = (a: string, b: string) => {
    const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };

  it('三張臉的字和輸入框裡的淡字，對底色都有 4.5:1', () => {
    const looks = [...page.matchAll(/--bg: (#\w{6}); --ink: (#\w{6});.*?--hint: (#\w{6});/g)];
    expect(looks).toHaveLength(3);
    for (const [, bg, ink, hint] of looks) {
      expect(contrast(ink, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(hint, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('貼紙上的字也是', () => {
    for (const look of Object.values(LOOKS)) expect(contrast(look.note, look.gift)).toBeGreaterThanOrEqual(4.5);
  });
});
