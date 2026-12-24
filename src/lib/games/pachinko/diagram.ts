/** 三個狀態怎麼接，箭頭上的機率從規格算出來。X 光片和下面的銘板用同一張 */
import { digipachi, hanemono } from './index';
import { expected } from './expected';
import type { MachineId } from './session';

const pct = (p: number) => `${Math.round(p * 100)}%`;

/** a：平常→大當，b：大當→連莊，back：大當→平常，c：連莊→大當，out：連莊→平常 */
const ODDS: Record<MachineId, { a: string; b: string; back: string; c: string; out: string }> = {
  digipachi: {
    a: '1/99.9', b: pct(digipachi.spec.rushProb), back: pct(1 - digipachi.spec.rushProb),
    c: pct(expected.digipachi.streak), out: pct(1 - expected.digipachi.streak),
  },
  hanemono: { a: `1/${1 / hanemono.spec.vProb}`, b: '', back: pct(1 - hanemono.spec.continueProb), c: pct(hanemono.spec.continueProb), out: '' },
  mix: { a: '1/99.9', b: '100%', back: '', c: pct(expected.mix.streak), out: pct(1 - expected.mix.streak) },
};

export function diagram(id: MachineId): string {
  const o = ODDS[id];
  const node = (state: string, x: number, label: string) =>
    `<g data-node="${state}"><rect x="${x - 34}" y="44" width="68" height="32" rx="3"/><text x="${x}" y="65.5">${label}</text></g>`;
  const arrow = (d: string, x: number, y: number, label: string) =>
    label ? `<path d="${d}" marker-end="url(#pk-arrow)"/><text class="odds" x="${x}" y="${y}">${label}</text>` : '';
  const loop = id === 'hanemono';
  return `<svg viewBox="0 0 400 112" role="img" aria-label="狀態圖"><defs><marker id="pk-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8z"/></marker></defs>${
    arrow('M76 54 H164', 120, 47, o.a)
  }${
    loop
      ? `${arrow('M164 68 H76', 120, 84, o.back)}${arrow('M236 52 C290 26 290 94 238 70', 290, 65, `${o.c} 再一回合`).replace('class="odds"', 'class="odds left"')}`
      : `${arrow('M164 68 H76', 120, 84, o.back)}${arrow('M236 54 H324', 280, 47, o.b)}${arrow('M324 68 H236', 280, 84, o.c)}${arrow('M360 78 C360 104 340 104 320 104 H80 C60 104 40 104 40 80', 200, 100, o.out)}`
  }${node('NORMAL', 40, '平常')}${node('JACKPOT', 200, '大當')}${loop ? '' : node('ST', 360, '連莊')}</svg>`;
}
