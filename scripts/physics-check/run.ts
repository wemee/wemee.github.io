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
import { BellScene, TSIRELSON_BOUND } from '@/lib/physics/BellScene';
import { CoupledOscillatorScene } from '@/lib/physics/CoupledOscillatorScene';
import { ResonanceScene } from '@/lib/physics/ResonanceScene';
import { fft, ifft, fftFreqs } from '@/lib/physics/fft';
import { createRng } from '@/lib/kit/rng';
import { cropped, Film, fringe, HALF, intensity, single, START, stripes } from '@/lib/physics/lessons/double-slit/optics';
import { develop, Sheet } from '@/lib/physics/lessons/double-slit/sheet';
import { CUTS, envelope, measure, shapeOf, speedOf } from '@/lib/physics/lessons/uncertainty/packet';
import { Piles, VMAX } from '@/lib/physics/lessons/uncertainty/piles';
import { drawTape } from '@/lib/physics/lessons/uncertainty/tape';
import { checkNbody } from './nbody';

const f = (x: number, n = 4) => x.toFixed(n);
let failures = 0;
function check(label: string, ok: boolean, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label.padEnd(46)} ${detail}`);
}

// ─────────────────────────────── N-body
checkNbody(check);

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
  const s: any = new CoupledOscillatorScene({ canvasId: 'x' });
  s.setK(1.6); s.setKc(0.45); s.setMass(1);
  check('ω₁ = √(k/m)', Math.abs(s.omega1 - Math.sqrt(1.6)) < 1e-12, `${f(s.omega1)}`);
  check('ω₂ = √((k+2k_c)/m)', Math.abs(s.omega2 - Math.sqrt(2.5)) < 1e-12, `${f(s.omega2)}`);

  s.setPreset('in-phase');
  const inPhase = s.modeEnergies();
  check('in-phase preset excites only mode 1', inPhase.e2 < 1e-24, `E₂ = ${inPhase.e2.toExponential(1)}`);
  const w1Before = s.omega1;
  s.setKc(2);
  check('k_c does not change ω₁', Math.abs(s.omega1 - w1Before) < 1e-12, `ω₁ ${f(w1Before)} → ${f(s.omega1)}`);

  s.setKc(0.45);
  s.setPreset('anti-phase');
  check('anti-phase preset excites only mode 2', s.modeEnergies().e1 < 1e-24, `E₁ = ${s.modeEnergies().e1.toExponential(1)}`);

  // total energy must be conserved along the exact solution
  s.setPreset('push-one');
  const modes = s.modeEnergies();
  const modeTotal = modes.e1 + modes.e2;
  let worst = 0;
  for (let t = 0; t <= 40; t += 0.37) {
    const loc = s.localEnergies(t);
    worst = Math.max(worst, Math.abs(loc.e1 + loc.e2 - modeTotal));
  }
  check('Σ local energy = Σ mode energy ∀t', worst < 1e-12, `max drift = ${worst.toExponential(2)}`);

  // in a beat, energy really does leave mass 1 almost completely
  let minShare = 1;
  for (let t = 0; t <= 60; t += 0.05) {
    const loc = s.localEnergies(t);
    minShare = Math.min(minShare, loc.e1 / (loc.e1 + loc.e2));
  }
  check('beat drains mass 1 below 10% of the energy', minShare < 0.1, `min share = ${f(minShare, 3)}`);
  s.destroy();
}

// ─────────────────────────────── Uncertainty
{
  // a slanted cut of length L is a Gaussian with σ = L/4
  const products = [0.4, 0.8, 1.5, 3].map((w) => f(measure((x) => envelope('slant', x / (4 * w)), { k0: 4 }).product, 4));
  const allHalf = products.every((p) => Math.abs(Number(p) - 0.5) < 2e-3);
  check('Gaussian packet sits at Δx·Δp = 0.5', allHalf, `widths 0.4/0.8/1.5/3 → ${products.join(', ')}`);

  const shape = (x: number) => envelope('slant', x / 4.8);
  const before = measure(shape, { k0: 4 });
  const after = measure(shape, { k0: -9 });
  check('k₀ shifts the centre, not the width', Math.abs(after.dk - before.dk) < 1e-3, `Δp ${f(before.dk)} → ${f(after.dk)}, ⟨k⟩ = ${f(after.meanK, 2)}`);

  for (const cut of ['square', 'double'] as const) {
    const { product } = measure((x) => envelope(cut, x / 4.8), { k0: 4 });
    check(`${cut} packet is strictly above the bound`, product > 0.5, `Δx·Δp = ${f(product)}`);
  }

  // the tape recorder shows seconds and hertz, so its floor is 1/4π
  const slant = shapeOf('slant');
  check('σ_t·σ_f = 1/4π for the slanted cut', Math.abs(slant.sigmaT * slant.sigmaF * 4 * Math.PI - 1) < 1e-4, `${f(slant.sigmaT * slant.sigmaF, 5)} vs ${f(1 / (4 * Math.PI), 5)}`);
  check('no cut gets below the floor', CUTS.every((c) => shapeOf(c).times > 0.9999), CUTS.map((c) => `${c} ${f(shapeOf(c).times, 3)}×`).join(', '));

  // "stack them up and you get the hill above": the sampler once returned FFT grid points only, which left a comb of
  // empty columns that looked like fringes. Every column of a big random pile has to sit on the drawn curve
  const rng = createRng(0x51ab);
  let worst = 0, where = '';
  for (const cut of CUTS) for (const nm of [0.24, 0.5, 1.2]) {
    const shape = shapeOf(cut);
    const piles = new Piles(shape, nm, 900);
    for (let i = 0; i < 400000; i++) piles.settle(piles.measure(rng));
    piles.columns.forEach(({ length: n }, bin) => {
      const curve = shape.bright((((bin + 0.5) / piles.bins - 0.5) * 2 * VMAX) / speedOf(1, nm));
      const off = Math.abs(n * piles.unit(1) - curve);
      if (off > worst) { worst = off; where = `${cut}, ${nm} nm, column ${bin}`; }
    });
  }
  check('a pile of electrons fills the drawn hill', worst < 0.05, `worst gap ${f(worst * 100, 1)}% of the peak (${where})`);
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
  const s: any = new BellScene({ canvasId: 'x' });
  s.setMode('quantum'); s.run(300000);
  const sq = s.currentS();
  check('quantum S → 2√2', Math.abs(sq - TSIRELSON_BOUND) < 0.02, `S = ${f(sq, 3)} ± ${f(s.sigmaS(), 3)} (target ${f(TSIRELSON_BOUND, 3)})`);
  check('quantum S exceeds the classical bound by >5σ', sq - 2 > 5 * s.sigmaS(), `(S−2)/σ = ${f((sq - 2) / s.sigmaS(), 1)}`);

  s.setMode('hidden'); s.run(300000);
  const sh = s.currentS();
  check('local hidden-variable model stays ≤ 2', sh <= 2 + 4 * s.sigmaS(), `S = ${f(sh, 3)} ± ${f(s.sigmaS(), 3)}`);

  s.setMode('best'); s.run(300000);
  const sb = s.currentS();
  check('optimal classical strategy saturates at 2', Math.abs(sb - 2) < 1e-9, `S = ${f(sb, 6)}`);

  // Bob's two settings coinciding kills the first two terms → S = √2 < 2.
  // (Moving b to 0° instead is NOT enough: that still predicts 2.414.)
  s.setMode('quantum');
  s.setAngle('b2', 22.5); s.run(200000);
  check('coinciding Bob settings hide the violation', s.currentS() < 2, `S = ${f(s.currentS(), 3)} (predicted √2 = 1.414)`);
  s.destroy();
}

// ─────────────────────────────── Double slit
{
  const film = new Film(START);
  const shots = 400000;
  const rng = createRng(0x2545f491);
  const pdf = film.chance;
  const counts = new Uint32Array(pdf.length);
  for (let i = 0; i < shots; i++) counts[Math.min(pdf.length - 1, Math.floor(((film.land(rng)! + HALF) / (HALF * 2)) * pdf.length))]++;
  // chi-square-ish agreement between sampled histogram and the source pdf
  let worstRel = 0;
  const group = 20;
  for (let g0 = 0; g0 + group <= counts.length; g0 += group) {
    let c = 0, e = 0;
    for (let i = g0; i < g0 + group; i++) { c += counts[i]; e += pdf[i] * shots; }
    if (e > 400) worstRel = Math.max(worstRel, Math.abs(c - e) / e);
  }
  check('sampled histogram tracks the theory curve', worstRel < 0.12, `worst relative deviation = ${f(worstRel * 100, 1)}%`);

  // the fringe signature: with interference the pdf has deep zeros, without it does not
  const minMax = (a: Float64Array, from: number, to: number) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i < to; i++) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); }
    return { lo, hi };
  };
  const mid = [Math.floor(pdf.length * 0.42), Math.floor(pdf.length * 0.58)] as const;
  const withFringes = minMax(pdf, mid[0], mid[1]);
  const noFringes = minMax(new Film({ ...START, watched: true }).chance, mid[0], mid[1]);
  check('which-path detector removes the fringes', withFringes.lo / withFringes.hi < 0.05 && noFringes.lo / noFringes.hi > 0.85,
    `min/max: interference ${f(withFringes.lo / withFringes.hi, 3)} → which-path ${f(noFringes.lo / noFringes.hi, 3)}`);

  // the page says opening a second slit makes some places darker, and closing one costs half the light
  const dark = fringe(START) / 2;
  check('dark fringe: one slit lights it, two slits do not', intensity(dark, START) < 1e-9 && intensity(dark, { ...START, right: false }) > 0.9,
    `${f(intensity(dark, { ...START, right: false }), 3)} → ${intensity(dark, START).toExponential(1)}`);
  check('bright fringe is 4× one slit, not 2×', Math.abs(intensity(fringe(START), START) / single(fringe(START), START) - 4) < 1e-9, `${f(intensity(0, START), 2)} at the centre`);
  const half = new Film({ ...START, right: false }).light / film.light;
  check('covering one slit halves the light on the film', Math.abs(half - 0.5) < 0.03, `${f(half, 3)}`);

  // the slip of paper says "it grew N stripes": count them on the exposed film, not from m·λL/d
  const wrong: string[] = [];
  let settings = 0;
  for (const gap of [0.06, 0.125, 0.2, 0.3]) for (const slit of [0.02, 0.034, 0.055]) for (const wavelength of [420, 500, 680]) {
    const { chance } = new Film({ ...START, gap, slit, wavelength });
    const top = Math.max(...chance);
    let n = 0;
    // a peak on the outermost bin is a stripe cut in half by the edge; the slip mentions those separately
    for (let i = 0; i < chance.length; i++) if (chance[i] >= 0.04 * top && chance[i] > (chance[i - 1] ?? 0) && chance[i] >= (chance[i + 1] ?? 0)) n++;
    const s = { ...START, gap, slit, wavelength };
    settings++;
    if (n !== stripes(s) + (cropped(s) ? 2 : 0)) wrong.push(`${gap}/${slit}/${wavelength}`);
  }
  check('stripe count matches the film at every knob setting', !wrong.length, `${settings - wrong.length} of ${settings} ${wrong.join(' ')}`);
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

ok('tape drawing for all three cuts at extreme lengths', () => {
  const g: any = document.createElement('canvas').getContext('2d');
  for (const cut of CUTS) for (const ms of [2.4, 40, 200]) drawTape(g, 600, 64, { cut, ms, hz: 440, lit: 1 });
});

ok('film drawing, empty and exposed', () => {
  const g: any = document.createElement('canvas').getContext('2d');
  const sheet = new Sheet(START, [102, 255, 179]);
  develop(g, sheet, 300, 120);
  const film = new Film(START);
  const rng = createRng(1);
  for (let i = 0; i < 5000; i++) sheet.add(film.land(rng)!, rng.next());
  develop(g, sheet, 300, 120);
});

ok('BellScene.draw empty and after a long run', () => {
  const s: any = new BellScene({ canvasId: 'x' });
  s.draw(); s.run(50000); s.draw();
  s.setMode('hidden'); s.run(50000); s.draw();
  s.setAngle('a1', 90); s.run(1000); s.draw();
  s.destroy();
});

ok('CoupledOscillatorScene.draw at k_c = 0 and t large', () => {
  const s: any = new CoupledOscillatorScene({ canvasId: 'x' });
  s.setKc(0); s.draw();
  s.setPreset('in-phase'); s.t = 500; s.draw();
  s.setKc(2); s.setMass(0.4); s.setK(4); s.draw();
  s.destroy();
});

ok('ResonanceScene.draw at low damping near resonance', () => {
  const s: any = new ResonanceScene({ canvasId: 'x' });
  s.setDamping(0.01); s.setDriveFrequency(1);
  for (let i = 0; i < 2000; i++) s.step();
  s.draw();
  s.setDriveFrequency(0.05); s.draw();
  s.setDriveFrequency(2.5); s.draw();
  s.destroy();
});




const SCENE_FACTORIES: [string, () => any][] = [
  ['ResonanceScene', () => new ResonanceScene({ canvasId: 'x' })],
  ['CoupledOscillatorScene', () => new CoupledOscillatorScene({ canvasId: 'x' })],
  ['IsingScene', () => new IsingScene({ canvasId: 'x', chartCanvasId: 'y' })],
  ['TunnelingScene', () => new TunnelingScene({ canvasId: 'x' })],
  ['BellScene', () => new BellScene({ canvasId: 'x' })],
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
