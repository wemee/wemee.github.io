/**
 * 樓下那隻貓的規則：放大鏡在牠身上來回滑，嚇牠一下就炸毛，過一會兒自己順回來。
 * 毛豎著的時候放大鏡一路往裡面放，放幾倍都是刺。沒有畫面，nap.test.ts 看著。
 */
import { clamp, damp } from '@/lib/kit/juice';
import { view, type Glass } from '@/lib/math/calculus/lessons/slope-tangent';

/** 在背上哪一段來回。最右邊鏡片剛好碰到牠的臉頰：炸毛的那張臉要看得到 */
const PATH = { from: -2.9, to: 0.15 };
/** 來回一趟幾秒 */
const LAP = 15;
/** 平常放大到 10 的幾次方，嚇到之後一路放到幾次方 */
const CALM = 2;
const DEEP = 6;
/** 毛豎著幾秒、幾秒順回來 */
export const PUFF = { hold: 3.4, down: 1.1 };
/** 毛豎起來有多快、多彈 */
const PULL = 900;
const DRAG = 26;

/** 鏡片裡（半徑約 1.2）離一條直線多遠；太陡的那種遠看也像直線，要打折 */
export function jagged(s: Glass): number {
  const [a, b] = [view(s, -1.2), view(s, 1.2)];
  let [off, most] = [0, 1];
  for (let u = -1; u <= 1; u += 0.2) {
    const y = view(s, u);
    off = Math.max(off, Math.abs(y - (a + b) / 2 - ((b - a) / 2.4) * u));
    most = Math.max(most, Math.abs(y));
  }
  return off / most;
}

export class Nap implements Glass {
  x = PATH.from;
  zoom = 10 ** CALM;
  fur = 0;
  /** 被嚇到之後幾秒，−1 是睡著 */
  scared = -1;
  private speed = 0;
  /** 來回走到哪，0–1 是一趟來回 */
  private phase = 0;
  private decades = CALM;
  private from = PATH.from;
  private lead: number | null = null;
  /** 炸毛的時候鏡片停在哪：附近刺最明顯的地方 */
  private spot: number | null = null;

  /** 房間窄的時候左邊少滑一點，鏡片才不會有一半在外面 */
  within(from = PATH.from) {
    this.from = from;
    this.x = Math.max(this.x, from);
  }

  /** 嚇牠：毛正豎著也一樣，再抖一次、重新算時間 */
  poke() {
    this.scared = 0;
    this.speed += 9;
    let best = 0;
    for (let x = Math.max(this.x - 0.2, this.from); x < Math.min(this.x + 0.2, PATH.to); x += 0.01) {
      const spikes = Math.min(...[4, 5, DEEP].map((n) => jagged({ x, zoom: 10 ** n, fur: 1 })));
      if (spikes > best) [best, this.spot] = [spikes, x];
    }
  }

  /** 滑鼠在貓的哪裡（座標），離開給 null */
  follow(x: number | null) {
    // 放手之後從現在的位置接著滑，不要跳回去
    if (x === null && this.lead !== null) this.phase = Math.acos(clamp(1 - (2 * (this.x - this.from)) / (PATH.to - this.from), -1, 1)) / (2 * Math.PI);
    this.lead = x === null ? null : clamp(x, this.from, PATH.to);
    if (x !== null) this.spot = null;
  }

  step(dt: number) {
    if (this.scared >= 0) {
      this.scared += dt;
      if (this.scared > PUFF.hold) this.spot = null;
      if (this.scared > PUFF.hold + PUFF.down) this.scared = -1;
    }
    const awake = this.scared >= 0;
    if (awake && this.scared < PUFF.hold) {
      this.speed += ((1 - this.fur) * PULL - this.speed * DRAG) * dt;
      this.fur = Math.max(0, this.fur + this.speed * dt);
    } else if (this.fur) {
      // 順毛：先快後慢，最後真的躺平
      const t = awake ? (this.scared - PUFF.hold) / PUFF.down : 1;
      this.fur = Math.min(this.fur, (1 - t) ** 2);
      this.speed = 0;
    }
    this.decades = damp(this.decades, awake && this.scared < PUFF.hold ? DEEP : CALM, awake ? 0.9 : 2.2, dt);
    this.zoom = 10 ** this.decades;
    const held = this.spot ?? this.lead;
    if (held !== null) this.x = damp(this.x, held, 7, dt);
    else {
      // 嚇到的時候停在原地看
      if (!awake) this.phase = (this.phase + dt / LAP) % 1;
      this.x = damp(this.x, this.from + ((PATH.to - this.from) * (1 - Math.cos(this.phase * 2 * Math.PI))) / 2, 5, dt);
    }
  }
}
