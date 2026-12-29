/**
 * 第三幕：挖。去紐約 42 分鐘，挖一條更快的。放開就挖好、馬上比：平手。手指掃過去，掃到哪挖到哪，大家一起跳。
 * 一樣密的地球：怎麼挖都平手，而且所有人隨時在同一個圓上（圓的頂點是出發的地方），圓脹到最後就是地球。
 * 換成真的地球：先押一條再放手。圓會歪，穿過地心的先到。
 */
import { sound } from '@/lib/kit';
import { clamp, exitKm } from './core';
import { evenRide, HALF, realRide, type Ride } from './fall';
import { head, INK, isWide, label, person, PINK, rad, smooth, stars, YELLOW, type XY } from './figure';
import type { Act, Btn, Stage } from './stage';

/** angle：從右邊水平線往下轉幾度，0～180。大於 90 就是往左挖 */
interface Hole { angle: number; ride: Ride; done: boolean; grown: number; bounce: number; rank: number }
/** 掃過去的時候，每隔幾度一條 */
const FAN = 19;
/** 真的地球從這裡開始有先有後，演慢一點才看得清楚 */
const SLOW = 36.5 * 60;

export function createDig(st: Stage): Act {
  const { fit, scene, calm } = st, ctx = fit.ctx;
  /**
   * dig 拖一條 → run 兩個人比 → tie 平手，等他掃 → sweep 掃 → fill 剩下的自己長出來 → run 一個圈
   * → end → bet 換成真的地球，押一條 → run → end
   */
  let phase: 'dig' | 'run' | 'tie' | 'sweep' | 'fill' | 'bet' | 'end' = 'dig', holes: Hole[] = [], real = false, crowd = false, layers = 0, t = 0, time = 0, wait = 0, shown = '';
  let aim: number | null = null, last = 90, mine: Hole | null = null, bet: Hole | null = null;
  const dipOf = (angle: number) => Math.min(angle, 180 - angle);
  const make = (angle: number, grown = 0): Hole => ({ angle, ride: evenRide, done: false, grown, bounce: 9, rank: 1 });
  const minuteText = (sec: number) => `${Math.floor(Math.round(sec) / 60)} 分 ${String(Math.round(sec) % 60).padStart(2, '0')} 秒`;

  function enter() {
    scene.setGoal(st.home, st.way, '紐約');
    st.title('挖條更快的'); st.look({ side: true, night: true });
    real = crowd = false; layers = 0; phase = 'dig'; t = 0; aim = null; mine = bet = null; shown = '';
    holes = [make(st.way.dip, 1)];
    st.words({ say: '去紐約 42 分鐘。挖一條更快的。', fact: '從他腳下往外拖，放開就挖好。', acts: [] });
  }
  const B = {
    crowd: (): Btn => ({ id: 'crowd', text: '叫大家都來', run: () => { gather(); fill(); } }),
    real: (): Btn => ({ id: 'real', text: '換成真的地球', run: choose }),
    next: (ghost = false): Btn => ({ id: 'next', text: '還是坐飛機', ghost, run: () => st.go('turn') }),
  };

  // ── 挖 ──
  function dug(angle: number) {
    holes.push((mine = make(angle)));
    sound.noise({ release: 0.35, gain: 0.25, filter: { freq: 900, to: 150 } }); sound.thud({ freq: 80 }); navigator.vibrate?.(25);
    drop(0.55);
  }
  /** 開始掃：上一輪的先收掉，留去紐約的和他自己挖的 */
  function gather() {
    crowd = true; real = false; bet = null; phase = 'sweep'; holes = holes.filter((h) => h === holes[0] || h === mine);
    for (const h of holes) { h.done = false; h.ride = evenRide; }
    st.words({ say: '大家都來了。' });
  }
  const slots = Array.from({ length: FAN }, (_, i) => (180 * (i + 0.5)) / FAN);
  /** 這一格還沒有人挖。正中間那條一定要有：穿過地心的只有它 */
  const free = (angle: number) => !holes.some((h) => Math.abs(h.angle - angle) < (angle === 90 ? 0.5 : 5));
  function sprout(angle: number) { holes.push(make(angle)); sound.pluck(220 + angle * 3.4, { gain: 0.22 }); sound.noise({ release: 0.12, gain: 0.12, filter: { freq: 700, to: 200 } }); navigator.vibrate?.(8); }
  function sweep(angle: number) { for (const s of slots) if (s >= Math.min(last, angle) - 4 && s <= Math.max(last, angle) + 4 && free(s)) sprout(s); last = angle; }
  function fill() { phase = 'fill'; t = wait = 0; }

  // ── 換成真的地球，先押 ──
  function choose() {
    real = true; phase = 'bet'; bet = null; aim = null;
    for (const h of holes) { h.done = false; h.bounce = 9; h.ride = realRide(dipOf(h.angle)); }
    for (const h of holes) h.rank = 1 + new Set(holes.filter((o) => o.ride.time < h.ride.time - 2).map((o) => Math.round(o.ride.time / 3))).size;
    sound.tone({ freq: 90, to: 140, type: 'sawtooth', attack: 0.05, hold: 0.3, release: 0.3, gain: 0.16, filter: { freq: 420 } });
    st.words({ say: '真的地球，越裡面越密。', fact: '這次有人會先到。押一條。' });
  }
  function pick(angle: number) {
    const near = holes.reduce((a, b) => (Math.abs(a.angle - angle) <= Math.abs(b.angle - angle) ? a : b));
    if (near !== bet) { bet = near; sound.click({ freq: 420 + near.angle * 2 }); }
  }

  // ── 放手 ──
  function drop(delay = 0.3) { for (const h of holes) { h.done = false; h.bounce = 9; } phase = 'run'; t = 0; wait = delay; shown = ''; st.words({}); }
  /** 兩個人比的那場演快一點，重點在後面那個圈 */
  const pace = () => HALF / (crowd ? 4.8 : 2.5);
  /** 放手之後過了幾秒（地球上的） */
  function clockNow() { const x = Math.max(0, t - wait) * (real ? HALF / 3.6 : pace()); return real && x > SLOW ? SLOW + (x - SLOW) * 0.16 : x; }
  function finish() {
    const best = holes.reduce((a, b) => (a.ride.time <= b.ride.time ? a : b));
    phase = real || crowd ? 'end' : 'tie';
    if (real) st.words({ big: bet!.rank === 1 ? '押中了' : `第 ${bet!.rank} 名`, say: `穿過地心的先到，${minuteText(best.ride.time)}。`, fact: `去紐約 ${minuteText(holes[0].ride.time)}。挖得越深越快。`, acts: [B.next()] });
    else if (crowd) st.words({ big: '通通平手', say: '不管往哪挖，都是 42 分鐘。', fact: '前提是地球裡外一樣密。真的地球不是。', acts: [B.real(), B.next(true)] });
    else st.words({ big: '平手', say: '越遠的，掉得越快。剛剛好抵掉。', fact: '不信？手指掃過去，多挖幾條。', acts: [B.crowd()] });
  }

  function update(dt: number) {
    time += dt; t += dt;
    layers += ((real ? 1 : 0) - layers) * Math.min(1, dt * 5);
    for (const h of holes) { h.grown = calm ? 1 : Math.min(1, h.grown + dt * 3.5); h.bounce += dt; }
    if (phase === 'fill' && t > 0.045) { t = 0; const next = slots.find(free); if (next === undefined) drop(0.5); else sprout(next); }
    if (phase !== 'run') return;
    if (t >= wait && t - dt < wait) { sound.click({ freq: 700 }); sound.sweep(500, 140, 0.4, { gain: 0.16 }); }
    const now = clockNow();
    let hits = 0;
    for (const h of holes) if (!h.done && now >= h.ride.time) { h.done = true; h.bounce = 0; hits++; if (real && h === bet) navigator.vibrate?.(60); }
    if (hits) {
      if (real) sound.pluck(330 + 440 * (holes.filter((h) => h.done).length / holes.length), { gain: 0.3 });
      else { sound.chord(crowd ? ['C3', 'G3', 'C4', 'E4', 'G4', 'C5'] : ['C4', 'E4', 'G4'], { release: 1.6 }); sound.thud({ freq: 90 }); navigator.vibrate?.(70); }
    }
    // 只有會分出先後的那場需要看時間
    const text = real && now > 0 ? `${Math.min(42, Math.floor(now / 60))} 分鐘` : '';
    if (text !== shown) st.tell({ big: (shown = text) });
    if (holes.every((h) => h.done && h.bounce > (crowd ? 0.7 : 0.45))) finish();
  }

  // ── 畫 ──
  function globe() {
    const W = fit.width, H = fit.height, r = st.room(), wide = isWide();
    let R = wide ? Math.min(W * 0.25, (H - r.top - 120) / 2) : Math.min(W * 0.4, (H - r.top - Math.max(r.bottom, 214) - 84) / 2);
    const top = wide ? r.top + 62 : r.top + 66;
    R *= 1 - 0.09 * layers; // 名次要寫在外圈，讓一點位子
    return { R, x: wide ? W * 0.32 : W * 0.46, y: top, cx: wide ? W * 0.32 : W * 0.46, cy: top + R };
  }
  const spot = (g: ReturnType<typeof globe>, angle: number, f: number): XY => { const len = 2 * g.R * Math.sin(rad(angle)) * f; return { x: g.x + Math.cos(rad(angle)) * len, y: g.y + Math.sin(rad(angle)) * len }; };
  function line(a: XY, b: XY, color: string, w: number) { ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(); }

  function draw() {
    const g = globe(), W = fit.width, r = crowd ? Math.max(8, g.R * 0.062) : Math.max(10, g.R * 0.075);
    fit.clear('#17193a'); stars(ctx, W, fit.height, 1);
    scene.planet(g.cx, g.cy, g.R, layers);
    const w = crowd ? r * 0.8 : r * 1.9, running = phase === 'run' && t >= wait, over = phase === 'tie' || phase === 'end', away = running || over;
    for (const h of holes) line(g, spot(g, h.angle, h.grown), INK, w);
    for (const h of holes) line(g, spot(g, h.angle, h.grown), h === holes[0] ? '#6d2a34' : '#4b1524', Math.max(2, w - 5));
    if (bet) { line(g, spot(g, bet.angle, 1), INK, w + 3); line(g, spot(g, bet.angle, 1), PINK, Math.max(3, w - 2)); }
    if (aim !== null && phase === 'dig') { line(g, spot(g, aim, 1), INK, w); line(g, spot(g, aim, 1), YELLOW, Math.max(2, w - 5)); const e = spot(g, aim, 1); label(ctx, `${(Math.round(exitKm(dipOf(aim)) / 100) * 100).toLocaleString('en-US')} 公里外`, e.x + (aim > 90 ? -14 : 14), e.y + (e.y > g.cy ? 22 : -4), { size: 15, align: aim > 90 ? 'right' : 'left', color: YELLOW, wide: W }); }
    // 每個人現在走到哪；手牽手連起來
    const now = away ? clockNow() : 0;
    const at = holes.map((h, i) => ({ h, i, p: spot(g, h.angle, away ? h.ride.where(now) : 0) })).sort((a, b) => a.h.angle - b.h.angle);
    if (away && crowd) {
      const k = smooth(now / HALF, 0.02, 0.2);
      ctx.beginPath(); ctx.moveTo(g.x, g.y); for (const { p } of at) ctx.lineTo(p.x, p.y); ctx.closePath();
      ctx.globalAlpha = 0.16 * k; ctx.fillStyle = '#fff'; ctx.fill(); ctx.globalAlpha = k; ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke(); ctx.globalAlpha = 1;
      // 剛剛那個圓的圈，用來比現在有多歪
      if (real && running) {
        const f = evenRide.where(now), a = smooth(f, 0.12, 0.3) * (1 - smooth(f, 0.93, 0.99));
        ctx.globalAlpha = a; ctx.setLineDash([3, 7]); ctx.beginPath(); ctx.arc(g.cx, g.y + g.R * f, g.R * f, 0, 7); ctx.strokeStyle = '#8fe3ff'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
        label(ctx, '剛剛的圈', g.cx, g.y + 2 * g.R * f - 17, { size: 14, align: 'center', color: '#8fe3ff' }); ctx.globalAlpha = 1;
      }
    }
    if (away) for (const { h, i, p } of at) {
      const first = real && h.done && h.rank === 1, hop = !h.done ? 0 : first && !calm ? Math.abs(Math.sin(h.bounce * 6)) * r * 1.3 : Math.max(0, Math.sin(Math.min(h.bounce / 0.45, 1) * Math.PI)) * r * 2.6;
      const out = Math.atan2(p.y - g.cy, p.x - g.cx), lift = h.done ? r * 0.9 : 0, X = Math.cos(out), Y = Math.sin(out);
      head(ctx, p.x + X * (hop + lift), p.y + Y * (hop + lift), r, i, h.done ? (real && !first ? 'line' : 'smile') : 'wide', h.done ? out + Math.PI / 2 : 0);
      // 名次寫在外圈，第一名和他押的那條大一點
      if (real && h.done && h.grown === 1) { const big = first || h === bet, d = r * 2.1 + (big ? 15 : 8); label(ctx, String(h.rank), p.x + X * d, p.y + Y * d, { size: big ? 24 : 14, align: 'center', color: h === bet ? PINK : first ? YELLOW : '#c9cbe6', wide: W }); }
    }
    else {
      const n = holes.length;
      holes.slice(1).forEach((_, i) => head(ctx, g.x - 30 - (i % 6) * 15, g.y - 12 - Math.floor(i / 6) * 17, 9, i + 1, 'smile'));
      const arm = phase === 'sweep' ? last : aim ?? (bet ? bet.angle : st.way.dip);
      person(ctx, g.x, g.y, 58, { arm: dipOf(arm), flip: arm > 90, time, mouth: n > 1 ? 'smile' : 'line' });
    }
    if (holes[0]) { const e = spot(g, holes[0].angle, 1); label(ctx, '紐約', e.x + r + 14 + 15 * layers, e.y + 14 - 6 * layers, { size: 17, wide: W }); }
    if (mine && !crowd && mine.grown >= 1 && Math.abs(mine.angle - st.way.dip) > 6) { const h = mine, e = spot(g, h.angle, 1), left = h.angle > 90; label(ctx, `${(Math.round(exitKm(dipOf(h.angle)) / 100) * 100).toLocaleString('en-US')} 公里`, e.x + (left ? -1 : 1) * (r + 12), e.y + (Math.abs(h.angle - 90) < 25 ? r + 14 : 0), { size: 14, align: left ? 'right' : 'left', color: '#ffe2a8', wide: W }); }
  }

  /** 手指 → 角度。手指放在地球裡的哪一點，就往那一點挖 */
  function angleAt(p: XY): number { const g = globe(), dy = Math.max(p.y - g.y, 0.001); return clamp((Math.atan2(dy, p.x - g.x) * 180) / Math.PI, 2, 178); }
  return {
    enter, update, draw,
    down(p) {
      const a = angleAt(p);
      if (phase === 'dig') aim = a;
      else if (phase === 'bet') { aim = a; pick(a); }
      else if (phase === 'tie' || (phase === 'end' && !real)) { gather(); last = a; sweep(a); }
      else if (phase === 'end') { choose(); aim = a; pick(a); }
    },
    move(p, _e, held) {
      if (!held) return;
      const a = angleAt(p);
      if (phase === 'sweep') sweep(a); else if (aim !== null) { aim = a; if (phase === 'bet') pick(a); }
    },
    up() {
      const a = aim; aim = null;
      if (phase === 'sweep') fill();
      else if (a === null) return;
      else if (phase === 'dig') dug(a);
      else if (phase === 'bet' && bet) drop();
    },
    key(k) {
      const turn = { ArrowLeft: 1, ArrowRight: -1 }[k];
      if (turn && phase === 'dig') { aim = clamp((aim ?? 70) + turn * 5, 2, 178); return true; }
      if (turn && phase === 'bet') { const list = [...holes].sort((a, b) => a.angle - b.angle); bet = list[clamp(bet ? list.indexOf(bet) + turn : 9, 0, list.length - 1)]; return true; }
      if (k !== 'Enter' && k !== ' ') return false;
      if (phase === 'tie') { gather(); fill(); } else if (phase === 'dig' && aim !== null) this.up!({ x: 0, y: 0 }, null as never); else if (phase === 'bet' && bet) drop();
      return true;
    },
    // 除錯用
    get phase() { return phase; }, get holes() { return holes; }, get globe() { return globe(); },
  } as Act;
}
