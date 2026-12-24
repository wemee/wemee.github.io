/** 戲台上一群拿刀拿槍的圍著一個手無寸鐵的。點一下，他跳開，他們自己撞成一團；躺著也叫得起來再撞一次 */
import type { Dir } from '@/lib/games/tactics/core';
import { boom, dust, stars, word } from '@/lib/games/tactics/art/effects';
import { foot, type Layout } from '@/lib/games/tactics/art/layout';
import { drawPuppet, rest, type Role } from '@/lib/games/tactics/art/puppet';
import { bodyOf, settle, type Body, type Effect, type World } from '@/lib/games/tactics/art/scene';
import { paintBack } from '@/lib/games/tactics/art/stage';
import { clamp, createShake, ease, lerp } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { onHover, onTap, paper, type Room } from '../room';

/** 台板 6×5 格，圍成一圈；最後一個是主角 */
const CAST: { role: Role; at: [number, number]; dir: Dir }[] = [
  { role: 'blade', at: [0.55, 0.75], dir: 1 },
  { role: 'palm', at: [4.4, 0.65], dir: 3 },
  { role: 'spear', at: [0.35, 3.0], dir: 1 },
  { role: 'spin', at: [4.65, 3.05], dir: 3 },
  { role: 'hero', at: [2.5, 1.95], dir: 2 },
];
const MIDDLE = { x: 2.5, y: 1.9 };
/** 衝過去、撞上、躺著、爬起來各到第幾秒 */
const T = { crash: 0.42, lie: 1.25, up: 3.1, home: 3.8 };
/** 撞完至少讓人看到他們飛出去，才能再撲一次 */
const SEEN = T.crash + 0.32;
/** 主角跳起來：初速和重力（一格 122），騰空約一秒 */
const JUMP = 690;
const GRAVITY = 1240;
const TURN = Math.PI * 2;
/** 躺下來頭朝外，從腳到下巴、額頭這麼長：飛再遠，臉都要留在畫面裡 */
const TALL = 105;

