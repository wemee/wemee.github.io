/** 示範的那個人：有慣性，會眨眼，頭上那撮毛自己會晃。 */
import { createSpring } from '@/lib/kit';
import { drawSitter, SITTER, sitterHead, STILL, type Pose } from '@/lib/idphoto/sitter';
import { canvasOf } from './photo';

/** 示範的人會怎麼亂來。每一輪挑幾個，最後一定回到證件照臉 */
export const ANTICS: { say: string; pose: Partial<Pose>; seconds: number }[] = [
  { say: '手放下。', pose: { peace: 1, grin: 1, tilt: -0.13, lid: 0.1, brow: 0.7 }, seconds: 1.45 },
  { say: '太近了，退後。', pose: { near: 1.45, dy: 0.1, lid: 0.05, brow: 0.8 }, seconds: 1.35 },
  { say: '墨鏡拿掉。', pose: { shades: 1, grin: 0.7, tilt: 0.06 }, seconds: 1.45 },
  { say: '舌頭收起來。', pose: { tongue: 1, lid: 0, brow: 1, lookX: 0.6, lookY: -0.6 }, seconds: 1.3 },
  { say: '頭歪了 16 度。', pose: { tilt: 0.28, lookX: 1, lid: 0.25, brow: 0.3 }, seconds: 1.35 },
  { say: '眼睛張開。', pose: { lid: 1 }, seconds: 1.2 },
  { say: '人咧？', pose: { dy: 0.86, lid: 0.05, brow: 1, lookY: -1 }, seconds: 1.5 },
];
export const PASSED = ['對，就是這個臉。', '很好，像你又不像你。', '可以，印了。'];

/** 即時畫的那張不必跟印的一樣大 */
const SCALE = 0.75;

export function createActor() {
  const pose: Pose = { ...STILL, dy: 0.9 };
  const speed = Object.fromEntries(Object.keys(STILL).map((k) => [k, 0])) as unknown as Pose;
  let goal: Pose = { ...STILL };
  const live = canvasOf(SITTER.w * SCALE, SITTER.h * SCALE);
  /** 拍下去那一刻的樣子，相紙上印的是這張 */
  const still = canvasOf(SITTER.w, SITTER.h);
  drawSitter(still.getContext('2d')!, STILL);
  const tuft = createSpring({ hz: 3.4, damping: 0.16 });
  let blink = 2;

  /** 沒寫到的部位回到證件照臉 */
  function act(next: Partial<Pose>): void {
    goal = { ...STILL, ...next };
  }

  return {
    scale: SCALE,
    still,
    act,
    freeze: () => void Object.assign(pose, STILL),
    /** 被戳一下 */
    startle(): void {
      act({ lid: 0, brow: 1, near: 0.94, lookX: 0, lookY: -0.3 });
      speed.dy -= 2.4;
      tuft.kick(9);
    },
    move(dt: number): void {
      const before = pose.tilt * 2 + pose.dy + pose.near;
      for (const key of Object.keys(pose) as (keyof Pose)[]) {
        if (key === 'tuft') continue;
        const pull = key === 'lid' || key === 'lookX' || key === 'lookY' ? 420 : 150;
        speed[key] += ((goal[key] - pose[key]) * pull - speed[key] * Math.sqrt(pull) * 1.35) * dt;
        pose[key] += speed[key] * dt;
      }
      tuft.kick((before - (pose.tilt * 2 + pose.dy + pose.near)) * 34);
      tuft.update(dt);
      pose.tuft = Math.max(-1.1, Math.min(1.1, tuft.value));
      blink -= dt;
      if (blink < 0 && goal.lid < 0.9) {
        pose.lid = 1;
        blink = 2.2 + Math.random() * 2.6;
      }
    },
    head: () => sitterHead(pose),
    draw(): HTMLCanvasElement {
      const pen = live.getContext('2d')!;
      pen.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      drawSitter(pen, pose);
      return live;
    },
  };
}
