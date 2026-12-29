/**
 * 第五幕：擦。低頭看自己的腳，用手把地板擦成玻璃。畫面是一顆魚眼：正中間是腳底正下方，圓的邊是地平線，圓外面是天上。
 * 晚上擦到太陽，光從腳底衝上來；白天擦，底下是半夜。擦完可以拖著太陽走一整天。
 * 太陽、月亮、城市都在它們真正的方向；手機有感測器的，可以拿著往下照（window.ts）。
 */
import { sound, type Voice } from '@/lib/kit';
import { askMotion } from '@/lib/kit/motion';
import { clamp, way, type Spot, type Vec } from './core';
import { clamp01, INK, isWide, label, mix, moonDisc, person, rad, skyTone, smooth, stars, YELLOW, type XY } from './figure';
import { CITIES, clock, moonFrom, moonPhase, part, RISE, sunAt, sunFrom, type Look } from './sky';
import type { Act, Btn, Stage } from './stage';
import { drawWindow, facing, watchPose, type Pose } from './window';
import { landAt, vecOf, walk } from './world';

const N = 280, M = 56, MIN = 60000;
/** 天空（房間）的顏色，看太陽多高 */
const skyColor = (alt: number) => `rgb(${skyTone(alt).map(Math.round).join()})`;

export function createFloor(st: Stage): Act {
  const { fit, calm } = st, ctx = fit.ctx;
  const under = document.createElement('canvas'); under.width = under.height = N;
  const wood = document.createElement('canvas');
  let builtFor = '', exits: Float32Array | null = null, ground: Float32Array, img: ImageData, drawnAt = NaN;
  /** 手機當窗戶：沒開是 null */
  let pose: Pose | null = null, stopPose: (() => void) | null = null, canPhone = st.touch && 'DeviceOrientationEvent' in window, basked = 0;
  let hinted = false, phase: 'wipe' | 'glass' = 'wipe', at = 0, t = 0, time = 0, fade = 0, found = false, startNight = true, rag: XY | null = null, last: XY | null = null, squeak: Voice | null = null;
  const mask = new Uint8Array(M * M); let wiped = 0, strokes: { x: number; y: number; go: boolean }[] = [], glow = 0, drag = false, moved = 0, lowest = -90, said = '', crossed = new Set<string>(), sun: Look = { heading: 0, alt: 0 }, cities: { spot: (typeof CITIES)[number]; heading: number; dip: number }[] = [];

  function build() {
    if (builtFor === st.home.name) return;
    builtFor = st.home.name; exits = new Float32Array(N * N * 3); ground = new Float32Array(N * N); drawnAt = NaN;
    img = under.getContext('2d')!.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N) * 2 - 1, y = ((j + 0.5) / N) * 2 - 1, r = Math.hypot(x, y), k = j * N + i;
      if (r > 1.02) { ground[k] = -1; continue; }
      const p = walk(st.home, (Math.atan2(x, -y) * 180) / Math.PI, 180 * Math.max(0, 1 - r)), v = vecOf(p.lat, p.lon);
      exits.set(v, k * 3); ground[k] = smooth(landAt(p.lat, p.lon), 0.4, 0.6);
    }
    cities = CITIES.map((spot) => { const w = way(st.home, spot); return { spot, heading: w.heading, dip: w.dip }; });
  }
  /** 地球內側：陸地和海，太陽照得到的那半亮 */
  function paint() {
    if (Math.abs(at - drawnAt) < 4 * MIN) return;
    drawnAt = at; const s: Vec = sunAt(at), d = img.data, e = exits!;
    for (let k = 0; k < N * N; k++) {
      const land = ground[k]; if (land < 0) continue;
      const lit = clamp01((e[k * 3] * s[0] + e[k * 3 + 1] * s[1] + e[k * 3 + 2] * s[2] + 0.1) / 0.24), i = k * 4;
      const r0 = 14 + 16 * land, g0 = 28 + 38 * land, b0 = 66 + 6 * land;
      d[i] = r0 + (46 + 104 * land - r0) * lit; d[i + 1] = g0 + (142 + 66 * land - g0) * lit; d[i + 2] = b0 + (200 - 102 * land - b0) * lit; d[i + 3] = 255;
    }
    under.getContext('2d')!.putImageData(img, 0, 0);
  }

  function frame() {
    const W = fit.width, H = fit.height, r = st.room(), wide = isWide(), low = wide ? 34 : Math.max(r.bottom, 200);
    // 中午的太陽在圓的下面，要留 1.42 個半徑
    const tall = H - r.top - low - 24, R = Math.min(W * (wide ? 0.24 : 0.41), tall / 2.42);
    return { W, H, R, cx: wide ? W * 0.31 : W / 2, cy: r.top + 24 + R + (tall - R * 2.42) / 2, wide };
  }
  type F = ReturnType<typeof frame>;
  /** 天上地下的方向 → 畫面。地板下面照角度等比例；天上壓扁一點，才看得到 */
  const where = (f: F, heading: number, alt: number): XY => { const r = f.R * (alt < 0 ? 1 + alt / 90 : 1.07 + 0.3 * Math.sin(rad(alt))), a = rad(heading); return { x: f.cx + Math.sin(a) * r, y: f.cy - Math.cos(a) * r }; };

  function look() { sun = sunFrom(st.home, at); }
  const dress = () => st.look({ side: !pose, night: sun.alt < -3 || !!pose, pale: sun.alt >= -3 && !pose });
  function enter() {
    build(); at = st.now(); look();
    phase = 'wipe'; t = fade = glow = moved = 0; found = drag = hinted = false; said = ''; rag = last = null; mask.fill(0); wiped = 0; strokes = []; crossed = new Set();
    startNight = sun.alt < RISE; drawnAt = NaN; planks();
    const c = clock(at);
    dress();
    if (startNight) { st.title('太陽在哪邊？'); st.words({ say: `現在${part(c.hour)} ${c.text}，天上沒有太陽。`, fact: '用手把地板擦開，找找看。' }); }
    else { st.title('地板下面呢？'); st.words({ say: `現在${part(c.hour)} ${c.text}，太陽在那邊。`, fact: '用手把地板擦開，看看下面是幾點。' }); }
    lowest = Math.min(...Array.from({ length: 144 }, (_, i) => sunFrom(st.home, at + i * 10 * MIN).alt));
  }

  // ── 擦 ──
  const BRUSH = 0.2;
  function wipe(p: XY, start: boolean) {
    const f = frame(), x = (p.x - f.cx) / f.R, y = (p.y - f.cy) / f.R;
    strokes.push({ x, y, go: !start }); rag = p;
    const n = start ? 1 : 5, a = strokes[strokes.length - 2] ?? { x, y };
    for (let q = 1; q <= n; q++) {
      const X = start ? x : mix(a.x, x, q / n), Y = start ? y : mix(a.y, y, q / n);
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
        const u = ((i + 0.5) / M) * 2 - 1, v = ((j + 0.5) / M) * 2 - 1;
        if (!mask[j * M + i] && u * u + v * v < 1 && (u - X) ** 2 + (v - Y) ** 2 < BRUSH * BRUSH * 0.8) { mask[j * M + i] = 1; wiped++; }
      }
    }
    if (last) { const v = Math.hypot(p.x - last.x, p.y - last.y); squeak?.volume(Math.min(0.16, v * 0.006), 0.05); squeak?.glide(700 + v * 45 + Math.sin(time * 30) * 120, 0.05); }
    last = p;
  }
  const share = () => wiped / (M * M * 0.785);
  /** 太陽那一塊擦開了多少 */
  function open(): number {
    if (sun.alt > 0) return 0;
    const f = { cx: 0, cy: 0, R: 1 } as F, p = where(f, sun.heading, Math.min(sun.alt, -4)); let n = 0, sum = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const c = Math.floor(((p.x + 1) / 2) * M) + i, r = Math.floor(((p.y + 1) / 2) * M) + j; if (Math.hypot(((c + 0.5) / M) * 2 - 1, ((r + 0.5) / M) * 2 - 1) < 0.98) { n++; sum += mask[r * M + c]; } }
    return n ? sum / n : 0;
  }
  function planks() {
    const f = frame(), S = Math.max(2, Math.ceil(f.R * 2 * 1.5)); wood.width = wood.height = S;
    const g = wood.getContext('2d')!, c = S / 2;
    g.beginPath(); g.arc(c, c, c, 0, 7); g.fillStyle = '#d8975a'; g.fill(); g.save(); g.clip();
    // 眼睛離地 1.6 公尺，直的木板在魚眼裡會彎
    const at_ = (x: number, y: number) => { const d = Math.hypot(x, y) || 1e-6, r = Math.atan(d / 1.6) / (Math.PI / 2); return [c + (x / d) * r * c, c + (y / d) * r * c] as const; };
    for (let k = -26; k <= 26; k++) {
      const x = k * 0.3; g.beginPath(); for (let i = -50; i <= 50; i++) { const y = Math.sign(i) * (i / 50) ** 2 * 14, p = at_(x, y); if (i > -50) g.lineTo(...p); else g.moveTo(...p); }
      g.strokeStyle = '#a7643a'; g.lineWidth = Math.max(1, S * 0.006 * (1 - Math.abs(k) / 34)); g.stroke();
      for (let q = -3; q <= 3; q++) { const y = q * 1.7 + ((k * 7) % 5) * 0.33, a = at_(x, y), b = at_(x + 0.3, y); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
    }
    const shade = g.createRadialGradient(c, c, c * 0.5, c, c, c); shade.addColorStop(0, '#5a2a1a00'); shade.addColorStop(1, '#5a2a1a99'); g.fillStyle = shade; g.fillRect(0, 0, S, S);
    g.restore(); g.globalCompositeOperation = 'source-over';
  }

  // ── 說話 ──
  const hm = (city: (typeof CITIES)[number]) => { const c = clock(at, city.zone); return `${city.name}${part(c.hour)} ${c.text}`; };
  const cityAlt = (city: Spot) => sunFrom(city, at).alt;
  /** 話裡講到哪個城市，圖上就一定要標它 */
  const tellOf = (city: (typeof CITIES)[number]) => { said = city.name; return hm(city); };
  /** 找一個現在天亮（或天黑）的城市來講。紐約優先；太靠近腳底的會被鞋子蓋住，太靠邊的看不清楚 */
  function pickCity(good: (alt: number) => boolean) { if (good(cityAlt(CITIES[0]))) return CITIES[0]; return cities.filter((x) => good(cityAlt(x.spot)) && x.dip > 12 && x.dip < 72).sort((p, q) => Math.abs(p.dip - 50) - Math.abs(q.dip - 50))[0]?.spot; }
  function glass() {
    phase = 'glass'; t = 0; shownActs = '-'; last = rag = null; squeak?.stop(0.2); squeak = null;
    const deep = Math.round(-sun.alt);
    if (startNight) {
      const bright = pickCity((alt) => alt > 4) ?? pickCity((alt) => alt > RISE);
      st.words({ big: `往下 ${deep} 度`, say: '太陽在地板下面，照著另一邊的人。', fact: `${bright ? `${tellOf(bright)}，${cityAlt(bright) > 10 ? '大白天' : '天是亮的'}。` : ''}拖著太陽走走看。`, acts: phoneActs() });
    } else {
      const dark = pickCity((alt) => alt < -6);
      st.words({ big: '底下是晚上', say: dark ? `${tellOf(dark)}。` : '', fact: '太陽下山是下到哪裡去？拖著它走走看。', acts: phoneActs() });
    }
  }
  // ── 手機當窗戶 ──
  type Asks = { requestPermission?: () => Promise<string> };
  async function openWindow() {
    // iPhone 的兩個詢問要在同一次點擊裡一起送出去
    const ask = (globalThis.DeviceOrientationEvent as unknown as Asks).requestPermission?.().catch(() => 'denied');
    const [motion, turned] = await Promise.all([askMotion(), ask]);
    if (phase !== 'glass') return;
    if (motion !== 'ok' || turned === 'denied') { canPhone = false; st.words({ say: motion === 'denied' ? '沒拿到動作權限。沒關係，用拖的。' : '這支讀不到動作。沒關係，用拖的。', acts: [] }); return; }
    st.phone = true; at = st.now(); look(); basked = 0;
    stopPose = watchPose((p) => { pose = p; });
    st.words({ say: '拿平，往地板照。', fact: '手機背面朝哪，就看到哪。', acts: [{ id: 'shut', text: '放下手機', ghost: true, run: () => { shutWindow(); shownActs = '-'; say(); } }] });
  }
  function shutWindow() { stopPose?.(); stopPose = null; pose = null; }
  const phoneActs = (): Btn[] => (canPhone ? [{ id: 'window', text: '拿手機照地板', ghost: true, run: () => void openWindow() }] : []);
  const B = {
    now: (): Btn => ({ id: 'now', text: '回到現在', ghost: true, run: () => { at = st.now(); look(); drawnAt = NaN; say(); } }),
    more: (): Btn => ({ id: 'more', text: '還想知道', ghost: true, run: () => document.querySelector('#more')?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }) }),
  };
  let shownActs = '';
  function say() {
    const c = clock(at), a = Math.round(Math.abs(sun.alt)); said = '';
    let line = sun.alt > RISE ? `太陽在頭上 ${a} 度。` : `太陽在腳底下 ${a} 度。`, fact = '';
    if (Math.abs(sun.alt) < 5) { const up = sunFrom(st.home, at + 5 * MIN).alt > sun.alt; line = up ? '天亮：從地板底下鑽出來。' : '下山：鑽到地板底下去。'; fact = '圓圈的邊，就是地平線。'; }
    else if (sun.alt < lowest + 1.2) fact = a > 84 ? '今天最低就到這，幾乎是正下方。' : '今天最低就到這。';
    else if (sun.alt < 0) { const bright = pickCity((alt) => alt > 6); if (bright) fact = `${tellOf(bright)}，天是亮的。`; }
    else { const dark = pickCity((alt) => alt < -6); if (dark) fact = `${tellOf(dark)}，天是黑的。`; }
    const done = crossed.size > 1;
    if (done) { fact = '今晚睡前，指指看太陽在哪。'; said = ''; }
    const acts = done ? [st.shareButton(() => { const s = sunFrom(st.home, st.now()), k = clock(st.now()); return s.alt < 0 ? `${st.home.name}現在 ${k.text}，太陽在我腳底下 ${Math.round(-s.alt)} 度。那紐約在哪邊？換你指。` : `${st.home.name}現在 ${k.text}，我腳底下是晚上。紐約在哪邊？換你指。`; }), B.more()] : moved > 0 ? [B.now(), ...phoneActs()] : phoneActs();
    const key = acts.map((x) => x.id).join();
    if (key !== shownActs) { shownActs = key; if (acts[0]) acts[0].ghost = !done; st.words({ big: c.text, say: line, fact, acts }); } else st.tell({ big: c.text, say: line, fact });
  }

  /** 太陽一整天走的是一圈。看手指在這一圈的哪個方向，就是幾點；只在前後幾小時裡找，才不會跳到另一邊 */
  function pull(p: XY) {
    const f = frame(); let hx = 0, hy = 0, best = at, near = 1e9;
    for (let m = 0; m < 1440; m += 60) { const s = sunFrom(st.home, at + m * MIN), q = where(f, s.heading, s.alt); hx += q.x / 24; hy += q.y / 24; }
    const a = Math.atan2(p.y - hy, p.x - hx);
    for (let m = -200; m <= 200; m += 4) {
      const s = sunFrom(st.home, at + m * MIN), q = where(f, s.heading, s.alt), d = Math.abs(((Math.atan2(q.y - hy, q.x - hx) - a + Math.PI * 5) % (Math.PI * 2)) - Math.PI);
      const cost = d * f.R * 0.6 + Math.hypot(q.x - p.x, q.y - p.y) * 0.4 + Math.abs(m) * 0.01;
      if (cost < near) { near = cost; best = at + m * MIN; }
    }
    const before = sun.alt, step = clamp(best - at, -14 * MIN, 14 * MIN);
    if (!step) return;
    moved += Math.abs(step); at += step; look();
    if (before > RISE !== sun.alt > RISE) {
      crossed.add(step > 0 === sun.alt > RISE ? 'up' : 'down');
      sound.tone({ freq: sun.alt > RISE ? 330 : 440, to: sun.alt > RISE ? 660 : 165, release: 0.5, gain: 0.25 }); navigator.vibrate?.(30);
    }
    say();
  }

  function update(dt: number) {
    t += dt; time += dt;
    if (phase === 'wipe') {
      const o = startNight ? open() : 0;
      glow += (o - glow) * Math.min(1, dt * 6);
      if (startNight && o > 0.55 && !found) {
        found = true; t = 0; navigator.vibrate?.([40, 40, 160]);
        sound.chord(['C3', 'G3', 'C4', 'E4', 'G4', 'C5', 'E5'], { strum: 0.05, release: 2.4 }); sound.noise({ attack: 0.3, hold: 0.2, release: 1.4, gain: 0.14, filter: { type: 'bandpass', freq: 500, to: 4000, q: 0.6 } });
        st.words({ big: '好亮', say: '找到了。太陽從腳底照上來。' });
      }
      if (found ? t > 2.2 : !startNight ? share() > 0.3 : share() > 0.93) glass();
      if (startNight && !found && share() > 0.3 && !hinted) { hinted = true; st.tell({ say: '往亮的那邊擦。' }); }
    } else { fade = Math.min(1, fade + dt * (calm ? 9 : 1.1)); glow += ((sun.alt < 0 ? 1 : 0) - glow) * Math.min(1, dt * 5); }
    if (drag && rag) pull(rag);
    squeak?.volume(0, 0.2);
    dress();
    if (pose && phase === 'glass') { const f = facing(pose, sun.heading, sun.alt); if (f > 0.5 && !basked) { basked = 1; navigator.vibrate?.([40, 40, 120]); sound.chord(['C4', 'G4', 'C5', 'E5'], { strum: 0.05, release: 1.6 }); st.tell({ big: `${sun.alt < 0 ? '往下' : '往上'} ${Math.round(Math.abs(sun.alt))} 度`, say: '太陽就在你手機後面。' }); } else if (f < 0.05) basked = 0; }
  }

  // ── 畫 ──
  function shoes(f: F, lit: number) {
    const s = f.R * 0.3; ctx.save(); ctx.translate(f.cx, f.cy + s * 0.12); ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.5, s * 0.06); ctx.strokeStyle = INK;
    for (const k of [-1, 1]) {
      ctx.save(); ctx.translate(k * s * 0.42, 0); ctx.rotate(k * 0.12);
      ctx.beginPath(); ctx.roundRect(-s * 0.2, -s * 0.62, s * 0.4, s * 1.12, s * 0.2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(-s * 0.17, -s * 0.02, s * 0.34, s * 0.5, s * 0.16); ctx.fillStyle = '#3bb8a5'; ctx.fill(); ctx.stroke();
      for (const y of [-0.3, -0.18]) { ctx.beginPath(); ctx.moveTo(-s * 0.1, y * s); ctx.lineTo(s * 0.1, y * s); ctx.stroke(); }
      if (lit > 0) { ctx.globalAlpha = lit * 0.9; ctx.beginPath(); ctx.roundRect(-s * 0.2, -s * 0.62, s * 0.4, s * 1.12, s * 0.2); ctx.strokeStyle = '#ffe9a0'; ctx.stroke(); ctx.globalAlpha = 1; ctx.strokeStyle = INK; }
      ctx.restore();
    }
    ctx.restore();
  }
  /** 趴在地板上的貓。底下亮了牠會抬頭 */
  function cat(f: F, lit: number) {
    const s = f.R * 0.2, x = f.cx - f.R * 0.56, y = f.cy + f.R * 0.42, tail = Math.sin(time * 1.6) * 0.3;
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5); ctx.lineJoin = ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2.5, s * 0.09);
    ctx.save(); ctx.beginPath(); ctx.moveTo(-s * 0.8, 0); ctx.quadraticCurveTo(-s * 1.4, tail * s, -s * 1.2, s * (0.7 + tail)); ctx.lineWidth = s * 0.34; ctx.stroke(); ctx.strokeStyle = '#ff9a4d'; ctx.lineWidth = s * 0.18; ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.95, s * 0.6, 0, 0, 7); ctx.fillStyle = '#ff9a4d'; ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#d9682a'; for (const k of [-0.4, -0.1, 0.2]) { ctx.beginPath(); ctx.moveTo(s * k, -s * 0.42); ctx.lineTo(s * k, -s * 0.12); ctx.stroke(); } ctx.strokeStyle = INK;
    ctx.translate(s * 0.85, -s * 0.1); if (lit > 0.5) ctx.rotate(Math.sin(time * 2) * 0.12);
    ctx.fillStyle = '#ff9a4d'; for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-s * 0.16, k * s * 0.42); ctx.lineTo(s * 0.02, k * s * 0.72); ctx.lineTo(s * 0.26, k * s * 0.36); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(0, 0, s * 0.46, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK; for (const k of [-1, 1]) { ctx.beginPath(); if (lit > 0.5) ctx.arc(s * 0.16, k * s * 0.18, s * 0.09, 0, 7); else ctx.rect(s * 0.1, k * s * 0.18 - s * 0.1, s * 0.05, s * 0.2); ctx.fill(); }
    ctx.restore();
  }
  function rays(p: XY, reach: number, power: number, big: number) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, reach); g.addColorStop(0, `rgba(255,236,170,${0.95 * power})`); g.addColorStop(0.18, `rgba(255,190,80,${0.55 * power})`); g.addColorStop(0.6, `rgba(255,130,60,${0.16 * power})`); g.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = g; ctx.fillRect(-reach, -reach, reach * 2, reach * 2);
    ctx.rotate(time * 0.12); ctx.fillStyle = `rgba(255,226,140,${0.13 * power})`;
    for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(reach, -reach * 0.09); ctx.lineTo(reach, reach * 0.09); ctx.fill(); }
    ctx.restore();
    ctx.beginPath(); ctx.arc(p.x, p.y, big, 0, 7); ctx.fillStyle = '#fff3b8'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#ffb13d'; ctx.stroke();
  }
  function moon(p: XY, r: number) {
    moonDisc(ctx, p, r, moonPhase(at));
  }

  function draw() {
    if (pose) {
      paint(); const m = moonFrom(st.home, at);
      return drawWindow(ctx, fit.width, fit.height, pose, { sun, moon: m, under: img, sky: skyColor(sun.alt), top: st.room().top, bottom: fit.height - st.room().bottom, drawMoon: moon, drawSun: (p) => rays(p, fit.width * 0.9, 0.9, 34),
        marks: cities.map((c, i) => ({ text: signsNow()[i], heading: c.heading, alt: -c.dip, bright: cityAlt(c.spot) > RISE })) });
    }
    const f = frame(), { W, H, R, cx, cy } = f, s = where(f, sun.heading, sun.alt), below = sun.alt < 0, night = smooth(sun.alt, 2, -8);
    if (Math.abs(wood.width - Math.ceil(R * 3)) > 4) planks();
    fit.clear(skyColor(sun.alt)); if (night > 0) stars(ctx, W, H, night);
    // 圓的外面：太陽從腳底照上來的時候，房間跟著亮
    if (glow > 0.01) { const g = ctx.createRadialGradient(cx, cy, R, cx, cy, R * 2.4); g.addColorStop(0, `rgba(255,170,80,${0.5 * glow * night})`); g.addColorStop(1, 'rgba(255,140,60,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    paint();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
    ctx.imageSmoothingEnabled = true; ctx.drawImage(under, cx - R, cy - R, R * 2, R * 2);
    if (phase === 'glass') path(f, true);
    const m = moonFrom(st.home, at), mp = where(f, m.heading, m.alt);
    if (m.alt < 0) moon(mp, R * 0.06);
    if (below) rays(s, R * 1.9, phase === 'wipe' ? 0.75 : 0.62, R * 0.085);
    ctx.restore();
    if (phase === 'wipe' || fade < 1) floorLayer(f);
    if (glow > 0.02 && below && phase === 'wipe') { ctx.globalAlpha = glow; rays(s, R * (0.9 + 0.9 * glow), 0.55 * glow, R * 0.09); ctx.globalAlpha = 1; }
    // 玻璃的邊
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = night > 0.5 ? '#fff6' : '#fff9'; ctx.stroke();
    if (phase === 'glass') path(f, false);
    for (const [i, n] of ['北', '東', '南', '西'].entries()) { const a = (i * Math.PI) / 2; if (!below && Math.hypot(cx + Math.sin(a) * (R + 16) - s.x, cy - Math.cos(a) * (R + 16) - s.y) < R * 0.13 + 20) continue; label(ctx, n, cx + Math.sin(a) * (R + 16), cy - Math.cos(a) * (R + 16), { size: 15, align: 'center' }); }
    cat(f, glow); shoes(f, below ? glow : 0);
    if (phase === 'glass' && fade > 0.5) names(f, mp, m.alt, s);
    if (m.alt >= 0) { moon(mp, R * 0.07); if (phase === 'glass') label(ctx, '月亮', mp.x, mp.y + R * 0.07 + 11, { size: 13, align: 'center', wide: W }); }
    if (!below) { ctx.beginPath(); ctx.arc(s.x, s.y, R * 0.13, 0, 7); ctx.fillStyle = '#ff7a4d'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); }
    if (phase === 'glass' && fade >= 1) { const k = (time * 0.8) % 1; ctx.beginPath(); ctx.arc(s.x, s.y, R * (0.13 + (drag ? 0.05 : 0.14 * k)), 0, 7); ctx.globalAlpha = drag ? 0.9 : 1 - k; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); ctx.globalAlpha = 1; }
    if (phase === 'wipe') cloth(f); else pointer(f);
  }
  /** 角落裡的他：一路指著太陽，手會跟著指進地板 */
  function pointer(f: F) {
    const u = f.wide ? 104 : 66, x = f.wide ? f.cx + f.R * 1.32 : f.W - 62, y = f.wide ? Math.min(f.H - 60, f.cy + f.R * 0.98) : f.cy - f.R * 1.02, r = u * 0.78;
    ctx.globalAlpha = fade; ctx.beginPath(); ctx.rect(x - r, y, r * 2, u * 0.42); ctx.fillStyle = '#ad2f1c'; ctx.fill(); ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
    person(ctx, x - u * 0.12, y, u, { arm: -sun.alt, time, mouth: sun.alt < 0 ? 'o' : 'smile' }); ctx.globalAlpha = 1;
  }
  /** 太陽今天走的那一圈 */
  let track: { at: number; list: Look[] } = { at: NaN, list: [] };
  function path(f: F, below: boolean) {
    const base = at - (at % (60 * MIN)); if (track.at !== base) track = { at: base, list: Array.from({ length: 72 }, (_, i) => sunFrom(st.home, base + (i - 36) * 20 * MIN)) };
    ctx.fillStyle = below ? '#ffe9a0' : '#fff'; ctx.globalAlpha = 0.8 * fade;
    for (const s of track.list) { if (s.alt < 0 !== below) continue; const p = where(f, s.heading, s.alt); ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  let layer: HTMLCanvasElement | null = null;
  function floorLayer(f: F) {
    layer ??= document.createElement('canvas'); const q = Math.min(2, devicePixelRatio || 1), S = Math.ceil(f.R * 2 * q);
    if (layer.width !== S) layer.width = layer.height = S;
    const g = layer.getContext('2d')!, k = S / 2; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, S, S); g.drawImage(wood, 0, 0, S, S);
    const dark = smooth(sun.alt, 2, -8) * 0.62 * (1 - glow * 0.7); if (dark > 0) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(16,18,52,${dark})`; g.fillRect(0, 0, S, S); }
    g.globalCompositeOperation = 'destination-out'; g.lineCap = g.lineJoin = 'round';
    // 邊邊留一點霧，看起來才像擦的
    for (const [w, a] of [[2.3, 0.35], [1.9, 0.5], [1.5, 1]]) {
      g.lineWidth = BRUSH * k * w; g.strokeStyle = `rgba(0,0,0,${a})`; g.beginPath();
      for (const s of strokes) { const x = k + s.x * k, y = k + s.y * k; if (s.go) g.lineTo(x, y); else { g.moveTo(x, y); g.lineTo(x + 0.1, y); } }
      g.stroke();
    }
    ctx.globalAlpha = 1 - fade; ctx.drawImage(layer, f.cx - f.R, f.cy - f.R, f.R * 2, f.R * 2); ctx.globalAlpha = 1;
  }
  /** 抹布。還沒開始擦的時候自己示範 */
  function cloth(f: F) {
    if (found) return;
    const p = rag ?? { x: f.cx + f.R * (0.42 + Math.sin(time * 3.2) * 0.2), y: f.cy - f.R * (0.42 + Math.cos(time * 6.4) * 0.05) }, s = f.R * 0.2, k = Math.sin(time * 9) * (rag ? 0.05 : 0.08);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-0.3 + k); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-s, -s * 0.6); ctx.quadraticCurveTo(0, -s * 0.85, s, -s * 0.6); ctx.quadraticCurveTo(s * 1.15, 0, s * 0.95, s * 0.65); ctx.quadraticCurveTo(0, s * 0.9, -s * 0.95, s * 0.6); ctx.quadraticCurveTo(-s * 1.15, 0, -s, -s * 0.6); ctx.closePath(); ctx.fillStyle = YELLOW; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-s * 0.7, -s * 0.35); ctx.lineTo(s * 0.7, -s * 0.4); ctx.moveTo(-s * 0.7, s * 0.35); ctx.lineTo(s * 0.68, s * 0.4); ctx.strokeStyle = '#e8452f'; ctx.stroke(); ctx.restore();
  }
  /** 城市的字一分鐘換一次就好 */
  let signs: { at: number; list: string[] } = { at: NaN, list: [] };
  function signsNow() { const m = Math.floor(at / MIN); if (signs.at !== m) signs = { at: m, list: cities.map((c) => `${c.spot.name} ${clock(at, c.spot.zone).text}`) }; return signs.list; }
  function names(f: F, mp: XY, malt: number, s: XY) {
    const taken: number[][] = [[s.x - 24, s.y - 24, s.x + 24, s.y + 24], [f.cx - f.R * 0.28, f.cy - f.R * 0.2, f.cx + f.R * 0.28, f.cy + f.R * 0.2]];
    const put = (text: string, p: XY, color: string, must = false) => {
      ctx.font = `800 13px sans-serif`; const w = ctx.measureText(text).width, box = [p.x - w / 2 - 3, p.y - 6, p.x + w / 2 + 3, p.y + 24];
      if (!must && (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]) || box[0] < 4 || box[2] > f.W - 4)) return;
      taken.push(box); ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, 7); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke(); label(ctx, text, p.x, p.y + 14, { size: 13, align: 'center' });
    };
    if (malt < 0) { taken.push([mp.x - 18, mp.y - 14, mp.x + 18, mp.y + 30]); label(ctx, '月亮', mp.x, mp.y + f.R * 0.06 + 10, { size: 13, align: 'center' }); }
    const list = signsNow(), must = said || '紐約';
    for (const { c, i } of cities.map((c, i) => ({ c, i })).sort((a, b) => +(b.c.spot.name === must) - +(a.c.spot.name === must))) put(list[i], where(f, c.heading, -c.dip), cityAlt(c.spot) > RISE ? '#fff' : YELLOW, c.spot.name === must);
  }

  return {
    enter, update, draw,
    resize() { planks(); },
    leave() { squeak?.stop(0.1); squeak = null; shutWindow(); },
    down(p) {
      if (pose) return;
      rag = p; last = null;
      if (phase === 'wipe') { if (!found) { wipe(p, true); squeak = sound.noise({ hold: Infinity, attack: 0.02, gain: 0.001, filter: { type: 'bandpass', freq: 900, q: 9 } }); } }
      else if (fade >= 0.6) { drag = true; shownActs = shownActs || '-'; }
    },
    move(p, _e, held) { if (!held) return; if (phase === 'wipe' && !found) wipe(p, !strokes.length || !last); else rag = p; },
    up() { drag = false; last = null; squeak?.stop(0.1); squeak = null; if (phase === 'glass') rag = null; },
    key(k) {
      if (phase === 'wipe' && (k === 'Enter' || k === ' ')) { if (startNight) { const f = frame(), p = where(f, sun.heading, sun.alt); wipe({ x: f.cx, y: f.cy - f.R * 0.5 }, true); wipe(p, false); } else { for (let a = 0; a < 7; a += 0.5) wipe({ x: frame().cx + Math.sin(a) * frame().R * (0.62 - a * 0.08), y: frame().cy - Math.cos(a) * frame().R * (0.62 - a * 0.08) }, a === 0); glass(); } return true; }
      if (phase === 'glass' && (k === 'ArrowLeft' || k === 'ArrowRight')) { const was = sun.alt > RISE, d = k === 'ArrowLeft' ? -20 : 20; at += d * MIN; moved += 20 * MIN; look(); if (was !== sun.alt > RISE) crossed.add(d > 0 === sun.alt > RISE ? 'up' : 'down'); say(); return true; }
      return false;
    },
    get phase() { return phase; }, get pose() { return pose; }, get sun() { return sun; }, get frame() { return frame(); }, sunAtScreen: () => where(frame(), sun.heading, sun.alt), get wiped() { return share(); }, get at() { return at; }, set at(v: number) { at = v; look(); drawnAt = NaN; moved = 1; say(); },
  } as Act;
}
