/** 易辛模型：兩個相、臨界點的能量、整條加熱曲線，全部對 Onsager 的精確解 */
import { exactMagnetization, Heating, HEATING, Ising, SIDE, T_CRITICAL } from '@/lib/physics/lessons/ising';

type Check = (label: string, ok: boolean, detail: string) => void;
const f = (x: number, n = 3) => x.toFixed(n);

export function checkIsing(check: Check) {
  const settle = (start: 'random' | 'up', t: number, sweeps: number) => {
    const m = new Ising(17, start);
    m.t = t;
    m.sweep(sweeps);
    return m;
  };
  const measure = (m: Ising, sweeps: number) => {
    let mag = 0;
    let e = 0;
    for (let i = 0; i < sweeps; i++) {
      m.sweep();
      mag += Math.abs(m.magnetization);
      e += m.energy;
    }
    return { m: mag / sweeps, e: e / sweeps };
  };

  const hot = measure(settle('random', 3.5, 300), 300);
  check('T = 3.5 is disordered (⟨|M|⟩ ≈ 0)', hot.m < 0.1, `⟨|M|⟩ = ${f(hot.m)}, E/N = ${f(hot.e)}`);
  const cold = measure(settle('up', 1.4, 300), 300);
  check('T = 1.4 is ordered (matches Onsager)', Math.abs(cold.m - exactMagnetization(1.4)) < 0.005, `⟨|M|⟩ = ${f(cold.m)} vs ${f(exactMagnetization(1.4))}`);

  const model = settle('up', T_CRITICAL, 1500);
  const crit = measure(model, 1500);
  check('E/N at T_c ≈ −√2 (Onsager exact)', Math.abs(crit.e + Math.SQRT2) < 0.05, `E/N = ${f(crit.e)} vs −1.414`);
  check('⟨|M|⟩ at T_c sits between the two phases', crit.m > 0.15 && crit.m < 0.95, `⟨|M|⟩ = ${f(crit.m)}`);
  let sum = 0;
  for (const s of model.spins) sum += s;
  check('incremental magnetisation matches a full recount', sum / (SIDE * SIDE) === model.magnetization, `drift = ${Math.abs(sum / (SIDE * SIDE) - model.magnetization).toExponential(1)}`);

  // 舊版從高溫往下掃，T=2 只量到 0.67 以下（該有 0.91），這條在舊版會紅
  const run = new Heating(new Ising(23, 'up'));
  while (!run.done) run.run(100);
  let worst = 0;
  let at = 0;
  run.curve.forEach((majority, i) => {
    const t = HEATING.from + ((HEATING.to - HEATING.from) * i) / (HEATING.points - 1);
    const off = Math.abs(majority - (1 + exactMagnetization(t)) / 2);
    if (t <= 2.2 && off > worst) [worst, at] = [off, t];
  });
  check('heating curve follows Onsager up to T = 2.2', worst < 0.02, `最多差 ${f(worst, 4)}（T = ${f(at, 2)}）`);
  check('and has fallen apart by T = 2.5', run.curve[30] < 0.57, `多數派 ${f(run.curve[30])}`);
}
