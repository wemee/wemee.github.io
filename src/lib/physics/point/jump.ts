/**
 * 第二幕：跳。沿著第一幕那條線跳進去。隧道是直的，換方向的是「下面」：先很陡、中間平、後面變上坡，
 * 所以到另一頭剛好用完力氣，停在洞口一下，沒抓住就掉回去。位置用一樣密的地球算（fall.ts），上下方向也照真的角度轉。
 */
import { sound, type Voice } from '@/lib/kit';
import { clamp, EARTH, goalSpot } from './core';
import { evenRide, HALF, topSpeed } from './fall';
import { AUNTIE, bubble, diver, INK, isWide, label, mix, person, rad, rgb, smooth, VENDOR, YELLOW } from './figure';
import type { View } from './scene';
import { clock, dayWord, sunFrom } from './sky';
import type { Act, Stage } from './stage';

type Phase = 'back' | 'hop' | 'ride' | 'out';
/** 第一趟演幾秒 */
const TRIP = 9;
/** 停在洞口附近多久還抓得到（用簡諧運動的相位算） */
const GRAB = 0.21;
const FOOT = 13000;

export function createJump(st: Stage): Act {
  const { fit, scene, calm } = st, ctx = fit.ctx;
  let phase: Phase = 'back', t = 0, time = 0, phi = 0, legs = 0, side: 'ny' | 'home' = 'ny', leave = 0, startX = 0, startY = 0, unit = 150, lastSay = '', lastBig = '', wind: Voice | null = null, open = false, told = false;
  const back: View = { zoom: 1, cut: 1, arm: 0, lost: false, mine: null, friend: null, mineLen: 0, trueLen: 1, pin: 0, probe: null, time: 0 };

  function place() { const l = scene.lens(0); startX = l.x; startY = l.y; unit = l.tall; }
  function enter() {
    scene.setGoal(st.home, st.way, '紐約');
    leave = st.now(); scene.light(leave);
    st.title('跳下去'); st.look({ night: true });
    st.words({});
    const r = st.room(); scene.insets(r.top, Math.max(r.bottom, 170)); place();
    phase = 'back'; t = 0; phi = 0; legs = 0; side = 'ny'; open = told = false; lastSay = lastBig = '';
    Object.assign(back, { zoom: 1, cut: 1, arm: st.way.dip, trueLen: 1 });
    sound.sweep(1200, 300, 0.7, { gain: 0.15 });
  }

  /** 第一次出發用巷口的大小；到了另一頭（或又回來）退遠一點，旁邊的人才進得了畫面 */
  const farEnd = () => (phi > 1 ? 1 : smooth(where(), 0.05, 0.4));
  const size = () => unit * mix(1, fit.width > 700 ? 0.86 : 0.74, farEnd());
  const minutes = () => (phi / Math.PI) * (HALF / 60);
  /** 離最近的洞口還有多少相位 */
  const toMouth = () => Math.abs(phi - Math.round(phi / Math.PI) * Math.PI);
  const nearest = () => (Math.round(phi / Math.PI) % 2 ? 'ny' : 'home');
  const canGrab = () => phase === 'ride' && phi > 1 && toMouth() < GRAB;

  function grab() {
    if (phase !== 'ride') return;
    if (!canGrab()) { if (phi > 0.6) sound.click({ freq: 220 }); return; }
    side = nearest(); phase = 'out'; t = 0; told = false; wind?.stop(0.2);
    sound.thud({ freq: 150 }); sound.chord(side === 'ny' ? ['C4', 'E4', 'G4', 'C5'] : ['A3', 'C4', 'E4'], { strum: 0.07, delay: 0.25, release: 1.3 });
    navigator.vibrate?.(60);
    // 先看他爬上來、聽攤車老闆說完，字和按鈕才出來
    st.words({});
  }
  function arrived() {
    told = true;
    const trips = Math.round(phi / Math.PI), total = Math.round(trips * (HALF / 60)), arrive = leave + trips * HALF * 1000;
    const here = clock(leave), there = clock(arrive, 'America/New_York');
    const next = { id: 'next', text: '有更快的洞嗎？', run: () => st.go('dig') }, again = { id: 'again', text: '再跳一次', ghost: true, run: () => st.go('jump') };
    if (side === 'ny') st.words({
      big: `${total} 分鐘`,
      say: `${st.home.name} ${here.text} 出發，紐約${dayWord(there.day, here.day)} ${there.text} 到。`,
      fact: trips > 1 ? '沒有人抓住的話，會這樣來回一輩子。' : '全程沒有引擎。掉下去的力氣，剛好夠滑上來。',
      acts: [next, again],
    });
    else st.words({ big: `${total} 分鐘`, say: `你回到${st.home.name}了。`, fact: '沒有人抓住的話，會這樣來回一輩子。', acts: [{ ...again, ghost: false }, { ...next, ghost: true }] });
  }

  function update(dt: number) {
    t += dt; time += dt; back.time = time;
    // 抓住之後，把人拉到洞口
    if (phase === 'out') { phi += (Math.round(phi / Math.PI) * Math.PI - phi) * Math.min(1, dt * 9); if (!told && t > (side === 'ny' ? 2.1 : 1.6)) arrived(); }
    if (phase === 'back') {
      const k = calm ? 1 : clamp(t / 1.1, 0, 1);
      back.zoom = 1 - k; back.cut = 1 - smooth(k, 0.52, 0.6); st.look({ night: back.zoom > 0.5 || scene.dark });
      if (t > (calm ? 0.2 : 1.35)) { phase = 'hop'; t = 0; }
    } else if (phase === 'hop') {
      if (t > 0.3 && t - dt <= 0.3) sound.sweep(240, 620, 0.22, { gain: 0.2 });
      if (t > 0.95) { phase = 'ride'; t = 0; wind = sound.noise({ hold: Infinity, attack: 0.5, gain: 0.02, filter: { type: 'bandpass', freq: 300, q: 0.8 } }); }
    } else if (phase === 'ride') {
      const speed = Math.abs(Math.sin(phi)), base = Math.PI / TRIP;
      phi += dt * base * (phi > Math.PI + 0.4 ? 1 + 1.1 * speed : 1);
      wind?.volume(0.02 + 0.2 * speed, 0.1); wind?.glide(260 + 2100 * speed, 0.1);
      const leg = Math.floor((phi + 0.35) / Math.PI);
      if (leg > legs) legs = leg;
      ticker();
      if (canGrab() !== open) { open = !open; if (open) { sound.tone({ freq: 'A5', release: 0.3, gain: 0.16 }); navigator.vibrate?.(30); } }
    }
  }
  function ticker() {
    const m = Math.floor(minutes()), f = evenRide.where((phi % (2 * Math.PI)) / Math.PI * HALF), rate = Math.abs(Math.sin(phi)) * topSpeed(st.way.dip);
    const big = canGrab() ? '抓住！' : `${m} 分鐘`;
    // 說的話一秒最多換幾次就好，看得清楚
    const say = canGrab() ? (st.touch ? '點哪裡都行' : '點一下，或按空白鍵') : `地底 ${(Math.round(depth(phi > Math.PI ? where() : f) / 20) * 20).toLocaleString('en-US')} 公里，每秒 ${rate.toFixed(1)} 公里`;
    if (big !== lastBig || (say !== lastSay && Math.floor(time * 6) !== Math.floor((time - 1 / 60) * 6))) { lastBig = big; lastSay = say; st.tell({ big, say, fact: nearDeepest() }); }
  }
  /** 走了全長的幾分之幾，0 是家、1 是紐約 */
  const where = () => (1 - Math.cos(phi)) / 2;
  const half = () => EARTH * Math.sin(rad(st.way.dip)), low = () => EARTH * Math.cos(rad(st.way.dip));
  const depth = (f: number) => EARTH - Math.hypot(low(), half() * (2 * f - 1));
  /** 當地的水平面看起來，隧道往下幾度（往紐約的方向）；過了中間變負的，就是上坡 */
  const slope = (f: number) => (Math.atan2(half() * (1 - 2 * f), low()) * 180) / Math.PI;
  function nearDeepest() {
    const gap = 2891 - depth(where());
    if (gap > 160 || legs > 1) return '';
    return gap > 0 ? `再低 ${Math.round(2891 - st.way.deepest)} 公里就是地核。` : '擦過地核了。';
  }

  // ── 畫 ──

  let u = 150;
  function rock(x: number, y: number, a: number, along: number, speed: number, deep: number) {
    const W = fit.width, H = fit.height, d = deep / 2891;
    ctx.fillStyle = deep < 670 ? rgb([173, 47, 28], [201, 61, 34], deep / 670) : rgb([201, 61, 34], [226, 88, 38], clamp((d - 0.23) / 0.77, 0, 1));
    ctx.fillRect(0, 0, W, H);
    // 地核：到最深的地方會從腳底浮上來
    const gap = 70 + (2891 - deep) * 0.42;
    if (gap < H) { ctx.beginPath(); ctx.arc(x, y + gap + 1500, 1500, 0, 7); ctx.fillStyle = '#ff8a2b'; ctx.fill(); ctx.beginPath(); ctx.arc(x, y + gap + 1590, 1500, 0, 7); ctx.fillStyle = '#ffb13d'; ctx.fill(); }
    // 石頭：跟著隧道的方向往後退，越快拉得越長
    ctx.save(); ctx.translate(x, y); ctx.rotate(rad(a)); ctx.fillStyle = deep > 1800 ? '#c14a1c' : '#8d2314';
    const step = 46, reach = Math.hypot(W, H), from = Math.floor((along - reach) / step), to = Math.ceil((along + reach) / step);
    for (let i = from; i < to; i++) {
      const r = (n: number) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
      const across = (r(1) * 2 - 1) * reach * 0.75, size = 5 + r(2) * 13, px = i * step - along;
      if (Math.abs(across) < u * 0.4 + size) continue;
      ctx.beginPath(); ctx.ellipse(px, across, size * (1 + speed * 5), size * mix(0.7, 0.45, speed), 0, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  function tube(x: number, y: number, a: number, back_: number, ahead: number, speed: number) {
    const w = u * 0.36, reach = Math.hypot(fit.width, fit.height);
    const l = -Math.min(back_, reach), r = Math.min(ahead, reach);
    ctx.save(); ctx.translate(x, y); ctx.rotate(rad(a));
    ctx.fillStyle = '#3d0f1f'; ctx.fillRect(l, -w, r - l, w * 2);
    ctx.strokeStyle = INK; ctx.lineWidth = 5; for (const s of [-w, w]) { ctx.beginPath(); ctx.moveTo(l, s); ctx.lineTo(r, s); ctx.stroke(); }
    ctx.beginPath(); ctx.rect(l, -w + 3, r - l, w * 2 - 6); ctx.clip();
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const lane = (((i * 0.618) % 1) * 2 - 1) * w * 0.86, len = 18 + speed * 190 * (0.4 + ((i * 37) % 10) / 14), span = reach * 1.4 + len, px = ((i * 211 - along() * (0.75 + ((i * 13) % 10) / 20)) % span + span) % span - reach * 0.6;
      ctx.globalAlpha = 0.1 + 0.3 * speed; ctx.strokeStyle = i % 3 ? '#ff9b6a' : '#ffe2a8'; ctx.lineWidth = 2 + (i % 3); ctx.beginPath(); ctx.moveTo(px, lane); ctx.lineTo(px + len, lane); ctx.stroke();
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  const along = () => FOOT * where();

  /** 紐約：地面在 y，洞在 x */
  function city(x: number, y: number) {
    const alt = nySun(), day = smooth(alt, -8, 6);
    ctx.fillStyle = rgb([34, 38, 92], alt < 12 && alt > -8 ? [255, 176, 120] : [156, 216, 242], day); ctx.fillRect(0, 0, fit.width, y);
    if (day < 0.5) { ctx.fillStyle = '#fff'; for (let i = 0; i < 40; i++) { ctx.globalAlpha = 1 - day * 2; ctx.fillRect((i * 97.3) % fit.width, (((i * 61.7) % 400) / 400) * (y - 60), 2, 2); } ctx.globalAlpha = 1; }
    const k = u / 190, lit = day < 0.6;
    ctx.save(); ctx.translate(x - 260 * k, y); ctx.scale(k, k);
    const far = lit ? '#2c3270' : '#8fb7d6', near = lit ? '#3d3f86' : '#5f86b5', win = lit ? '#ffd98a' : '#dff0fa';
    ctx.fillStyle = far; for (let i = -8; i < 26; i++) { const h = 150 + ((i * i * 41 + i * 77) % 150 + 150) % 150; ctx.fillRect(i * 50, -h, 46, h); }
    for (let i = -6; i < 18; i++) {
      const h = 130 + ((i * i * 59 + i * 23) % 130 + 130) % 130, X = i * 88 + 14;
      ctx.fillStyle = near; ctx.fillRect(X, -h, 74, h);
      ctx.fillStyle = win; for (let r = 0; r < Math.floor((h - 20) / 20); r++) for (let c = 0; c < 4; c++) if ((r * 7 + c * 3 + i * 5 + 60) % 4 || !lit) ctx.fillRect(X + 10 + c * 15, -h + 12 + r * 20, 8, 10);
      if (((i % 3) + 3) % 3 === 0) { ctx.fillStyle = '#8b5a3c'; ctx.fillRect(X + 24, -h - 30, 24, 20); ctx.beginPath(); ctx.moveTo(X + 21, -h - 30); ctx.lineTo(X + 36, -h - 42); ctx.lineTo(X + 51, -h - 30); ctx.fill(); ctx.fillRect(X + 26, -h - 10, 3, 10); ctx.fillRect(X + 43, -h - 10, 3, 10); }
    }
    // 那棟尖尖的
    ctx.fillStyle = lit ? '#565aa8' : '#46709f'; ctx.fillRect(392, -300, 80, 300); ctx.fillRect(404, -345, 56, 50); ctx.fillRect(418, -375, 28, 34); ctx.beginPath(); ctx.moveTo(424, -374); ctx.lineTo(432, -450); ctx.lineTo(440, -374); ctx.fill();
    ctx.fillStyle = win; for (let r = 0; r < 13; r++) for (let c = 0; c < 4; c++) if ((r + c * 2) % 3 || !lit) ctx.fillRect(402 + c * 17, -286 + r * 21, 8, 11);
    ctx.restore();
    ground(y, '#5a5f73', '#cdd2dc');
  }
  function ground(y: number, base: string, top: string) { ctx.fillStyle = base; ctx.fillRect(0, y - 1, fit.width, 15); ctx.fillStyle = top; ctx.fillRect(0, y - 1, fit.width, 5); }
  function homeTown(x: number, y: number) {
    scene.heaven(y, y - startY);
    scene.town(x - u * 0.85, y, u / 190);
    ctx.fillStyle = '#2f8a5b'; ctx.fillRect(0, y - 4, fit.width, 14);
  }
  /** 洞口，前緣要蓋在人前面 */
  function mouth(x: number, y: number, a: number, front: boolean) {
    const w = (u * 0.36) / Math.max(0.5, Math.sin(rad(Math.abs(a))));
    ctx.beginPath(); ctx.ellipse(x, y + 3, w, u * 0.085, 0, 0, front ? Math.PI : 7);
    if (!front) { ctx.fillStyle = '#3d0f1f'; ctx.fill(); }
    ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
  }
  function cart(x: number, y: number) {
    const k = u / 190; ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.fillStyle = '#cfd6d8'; ctx.fillRect(38, -190, 6, 110);
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(41, -222); ctx.quadraticCurveTo(-34 + i * 37.5, -216, -34 + i * 37.5, -176); ctx.lineTo(-34 + (i + 1) * 37.5, -176); ctx.quadraticCurveTo(-34 + (i + 1) * 37.5, -216, 41, -222); ctx.fillStyle = i % 2 ? YELLOW : '#e2452f'; ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.roundRect(-18, -82, 118, 58, 6); ctx.fillStyle = '#e8edf0'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(6, -66, 70, 20, 10); ctx.fillStyle = '#e8a95c'; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.roundRect(0, -62, 82, 11, 6); ctx.fillStyle = '#d9502f'; ctx.fill(); ctx.stroke();
    for (const w of [8, 74]) { ctx.beginPath(); ctx.arc(w, -14, 14, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }

  function draw() {
    if (phase === 'back') { scene.draw(back, 'wide'); return; }
    const W = fit.width, wide = isWide(), tip = wide ? W : W - 58, f = where(), a = slope(f), speed = phase === 'ride' ? Math.abs(Math.sin(phi)) : 0;
    u = size();
    const mx = phi > 1 ? W * (wide ? 0.42 : 0.38) : startX + unit * 0.85, my = startY;
    // 鏡頭：兩頭看得到地面，中間人在畫面中間偏上
    const mid = phase === 'hop' ? 0 : smooth(Math.sin(Math.min(toMouth(), Math.PI / 2)), 0.08, 0.6);
    const x = mix(mx, W * 0.42, mid), y = mix(my, fit.height * 0.42, mid);
    const homeSide = f < 0.5, gone = homeSide ? along() : FOOT - along();
    const sx = x + (homeSide ? -1 : 1) * Math.cos(rad(a)) * gone, sy = y + (homeSide ? -1 : 1) * Math.sin(rad(a)) * gone;
    // 正中間那一段隧道是平的，只看上下差會以為到洞口了，所以也要看走了多遠
    const near = Math.abs(f - 0.5) > 0.3 && sy > -260, out = phase === 'out', later = phi > 1;
    if (homeSide && later && near) scene.light(leave + (phi / Math.PI) * HALF * 1000);
    st.look({ night: !near || sy < scene.room.top - 40 || (homeSide ? scene.dark : !daylight()) });
    rock(x, y, a, along(), speed, Math.max(0, depth(f)));
    if (homeSide && !later && near) record(sx, sy);
    tube(x, y, a, homeSide ? gone + u : 1e5, homeSide ? 1e5 : gone + u, speed);
    if (near) {
      (homeSide ? homeTown : city)(sx, sy); mouth(sx, sy, a, false);
      if (!homeSide) { cart(sx + u * 0.72, sy); person(ctx, sx + u * (wide ? 1.55 : 1.24), sy, u * 0.98, { arm: 38, time: time + 1, skin: VENDOR, flip: true, look: 12 }); }
      if (homeSide && later) person(ctx, sx + u * 0.98, sy, u * 0.95, { arm: 48, time: time + 2, skin: AUNTIE, flip: true, look: 16, mouth: 'o' });
    }
    // 人
    if (phase === 'hop') {
      const k = calm ? 1 : clamp(t / 0.95, 0, 1), crouch = smooth(k, 0, 0.25) - smooth(k, 0.25, 0.4), j = smooth(k, 0.3, 1);
      if (j <= 0) person(ctx, startX, startY + crouch * u * 0.05, u, { arm: mix(st.way.dip, -40, smooth(k, 0, 0.3)), time, mouth: 'smile' });
      else diver(ctx, mix(startX, mx, j), startY - u * 0.5 - Math.sin(j * Math.PI) * u * 0.55 + j * u * 0.5, u, mix(-70, a, j), { time, mouth: 'wide' });
    } else if (phase === 'ride') {
      const m = minutes(), bored = m > 21 || legs > 1, lying = smooth(gone, 0, u * 0.8);
      diver(ctx, x, y + u * 0.16 * lying, u, a, { time, mouth: bored ? (canGrab() ? 'o' : 'line') : 'wide', kick: 0.4 + speed, shut: bored && speed > 0.55 });
      if (near) mouth(sx, sy, a, true);
      const line = shout(m); if (line) bubble(ctx, line, x + u * 0.3, y - u * 0.34, { wide: tip, size: speed > 0.5 && !bored ? 24 : 19 });
      if (near && !homeSide && phi > Math.PI + GRAB && phi < Math.PI * 1.35) bubble(ctx, '掰。', sx + u * (wide ? 1.5 : 1.18), sy - u, { wide: tip });
      if (near && homeSide && later) bubble(ctx, legs > 3 ? '你又來。' : '你不是去紐約？', sx + u * 0.9, sy - u * 1.02, { wide: tip });
      minimap(f);
    } else {
      const k = calm ? 1 : clamp(t / 0.7, 0, 1), px = sx - u * 0.66 * smooth(k, 0.3, 1), py = sy + (1 - smooth(k, 0, 0.6)) * u * 0.8 - Math.sin(k * Math.PI) * u * 0.25;
      person(ctx, px, py, u, { arm: side === 'ny' ? mix(-60, st.way.dip, smooth(t, 0.9, 1.3)) : 10, time, mouth: 'smile', back: t < 0.9 ? 'up' : 'down' });
      if (k < 0.5) mouth(sx, sy, a, true);
      if (side === 'ny' && t > 1.4) bubble(ctx, legs > 2 ? '總算。' : '又一個。', sx + u * (wide ? 1.5 : 1.18), sy - u, { wide: tip });
      if (side === 'home' && t > 0.6) bubble(ctx, '你不是去紐約？', sx + u * 0.9, sy - u * 1.02, { wide: tip });
    }
  }
  const nySun = () => sunFrom(goalSpot('紐約', st.home), leave + (phi / Math.PI) * HALF * 1000).alt;
  const daylight = () => nySun() > -3;
  /** 真的洞：科拉超深鑽孔 12.262 公里，照同一個比例畫，就這麼一點 */
  function record(x: number, y: number) {
    const X = x - u * 0.95, h = (FOOT * 12.262) / (2 * half());
    ctx.strokeStyle = '#ffe2a8'; ctx.lineWidth = 5; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(X, y + 8); ctx.lineTo(X, y + 10 + h); ctx.stroke();
    label(ctx, '人類挖過最深的洞', X, y + h + 32, { size: 15, align: 'center', color: '#ffe2a8', wide: fit.width });
  }
  function shout(m: number): string {
    const lap = m % (HALF / 30);
    if (legs > 1 || m > 45) return lap > 10 && lap < 30 && Math.abs(Math.sin(phi)) > 0.6 ? '……' : '';
    if (m > 2 && m < 13) return '啊————';
    if (m >= 13 && m < 19) return '啊——';
    if (m >= 19 && m < 23) return '啊。';
    if (m >= 26 && m < 34) return '還多久？';
    return '';
  }
  /** 角落的小地球：走到哪了 */
  function minimap(f: number) {
    const R = 34, cx = 58, cy = scene.room.top + 26 + R, d = rad(st.way.dip), len = 2 * R * Math.sin(d);
    ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(cx, cy, R + 4, 0, 7); ctx.fillStyle = INK; ctx.fill(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fillStyle = '#c93d22'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, (R * 3480) / EARTH, 0, 7); ctx.fillStyle = '#ff8a2b'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx, cy - R); ctx.lineTo(cx + Math.cos(d) * len, cy - R + Math.sin(d) * len); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + Math.cos(d) * len * f, cy - R + Math.sin(d) * len * f, 6, 0, 7); ctx.fillStyle = YELLOW; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
  }

  return {
    enter, update, draw, resize() { const r = st.room(); scene.insets(r.top, Math.max(170, phase === 'out' ? 170 : r.bottom)); place(); },
    leave() { wind?.stop(0.2); wind = null; },
    down: grab,
    key(k) { if (k === ' ' || k === 'Enter') { grab(); return true; } return false; },
    // 除錯用
    get phase() { return phase; }, get phi() { return phi; }, set phi(v: number) { phi = v; }, get canGrab() { return canGrab(); },
  } as Act;
}
