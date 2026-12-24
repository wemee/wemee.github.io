/** 廟裡那顆石頭臉。燈在你手上，燈到哪牠就看到哪；戳牠一下牠會生氣 */
import { FaceRigController } from '@/lib/face/FaceRigController';
import { createLoop } from '@/lib/kit/loop';
import { damp, clamp } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { FRAME, heldPose, searchThrow, throwBlocks, type Pose, type Throw, type ThrowOptions, type Vec3 } from '@/lib/oracle/blocks';
import { atDepth, besideFace, faceToWall, layoutFor, onWall, wallToFace, type Layout } from '@/lib/oracle/layout';
import { createScene, MAX_DUST } from '@/lib/oracle/scene';
import { onHover, onTap, type Room } from '../room';

export function mount(box: HTMLElement): Room {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%';
  box.append(canvas);
  const scene = createScene(canvas);
  if (!scene) throw new Error('沒有 WebGL2');
  const rig = new FaceRigController({});
  rig.snap('sleepy');
  const rng = createRng();
  let L: Layout;
  let hand: { x: number; y: number } | null = null;
  let thrown: { it: Throw; at: number } | null = null;
  let clock = 0;
  let angry = 0;
  let face = rig.tick(0);
  const lamp = { at: [0, 2.4, 2] as Vec3, lean: 0 };
  const dust = new Float32Array(MAX_DUST * 5);
  /** 又窄又矮的房間，那一頁算出來的地會短到筊停不下來（它替按鈕留了位子），這裡沒有按鈕，往前放寬 */
  const toss = (): ThrowOptions => ({ rng, from: heldPose(L.held), area: { ...L.area, z1: Math.max(L.area.z1, 2.2) } });
  let search: ReturnType<typeof searchThrow> | null = null;
  const poses = (): [Pose, Pose] => {
    const { it, at } = thrown!;
    return it.flights.map(({ frames }) => frames[Math.min(frames.length - 1, Math.floor(at / FRAME))]) as [Pose, Pose];
  };

  const size = () => {
    const [w, h] = [box.clientWidth, box.clientHeight];
    // 這一間只要臉：畫布比房間高一截，把上面的橫批和頁首的空位推到外面
    const tall = h * 1.24;
    canvas.style.height = `${tall}px`;
    canvas.style.top = `${-(tall - h) * 0.86}px`;
    L = layoutFor(w, tall);
    scene.resize(L, Math.min(devicePixelRatio || 1, 1.25));
    const it = throwBlocks(toss());
    thrown = { it, at: it.seconds };
  };
  const spot = (p: { x: number; y: number }): Vec3 => {
    const y = p.y - parseFloat(canvas.style.top);
    const w = onWall(L, p.x, y);
    const f = wallToFace(L, w.x, w.y);
    const bulge = Math.exp(-(((f.x - 200) / 105) ** 4) - ((f.y - 270) / 215) ** 4);
    const at = atDepth(L, p.x, y, 0.95 + 1.1 * bulge);
    return [at[0], Math.max(at[1], 0.34), at[2]];
  };
  size();

  const loop = createLoop({
    element: box,
    update(dt) {
      clock += dt;
      angry -= dt;
      // 挑一種停得好看的丟法要試好幾次，分幾格做才不會頓
      for (const from = performance.now(); search && performance.now() - from < 4; ) {
        const step = search.next();
        if (step.done) [thrown, search] = [{ it: step.value, at: 0 }, null];
      }
      const x = Math.sin(clock * 0.5);
      const to = hand ? spot(hand) : besideFace(L, 200 + x * 130, 125 + x * x * 130 + Math.sin(clock * 0.8) * 12, 1.95);
      const before = lamp.at[0];
      lamp.at = lamp.at.map((v, i) => damp(v, to[i], hand ? 12 : 3, dt)) as Vec3;
      lamp.lean = damp(lamp.lean, clamp((before - lamp.at[0]) / dt / 5, -1, 1), 8, dt);
      if (thrown && thrown.at < thrown.it.seconds) {
        const from = thrown.at;
        thrown.at += dt;
        for (const { hits } of thrown.it.flights) for (const h of hits) if (h.t > from && h.t <= thrown.at && audible()) sound.click({ freq: h.flat ? 900 : 1500, gain: clamp(h.speed / 14, 0.04, 0.4) });
      }
      const middle = poses().reduce((s, p) => s.map((v, i) => v + p.p[i] / 2), [0, 0, 0]);
      const [gx, gy, gz] = thrown && thrown.at < thrown.it.seconds + 0.5 && angry > 0 ? middle : lamp.at;
      const eyes = faceToWall(L, 200, 222);
      const depth = Math.max(gz - 0.4, 0.5);
      rig.look(((gx - eyes.x) / depth) * 0.62, ((eyes.y - gy) / depth) * 0.62, 9);
      face = rig.tick(dt * 1000);
    },
    render() {
      scene.draw({
        time: clock, lamp: lamp.at, flame: 0.94 + 0.05 * Math.sin(clock * 11) * Math.sin(clock * 3.7), lean: lamp.lean, face, blocks: poses(),
        sway: [Math.sin(clock * 0.4) * 0.12, 0], caret: null, seal: 0, flash: 0, pick: 0, dust, dustCount: 0,
      });
    },
  });
  const watch = new ResizeObserver(() => { size(); loop.step(0); });
  watch.observe(box);
  onHover(box, (p) => {
    // 一有動靜牠就醒來
    if (p && !hand) rig.feel('attentive', 2600);
    hand = p;
  });
  onTap(box, (p) => {
    hand = p;
    angry = 3;
    rig.poke(1500);
    search = searchThrow(toss());
    if (audible()) sound.thud({ freq: 66, gain: 0.35 });
  });
  loop.start();
  return { destroy: () => { loop.destroy(); watch.disconnect(); scene.destroy(); } };
}
