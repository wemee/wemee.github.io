/** 小吃店插單子的那根針。回傳 SVG 字串；每張紙的歪斜由撕下的時間決定，重畫不會跳來跳去。 */
import { createRng } from '@/lib/kit/rng';

const W = 260;
const CX = 130;
/** 畫得出來的張數，再多就壓在一起看不出來了 */
const SHOWN = 26;

export interface SpikeArt {
  svg: string;
  /** 針尖、最上面那張紙，在 viewBox 裡的位置；viewBox 是 260 × height */
  tip: number;
  top: number;
  height: number;
}

/** tall：針有多長。手機放不下桌機那根 */
export function spikeArt(slips: { at: number; lines: number }[], tall: number): SpikeArt {
  const floor = tall + 14;
  const shown = slips.slice(0, SHOWN).reverse(); // 舊的在底下
  const gap = Math.min(13, (tall * 0.62) / Math.max(shown.length, 1));
  const topOf = (count: number) => floor - 22 - gap * count;

  const papers = shown.map(({ at, lines }, i) => {
    const rng = createRng(at % 4294967291);
    const y = topOf(i + 1) + 12;
    const top = i === shown.length - 1;
    // 只插住中間，兩頭會垂下來；底下的被壓平
    const loose = 0.35 + 0.65 * ((i + 1) / shown.length);
    const [l, r] = [rng.range(2, 14) * loose, rng.range(2, 14) * loose];
    const [xl, xr] = [CX - rng.range(74, 96), CX + rng.range(74, 96)];
    const lean = rng.range(-9, 9);
    const deep = 34;
    const [bl, br] = [xl + 16 + lean, xr - 10 + lean];
    const [cl, cr] = [rng.range(-6, 1), rng.range(-6, 1)];
    const front = `M${xl} ${y + l}Q${CX - 42} ${y + cl} ${CX} ${y - 2}Q${CX + 42} ${y + cr} ${xr} ${y + r}`;
    const strokes = top
      ? Array.from({ length: Math.min(lines, 4) }, (_, k) => {
          const ly = y - 26 + k * 6.4;
          const from = CX - 58 - k * 3 + lean * 0.5;
          const to = from + rng.range(40, 106);
          return `<path d="M${from} ${ly + 1}Q${(from + to) / 2} ${ly - 3} ${to} ${ly + rng.range(-1, 2)}" stroke="#16141f" stroke-width="3" stroke-linecap="round" fill="none"/>`;
        }).join('')
      : '';
    return `<path fill="${i % 2 ? '#fffefa' : '#f4f2ea'}" d="${front}L${br} ${y - deep + r * 0.4}Q${CX + 30 + lean} ${y - 5 - deep} ${CX + lean} ${y - 3 - deep}T${bl} ${y - deep + l * 0.4}Z"/>${strokes}<path fill="none" stroke="#1c1a2b" stroke-opacity=".32" stroke-width="1.6" d="${front}"/>`;
  });

  const hole = shown.length ? topOf(shown.length) - 7 : floor - 18;
  const pin = (from: number) => `<path fill="#8b90a0" d="M${CX - 3.5} ${from}V34L${CX} 14l3.5 20V${from}z"/><path fill="#d5d8e0" d="M${CX - 2.2} ${from}V36L${CX - 0.4} 19V${from}z"/>`;
  const height = floor + 34;
  const svg = `<svg viewBox="0 0 ${W} ${height}" aria-hidden="true">
    <ellipse cx="${CX + 14}" cy="${floor + 12}" rx="92" ry="19" fill="#1c1a2b" fill-opacity=".16"/>
    <path fill="#0e0d17" d="M${CX - 78} ${floor - 10}v10c0 11 35 18 78 18s78-7 78-18v-10z"/>
    <ellipse cx="${CX}" cy="${floor - 10}" rx="78" ry="17" fill="#2a2740"/>
    <ellipse cx="${CX}" cy="${floor - 12}" rx="17" ry="4.5" fill="#0e0d17"/>
    ${pin(floor - 12)}${papers.join('')}
    ${shown.length ? `<ellipse cx="${CX}" cy="${hole}" rx="7" ry="2.6" fill="#1c1a2b" fill-opacity=".5"/>${pin(hole)}` : ''}
  </svg>`;
  return { svg, tip: 14, top: shown.length ? topOf(shown.length) : floor - 22, height };
}
