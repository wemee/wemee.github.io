/** 掛在鉤子上的東西怎麼晃：有阻尼的擺，再加一個慢半拍的吊飾。角度都是「度」，順時針為正。 */
export interface Swing {
  angle: number;
  speed: number;
  /** 停下來的角度（掛歪的、手機拿斜的） */
  rest: number;
  /** 吊飾相對本體的角度 */
  lag: number;
  lagSpeed: number;
  /** 本體的自然頻率（rad/s） */
  w: number;
}

const DAMPING = 0.07;
const LIMIT = 30;
/** 鉤子的摩擦（度／秒²）。只有阻尼的話，最後那一點點晃要拖十幾秒 */
const FRICTION = 6;

export const createSwing = (period: number, rest = 0): Swing => ({
  angle: rest,
  speed: 0,
  rest,
  lag: 0,
  lagSpeed: 0,
  w: (2 * Math.PI) / period,
});

export function stepSwing(s: Swing, dt: number): void {
  const pull = -s.w * s.w * (s.angle - s.rest) - 2 * DAMPING * s.w * s.speed;
  s.speed += pull * dt;
  s.speed -= Math.sign(s.speed) * Math.min(Math.abs(s.speed), FRICTION * dt);
  s.angle += s.speed * dt;
  // 甩太大會撞到隔壁，像碰到板子一樣彈回來
  if (Math.abs(s.angle) > LIMIT) {
    s.angle = Math.sign(s.angle) * LIMIT;
    s.speed *= -0.25;
  }
  // 吊飾感受到的是本體加速度的反方向，擺得比本體快一點、停得也快一點
  const lagW = s.w * 1.7;
  s.lagSpeed += (-lagW * lagW * s.lag - 0.24 * lagW * s.lagSpeed - 0.75 * pull) * dt;
  s.lag = Math.min(Math.max(s.lag + s.lagSpeed * dt, -LIMIT), LIMIT);
}

/** 推一下（度／秒）。碰過就把掛歪的扶正 */
export function pushSwing(s: Swing, by: number): void {
  if (Math.abs(by) > 12) s.rest = 0;
  s.speed = Math.min(Math.max(s.speed + by, -260), 260);
}

export const isStill = (s: Swing): boolean =>
  Math.abs(s.speed) < 0.5 && Math.abs(s.angle - s.rest) < 0.3 && Math.abs(s.lagSpeed) < 0.5 && Math.abs(s.lag) < 0.2;
