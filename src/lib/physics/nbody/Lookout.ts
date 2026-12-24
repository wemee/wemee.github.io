/**
 * 鏡頭：現在該看哪裡、退多遠、什麼時候收工。不碰 DOM。
 *
 * 答應過的事：兩個宇宙各有一組星一直在畫面裡；一百個的話，隨時看得到一半以上。
 * 它們會越飛越遠，鏡頭不可能永遠追下去，所以在追不動之前就收工（curtain），接著重播，天空才不會空掉。
 * nbody.test.ts 用幾百種亂戳守著。
 */
import { clamp, damp, lerp } from '@/lib/kit/juice';
import { detour } from './ending';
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

/** 裂開後幾格開始往後退，把整段路收進來 */
const PULL_BACK = { pair: 240, crowd: 300 };
/** 山和圓頂遮掉的高度 */
const HILLS = 44;
/** 星星佔到天空的幾成，邊上留一點 */
const FILL = 0.86;
/** 整群離邊上剩這麼多 px 就開始追，越近追得越快 */
const EDGE = 90;
/** 兩條路線隔這麼多 px，才看得出是兩條 */
const APART = 30;

export class Lookout {
  readonly camera: Camera = { x: 0, y: 0, cx: 0, cy: 0, scale: 100, upright: false };
  sky: Sky = { w: 1, top: 0, bottom: 1, upright: false, low: false };
  zoom = 1;
  /** 要退到多遠，才裝得下從裂開到現在的整段路 */
  private whole = 1;
  /** 只裝現在的星星的話 */
  private tight = 1;
  /** 現在追得多快。只會慢慢放鬆：追上就放掉的話，下一格又要追，畫面會一頓一頓 */
  private chase = 0;
  /** 追的是哪裡。有星星甩掉的那一刻，要追的地方會突然換掉，這裡讓它滑過去 */
  private aim = { x: 0, y: 0, zoom: 1 };

