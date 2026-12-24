import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chase, createCounter, createHitStop, createParticles, createShake, createSpring, damp, ease, lerp,
} from './juice';

const motion = { matches: false };
beforeEach(() => {
  motion.matches = false;
  vi.stubGlobal('matchMedia', () => motion);
});
afterEach(() => void vi.unstubAllGlobals());

describe('ease 與插值', () => {
  it('每一條都從 0 開始、到 1 結束，中間沒有斷點', () => {
    for (const [name, f] of Object.entries(ease)) {
      expect(f(0), name).toBeCloseTo(0, 2);
      expect(f(1), name).toBeCloseTo(1, 6);
      for (let t = 0; t < 1; t += 0.001) expect(Math.abs(f(t + 0.001) - f(t)), name).toBeLessThan(0.03);
    }
  });

  it('damp 切成幾幀走，結果都一樣', () => {
    let a = 0;
    for (let i = 0; i < 60; i++) a = damp(a, 10, 4, 1 / 60);
    let b = 0;
    for (let i = 0; i < 144; i++) b = damp(b, 10, 4, 1 / 144);
    expect(a).toBeCloseTo(b, 6);
    expect(lerp(2, 4, 0.5)).toBe(3);
  });

  it('chase 會真的走到：印得出來的數字不能停在差一點點的地方', () => {
    let v = 0;
    let frames = 0;
    while (v !== 0.2034 && frames < 600) (v = chase(v, 0.2034, 12, 1 / 60, 0.0005)), frames++;
    expect(v).toBe(0.2034);
    expect(frames).toBeLessThan(60);
    expect(chase(0, 10, 4, 1 / 60, 0.1)).toBe(damp(0, 10, 4, 1 / 60)); // 還遠的時候跟 damp 一樣
  });
});

describe('createParticles', () => {
  it('會動、會老、會消失', () => {
    const particles = createParticles();
    particles.burst({ x: 5, y: 5, count: 10, angle: 0, spread: 0, speed: 100, life: 0.5, gravity: 50 });
    expect(particles.count).toBe(10);
    particles.update(0.1);
    particles.each((p, t) => {
      expect(p.x).toBeCloseTo(15);
      expect(p.y).toBeGreaterThan(5);
      expect(t).toBeCloseTo(0.2);
    });
    for (let i = 0; i < 5; i++) particles.update(0.1);
    expect(particles.count).toBe(0);
  });

  it('池子滿了回收最舊的', () => {
    const particles = createParticles(20);
    particles.burst({ x: 0, y: 0, count: 15, color: 'old' });
    particles.burst({ x: 0, y: 0, count: 15, color: ['new'] });
    const colors: string[] = [];
    particles.each((p) => colors.push(p.color));
    expect(colors.length).toBe(20);
    expect(colors.filter((c) => c === 'new').length).toBe(15);
    particles.clear();
    expect(particles.count).toBe(0);
  });
});

describe('createShake', () => {
  it('不超過上限，會自己停', () => {
    const shake = createShake({ max: 10, seconds: 0.5 });
    shake.hit(0.8);
    shake.hit(0.8);
    let peak = 0;
    for (let i = 0; i < 20; i++) {
      shake.update(1 / 60);
      peak = Math.max(peak, Math.abs(shake.x), Math.abs(shake.y));
    }
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(10);
    for (let i = 0; i < 20; i++) shake.update(1 / 60);
    expect(Math.abs(shake.x) + Math.abs(shake.y) + Math.abs(shake.angle)).toBe(0);
  });

  it('使用者要減少動態效果時完全不震', () => {
    motion.matches = true;
    const shake = createShake();
    shake.hit(1);
    shake.update(1 / 60);
    expect(Math.abs(shake.x) + Math.abs(shake.y) + Math.abs(shake.angle)).toBe(0);
  });
});

describe('createHitStop', () => {
  it('吃掉停頓，剩下的零頭還回來', () => {
    const stop = createHitStop();
    expect(stop.eat(0.016)).toBe(0.016);
    stop.hit(40);
    expect(stop.eat(0.03)).toBe(0);
    expect(stop.eat(0.03)).toBeCloseTo(0.02);
    expect(stop.eat(0.03)).toBe(0.03);
  });
});

describe('createSpring', () => {
  it('會超過目標再彈回來，最後停在目標', () => {
    const spring = createSpring({ damping: 0.3 });
    spring.target = 1;
    let peak = 0;
    for (let i = 0; i < 300; i++) peak = Math.max(peak, spring.update(1 / 60));
    expect(peak).toBeGreaterThan(1.1);
    expect(spring.value).toBeCloseTo(1, 3);
  });

  it('dt 很大、彈簧很硬也不會發散', () => {
    const spring = createSpring({ hz: 20, damping: 0.1 });
    spring.kick(1000);
    for (let i = 0; i < 200; i++) spring.update(0.1);
    expect(Math.abs(spring.value)).toBeLessThan(1);
  });
});

describe('createCounter', () => {
  it('一路往上跳，剛好停在目標；中途改目標會接著跑', () => {
    let frame: FrameRequestCallback | null = null;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => ((frame = callback), 1));
    vi.stubGlobal('cancelAnimationFrame', () => (frame = null));
    const shown: number[] = [];
    const counter = createCounter((text) => shown.push(Number(text)), { ms: 100, format: String });
    const at = (now: number) => frame!(now);
    counter.to(100);
    at(0);
    at(50);
    expect(shown.at(-1)).toBeGreaterThan(50);
    const halfway = shown.at(-1)!;
    counter.to(200);
    at(60);
    expect(shown.at(-1)).toBeCloseTo(halfway);
    at(160);
    expect(shown.at(-1)).toBe(200);
    expect(frame).toBeNull();
    expect(shown).toEqual([...shown].sort((a, b) => a - b));
  });

  it('減少動態效果時直接換', () => {
    motion.matches = true;
    const show = vi.fn();
    createCounter(show).to(12345);
    expect(show.mock.calls).toEqual([['12,345']]);
  });
});
