/** 穿隧：含時薛丁格方程的模擬 vs 公式。牆厚是整數片，兩邊用的是同一個厚度 */
import { chance, packetChance, Packet, WALL } from '@/lib/physics/lessons/tunneling';

type Check = (label: string, ok: boolean, detail: string) => void;
const f = (x: number, n = 4) => x.toFixed(n);

export function checkTunneling(check: Check) {
  const shoot = (energy: number, plates: number) => {
    const packet = new Packet(energy, plates);
    packet.advance(packet.arrival * 2.6);
    return packet.split();
  };

  const two = shoot(2, 2);
  check('split-step conserves total probability', Math.abs(two.back + two.inside + two.through - 1) < 1e-6, `norm = ${f(two.back + two.inside + two.through, 8)}`);
  check('E < V still transmits (T > 0)', two.through > 0.05, `T = ${f(two.through)}, R = ${f(two.back)}, analytic T = ${f(chance(2, 2))}`);
  check('R + T ≈ 1 after the packet clears', Math.abs(two.back + two.through - 1) < 1e-3, `R+T = ${f(two.back + two.through, 6)}`);

  const four = shoot(2, 4).through;
  check('doubling the width crushes T exponentially', four < two.through / 25, `T: ${f(two.through)} → ${f(four, 6)}`);
  check('resonance (k′w = π) is near-perfect transmission', shoot(7.35, 4).through > 0.95, `T = ${f(shoot(7.35, 4).through)}, analytic = ${f(chance(7.35, 4))}`);

  // 舊版把格子造成的誤差說成波包的能量寬度。牆厚對齊格子之後，平均過能量的公式要和模擬吻合
  let worst = 0;
  let where = '';
  for (const [energy, plates] of [[1, 2], [2, 1], [2, 3], [2, 6], [4, 4], [5.5, 4], [7.35, 4], [9, 3]]) {
    const off = Math.abs(shoot(energy, plates).through / packetChance(energy, plates) - 1);
    if (off > worst) [worst, where] = [off, `E=${energy}, ${plates} 片`];
  }
  check('simulated T matches the energy-averaged formula', worst < 0.06, `最多差 ${f(worst * 100, 1)}%（${where}）`);

  // 頁面上寫的：多一片剩六分之一；兩片一成；四片三百顆過一顆；推得開門也只過三分之一
  const ratio = packetChance(2, 4) / packetChance(2, 5);
  check('“one more plate leaves a sixth”', ratio > 5.5 && ratio < 6.3, `÷${f(ratio, 2)}，κ 的極限是 ÷${f(Math.exp(2 * Math.sqrt((WALL - 2) / 3.81)), 2)}`);
  check('“about 300 throws for one” at four plates', Math.abs(1 / packetChance(2, 4) - 300) < 15, `1 / T = ${f(1 / packetChance(2, 4), 0)}`);
  check('above the wall most still bounce (E = 5.5)', packetChance(5.5, 4) < 0.4, `T = ${f(packetChance(5.5, 4))}`);
}
