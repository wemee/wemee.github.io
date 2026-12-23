/**
 * 編輯桌上的紅藍鉛筆：一頭紅、一頭藍，換色就翻身。
 * 它負責把一串動作（畫線、寫字、打勾）依序演完；墨跡由外面畫，它只管筆在哪裡。
 */
import { ease, reducedMotion } from '@/lib/kit/juice';
import type { Point } from './ink';

export type Tip = 'red' | 'blue';

/** 橫放、紅頭在左。畫成固定圖，之後只搬動和旋轉 */
export function drawPencil(ctx: CanvasRenderingContext2D, length: number, thick: number) {
  const cone = thick * 1.75;
  const half = thick / 2;
  const facets = (x0: number, x1: number, colors: string[]) => {
    const cuts = [-0.5, -0.24, 0.22, 0.5];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = colors[i];
      ctx.fillRect(x0, cuts[i] * thick, x1 - x0, (cuts[i + 1] - cuts[i]) * thick + 0.4);
    }
  };
  const tip = (dir: 1 | -1, lead: string, dark: string) => {
    ctx.save();
    ctx.translate((dir * -length) / 2, 0);
    ctx.scale(dir, 1);
    const wood = ctx.createLinearGradient(0, -half, 0, half);
    wood.addColorStop(0, '#f0d6a8');
    wood.addColorStop(0.45, '#dcb67c');
    wood.addColorStop(1, '#a87c48');
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(cone, -half);
    // 六角筆桿削出來的扇貝邊
    ctx.quadraticCurveTo(cone + thick * 0.42, -half * 0.74, cone, -half * 0.48);
    ctx.quadraticCurveTo(cone + thick * 0.5, 0, cone, half * 0.44);
    ctx.quadraticCurveTo(cone + thick * 0.42, half * 0.72, cone, half);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = lead;
    ctx.beginPath();
    ctx.moveTo(0, -thick * 0.05);
    ctx.lineTo(cone * 0.42, -half * 0.42);
    ctx.lineTo(cone * 0.42, half * 0.42);
    ctx.lineTo(0, thick * 0.05);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(cone * 0.42, half * 0.06);
    ctx.lineTo(cone * 0.42, half * 0.42);
    ctx.lineTo(0, thick * 0.05);
    ctx.fill();
    ctx.restore();
  };
  const x0 = -length / 2 + cone * 0.98;
  const x1 = length / 2 - cone * 0.98;
  facets(x0, 0, ['#ee6a55', '#cf2f1f', '#8c1a10']);
  facets(0, x1, ['#5b8ad6', '#2856a4', '#16356e']);
  // 中間一圈燙金
  ctx.fillStyle = '#e3c06a';
  ctx.fillRect(-3.4, -half, 1.6, thick);
  ctx.fillRect(1.8, -half, 1.6, thick);
  ctx.fillStyle = 'rgba(255,255,255,.34)';
  ctx.fillRect(x0 + 4, -half * 0.42, x1 - x0 - 8, thick * 0.055);
  ctx.fillStyle = 'rgba(240,206,120,.92)';
  ctx.font = `700 ${thick * 0.5}px "Noto Serif TC", serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  if (length > 180) {
    ctx.fillText('九 宮 日 報', x0 / 2, thick * 0.02);
    ctx.fillText('校 對 用', x1 / 2, thick * 0.02);
  }
  tip(1, '#d8341f', '#a01c10');
  tip(-1, '#2c62c0', '#173c80');
}

interface Pose {
  x: number;
  y: number;
  angle: number;
}

export type Act =
  | { do: 'draw'; tip: Tip; pts: Point[]; seconds: number; on(progress: number): void; begin?(): void }
  /** 寫字：筆尖跟著一個個字走 */
  | { do: 'write'; tip: Tip; spots: () => Point[]; seconds: number; on(progress: number): void; begin?(): void }
  | { do: 'wait'; seconds: number };

const HOLD = 0.92; // 握筆的角度，筆身往右下倒

export function createPencil(el: HTMLElement, home: () => Pose) {
  const [shadow, body] = [document.createElement('canvas'), document.createElement('canvas')];
  el.append(shadow, body);
  let length = 0;
  let edge = Infinity; // 畫面右緣，換算成紙上的座標
  let pose: Pose = home();
  let lift = 0;
  let queue: Act[] = [];
  let running = 0;
  let finish: (() => void) | null = null;

  const paint = () => {
    const drop = 3 + lift * 0.5;
    const at = `translate(${pose.x}px, ${pose.y}px) translate(-50%, -50%) rotate(${pose.angle}rad)`;
    body.style.transform = `${at} scale(${1 + lift * 0.002})`;
    shadow.style.transform = `translate(${drop * 0.8}px, ${drop * 1.3}px) ${at}`;
    shadow.style.opacity = String(Math.max(0.3, 0.62 - lift * 0.006));
  };

  const build = () => {
    const css = getComputedStyle(el);
    const next = parseFloat(css.getPropertyValue('--pencil')) || 260;
    if (next === length) return;
    length = next;
    const thick = Math.max(12, length * 0.062);
    const dpr = Math.min(devicePixelRatio || 1, 3);
    for (const c of [body, shadow]) {
      const [w, h] = [length + 24, thick + 24];
      c.width = w * dpr;
      c.height = h * dpr;
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      const g = c.getContext('2d')!;
      g.scale(dpr, dpr);
      g.translate(w / 2, h / 2);
      if (c === body) drawPencil(g, length, thick);
      else {
        g.shadowColor = '#1b1a1c';
        g.shadowBlur = 7 * dpr;
        // 只留影子：本體畫到畫布外面去
        g.shadowOffsetX = w * dpr * 2;
        g.fillRect(-length / 2 + 8 - w * 2, -thick / 2 + 1, length - 16, thick - 2);
      }
    }
  };

  /** 筆尖在 p 的時候，筆身中心在哪、轉幾度 */
  const holding = (p: Point, tip: Tip, sway = 0): Pose => {
    // 手機寫到最右邊時手腕立起來，不然整枝筆都在螢幕外面，只看得到筆尖
    const room = Math.max(-0.1, Math.min(1, (edge - p[0] - 14) / length));
    const a = Math.max(HOLD, Math.acos(room)) + sway;
    return { x: p[0] + (Math.cos(a) * length) / 2, y: p[1] + (Math.sin(a) * length) / 2, angle: tip === 'red' ? a : a + Math.PI };
  };

  const frame = (seconds: number, on: (t: number) => void) =>
    new Promise<boolean>((resolve) => {
      const id = running;
      const from = performance.now();
      const step = (now: number) => {
        if (id !== running) return resolve(false);
        // 影格的時間戳可能比 from 還早一點點，負的會讓筆尖找不到位置
        const t = seconds > 0 ? Math.min(1, Math.max(0, (now - from) / 1000 / seconds)) : 1;
        on(t);
        paint();
        if (t < 1) requestAnimationFrame(step);
        else resolve(true);
      };
      requestAnimationFrame(step);
    });

  const travel = (to: Pose, rate = 1) => {
    const from = { ...pose };
    // 走近的那個方向轉，翻身才不會甩一大圈
    const turn = Math.atan2(Math.sin(to.angle - from.angle), Math.cos(to.angle - from.angle));
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    const height = Math.min(46, 3 + far * 0.1 + Math.abs(turn) * 14);
    // 近的小跳要快，不然打七個叉要等四秒
    const [start, seconds] = [lift, Math.min(0.46, 0.02 + far / 1700 + Math.abs(turn) * 0.09) / rate];
    return frame(seconds, (t) => {
      const e = ease.inOutCubic(t);
      pose = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, angle: from.angle + turn * e };
      lift = start * (1 - t) + height * Math.sin(Math.PI * t);
    });
  };

  const run = async () => {
    const id = ++running;
    edge = document.documentElement.clientWidth - el.parentElement!.getBoundingClientRect().left;
    while (queue.length) {
      const act = queue[0];
      if (act.do === 'wait') {
        if (!(await frame(act.seconds, () => {}))) return;
      } else {
        const spots = act.do === 'draw' ? act.pts : act.spots();
        if (spots.length && !(await travel(holding(spots[0], act.tip)))) return;
        act.begin?.();
        let last = spots[0];
        let sway = 0;
        const done = await frame(act.seconds, (t) => {
          act.on(t);
          if (!spots.length) return;
          const p = spots[Math.min(spots.length - 1, Math.floor(t * spots.length))];
          sway += (Math.max(-0.12, Math.min(0.12, (p[0] - last[0]) * -0.012)) - sway) * 0.15;
          last = p;
          const jitter: Point = act.do === 'write' ? [p[0] + Math.sin(t * 90) * 3, p[1] + Math.cos(t * 130) * 5] : p;
          pose = holding(jitter, act.tip, sway);
          lift = 0;
        });
        if (!done) return;
      }
      queue.shift();
    }
    if (!(await travel(home(), 0.8))) return;
    // 躺下的時候滾一下
    const rest = home();
    await frame(0.32, (t) => {
      const roll = Math.sin(t * Math.PI * 2.2) * (1 - t) * 3;
      pose = { x: rest.x, y: rest.y + roll, angle: rest.angle + roll * 0.006 };
      lift = 0;
    });
    if (id !== running) return;
    running++;
    finish?.();
    finish = null;
  };

  build();
  paint();

  return {
    get busy() {
      return queue.length > 0;
    },
    /** 演完整串才 resolve；中途被 skip 也會 resolve */
    perform(acts: Act[]): Promise<void> {
      this.skip();
      finish?.();
      finish = null;
      if (reducedMotion()) {
        for (const a of acts) if (a.do !== 'wait') { a.begin?.(); a.on(1); }
        return Promise.resolve();
      }
      queue = acts.slice();
      return new Promise((resolve) => {
        finish = resolve;
        run();
      });
    },
    /** 沒演完的直接變成演完的樣子，筆放回去 */
    skip() {
      if (!queue.length) return;
      const rest = queue;
      queue = [];
      running++;
      for (const a of rest) if (a.do !== 'wait') a.on(1);
      finish?.();
      finish = null;
      run();
    },
    /** 晾太久，自己敲兩下桌子 */
    nudge(on: () => void) {
      if (queue.length || reducedMotion()) return;
      const rest = home();
      const id = ++running;
      on();
      frame(0.7, (t) => {
        if (id !== running) return;
        const hop = Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t);
        pose = { ...rest, y: rest.y - hop * 12, angle: rest.angle - hop * 0.12 };
        lift = hop * 26;
      });
    },
    /** 版面變了：沒演完的直接演完，筆放到新的家 */
    settle() {
      this.skip();
      running++;
      finish?.();
      finish = null;
      build();
      pose = home();
      lift = 0;
      paint();
    },
  };
}
