/**
 * 手感：粒子池、畫面震動、頓格、easing、彈簧、數字跳動。都只算數字，畫成什麼樣由作品決定。
 *   const sparks = createParticles();   sparks.burst({ x, y, count: 20 });
 *   const shake = createShake();        shake.hit(0.6);
 *   在 render 裡：shake.update(frame); ctx.translate(shake.x, shake.y); sparks.each((p, t) => {…畫…});
 */

export const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 平滑追上目標，和幀率無關。rate 越大追越快（約 1/rate 秒追上六成） */
export const damp = (from: number, to: number, rate: number, dt: number) =>
  lerp(from, to, 1 - Math.exp(-rate * dt));

/**
 * 追上目標，差不到 close 就直接站上去。damp 永遠差一點點，停在那裡的話圖上的數字就是錯的：
 * 0.2034 停在 0.2054 會印成 0.21，停在 0.998 的橫軸會少掉 1.0 那個刻度。
 * 印得出來的值都用這個，迴圈用 === 判斷到了沒。
 */
export function chase(from: number, to: number, rate: number, dt: number, close: number): number {
  const next = damp(from, to, rate, dt);
  return Math.abs(next - to) < close ? to : next;
}

let motionQuery: MediaQueryList | undefined;
/** 使用者在系統開了「減少動態效果」 */
export function reducedMotion(): boolean {
  motionQuery ??= matchMedia('(prefers-reduced-motion: reduce)');
  return motionQuery.matches;
}

/** t 0～1 → 0～1（back、elastic 中途會超出） */
export const ease = {
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => t * (2 - t),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2),
  inCubic: (t: number) => t ** 3,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2),
  outExpo: (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  inBack: (t: number) => t * t * (2.7 * t - 1.7),
  outBack: (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  outElastic: (t: number) =>
    t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * 2 * Math.PI) / 3) + 1,
  outBounce: (t: number) => {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) return 7.5625 * (t - 1.5 / 2.75) ** 2 + 0.75;
    if (t < 2.5 / 2.75) return 7.5625 * (t - 2.25 / 2.75) ** 2 + 0.9375;
    return 7.5625 * (t - 2.625 / 2.75) ** 2 + 0.984375;
  },
};

/** 一個固定值，或 [最小, 最大] 之間隨機 */
export type Range = number | [number, number];
const roll = (r: Range) => (typeof r === 'number' ? r : lerp(r[0], r[1], Math.random()));

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 已經活了幾秒／總共能活幾秒 */
  age: number;
  life: number;
  size: number;
  rotation: number;
  spin: number;
  gravity: number;
  drag: number;
  color: string;
}

export interface Burst {
  x: number;
  y: number;
  count?: number;
  /** 噴的方向（弧度，0 往右、-π/2 往上）與張開的總角度，預設往四面八方 */
  angle?: number;
  spread?: number;
  /** 每秒幾個座標單位 */
  speed?: Range;
  life?: Range;
  size?: Range;
  spin?: Range;
  gravity?: number;
  /** 空氣阻力，每秒衰減率 */
  drag?: number;
  /** 給陣列就隨機挑 */
  color?: string | string[];
}

/** 固定大小的池子，滿了就回收最舊的，不會越玩越慢 */
export function createParticles(max = 300) {
  const pool: Particle[] = Array.from({ length: max }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, age: 1, life: 0, size: 0, rotation: 0, spin: 0, gravity: 0, drag: 0, color: '',
  }));
  let next = 0;

  return {
    burst(b: Burst) {
      const { count = 12, angle = 0, spread = Math.PI * 2, color = '#fff' } = b;
      for (let i = 0; i < count; i++) {
        const p = pool[next];
        next = (next + 1) % max;
        const direction = angle + (Math.random() - 0.5) * spread;
        const speed = roll(b.speed ?? [60, 200]);
        p.x = b.x;
        p.y = b.y;
        p.vx = Math.cos(direction) * speed;
        p.vy = Math.sin(direction) * speed;
        p.age = 0;
        p.life = roll(b.life ?? [0.3, 0.7]);
        p.size = roll(b.size ?? [2, 5]);
        p.rotation = Math.random() * Math.PI * 2;
        p.spin = roll(b.spin ?? 0);
        p.gravity = b.gravity ?? 0;
        p.drag = b.drag ?? 0;
        p.color = typeof color === 'string' ? color : color[Math.floor(Math.random() * color.length)];
      }
    },
    update(dt: number) {
      for (const p of pool) {
        if (p.age >= p.life) continue;
        p.age += dt;
        p.vy += p.gravity * dt;
        const keep = Math.exp(-p.drag * dt);
        p.vx *= keep;
        p.vy *= keep;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.spin * dt;
      }
    },
    /** t 是壽命走到哪（0 剛出生 → 1 消失） */
    each(draw: (p: Readonly<Particle>, t: number) => void) {
      for (const p of pool) if (p.age < p.life) draw(p, p.age / p.life);
    },
    clear() {
      for (const p of pool) p.life = 0;
    },
    get count() {
      return pool.reduce((n, p) => n + Number(p.age < p.life), 0);
    },
  };
}

