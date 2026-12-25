/** 跳法：現在只有一段夜路，玩法還沒做 */
import { NIGHT, backdrop, lamp, person, text } from '../night';
import { isPrime } from '../numbers';
import type { MakePlay } from '../play';

export const make: MakePlay = (stage) => ({
  update() {},
  draw() {
    const { g, scene } = stage;
    const { w, ground, step, px, u } = scene;
    backdrop(g, scene);
    const here = 11;
    for (let n = 1; n <= here + Math.ceil((w - px) / step); n++) {
      const x = px + (n - here) * step;
      if (isPrime(n)) lamp(g, x, ground, { size: u });
      text(g, n, x, ground + 32, 21, isPrime(n) ? NIGHT.yellow : NIGHT.dim);
    }
    person(g, px, ground, { size: u * 1.12 });
  },
});
