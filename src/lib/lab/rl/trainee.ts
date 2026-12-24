/**
 * 08 那隻正在練習的企鵝：PPO 加上自己的練習場，一小口一小口地練。
 *   const pupil = new Trainee(5, seed);
 *   while (!pupil.work()) …        // 每叫一次做一小批，練完一輪（2048 步）回傳 true
 *   pupil.best(match.g);           // 現在會怎麼走
 *   pupil.rate();                  // 現在長期接得到幾成，精確值
 */
import { createRng } from '@/lib/kit/rng';
import { catchRate, resetCatch, stepCatch, type Catch } from './catch';
import { PPO, type World } from './ppo';

const ROUND = 2048;

export class Trainee {
  steps = 0;
  private readonly ppo: PPO;
  private readonly world: World;
  private round: Generator<void> | null = null;

  constructor(readonly grid: number, seed: number) {
    const rng = createRng(seed);
    this.ppo = new PPO({ inputs: 3, actions: 3, hidden: 16, rng });
    let g = resetCatch(grid, rng);
    let t = 0;
    const world: World = {
      obs: this.see(g),
      step: (action) => {
        const reward = stepCatch(g, action, rng);
        const cut = ++t % 200 === 0; // TimeLimit(max_episode_steps=200)
        if (cut) g = resetCatch(grid, rng);
        world.obs = this.see(g);
        return { reward, cut };
      },
    };
    this.world = world;
  }

  private see({ paddle, x, y }: Catch): Float32Array {
    const n = this.grid - 1;
    return Float32Array.of(paddle / n, x / n, y / n);
  }

  work(): boolean {
    this.round ??= this.ppo.train(ROUND, this.world, { lr: 1e-3 });
    if (!this.round.next().done) return false;
    this.round = null;
    this.steps += ROUND;
    return true;
  }

  best = (g: Catch) => this.ppo.best(this.see(g));

  rate(): number {
    const { grid } = this;
    const habit = Uint8Array.from({ length: grid ** 3 }, (_, i) => this.best({ grid, paddle: Math.floor(i / grid / grid), x: Math.floor(i / grid) % grid, y: i % grid }));
    return catchRate(habit, { paddle: true, x: true, y: true }, grid);
  }
}
