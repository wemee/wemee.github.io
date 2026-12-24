import type { Out } from '../live/out';

const cellOf = (out: Pick<Out<any>, 'el'>) => out.el.closest<HTMLElement>('.cell');

/** 使用者自己碰過這一格了沒（示範不算） */
export const touched = (out: Pick<Out<any>, 'el'>) => 'touched' in (cellOf(out)?.dataset ?? {});

/**
 * 代替 out.say。示範到一半被接手，值就停在半路；可是值沒有變，骨架不會重算，
 * 眼前的發現也就沒人說，拖到底的數字更是怎麼拖都沒反應。所以一碰到格子，先把這個畫面的那句話補上。
 */
export function talker(out: Out<any>): (message: string | null) => void {
  const start = { ...out.values };
  let last: string | null = null;
  let met = false;
  const meet = () => {
    if (met) return;
    met = true;
    if (Object.keys(start).some((k) => out.values[k] !== start[k])) out.say(last);
  };
  for (const type of ['pointerdown', 'keydown'] as const) cellOf(out)?.addEventListener(type, meet, { signal: out.signal });
  return (message) => out.say((last = message));
}