/** 畫面震動。連續受擊會疊加但有上限；使用者開了「減少動態效果」就完全不震 */
export function createShake({ max = 14, maxAngle = 0.03, seconds = 0.6 } = {}) {
  let trauma = 0;
  let time = 0;
  const shake = {
    x: 0,
    y: 0,
    /** 弧度，要用再用 */
    angle: 0,
    /** strength 0～1：0.2 輕碰、0.5 重擊、1 爆炸 */
    hit(strength: number) {
      trauma = Math.min(trauma + strength, 1);
    },
    update(dt: number) {
      trauma = Math.max(trauma - dt / seconds, 0);
      time += dt;
      const power = reducedMotion() ? 0 : trauma * trauma;
      // 用不成比例的正弦相疊而不是每幀抽亂數，60Hz 和 120Hz 螢幕震起來才一樣
      shake.x = max * power * (Math.sin(time * 71) + Math.sin(time * 113 + 1)) * 0.5;
      shake.y = max * power * (Math.sin(time * 83 + 2) + Math.sin(time * 127 + 3)) * 0.5;
      shake.angle = maxAngle * power * Math.sin(time * 59 + 4);
    },
  };
  return shake;
}

/** 頓格。用 createLoop 的直接叫 loop.freeze(ms)；自己有迴圈的（Phaser）用這個把 dt 吃掉 */
export function createHitStop() {
  let left = 0;
  return {
    /** 連續命中取最長的，不累加，不然一串連擊會停到天荒地老 */
    hit(ms: number) {
      left = Math.max(left, ms / 1000);
    },
    /** 給這一幀的 dt，回傳扣掉停頓之後剩多少 */
    eat(dt: number): number {
      const eaten = Math.min(left, dt);
      left -= eaten;
      return dt - eaten;
    },
  };
}

/** 彈簧。hz 是一秒彈幾下，damping 1 是不超過目標、0.3 很 Q。改 target 或 kick 都會動起來 */
export function createSpring({ value = 0, hz = 3, damping = 0.5 } = {}) {
  const w = 2 * Math.PI * hz;
  const spring = {
    value,
    target: value,
    velocity: 0,
    /** 踢一下（每秒幾單位），例如被打到時讓 scale 的彈簧抖一下 */
    kick(velocity: number) {
      spring.velocity += velocity;
    },
    update(dt: number) {
      // 隱式積分：dt 再大也不會發散
      const stiff = dt * w * w;
      const friction = 1 + 2 * dt * damping * w;
      spring.velocity =
        (spring.velocity + stiff * (spring.target - spring.value)) / (friction + dt * stiff);
      spring.value += spring.velocity * dt;
      return spring.value;
    },
  };
  return spring;
}

/**
 * 數字跳動：const score = createCounter((text) => (el.textContent = text));  score.to(1200);
 * 跳到一半改目標會從現在的數字接著跑。
 */
export function createCounter(
  show: (text: string) => void,
  { ms = 500, format = (n: number) => Math.round(n).toLocaleString('zh-TW') } = {},
) {
  let value = 0;
  let from = 0;
  let goal = 0;
  let startedAt = -1;
  let raf = 0;

  const set = (n: number) => {
    cancelAnimationFrame(raf);
    raf = 0;
    value = goal = n;
    show(format(n));
  };
  const tick = (now: number) => {
    if (startedAt < 0) startedAt = now;
    const t = (now - startedAt) / ms;
    if (t >= 1) return set(goal);
    value = lerp(from, goal, ease.outCubic(Math.max(t, 0)));
    show(format(value));
    raf = requestAnimationFrame(tick);
  };
  return {
    /** 不跳，直接換 */
    set,
    to(n: number) {
      if (n === goal) return;
      if (reducedMotion()) return set(n);
      from = value;
      goal = n;
      startedAt = -1;
      raf ||= requestAnimationFrame(tick);
    },
  };
}
