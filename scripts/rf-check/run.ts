/**
 * Numeric regression checks for the /physics/rf/ subsection.
 *
 *   npm run check:rf
 *
 * Same rationale as scripts/physics-check: every page states checkable
 * numbers, and a canvas that "looks like a radiation pattern" proves nothing.
 * The values here are cross-checked against textbook closed forms (array
 * directivity, Rayleigh moments, the −174 dBm/Hz noise floor) rather than
 * against the implementation's own output, so a wrong constant fails loudly.
 *
 * Reuses the DOM stub from the physics checks — the scenes are the same
 * Canvas2DBase subclasses.
 */
import { installDomStub } from '../physics-check/domstub';
installDomStub();

import {
  fsplDb, rangeKmForLoss, noiseFloorDbm, wavelengthM, fresnelRadiusM,
  fresnelParameter, knifeEdgeLossDb, shannonCapacity, dbToLinear, solveLink,
  RADIO_PRESETS,
} from '@/lib/rf/radio';
import { airtimeMs, compareModes, LONGFAST, MESSAGE_BYTES, openField, reachable, simulate } from '@/lib/rf/MeshSim';
import { hears, PEOPLE, relay, topologyOf } from '@/lib/rf/lessons/mesh';
import { beyondLimit, bitrate, hearSentence, limitBps, MESSAGE, NEEDS, snrFromMargin, START as FAR, TREES_DB_PER_M } from '@/lib/rf/lessons/shannon';
import { advise, COUNTS, ghost, judge, measure, pattern, START, toAim, HUT_BEARING, delayNs, type Row } from '@/lib/rf/lessons/antenna';
import * as echo from '@/lib/rf/lessons/multipath';
import { PLACES, type PlaceId } from '@/lib/rf/map/places';
import { distanceKm, earthBulgeM, link, terrainLossDb } from '@/lib/rf/map/sight';
import { frame } from '@/lib/rf/map/view';
import { book, SURPRISES, TOLLS_KM, tooHeavy, type GearId } from '@/lib/rf/lessons/link-budget';
import { BANDS, cutTo, HANDS, hump, mastFor, measure as measureCut, peakGap, POLES, shareOf, shareText, TAIPEI_101_M, tallest } from '@/lib/rf/lessons/fresnel';
import { arrange } from '@/components/rf/link-budget/labels';
import { drawGridPaper, drawTape, drawTolls, edgeText, measurer } from '@/components/rf/link-budget/paper';
import { close, drawScene, paperBox, tall, wide } from '@/components/rf/fresnel/scene';

