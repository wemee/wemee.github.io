/** 把 Scene 畫到 2D canvas。底色留給 CSS，canvas 是透明的，印在牆上的那行字才能在球後面 */
import { lerp } from '@/lib/kit/juice';
import type { Ball, FallingGift, Gift } from './core';
import { NOTE_GROW, noteBorder, type Scene, type Shard } from './scene';

const DT = 1 / 60;
export const noteFont = (size: number): string => `${size}px "Huninn", "PingFang TC", sans-serif`;
type Ctx = CanvasRenderingContext2D;

const speckles = new Map<string, CanvasPattern | null>();
/** 油墨沒吃滿的小白點，讓大片墨色像印的而不是填的 */
function speckle(ctx: Ctx, color: string): CanvasPattern | null {
  if (speckles.has(color)) return speckles.get(color)!;
  const size = 160;
  const tile = document.createElement('canvas');
  tile.width = tile.height = size;
  const g = tile.getContext('2d')!;
  g.fillStyle = color;
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 230; i++) {
    g.globalAlpha = 0.12 + next() * 0.3;
    const s = 0.5 + next() * next() * 2.1;
    g.fillRect(next() * size, next() * size, s, s * (0.6 + next() * 0.8));
  }
  const pattern = ctx.createPattern(tile, 'repeat');
  speckles.set(color, pattern);
  return pattern;
}

