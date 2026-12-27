/**
 * 一塊會自己打的小場地：給一組電腦，放一場給人看。頁面下半部的幾段都用它。
 */
import { createLoop } from '@/lib/kit';
import type { Driver } from './bots';
import { TICKS, type LawName } from './rules';
import { TankCore, type BattleState } from './TankCore';
import { createView } from './view';

export interface Match {
  seed: number;
  law?: LawName;
  /** 八台各由誰開；null 是空位，開場就不在 */
  drivers: (Driver | null)[];
}

export interface ArenaOptions {
  /** 幾倍速，預設 1 */
  speed?: number;
  tick?(s: BattleState): void;
  end?(s: BattleState): void;
}

export function createArena(box: HTMLElement, options: ArenaOptions = {}) {
  let core: TankCore | null = null;
  let drivers: (Driver | null)[] = [];
  let running = false;
  const view = createView(box, () => loop.step(0));
  const loop = createLoop({
    hz: TICKS,
    element: box,
    update() {
      const s = core?.getState();
      if (!s || !running || s.over) return;
      view.feed(core!.step(drivers.map((d, i) => d?.act(s, i) ?? 0)).info!.events, s);
      options.tick?.(s);
      if (s.over) options.end?.(s);
    },
    render(alpha, frame) {
      const s = core?.getState();
      if (s) view.draw(s, { sub: running ? alpha : 0, frame, viewer: null, me: null, choose: null });
    },
  });
  loop.timeScale = options.speed ?? 1;

  return {
    /** 擺好陣容，先不開打 */
    set(match: Match) {
      core = new TankCore({ seed: match.seed, law: match.law });
      drivers = match.drivers;
      running = false;
      const s = core.getState();
      s.tanks.forEach((t, i) => (t.alive = drivers[i] !== null));
      view.reset(s);
      loop.start();
      loop.step(0);
    },
    go() {
      running = true;
    },
    get state() {
      return core?.getState() ?? null;
    },
    get running() {
      return running && !core?.getState().over;
    },
    loop,
  };
}
export type Arena = ReturnType<typeof createArena>;
