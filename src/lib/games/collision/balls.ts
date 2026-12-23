/** 第三站：桌上的球。空白處按住往外拖就長出一顆，抓著球可以丟 */
import { fitCanvas } from '../../kit/canvas';
import { onDrag, type DragPoint } from '../../kit/input';
import { clamp } from '../../kit/juice';
import { createLoop } from '../../kit/loop';
import { sound } from '../../kit/sound';
import { drawBall, paintBall, paintPlate } from './ballArt';
import { onSlide } from './slide';
import { steady } from './steady';
import { massOf, setUp, Table, type Ball, type Hit, type Material, type Preset } from './BallsCore';
import { clank } from './clank';
import { FONT } from './yardArt';

const MIN_R = 9;

export interface BallUi {
  box: HTMLElement;
  materials: HTMLInputElement[];
  bounces: HTMLInputElement[];
  presets: HTMLButtonElement[];
  clear: HTMLButtonElement;
}

export function startBalls(ui: BallUi) {
  let plate!: HTMLCanvasElement;
  const dpr = () => view.canvas.width / view.canvas.clientWidth;
  const view = fitCanvas(ui.box, {
    onResize() {
      table.resize(view.width, view.height);
      plate = paintPlate(view.width, view.height, dpr());
      loop.step(0);
    },
  });
  const table = new Table(view.width, view.height);
  plate = paintPlate(view.width, view.height, dpr());

  let material: Material = 'steel';
  /** 正在拖出來的新球 */
  let growing: { x: number; y: number; r: number } | null = null;
  let hand = { x: 0, y: 0 };
  /** 剛生出來的球，重量標籤再留一下 */
  const labels = new Map<number, number>();
  /** 還沒有人碰之前，它們自己撞自己的，不吵人 */
  let touched = false;
  const flashes: { x: number; y: number; age: number; size: number }[] = [];

  const pan = (x: number) => clamp((x / table.width) * 1.6 - 0.8, -0.8, 0.8);

  function knock(hit: Hit) {
    if (hit.speed < 14) return;
    const loud = clamp(hit.speed / 900, 0.06, 1);
    if (loud > 0.3) flashes.push({ x: hit.x, y: hit.y, age: 0, size: 6 + loud * 12 });
    if (!touched) return;
    // 兩顆裡比較軟的那顆決定聲音
    const soft = [hit.a, hit.b].map((b) => b?.material).find((m) => m === 'foam' || m === 'wood') ?? hit.a.material;
    const size = Math.max(hit.a.r, 8);
    const place = { pan: pan(hit.x), gain: 0.06 + loud * 0.42 };
    if (soft === 'foam') sound.thud({ freq: 150, release: 0.05, id: 'foam', gap: 30, ...place, gain: place.gain * 0.5 });
    else if (soft === 'wood') sound.tone({ freq: 14000 / (size + 12), to: 9000 / (size + 12), type: 'triangle', attack: 0.001, release: 0.06, id: 'wood', gap: 16, ...place });
    else clank({ freq: (soft === 'lead' ? 14000 : 42000) / (size + 14), ring: soft === 'lead' ? 0.3 : 0.55, ...place });
  }

  function update(dt: number) {
    const held = table.held;
    if (held) {
      // 球追著手走，速度就是等一下丟出去的速度
      held.vx = clamp((hand.x - held.x) / dt / 2, -2600, 2600);
      held.vy = clamp((hand.y - held.y) / dt / 2, -2600, 2600);
    }
    for (const hit of table.step(dt)) knock(hit);
    if (growing) {
      const room = table.room(growing.x, growing.y);
      growing.r = Math.min(growing.r, room);
    }
    for (const [id, left] of labels) left - dt > 0 ? labels.set(id, left - dt) : labels.delete(id);
    for (const flash of flashes) flash.age += dt;
    while (flashes[0]?.age > 0.12) flashes.shift();
  }

  function render() {
    const { ctx } = view;
    ctx.drawImage(plate, 0, 0, view.width, view.height);
    for (const ball of table.balls) if (ball !== table.held) drawBall(ctx, ball, dpr());
    if (table.held) drawBall(ctx, table.held, dpr(), 6);
    if (growing && growing.r >= MIN_R) {
      drawBall(ctx, { ...growing, material }, dpr(), 4);
      tag(growing.x, growing.y, growing.r, massOf(growing.r, material));
    } else if (growing) {
      ctx.fillStyle = '#ffc61a';
      ctx.beginPath();
      ctx.arc(growing.x, growing.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const ball of table.balls) if (labels.has(ball.id) || ball === table.held) tag(ball.x, ball.y, ball.r, ball.mass);
    ctx.globalCompositeOperation = 'lighter';
    for (const { x, y, age, size } of flashes) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, size);
      glow.addColorStop(0, `rgba(255,232,170,${0.9 * (1 - age / 0.12)})`);
      glow.addColorStop(1, 'rgba(255,180,60,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - size, y - size, size * 2, size * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function tag(x: number, y: number, r: number, kg: number) {
    const { ctx } = view;
    const text = kg >= 10 ? `${kg.toFixed(0)} 公斤` : kg >= 1 ? `${kg.toFixed(1)} 公斤` : kg >= 0.001 ? `${(kg * 1000).toFixed(kg >= 0.01 ? 0 : 1)} 公克` : '不到 1 公克';
    ctx.font = `15px ${FONT.gothic}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 16;
    const top = y - r - 30 > 4 ? y - r - 30 : y + r + 8;
    const mid = clamp(x, w / 2 + 4, table.width - w / 2 - 4);
    ctx.fillStyle = '#ffc61a';
    ctx.fillRect(mid - w / 2, top, w, 24);
    ctx.fillStyle = '#1c1a2b';
    ctx.fillText(text, mid, top + 13);
    ctx.textAlign = 'left';
  }

  const loop = createLoop({ element: ui.box, update, render: steady(view.ctx, render) });

  const under = (p: DragPoint) => table.at(p.x, p.y, p.event.pointerType === 'touch' ? 10 : 3);

  // 抓到球：往哪個方向都是丟，手機也不捲頁
  onDrag(view.canvas, {
    point: view.point,
    start(p) {
      const ball = under(p);
      if (!ball) return false;
      hand = { x: p.x, y: p.y };
      touched = true;
      table.held = ball;
      ball.vx = ball.vy = 0;
      view.canvas.classList.add('holding');
      return true;
    },
    move: (p) => (hand = { x: p.x, y: p.y }),
    end() {
      view.canvas.classList.remove('holding');
      const { held } = table;
      if (!held) return;
      // 手停住才放開，就是放下，不是丟
      if (Math.hypot(held.vx, held.vy) < 30) held.vx = held.vy = 0;
      table.held = null;
      table.resize(table.width, table.height);
    },
  });
  // 空的地方：橫著拖長出一顆；直著滑還是捲頁，桌子幾乎跟手機一樣寬，全攔下來就過不去了
  onSlide(view.canvas, {
    point: view.point,
    start(p) {
      if (table.held || under(p)) return false;
      touched = true;
      growing = { x: p.x, y: p.y, r: 0 };
      view.canvas.classList.add('holding');
      return true;
    },
    move(p) {
      if (growing) growing.r = Math.min(Math.hypot(p.x - growing.x, p.y - growing.y), Math.min(table.width, table.height) * 0.24);
    },
    end(_p, cancelled) {
      view.canvas.classList.remove('holding');
      if (!growing) return;
      const { x, y } = growing;
      if (cancelled) {
        growing = null;
        return;
      }
      // 只是點一下，也給一顆小的
      const r = Math.max(growing.r, 16);
      const ball: Ball | null = table.add(x, y, Math.min(r, table.room(x, y)) >= MIN_R ? Math.min(r, table.room(x, y) - 0.01) : 0, material);
      if (ball) {
        labels.set(ball.id, 1.4);
        sound.click({ freq: 500, gain: 0.3 });
      }
      growing = null;
    },
  });

  for (const input of ui.materials) {
    input.addEventListener('change', () => (material = input.value as Material));
    const face = input.parentElement!.querySelector('canvas');
    if (face) {
      const made = paintBall(input.value as Material, 14, 2);
      face.width = made.width;
      face.height = made.height;
      face.getContext('2d')!.drawImage(made, 0, 0);
    }
  }
  for (const input of ui.bounces) input.addEventListener('change', () => (table.bounce = Number(input.value)));
  const arrange = (preset: Preset) => {
    touched = true;
    setUp(table, preset);
    labels.clear();
    loop.step(0);
  };
  for (const button of ui.presets) button.addEventListener('click', () => arrange(button.value as Preset));
  ui.clear.addEventListener('click', () => {
    table.balls = [];
    table.held = null;
    loop.step(0);
  });

  setUp(table, 'eighteen');
  loop.start();
  return { loop, table, arrange };
}
