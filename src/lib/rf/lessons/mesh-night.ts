/**
 * 整區的最後一段：天黑，六課走過的地方一盞一盞亮起來，停一下，山下的手機響了，回覆再一路爬回稜線，天亮。
 * 隨時可以跳過；使用者關掉動態效果時直接到最後。
 *
 * 時間跟著地圖的迴圈走，地圖一離開畫面迴圈就停。所以：
 *   還沒演 → 訪客停在地圖前面才開始（wait），正在往下讀就等他回來，不硬拉
 *   演到一半地圖被捲走 → 當作跳過，馬上天亮。不然整頁就黑在那裡
 */
import { clamp, damp, ease } from '@/lib/kit/juice';
import { sound, type Voice } from '@/lib/kit/sound';
import { createAir } from '../map/air';
import { trail } from '../map/basemap';
import { ROUTE_SPOTS, type RfMap } from '../map/map';
import { toX, toY, type View } from '../map/view';
import { drawLamp, drawPath } from './mesh-view';

const LEG = 1.25;
/** 每一刻從第幾秒開始。字全部退場（bow）了才天亮，不然會和浮回來的面板疊在一起 */
const AT = (() => {
  const lamps = 1.6;
  const hush = lamps + LEG * 6;
  const text = hush + 1.5;
  const reply = text + 4.6;
  const answer = reply + 1.9;
  const bow = answer + 3.4;
  const dawn = bow + 0.65;
  return { lamps, hush, text, reply, answer, bow, dawn, end: dawn + 1.6 };
})();
const NOTES = ['A5', 'F#5', 'E5', 'D5', 'B4', 'A4'];

export interface NightOptions {
  map: RfMap;
  still: boolean;
  /** 山下收到了、回覆爬回稜線了 */
  arrived(): void;
  replied(): void;
  /** 整段結束。stayed 是 false 表示他沒看完就往下捲走了 */
  done(stayed: boolean): void;
}

/** 天亮要幾秒。人已經往下走的時候快一點，不要擋著他看字 */
const DUSK = { calm: 1.4, hurry: 0.35 };

