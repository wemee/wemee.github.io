/** 第三站：桌上的球。空白處按住往外拖就長出一顆，抓著球可以丟 */
import { fitCanvas } from '../../kit/canvas';
import { clamp } from '../../kit/juice';
import { createLoop } from '../../kit/loop';
import { sound } from '../../kit/sound';
import { drawBall, drawSparks, paintBall, paintPlate, spark, type Spark } from './ballArt';
import { massOf, setUp, Table, type Hit, type Material, type Preset } from './BallsCore';
import { clank } from './clank';
import { MIN_R, startHand } from './hand';
import { steady } from './steady';
import { FONT } from './yardArt';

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
  /** 剛生出來的球，重量標籤再留一下 */
  const labels = new Map<number, number>();
  /** 還沒有人碰之前，它們自己撞自己的，不吵人 */
  let touched = false;
  let sparks: Spark[] = [];

  const pan = (x: number) => clamp((x / table.width) * 1.6 - 0.8, -0.8, 0.8);

  function knock(hit: Hit) {
    if (hit.speed < 14) return;
    const loud = clamp(hit.speed / 900, 0.06, 1);
    if (loud > 0.3) spark(sparks, hit.x, hit.y, 6 + loud * 12);
    if (!touched) return;
    // 兩顆裡比較軟的那顆決定聲音
    const soft = [hit.a, hit.b].map((b) => b?.material).find((m) => m === 'foam' || m === 'wood') ?? hit.a.material;
    const size = Math.max(hit.a.r, 8);
    const place = { pan: pan(hit.x), gain: 0.06 + loud * 0.42 };
    if (soft === 'foam') sound.thud({ freq: 150, release: 0.05, id: 'foam', gap: 30, ...place, gain: place.gain * 0.5 });
    else if (soft === 'wood') sound.tone({ freq: 14000 / (size + 12), to: 9000 / (size + 12), type: 'triangle', attack: 0.001, release: 0.06, id: 'wood', gap: 16, ...place });
    else clank({ freq: (soft === 'lead' ? 14000 : 42000) / (size + 14), ring: soft === 'lead' ? 0.3 : 0.55, ...place });
  }

  const hand = startHand(view.canvas, table, {
    point: view.point,
    material: () => material,
    start: () => (touched = true),
    made(ball) {
      labels.set(ball.id, 1.4);
      sound.click({ freq: 500, gain: 0.3 });
    },
  });

  function update(dt: number) {
    hand.follow(dt);
    for (const hit of table.step(dt)) knock(hit);
    hand.fit();
    for (const [id, left] of labels) left - dt > 0 ? labels.set(id, left - dt) : labels.delete(id);
    sparks = sparks.filter((s) => (s.left -= dt) > 0);
  }

  function render() {
    const { ctx } = view;
    const { growing } = hand;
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
    // 重量標籤蓋在火花上面，不然撞的當下看不到字
    drawSparks(ctx, sparks);
    for (const ball of table.balls) if (labels.has(ball.id) || ball === table.held) tag(ball.x, ball.y, ball.r, ball.mass);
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
