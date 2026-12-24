/** 火柴的聲音：點著的時候走到哪、細細碎碎燒到哪；裂成 2、4、8 塊就劈啪 2、4、8 聲，一聲比一聲高；長回一整塊，低低一聲 */
import { clamp, sound, type Sound } from '@/lib/kit';
import type { Fire } from './fire';

/** 只響前三層（2、4、8 塊）。再裂下去，眼睛也分不出來了 */
const LAYERS = 3;
/** 2 + 4 + 8 */
const POPS = 2 ** (LAYERS + 1) - 2;
/** 每一層裡，兩聲之間隔幾步（一步 1/60 秒） */
const GAPS = [5.4, 2.5, 1.2];

export function createCrackle(out: Sound = sound, random: () => number = Math.random) {
  /** 裂到第幾層：0 是一整塊，1 是兩塊 */
  let layer = 0;
  let walked = 0;
  let next = 12;
  /** 排隊等著響的：從最低的數來第幾聲、多大聲、再等幾步 */
  let queue: { order: number; gain: number; wait: number }[] = [];

  const crack = (at: number) => {
    const n = 2 ** at;
    for (let i = 0; i < n; i++) queue.push({ order: n - 2 + i, gain: (0.5 / Math.sqrt(n)) * (0.75 + 0.5 * random()), wait: i * GAPS[at - 1] });
  };
  const pop = (order: number, gain: number) => {
    const freq = 480 * 2 ** ((2.4 * order) / (POPS - 1));
    out.tone({ type: 'triangle', freq, to: freq * 0.6, attack: 0.001, release: 0.035, gain: gain * 0.6, id: `ju-pop${order}` });
    out.noise({ attack: 0.001, release: 0.03, gain, filter: { type: 'bandpass', freq: freq * 2, q: 1.5 }, id: `ju-snap${order}` });
  };
  const heal = () =>
    out.tone({ type: 'triangle', freq: 165, to: 124, attack: 0.03, release: 0.55, gain: 0.22, filter: { freq: 700 }, id: 'ju-heal', gap: 700 });
  const burn = () =>
    out.noise({
      attack: 0.001,
      release: 0.012 + 0.03 * random(),
      gain: 0.06 + 0.1 * random(),
      filter: { type: 'bandpass', freq: 1600 + 3600 * random(), q: 2 },
      id: 'ju-burn',
      gap: 45 + 70 * random(),
    });

  /** 每一步叫一次：火柴走了幾 px、火現在的樣子、是不是自己在演 */
  return (px: number, fire: Pick<Fire, 'broken' | 'k'>, demo: boolean) => {
    const before = layer;
    layer = fire.broken ? clamp(Math.floor(fire.k) + 1, 0, LAYERS) : 0;
    if (demo || !fire.broken) queue = [];
    if (demo) return;
    // 在邊緣抖一下，還沒真的裂成兩塊就回來的，兩種聲音都不出。減少動態效果會一次跳到底，只響第一層
    if (layer > before) crack(before + 1);
    else if (before && !fire.broken) heal();
    queue = queue.filter((one) => {
      if (one.wait-- > 0) return true;
      pop(one.order, one.gain);
      return false;
    });
    // 出了邊緣火柴就熄了，沒有東西在燒
    if (fire.broken) return;
    walked += px;
    if (walked < next) return;
    walked = 0;
    next = 8 + 16 * random();
    burn();
  };
}
