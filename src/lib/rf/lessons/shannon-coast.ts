/** 地圖背面那張大圖：一支旗子，只插得到聽得懂的地方，就是插不過那條線。 */
import { fitCanvas } from '@/lib/kit/canvas';
import { onDrag } from '@/lib/kit/input';
import { clamp, damp, reducedMotion } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { sound } from '@/lib/kit/sound';
import { halo, INK, MAP_FONT } from '@/lib/rf/map/basemap';
import { RADIO_PRESETS } from '../radio';
import { BANDWIDTH, limitBps } from './shannon';
import { chartAt, chartX, chartY, drawLimit, PAPER, type Chart } from './shannon-view';

const box = document.querySelector<HTMLElement>('#coast')!;
const flag = document.querySelector<HTMLElement>('#flag')!;
const said = document.querySelector<HTMLElement>('#coast-said')!;
const NAMES: Record<string, string> = { 'lora-longfast': 'LoRa', wifi: 'Wi-Fi 4', lte: '4G', 'vhf-voice': '業餘無線電' };
const still = reducedMotion();

const view = fitCanvas(box, { onResize: () => draw() });
/** 縱軸用每 Hz 每秒幾個位元比，寬窄不同的系統才能放在一起。直接借 250 kHz 那條線的刻度 */
const chart = (): Chart => ({ width: view.width, height: view.height, snr: [-25, 32], bps: [0.0028 * BANDWIDTH, 26 * BANDWIDTH], pad: { left: 46, right: 2, top: 2, bottom: 34 } });
let at = { snr: -8, eff: 0.05 };
let bump = { snr: 0, push: 0 };

function draw() {
  const c = chart();
  if (!c.width) return;
  const { ctx } = view;
  view.clear();
  drawLimit(ctx, c, [], { bump: bump.push > 0.3 ? bump : undefined, big: true });
  ctx.fillStyle = INK;
  ctx.font = `13px ${MAP_FONT}`;
  ctx.textBaseline = 'middle';
  const floor = c.height - c.pad.bottom;
  ctx.textAlign = 'center';
  for (const snr of [-20, -10, 0, 10, 20, 30]) {
    const x = chartX(c, snr);
    ctx.fillRect(x - 0.7, floor, 1.4, 6);
    ctx.fillText(String(snr).replace('-', '−'), x, floor + 17);
  }
  ctx.textAlign = 'right';
  for (const eff of [0.01, 0.1, 1, 10]) {
    const y = chartY(c, eff * BANDWIDTH);
    ctx.fillRect(c.pad.left - 6, y - 0.7, 6, 1.4);
    ctx.fillText(String(eff), c.pad.left - 10, y);
  }
  ctx.textAlign = 'left';
  halo(ctx, '沒有人聽得懂', c.pad.left + 14, 24, INK, PAPER, 5);
  ctx.save();
  // 沿著線寫字
  const [x0, x1] = [chartX(c, -14), chartX(c, -2)];
  const [y0, y1] = [chartY(c, limitBps(-14)), chartY(c, limitBps(-2))];
  ctx.translate((x0 + x1) / 2, (y0 + y1) / 2);
  ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
  ctx.textAlign = 'center';
  ctx.font = `16px ${MAP_FONT}`;
  halo(ctx, '夏農極限', 0, -16, INK, PAPER, 5);
  ctx.restore();
  for (const p of RADIO_PRESETS) {
    const x = chartX(c, p.snrDb);
    const y = chartY(c, (p.actualBitrate / p.bandwidthHz) * BANDWIDTH);
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 8);
    ctx.lineTo(x + 7.5, y + 5);
    ctx.lineTo(x - 7.5, y + 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.font = `15px ${MAP_FONT}`;
    // Wi-Fi 的左邊就是 4G，窄的時候會疊在一起，寫在底下
    const under = p.id === 'wifi';
    ctx.textAlign = under ? 'center' : 'left';
    halo(ctx, NAMES[p.id], under ? x : x + 13, under ? y + 17 : y + 2, INK, 'rgba(230, 236, 208, 0.9)', 4);
  }
  flag.style.translate = `${chartX(c, at.snr).toFixed(1)}px ${chartY(c, at.eff * BANDWIDTH).toFixed(1)}px`;
}

function plant(snr: number, eff: number, over = 0) {
  const top = limitBps(snr) / BANDWIDTH;
  const stopped = eff >= top;
  if (stopped && over > 12 && bump.push < 4) sound.thud({ freq: 90, gain: 0.3, release: 0.1, id: 'coast', gap: 200 });
  bump = { snr, push: stopped ? Math.min(16, over * 0.12) : 0 };
  at = { snr, eff: Math.min(eff, top) };
  const db = `${snr < 0 ? '−' : ''}${Math.abs(snr).toFixed(0)} dB`;
  const each = at.eff < 0.1 ? at.eff.toFixed(3) : at.eff.toFixed(1);
  said.textContent = stopped
    ? `過不去。SNR ${db} 的時候，每 Hz 每秒最多 ${each} 個位元。不是你不夠努力，是沒有這種講法。`
    : `SNR ${db}，每 Hz 每秒 ${each} 個位元：做得到，用到上限的 ${Math.max(1, Math.round((at.eff / top) * 100))}%。`;
  draw();
}

const point = (e: PointerEvent) => view.point(e);
let grab = { x: 0, y: 0 };
const go = (px: number, py: number) => {
  const c = chart();
  const want = chartAt(c, clamp(px, c.pad.left + 4, c.width - 8), clamp(py, 8, c.height - c.pad.bottom - 4));
  plant(want.snr, want.bps / BANDWIDTH, chartY(c, limitBps(want.snr)) - py);
};
onDrag(flag, {
  point,
  start(p) {
    const c = chart();
    grab = { x: chartX(c, at.snr) - p.x, y: chartY(c, at.eff * BANDWIDTH) - p.y };
    flag.classList.add('is-held');
  },
  move: (p) => go(p.x + grab.x, p.y + grab.y),
  end() {
    flag.classList.remove('is-held');
    if (still) bump.push = 0;
    draw();
  },
});
flag.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
  if (!d) return;
  e.preventDefault();
  const c = chart();
  go(chartX(c, at.snr) + d[0], chartY(c, at.eff * BANDWIDTH) + d[1]);
});

// 線被推彎之後彈回來
const loop = createLoop({
  element: box,
  update(dt) {
    if (bump.push > 0.3 && !flag.classList.contains('is-held')) {
      bump.push = damp(bump.push, 0, 14, dt);
      draw();
    }
  },
});
if (!still) loop.start();
draw();
document.fonts?.ready.then(draw);