  /** 最遠退到剛擺好的幾倍，再遠兩顆互繞的星就黏成一顆了。橫拿的手機天空矮，星星本來就擺得比較大，可以多退一點 */
  private get farthest(): number {
    return this.sky.low ? 0.13 : 0.17;
  }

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
    this.chase = 0;
    this.aim = { x: 0, y: 0, zoom: 1 };
    Object.assign(camera, { x: 0, y: 0, cx: this.centre(target, false), scale: this.usual(target), upright: sky.upright });
    camera.cy = lerp(sky.top, sky.bottom, sky.upright ? 0.46 : 0.47);
  }

  /** 該把整段路收進來了嗎 */
  static over(night: Night, head: number): boolean {
    return night.splitTick >= 0 && head > night.splitTick + (night.copies > 2 ? PULL_BACK.crowd : PULL_BACK.pair);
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
      this.chase = 0;
      this.glide(dt, 0, 0, 1, 6, 5);
      camera.scale = usual * this.zoom;
      this.aim = { x: camera.x, y: camera.y, zoom: this.zoom };
      return;
    }

    // 裂開之後一秒，扇子的軸就在那裡
    const pivot: [number, number][] = [];
    if (over) for (const u of [0, copies - 1]) for (const i of night.together(u, night.splitTick + 60)) pivot.push(night.at(u, i, night.splitTick + 60));

    let stars: [number, number][] = [];
    for (const u of sample(copies, 12)) for (const i of night.together(u, head)) stars.push(night.at(u, i, head));
    const mean = (axis: 0 | 1) => stars.reduce((sum, p) => sum + p[axis], 0) / stars.length;
    let x = mean(0);
    let y = mean(1);
    if (over && crowd) {
      // 一百個會炸得到處都是，照顧靠近中間的六成就好；兩個的話一定都要裝得下
      const median = (axis: 0 | 1) => stars.map((p) => p[axis]).sort((a, b) => a - b)[stars.length >> 1];
      const [mx, my] = [median(0), median(1)];
      stars.sort((a, b) => Math.hypot(a[0] - mx, a[1] - my) - Math.hypot(b[0] - mx, b[1] - my));
      stars = stars.slice(0, Math.ceil(stars.length * 0.6));
    }
    const halfW = Math.min(camera.cx, sky.w - camera.cx);
    const halfH = Math.min(camera.cy - sky.top, sky.bottom - HILLS - camera.cy);
    if (over) {
      const middle = (axis: 0 | 1) => {
        const [low, high] = span([...stars, ...pivot], axis);
        const [first, last] = span(stars, axis);
        // 想把整段路放在正中間，可是現在這個遠近還裝不下的話，先顧星星，等退遠了再慢慢滑過去
        const room = ((axis === 0) === sky.upright ? halfH : halfW) * (FILL / (usual * this.zoom));
        return last - first < 2 * room ? clamp((low + high) / 2, last - room, first + room) : (first + last) / 2;
      };
      [x, y] = [middle(0), middle(1)];
    }
    const fit = (points: [number, number][], part: number) => {
      const across = Math.max(0.01, ...points.map((p) => Math.abs(sky.upright ? p[1] - y : p[0] - x)));
      const up = Math.max(0.01, ...points.map((p) => Math.abs(sky.upright ? p[0] - x : p[1] - y)));
      return Math.min((halfW * part) / across, (halfH * part) / up) / usual;
    };
    this.whole = fit([...stars, ...pivot], FILL);
    this.tight = fit(stars, FILL);

    // 剩下兩顆緊緊互繞的時候靠近一點看
    const close = night.dull ? clamp(fit(stars, 0.34), 1, 1.9) : 1;
    const goal = over ? clamp(this.whole, this.farthest, 0.44) : clamp(this.whole, this.farthest, 1) * close;
    this.glide(dt, x, y, goal, over ? (crowd ? 1.1 : 2) : night.dull ? 3 : held ? 1.4 : 2.2, crowd && night.splitTick >= 0 ? 0.9 : goal < this.zoom ? 2 : 0.45);
    camera.scale = usual * this.zoom;
    const { aim } = this;
    aim.x = damp(aim.x, x, 12, dt);
    aim.y = damp(aim.y, y, 12, dt);
    aim.zoom = damp(aim.zoom, Math.min(goal, this.tight), 12, dt);
    // 平常慢慢跟才好看；整群快要出去了就追快一點，越靠邊越快
    const need = 14 * clamp(1 - this.slack(night, head) / EDGE, 0, 1) ** 2;
    this.chase = damp(this.chase, need, need > this.chase ? 20 : 2.5, dt);
    if (this.chase > 0.05) this.glide(dt, aim.x, aim.y, aim.zoom, this.chase, this.chase);
    camera.scale = usual * this.zoom;
    // 真的來不及，就用剛好夠的力道補到畫面裡
    for (const rate of [3, 3, 6, 12, 24, 90, Infinity]) {
      if (this.slack(night, head) > 0) return;
      this.glide(dt, x, y, Math.min(goal, this.tight), rate, rate);
      camera.scale = usual * this.zoom;
    }
  }

  /** 答應要看得到的（兩個宇宙各至少一顆，或是一百個裡的六成），離邊上還剩幾 px。負的是已經出去了 */
  private slack(night: Night, head: number): number {
    const { camera, sky } = this;
    const best = (u: number) =>
      Math.max(
        ...night.births.map((born, i) => {
          if (born > head) return -Infinity;
          const [px, py] = toScreen(camera, night.at(u, i, head));
          return Math.min(px - 24, sky.w - 24 - px, py - sky.top - 20, sky.bottom - HILLS - 16 - py);
        }),
      );
    const all = sample(night.copies, 25)
      .map(best)
      .sort((a, b) => b - a);
    return all[Math.ceil(all.length * (night.copies === 2 ? 1 : 0.6)) - 1];
  }

  private glide(dt: number, x: number, y: number, zoom: number, pan: number, pull: number): void {
    this.zoom = damp(this.zoom, zoom, pull, dt);
    this.camera.x = damp(this.camera.x, x, pan, dt);
    this.camera.y = damp(this.camera.y, y, pan, dt);
  }

  /** 兩個宇宙在畫面上看得出是兩條路了嗎 */
  parted(night: Night): boolean {
    return detour(night) * this.camera.scale > APART;
  }

  /** 演完了沒。差距剛過門檻、畫面上還是同一條線的，會多等一下；等不到就照實說（ending.ts） */
  curtain(night: Night): boolean {
    if (night.splitTick < 0) return false;
    const since = (night.tick - night.splitTick) / 60;
    if (since > 24) return true;
    // 追不上了：整段路裝不下，或連現在的星星都裝不下
    const far = this.whole < this.farthest;
    if (night.copies > 2) {
      if (since < 8) return false;
      const lone = sample(night.copies, 25).map((u) => night.lone(u, night.tick));
      const varied = Math.max(...lone.map((who) => lone.filter((other) => other === who).length)) <= 16;
      return varied || ((since > 15 || far) && this.parted(night));
    }
    const [a, b] = night.fates;
    const settled = a >= 0 && b >= 0 && since > 5.5 && night.tick - Math.max(night.gone[a], night.gone[night.slots + b]) > 170;
    if (settled && night.spent) return true;
    const late = settled || since > 10 || (far && since > 5.5) || (this.tight < this.farthest && since > 2.5);
    return late && this.parted(night);
  }
}

/** 從頭到尾平均挑幾個宇宙當代表，一定有第一個和最後一個 */
const sample = (copies: number, some: number): number[] => {
  const n = Math.min(copies, some);
  return Array.from({ length: n }, (_, k) => Math.round((k * (copies - 1)) / (n - 1)));
};

const span = (points: readonly [number, number][], axis: 0 | 1): [low: number, high: number] => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))];
