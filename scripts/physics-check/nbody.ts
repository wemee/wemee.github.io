/** /physics/nbody 的地基：積分器沒有偷偷加能量、8 字真的穩、正三角真的會散 */
import { DT } from '@/lib/physics/nbody/Night';
import { NBodyCore } from '@/lib/physics/nbody/NBodyCore';
import { targetById } from '@/lib/physics/nbody/targets';

export function checkNbody(check: (label: string, ok: boolean, detail: string) => void): void {
  const run = (id: string, time: number, nudge = 0) => {
    const target = targetById(id);
    const core = new NBodyCore(target.bodies(), target.softening);
    core.nudge(nudge);
    let worst = 0;
    let far = 0;
    for (let k = 0; k < time / DT; k++) {
      core.step(DT);
      if (k % 100) continue;
      worst = Math.max(worst, core.drift());
      for (let i = 0; i < core.count; i++) far = Math.max(far, Math.hypot(core.px[i], core.py[i]));
    }
    return { worst, far };
  };

  const binary = run('binary', 100);
  check('N-body binary energy drift < 1e-9', binary.worst < 1e-9, `max |ΔE/E| = ${binary.worst.toExponential(2)}`);

  const eight = run('eight', 6.33 * 200);
  check('N-body figure-8 keeps its shape for 200 laps', eight.far < 1.1, `max r = ${eight.far.toFixed(4)}`);
  check('N-body figure-8 energy drift < 1e-6', eight.worst < 1e-6, `max |ΔE/E| = ${eight.worst.toExponential(2)}`);

  const triangle = run('triangle', 60, 1e-6);
  check('N-body triangle breaks up from a 1e-6 nudge', triangle.far > 3, `max r = ${triangle.far.toFixed(2)}`);
}
