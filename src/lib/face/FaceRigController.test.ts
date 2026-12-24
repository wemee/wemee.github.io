import { describe, expect, it } from 'vitest';
import { FaceRigController } from './FaceRigController';
import { EMOTION_PRESETS, type AnyEmotion } from './emotions';
import { computeGeometry } from './geometry';

const rig = (options = {}) => new FaceRigController({ random: () => 0.5, ...options });
const run = (r: FaceRigController, ms: number) => {
  let p = r.tick(0);
  for (let t = 0; t < ms; t += 16) p = r.tick(16);
  return p;
};

describe('FaceRigController', () => {
  it('換表情會補間過去,停在那份預設上', () => {
    const r = rig();
    r.feel('angry');
    const half = run(r, 200);
    expect(half.browInner).toBeGreaterThan(0.05);
    expect(half.browInner).toBeLessThan(0.85);
    const done = run(r, 600);
    expect(done.browInner).toBeCloseTo(EMOTION_PRESETS.angry.browInner, 5);
    expect(done.grit).toBeCloseTo(EMOTION_PRESETS.angry.grit, 5);
  });

  it('有期限的表情會自己回到平常的臉', () => {
    const r = rig();
    r.base = 'grumpy';
    r.feel('surprised', 500);
    expect(r.mood).toBe('surprised');
    const p = run(r, 2000);
    expect(r.mood).toBe('grumpy');
    expect(p.mouthCurve).toBeCloseTo(EMOTION_PRESETS.grumpy.mouthCurve, 5);
  });

  it('眨眼不污染情緒的基準', () => {
    const r = rig();
    r.blink();
    const closed = [0, 1, 2, 3, 4].map(() => r.tick(16).eyeOpenness);
    expect(Math.min(...closed)).toBeLessThan(0.1);
    expect(run(r, 200).eyeOpenness).toBeCloseTo(EMOTION_PRESETS.neutral.eyeOpenness, 5);
  });

  it('視線會追到目標,而且不超出範圍', () => {
    const r = rig();
    r.look(5, -5);
    const p = run(r, 1500);
    expect(p.gazeX).toBeCloseTo(1, 1);
    expect(p.gazeY).toBeCloseTo(-1, 1);
    expect(Math.abs(p.gazeX)).toBeLessThanOrEqual(1);
  });

  it('減少動態:不眨眼,視線直接到位', () => {
    const r = rig({ reducedMotion: true });
    r.blink();
    r.look(0.5, 0);
    const p = r.tick(16);
    expect(p.eyeOpenness).toBeCloseTo(EMOTION_PRESETS.neutral.eyeOpenness, 5);
    expect(p.gazeX).toBeCloseTo(0.5, 5);
  });

  it('每一種表情(含擲筊專用的)都有 13 個參數,也都畫得出來', () => {
    for (const [name, p] of Object.entries(EMOTION_PRESETS) as [AnyEmotion, typeof EMOTION_PRESETS.neutral][]) {
      expect(Object.keys(p).length, name).toBe(13);
      const g = computeGeometry(p);
      for (const d of [g.leftEye, g.rightEye, g.leftBrow, g.rightBrow, g.mouth]) expect(d, name).toMatch(/^M [-\d]/);
    }
  });
});