export function createNight({ map, still, arrived, replied, done }: NightOptions) {
  const air = createAir();
  const stage = document.querySelector<HTMLElement>('.rf-stage')!;
  const tale = document.querySelector<HTMLElement>('#tale')!;
  const lines = [...tale.querySelectorAll<HTMLElement>('li')];
  const final = tale.querySelector<HTMLElement>('.final')!;
  const answer = tale.querySelector<HTMLElement>('.answer')!;
  const skip = tale.querySelector<HTMLButtonElement>('.skip')!;
  /** 六站在整條山徑上走到幾成 */
  const path = trail.flat().map(([x, y]) => ({ x, y }));
  // 直排時字放在地圖下面，所以蓋住整個第一屏，不只是地圖
  stage.append(tale);
  let t = -1;
  let dark = 0;
  let last = -1;
  let dusk = DUSK.calm;
  let drone: Voice[] = [];
  let talk = 0;
  let next: { after: number; go(): void; ok(): boolean } | null = null;
  let calm = 0;
  let lastY = scrollY;

  const passed = (when: number) => last < when && t >= when;
  /** 地圖露出幾成。比螢幕還高的時候，佔滿螢幕就算十成 */
  const shown = () => {
    const { top, bottom, height } = map.el.getBoundingClientRect();
    return (Math.min(bottom, innerHeight) - Math.max(top, 0)) / Math.min(height, innerHeight);
  };
  function setDusk(seconds: number) {
    dusk = seconds;
    stage.style.setProperty('--dusk', `${seconds}s`);
  }
  function finishNow(stayed = true) {
    if (t < 0) return;
    // 沒演到的部分，結果還是要留在手機上
    if (t < AT.text) arrived();
    if (t < AT.answer) replied();
    t = -1;
    if (still) dark = 0;
    drone.forEach((v) => v.stop(0.5));
    clearTimeout(talk);
    if (!stayed) setDusk(DUSK.hurry);
    stage.classList.remove('is-night');
    tale.hidden = true;
    done(stayed);
    map.touch();
  }
  skip.addEventListener('click', () => finishNow());
  new IntersectionObserver(
    () => {
      const left = shown();
      if (left < 0.7) finishNow(false);
      // 迴圈停了就沒有人把天色退完，回來的時候會先看到一張黑的地圖
      if (left <= 0 && t < 0 && dark) {
        dark = 0;
        map.touch();
        map.loop.step(0);
      }
    },
    { threshold: Array.from({ length: 11 }, (_, i) => i / 10) },
  ).observe(map.el);
  // 正在按東西就不算停下來
  for (const type of ['pointerdown', 'keydown'] as const) stage.addEventListener(type, () => (calm = 0), { capture: true, passive: true });

  const self = {
    get on() {
      return t >= 0;
    },
    get dark() {
      return dark;
    },
    /** 訪客停在地圖前面 seconds 秒，沒在捲也沒在按，就 go。ok 變成 false 就算了 */
    wait(seconds: number, go: () => void, ok: () => boolean = () => true) {
      next = { after: seconds, go, ok };
      calm = 0;
    },
    start() {
      t = 0;
      if (still) return finishNow();
      last = -1;
      setDusk(DUSK.calm);
      stage.classList.add('is-night');
      tale.hidden = false;
      tale.classList.remove('is-final', 'is-over');
      final.classList.remove('is-on');
      answer.classList.remove('is-on');
      lines.forEach((l) => l.classList.remove('is-on', 'is-now'));
      final.querySelector('.when')!.textContent = `已送達　${new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
      // 矮的手機放不下整個第一屏：地圖捲到最上面，字才有地方站
      if (stage.offsetHeight > innerHeight) map.el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      else stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      skip.focus({ preventScroll: true });
      drone = [
        sound.tone({ freq: 'D3', attack: 1.5, hold: AT.hush - 1.5, release: 1.6, gain: 0.1, type: 'triangle' }),
        sound.tone({ freq: 'A3', attack: 2.5, hold: AT.hush - 2.5, release: 1.4, gain: 0.06, type: 'sine' }),
      ];
    },
    tick(dt: number) {
      if (next && !next.ok()) next = null;
      if (next) {
        const here = shown() >= 0.8 && scrollY === lastY;
        calm = here ? calm + dt : 0;
        lastY = scrollY;
        if (here && calm >= next.after) {
          const { go } = next;
          next = null;
          go();
        }
      }
      const falling = t >= 0 && t < AT.dawn;
      dark = damp(dark, falling ? 1 : 0, falling ? 2.6 : 2.66 / dusk, dt);
      if (dark < 0.004) dark = 0;
      if (t < 0) return;
      last = t;
      t += dt;
      for (let i = 0; i < 6; i++) {
        if (!passed(AT.lamps + i * LEG)) continue;
        lines.forEach((l, k) => l.classList.toggle('is-now', k === i));
        lines[i].classList.add('is-on');
        sound.pluck(NOTES[i], { gain: 0.34, release: 1.6 });
      }
      if (passed(AT.hush)) lines.forEach((l) => l.classList.remove('is-now'));
      if (passed(AT.text)) {
        // 前面那一拍什麼聲音都沒有，這一聲才聽得見
        tale.classList.add('is-final');
        final.classList.add('is-on');
        air.arrived();
        arrived();
        talk = window.setTimeout(() => air.speak('wo3 zai4 zhe4 li3 , wo3 mei2 shi4', { pitch: 118, gain: 0.45 }), 500);
      }
      for (let i = 0; i < 6; i++) if (passed(AT.reply + 0.3 + i * 0.26)) sound.pluck(NOTES[5 - i], { gain: 0.26, release: 1 });
      if (passed(AT.answer)) {
        answer.classList.add('is-on');
        replied();
        sound.chord(['D4', 'F#4', 'A4', 'D5'], { strum: 0.06, gain: 0.16, type: 'triangle', release: 2 });
      }
      if (passed(AT.bow)) tale.classList.add('is-over');
      if (passed(AT.dawn)) stage.classList.remove('is-night');
      if (t >= AT.end) {
        finishNow();
      }
    },
    draw(ctx: CanvasRenderingContext2D, view: View) {
      if (!dark) return;
      // 邊上要黑到和頁面接得起來，中間留一點藍，看得到山
      const sky = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      sky.addColorStop(0, `rgba(26, 34, 78, ${(0.82 * dark).toFixed(3)})`);
      sky.addColorStop(0.6, `rgba(17, 23, 54, ${(0.9 * dark).toFixed(3)})`);
      sky.addColorStop(1, `rgba(11, 15, 38, ${dark.toFixed(3)})`);
      ctx.save();
      ctx.translate(view.width / 2, view.height / 2);
      ctx.scale(view.width * 0.56, view.height * 0.53);
      ctx.fillStyle = sky;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
      if (t < 0) return;
      const size = clamp(view.width / 60, 9, 18);
      const spots = ROUTE_SPOTS.map((p) => ({ x: toX(view, p.x), y: toY(view, p.y) }));
      const way = path.map((p) => ({ x: toX(view, p.x), y: toY(view, p.y) }));
      const legs = clamp((t - AT.lamps) / LEG, 0, 5);
      ctx.save();
      ctx.globalAlpha = dark;
      drawPath(ctx, way, share(way, spots, legs), clamp(view.width / 260, 2.4, 4.5));
      // 回覆：一點亮光從登山口爬回稜線
      const back = (t - AT.reply - 0.2) / (AT.answer - AT.reply - 0.2);
      spots.forEach((p, i) => {
        const lit = clamp((t - AT.lamps - i * LEG) / 0.5, 0, 1);
        const beat = back > 0 ? Math.exp(-(((1 - back) * 5 - i) ** 2) * 2.4) : 0;
        const home = i === 5 && t > AT.text ? 0.45 + 0.2 * Math.sin((t - AT.text) * 5) * Math.exp(-(t - AT.text) * 0.6) : 0;
        drawLamp(ctx, p.x, p.y, size * (1 + home + beat * 0.7), ease.outCubic(lit) * (0.8 + 0.2 * Math.sin(t * 3 + i)));
      });
      // 登山口貼著地圖下緣，最亮那盞的光要慢慢沒入黑裡，不能一刀切掉
      const rim = clamp(view.height - spots[5].y, 24, 60);
      const fade = ctx.createLinearGradient(0, view.height - rim, 0, view.height);
      fade.addColorStop(0, 'rgba(11, 15, 38, 0)');
      fade.addColorStop(1, 'rgb(11, 15, 38)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, view.height - rim, view.width, rim);
      ctx.restore();
    },
  };
  return self;
}

/** 走到第 legs 段（可以有小數）時，佔整條山徑長度的幾成 */
function share(way: { x: number; y: number }[], spots: { x: number; y: number }[], legs: number): number {
  const total: number[] = [0];
  for (let i = 1; i < way.length; i++) total.push(total[i - 1] + Math.hypot(way[i].x - way[i - 1].x, way[i].y - way[i - 1].y));
  const at = spots.map((s) => {
    let best = 0;
    for (let i = 1; i < way.length; i++) if (Math.hypot(way[i].x - s.x, way[i].y - s.y) < Math.hypot(way[best].x - s.x, way[best].y - s.y)) best = i;
    return total[best];
  });
  const k = Math.min(at.length - 2, Math.floor(legs));
  return (at[k] + (at[k + 1] - at[k]) * (legs - k)) / total[total.length - 1];
}
