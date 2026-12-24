/** 字模：五串鐵片。拖、點、方向鍵都能轉；也可以整塊換成打字的那一片 */
import { onDrag } from '@/lib/kit/input';
import { clamp, ease, lerp } from '@/lib/kit/juice';
import { DIGITS, FLOORS, ZONES, dialLabel, emptyDial, parseDial, type Dial } from '@/lib/parking/label';
import { layoutLabel, type Box, type Cell } from '@/lib/parking/layout';
import { drawFrame, drawLips, forgetTiles, glyphsIn, tile, type Glyph } from '@/lib/parking/art/plate';
import { advance, canvas as makeCanvas, type Ctx } from '@/lib/parking/art/letters';
import * as noise from '@/lib/parking/noises';

const WHEELS = [
  { name: '樓層', hint: '樓', items: FLOORS, loop: false },
  { name: '區', hint: '區', items: ZONES, loop: true },
  { name: '號碼第一個字', hint: '號', items: DIGITS, loop: true },
  { name: '號碼第二個字', hint: '號', items: DIGITS, loop: true },
  { name: '號碼第三個字', hint: '號', items: DIGITS, loop: true },
] as const;

/** 影子要多留的地方 */
const SPILL = 34;
const mod = (n: number, m: number) => ((n % m) + m) % m;
const valuesOf = (d: Dial) => [d.floor, d.zone, ...d.digits];

interface Wheel { pos: number; target: number; speed: number; held: boolean; last: number }

export interface PlateOptions {
  /** 使用者自己動了字模 */
  onTouch(): void;
  onChange(): void;
  /** 點了打字的那一片 */
  onText(): void;
}

