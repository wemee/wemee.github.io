import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sound } from '@/lib/kit';
import { loadPlaces } from './place';
import { lastStep, pace } from './pose';
import { createSteps } from './sounds';
import { walk } from './walk';

const STEP = 1 / 60;
/** 只記帳的喇叭：同一個 id 太密會被擋掉，和 sound.ts 一樣 */
function recorder() {
  const heard: { id: string; at: number; end: number; gain: number; stop?: number }[] = [];
  const last = new Map<string, number>();
  let now = 0;
  const play = (o: any) => {
    const at = now + (o.delay ?? 0);
    if (at - (last.get(o.id) ?? -9) < (o.gap ?? 25) / 1000) return { stop() {}, glide() {}, volume() {} };
    last.set(o.id, at);
    const voice: (typeof heard)[number] = { id: o.id, at, end: at + (o.attack ?? 0.003) + (o.hold ?? 0) + (o.release ?? 0.03), gain: o.gain };
    heard.push(voice);
    return { stop: (r = 0.1) => (voice.end = Math.min(voice.end, now + r)), glide() {}, volume() {} };
  };
  return {
    out: { click: play, noise: play, tone: play } as unknown as Sound,
    heard,
    tick: (dt: number) => (now += dt),
    of: (id: string) => heard.filter((v) => v.id === id),
    most: () => Math.max(...heard.map((v) => heard.filter((u) => u.at <= v.at && u.end > v.at).length)),
  };
}

describe('走一圈的聲音', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const { ring, start } = loadPlaces().taiwan;
  const round = (ruler: number) => {
    const w = walk(ring, ruler, start);
    const r = recorder();
    const steps = createSteps(r.out);
    for (let t = STEP; t < 2.2 + STEP / 2; t += STEP) {
      r.tick(STEP);
      steps.walk(pace(lastStep(w), Math.min(t / 2.2, 1)), STEP, ruler);
      vi.advanceTimersByTime(16);
    }
    steps.rest();
    return { ...r, w };
  };

  it('長尺每換一次腳剛好一聲，不合成', () => {
    const { of, w } = round(64);
    expect(of('co-step')).toHaveLength(lastStep(w));
    expect(of('co-blur')).toHaveLength(0);
  });

  it('短尺頭尾聽得到一步一步，中間合成一段，總共不到二十聲', () => {
    for (const ruler of [8, 2, 0.5, 0.125]) {
      const { of, most, heard } = round(ruler);
      expect(of('co-blur')).toHaveLength(1);
      expect(of('co-step').length).toBeGreaterThanOrEqual(6);
      expect(of('co-step').length).toBeLessThan(20);
      expect(most()).toBeLessThanOrEqual(4);
      // 走完就收乾淨
      expect(Math.max(...heard.map((v) => v.end))).toBeLessThan(2.35);
    }
  });

  it('尺越短越輕', () => {
    const loud = [64, 16, 4, 1, 0.125].map((r) => round(r).of('co-step')[0].gain);
    expect(loud).toEqual([...loud].sort((a, b) => b - a));
    expect(loud[4]).toBeLessThan(loud[0] / 3);
  });

  it('走到一半畫面停了，那一段自己收掉', () => {
    const r = recorder();
    const steps = createSteps(r.out);
    for (let i = 1; i <= 10; i++) {
      r.tick(STEP);
      steps.walk(i * 5, STEP, 1);
    }
    expect(r.of('co-blur')[0].end).toBeGreaterThan(1);
    r.tick(0.12);
    vi.advanceTimersByTime(121);
    expect(r.of('co-blur')[0].end).toBeLessThan(0.4);
  });

  it('連按剪尺，剪刀不會疊起來', () => {
    const r = recorder();
    const steps = createSteps(r.out);
    for (let i = 0; i < 40; i++) {
      steps.snip();
      r.tick(0.05);
    }
    expect(r.of('co-blade').length).toBeLessThanOrEqual(11);
    expect(r.most()).toBeLessThanOrEqual(3);
  });
});
