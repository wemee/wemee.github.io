import { describe, expect, it } from 'vitest';
import { CREW } from '@/lib/maze/crew';
import { startDig } from '@/lib/maze/diggers';
import { pour } from '@/lib/maze/maze';
import { createRng } from '@/lib/kit/rng';
import { coverage } from '@/lib/rf/map/coverage';
import type { Room } from './corner';
import { RAISE, seats } from './lab';
import { slip, smile } from './math';
import { grid, order, PER_PULL } from './maze';
import { casing, createPair, plan } from './physics';
import { FROM, heard, look, TO } from './rf';

const room = (w: number, h: number, tall = false): Room => ({ w, h, dpr: 1, tall, mid: tall ? Math.round(w * 0.66) : Math.round(h * 0.575), reach: tall ? 88 : Math.round(h * 0.31) });
/** 1280×800、1920×1080、矮視窗、1001 與 1024×768 的橫放平板；手機 360、390、平板 900 */
const SIZES = [room(232, 450), room(359, 680), room(232, 410), room(179, 410), room(184, 418), room(360, 118, true), room(390, 128, true), room(900, 150, true)];

describe('數學：嘴巴的算式', () => {
  it('嘴巴剛好是拋物線時，係數一分不差；歪一邊只影響一次項', () => {
    const { a, b, c } = smile((x) => 0.3 * x * x - 0.2 * x + 0.7);
    expect(a).toBeCloseTo(0.3, 12);
    expect(b).toBeCloseTo(-0.2, 12);
    expect(c).toBeCloseTo(0.7, 12);
  });
  it('往下彎是笑，往上拱是哭', () => {
    expect(smile((x) => -1 / Math.cosh(x)).a).toBeGreaterThan(0);
    expect(smile((x) => 1 / Math.cosh(x)).a).toBeLessThan(0);
  });
  it('姓名貼貼在封面上，再窄也留得下算式的位置', () => {
    for (const { w } of SIZES.filter((r) => !r.tall)) {
      const at = slip(w);
      expect(at.x).toBeGreaterThan(17);
      expect(at.x + at.w).toBeLessThan(w);
      expect(at.right).toBeLessThan(at.x + at.w);
      expect(at.value - at.name).toBeGreaterThan(30);
      expect(at.right - at.value).toBeGreaterThan(90);
    }
  });
});

describe('物理：機器上的東西', () => {
  it('錶、螢幕、旋鈕各有各的位置，不會疊在一起，也不會掉到面板外面', () => {
    for (const r of SIZES.filter((s) => !s.tall)) {
      const { crt, meter, knob } = plan(r);
      const rim = casing(meter);
      expect(meter.r).toBeGreaterThan(34);
      expect(rim.x).toBeGreaterThan(12);
      expect(rim.y).toBeGreaterThan(crt.y + crt.h + 8);
      expect(rim.x + rim.w).toBeLessThan(knob!.x - knob!.r);
      expect(rim.y + rim.h).toBeLessThan(r.h - 15);
    }
  });
});

describe('物理：兩顆擺', () => {
  it('沒有阻力時能量不變', () => {
    const pair = createPair({ drag: 0 });
    pair.kick(2);
    const start = pair.energy();
    for (let i = 0; i < 60 * 20; i++) pair.update(1 / 60);
    expect(pair.energy() / start).toBeCloseTo(1, 2);
  });
  it('踢一下看得出在擺；用什麼節奏一直踢，都不會盪過橫桿', () => {
    const swung = (every: number) => {
      const pair = createPair();
      let far = 0;
      for (let i = 0; i < 60 * 20; i++) {
        if (i % every === 0) pair.kick(3.4);
        pair.update(1 / 60);
        far = Math.max(far, Math.abs(pair.q[0]), Math.abs(pair.q[1]));
      }
      return far;
    };
    // 最大力踢一下（之後不再踢）
    expect(swung(Infinity)).toBeGreaterThan(0.3);
    for (const every of [5, 11, 23, 37, 60, 66, 72, 90]) expect(swung(every)).toBeLessThan(Math.PI / 3 + 0.02);
  });
  it('只踢左邊，力氣會自己跑到右邊去', () => {
    const pair = createPair({ drag: 0 });
    pair.kick(1.2);
    const most: number[] = [];
    for (let i = 0; i < 60 * 12; i++) {
      pair.update(1 / 60);
      most[Math.floor(i / 60)] = Math.max(most[Math.floor(i / 60)] ?? 0, Math.abs(pair.q[1]) - Math.abs(pair.q[0]));
    }
    // 某一秒裡，右邊擺得比左邊高很多
    expect(Math.max(...most)).toBeGreaterThan(0.18);
  });
});

describe('電波：一聲喊到山下', () => {
  it('兩個收訊的人都真的收得到', () => {
    const field = coverage(FROM, { reach: 4 });
    for (const to of [TO.wide, TO.tall]) expect(field.at(to)).toBeGreaterThan(0);
  });
  it('越小聲掉的字越多', () => {
    expect([0.5, 0.2, 0.1, 0.02].map(heard)).toEqual(['我沒事', '我…事', '沙…沒…', '']);
  });
  it('各種大小的房間，喊的人都在線上，收的人都在畫面裡、不在招牌後面', () => {
    for (const r of SIZES) {
      const v = look(r);
      const at = (p: { x: number; y: number }) => [(p.x - v.cx) * v.scale + v.width / 2, (p.y - v.cy) * v.scale + v.height / 2];
      expect(r.tall ? at(FROM)[0] : at(FROM)[1]).toBeCloseTo(r.mid, 6);
      const [x, y] = at(r.tall ? TO.tall : TO.wide);
      expect(x).toBeGreaterThan(r.tall ? 140 : 0);
      expect(x).toBeLessThan(r.w);
      expect(y).toBeGreaterThan(r.tall ? 20 : r.mid);
      expect(y).toBeLessThan(r.h - (r.tall ? 0 : 40));
    }
  });
});

describe('程式：舉手的人', () => {
  it('每個人看的都是自己站的那一點，也都站在畫面裡', () => {
    for (const r of SIZES) {
      const people = seats(r);
      expect(people.length).toBeGreaterThanOrEqual(14);
      for (const p of people) {
        expect(p.t).toBeGreaterThan(0);
        expect(p.t).toBeLessThan(1);
        expect(p.x).toBeLessThan(r.w);
      }
    }
    expect(RAISE).toBe(0.15);
  });
});

describe('迷宮：線的盡頭', () => {
  it('門口開在線那一格，每一種挖法水都流得到每一格', () => {
    for (const r of SIZES) {
      const g = grid(r);
      const c = g.door;
      const middle = r.tall ? g.x + ((c % g.cols) + 0.5) * g.cell : g.y + (Math.floor(c / g.cols) + 0.5) * g.cell;
      expect(Math.abs(middle - r.mid)).toBeLessThanOrEqual(g.cell / 2);
      expect(r.tall ? c < g.cols : c % g.cols === 0).toBe(true);
    }
    const { cols, rows, door } = grid(SIZES[0]);
    for (const { id } of CREW) {
      const job = startDig(id, cols, rows, { rng: createRng(7) });
      job.advance(Infinity);
      const line = order(pour(job.dig.maze, door));
      expect(line[0]).toBe(door);
      expect(new Set(line).size).toBe(cols * rows);
    }
  });
  it('拉到底三次淹滿一座', () => {
    expect(PER_PULL * 3).toBeGreaterThan(1);
    expect(PER_PULL * 2).toBeLessThan(1);
  });
});