export function createPlate(el: HTMLElement, options: PlateOptions) {
  const canvas = el.querySelector('canvas')!;
  const g = canvas.getContext('2d')! as Ctx;
  const handles = [...el.querySelectorAll<HTMLElement>('[role=spinbutton]')];
  const typed = el.querySelector<HTMLButtonElement>('.typed')!;

  let box: Box = { x: 0, y: 0, w: 1, h: 1 };
  let rim = 16, k = 1, wide = false;
  /** 整塊一片的字；空字串＝用轉的 */
  let sheet = '';
  /** 0 可以轉，1 夾緊準備噴 */
  let tight = 0;
  let raf = 0;
  const wheels: Wheel[] = WHEELS.map(({ items }) => { const at = (items as readonly string[]).indexOf(''); return { pos: at, target: at, speed: 0, held: false, last: at }; });

  const itemAt = (i: number, index: number) => {
    const { items, loop } = WHEELS[i];
    return loop ? items[mod(index, items.length)] : items[index];
  };
  const value = (i: number) => itemAt(i, Math.round(wheels[i].target)) ?? '';
  const dial = (): Dial => (sheet ? { ...parseDial(sheet) } : { ...emptyDial(), floor: value(0), zone: value(1), digits: [value(2), value(3), value(4)] });
  const label = () => (sheet === 'P' ? '' : sheet || dialLabel(dial()));

  /** 這塊板子最後會噴出來的字，座標相對於整格車位 */
  const cells = (): Cell[] => layoutLabel(label() || 'P', box, advance, dial().floor);

  /* ---- 每一串的位置：可以轉的時候、夾緊的時候 ---- */
  function openWindows(): Box[] {
    const { w, h } = box;
    const bar = rim * 0.55;
    if (wide) {
      const first = w * 0.36;
      return WHEELS.map((_, i) => (i ? { x: first + bar + ((w - first - bar) / 4) * (i - 1), y: 0, w: (w - first - bar) / 4, h } : { x: 0, y: 0, w: first, h }));
    }
    const top = h * 0.47;
    return WHEELS.map((_, i) => (i ? { x: (w / 4) * (i - 1), y: top + bar, w: w / 4, h: h - top - bar } : { x: 0, y: 0, w, h: top - bar }));
  }

  /** 夾緊之後每一串剛好蓋住自己的字，合起來是完整一片 */
  function tightWindows(): { windows: Box[]; glyphs: Glyph[][] } {
    const all = cells();
    const values = valuesOf(dial());
    const groups: Cell[][] = [];
    let at = 0;
    for (const v of values) { groups.push(all.slice(at, at + v.length)); at += v.length; }
    const edgeY = (line: number, bottom: boolean) => {
      const here = all.find((c) => c.line === line)!;
      const next = all.find((c) => c.line === line + (bottom ? 1 : -1));
      if (!next) return bottom ? box.y + box.h : box.y;
      return bottom ? (here.y + here.h + next.y) / 2 : (here.y + next.y + next.h) / 2;
    };
    const windows: Box[] = [];
    let x = 0, y = 0, h = box.h;
    groups.forEach((cellsHere, i) => {
      if (!cellsHere.length) { windows.push({ x, y, w: 0, h }); return; }
      const { line } = cellsHere[0];
      const mates = groups.filter((o) => o.length && o[0].line === line);
      const mine = mates.indexOf(cellsHere);
      const last = cellsHere[cellsHere.length - 1];
      const before = mates[mine - 1]?.at(-1), after = mates[mine + 1]?.[0];
      const x0 = before ? (before.x + before.w + cellsHere[0].x) / 2 : box.x;
      const x1 = after ? (last.x + last.w + after.x) / 2 : box.x + box.w;
      const y0 = edgeY(line, false), y1 = edgeY(line, true);
      windows[i] = { x: x0 - box.x, y: y0 - box.y, w: x1 - x0, h: y1 - y0 };
      x = x1 - box.x; y = y0 - box.y; h = y1 - y0;
    });
    return { windows, glyphs: groups.map((list, i) => list.map(({ ch, x: cx, y: cy, w, h: ch2 }) => ({ ch, x: (cx - box.x - windows[i].x) * k, y: (cy - box.y - windows[i].y) * k, w: w * k, h: ch2 * k }))) };
  }

  /* ---- 畫 ---- */
  let frame: { key: string; image: HTMLCanvasElement } | undefined;
  function framed(windows: Box[], arrows: boolean) {
    const key = JSON.stringify([windows.map((b) => [Math.round(b.x * 2), Math.round(b.y * 2), Math.round(b.w * 2), Math.round(b.h * 2)]), rim, k, box.w, box.h, arrows]);
    if (frame?.key !== key) {
      const image = makeCanvas(canvas.width, canvas.height);
      const f = image.getContext('2d')! as Ctx;
      f.translate(SPILL * k, SPILL * k);
      drawFrame(f, (box.w + rim * 2) * k, (box.h + rim * 2) * k, rim * k, windows.filter((b) => b.w > 1).map((b) => ({ x: (rim + b.x) * k, y: (rim + b.y) * k, w: b.w * k, h: b.h * k })), k, arrows);
      frame = { key, image };
    }
    return frame.image;
  }

  function draw() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    const at = (b: Box): Box => ({ x: Math.round((SPILL + rim + b.x) * k), y: Math.round((SPILL + rim + b.y) * k), w: Math.round(b.w * k), h: Math.round(b.h * k) });
    let holes: Box[];

    if (sheet) {
      const whole = { x: 0, y: 0, w: box.w, h: box.h };
      const b = at(whole);
      g.drawImage(framed([whole], false), 0, 0);
      const glyphs = cells().map((c) => ({ ch: c.ch, x: (c.x - box.x) * k, y: (c.y - box.y) * k, w: c.w * k, h: c.h * k }));
      g.drawImage(tile(`sheet:${sheet}`, b.w, b.h, k, glyphs), b.x, b.y);
      holes = [b];
    } else {
      const loose = openWindows();
      const closing = tight > 0 ? tightWindows() : null;
      const windows = closing ? loose.map((a, i) => ({ x: lerp(a.x, closing.windows[i].x, tight), y: lerp(a.y, closing.windows[i].y, tight), w: lerp(a.w, closing.windows[i].w, tight), h: lerp(a.h, closing.windows[i].h, tight) })) : loose;
      g.drawImage(framed(windows, tight === 0), 0, 0);
      holes = windows.map(at);
      wheels.forEach((wheel, i) => {
        const b = holes[i];
        if (b.w < 2) return;
        const peek = Math.round(b.h * 0.085 * (1 - tight));
        const pitch = b.h - peek * 2;
        const base = Math.round(wheel.pos);
        g.save();
        g.beginPath();
        g.rect(b.x, b.y, b.w, b.h);
        g.clip();
        for (let d = tight ? 0 : -1; d <= (tight ? 0 : 1); d++) {
          const item = itemAt(i, base + d);
          const y = b.y + peek + Math.round((base + d - wheel.pos) * pitch);
          if (closing) {
            const f = closing.windows[i], fw = Math.max(2, f.w * k), fh = Math.max(2, f.h * k);
            g.drawImage(tile(`tight:${item}`, fw, fh, k, closing.glyphs[i]), b.x, b.y, b.w, b.h);
          } else if (item === undefined) {
            g.fillStyle = '#4c4b56';
            g.fillRect(b.x, y, b.w, pitch);
          } else {
            g.drawImage(tile(item || '-', b.w, pitch, k, item ? glyphsIn(item, b.w, pitch) : [], item ? '' : WHEELS[i].hint), b.x, y);
          }
        }
        drawLips(g, b, peek * 1.3);
        g.restore();
      });
    }
    // 洞裡看到的地面在陰影裡
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = 'rgba(8,6,14,.42)';
    for (const b of holes) g.fillRect(b.x, b.y, b.w, b.h);
    g.globalCompositeOperation = 'source-over';
  }

  /* ---- 轉 ---- */
  let before = 0;
  function tick(now: number) {
    const dt = Math.min(0.033, (now - before) / 1000 || 0.016);
    before = now;
    let moving = false;
    for (const w of wheels) {
      if (!w.held) {
        const pull = (w.target - w.pos) * 260 - w.speed * 25;
        w.speed += pull * dt;
        w.pos += w.speed * dt;
        if (Math.abs(w.target - w.pos) < 0.003 && Math.abs(w.speed) < 0.05) { w.pos = w.target; w.speed = 0; } else moving = true;
      } else moving = true;
      const at = Math.round(w.pos);
      if (at !== w.last) { noise.slide(at < w.last); w.last = at; }
    }
    draw();
    raf = moving ? requestAnimationFrame(tick) : 0;
  }
  const wake = () => { if (!raf) { before = performance.now(); raf = requestAnimationFrame(tick); } };

  const limit = (i: number, n: number) => (WHEELS[i].loop ? n : clamp(n, 0, WHEELS[i].items.length - 1));
  function aim(i: number, index: number) {
    wheels[i].target = limit(i, index);
    describe();
    wake();
  }
  /** 轉到某個值，走最近的那邊 */
  function aimAt(i: number, item: string) {
    const { items, loop } = WHEELS[i];
    const index = (items as readonly string[]).indexOf(item);
    if (!loop) return aim(i, index);
    const from = Math.round(wheels[i].target), ahead = mod(index - from, items.length);
    aim(i, from + (ahead > items.length / 2 ? ahead - items.length : ahead));
  }

  function describe() {
    handles.forEach((h, i) => {
      const v = value(i);
      h.setAttribute('aria-valuenow', String(mod(Math.round(wheels[i].target), WHEELS[i].items.length)));
      h.setAttribute('aria-valuetext', v || '不寫');
    });
    el.toggleAttribute('data-sheet', !!sheet);
    typed.setAttribute('aria-label', `改字：${label()}`);
  }

  handles.forEach((h, i) => {
    const wheel = wheels[i];
    h.setAttribute('aria-label', WHEELS[i].name);
    h.setAttribute('aria-valuemin', '0');
    h.setAttribute('aria-valuemax', String(WHEELS[i].items.length - 1));
    let trail: { t: number; y: number }[] = [];
    onDrag(h, {
      start(p) {
        options.onTouch();
        wheel.held = true;
        wheel.speed = 0;
        trail = [{ t: p.event.timeStamp, y: p.y }];
        wake();
      },
      move(p) {
        const { items, loop } = WHEELS[i];
        let next = wheel.pos - p.dy / (h.clientHeight * 0.83);
        // 到頂到底拉得動一點點，放手彈回來
        if (!loop && (next < 0 || next > items.length - 1)) next = wheel.pos - (p.dy / h.clientHeight) * 0.25;
        wheel.pos = next;
        trail = [...trail.filter((q) => p.event.timeStamp - q.t < 90), { t: p.event.timeStamp, y: p.y }];
      },
      end(p) {
        wheel.held = false;
        const tapped = Math.hypot(p.x - p.startX, p.y - p.startY) < 7;
        if (tapped) aim(i, Math.round(wheel.target) + (p.y < h.clientHeight * 0.38 ? -1 : 1));
        else {
          const first = trail[0], span = Math.max(16, p.event.timeStamp - first.t);
          const speed = (-(p.y - first.y) / span) * 1000 / h.clientHeight;
          wheel.speed = clamp(speed, -14, 14);
          aim(i, Math.round(wheel.pos + clamp(speed * 0.24, -5, 5)));
        }
        options.onChange();
      },
    });
    // 游標停在上面捲頁不能被攔住，點過（有焦點）才用滾輪轉
    let rolled = 0;
    h.addEventListener('wheel', (event) => {
      if (document.activeElement !== h || event.ctrlKey) return;
      event.preventDefault();
      rolled += event.deltaMode ? event.deltaY * 30 : event.deltaY;
      const steps = Math.trunc(rolled / 55);
      if (!steps) return;
      rolled -= steps * 55;
      options.onTouch();
      aim(i, Math.round(wheel.target) + steps);
      options.onChange();
    }, { passive: false });
    h.addEventListener('keydown', (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const move = ({ ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 } as Record<string, number>)[event.key];
      const key = event.key.toUpperCase();
      if (move) { options.onTouch(); aim(i, Math.round(wheels[i].target) + move); }
      else if (event.key === 'Backspace' || event.key === 'Delete') { options.onTouch(); aimAt(i, ''); }
      else if (i && (WHEELS[i].items as readonly string[]).includes(key)) { options.onTouch(); aimAt(i, key); handles[i + 1]?.focus(); }
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') handles[i + (event.key === 'ArrowLeft' ? -1 : 1)]?.focus();
      else return;
      event.preventDefault();
      event.stopPropagation();
      options.onChange();
    });
  });
  typed.addEventListener('click', () => options.onText());

  return {
    el,
    canvas,
    place(next: Box, nextRim: number, scale: number) {
      box = next; rim = nextRim; k = scale;
      // 五串鐵片的排法跟噴出來的一樣：一般的車位號碼在這塊地上排一行還是兩行
      wide = layoutLabel('B2 C17', box, advance, 'B2').every((cell) => cell.line === 0);
      const w = box.w + (rim + SPILL) * 2, h = box.h + (rim + SPILL) * 2;
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
      Object.assign(el.style, { left: `${box.x - rim - SPILL}px`, top: `${box.y - rim - SPILL}px`, width: `${w}px`, height: `${h}px` });
      openWindows().forEach((b, i) => Object.assign(handles[i].style, { left: `${SPILL + rim + b.x}px`, top: `${SPILL + rim + b.y}px`, width: `${b.w}px`, height: `${b.h}px` }));
      Object.assign(typed.style, { left: `${SPILL + rim}px`, top: `${SPILL + rim}px`, width: `${box.w}px`, height: `${box.h}px` });
      draw();
    },
    /** 字型換了，量過的都不算 */
    refresh() { forgetTiles(); frame = undefined; draw(); },
    get label() { return label(); },
    /** 現在是打字的那一片，不是用轉的 */
    get typed() { return !!sheet && sheet !== 'P'; },
    get dial() { return dial(); },
    cells,
    /** still：直接跳過去，不轉 */
    set(next: Dial, still = false) {
      sheet = next.text ? dialLabel(next) : '';
      if (!sheet) valuesOf(next).forEach((v, i) => aimAt(i, v));
      if (still) for (const w of wheels) { w.pos = w.target; w.speed = 0; w.last = Math.round(w.pos); }
      describe();
      draw();
    },
    turn: (i: number, item: string) => aimAt(i, item),
    /** 沒有要寫字：換成一塊挖了 P 的板子 */
    blank() { sheet = 'P'; describe(); draw(); },
    async clamp(ms: number, signal?: AbortSignal) {
      cancelAnimationFrame(raf); raf = 0;
      for (const w of wheels) { w.pos = w.target; w.held = false; }
      if (sheet) return;
      noise.clamp();
      const start = performance.now();
      while (tight < 1 && !signal?.aborted) {
        const now = await new Promise<number>(requestAnimationFrame);
        tight = ease.outCubic(clamp((now - start) / Math.max(1, ms), 0, 1));
        draw();
      }
    },
    open() { tight = 0; if (sheet === 'P') sheet = ''; describe(); draw(); },
    /** 噴到鐵板上的漆，座標相對於整格車位 */
    stain(image: HTMLCanvasElement, x: number, y: number) {
      g.globalCompositeOperation = 'source-atop';
      g.drawImage(image, (x - box.x + rim + SPILL) * k - image.width / 2, (y - box.y + rim + SPILL) * k - image.height / 2);
      g.globalCompositeOperation = 'source-over';
    },
  };
}
export type Plate = ReturnType<typeof createPlate>;
