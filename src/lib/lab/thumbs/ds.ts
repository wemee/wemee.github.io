import { clamp, ease, lerp } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { INK } from '../colors';
import { MONO } from '../plot';
import { TITANIC } from './data';
import type { Thumb } from './types';

/** 891 個人，一人一格。先是一團，然後照性別與艙等站好，活下來的亮著 */
const thumb: Thumb = {
  ratio: 1.6,
  alt: '鐵達尼號 891 名乘客，一人一格，依性別與艙等排成六柱，活下來的亮著',
  make() {
    const rng = createRng(11);
    const PER = 10;
    const people = TITANIC.flatMap((g, k) => Array.from({ length: g.n }, (_, i) => ({ k, i, alive: i < g.alive })));
    const order = rng.shuffle(people.map((_, i) => i));

    return (ctx, w, h, t) => {
      const size = Math.max(10, w / 40);
      const phase = t % 11;
      const base = h - size * 2.1;
      const pitch = Math.min((w - size * 2) / 6 / (PER + 1.6), (base - size * 1.8) / 35);
      const colW = (w - size * 2) / 6;
      const cols = Math.ceil(Math.sqrt((891 * w) / h));
      const cw = (w - size * 2) / cols;

      people.forEach((p, i) => {
        // 每個人出發的時間差一點，看起來才像走過去的
        const wait = (order[i] / 891) * 1.3;
        const go = ease.inOutCubic(clamp((phase - 0.8 - wait) / 1.2, 0, 1)) - ease.inOutCubic(clamp((phase - 9.2 - wait * 0.5) / 1, 0, 1));
        const x0 = size + ((order[i] % cols) + 0.5) * cw;
        const y0 = size + (Math.floor(order[i] / cols) + 0.5) * cw;
        const x1 = size + p.k * colW + (colW - PER * pitch) / 2 + ((p.i % PER) + 0.5) * pitch;
        const y1 = base - (Math.floor(p.i / PER) + 0.5) * pitch;
        const x = lerp(x0, x1, go);
        const y = lerp(y0, y1, go);
        const r = lerp(Math.min(cw * 0.34, pitch * 0.5), pitch * 0.4, go);
        ctx.fillStyle = p.alive ? INK.white : '#235461';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });

      const show = clamp((phase - 3.2) / 0.5, 0, 1) - clamp((phase - 9.2) / 0.4, 0, 1);
      if (show <= 0) return;
      ctx.globalAlpha = show;
      ctx.textAlign = 'center';
      TITANIC.forEach((g, k) => {
        const x = size + (k + 0.5) * colW;
        ctx.font = `${size}px ${MONO}`;
        ctx.fillStyle = INK.dim;
        ctx.textBaseline = 'middle';
        ctx.fillText(g.label, x, h - size * 1.05);
        ctx.font = `700 ${size * 1.15}px ${MONO}`;
        ctx.fillStyle = INK.text;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(`${Math.round((g.alive / g.n) * 100)}%`, x, base - Math.ceil(g.n / PER) * pitch - size * 0.5);
      });
      ctx.globalAlpha = 1;
    };
  },
};
export default thumb;
