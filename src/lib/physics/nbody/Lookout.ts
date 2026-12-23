/**
 * 鏡頭：現在該看哪裡、退多遠、什麼時候收工。不碰 DOM。
 *
 * 答應過的事：裂開之後，兩個宇宙各有一組星一直在畫面裡。它們會越飛越遠，鏡頭不可能永遠追下去，
 * 所以在追不動之前就收工（curtain），接著重播，天空才不會空掉。nbody.test.ts 用幾百種亂戳守著。
 */
import { clamp, damp, lerp } from '@/lib/kit/juice';
import { toScreen } from './ink';
import type { Night } from './Night';
import type { Target } from './targets';

export interface Camera {
  /** 世界座標的 (x, y) 對到畫面的 (cx, cy)；scale 是一單位幾個 CSS px */
  x: number;
  y: number;
  cx: number;
  cy: number;
  scale: number;
  /** 直的螢幕把 8 字立起來 */
  upright: boolean;
}

/** 看得到星星的那塊天空（CSS px）。left 是右邊開始不會被字蓋到的地方 */
export interface Sky {
  w: number;
  top: number;
  bottom: number;
  upright: boolean;
  /** 橫拿的手機，只有四百點高 */
  low: boolean;
}

/** 退到這麼遠，兩顆互繞的星就快黏成一顆了 */
export const FARTHEST = 0.17;
/** 裂開後幾格開始往後退，把整段路收進來 */
const PULL_BACK = { pair: 240, crowd: 300 };
/** 山和圓頂遮掉的高度 */
const HILLS = 44;

export class Lookout {
  readonly camera: Camera = { x: 0, y: 0, cx: 0, cy: 0, scale: 100, upright: false };
  sky: Sky = { w: 1, top: 0, bottom: 1, upright: false, low: false };
  zoom = 1;
  /** 要退到多遠才裝得下 */
  need = 1;

  /** 這組星剛擺好時的大小 */
  usual({ view }: Target): number {
    const { w, top, bottom, upright } = this.sky;
    const [a, b] = upright ? [view[1], view[0]] : view;
    return Math.min((w * (upright ? 0.76 : 0.6)) / (2 * a), ((bottom - top) * (upright ? 0.8 : 0.7)) / (2 * b));
  }

  /** 橫的螢幕，高的軌道往右讓，左下角要放字；8 字夠扁，放正中間最好看 */
  private centre(target: Target, wide: boolean): number {
    const { w, upright, low } = this.sky;
    return w * (upright ? 0.5 : wide || low ? 0.6 : target.view[1] < 0.5 ? 0.5 : 0.58);
  }

  /** 回到剛擺好的樣子 */
  home(target: Target): void {
    const { camera, sky } = this;
    this.zoom = 1;
    Object.assign(camera, { x: 0, y: 0, cx: this.centre(target, false), scale: this.usual(target), upright: sky.upright });
    camera.cy = lerp(sky.top, sky.bottom, sky.upright ? 0.46 : 0.47);
  }

  /** 該把整段路收進來了嗎 */
  static over(night: Night, head: number): boolean {
    return night.splitTick >= 0 && !night.spent && head > night.splitTick + (night.copies > 2 ? PULL_BACK.crowd : PULL_BACK.pair);
  }

