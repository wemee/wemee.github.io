/** 證件照亭。他一直在亂來，你按下快門，他立刻擺出證件照臉；印出來的是你按的那一刻 */
import { drawSitter, SITTER, STILL, type Pose } from '@/lib/idphoto/sitter';
import { clamp, createSpring, ease } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { onTap, paper, type Room } from '../room';

const KEEP = 4;
/** 他會怎麼亂來，各撐幾秒。工具那邊的 demo.ts 有同一組，可是它會把整套人臉辨識一起帶進來 */
const ANTICS: [Partial<Pose>, number][] = [
  [{ peace: 1, grin: 1, tilt: -0.13, lid: 0.1, brow: 0.7 }, 1.5],
  [{ near: 1.35, dy: 0.1, lid: 0.05, brow: 0.8 }, 1.3],
  [{ shades: 1, grin: 0.7, tilt: 0.06 }, 1.5],
  [{ tongue: 1, lid: 0, brow: 1, lookX: 0.6, lookY: -0.6 }, 1.3],
  [{ tilt: 0.28, lookX: 1, lid: 0.25, brow: 0.3 }, 1.4],
  [{ dy: 0.7, lid: 0.05, brow: 1, lookY: -1 }, 1.4],
];
const KEYS = (Object.keys(STILL) as (keyof Pose)[]).filter((k) => k !== 'tuft');
/** 即時畫的那張不必跟印的一樣大 */
const SCALE = 0.7;

export function mount(box: HTMLElement): Room {
  const pose: Pose = { ...STILL };
  let goal: Pose = STILL;
  const speed: Record<string, number> = {};
  const tuft = createSpring({ hz: 3.4, damping: 0.16 });
  const live = Object.assign(document.createElement('canvas'), { width: SITTER.w * SCALE, height: SITTER.h * SCALE });
  const pen = live.getContext('2d')!;
  let turn = 0;
  let left = 0.6;
  let flash = 0;
  let clock = 0;
  const prints: { shot: HTMLCanvasElement; at: number; x: number; turn: number }[] = [];
  const next = () => {
    const [part, seconds] = ANTICS[turn++ % ANTICS.length];
    goal = { ...STILL, ...part };
    left = seconds;
  };
  const move = (dt: number) => {
    const before = pose.tilt * 2 + pose.dy + pose.near;
    for (const k of KEYS) {
      const pull = k === 'lid' || k === 'lookX' || k === 'lookY' ? 420 : 150;
      speed[k] = (speed[k] ?? 0) + ((goal[k] - pose[k]) * pull - (speed[k] ?? 0) * Math.sqrt(pull) * 1.35) * dt;
      pose[k] += speed[k] * dt;
    }
    // 頭一動，那撮毛晚半拍才跟上
    tuft.kick((before - (pose.tilt * 2 + pose.dy + pose.near)) * 34);
    tuft.update(dt);
    pose.tuft = clamp(tuft.value, -1.1, 1.1);
  };
  const paint = () => {
    pen.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    drawSitter(pen, pose);
  };
  const sheet = paper(box, {
    maxDpr: 2,
    update(dt) {
      clock += dt;
      left -= dt;
      flash = Math.max(0, flash - dt * 2.6);
      if (left < 0) next();
      move(dt);
    },
    render(g) {
      const { width: w, height: h } = sheet;
      const k = Math.max(w / SITTER.w, h / SITTER.h);
      paint();
      g.drawImage(live, (w - SITTER.w * k) / 2, Math.min(0, (h - SITTER.h * k) * 0.25), SITTER.w * k, SITTER.h * k);
      // 印好的從上面掉下來，貼成一排
      const pw = w * 0.215;
      const ph = pw * (4.5 / 3.5);
      prints.forEach(({ shot, at, x, turn: a }) => {
        const t = clamp((clock - at) / 0.45, 0, 1);
        const y = h - ph - 12 - (1 - ease.outBounce(t)) * h;
        g.save();
        g.translate(x + pw / 2, y + ph / 2);
        g.rotate(a);
        g.fillStyle = 'rgba(20,18,32,.3)';
        g.fillRect(-pw / 2 - 1, -ph / 2 + 4, pw + 8, ph + 6);
        g.fillStyle = '#fff';
        g.fillRect(-pw / 2 - 4, -ph / 2 - 4, pw + 8, ph + 8);
        g.drawImage(shot, -pw / 2, -ph / 2, pw, ph);
        g.restore();
      });
      if (flash > 0) {
        g.fillStyle = `rgba(255,255,255,${ease.outCubic(flash)})`;
        g.fillRect(0, 0, w, h);
      }
    },
  });
  onTap(box, () => {
    paint();
    const shot = Object.assign(document.createElement('canvas'), { width: 210, height: 270 });
    // 3.5×4.5 的格子，取他上半身
    const cw = live.height * 0.72 * (3.5 / 4.5);
    shot.getContext('2d')!.drawImage(live, (live.width - cw) / 2, live.height * 0.1, cw, live.height * 0.72, 0, 0, 210, 270);
    if (prints.length === KEEP) prints.length = 0;
    const w = sheet.width;
    prints.push({ shot, at: clock + 0.18, x: w * 0.035 + prints.length * w * 0.238, turn: (Math.random() - 0.5) * 0.12 });
    goal = STILL;
    left = 1.8;
    flash = 1;
    if (audible()) {
      sound.click({ freq: 2100, gain: 0.3 });
      sound.noise({ attack: 0.001, release: 0.12, gain: 0.25, filter: { type: 'highpass', freq: 2600 } });
    }
  });
  return {};
}