export function draw(ctx: Ctx, scene: Scene, alpha = 1, calm = false, shake = { x: 0, y: 0 }) {
  // 瓦礫躺在下面那條黑條上，黑條不會震，所以它也不震，不然中間會露出一條縫
  drawRubble(ctx, scene.rubble);
  ctx.save();
  ctx.translate(shake.x, shake.y);
  const { core, look } = scene;
  const { cell, h } = core.field;
  const { bricks } = core.wall;
  const gap = Math.max(1, cell * 0.1);
  const back = DT * (1 - alpha);

  // 加班的那盞燈，跟著球走
  if (core.twist === 'night' && core.balls[0]) {
    const { x, y } = core.balls[0];
    ctx.fillStyle = look.lamp;
    ctx.beginPath();
    ctx.arc(x, y, h * 0.2, 0, 7);
    ctx.fill();
  }

  // 牆上的印子：整個詞一直都讀得到
  ctx.fillStyle = look.mark;
  ctx.beginPath();
  for (let i = 0; i < bricks.length; i++) {
    if (core.alive[i] && scene.arrive[i] >= 1) continue;
    const b = bricks[i];
    ctx.rect(core.brickX(i) + gap / 2, core.brickY(i) + gap / 2, b.w * cell - gap, cell - gap);
  }
  ctx.fill();

  if (scene.plan && !core.held) drawPlan(ctx, scene);

  // 影子先一次畫完，磚才不會互相壓到
  const lift = Math.max(2.5, cell * 0.26);
  const still: number[] = [];
  const flying: number[] = [];
  for (let i = 0; i < bricks.length; i++) if (core.alive[i]) (scene.arrive[i] >= 1 ? still : flying).push(i);
  ctx.fillStyle = look.shade;
  ctx.beginPath();
  for (const i of still) ctx.rect(core.brickX(i) + gap / 2 + lift, core.brickY(i) + gap / 2 + lift, bricks[i].w * cell - gap, cell - gap);
  ctx.fill();

  const worn = core.twist === 'double';
  for (const layer of ['ink', 'nail', 'gift'] as const) {
    ctx.fillStyle = layer === 'ink' ? look.brick : layer === 'nail' ? look.nail : look.gift;
    ctx.beginPath();
    for (const i of still) if (core.kind[i] === layer) ctx.rect(core.brickX(i) + gap / 2, core.brickY(i) + gap / 2, bricks[i].w * cell - gap, cell - gap);
    ctx.fill();
    if (layer === 'ink') {
      const ink = speckle(ctx, look.bg);
      if (ink) {
        ctx.fillStyle = ink;
        ctx.fill();
      }
    }
  }
  if (worn) {
    // 對過一次的帳：掏空成一個框，再一下就掉
    ctx.fillStyle = look.mark;
    ctx.beginPath();
    const line = Math.max(1.5, cell * 0.14);
    for (const i of still) {
      if (core.kind[i] !== 'ink' || core.hp[i] > 1) continue;
      ctx.rect(core.brickX(i) + gap / 2 + line, core.brickY(i) + gap / 2 + line, bricks[i].w * cell - gap - line * 2, cell - gap - line * 2);
    }
    ctx.fill();
  }
  ctx.fillStyle = look.nailHead;
  ctx.beginPath();
  for (const i of still) {
    if (core.kind[i] !== 'nail') continue;
    const x = core.brickX(i) + (bricks[i].w * cell) / 2;
    const y = core.brickY(i) + cell / 2;
    ctx.moveTo(x + cell * 0.19, y);
    ctx.arc(x, y, cell * 0.19, 0, 7);
  }
  ctx.fill();

  // 正在砌的磚
  for (const i of flying) {
    const spot = scene.brickSpot(i);
    const kind = core.kind[i];
    const bw = bricks[i].w * cell - gap;
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(spot.turn);
    ctx.scale(spot.scale, spot.scale);
    ctx.fillStyle = kind === 'nail' ? look.nail : kind === 'gift' ? look.gift : look.brick;
    ctx.fillRect(-bw / 2, -(cell - gap) / 2, bw, cell - gap);
    ctx.restore();
  }

  for (const s of scene.shards) shard(ctx, s, back, s.keep ? 1 : Math.max(0, 1 - s.age / 0.7));
  for (const l of core.loose) {
    const kind = core.kind[l.i];
    const bw = bricks[l.i].w * cell - gap;
    const wait = l.wait > 0;
    const x = l.x - (wait ? 0 : l.vx * back) + (wait && !calm ? Math.sin(scene.time * 70 + l.i) * 1.4 : 0);
    const y = l.y - (wait ? 0 : l.vy * back);
    const color = l.up ? look.nail : kind === 'nail' ? look.nail : look.brick;
    // 離牆越遠影子越遠：看得出它掉下來了
    const away = lift + (wait ? 0 : 5);
    for (const [dx, dy, fill] of [[away, away, look.shade], [0, 0, color]] as const) {
      ctx.save();
      ctx.translate(x + dx, y + dy);
      ctx.rotate(l.turn);
      ctx.fillStyle = fill;
      ctx.fillRect(-bw / 2, -(cell - gap) / 2, bw, cell - gap);
      ctx.restore();
    }
  }

  for (const g of core.gifts) drawGift(ctx, g, scene);
  if (scene.aim !== null && core.held) drawAim(ctx, scene, scene.aim);
  drawPaddle(ctx, scene, alpha);
  for (const ball of core.balls) if (ball.y < h + 30) drawBall(ctx, scene, ball, back);

  for (const r of scene.rings) {
    const t = r.age / 0.3;
    ctx.strokeStyle = look.ball;
    ctx.lineWidth = Math.max(0.5, 7 * (1 - t));
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r * (0.35 + t), 0, 7);
    ctx.stroke();
  }
  for (const n of scene.notes) {
    const t = n.age / n.life;
    const grow = t < 0.1 ? lerp(0.6, NOTE_GROW, t * 10) : Math.max(1, NOTE_GROW - (t - 0.1) * 0.6);
    ctx.save();
    ctx.translate(n.x, n.y + core.drop);
    ctx.rotate(n.turn);
    ctx.scale(grow, grow);
    ctx.globalAlpha = t > 0.75 ? (1 - t) * 4 : 1;
    ctx.font = noteFont(n.size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 描一圈白，像貼紙：疊在磚上、印子上都讀得到
    ctx.lineJoin = 'round';
    ctx.lineWidth = noteBorder(n.size);
    ctx.strokeStyle = look.gift;
    ctx.strokeText(n.text, 0, 0);
    ctx.fillStyle = look.note;
    ctx.fillText(n.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function shard(ctx: Ctx, s: Shard, back: number, scale: number) {
  if (scale <= 0) return;
  const c = Math.cos(s.turn - s.spin * back) * scale;
  const n = Math.sin(s.turn - s.spin * back) * scale;
  ctx.save();
  ctx.transform(c, n, -n, c, s.x - s.vx * back, s.y - s.vy * back);
  ctx.fillStyle = s.color;
  ctx.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
  ctx.restore();
}

/** 瓦礫可以有好幾百塊，同色的併成一筆畫完 */
function drawRubble(ctx: Ctx, rubble: Shard[]) {
  for (let i = 0; i < rubble.length; ) {
    const { color } = rubble[i];
    ctx.fillStyle = color;
    ctx.beginPath();
    for (; i < rubble.length && rubble[i].color === color; i++) {
      const { x, y, w, h, turn } = rubble[i];
      const [ax, ay] = [(Math.cos(turn) * w) / 2, (Math.sin(turn) * w) / 2];
      const [bx, by] = [(-Math.sin(turn) * h) / 2, (Math.cos(turn) * h) / 2];
      ctx.moveTo(x - ax - bx, y - ay - by);
      ctx.lineTo(x + ax - bx, y + ay - by);
      ctx.lineTo(x + ax + bx, y + ay + by);
      ctx.lineTo(x - ax + bx, y - ay + by);
      ctx.closePath();
    }
    ctx.fill();
  }
}

function drawBall(ctx: Ctx, scene: Scene, ball: Ball, back: number) {
  const { core, look } = scene;
  const x = ball.x - (core.held ? 0 : ball.vx * back);
  const y = ball.y - (core.held ? 0 : ball.vy * back);
  const color = ball.pearl ? look.brick : look.ball;
  const trail = scene.trails.get(ball);
  if (trail && !core.held) {
    // 一條越來越細的尾巴，用影子色：像還沒乾就被抹開的油墨
    ctx.strokeStyle = ball.heavy ? color : look.shade;
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      ctx.lineWidth = ball.r * ((1.7 * i) / trail.length);
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(trail[i].x, trail[i].y);
      ctx.stroke();
    }
  }
  ctx.fillStyle = look.shade;
  ctx.beginPath();
  ctx.arc(x + 5, y + 5, ball.r, 0, 7);
  ctx.fill();
  if (core.hammer > 0 && !ball.pearl) {
    drawIcon(ctx, 'hammer', x, y, ball.r * 3.4, look, scene.time * 14);
    return;
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, ball.r, 0, 7);
  ctx.fill();
}

/** 板子是一把水平儀：氣泡會跟著你甩，正中央那格就是力道最大的地方 */
function drawPaddle(ctx: Ctx, scene: Scene, alpha: number) {
  const { core, look } = scene;
  const { paddle } = core;
  const x = paddle.before + (paddle.x - paddle.before) * alpha;
  if (scene.tuck > 0.99) return;
  const y = core.field.paddleY + scene.dip * 5 + scene.tuck * (core.field.h - core.field.paddleY + 10);
  const tall = 18;
  const half = paddle.w / 2;
  const bar = (dx: number, dy: number) => {
    ctx.beginPath();
    ctx.roundRect(x - half + dx, y + dy, paddle.w, tall, 5);
    ctx.fill();
  };
  ctx.fillStyle = look.shade;
  bar(6, 7);
  ctx.fillStyle = look.brick;
  bar(0, 0);
  ctx.fillStyle = look.nail;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(side < 0 ? x - half : x + half - 9, y, 9, tall, side < 0 ? [5, 0, 0, 5] : [0, 5, 5, 0]);
    ctx.fill();
  }
  const win = 44;
  ctx.fillStyle = look.gift;
  ctx.beginPath();
  ctx.roundRect(x - win / 2, y + 4, win, tall - 8, 5);
  ctx.fill();
  ctx.fillStyle = look.nail;
  ctx.beginPath();
  ctx.arc(x + scene.bubble * (win / 2 - 7), y + tall / 2, 4, 0, 7);
  ctx.fill();
  ctx.fillStyle = look.brick;
  ctx.fillRect(x - 8, y + 4, 1.5, tall - 8);
  ctx.fillRect(x + 6.5, y + 4, 1.5, tall - 8);
}

function drawAim(ctx: Ctx, scene: Scene, angle: number) {
  const ball = scene.core.balls[0];
  ctx.fillStyle = scene.look.brick;
  for (let i = 1; i <= 7; i++) {
    const d = 14 + i * 17;
    ctx.beginPath();
    ctx.arc(ball.x + Math.sin(angle) * d, ball.y - Math.cos(angle) * d, 3.4 - i * 0.28, 0, 7);
    ctx.fill();
  }
}

/** 電腦算好的路：虛線是球接下來會走的，叉叉是它會落下的地方 */
function drawPlan(ctx: Ctx, scene: Scene) {
  const { plan, core, look } = scene;
  if (!plan) return;
  ctx.save();
  ctx.strokeStyle = look.brick;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.55;
  ctx.setLineDash([2, 9]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  plan.path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.strokeStyle = look.ball;
  ctx.lineWidth = 4;
  const y = core.field.paddleY - 4;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(plan.x - 8, y - 8 * s);
    ctx.lineTo(plan.x + 8, y + 8 * s);
  }
  ctx.stroke();
  ctx.restore();
}

function drawGift(ctx: Ctx, g: FallingGift, scene: Scene) {
  const sway = Math.sin(scene.time * 5 + g.x) * 0.16;
  drawIcon(ctx, g.kind, g.x + 5, g.y + 6, 44, null, sway, scene.look.shade);
  drawIcon(ctx, g.kind, g.x, g.y, 44, scene.look, sway);
}

/** 三種道具的小圖，畫在 -0.5～0.5 的方格裡。look 給 null 就整個塗成 flat（影子） */
export function drawIcon(ctx: Ctx, kind: Gift, x: number, y: number, size: number, look: Scene['look'] | null, turn = 0, flat = '#000') {
  const fill = (color: string, path: () => void) => {
    ctx.fillStyle = look ? color : flat;
    ctx.beginPath();
    path();
    ctx.fill();
  };
  const ink = '#1c1a2b';
  const night = look?.brick === '#ffc61a';
  const dark = night ? '#ffc61a' : ink;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(size, size);
  if (kind === 'pearl') {
    // 珍奶：吸管、杯蓋、杯身，底下一堆珍珠
    fill('#e2321f', () => { ctx.moveTo(0.02, -0.18); ctx.lineTo(0.16, -0.58); ctx.lineTo(0.24, -0.55); ctx.lineTo(0.1, -0.18); });
    fill(dark, () => { ctx.moveTo(-0.34, -0.27); ctx.lineTo(0.34, -0.27); ctx.lineTo(0.24, 0.5); ctx.lineTo(-0.24, 0.5); });
    fill('#fff', () => { ctx.moveTo(-0.28, -0.2); ctx.lineTo(0.28, -0.2); ctx.lineTo(0.19, 0.44); ctx.lineTo(-0.19, 0.44); });
    fill('#f0c27a', () => { ctx.moveTo(-0.27, -0.08); ctx.lineTo(0.27, -0.08); ctx.lineTo(0.19, 0.44); ctx.lineTo(-0.19, 0.44); });
    for (const [px, py] of [[-0.11, 0.36], [0.02, 0.36], [0.13, 0.34], [-0.05, 0.24], [0.08, 0.23], [-0.14, 0.2]]) fill(ink, () => ctx.arc(px, py, 0.06, 0, 7));
  } else if (kind === 'bento') {
    // 便當：排骨、蛋、菜
    fill(dark, () => ctx.roundRect(-0.52, -0.34, 1.04, 0.68, 0.1));
    fill('#fff', () => ctx.roundRect(-0.45, -0.27, 0.9, 0.54, 0.05));
    fill('#b5561f', () => ctx.roundRect(-0.4, -0.22, 0.42, 0.44, 0.14));
    fill('#ffc61a', () => ctx.arc(0.24, -0.08, 0.1, 0, 7));
    fill('#3d8b3d', () => ctx.roundRect(0.08, 0.08, 0.32, 0.13, 0.05));
  } else {
    fill(night ? '#fff' : '#b5561f', () => ctx.roundRect(-0.07, -0.2, 0.14, 0.72, 0.04));
    fill(dark, () => ctx.roundRect(-0.42, -0.46, 0.84, 0.36, 0.06));
    fill('#e2321f', () => ctx.rect(-0.42, -0.46, 0.13, 0.36));
  }
  ctx.restore();
}
