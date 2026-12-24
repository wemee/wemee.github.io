/**
 * Numeric regression checks for the /physics/ scenes.
 *
 *   npm run check:physics
 *
 * Why this exists rather than a screenshot pass: every page under /physics/
 * makes a *quantitative* claim — Δx·Δp = 0.5 exactly for a Gaussian, E/N = −√2
 * at the Ising critical point, CHSH S = 2√2, R + T = 1 through a barrier. Those
 * are checkable, and eyeballing a canvas is not a check. Three real defects were
 * caught here that no visual pass would have found:
 *
 *   - the resonance preset was so sharp the packet's own ΔE washed it out,
 *     so the page promised "T ≈ 1" while the simulation honestly reported 0.67
 *   - a lesson step told the reader to move an analyser angle that does not
 *     actually drop S below the classical bound
 *   - the barrier is 1% of the box width, so "watch ψ decay inside the wall"
 *     was invisible until a magnified panel was added
 *
 * The scenes are Canvas2DBase subclasses, so a tiny DOM stub (domstub.ts) lets
 * the *real* classes run under Node — no logic is duplicated here. TypeScript's
 * `private` is compile-time only, so the checks reach into internals via
 * bracket access on an `any`; that is deliberate, and keeps the production
 * classes free of test-only escape hatches.
 */
import { installDomStub } from './domstub';
installDomStub();

import { IsingScene, T_CRITICAL } from '@/lib/physics/IsingScene';
import { TunnelingScene } from '@/lib/physics/TunnelingScene';
import { UncertaintyScene } from '@/lib/physics/UncertaintyScene';
import { DoubleSlitScene } from '@/lib/physics/DoubleSlitScene';
import { fft, ifft, fftFreqs } from '@/lib/physics/fft';
import { createRng } from '@/lib/kit/rng';
import { Coupled, handover, omegas, turned, type Params, type Pair } from '@/lib/physics/lessons/coupled-oscillator';
import { Bench } from '@/lib/physics/lessons/coupled-oscillator.bench';
import { allSheets, BEST, chances, Exam, grade, mean, QUANTUM_LIMIT, toS, type Angles, type Player } from '@/lib/physics/lessons/bell';

