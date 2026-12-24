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
 * Redesigned lessons keep their physics in src/lib/physics/lessons/ with no DOM at
 * all, and are checked in a file of their own next to this one (tunneling, ising).
 * The rest are still Canvas2DBase subclasses, so a tiny DOM stub (domstub.ts) lets
 * the *real* classes run under Node — no logic is duplicated here. TypeScript's
 * `private` is compile-time only, so the checks reach into internals via
 * bracket access on an `any`; that is deliberate, and keeps the production
 * classes free of test-only escape hatches.
 */
import { installDomStub } from './domstub';
installDomStub();

import { checkIsing } from './ising';
import { checkTunneling } from './tunneling';
import { fft, ifft, fftFreqs } from '@/lib/physics/fft';
import { createRng } from '@/lib/kit/rng';
import { cropped, Film, fringe, HALF, intensity, single, START, stripes } from '@/lib/physics/lessons/double-slit/optics';
import { develop, Sheet } from '@/lib/physics/lessons/double-slit/sheet';
import { CUTS, envelope, measure, shapeOf, speedOf } from '@/lib/physics/lessons/uncertainty/packet';
import { Piles, VMAX } from '@/lib/physics/lessons/uncertainty/piles';
import { drawTape } from '@/lib/physics/lessons/uncertainty/tape';
import { checkNbody } from './nbody';
import { Coupled, handover, omegas, turned, type Params, type Pair } from '@/lib/physics/lessons/coupled-oscillator';
import { Bench } from '@/lib/physics/lessons/coupled-oscillator.bench';
import { allSheets, BEST, chances, Exam, grade, mean, QUANTUM_LIMIT, toS, type Angles, type Player } from '@/lib/physics/lessons/bell';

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
checkTunneling(check);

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
checkIsing(check);

console.log('\n— draw paths —');
let bad = 0;
const ok = (l: string, fn: () => void) => {
  try { fn(); console.log(`  ok   ${l}`); } catch (e) { bad++; console.log(` FAIL  ${l}: ${(e as Error).message}`); }
};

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

console.log('');
if (failures === 0 && bad === 0) {
  console.log(`ALL CHECKS PASSED (${'physics scenes'})`);
  process.exit(0);
}
console.log(`${failures} numeric check(s) failed, ${bad} draw path(s) threw`);
process.exit(1);
