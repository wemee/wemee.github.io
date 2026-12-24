/** 按鍵上方的小窗：現在是第幾聲、用看的考的那兩段波、考完那兩座山。只拿 2D context 畫。 */
import { BEAM, GLASS, glowDot, glowStroke, GUESS } from '@/lib/physics/bench/phosphor';
import { nameOf } from './keys';
import { envelope, hzOf, type Shape } from './packet';

type G = CanvasRenderingContext2D;

/** 第二聲的顏色，第一聲是 BEAM */
export const SECOND = '#6fd0ff';

export type View =
  | { kind: 'idle' }
  /** playing 是正在放第幾聲，0 是沒在放 */
  | { kind: 'listen'; playing: number; asking: boolean }
  | { kind: 'look'; notes: [number, number]; ms: number; asking: boolean }
  /** 考完：剪到 ms 的時候，這兩個音各是多胖的山、疊了幾成 */
  | { kind: 'graded'; notes: [number, number]; ms: number; shape: Shape; overlapped: number };

/** 用看的時候截中間多寬，毫秒。長的只截 15 個週期，密到數不清就沒得比了；短的整段都看得到 */
export const lookSpan = (ms: number) => Math.min(ms * 1.5, 34);

/** 波峰在哪幾個時間點（毫秒，正中央是 0）。小到看不見的不算 */
export function crests(hz: number, ms: number, span = lookSpan(ms)): number[] {
  const period = 1000 / hz;
  const out: number[] = [];
  for (let n = Math.ceil(-span / 2 / period - 0.25); ; n++) {
    const t = (n + 0.25) * period;
    if (t > span / 2) return out;
    if (envelope('slant', t / ms) > 0.13) out.push(t);
  }
}

export function drawPeek(g: G, w: number, h: number, view: View) {
  g.fillStyle = GLASS;
  g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle';
  const say = (text: string, x: number, y: number, color: string, align: CanvasTextAlign = 'center', size = 14) => {
    g.font = `700 ${size}px 'PingFang TC', 'Noto Sans TC', sans-serif`;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(text, x, y);
  };
  const foot = h - 13;
  const body = h - 26;

  if (view.kind === 'idle') return say('按「考我」開始', w / 2, h / 2, '#5fae84');

  if (view.kind === 'listen') {
    for (const i of [1, 2]) {
      const on = view.playing === i;
      const x = w * (i === 1 ? 0.32 : 0.68);
      glowDot(g, x, body * 0.55, on ? 11 : 5, on ? (i === 1 ? BEAM : SECOND) : '#1d4a35', on ? 1.4 : 0);
    }
    return say(view.asking ? '第二聲呢？' : view.playing ? `第 ${view.playing} 聲` : '', w / 2, foot, view.asking ? GUESS : '#c8ffe0');
  }

  if (view.kind === 'look') {
    const { ms } = view;
    const span = lookSpan(ms);
    const px = (w - 20) / span;
    const mid = 4 + body / 2;
    const amp = body * 0.17;
    // 像游標卡尺：上面那段倒過來畫，兩段的波峰都頂著中間那條線，一格一格對過去就知道誰密
    view.notes.forEach((note, i) => {
      const [color, down] = i ? [SECOND, 1] : [BEAM, -1];
      const base = mid + down * (9 + amp);
      const hz = hzOf(note);
      glowStroke(g, () => {
        for (let x = 10; x <= w - 10; x += 0.5) {
          const t = (x - w / 2) / px;
          g.lineTo(x, base - down * envelope('slant', t / ms) * Math.sin((2 * Math.PI * hz * t) / 1000) * amp);
        }
      }, color, 1.5, 0.5);
      g.fillStyle = color;
      for (const t of crests(hz, ms)) g.fillRect(w / 2 + t * px - 1, down > 0 ? mid + 1 : mid - 7, 2, 6);
    });
    g.fillStyle = 'rgb(200 255 224 / .35)';
    g.fillRect(10, mid - 0.5, w - 20, 1);
    return say(view.asking ? '下面那段比較密，還是疏？' : '', w / 2, foot, GUESS);
  }

  // 橫軸是赫茲，等距：這樣兩座山重疊的面積，剛好就是寫出來的那個百分比
  const { notes, ms, shape, overlapped } = view;
  const [a, b] = notes.map(hzOf);
  const px = (w - 8) / 320;
  const floor = body - 1;
  const height = (hz: number, x: number) => shape.bright((((x - w / 2) / px + (a + b) / 2 - hz) * ms) / 1000);
  const hill = (y: (x: number) => number) => {
    for (let x = 0; x <= w; x += 0.5) g.lineTo(x, floor - y(x) * (floor - 27));
  };
  const fill = (color: string, alpha: number, y: (x: number) => number) => {
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, floor);
    hill(y);
    g.lineTo(w, floor);
    g.fill();
    g.restore();
  };
  fill(BEAM, 0.2, (x) => height(a, x));
  fill(SECOND, 0.2, (x) => height(b, x));
  fill(GUESS, 0.72, (x) => Math.min(height(a, x), height(b, x)));
  glowStroke(g, () => hill((x) => height(a, x)), BEAM, 1.8, 0.6);
  glowStroke(g, () => hill((x) => height(b, x)), SECOND, 1.8, 0.6);
  say(`剪到 ${ms} 毫秒`, 10, 15, '#c8ffe0', 'left');
  say(`疊了 ${Math.round(overlapped * 100)}%`, w - 10, 15, GUESS, 'right', 16);
  say(`${nameOf(notes[0])} ${a.toFixed(0)}`, w / 2 - 26, foot, BEAM, 'right');
  say(`${nameOf(notes[1])} ${b.toFixed(0)} Hz`, w / 2 + 6, foot, SECOND, 'left');
}
