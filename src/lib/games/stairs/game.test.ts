/** 換手、出局、結算這條線。畫布與聲音換成假的，規則是真的 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/kit', async (original) => ({
  ...(await original<typeof import('@/lib/kit')>()),
  fitCanvas: () => ({ canvas: document.createElement('canvas'), ctx: {}, width: 1280, height: 800, destroy() {} }),
  createLoop: () => ({ timeScale: 1, start() {}, pause() {}, step() {}, freeze() {}, destroy() {} }),
}));
vi.mock('./sounds', () => {
  const quiet = new Proxy({}, { get: () => () => {} });
  return { sfx: quiet, truck: quiet, enterRoom: () => {} };
});

import { StairsGame, type Result, type State } from '../StairsGame';
import { storeyOf } from './building';

interface Inside {
  pilot: unknown;
  update(dt: number): void;
  cam: number;
  me: { y: number };
}

beforeAll(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Object.defineProperty(document, 'fonts', { value: { load: async () => [] }, configurable: true });
});

const start = (no: number) => {
  const got: { state: State; result?: Result; hud?: { seconds: number; storey: number } } = { state: 'demo' };
  const game = new StairsGame(
    document.createElement('div'),
    { state: (s) => (got.state = s), hud: (h) => (got.hud = h), over: (r) => (got.result = r) },
    no,
  );
  const inside = game as unknown as Inside;
  return { game, inside, got, tick: () => inside.update(1 / 60) };
};

describe('出局', () => {
  it('張太太早就出局了，你才死：鏡頭留在你這裡繼續往下，不會跳回她那一層', () => {
    const { game, inside, got, tick } = start(51364);
    game.play();
    game.autopilot();
    for (let i = 0; i < 60 * 120 && game.core.cam - game.chang.cam < 700; i++) tick();
    expect(game.chang.you.dead).not.toBeNull();
    expect(game.state).toBe('play');

    inside.pilot = null;
    game.dir = 0;
    game.core.you.hp = 1;
    let before = inside.cam;
    const lowest = { play: 0, falling: 0 };
    for (let i = 0; i < 60 * 30 && got.state !== 'over'; i++) {
      tick();
      expect(inside.cam).toBeGreaterThanOrEqual(before);
      expect(inside.cam - before).toBeLessThan(6);
      before = inside.cam;
      if (game.state === 'falling') lowest.falling = Math.max(lowest.falling, inside.me.y);
    }
    expect(got.state).toBe('over');
    // 結算之後也一樣，而且真的看得到自己往下掉
    for (let i = 0; i < 300; i++) {
      tick();
      expect(inside.cam).toBeGreaterThanOrEqual(before);
      before = inside.cam;
    }
    expect(lowest.falling).toBeGreaterThan(game.core.you.y);
    expect(storeyOf(game.core.you.deepest)).toBe(got.result!.storey);
  });

  it('出局之後鏡頭還在走，但秒數停在那一刻', () => {
    const { game, got, tick } = start(12345);
    game.play();
    for (let i = 0; i < 60 * 60 && got.state !== 'over'; i++) tick();
    const seconds = got.result!.seconds;
    expect(Math.floor(seconds)).toBe(got.hud!.seconds);
    for (let i = 0; i < 200; i++) tick();
    expect(got.hud!.seconds).toBe(Math.floor(seconds));
    expect(game.core.t / 60).toBeGreaterThan(seconds + 3);
  });

  it('你先死，張太太還在跑：兩個人的鏡頭一直對得上', () => {
    const { game, inside, got, tick } = start(24680);
    game.play();
    for (let i = 0; i < 60 * 60 && got.state !== 'over'; i++) tick();
    while (!game.chang.you.dead) {
      tick();
      if (!game.chang.you.dead) expect(inside.cam).toBe(game.chang.cam);
    }
  });
});
