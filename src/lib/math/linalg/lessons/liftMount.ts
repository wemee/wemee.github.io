/** 矩陣變換第二幕的接線：推第三枝箭頭、把眼睛拖到正上方 */
import { clamp, reducedMotion } from '@/lib/kit';
import { createPaper, reveal, sfx, type Paper } from '../../paper';
import type { Pt } from '../../paper/pen';
import { camera, FRAME, LIMIT } from './lift';
import { drawArrows3, drawEye, drawLift } from './liftDraw';
import { blank, drawMatrix, grabSize, matrixSize } from './transformDraw';

export function mountLift(stage: HTMLElement, strokes: readonly Pt[][]) {
  const s = { at: [0, 0] as Pt, cam: 1, strokes, home: false, grab: [17, 17] as [number, number] };
  let beat = 0;
  /** 老師在圖上寫的紅字 */
  let said = '';
  /** 手還在往外推，可是紙已經到底了 */
  let stuck = false;

  const paper = createPaper(stage, {
    view: ({ w }) => (w < 620 ? { x: [-1.7, 2.7], y: [-2.5, 2.4] } : { x: [-1.75, 2.75], y: [-1.95, 2.05] }),
    label: '一疊方格紙，最下面那張釘在桌上，最上面那張有塗鴉。推第三枝箭頭，整疊紙斜斜地歪過去；從正上方看，塗鴉只是平平地搬走',
    draw,
  });

  /** 眼睛走的那段弧：左下角，最上面是正上方 */
  const arc = (p: Paper) => {
    const small = p.w < 620;
    return { c: [small ? 26 : 58, p.h - (small ? 26 : 58)] as Pt, r: small ? 84 : 128 };
  };
  const LOW = 0.32;
  const eyeAt = (p: Paper): Pt => {
    const { c, r } = arc(p);
    const t = Math.PI / 2 + (LOW - Math.PI / 2) * s.cam;
    return [c[0] + Math.cos(t) * r, c[1] - Math.sin(t) * r];
  };

  function draw(p: Paper) {
    const small = p.w < 620;
    const [a, b] = [tip, eye].map((k) => grabSize(small, k.held || k.el.hasAttribute('data-near'), p.touched ? undefined : beat));
    s.grab = [a, b];
    drawLift(p, s);
    drawArrows3(p, s);
    drawEye(p, { ...arc(p), low: LOW, at: eyeAt(p), small, grab: b + (small ? 5 : 7) });
    const size = small ? 17 : 26;
    const [w, h] = matrixSize(3, 3, size);
    const right = p.w - p.covered - (small ? 10 : 30);
    const at: Pt = [right - w / 2, small ? 12 + h / 2 : 26 + h / 2];
    blank(p, at, w + 12, h + 12);
    drawMatrix(p, [{ cells: [1, 0, 0], pen: 'green', part: 'i' }, { cells: [0, 1, 0], pen: 'red', part: 'j' }, { cells: [s.at[0], s.at[1], 1], pen: 'ink', part: 't' }], at, size);
    if (said) {
      const [x, y] = small ? [(p.w + 118) / 2, p.h - 46] : [(p.w - p.covered + 190) / 2, p.h - 62];
      const text = small ? 18 : 24;
      const lines = said.split(/(?<=。)/);
      lines.forEach((line, n) => p.text(line, p.inv([x, y + n * text * 1.3]), { pen: 'red', size: text, align: 'center' }));
    }
    // 抓點記的是數學座標，紙一變大小就要重算，跟著畫最不會漏
    eye.at = p.inv(eyeAt(p));
    tip.at = camera(s.cam).see([s.at[0], s.at[1], 1]);
  }

  const push = ([x, y]: Pt): Pt => {
    const v: Pt = [clamp(x, -LIMIT[0], LIMIT[0]), clamp(y, -LIMIT[1], LIMIT[1])];
    stuck = Math.hypot(v[0] - x, v[1] - y) > 0.12;
    if (Math.hypot(v[0] - FRAME[0], v[1] - FRAME[1]) < 0.13) return FRAME;
    if (Math.hypot(...v) < 0.1) return [0, 0];
    return v;
  };
  const inFrame = () => s.at[0] === FRAME[0] && s.at[1] === FRAME[1];

  const tip = paper.grip({
    at: camera(1).see([0, 0, 1]),
    label: '第三枝箭頭的尖端，推最上面那張紙',
    part: 't',
    start: () => (said = ''),
    lock: (at) => {
      const eye3 = camera(s.cam);
      const v = push(eye3.pick(at, 1));
      return eye3.see([v[0], v[1], 1]);
    },
    say: () => `推到 ${s.at[0].toFixed(1)}, ${s.at[1].toFixed(1)}`,
    move: (at) => {
      // at 已經被 lock 夾過，卡住沒有要記 lock 當時的
      const pushed = stuck;
      s.at = push(camera(s.cam).pick(at, 1));
      if (inFrame() !== s.home) {
        s.home = inFrame();
        if (s.home) sfx.snap();
      }
      if (s.home) said = '';
      else if (pushed) said = '紙推到底了。要進框的是影子，不是紙。';
    },
    end: () => {
      reveal('push');
      if (s.home) return reveal('home');
      const [dx, dy] = [s.at[0] - FRAME[0], s.at[1] - FRAME[1]];
      if (!said && Math.hypot(dx, dy) < 0.5) said = '影子還差一點。';
      paper.redraw();
    },
  });

  const eye = paper.grip({
    at: paper.inv(eyeAt(paper)),
    label: '眼睛：從斜的看到正上方',
    say: () => (s.cam < 0.02 ? '正上方' : `斜 ${Math.round(s.cam * 60)} 度`),
    step: 0.12,
    move: (at) => {
      const { c } = arc(paper);
      const [x, y] = paper.px(at);
      const t = Math.atan2(c[1] - y, x - c[0]);
      const k = clamp((Math.PI / 2 - t) / (Math.PI / 2 - LOW), 0, 1);
      s.cam = k < 0.05 ? 0 : k;
      if (s.cam === 0 && Math.hypot(...s.at) > 0.3) reveal('above');
    },
    end: () => sfx.tap(),
  });

  if (reducedMotion()) s.at = [1, -0.6];
  paper.attract((t) => {
    beat = t;
    // 先斜著看它推歪，再走到正上方看同一個動作
    const now = t % 11;
    const smooth = (v: number) => v * v * (3 - 2 * v);
    const ramp = (a: number, b: number) => smooth(clamp((now - a) / (b - a), 0, 1));
    s.cam = 1 - ramp(3.6, 5) + ramp(9, 10.4);
    const k = 0.5 - 0.5 * Math.cos(((now % 5.5) / 5.5) * 2 * Math.PI);
    s.at = [1.25 * k, -0.75 * k];
  }, 2.7);

  return { paper, tip, eye, state: s };
}