export function mount(box: HTMLElement): Room {
  let l: Layout;
  let floor: HTMLCanvasElement;
  const people: Body[] = CAST.map(({ role, at, dir }, i) => bodyOf(i, role, { x: at[0], y: at[1] }, dir));
  const hero = people[people.length - 1];
  const shake = createShake({ max: 15 });
  let effects: Effect[] = [];
  let time = 0;
  let act = -1;
  let waited = 0;
  let throwTo: { x: number; y: number; roll: number }[] = [];
  /** 撲上去的時候各從什麼姿勢開始：站著、還在天上、或躺在地上 */
  let from: { x: number; y: number; lift: number; roll: number }[] = [];
  /** 還沒撞完就又點了一下，撞完馬上再來 */
  let again = false;
  let speed = 0;
  /** 主角還有多少圈沒翻完 */
  let spin = 0;

  const start = () => {
    act = 0;
    waited = 0;
    again = false;
    from = people.slice(0, 4).map(({ pos, pose }) => ({ x: pos.x, y: pos.y, lift: pose.lift, roll: Math.atan2(Math.sin(pose.roll), Math.cos(pose.roll)) }));
  };
  /** 點下去主角一定先跳，不管其他人演到哪 */
  const tap = () => {
    const { pose } = hero;
    // 在半空中還能再踩一下，但不會飛出屋頂
    speed = Math.sqrt(Math.min(JUMP * JUMP, 2 * GRAVITY * Math.max(40, 330 - pose.lift)));
    spin = Math.min(spin + TURN, TURN * 2);
    effects.push(dust(hero.pos));
    if (audible()) sound.sweep(300, 900, 0.3, { gain: 0.08 });
    if (act >= 0 && act < SEEN) again = true;
    else start();
  };
  const crash = () => {
    effects = [...boom(MIDDLE), word('砰！', MIDDLE, '#ff5a2a', 92, 1), ...people.slice(0, 4).map((b) => stars(b.pos))];
    throwTo = CAST.slice(0, 4).map(({ at: [x, y] }) => {
      const side = x < 2.5 ? -1 : 1;
      const f = foot(l, { x: 2.5, y });
      const reach = (l.width / 2 - TALL * l.unit * f.scale) / (foot(l, { x: 3.5, y }).x - f.x);
      return { x: 2.5 + side * Math.min(Math.abs(x - 2.5) + 0.25, reach), y, roll: side * (TURN + TURN / 4) };
    });
    shake.hit(1);
    if (!audible()) return;
    sound.thud({ freq: 58, gain: 0.6 });
    sound.noise({ attack: 0.001, hold: 0.05, release: 0.5, gain: 0.35, filter: { type: 'lowpass', freq: 1800, to: 200 } });
  };

  const sheet = paper(box, {
    maxDpr: 2,
    resize() {
      const [w, h] = [box.clientWidth, box.clientHeight];
      // 鏡頭推進戲台裡，只看得到台板：屋頂和觀眾都在畫面外
      const half = Math.max(w * 0.64, h * 0.98);
      const unit = (half * 2) / 6 / 122;
      l = {
        width: w, height: h, tall: false, short: false, cx: w / 2, back: h * 0.13, front: h * 1.1, halfBack: half * 0.84, halfFront: half,
        mouth: { left: -40, right: w + 40, top: -400, bottom: h + 300 }, pillar: 0, roof: -900, unit,
      };
      const dpr = Math.min(devicePixelRatio || 1, 2);
      floor = Object.assign(document.createElement('canvas'), { width: Math.round(w * dpr), height: Math.round(h * dpr) });
      const g = floor.getContext('2d')!;
      g.scale(dpr, dpr);
      paintBack(g, l, []);
    },
    update(dt) {
      time += dt;
      shake.update(dt);
      for (const e of effects) e.age += dt;
      // 連點的時候紙屑一層疊一層，留最近的就好
      effects = effects.filter((e) => e.age < Math.min(e.life, 9)).slice(-60);
      if (act < 0) {
        // 台下沒人喊就自己演一次，之後十秒一輪
        if ((waited += dt) > 6) tap();
      } else {
        const was = act;
        act += dt;
        if (was < T.crash && act >= T.crash) crash();
        people.slice(0, 4).forEach((b, i) => {
          const [hx, hy] = CAST[i].at;
          const p = b.pose;
          if (act < T.crash) {
            const k = ease.inCubic(act / T.crash);
            const side = hx < 2.5 ? -0.55 : 0.55;
            const rise = clamp(act / (T.crash * 0.6), 0, 1);
            b.pos = { x: lerp(from[i].x, MIDDLE.x + side, k), y: lerp(from[i].y, MIDDLE.y + (hy < 2 ? -0.25 : 0.35), k) };
            p.lift = from[i].lift * (1 - rise);
            p.roll = from[i].roll * (1 - ease.outCubic(rise));
            p.lean = 0.3 * k;
            p.step = act * 30;
            p.mood = 'calm';
          } else if (act < T.lie) {
            const k = (act - T.crash) / (T.lie - T.crash);
            const to = throwTo[i];
            b.pos = { x: lerp(MIDDLE.x, to.x, ease.outCubic(k)), y: lerp(MIDDLE.y, to.y, k) };
            p.lift = Math.sin(k * Math.PI) * 120;
            p.roll = to.roll * k;
            p.lean = 0;
            p.mood = 'shock';
            if (k > 0.9 && was < T.lie - (T.lie - T.crash) * 0.1) effects.push(dust(b.pos));
          } else if (act < T.up) {
            p.lift = 0;
            p.roll = throwTo[i].roll;
            p.mood = 'shut';
          } else {
            const k = ease.outBack(clamp((act - T.up - i * 0.09) / 0.45, 0, 1));
            p.roll = (throwTo[i].roll - Math.sign(throwTo[i].roll) * Math.PI * 2) * (1 - k);
            b.pos = { x: lerp(throwTo[i].x, hx, k), y: hy };
            Object.assign(p, { ...rest(b.role), roll: p.roll });
          }
        });
        if (again && act >= SEEN) start();
        else if (act > T.home + 0.4) act = -1;
      }
      const { pose } = hero;
      const air = pose.lift > 0 || speed > 0;
      speed -= air ? GRAVITY * dt : 0;
      pose.lift = Math.max(0, pose.lift + speed * dt);
      if (!pose.lift) speed = 0;
      spin = Math.max(0, spin - (TURN / 0.9) * Math.max(1, spin / TURN) * dt);
      pose.roll = -spin;
      pose.squash = air && !pose.lift ? 0.8 : lerp(pose.squash, 1, 0.2);
      pose.mood = pose.lift > 0 ? 'shock' : 'calm';
      for (const b of people) settle(b, dt);
    },
    render(g) {
      const { width: w, height: h } = sheet;
      const dpr = sheet.canvas.width / w;
      const world = { layout: l, fonts: { sign: "'Home Black', 'PingFang TC', sans-serif", hand: 'sans-serif' } } as unknown as World;
      const paint = (layer: Effect['layer']) => {
        for (const e of effects) {
          if (e.layer !== layer) continue;
          g.save();
          // 滿地紙屑幾秒後淡掉，不然每演一次就多一層
          if (e.life > 60) g.globalAlpha = clamp((9 - e.age) / 1.5, 0, 1);
          e.draw(g, e.age / e.life, world);
          g.restore();
        }
      };
      g.save();
      g.translate(w / 2 + shake.x, h / 2 + shake.y);
      g.rotate(shake.angle);
      g.scale(1.03, 1.03);
      g.translate(-w / 2, -h / 2);
      g.drawImage(floor, 0, 0, w, h);
      paint('floor');
      // 炸開的那一下，煙在人後面，看得到誰飛出去
      const inAir = act > T.crash && act < T.lie;
      if (inAir) paint('smoke');
      for (const b of [...people].sort((a, c) => a.pos.y - c.pos.y || Number(a === hero) - Number(c === hero))) {
        const f = foot(l, b.pos);
        const s = l.unit * f.scale;
        const down = act > T.lie && act < T.up && b !== hero;
        g.save();
        g.fillStyle = 'rgba(3,18,20,.42)';
        const shrink = 1 - Math.min(0.5, b.pose.lift / 220);
        g.beginPath();
        g.ellipse(f.x, f.y + 3 * s, (down ? 62 : 44) * s * shrink, 13 * s * shrink, 0, 0, 7);
        g.fill();
        // 躺平的時候轉的是腰，要往下沉才貼得到地板
        g.translate(f.x, f.y + (down ? 34 * s : 0));
        g.scale(s, s);
        const t = time * 1.7 + b.id * 1.9;
        const calm = act < 0 ? 1 : 0.2;
        drawPuppet(g, b.role, b.dir, {
          ...b.pose,
          lean: b.pose.lean + Math.sin(t) * 0.03 * calm,
          nod: b.pose.nod + b.nod + Math.sin(t + 0.9) * 0.06 * calm,
          sway: b.sway + Math.sin(t * 0.8) * 0.5 * calm,
          arm: b.pose.arm + (b === hero ? 0 : Math.sin(time * 7 + b.id) * 0.05 * calm),
        }, s * dpr);
        g.restore();
      }
      if (!inAir) paint('smoke');
      paint('top');
      g.restore();
    },
  });
  onHover(box, (p) => {
    // 主角會往你這邊看
    if (act < 0) hero.dir = !p || Math.abs(p.x - sheet.width / 2) < 50 ? 2 : p.x < sheet.width / 2 ? 3 : 1;
  });
  onTap(box, tap);
  return { destroy: () => sheet.loop.destroy() };
}
