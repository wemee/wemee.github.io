/**
 * 樓下那片夜空的規則：手伸進去就是第四顆星，攪亂之後鏡頭跟著退，演完暗下來重新擺好。
 * 「星星一直看得到、追不上之前就收工」是 N 體那頁的 Lookout 答應的，這裡拿同一個鏡頭來用，
 * 房間小、沒有山也沒有字，所以擺大一點、放正中間。沒有畫面，stir.test.ts 看著。
 */
import { clamp, damp } from '@/lib/kit/juice';
import { toWorld } from '@/lib/physics/nbody/ink';
import { Lookout, type Camera } from '@/lib/physics/nbody/Lookout';
import { HAND_MASS, Night, type Hand } from '@/lib/physics/nbody/Night';
import { TARGETS } from '@/lib/physics/nbody/targets';

const EIGHT = TARGETS[0];
/** 再精彩也只演這麼久（秒）：後面還有十七間 */
const LONGEST = 18;
/** 太早把星星甩掉、剩兩顆互繞，看幾秒就換 */
const DULL = 3;
/** 剛擺好的時候比原本那一頁大一點 */
const BIGGER = 0.15;

export class Stir {
  night = new Night(EIGHT, 2);
  light = 0;
  /** 伸手之後幾秒，−1 是沒人碰過 */
  touched = -1;
  /** 手在畫面上的哪裡，離開之後也留著給鏡片淡出 */
  spot = { x: 0, y: 0 };
  /** 手還會留在裡面幾秒 */
  private holding = 0;
  private readonly lookout = new Lookout();
  private w = 1;

  resize(w: number, h: number) {
    this.w = w;
    // Lookout 會在底下留 44px 給山，這裡沒有山
    this.lookout.sky = { w, top: 0, bottom: h + 30, upright: false, low: false };
    if (this.touched < 0) this.lookout.home(EIGHT);
  }

  get camera(): Camera {
    const { camera, zoom } = this.lookout;
    return { ...camera, cx: this.w / 2, scale: camera.scale * (1 + BIGGER * clamp((zoom - 0.7) / 0.3, 0, 1)) };
  }

  get held(): boolean {
    return this.holding > 0;
  }

  /** seconds：滑鼠是一直在，手指點一下留一會兒 */
  reach(p: { x: number; y: number }, seconds = Infinity) {
    this.spot = p;
    this.holding = seconds;
    if (this.touched < 0) this.touched = 0;
  }

  release() {
    this.holding = 0;
  }

  /** 演完了，正在暗下來 */
  get leaving(): boolean {
    const { night, touched, lookout } = this;
    return touched > LONGEST || (touched > 0 && ((night.dull && night.tick - night.spentTick > DULL * 60) || lookout.curtain(night)));
  }

  /** 換了一片新的天空就回傳 true */
  step(dt: number): boolean {
    this.holding = Math.max(0, this.holding - dt);
    let hand: Hand | undefined;
    if (this.held) {
      const [x, y] = toWorld(this.camera, this.spot.x, this.spot.y);
      hand = { x, y, mass: HAND_MASS };
    }
    this.night.advance(hand);
    if (this.touched >= 0) {
      this.touched += dt;
      this.lookout.follow(dt, this.night, this.night.tick, { held: this.held });
    }
    const { leaving } = this;
    this.light = damp(this.light, leaving ? 0 : 1, leaving ? 5 : 3, dt);
    if (!leaving || this.light > 0.02) return false;
    this.night = new Night(EIGHT, 2);
    this.lookout.home(EIGHT);
    this.touched = this.held ? 0 : -1;
    return true;
  }
}
