/** 樓梯間：下樓梯那棟樓，從頂樓黃昏一路到地底。捲到哪，拎垃圾的人就跑到哪 */
import { boardX, boardY, createBuilding, STOREY, type Board } from '@/lib/games/stairs/building';
import { you, type Mood } from '@/lib/games/stairs/paint/people';
import { Pen } from '@/lib/games/stairs/paint/pen';
import { artOf, Backdrop, shaftWalls, sky, WALL, type View } from '@/lib/games/stairs/paint/scene';
import { board, chains } from '@/lib/games/stairs/paint/things';
import { clamp, damp } from '@/lib/kit/juice';
import { paper, type Room } from '../room';

/** 24 層：頂樓到十八樓地獄 */
const STOREYS = 24;
const ROWS = STOREYS * 3 - 1;
/** 頂樓上面露出多少天空 */
const SKY = 150;
/** 前面這一段在踏板上跑，剩下的是往下跳 */
const RUN = 0.62;

export function mount(box: HTMLElement): Room {
  const house = createBuilding(41);
  const row = (n: number): Board => house.row(clamp(n, 0, ROWS))[0];
  const backdrop = new Backdrop();
  let clock = 0;
  let here = 0;
  let before = 0;
  let stride = 0;
  let swing = 0;
  let face = 1;

  /** 走到第 s 塊（小數）時人在哪：先跑到離下一塊近的那一邊，再跳下去 */
  const landing = (n: number) => {
    const b = row(n);
    return clamp(row(n - 1).x + row(n - 1).width / 2, boardX(b, 0) + 14, boardX(b, 0) + b.width - 14);
  };
  const spot = (s: number) => {
    const n = Math.floor(s);
    const f = s - n;
    const b = row(n);
    const from = n ? landing(n) : 90;
    const to = landing(n + 1);
    const edge = clamp(to, boardX(b, 0) + 6, boardX(b, 0) + b.width - 6);
    if (n >= ROWS) return { x: from, y: boardY(ROWS), air: 0 };
    if (f < RUN) return { x: from + (edge - from) * (f / RUN), y: boardY(n), air: 0 };
    const t = (f - RUN) / (1 - RUN);
    return { x: edge + (to - edge) * t, y: boardY(n) + (boardY(n + 1) - boardY(n)) * t * t - Math.sin(t * Math.PI) * 14 * (1 - t), air: t };
  };

  const sheet = paper(box, {
    maxDpr: 1.5,
    resize: () => backdrop.clear(),
    update(dt) {
      clock += dt;
      // 人要在畫面中間偏下：反推他現在該在第幾塊
      const { cam, tall } = frame();
      const want = clamp((cam + tall * 0.56 - boardY(0)) / (boardY(1) - boardY(0)), 0, ROWS);
      before = here;
      const gap = want - here;
      const step = Math.sign(gap) * Math.min(Math.abs(gap), Math.max(3.4, Math.abs(gap) * 3) * dt);
      // 差不到半塊就別動，不然停下來時會一直抖
      if (Math.abs(gap) > 0.5 || (here % 1) > RUN) here = clamp(here + step, 0, ROWS);
      const [a, b] = [spot(before), spot(here)];
      const moved = b.x - a.x;
      if (Math.abs(moved) > 0.05) face = Math.sign(moved);
      stride += Math.abs(moved) * 0.12;
      swing = damp(swing, clamp(-moved * 0.12, -0.9, 0.9), 7, dt);
    },
    render(g, alpha) {
      const { cam, tall, view } = frame();
      const p = new Pen(g);
      p.narrow = true;
      g.save();
      g.scale(view.scale / scaleDpr(), view.scale / scaleDpr());
      g.translate(-view.left, -cam);
      const first = Math.max(0, Math.floor(cam / STOREY));
      const last = Math.min(STOREYS - 1, Math.floor((cam + tall) / STOREY));
      if (first === 0) sky(p, view, cam - 20, STOREY, 0);
      const s = before + (here - before) * alpha;
      const man = spot(s);
      for (let n = first; n <= last; n++) {
        backdrop.draw(g, n, view);
        g.save();
        g.beginPath();
        g.rect(view.left, n ? n * STOREY : cam - 20, view.right - view.left, n ? STOREY : STOREY - cam + 20);
        g.clip();
        g.translate(0, n * STOREY);
        artOf(n).live?.(p, clock, clamp((cam + tall - (n + 0.6) * STOREY) / (tall * 0.6), 0, 1), { x: man.x, y: man.y - 30 - n * STOREY });
        g.restore();
      }
      shaftWalls(p, Math.max(cam, STOREY), cam + tall + 10);
      const from = Math.max(1, Math.floor((cam - 60 - boardY(0)) / 84));
      for (let n = from; n <= Math.min(ROWS, from + Math.ceil(tall / 84) + 2); n++) {
        for (const b of house.row(n)) {
          if (b.kind === 'lift') chains(p, boardX(b, 0), b.y, b.width);
          board(p, b, boardX(b, 0), 0);
        }
      }
      const mood: Mood = man.air > 0 ? (man.air < 0.35 ? 'rise' : 'fall') : Math.abs(here - before) > 0.0005 ? 'run' : 'stand';
      p.at(man.x, man.y, () => you(p, { mood, face, stride, swing, squash: 1, bag: true, t: clock * 60 }), { scale: 1.35 });
      g.restore();
    },
  });

  const scaleDpr = () => sheet.canvas.width / sheet.width;

  /** 整棟樓從 -SKY 到最底層的地板，對應這一欄從頭捲到尾 */
  function frame() {
    const { width, height } = { width: box.clientWidth, height: box.clientHeight };
    const k = width / (400 + WALL * 2);
    const tall = height / k;
    const shaft = box.closest('.room')!.getBoundingClientRect();
    const travel = Math.max(1, shaft.height - height);
    const done = clamp(-shaft.top / travel, 0, 1);
    // 手機只捲兩個螢幕，走完整棟會快到看不清楚，走到地下就好
    const goal = Math.min(STOREYS * STOREY, -SKY + tall + travel / k * 2.2);
    const cam = -SKY + done * (goal - tall + SKY);
    const view: View = { left: -WALL, right: 400 + WALL, scale: k * (sheet ? scaleDpr() : 1) };
    return { cam, tall, view };
  }

  return { destroy: () => { sheet.loop.destroy(); backdrop.clear(); } };
}
