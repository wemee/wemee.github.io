/**
 * 第四幕：轉。從頭頂往下看，自己轉到覺得是紐約的方向，起飛。地圖以他站的地方為中心攤開，
 * 所以從他出發的每一條直線都是真的直線（沿著地面最短的路）。換成牆上那張地圖，同一條線就彎了。
 */
import { sound } from '@/lib/kit';
import { clamp, overKorea, turn as side } from './core';
import { above, INK, isWide, label, mix, PINK, rad, smooth, stars, YELLOW, type XY } from './figure';
import { TAIWAN } from './places';
import type { Act, Btn, Stage } from './stage';
import { along, countryAt, landDots, nearLand, seaAt, walk } from './world';

const LAND = '#5cb274', LIT = '#ffd23f', SEA = '#21577f';
/** 牆上的地圖中間是東經 160 度，左右從大西洋切開，臺灣常見的那種 */
const MIDDLE = 160;
const miller = (lat: number) => (1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * rad(lat))) * 180) / Math.PI;
interface Pin { arc: number; sin: number; cos: number; fx: number; fy: number; name: string }

export function createTurn(st: Stage): Act {
  const { fit, calm } = st, ctx = fit.ctx;
  let phase: 'aim' | 'fly' | 'map' = 'aim', heading = 90, tried = 90, touched = false, t = 0, time = 0, zoom = 0, flat = 0, wantFlat = false, dots: Pin[] = [], near: [number, number][][] = [], on = new Set<string>(), names: { name: string; arc: number }[] = [], from: XY | null = null, free = false, showing = false, hinted = false, builtFor = '';

  const flatX = (lon: number) => ((lon - MIDDLE + 540) % 360) - 180;
  function build() {
    if (builtFor === st.home.name) return;
    builtFor = st.home.name;
    dots = landDots(st.home, 1.5).map((d) => ({ arc: (d.arc * 180) / Math.PI, sin: Math.sin(d.heading), cos: Math.cos(d.heading), fx: flatX(d.lon), fy: -miller(d.lat), name: countryAt(d.lat, d.lon) }));
    if (!near.length) near = nearLand();
    kept = '';
  }
  function enter() {
    build();
    st.title('機頭朝哪邊？'); st.look({ side: true, night: true });
    phase = 'aim'; touched = free = showing = hinted = wantFlat = false; t = zoom = flat = 0; heading = 90; on.clear(); names = [];
    st.words({ say: '剛剛的方向是我幫他轉好的。', fact: '這次你來轉。紐約在他的哪一邊？', acts: [go()] });
  }
  const go = (): Btn => ({ id: 'fly', text: '起飛', off: !touched, run: fly });
  const swap = (): Btn => ({ id: 'flat', text: wantFlat ? '換回來' : '換成牆上那張地圖', ghost: wantFlat, run: () => {
    wantFlat = !wantFlat; free = showing = false; hinted = true; on.clear(); heading = missed() ? tried : st.way.heading; sound.sweep(wantFlat ? 300 : 700, wantFlat ? 700 : 300, 0.6, { gain: 0.14 });
    st.words(wantFlat ? { big: '彎了', say: '同一條線。彎的是地圖。', fact: '所以飛機往北繞，是在抄近路。', acts: [next(), swap()] } : { say: '從他腳下出發，每條直線都是最短的路。', fact: '轉轉看，一直走會到哪。', acts: [swap(), next(true)] });
  } });
  const next = (ghost = false): Btn => ({ id: 'next', text: '回來看看地板', ghost, run: () => st.go('floor') });

  function fly() {
    if (!touched) return;
    phase = 'fly'; t = 0; tried = heading; st.words({ say: '油剛好夠飛到紐約。' });
    sound.noise({ attack: 0.6, hold: 1.6, release: 1.6, gain: 0.2, filter: { type: 'bandpass', freq: 300, to: 1400, q: 0.7 } });
  }
  const goal = () => st.way.dip * 2;
  const missed = () => Math.abs(side(tried, st.way.heading)) > 9;
  function landed() {
    phase = 'map'; t = 0; heading = tried;
    const p = walk(st.home, tried, goal()), land = countryAt(p.lat, p.lon), sea = seaAt(p.lat, p.lon);
    sound.thud({ freq: missed() ? 70 : 160 }); if (!missed()) sound.chord(['C5', 'E5', 'G5'], { strum: 0.07 });
    st.words(!missed()
      ? { big: '到了', say: '紐約幾乎在正北邊。', fact: `直直飛過去，會經過${overKorea(st.home) ? '北韓' : '中國東北'}、西伯利亞和北極海。`, acts: [swap(), next(true)] }
      : { big: land ? `到${land}了` : '油用完了', say: land ? '紐約不在這裡。' : `底下是${sea === '海' ? '海' : sea}。`, fact: '紐約幾乎在正北邊。白色那條才是。', acts: [swap(), next(true)] });
    choose();
  }
  let passed: { name: string; from: number; to: number }[] = [];
  /** 這個方向一直走會碰到誰。地圖上只標幾個，免得字疊在一起 */
  function choose() {
    const list = along(st.home, heading);
    on = new Set(list.map((x) => x.name));
    names = []; passed = list.filter((x) => x.name !== '臺灣');
    for (const x of [...list].sort((a, b) => b.to - b.from - (a.to - a.from))) if (names.length < 4 && !names.some((n) => n.name === x.name || Math.abs(n.arc - (x.from + x.to) / 2) < 17) && x.name !== '臺灣') names.push({ name: x.name, arc: (x.from + x.to) / 2 });
  }

  function update(dt: number) {
    t += dt; time += dt;
    if (phase === 'aim' && !touched && !calm) heading = 90 + Math.sin(time * 1.1) * 60;
    if (phase === 'fly') { zoom = calm ? 1 : clamp(t / 2.6, 0, 1); if (t > (calm ? 1 : 3.6)) landed(); }
    // 白線畫完，讓他自己轉一下給人看：這裡還能玩
    if (phase === 'map' && !free && !hinted && t > 4) {
      if (!showing) { showing = true; st.tell({ say: '紐約幾乎在正北邊。', fact: '轉轉看，一直走會到哪。' }); }
      const k = clamp((t - 4) / 3, 0, 1);
      if (calm || k === 1) { hinted = true; showing = false; heading = tried; } else heading = tried + Math.sin(k * Math.PI * 2) * 34 * Math.sin(k * Math.PI);
      choose();
    }
    flat += ((wantFlat ? 1 : 0) - flat) * (calm ? 1 : Math.min(1, dt * 3.4));
    if (Math.abs(flat - +wantFlat) < 0.002) flat = +wantFlat;
  }

  function view() {
    const W = fit.width, H = fit.height, r = st.room(), wide = isWide(), low = wide ? 30 : Math.max(r.bottom, 216) + 12;
    const R = Math.min(W * (wide ? 0.25 : 0.445), (H - r.top - low - 14) / 2), e = zoom * zoom * (3 - 2 * zoom);
    const scale = Math.exp(mix(Math.log(Math.max(30, R * 0.2)), Math.log(R / 180), e));
    return { W, H, R, wide, e, scale, cx: wide ? W * 0.31 : W / 2, cy: r.top + R + (wide ? 14 : 12), u: mix(Math.min(R * 1.05, 210), Math.max(54, R * 0.34), e), fs: Math.min((wide ? W * 0.5 : W - 12) / 360, 3.4) };
  }
  type V = ReturnType<typeof view>;
  const put = (v: V, arc: number, dir: number, fx: number, fy: number): XY => {
    const r = arc * v.scale, x = v.cx + Math.sin(dir) * r, y = v.cy - Math.cos(dir) * r;
    return flat ? { x: mix(x, v.cx + fx * v.fs, flat), y: mix(y, v.cy + fy * v.fs + 10, flat) } : { x, y };
  };
  /** 從家裡往一個方向走 arc 度 */
  function spot(v: V, dir: number, arc: number): XY { const p = walk(st.home, dir, arc); return put(v, arc, rad(dir), flatX(p.lon), -miller(p.lat)); }
  function route(v: V, dir: number, until: number, color: string, w: number, dash: number[] = []) {
    ctx.beginPath(); let last: number | null = null;
    for (let arc = 0; arc <= until + 0.01; arc += Math.min(2, Math.max(0.5, until / 60))) {
      const p = walk(st.home, dir, arc), fx = flatX(p.lon), q = put(v, arc, rad(dir), fx, -miller(p.lat));
      if (last === null || (flat > 0.02 && Math.abs(fx - last) > 180)) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
      last = fx;
    }
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.setLineDash([]); ctx.strokeStyle = INK; ctx.lineWidth = w + 4; ctx.stroke(); ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(); ctx.setLineDash([]);
  }
  function plane(p: XY, dir: number, s: number) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(dir); ctx.scale(s, s); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.quadraticCurveTo(4, -13, 4, -5); ctx.lineTo(18, 5); ctx.lineTo(18, 9); ctx.lineTo(4, 5); ctx.lineTo(3, 13); ctx.lineTo(8, 17); ctx.lineTo(8, 20); ctx.lineTo(0, 18); ctx.lineTo(-8, 20); ctx.lineTo(-8, 17); ctx.lineTo(-3, 13); ctx.lineTo(-4, 5); ctx.lineTo(-18, 9); ctx.lineTo(-18, 5); ctx.lineTo(-4, -5); ctx.quadraticCurveTo(-4, -13, 0, -16); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
  }

  let kept = '', sheet: HTMLCanvasElement | null = null;
  function land(g: CanvasRenderingContext2D, v: V) {
    const s = Math.max(1.6, mix(1.5 * v.scale, 1.5 * v.fs, flat) * 0.94), reach = (v.R * 1.45) / v.scale;
    for (const lit of on.size ? [false, true] : [false]) {
      g.fillStyle = lit ? LIT : LAND;
      for (const d of dots) {
        if (d.arc > reach || (on.size > 0 && on.has(d.name) !== lit)) continue;
        const x = v.cx + d.sin * d.arc * v.scale, y = v.cy - d.cos * d.arc * v.scale;
        g.fillRect((flat ? mix(x, v.cx + d.fx * v.fs, flat) : x) - s / 2, (flat ? mix(y, v.cy + d.fy * v.fs + 10, flat) : y) - s / 2, s, s);
      }
    }
  }
  function draw() {
    const v = view(), { W, H, R, cx, cy, scale } = v;
    fit.clear('#17193a'); stars(ctx, W, H, 1);
    // 海：圓的攤成方的
    const w = mix(R, 180 * v.fs, flat), h = mix(R, miller(90) * v.fs, flat), my = cy + 10 * flat;
    ctx.save(); ctx.beginPath(); ctx.roundRect(cx - w, my - h, w * 2, h * 2, mix(R, 6, smooth(flat, 0, 0.9))); ctx.fillStyle = SEA; ctx.fill(); ctx.strokeStyle = '#7fd4ff55'; ctx.lineWidth = 6; ctx.stroke(); ctx.clip();
    // 細的海岸線只到臺灣周圍十幾度，邊緣露出來之前就換成遠景
    const fine = smooth(scale, R / 19, R / 14.5), c = Math.cos(rad(st.home.lat));
    if (fine > 0 && flat === 0) {
      ctx.beginPath();
      for (const ring of near) { ring.forEach(([lon, lat], i) => { const x = cx + (lon - st.home.lon) * c * scale, y = cy - (lat - st.home.lat) * scale; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); }
      ctx.globalAlpha = fine; ctx.strokeStyle = INK; ctx.lineWidth = mix(1, 5, smooth(scale, 10, 26)); ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = LAND; ctx.fill(); ctx.globalAlpha = 1;
    }
    if (fine < 1) {
      ctx.globalAlpha = 1 - fine;
      // 地圖停住不動的時候畫一次留著用，慢的手機才不會卡
      const still = (flat === 0 || flat === 1) && zoom === 1, key = still ? `${W},${H},${R},${flat},${[...on].join()}` : '';
      if (!still) land(ctx, v);
      else {
        const q = Math.min(2, devicePixelRatio || 1);
        if (kept !== key) { kept = key; sheet ??= document.createElement('canvas'); sheet.width = W * q; sheet.height = H * q; const g = sheet.getContext('2d')!; g.setTransform(q, 0, 0, q, 0, 0); land(g, v); }
        ctx.drawImage(sheet!, 0, 0, W, H);
      }
      ctx.globalAlpha = 1;
    }
    if (flat < 0.5) {
      ctx.beginPath(); TAIWAN.forEach(([lon, lat], i) => { const x = cx + (lon - st.home.lon) * c * scale, y = cy - (lat - st.home.lat) * scale; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); ctx.fillStyle = '#ff7a4d'; ctx.fill(); if (scale > 6) { ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke(); }
    }
    ctx.restore();
    if (flat < 0.4 && phase !== 'fly') for (const [i, s] of ['北', '東', '南', '西'].entries()) { const a = (i * Math.PI) / 2, r = R - 17; ctx.globalAlpha = (1 - flat * 2.5) * (phase === 'aim' ? 1 : 0.55); label(ctx, s, cx + Math.sin(a) * r, cy - Math.cos(a) * r, { size: 17, align: 'center' }); ctx.globalAlpha = 1; }

    const me = put(v, 0, 0, flatX(st.home.lon), -miller(st.home.lat));
    if (phase === 'aim') {
      const a = rad(heading); ctx.setLineDash([2, 10]); ctx.lineCap = 'round'; ctx.strokeStyle = PINK; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(cx + Math.sin(a) * v.u * 0.7, cy - Math.cos(a) * v.u * 0.7); ctx.lineTo(cx + Math.sin(a) * (R - 32), cy - Math.cos(a) * (R - 32)); ctx.stroke(); ctx.setLineDash([]);
    }
    if (phase === 'fly') {
      const k = calm ? 1 : clamp((t - 0.25) / 3.1, 0, 1), r = mix(v.u * 0.3, goal() * (R / 180), k * k * (3 - 2 * k)), arc = Math.min(goal(), r / scale), p = { x: cx + Math.sin(rad(tried)) * r, y: cy - Math.cos(rad(tried)) * r };
      if (arc > 0) route(v, tried, arc, PINK, 4, [2, 9]);
      above(ctx, me.x, me.y, v.u, heading, time); plane(p, rad(tried), mix(1.5, 0.85, k));
      return;
    }
    if (phase === 'map') {
      const k = calm ? 1 : clamp((t - 0.5) / 1.1, 0, 1);
      if (free || showing) route(v, heading, 179, YELLOW, 3, [2, 8]);
      if (missed()) route(v, tried, goal(), PINK, 4, [2, 9]);
      route(v, st.way.heading, goal() * k, '#fff', 4);
      if (missed()) { const p = spot(v, tried, goal()), q = spot(v, tried, goal() - 2); plane(p, Math.atan2(p.x - q.x, q.y - p.y), 0.8); }
      if (k >= 1) { const p = spot(v, st.way.heading, goal()); ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, 7); ctx.fillStyle = YELLOW; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); label(ctx, '紐約', p.x + (flat > 0.5 ? 0 : 13), p.y + (flat > 0.5 ? 20 : 0), { size: 18, align: flat > 0.5 ? 'center' : 'left', wide: W }); }
      if (free || showing) {
        const ny = spot(v, st.way.heading, goal()), taken = [[ny.x + (flat > 0.5 ? 0 : 20), ny.y + (flat > 0.5 ? 10 : 0), 34]];
        for (const n of names) {
          const p = spot(v, heading, n.arc), half = n.name.length * 7 + 3;
          if (Math.hypot(p.x - v.cx, p.y - v.cy) < v.u * 0.8 || taken.some(([x, y, w]) => Math.abs(p.x - x) < w + half && Math.abs(p.y - y) < 21)) continue;
          taken.push([p.x, p.y, half]); label(ctx, n.name, p.x, p.y, { size: 14, align: 'center', color: '#fff', wide: W });
        }
      }
    }
    above(ctx, me.x, me.y, mix(v.u, 44, flat), heading, time);
  }

  function aimAt(p: XY) {
    const v = view(), c = flat > 0.5 ? put(v, 0, 0, flatX(st.home.lon), -miller(st.home.lat)) : { x: v.cx, y: v.cy };
    if (Math.hypot(p.x - c.x, p.y - c.y) < 8) return;
    heading = ((Math.atan2(p.x - c.x, c.y - p.y) * 180) / Math.PI + 360) % 360;
  }
  function turned() {
    if (phase === 'aim' && !touched) { touched = true; st.words({ say: '轉好就起飛。', fact: '這次你來轉。紐約在他的哪一邊？', acts: [go()] }); }
    if (phase === 'map') { free = hinted = true; showing = false; choose(); st.tell({ say: tour(), fact: '走到最邊邊都是同一個地方：地球的正對面。' }); }
  }
  /** 一路上會經過誰，照順序，最多五個。太小的國家抓不到，所以不說「只有」 */
  function tour(): string {
    const most = [...passed].sort((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 5).sort((a, b) => a.from - b.from), list = [...new Set(most.map((x) => x.name))];
    return list.length ? `往這邊一直走，會經過${list.join('、')}……` : '往這邊一直走，幾乎全是海。';
  }
  return {
    enter, update, draw,
    down(p) { if (phase === 'fly') return; from = p; aimAt(p); turned(); },
    move(p, e, held) { if (phase === 'fly' || (!held && !(e.pointerType === 'mouse' && phase === 'aim'))) return; if (!held && !touched) return; if (held && from) { aimAt(p); turned(); } },
    up() { from = null; },
    key(k) {
      if (phase === 'fly') return false;
      if (k === 'ArrowLeft' || k === 'ArrowRight') { heading = (heading + (k === 'ArrowLeft' ? -5 : 5) + 360) % 360; turned(); return true; }
      if (k === 'Enter' && phase === 'aim') { fly(); return true; }
      return false;
    },
    get phase() { return phase; }, set heading(h: number) { heading = h; touched = true; },
  } as Act;
}
