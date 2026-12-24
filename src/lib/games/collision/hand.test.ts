import { describe, expect, it } from 'vitest';
import { spark, type Spark } from './ballArt';
import { setUp, Table, type Ball } from './BallsCore';
import { startHand } from './hand';

const DT = 1 / 60;

/** 一張手機大小的桌子和一根假手指。瀏覽器接手捲頁時會送 pointercancel，所以直滑空白處用 scroll */
function desk(pointerType = 'touch') {
  const canvas = document.createElement('canvas');
  const table = new Table(338, 470);
  const made: Ball[] = [];
  const hand = startHand(canvas, table, {
    point: (event) => ({ x: event.clientX, y: event.clientY }),
    material: () => 'steel',
    start: () => {},
    made: (ball) => made.push(ball),
  });
  let now = 1000;
  const send = (type: string, x: number, y: number) => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, button: 0, cancelable: true });
    Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: pointerType }, timeStamp: { value: now } });
    canvas.dispatchEvent(event);
  };
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      hand.follow(DT);
      table.step(DT);
      hand.fit();
      now += 1000 * DT;
    }
  };
  const swipe = (x: number, y: number, dx: number, dy: number, { frames = 8, hold = 0, last = 'pointerup' } = {}) => {
    send('pointerdown', x, y);
    for (let i = 1; i <= frames; i++) {
      tick();
      send('pointermove', x + (dx * i) / frames, y + (dy * i) / frames);
    }
    tick(hold);
    send(last, x + dx, y + dy);
  };
  return { table, made, hand, send, tick, swipe };
}

describe('第三站的手', () => {
  const ways: [string, number, number][] = [
    ['上', 0, -130], ['下', 4, 130], ['左', -110, 0], ['右', 110, 6], ['陡斜', 40, -120], ['緩斜', 100, 50], ['原地', 0, 0], ['晃一下', 2, -3],
  ];

  it.each(['touch', 'mouse'].flatMap((type) => ways.map((way) => [type, ...way] as const)))('%s 抓著球往%s丟，球數不變', (type, way, dx, dy) => {
    const { table, made, swipe, tick } = desk(type);
    const ball = table.add(169, 235, 40, 'steel')!;
    swipe(169, 235, dx, dy);
    expect(table.balls).toEqual([ball]);
    expect(made).toHaveLength(0);
    expect(table.held).toBeNull();
    const speed = Math.hypot(ball.vx, ball.vy);
    if (way === '原地' || way === '晃一下') expect(speed).toBe(0);
    // 往哪丟就往哪飛，而且跟手一樣快（130 px 滑 8 格）
    else {
      expect((ball.vx * dx + ball.vy * dy) / speed / Math.hypot(dx, dy)).toBeCloseTo(1, 2);
      expect(speed).toBeCloseTo(Math.hypot(dx, dy) / (8 * DT), -2);
    }
    tick(30);
    expect(table.balls).toHaveLength(1);
  });

  it('手停住才放開是放下，不是丟', () => {
    const { table, swipe } = desk();
    const ball = table.add(169, 300, 40, 'steel')!;
    swipe(169, 300, 0, -120, { hold: 12 });
    expect(Math.hypot(ball.vx, ball.vy)).toBe(0);
    expect(ball.y).toBeCloseTo(180, 0);
  });

  it('按在球的邊邊，球不會跳到手指下面去', () => {
    const { table, send, tick } = desk();
    const ball = table.add(169, 235, 40, 'steel')!;
    send('pointerdown', 195, 250);
    tick(20);
    expect([ball.x, ball.y]).toEqual([169, 235]);
  });

  it('空的地方：橫拖長一顆、點一下一顆小的、直滑捲頁不長', () => {
    const { table, made, swipe } = desk();
    swipe(80, 100, 40, 3);
    expect(made).toHaveLength(1);
    expect(made[0].r).toBeCloseTo(40, 0);
    swipe(250, 100, 1, 2);
    expect(made).toHaveLength(2);
    expect(made[1].r).toBe(16);
    swipe(80, 400, 3, -200, { last: 'pointercancel' });
    // 頁面已經到底、捲不動時，瀏覽器不會接手，收到的是一般的放手
    swipe(80, 400, 3, -200);
    expect(table.balls).toHaveLength(2);
  });

  it('手機的牛頓擺：上下連撥 20 下，還是那 6 顆，沒有重疊也沒有越撞越快', { timeout: 30_000 }, () => {
    for (const length of [60, 220]) {
      const { table, swipe, tick } = desk();
      setUp(table, 'cradle');
      tick(60);
      for (let i = 0; i < 20; i++) {
        const top = table.balls.reduce((a, b) => (b.y < a.y ? b : a));
        swipe(top.x + 6, top.y + 4, 0, length, { frames: 5, hold: 8 });
        tick(20);
        expect(table.balls).toHaveLength(6);
        for (const a of table.balls) {
          expect(Math.min(a.x, a.y, table.width - a.x, table.height - a.y)).toBeGreaterThan(a.r - 1e-6);
          for (const b of table.balls) if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r - 1e-6);
          // 以前夾在手和牆中間會衝到每秒三百萬 px，整條球就只剩一片白光。
          // 6 顆一樣重，放手後能量全給一顆也不會超過 √6 倍
          expect(Math.hypot(a.vx, a.vy)).toBeLessThan(2600 * Math.sqrt(6));
        }
      }
    }
  });
});

it('火花：同一瞬間最多 12 個，而且不會疊在一起', () => {
  const sparks: Spark[] = [];
  for (let i = 0; i < 600; i++) spark(sparks, 169, (i * 37) % 470, 18);
  expect(sparks.length).toBeGreaterThan(5);
  expect(sparks.length).toBeLessThanOrEqual(12);
  for (const a of sparks) for (const b of sparks) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(28);
});
