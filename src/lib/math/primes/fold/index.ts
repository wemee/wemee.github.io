import { backdrop, lamp } from '../night';
import type { MakePlay } from '../play';

export const make: MakePlay = (stage) => ({
  update() {},
  draw() {
    backdrop(stage.g, stage.scene);
    lamp(stage.g, stage.scene.w / 2, stage.scene.ground);
  },
});