  /** dt 給 Infinity 就直接跳過去。turning 是倒帶中，鏡頭回到正中間；held 是手還在裡面 */
  follow(dt: number, night: Night, head: number, { turning = false, held = false } = {}): void {
    const { camera, sky } = this;
    const { target, copies } = night;
    const crowd = copies > 2;
    const over = !turning && Lookout.over(night, head);
    const usual = this.usual(target);
    camera.upright = sky.upright;
    camera.cy = lerp(sky.top, sky.bottom, sky.upright ? 0.46 : 0.47);
    camera.cx = damp(camera.cx, this.centre(target, over), 1.2, dt);
    if (turning) {
      this.glide(dt, 0, 0, 1, 6, 5);
      camera.scale = usual * this.zoom;
      return;
    }

    // 裂開之後一秒，扇子的軸就在那裡
    const pivot: [number, number][] = [];
    if (over) for (const u of [0, copies - 1]) for (const i of night.together(u, night.splitTick + 60)) pivot.push(night.at(u, i, night.splitTick + 60));

    let points: [number, number][] = [];
    for (let u = 0; u < copies; u += crowd ? 9 : 1) for (const i of night.together(u, head)) points.push(night.at(u, i, head));
    const mean = (axis: 0 | 1) => points.reduce((sum, p) => sum + p[axis], 0) / points.length;
    let x = mean(0);
    let y = mean(1);
    if (over) {
      // 一百個會炸得到處都是，照顧靠近中間的六成就好；兩個的話一定都要裝得下
      if (crowd) {
        const middle = (axis: 0 | 1) => points.map((p) => p[axis]).sort((a, b) => a - b)[points.length >> 1];
        const [mx, my] = [middle(0), middle(1)];
        points.sort((a, b) => Math.hypot(a[0] - mx, a[1] - my) - Math.hypot(b[0] - mx, b[1] - my));
        points = points.slice(0, Math.ceil(points.length * 0.6));
      }
      points.push(...pivot);
      const middle = (axis: 0 | 1) => (Math.min(...points.map((p) => p[axis])) + Math.max(...points.map((p) => p[axis]))) / 2;
      [x, y] = [middle(0), middle(1)];
    }
    const across = Math.max(0.01, ...points.map((p) => Math.abs(sky.upright ? p[1] - y : p[0] - x)));
    const up = Math.max(0.01, ...points.map((p) => Math.abs(sky.upright ? p[0] - x : p[1] - y)));
    const halfW = Math.min(camera.cx, sky.w - camera.cx);
    const halfH = Math.min(camera.cy - sky.top, sky.bottom - HILLS - camera.cy);
    const fit = (part: number) => Math.min((halfW * part) / across, (halfH * part) / up) / usual;
    this.need = fit(0.86);

    // 剩下兩顆緊緊互繞的時候靠近一點看
    const close = night.spent ? clamp(fit(0.34), 1, 1.9) : 1;
    const goal = over ? clamp(this.need, FARTHEST, 0.44) : clamp(this.need, FARTHEST, 1) * close;
    this.glide(dt, x, y, goal, over ? (crowd ? 1.1 : 2) : night.spent ? 3 : held ? 1.4 : 2.2, crowd ? 0.9 : goal < this.zoom ? 2 : 0.45);
    camera.scale = usual * this.zoom;
    if (crowd) return;
    // 平常慢慢跟才好看；眼看有一個宇宙整組要出去了，就不管好不好看，追過去，追不上就直接跳過去
    const lost = (u: number) =>
      !night.together(u, head).some((i) => {
        const [px, py] = toScreen(camera, night.at(u, i, head));
        return px > 24 && px < sky.w - 24 && py > sky.top + 20 && py < sky.bottom - HILLS - 16;
      });
    for (const rate of [24, 90, Infinity]) {
      if (!lost(0) && !lost(copies - 1)) return;
      this.glide(dt, x, y, Math.min(goal, this.need), rate, rate);
      camera.scale = usual * this.zoom;
    }
  }

  private glide(dt: number, x: number, y: number, zoom: number, pan: number, pull: number): void {
    this.zoom = damp(this.zoom, zoom, pull, dt);
    this.camera.x = damp(this.camera.x, x, pan, dt);
    this.camera.y = damp(this.camera.y, y, pan, dt);
  }

  /** 演完了沒 */
  curtain(night: Night): boolean {
    if (night.splitTick < 0 || night.spent) return false;
    const since = (night.tick - night.splitTick) / 60;
    if (night.copies > 2) {
      if (since < 8) return false;
      const lone = Array.from({ length: 25 }, (_, k) => night.lone(k * 4, night.tick));
      const most = Math.max(...lone.map((who) => lone.filter((other) => other === who).length));
      return most <= 16 || since > 15;
    }
    if (since > 10) return true;
    if (this.need < FARTHEST && since > 2.5) return true;
    const [a, b] = night.fates;
    return a >= 0 && b >= 0 && since > 5.5 && night.tick - Math.max(night.gone[a], night.gone[night.slots + b]) > 170;
  }
}