const f = (x: number, n = 4) => x.toFixed(n);
let failures = 0;
function check(label: string, ok: boolean, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label.padEnd(48)} ${detail}`);
}

// ─────────────────────────────── propagation maths
{
  // 20log₁₀(1) + 20log₁₀(923) + 32.44
  const l = fsplDb(1, 923);
  check('FSPL 1 km @ 923 MHz', Math.abs(l - 91.74) < 0.02, `${f(l, 2)} dB`);
  check('doubling distance costs 6.02 dB',
    Math.abs(fsplDb(2, 923) - fsplDb(1, 923) - 6.0206) < 1e-3,
    `${f(fsplDb(2, 923) - fsplDb(1, 923), 4)} dB`);
  check('doubling frequency costs 6.02 dB',
    Math.abs(fsplDb(1, 1846) - fsplDb(1, 923) - 6.0206) < 1e-3,
    `${f(fsplDb(1, 1846) - fsplDb(1, 923), 4)} dB`);
  const back = rangeKmForLoss(fsplDb(37.5, 868), 868);
  check('rangeKmForLoss inverts fsplDb', Math.abs(back - 37.5) < 1e-9, `${f(back, 6)} km`);

  // kTB: −174 dBm/Hz is the number every RF engineer quotes
  check('noise floor is −174 dBm/Hz', Math.abs(noiseFloorDbm(1) + 173.98) < 0.02, `${f(noiseFloorDbm(1), 2)} dBm/Hz`);
  check('noise floor in 250 kHz = −120 dBm', Math.abs(noiseFloorDbm(250_000) + 120) < 0.02, `${f(noiseFloorDbm(250_000), 2)} dBm`);
  // LoRa SF11: −174 + 10log(250k) + NF 6 + SNR −17.5
  const sens = noiseFloorDbm(250_000, 6) - 17.5;
  check('LoRa SF11 sensitivity ≈ preset −132 dBm', Math.abs(sens + 131.5) < 0.1, `computed ${f(sens, 2)} dBm`);

  check('λ at 923 MHz ≈ 32.5 cm', Math.abs(wavelengthM(923) - 0.3249) < 1e-3, `${f(wavelengthM(923) * 100, 2)} cm`);

  // r₁ = √(λ d₁d₂ / d) at mid-span of a 12 km link
  const r1 = fresnelRadiusM(6000, 6000, 923);
  check('first Fresnel radius, 12 km @ 923 MHz', Math.abs(r1 - 31.2) < 0.3, `${f(r1, 2)} m`);
  check('Fresnel zone is widest at mid-span',
    fresnelRadiusM(6000, 6000, 923) > fresnelRadiusM(1000, 11000, 923),
    `mid ${f(fresnelRadiusM(6000, 6000, 923), 1)} m vs 1/6 point ${f(fresnelRadiusM(1000, 11000, 923), 1)} m`);
  check('lower frequency needs MORE clearance',
    fresnelRadiusM(6000, 6000, 145) > fresnelRadiusM(6000, 6000, 5800),
    `145 MHz ${f(fresnelRadiusM(6000, 6000, 145), 1)} m vs 5.8 GHz ${f(fresnelRadiusM(6000, 6000, 5800), 1)} m`);

  // grazing the line of sight costs exactly 6 dB — the number the 60 % rule exists to avoid
  check('knife-edge loss at ν = 0 is 6 dB', Math.abs(knifeEdgeLossDb(0) - 6.02) < 0.05, `${f(knifeEdgeLossDb(0), 2)} dB`);
  check('knife-edge loss is 0 below ν = −0.78', knifeEdgeLossDb(-0.79) === 0 && knifeEdgeLossDb(-0.7) > 0.5, `ν=−0.79 ${f(knifeEdgeLossDb(-0.79), 2)} → ν=−0.7 ${f(knifeEdgeLossDb(-0.7), 2)} dB`);
  check('no jump where the loss starts', knifeEdgeLossDb(-0.78 + 1e-9) < 0.01, `${f(knifeEdgeLossDb(-0.78 + 1e-9), 4)} dB`);
  check('loss grows monotonically with ν',
    knifeEdgeLossDb(0) < knifeEdgeLossDb(1) && knifeEdgeLossDb(1) < knifeEdgeLossDb(3),
    `ν=0 ${f(knifeEdgeLossDb(0), 1)} → ν=1 ${f(knifeEdgeLossDb(1), 1)} → ν=3 ${f(knifeEdgeLossDb(3), 1)} dB`);
  // 60 % clearance should land near "no loss"
  const nu60 = fresnelParameter(-0.6 * r1, 6000, 6000, 923);
  check('60 % clearance gives ≈ 0 dB', knifeEdgeLossDb(nu60) < 0.6, `ν = ${f(nu60, 2)} → ${f(knifeEdgeLossDb(nu60), 2)} dB`);
}

// ─────────────────────────────── 第 1 站：登山記帳本
{
  for (const p of RADIO_PRESETS) {
    const { maxRangeKm } = solveLink(p.budget, 1, p.freqMHz);
    const at = solveLink(p.budget, maxRangeKm, p.freqMHz);
    check(`margin is 0 at max range · ${p.id}`, Math.abs(at.marginDb) < 0.01, `margin ${f(at.marginDb, 5)} dB, range ${f(maxRangeKm, 2)} km`);
  }
  const home = distanceKm(PLACES.you, PLACES.trailhead);
  const tolls = TOLLS_KM.slice(1).map((km, i) => book(km, []).tolls - book(TOLLS_KM[i], []).tolls);
  check('每一座收費站都收 6.02 dB', tolls.every((t) => Math.abs(t - 6.0206) < 1e-3), tolls.map((t) => f(t, 2)).join(' / '));
  check('多 6 dB 就遠一倍', Math.abs(book(1, ['antenna']).reachKm / book(1, []).reachKm - 2) < 0.01, `${f(book(1, []).reachKm, 2)} → ${f(book(1, ['antenna']).reachKm, 2)} km`);
  const packs: GearId[][] = [[], ['antenna'], ['amp'], ['lora'], ['antenna', 'lora'], ['amp', 'lora']];
  check('沒有山：背得動的組合只有帶 LoRa 的走得到登山口', packs.every((g) => !tooHeavy(g) && book(home, g).left >= 0 === g.includes('lora')), packs.map((g) => f(book(home, g).left, 1)).join(' / '));
  const wall = link(PLACES.you, PLACES.trailhead).terrainDb;
  check('有山：LoRa 帳上剩 47，山收 55，送不到', Math.round(book(home, ['lora']).left) === 47 && Math.round(wall) === 55, `${f(book(home, ['lora']).left, 1)} − ${f(wall, 1)} dB`);
  check('頁面上四個意外加起來比 47 多', SURPRISES.reduce((n, x) => n + x.db, 0) > book(home, ['lora']).left, `${SURPRISES.map((x) => x.db).join(' + ')} dB`);
}

// ─────────────────────────────── 天線陣列（題目本身在 src/lib/rf/lessons/antenna.test.ts）
{
  const at = (rest: Partial<Row> = {}) => measure({ ...START, ...rest });
  for (const n of [2, 4, 8, 16]) {
    const d = at({ n }).peakDb;
    check(`directivity of N=${n} at d=λ/2 is 10log₁₀(N)`, Math.abs(d - 10 * Math.log10(n)) < 0.02, `${f(d, 3)} dB vs ${f(10 * Math.log10(n), 3)}`);
  }
  const [w8, w16] = [at().widthDeg!, at({ n: 16 }).widthDeg!];
  check('doubling the aperture halves the beamwidth', Math.abs(w8 / w16 - 2) < 0.06, `${f(w8, 2)}° → ${f(w16, 2)}°`);

  const soft = at({ soft: true });
  check('uniform sidelobe level ≈ −13 dB', Math.abs(at().sideDb! + 13.2) < 0.6, `${f(at().sideDb!, 2)} dB`);
  check('tapering buys sidelobes and pays in beamwidth', soft.sideDb! < at().sideDb! - 15 && soft.widthDeg! > w8,
    `SLL ${f(at().sideDb!, 1)} → ${f(soft.sideDb!, 1)} dB, HPBW ${f(w8, 1)}° → ${f(soft.widthDeg!, 1)}°`);

  // 1/cos θ₀ 本身是近似，越靠近排的方向越不準，所以只在 45° 驗；60° 只驗「更寬」
  const [w45, w60] = [at({ aim: 45 }).widthDeg!, at({ aim: 60 }).widthDeg!];
  check('steering broadens the beam by 1/cos θ₀ (at 45°)', Math.abs(w45 / w8 - Math.SQRT2) < 0.08, `${f(w8, 1)}° → ${f(w45, 1)}° (expected ×${f(Math.SQRT2, 3)})`);
  check('steering to 60° costs more than 1/cos says', w60 / w8 > 2.1, `${f(w60, 1)}°`);

  check('no grating lobe at d = λ/2, at any angle', [0, 30, 60, 75].every((aim) => ghost({ ...START, aim }) === null), '0–75°');
  check('three equal beams at d = λ broadside', at({ gap: 1 }).beams === 3, `${at({ gap: 1 }).beams} beams`);
  // 完整的柵瓣要 d/λ·(1+|sinθ₀|) ≥ 1；轉到 30° 時就是 0.667
  check('steered to 30°, the full grating lobe arrives at d = λ/1.5', at({ gap: 0.6, aim: 30 }).beams === 1 && at({ gap: 0.67, aim: 30 }).beams === 2, '0.60λ: 1 beam, 0.67λ: 2');

  // 能量只是搬家：對 sinθ 平均就是對整顆球平均
  const amp = pattern({ n: 12, gap: 0.83, aim: 33, soft: true });
  let sum = 0;
  for (let i = 0; i < 4000; i++) sum += amp(((i + 0.5) / 4000) * 2 - 1) ** 2;
  check('an array moves energy, it does not make any', Math.abs(sum / 4000 - 1) < 1e-3, `mean over the sphere ${f(sum / 4000, 4)}`);
  // 螢幕上的提示：說「根數不夠」時真的怎麼轉都不夠，說左右時照著轉真的會到
  const lies = COUNTS.flatMap((n) => [false, true].map((soft) => ({ ...START, n, soft }))).filter((r) => {
    const reachable = Array.from({ length: 301 }, (_, i) => i / 2 - 75).some((aim) => judge({ ...r, aim }).heard);
    return reachable === (advise({ ...r, aim: 0 }) === 'more');
  });
  check('the radio never sends you the wrong way', lies.length === 0, lies.map((r) => `n=${r.n} soft=${r.soft}`).join(', ') || `${COUNTS.length * 2} layouts`);
  check('hut: each element 0.25 ns later than the next', Math.abs(delayNs({ ...START, aim: toAim(HUT_BEARING) }) - 0.25) < 0.005, `${f(delayNs({ ...START, aim: toAim(HUT_BEARING) }), 3)} ns`);
}

// ─────────────────────────────── 第 2 站：把山切開
{
  // 刀鋒的教科書數字：12 km、兩端 30 m、中間一片 30 m 的刀鋒，剛好碰到視線
  const at = (h: number, d: number, mhz = 923) => knifeEdgeLossDb(fresnelParameter(h, d, 12000 - d, mhz));
  check('刀鋒碰到視線收 6 dB，剩四分之一', Math.abs(at(0, 6000) - 6.02) < 0.1 && shareText(at(0, 6000)) === '1/4', `${f(at(0, 6000), 2)} dB，剩 ${shareText(at(0, 6000))}`);
  check('高過視線之後，越靠端點越慘', at(20, 6000) < at(20, 1200) && at(20, 1200) < at(20, 600), `中點 ${f(at(20, 6000), 1)}、10% ${f(at(20, 1200), 1)}、5% ${f(at(20, 600), 1)} dB`);
  check('低於視線時反過來，中點最容易被碰到', at(-12, 6000) > at(-12, 1200), `中點 ${f(at(-12, 6000), 1)}、10% ${f(at(-12, 1200), 1)} dB`);
  check('earth bulge at mid-span of a 50 km link ≈ 37 m', Math.abs(earthBulgeM(25, 25) - 36.8) < 0.1, `${f(earthBulgeM(25, 25), 2)} m`);

  const cut = cutTo(PLACES.hut);
  const hill = hump(cut);
  const loss = (h: number, mhz = 923) => measureCut(cut, { ...POLES, mhz, peak: { d: hill.d, u: POLES.fromM + h } });
  check('線沒碰到山，電已經少一大半', loss(-3).clear && shareOf(loss(-3).lossDb) < 0.25, `差 3 公尺，剩 ${shareText(loss(-3).lossDb)}`);
  const gap = BANDS.map((b) => loss(-6, b.mhz).lossDb);
  const wall = BANDS.map((b) => loss(10, b.mhz).lossDb);
  check('有縫：頻率越高收得越少', gap.every((x, i) => !i || x <= gap[i - 1]) && gap[0] > gap[3], gap.map((x) => f(x, 1)).join(' ≥ '));
  check('擋住：頻率越低收得越少', wall.every((x, i) => !i || x > wall[i - 1]), wall.map((x) => f(x, 1)).join(' < '));
  const hand = measureCut(cut, HANDS);
  check('手拿著，擋路的是腳邊的地', hand.tight.d < 0.1 && hand.lossDb > 10, `最擠的地方在 ${f(hand.tight.d * 1000, 0)} m，收 ${f(hand.lossDb, 1)} dB`);
  check('桿子三公尺多，地面一點都不收', mastFor(cut) > 3 && mastFor(cut) < 4, `${f(mastFor(cut), 1)} m`);
  const low = { ...POLES, peak: hill };
  check('一開頁，山尖離視線 31 公尺', Math.round(peakGap(cut, low, hill)) === 31, `${f(peakGap(cut, low, hill), 1)} m（最擠的地方卻在 ${f(measureCut(cut, low).tight.d * 1000, 0)} m，差 ${f(measureCut(cut, low).tight.gap, 1)} m）`);
  const gate = cutTo(PLACES.trailhead);
  const wallAt = tallest(gate, HANDS);
  const along = (i: 'x' | 'y') => gate.from[i] + ((gate.to[i] - gate.from[i]) * wallAt.d) / gate.km;
  check('往登山口擋著的是「還有一座」', Math.hypot(PLACES.another.x - along('x'), PLACES.another.y - along('y')) < 0.2, `${f(wallAt.d, 2)} km 處，高出 ${f(wallAt.over, 0)} m`);
  const tower = mastFor(gate);
  check('到登山口：三座 101 還差一點', tower > 3 * TAIPEI_101_M && tower < 3.3 * TAIPEI_101_M, `${f(tower, 0)} m = ${f(tower / TAIPEI_101_M, 2)} 座`);
}

// ─────────────────────────────── 多路徑（題目本身在 src/lib/rf/lessons/multipath.test.ts）
{
  const { PATHS, WAVE, meanAmp, sheet } = echo;
  const only = (...ids: number[]) => PATHS.map((_, i) => (ids.includes(i) ? 1 : 0));
  /** 一大片地每一點的振幅，除以平均 */
  const ground = (mix: echo.Mix) => sheet(-30, -30, 0.25, 240, 240, 923, mix).map((a) => a / meanAmp(mix));
  const deepest = (mix: echo.Mix) => 20 * Math.log10(ground(mix).reduce((low, a) => Math.min(low, a)));

  check('free space has no ripple', Math.abs(deepest(only(0))) < 1e-3, `deepest ${f(deepest(only(0)), 3)} dB`);
  check('one reflection is enough to create fades', deepest(only(0, 1)) < -4, `deepest ${f(deepest(only(0, 1)), 1)} dB`);
  const strong = PATHS.map((_, i) => (i ? 0.1 : 1));
  check('a strong direct ray shallows the fades', deepest(strong) > deepest(echo.ALL) + 10, `${f(deepest(echo.ALL), 1)} dB → ${f(deepest(strong), 1)} dB`);

  // 單位平均功率的 Rayleigh：E[r] = √π/2 ≈ 0.8862
  const all = ground(echo.ALL);
  const meanR = all.reduce((sum, a) => sum + a, 0) / all.length;
  check('six comparable paths already look like Rayleigh', Math.abs(meanR - Math.sqrt(Math.PI) / 2) < 0.06, `E[r] = ${f(meanR)} vs ${f(Math.sqrt(Math.PI) / 2)}`);
  let area = 0;
  let mean = 0;
  for (let r = 0.005; r < 6; r += 0.01) { area += echo.density(r) * 0.01; mean += r * echo.density(r) * 0.01; }
  check('Rayleigh density integrates to 1, mean √π/2', Math.abs(area - 1) < 1e-3 && Math.abs(mean - Math.sqrt(Math.PI) / 2) < 1e-3, `${f(area)}, ${f(mean)}`);
  let rice = 0;
  let power = 0;
  for (let r = 0.005; r < 6; r += 0.01) { rice += echo.density(r, 6) * 0.01; power += r * r * echo.density(r, 6) * 0.01; }
  check('Rician (K = 6) density is normalised too', Math.abs(rice - 1) < 1e-3 && Math.abs(power - 1) < 1e-3, `${f(rice)}, E[r²] = ${f(power)}`);

  // 箭頭圖和無線電要講同一件事：兩支天線時，黑箭頭 = 大聲那支聽到的
  const amp = echo.createField();
  let drift = 0;
  for (let t = 0; t <= 1; t += 0.01) {
    const p = { x: echo.FLAGS.from.x + (echo.FLAGS.to.x - echo.FLAGS.from.x) * t, y: echo.FLAGS.from.y + (echo.FLAGS.to.y - echo.FLAGS.from.y) * t };
    const { at, amps, best } = echo.listen(amp, p, echo.READY, true);
    const { end } = echo.chain(at[best].x, at[best].y);
    drift = Math.max(drift, Math.abs(Math.hypot(end.x, end.y) - Math.max(...amps)));
  }
  check('the phasor diagram agrees with the radio, flag to flag', drift < 1e-9, `largest gap ${drift.toExponential(1)}`);

  // 正面對撞才是 λ/2；夾角小就疏很多，不能一律寫半波長
  const head = echo.stripeGap(PATHS[0], PATHS[5]);
  check('head-on fades repeat every λ/2', Math.abs(head - WAVE / 2) < 1e-4, `${f(head * 100, 2)} cm`);
  check('paths from the same side fade much slower', echo.stripeGap(PATHS[4], PATHS[5]) > WAVE * 2, `${f(echo.stripeGap(PATHS[4], PATHS[5]) * 100, 1)} cm`);
  check('Doppler at 100 km/h, 923 MHz ≈ 85 Hz', Math.abs(echo.dopplerHz(100) - 85.5) < 1.5, `${f(echo.dopplerHz(100), 1)} Hz`);
}

// ─────────────────────────────── Shannon
{
  for (const p of RADIO_PRESETS) {
    const c = shannonCapacity(p.bandwidthHz, dbToLinear(p.snrDb));
    check(`${p.id} runs below its own Shannon limit`, p.actualBitrate < c,
      `${(p.actualBitrate / 1000).toFixed(1)} kbps of ${(c / 1000).toFixed(1)} kbps (${((p.actualBitrate / c) * 100).toFixed(0)}%)`);
  }
  const lora = RADIO_PRESETS[0];
  const cLora = shannonCapacity(lora.bandwidthHz, dbToLinear(lora.snrDb));
  check('capacity stays positive below the noise floor', cLora > 0 && lora.snrDb < 0,
    `SNR ${lora.snrDb} dB → C = ${(cLora / 1000).toFixed(2)} kbps`);
  check('+3 dB of SNR adds ≈ 1 bit/s/Hz at high SNR',
    Math.abs((shannonCapacity(1, dbToLinear(33)) - shannonCapacity(1, dbToLinear(30))) - 1) < 0.02,
    `${f(shannonCapacity(1, dbToLinear(33)) - shannonCapacity(1, dbToLinear(30)), 4)} bit/s/Hz`);

  // C(B) must saturate at S/(N₀ ln2)
  const n0 = dbToLinear(noiseFloorDbm(250_000, 6)) / 250_000;
  const sig = dbToLinear(noiseFloorDbm(250_000, 6) + (-17.5));
  const cInf = sig / (n0 * Math.LN2);
  const cHuge = shannonCapacity(1e12, sig / (n0 * 1e12));
  check('capacity saturates as bandwidth → ∞', Math.abs(cHuge / cInf - 1) < 0.01,
    `C(1 THz) = ${f(cHuge, 1)} vs C∞ = ${f(cInf, 1)} bit/s`);

  // 夏農課的收音機：SF 每加一格，門檻低 2.5 dB，一個字的時間變兩倍
  for (const sf of [8, 9, 10, 11, 12]) check(`SF${sf} hears 2.5 dB deeper than SF${sf - 1}`, Math.abs(NEEDS[sf - 1] - NEEDS[sf] - 2.5) < 1e-9, `${NEEDS[sf]} dB`);
  // 每種 SF 在自己的門檻上，速率都還在夏農極限以下（4/5 編碼、250 kHz）
  for (const sf of [7, 9, 12]) {
    const rate = (sf * 250_000 * 0.8) / 2 ** sf;
    const c = shannonCapacity(250_000, dbToLinear(NEEDS[sf]));
    check(`SF${sf} at its threshold stays below the limit`, rate < c, `${(rate / 1000).toFixed(2)} of ${(c / 1000).toFixed(2)} kbps`);
  }
  // 同一個地方、同一台收音機，只差講多慢
  const right = (sf: number, snr: number) => Array.from({ length: 12 }, (_, i) => hearSentence(sf, snr, 31 + i * 97)).filter((w) => w.every((x, i) => x === MESSAGE[i])).length;
  check('SF11 reads the sentence at its threshold', right(11, NEEDS[11] + 1) >= 9, `${right(11, NEEDS[11] + 1)}/12 sentences`);
  check('SF7 hears nothing at the same place', right(7, NEEDS[11] + 1) === 0, `${right(7, NEEDS[11] + 1)}/12 sentences`);
  // 玩得到的那個叉：站在開頭的位置轉到最快，速率就越過夏農極限；也只有這種時候可以說「誰來都聽不懂」
  const here = snrFromMargin(link(PLACES.cliff, PLACES.forest).marginDb) - FAR * TREES_DB_PER_M;
  check('SF7 at the start is faster than the limit', beyondLimit(7, here) && !beyondLimit(8, here), `${f(bitrate(7), 0)} vs C = ${f(limitBps(here), 0)} bps`);
  for (const sf of [7, 8, 9]) {
    // 剛好越過極限的地方，這種收音機一句也聽不對
    const edge = 10 * Math.log10(2 ** (bitrate(sf) / 250_000) - 1);
    check(`SF${sf} past the limit never reads a sentence`, right(sf, edge) === 0, `SNR ${f(edge, 1)} dB: ${right(sf, edge)}/12`);
  }
}

// ─────────────────────────────── mesh
{
  // Semtech 的空中時間公式：SF11、250 kHz、前導 16、4/5
  check('LongFast 16 bytes on air', Math.abs(airtimeMs(16) - 354.3) < 0.5, `${f(airtimeMs(16), 1)} ms`);
  check('「我在這裡，我沒事」 on air', Math.abs(airtimeMs(MESSAGE_BYTES) - 559.1) < 0.5, `${f(airtimeMs(MESSAGE_BYTES), 1)} ms`);

  // 沒有山的空地：30 個人隨便站
  const RUNS = 40;
  const fields = Array.from({ length: RUNS }, (_, r) => openField(30, 26, 1 + r * 31));
  const result = compareModes((r) => fields[r], RUNS);
  const by = (m: string) => result.find((r) => r.mode === m)!;
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  check('every strategy terminates', result.every((r) => r.transmissions > 0), result.map((r) => r.transmissions.toFixed(1)).join(' / '));
  check('naive flooding transmits the most',
    by('naive').transmissions > by('counter').transmissions * 1.5,
    `naive ${by('naive').transmissions.toFixed(1)} vs counter ${by('counter').transmissions.toFixed(1)}`);
  check('naive flooding collides the most',
    by('naive').collisions > by('meshtastic').collisions * 2,
    `naive ${by('naive').collisions.toFixed(1)} vs meshtastic ${by('meshtastic').collisions.toFixed(1)}`);
  check('…and still delivers to fewer nodes than Meshtastic',
    by('dedupe').deliveryRatio < by('meshtastic').deliveryRatio,
    `dedupe ${pct(by('dedupe').deliveryRatio)} vs meshtastic ${pct(by('meshtastic').deliveryRatio)}`);
  check('SNR-ordered back-off beats plain random back-off',
    by('meshtastic').deliveryRatio > by('counter').deliveryRatio,
    `counter ${pct(by('counter').deliveryRatio)} vs meshtastic ${pct(by('meshtastic').deliveryRatio)}`);
  check('back-off + cancel cuts airtime versus dedupe alone',
    by('counter').airtimeMs < by('dedupe').airtimeMs * 0.7,
    `dedupe ${(by('dedupe').airtimeMs / 1000).toFixed(1)}s vs counter ${(by('counter').airtimeMs / 1000).toFixed(1)}s`);
  const ceiling = fields.reduce((n, t) => n + reachable(t, 3).filter(Boolean).length / t.size, 0) / RUNS;
  check('nobody beats the hop-limit ceiling', result.every((r) => r.deliveryRatio <= ceiling + 1e-9), `ceiling ${pct(ceiling)}`);

  // a higher hop limit must reach further, and cost more airtime
  const at = (hopLimit: number) => compareModes((r) => fields[r], 15, { ...LONGFAST, hopLimit }).find((r) => r.mode === 'meshtastic')!;
  const [h1, h5] = [at(1), at(5)];
  check('raising the hop limit trades airtime for coverage',
    h5.deliveryRatio > h1.deliveryRatio && h5.airtimeMs > h1.airtimeMs,
    `hop 1: ${pct(h1.deliveryRatio)} / ${(h1.airtimeMs / 1000).toFixed(1)}s → hop 5: ${pct(h5.deliveryRatio)} / ${(h5.airtimeMs / 1000).toFixed(1)}s`);

  const twice = [0, 1].map(() => JSON.stringify(simulate(fields[0], { ...LONGFAST, mode: 'meshtastic' }, 555)));
  check('simulation is deterministic for a given seed', twice[0] === twice[1], `${twice[0].length} chars twice`);

  // 真的那座山
  const topo = topologyOf(PEOPLE);
  const goal = PEOPLE.length - 1;
  check('稜線的人喊不到登山口', !hears(topo, 0, goal), 'no direct link');
  const near = PEOPLE.filter((_, i) => i < goal && hears(topo, i, goal)).length;
  check('五個人喊得到登山口', near === 5, `${near}`);
  const pairs = PEOPLE.flatMap((_, a) => PEOPLE.map((_, b) => [a, b])).filter(([a, b]) => {
    const has = new Set([0, ...relay(topo, 0, new Set([0]), 0, 0).fresh]);
    if (!a || !b || a === b || !has.has(a)) return false;
    const second = relay(topo, a, has, 0, 1).fresh;
    return second.includes(b) && relay(topo, b, new Set([...has, ...second]), 0, 2).fresh.includes(goal);
  });
  check('排班轉兩次就到得了', pairs.length >= 5, `${pairs.length} 種排法`);
  const here = compareModes(() => topo, 100);
  const mt = (m: string) => here.find((r) => r.mode === m)!;
  check('山上：搶著喊送不到', mt('dedupe').targetRatio < 0.05 && mt('dedupe').collisions > 50, `${pct(mt('dedupe').targetRatio)}，撞 ${mt('dedupe').collisions.toFixed(0)} 人次`);
  check('山上：只閉嘴，大約一半', mt('counter').targetRatio > 0.3 && mt('counter').targetRatio < 0.7, pct(mt('counter').targetRatio));
  check('山上：兩條規矩都訂', mt('meshtastic').targetRatio > 0.9 && mt('meshtastic').transmissions < 5, `${pct(mt('meshtastic').targetRatio)}，講 ${mt('meshtastic').transmissions.toFixed(1)} 次`);
}

// ─────────────────────────────── draw paths
console.log('\n— draw paths —');
let bad = 0;
const ok = (l: string, fn: () => void) => {
  try { fn(); console.log(`  ok   ${l}`); } catch (e) { bad++; console.log(` FAIL  ${l}: ${(e as Error).message}`); }
};

const paint = () => (document.createElement('canvas') as HTMLCanvasElement).getContext('2d')!;
/** 正常、手機、快被壓扁的畫布 */
const SIZES: [number, number][] = [[1280, 673], [390, 540], [12, 8]];
ok('登山記帳本的方格紙和收費站', () => {
  for (const [w, h] of SIZES) {
    const v = frame([PLACES.you, PLACES.trailhead], w, h);
    const ctx = paint();
    drawGridPaper(ctx, v);
    drawTape(ctx, v, PLACES.you, PLACES.trailhead, 1);
    const rings = TOLLS_KM.map((km, k) => ({ km, paid: k % 2 ? k * 0.1 : null, angle: 1 }));
    for (const reach of [1.55, 900]) {
      const labels = arrange({ view: v, from: PLACES.you, to: PLACES.trailhead, toward: 1, rings, reach, edgeText: edgeText(reach), pointer: ['登山口', '6.4 公里'], taken: [], people: [], width: measurer(ctx) });
      drawTolls(ctx, v, { from: PLACES.you, rings, reach, labels, people: [] });
    }
  }
});
ok('山的剖面：推到底、拔到頂、三座 101', () => {
  const hut = cutTo(PLACES.hut);
  const gate = cutTo(PLACES.trailhead);
  const peak = { d: hump(hut).d, u: 27 };
  for (const [width, height] of SIZES) {
    const base = { width, height, time: 1, share: 0.25, paper: paperBox(width, height), traces: ['LoRa', '433 MHz'].map((name) => ({ name, short: name, points: [[-20, 1], [10, 0.05]] as [number, number][] })), names: ['a', 'b'] as [string, string] };
    for (const { mhz } of BANDS) {
      const setup = { ...POLES, mhz, peak };
      drawScene(paint(), { ...base, cam: wide(hut, width, height), cut: hut, setup, reading: measureCut(hut, setup), pen: 27, mark: 10 });
    }
    drawScene(paint(), { ...base, cam: close(width, height), cut: hut, setup: HANDS, reading: measureCut(hut, HANDS), pen: 1.5, grown: 0.4 });
    const high = { ...HANDS, fromM: 1595 };
    drawScene(paint(), { ...base, cam: tall(gate, width, height), cut: gate, setup: high, reading: measureCut(gate, high), pen: 1595, towers: [0, 0, 300] });
  }
});

// ─────────────────────────────── 同一座山：六課共用的地形與鏈路（細節在 src/lib/rf/map/*.test.ts）
console.log('\n— the mountain —');
{
  const m = (a: PlaceId, b: PlaceId) => link(PLACES[a], PLACES[b]).marginDb;
  const relay: PlaceId[] = ['you', 'hut', 'cliff', 'forest', 'trailhead'];
  check('稜線直接到登山口：不通', m('you', 'trailhead') < 0, `${f(m('you', 'trailhead'), 1)} dB`);
  for (let i = 1; i < relay.length; i++) {
    check(`接力第 ${i} 棒 ${PLACES[relay[i - 1]].name} → ${PLACES[relay[i]].name}：通`, m(relay[i - 1], relay[i]) > 0, `${f(m(relay[i - 1], relay[i]), 1)} dB`);
  }
  for (let i = 2; i < relay.length; i++) {
    check(`跳過 ${PLACES[relay[i - 1]].name}：不通`, m(relay[i - 2], relay[i]) < 0, `${f(m(relay[i - 2], relay[i]), 1)} dB`);
  }
  // P.526 Bullington：等效刀鋒 J(ν) 加上 (1 − e^(−J/6))·(10 + 0.02d)
  const j = knifeEdgeLossDb(1);
  check('Bullington = 刀鋒 + 地形補正', Math.abs(terrainLossDb(1, 10) - (j + (1 - Math.exp(-j / 6)) * 10.2)) < 1e-9, `${f(terrainLossDb(1, 10), 2)} dB`);
  check('4/3 地球隆起，10 km 中點 1.47 m', Math.abs(earthBulgeM(5, 5) - 1.4715) < 1e-3, `${f(earthBulgeM(5, 5), 3)} m`);
}

console.log('');
if (failures === 0 && bad === 0) {
  console.log('ALL CHECKS PASSED (rf)');
  process.exit(0);
}
console.log(`${failures} numeric check(s) failed, ${bad} draw path(s) threw`);
process.exit(1);