const f = (x: number, n = 4) => x.toFixed(n);
let failures = 0;
function check(label: string, ok: boolean, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label.padEnd(46)} ${detail}`);
}

// ─────────────────────────────── FFT round-trip
{
  const n = 256;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = Math.sin((3 * 2 * Math.PI * i) / n) + 0.5 * Math.cos((11 * 2 * Math.PI * i) / n);
  const orig = Float64Array.from(re);
  fft(re, im); ifft(re, im);
  let maxErr = 0;
  for (let i = 0; i < n; i++) maxErr = Math.max(maxErr, Math.abs(re[i] - orig[i]), Math.abs(im[i]));
  check('FFT round-trip error < 1e-12', maxErr < 1e-12, `max |err| = ${maxErr.toExponential(2)}`);

  const k = fftFreqs(8, 1);
  check('fftFreqs order [0..n/2-1, -n/2..-1]', k[0] === 0 && k[4] < 0 && k[3] > 0, `[${Array.from(k).map((v) => f(v, 2)).join(', ')}]`);
}

// ─────────────────────────────── Coupled oscillator
{
  const p = (kc: number, k = 1.6, m = 1): Params => ({ k, kc, m });
  const from = (x: Pair, params: Params) => { const c = new Coupled(params); c.x = [...x]; return c; };
  const [w1, w2] = omegas(p(0.45));
  check('ω₁ = √(k/m)', Math.abs(w1 - Math.sqrt(1.6)) < 1e-12, `${f(w1)}`);
  check('ω₂ = √((k+2k_c)/m)', Math.abs(w2 - Math.sqrt(2.5)) < 1e-12, `${f(w2)}`);
  check('k_c does not change ω₁', omegas(p(2))[0] === w1, `ω₁ ${f(w1)} → ${f(omegas(p(2))[0])}`);

  const e2 = from([0.7, 0.7], p(0.45)).modeEnergy()[1];
  check('in-phase pull excites only mode 1', e2 < 1e-24, `E₂ = ${e2.toExponential(1)}`);
  const e1 = from([0.7, -0.7], p(0.45)).modeEnergy()[0];
  check('anti-phase pull excites only mode 2', e1 < 1e-24, `E₁ = ${e1.toExponential(1)}`);

  // total energy, and each mode's own share of it, must be conserved along the exact solution
  const one = from([0.9, 0], p(0.45));
  const start = one.modeEnergy();
  let worst = 0;
  let minShare = 1;
  for (let n = 0; n < 1200; n++) {
    one.step(0.05);
    const local = one.energy();
    const modes = one.modeEnergy();
    worst = Math.max(worst, Math.abs(local[0] + local[1] - start[0] - start[1]), Math.abs(modes[0] - start[0]), Math.abs(modes[1] - start[1]));
    minShare = Math.min(minShare, 1 - one.share);
  }
  check('Σ local energy = Σ mode energy ∀t', worst < 1e-12, `max drift = ${worst.toExponential(2)}`);
  check('beat drains mass 1 below 10% of the energy', minShare < 0.1, `min share = ${f(minShare, 3)}`);

  // the page prints a red line at π/Δω and says "全部": with a weak spring it really is all of it
  const weak = p(0.02);
  const c = from([1, 0], weak);
  c.step(handover(weak));
  check('weak spring: energy fully swaps after π/Δω', c.share > 0.999, `t = ${f(handover(weak), 1)}, share moved = ${f(c.share, 5)}`);
  let early = from([1, 0], weak), peakAt = 0, peak = 0;
  for (let t = 0; t < 1.5 * handover(weak); t += 0.05) { early.step(0.05); if (early.share > peak) { peak = early.share; peakAt = t + 0.05; } }
  check('…and not before or after', Math.abs(peakAt / handover(weak) - 1) < 0.03, `peak at ${f(peakAt / handover(weak), 3)} × π/Δω`);

  // rotating the record by 45° separates the modes whatever the pull and the spring: each pen then draws one pure cosine
  let off = 0;
  for (const [x, params] of [[[0.95, -0.3], p(0.45)], [[0.2, 0.8], p(1.7, 0.9, 2)]] as [Pair, Params][]) {
    const q0 = turned(x, Math.PI / 4);
    const w = omegas(params);
    const body = from(x, params);
    for (let n = 1; n <= 400; n++) {
      body.step(0.1);
      turned(body.x, Math.PI / 4).forEach((q, i) => (off = Math.max(off, Math.abs(q - q0[i] * Math.cos(w[i] * n * 0.1)))));
    }
  }
  // turning the spring mid-swing used to leave the old red line up, and the page said "全部" at 42%
  let least = 1, lines = 0;
  for (const kc of [0.6, 1.2, 1.8, 2.4, 3]) for (const when of [0.5, 1.5, 3, 6, 10]) {
    const b = new Bench({ line: (times) => { if (times === 1) { lines++; least = Math.min(least, b.sim.share); } } });
    b.release();
    for (let t = 0; t < when; t += 1 / 60) b.update(1 / 60);
    b.kc = kc;
    for (let t = 0; t < b.handover + 1.5; t += 1 / 60) b.update(1 / 60);
  }
  check('red line is true after any spring change', lines >= 25 && least > 0.93, `${lines} lines, least share handed over = ${f(least, 3)}`);
  check('a 45° turn leaves two pure cosines', off < 1e-10, `max deviation = ${off.toExponential(1)}`);
}

// ─────────────────────────────── Uncertainty
{
  const s: any = new UncertaintyScene({ canvasId: 'x' });
  const products: string[] = [];
  for (const w of [0.4, 0.8, 1.5, 3]) {
    s.setMode('gaussian'); s.setWidth(w); s.setK0(4);
    products.push(f(s.deltaX * s.deltaK, 4));
  }
  const allHalf = products.every((p) => Math.abs(Number(p) - 0.5) < 2e-3);
  check('Gaussian packet sits at Δx·Δp = 0.5', allHalf, `widths 0.4/0.8/1.5/3 → ${products.join(', ')}`);

  s.setWidth(1.2);
  const dpBefore = s.deltaK;
  s.setK0(-9);
  check('k₀ shifts the centre, not the width', Math.abs(s.deltaK - dpBefore) < 1e-3, `Δp ${f(dpBefore)} → ${f(s.deltaK)}, ⟨k⟩ = ${f(s.meanK, 2)}`);

  s.setK0(4);
  s.setMode('square');
  const sq = s.deltaX * s.deltaK;
  check('square packet is strictly above the bound', sq > 0.5, `Δx·Δp = ${f(sq)}`);
  s.setMode('double');
  const db = s.deltaX * s.deltaK;
  check('double packet is strictly above the bound', db > 0.5, `Δx·Δp = ${f(db)}`);
  s.destroy();
}

// ─────────────────────────────── Tunneling
{
  const s: any = new TunnelingScene({ canvasId: 'x' });
  const run = (steps: number) => { for (let i = 0; i < steps; i++) s.step(); s.updateProb(); };

  s.applyPreset('tunnel');
  run(6000);
  let p = s.partition();
  check('split-step conserves total probability', Math.abs(p.norm - 1) < 1e-6, `norm = ${f(p.norm, 8)}`);
  check('E < V₀ still transmits (T > 0)', p.T > 1e-4, `T = ${f(p.T)}, R = ${f(p.R)}, analytic T = ${f(s.analyticT())}`);
  check('R + T ≈ 1 after the packet clears', Math.abs(p.R + p.T - 1) < 1e-3, `R+T = ${f(p.R + p.T, 6)}`);

  const tTunnel = p.T;
  s.setBarrierWidth(3.2);
  run(6000);
  const tWide = s.partition().T;
  check('doubling the width crushes T exponentially', tWide < tTunnel / 8, `T: ${f(tTunnel)} → ${f(tWide, 6)}`);

  s.applyPreset('resonance');
  run(6000);
  p = s.partition();
  check('resonance preset is near-perfect transmission', p.T > 0.9, `T = ${f(p.T)}, analytic = ${f(s.analyticT())}`);
  s.destroy();
}

// ─────────────────────────────── Bell / CHSH
{
  const rng = createRng(0x1f123bb5);
  const play = (player: Player) => {
    const e = new Exam(player, rng, 75_000).finish();
    // S sums four correlations, each estimated from its own quarter of the rounds
    const sigma = Math.sqrt(e.rates.reduce<number>((v, r) => v + (4 * r! * (1 - r!)) / 75_000, 0));
    return { S: toS(e.rate), sigma, e };
  };
  const scores = allSheets().map((s) => mean(grade(s).map(Number)));
  check('16 cheat sheets: best is exactly 3/4', Math.max(...scores) === 0.75 && scores.filter((s) => s === 0.75).length === 8, `8 × ${Math.max(...scores)}, 8 × ${Math.min(...scores)}`);

  const q = play({ kind: 'photon', angles: BEST });
  check('quantum S → 2√2', Math.abs(q.S - 2 * Math.SQRT2) < 0.02, `S = ${f(q.S, 3)} ± ${f(q.sigma, 3)} (target 2.828), wins ${f(q.e.rate * 100, 1)}%`);
  check('quantum S exceeds the classical bound by >5σ', q.S - 2 > 5 * q.sigma, `(S−2)/σ = ${f((q.S - 2) / q.sigma, 1)}`);
  check('one side alone is a coin flip', q.e.circles.every((n) => Math.abs(n / q.e.total - 0.5) < 0.005), q.e.circles.map((n) => f(n / q.e.total)).join(', '));

  const h = play({ kind: 'hidden', angles: BEST });
  check('local hidden-variable model stays ≤ 2', h.S <= 2 + 4 * h.sigma, `S = ${f(h.S, 3)} ± ${f(h.sigma, 3)}`);
  check('…and not one exam of it goes over 75%', h.e.rate <= 0.75, `${f(h.e.rate * 100, 3)}%`);
  // blanks are filled by coin flips before the exam, so luck cannot carry a sheet past the bound either
  let lucky = 0;
  for (let n = 0; n < 4000; n++) lucky = Math.max(lucky, new Exam({ kind: 'sheet', sheet: { a: [0, n % 2 ? null : 0], b: [n % 3 ? 0 : null, null] } }, rng).finish().rate);
  check('no blank sheet ever beats 75%', lucky === 0.75, `best of 4000 exams = ${f(lucky * 100, 1)}%`);
  const best = play({ kind: 'sheet', sheet: { a: [0, 0], b: [0, 0] } });
  check('optimal classical strategy saturates at 2', Math.abs(best.S - 2) < 1e-9, `S = ${f(best.S, 6)}`);

  // Bob using one angle for both lamps leaves S = 2·cos 45° = √2 < 2
  const same: Angles = { a: [0, 45], b: [22.5, 22.5] };
  const c = play({ kind: 'photon', angles: same });
  check('coinciding Bob settings hide the violation', c.S < 2 && Math.abs(toS(mean(chances(same))) - Math.SQRT2) < 1e-12, `S = ${f(c.S, 3)} (predicted √2 = 1.414)`);

  let top = 0;
  for (let a = -90; a < 90; a += 7.5) for (let b = -90; b < 90; b += 7.5) for (let d = -90; d < 90; d += 7.5) top = Math.max(top, mean(chances({ a: [0, a], b: [b, d] })));
  check('no angles beat 85.4%', Math.abs(top - QUANTUM_LIMIT) < 1e-12, `best over the grid = ${f(top * 100, 2)}%`);
}

// ─────────────────────────────── Double slit
{
  const s: any = new DoubleSlitScene({ canvasId: 'x' });
  s.fire(400000);
  const counts: Uint32Array = s.counts;
  const pdf: Float64Array = s.pdf;
  // chi-square-ish agreement between sampled histogram and the source pdf
  let pdfSum = 0; for (let i = 0; i < pdf.length; i++) pdfSum += pdf[i];
  let worstRel = 0;
  const group = 20;
  for (let g0 = 0; g0 + group <= counts.length; g0 += group) {
    let c = 0, e = 0;
    for (let i = g0; i < g0 + group; i++) { c += counts[i]; e += (pdf[i] / pdfSum) * 400000; }
    if (e > 400) worstRel = Math.max(worstRel, Math.abs(c - e) / e);
  }
  check('sampled histogram tracks the theory curve', worstRel < 0.12, `worst relative deviation = ${f(worstRel * 100, 1)}%`);

  // the fringe signature: with interference the pdf has deep zeros, without it does not
  const minMax = (a: Float64Array, from: number, to: number) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i < to; i++) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); }
    return { lo, hi };
  };
  const mid = [Math.floor(pdf.length * 0.45), Math.floor(pdf.length * 0.55)] as const;
  const withFringes = minMax(pdf, mid[0], mid[1]);
  s.setWhichPath(true);
  const noFringes = minMax(s.pdf, mid[0], mid[1]);
  check('which-path detector removes the fringes', withFringes.lo / withFringes.hi < 0.05 && noFringes.lo / noFringes.hi > 0.9,
    `min/max: interference ${f(withFringes.lo / withFringes.hi, 3)} → which-path ${f(noFringes.lo / noFringes.hi, 3)}`);
  s.destroy();
}

// ─────────────────────────────── Ising
{
  const s: any = new IsingScene({ canvasId: 'x', chartCanvasId: 'y' });
  const equilibrate = (T: number, sweeps: number) => {
    s.setTemperature(T);
    for (let i = 0; i < sweeps; i++) s.sweep();
  };
  const measure = (sweeps: number) => {
    let m = 0, e = 0;
    for (let i = 0; i < sweeps; i++) { s.sweep(); m += Math.abs(s.magnetization); e += s.energy / (96 * 96); }
    return { m: m / sweeps, e: e / sweeps };
  };

  s.randomize(); equilibrate(3.5, 400);
  const hot = measure(300);
  check('T = 3.5 is disordered (⟨|M|⟩ ≈ 0)', hot.m < 0.1, `⟨|M|⟩ = ${f(hot.m, 3)}, E/N = ${f(hot.e, 3)}`);

  s.randomize(); equilibrate(1.4, 1500);
  const cold = measure(300);
  check('T = 1.4 is ordered (⟨|M|⟩ → 1)', cold.m > 0.9, `⟨|M|⟩ = ${f(cold.m, 3)}, E/N = ${f(cold.e, 3)}`);

  s.alignUp(); equilibrate(T_CRITICAL, 2000);
  const crit = measure(1500);
  // Onsager: the exact internal energy per site at T_c is −√2
  check('E/N at T_c ≈ −√2 (Onsager exact)', Math.abs(crit.e + Math.SQRT2) < 0.05, `E/N = ${f(crit.e, 3)} vs −1.414`);
  check('⟨|M|⟩ at T_c sits between the two phases', crit.m > 0.15 && crit.m < 0.95, `⟨|M|⟩ = ${f(crit.m, 3)}`);

  // magnetisation must stay an exact integer ratio, never drift
  const exact = (() => { let t = 0; for (let i = 0; i < 96 * 96; i++) t += s.spins[i]; return t / (96 * 96); })();
  check('incremental magnetisation matches a full recount', Math.abs(exact - s.magnetization) < 1e-15, `drift = ${Math.abs(exact - s.magnetization).toExponential(1)}`);
  s.destroy();
}



console.log('\n— draw paths —');
let bad = 0;
const ok = (l: string, fn: () => void) => {
  try { fn(); console.log(`  ok   ${l}`); } catch (e) { bad++; console.log(` FAIL  ${l}: ${(e as Error).message}`); }
};

// draw() at several points in the packet's flight, including while it is
// straddling the barrier — that is when the inset panel has real work to do
ok('TunnelingScene.draw across the whole flight', () => {
  const s: any = new TunnelingScene({ canvasId: 'x' });
  s.applyPreset('tunnel');
  for (let phase = 0; phase < 12; phase++) {
    for (let i = 0; i < 700; i++) s.step();
    s.updateProb();
    s.draw();
  }
  s.applyPreset('resonance'); s.draw();
  s.setBarrierWidth(0.2); s.draw();
  s.setV0(0); s.draw();
  s.destroy();
});

ok('IsingScene.draw at both phases', () => {
  const s: any = new IsingScene({ canvasId: 'x', chartCanvasId: 'y' });
  s.draw(); s.setTemperature(1.2);
  for (let i = 0; i < 50; i++) s.sweep();
  s.draw(); s.startAutoSweep(); s.draw(); s.recordPoint(); s.chart.draw(); s.clearCurve(); s.chart.draw();
  s.destroy();
});

ok('UncertaintyScene.draw in all three modes at extreme widths', () => {
  const s: any = new UncertaintyScene({ canvasId: 'x' });
  for (const m of ['gaussian', 'square', 'double']) {
    for (const w of [0.25, 1.2, 4]) { s.setMode(m); s.setWidth(w); s.setK0(-14); s.draw(); s.setK0(14); s.draw(); }
  }
  s.destroy();
});

ok('DoubleSlitScene.draw empty and loaded, both modes', () => {
  const s: any = new DoubleSlitScene({ canvasId: 'x' });
  s.draw(); s.fire(5000); s.draw();
  s.setWhichPath(true); s.fire(5000); s.draw();
  s.setSeparationMm(0.4); s.setSlitWidthMm(0.08); s.setWavelengthNm(400); s.draw();
  s.destroy();
});

const SCENE_FACTORIES: [string, () => any][] = [
  ['IsingScene', () => new IsingScene({ canvasId: 'x', chartCanvasId: 'y' })],
  ['UncertaintyScene', () => new UncertaintyScene({ canvasId: 'x' })],
  ['DoubleSlitScene', () => new DoubleSlitScene({ canvasId: 'x' })],
  ['TunnelingScene', () => new TunnelingScene({ canvasId: 'x' })],
];

// A collapsed canvas (display:none, a mid-flight viewport resize, a full-page
// screenshot pass) used to make arc() throw IndexSizeError on a negative
// radius. Canvas2DBase now skips the draw, but draw() is also reachable
// directly, so every scene is checked at zero size too.
console.log('\n— collapsed canvas —');
{
  const collapse = (s: any) => { s.width = 0; s.height = 0; };
  const tiny = (s: any) => { s.width = 12; s.height = 8; };
  for (const [name, make] of SCENE_FACTORIES) {
    try {
      const s: any = make();
      collapse(s); s.draw();
      tiny(s); s.draw();
      s.destroy();
      console.log(`  ok   ${name} survives a collapsed canvas`);
    } catch (e) {
      bad++;
      console.log(` FAIL  ${name} threw at zero size: ${(e as Error).message}`);
    }
  }
}

console.log('');
if (failures === 0 && bad === 0) {
  console.log(`ALL CHECKS PASSED (${'physics scenes'})`);
  process.exit(0);
}
console.log(`${failures} numeric check(s) failed, ${bad} draw path(s) threw`);
process.exit(1);
