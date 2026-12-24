/** 背面的小實驗：真的用走路、騎車、開車的速度穿過這片洞，聽一秒鐘 */
import { fitCanvas } from '@/lib/kit/canvas';
import { reducedMotion } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { SIGNAL } from '../map/waves';
import { dopplerHz, drops, HOLE, marginDb, meanAmp, ride } from './multipath';

const SECONDS = 1.5;
const box = document.querySelector<HTMLElement>('#ride')!;
const line = box.querySelector<HTMLElement>('.say')!;
const buttons = [...box.querySelectorAll<HTMLButtonElement>('button')];
let kmh = 5;
let trace = ride(kmh, SECONDS, 3000);
let from = 0;
const view = fitCanvas(box.querySelector('canvas')!, { onResize: () => draw(1) });

const y = (amp: number) => 12 + ((14 - Math.max(-26, marginDb(amp))) / 40) * (view.height - 24);
function draw(done: number) {
  const { ctx, width, height } = view;
  view.clear();
  const floor = y(HOLE);
  ctx.fillStyle = 'rgba(58, 74, 104, 0.16)';
  ctx.fillRect(0, floor, width, height - floor);
  ctx.beginPath();
  ctx.moveTo(0, floor);
  ctx.lineTo(width, floor);
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = '#22292a';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  const last = Math.floor(done * (trace.length - 1));
  for (let i = 0; i <= last; i++) ctx.lineTo((i / (trace.length - 1)) * width, y(trace[i]));
  ctx.strokeStyle = SIGNAL;
  ctx.lineJoin = 'round';
  ctx.lineWidth = kmh > 50 ? 1.6 : 2.6;
  ctx.stroke();
}

function play() {
  const { ctx, out } = sound;
  if (!ctx || !out || sound.muted) return;
  const tone = ctx.createOscillator();
  tone.type = 'triangle';
  tone.frequency.value = 440;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const peak = meanAmp() * 2.4;
  const curve = trace.map((a) => (a / peak) * 0.4);
  curve[0] = curve[curve.length - 1] = 0;
  tone.connect(gain).connect(out);
  const t = ctx.currentTime + 0.03;
  gain.gain.setValueCurveAtTime(curve, t, SECONDS);
  tone.start(t);
  tone.stop(t + SECONDS + 0.02);
}

function go(button: HTMLButtonElement, loud: boolean) {
  kmh = Number(button.dataset.kmh);
  trace = ride(kmh, SECONDS, 3000);
  buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  const metres = (kmh / 3.6) * SECONDS;
  line.textContent = `${SECONDS} 秒走了 ${metres.toFixed(metres < 10 ? 1 : 0)} 公尺，掉進洞裡 ${drops(trace)} 次。最大都卜勒頻移 ${dopplerHz(kmh).toFixed(dopplerHz(kmh) < 10 ? 1 : 0)} Hz。`;
  if (!loud) return draw(1);
  play();
  if (reducedMotion()) return draw(1);
  const mine = (from = performance.now());
  (function frame(now: number) {
    if (mine !== from) return;
    const t = Math.min(1, Math.max(0, now - from) / SECONDS / 1000);
    draw(t);
    if (t < 1) requestAnimationFrame(frame);
  })(from);
}
buttons.forEach((b) => b.addEventListener('click', () => go(b, true)));
go(buttons[0], false);
