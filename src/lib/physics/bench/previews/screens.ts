/**
 * 首頁八台機器會動的部分。模型在 models.ts，這裡只負責時間與畫圖；
 * 座標和 art.ts 的外殼同一組。面板上有旋鈕的（art.ts 的 dials），轉了會叫 tune。
 */
import { createRng } from '@/lib/kit/rng';
import { clamp, damp, lerp } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { BEAM, glowDot, glowStroke, graticule, tube } from '../phosphor';
import { SPOT, type MachineId } from './art';
import { bellRound, FigureEight, HANDOVER, Ising, landPhoton, pushLeft, RingRoad, ROAD, SLIT, spreadK, tunnelChance, type BellRound } from './models';

type G = CanvasRenderingContext2D;

export interface Screen {
  /** 現在的主角才出聲，八台一起響會變成菜市場 */
  live: boolean;
  /** 開著的時候每一步叫一次 */
  update(dt: number): void;
  /** warm 0 關、1 開好了。關著也要畫（擺垂著、帶盤停著） */
  draw(g: G, warm: number): void;
  /** 訪客轉了哪一顆旋鈕（art.ts 裡的 name） */
  tune?(name: string, value: number): void;
}

const mono = (size: number, weight = 700) => `${weight} ${size}px 'B612 Mono', ui-monospace, Menlo, monospace`;
const TAU = Math.PI * 2;

/** 離屏畫布：底片、磁區這種累積的東西 */
function offscreen(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, g: canvas.getContext('2d')! };
}

/* ---------------- 耦合振子 ---------------- */

class Coupled implements Screen {
  live = false;
  private t = 0;
  private swing = 0;
  /** 兩筆的墨水：每一段都是真的算出來的位置，開關機也會留在紙上 */
  private ink: [number, number][] = [];
  private owed = 0;

  update(dt: number) {
    this.t += dt * 4;
    this.swing = damp(this.swing, 1, 3, dt);
    this.owed += dt;
    while (this.owed > 1 / 60) {
      this.owed -= 1 / 60;
      const [a, b] = pushLeft(this.t);
      this.ink.unshift([a * this.swing, b * this.swing]);
      if (this.ink.length > 480) this.ink.pop();
    }
    if (this.live && Math.abs(Math.sin(this.t * 1.32)) < 0.08) sound.noise({ id: 'pen', gap: 160, release: 0.11, gain: 0.035, filter: { type: 'bandpass', freq: 2600, q: 2 } });
  }

  draw(g: G, warm: number) {
    const { paper, pivots, bar, rod } = SPOT['physics-coupled-oscillator'];
    if (warm <= 0) this.swing *= 0.985;
    const now = pushLeft(this.t).map((v) => v * this.swing);
    const bob = pivots.map((x, i) => {
      const angle = now[i] * 0.3;
      return { x: x + Math.sin(angle) * rod, y: bar + Math.cos(angle) * rod, sx: x + Math.sin(angle) * rod * 0.62, sy: bar + Math.cos(angle) * rod * 0.62 };
    });
    // 中間那條彈簧
    g.strokeStyle = '#6a665a';
    g.lineWidth = 2;
    g.beginPath();
    const [a, b] = bob;
    g.moveTo(a.sx, a.sy);
    for (let i = 1; i < 24; i++) g.lineTo(lerp(a.sx, b.sx, i / 24), lerp(a.sy, b.sy, i / 24) + (i > 2 && i < 22 ? (i % 2 ? -5 : 5) : 0));
    g.lineTo(b.sx, b.sy);
    g.stroke();
    bob.forEach((p, i) => {
      g.strokeStyle = '#3a382f';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(pivots[i], bar);
      g.lineTo(p.x, p.y);
      g.stroke();
      const color = i ? '#1f4f8c' : '#c02b18';
      for (const [r, fill] of [[17, '#0003'], [15, color]] as const) {
        g.fillStyle = fill;
        g.beginPath();
        g.arc(p.x + (r - 15), p.y + (r - 15) * 2, r > 15 ? 15 : r, 0, TAU);
        g.fill();
      }
      g.strokeStyle = 'rgb(255 255 255 / .6)';
      g.lineWidth = 2.6;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(p.x, p.y, 10, Math.PI * 1.05, Math.PI * 1.45);
      g.stroke();
    });

    // 紙：從上面進、往下走，兩支筆固定在上緣
    g.save();
    g.beginPath();
    g.rect(paper.x, paper.y, paper.w, paper.h);
    g.clip();
    const roll = (this.t * 11) % 14;
    g.strokeStyle = '#e2b98f';
    g.lineWidth = 0.8;
    g.beginPath();
    for (let y = roll - 14; y < paper.h; y += 14) {
      g.moveTo(paper.x, paper.y + y);
      g.lineTo(paper.x + paper.w, paper.y + y);
    }
    for (let x = 13; x < paper.w; x += 25) {
      g.moveTo(paper.x + x, paper.y);
      g.lineTo(paper.x + x, paper.y + paper.h);
    }
    g.stroke();
    const mid = [paper.x + paper.w * 0.27, paper.x + paper.w * 0.73];
    const top = paper.y + 17;
    mid.forEach((x, pen) => {
      g.strokeStyle = pen ? '#1f4f8c' : '#c02b18';
      g.lineWidth = 1.9;
      g.lineJoin = 'round';
      g.beginPath();
      this.ink.forEach((v, i) => g.lineTo(x + v[pen] * 46, top + i * 0.62));
      g.stroke();
    });
    g.fillStyle = 'rgb(0 0 0 / .2)';
    g.fillRect(paper.x, paper.y, paper.w, 6);
    mid.forEach((x, pen) => {
      const tip = x + now[pen] * 46;
      g.strokeStyle = '#2b2a23';
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(x, paper.y - 8);
      g.lineTo(tip, top);
      g.stroke();
      g.fillStyle = pen ? '#1f4f8c' : '#c02b18';
      g.beginPath();
      g.arc(tip, top, 4, 0, TAU);
      g.fill();
    });
    g.restore();
  }

  /** 截圖與減少動態時：直接跳到一次交棒剛走完，紙上看得到一整個鼓起又縮下去 */
  settle() {
    this.t = HANDOVER * 0.4;
    this.swing = 1;
    for (let i = 0; i < 420; i++) this.update(1 / 60);
  }
}

/* ---------------- 易辛模型 ---------------- */

class IsingView implements Screen {
  live = false;
  private grid = new Ising(84, createRng(20));
  private film = offscreen(84, 84);
  private pixels = this.film.g.createImageData(84, 84);
  private clock = 0;

  /** 降溫、放著看它長、再加熱打散，一輪 30 秒 */
  private heat() {
    const c = this.clock % 30;
    if (c < 1.5) return lerp(3.6, 1.7, c / 1.5);
    if (c < 25) return 1.7;
    return c < 27 ? lerp(1.7, 3.6, (c - 25) / 2) : 3.6;
  }

  update(dt: number) {
    this.clock += dt;
    this.grid.t = this.heat();
    const before = Math.abs(this.grid.magnetization);
    this.grid.sweep(dt * 20);
    if (this.live && Math.abs(this.grid.magnetization) > before + 0.002) sound.tone({ id: 'ising', gap: 90, freq: 180 + Math.abs(this.grid.magnetization) * 420, type: 'triangle', release: 0.12, gain: 0.045 });
  }

  draw(g: G, warm: number) {
    const { eye, glass } = SPOT['physics-ising'];
    if (warm > 0) {
      const { data } = this.pixels;
      const { spins } = this.grid;
      for (let i = 0; i < spins.length; i++) {
        const up = spins[i] > 0;
        data[i * 4] = up ? 246 : 128;
        data[i * 4 + 1] = up ? 214 : 34;
        data[i * 4 + 2] = up ? 200 : 84;
        data[i * 4 + 3] = 255;
      }
      this.film.g.putImageData(this.pixels, 0, 0);
      g.save();
      g.beginPath();
      g.arc(eye.x, eye.y, eye.r, 0, TAU);
      g.clip();
      g.globalAlpha = clamp(warm * 1.4, 0, 1);
      g.imageSmoothingEnabled = false;
      g.drawImage(this.film.canvas, eye.x - eye.r, eye.y - eye.r, eye.r * 2, eye.r * 2);
      // 目鏡邊緣自然暗下去
      const dim = g.createRadialGradient(eye.x, eye.y, eye.r * 0.62, eye.x, eye.y, eye.r);
      dim.addColorStop(0, 'rgb(20 4 12 / 0)');
      dim.addColorStop(1, 'rgb(20 4 12 / .72)');
      g.fillStyle = dim;
      g.fillRect(eye.x - eye.r, eye.y - eye.r, eye.r * 2, eye.r * 2);
      g.restore();
    }
    const level = warm > 0 ? (this.heat() - 1.2) / 2.6 : 0.42;
    g.fillStyle = '#b8281a';
    g.fillRect(glass.x, glass.y + 1.5, 10 + (glass.w - 12) * clamp(level, 0, 1), glass.h - 3);
  }

  settle() {
    this.clock = 1.5;
    this.grid.t = 1.7;
    this.grid.sweep(95);
    this.clock = 8;
  }
}

/* ---------------- 測不準 ---------------- */

class Tape implements Screen {
  live = false;
  private clock = 0;
  private turn = 0;
  /** 帶子跑多快。放快一倍，聲音短一半、音高高一倍，頻寬也寬一倍 */
  private speed = 1;
  private goal = 1;

  tune(_: string, value: number) {
    this.goal = 2 ** ((value - 5) / 10);
  }

  /** 剪得多短：寬 → 窄 → 寬，一輪 9 秒 */
  private sigma() {
    const c = 0.5 - 0.5 * Math.cos((this.clock / 9) * TAU);
    return (1.7 * (0.16 / 1.7) ** c) / this.speed;
  }

  update(dt: number) {
    this.clock += dt;
    this.speed = damp(this.speed, this.goal, 6, dt);
    this.turn += dt * 2.2 * this.speed ** 2;
    if (this.live) sound.tone({ id: 'tape', gap: 620, freq: 440 * this.speed, attack: 0.012, hold: 0.32 * this.sigma(), release: 0.05 + 0.1 * this.sigma(), gain: 0.07 });
  }

  draw(g: G, warm: number) {
    const { reels, r, crt } = SPOT['physics-uncertainty'];
    // 磁帶：左盤 → 磁頭 → 右盤
    g.strokeStyle = '#4a2d1c';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(reels[0][0] - 20, reels[0][1] + r - 12);
    g.lineTo(166, 141);
    g.lineTo(234, 141);
    g.lineTo(reels[1][0] + 20, reels[1][1] + r - 12);
    g.stroke();
    reels.forEach(([x, y], i) => {
      g.save();
      g.translate(x, y);
      g.fillStyle = 'rgb(0 0 0 / .24)';
      g.beginPath();
      g.arc(2, 5, r, 0, TAU);
      g.fill();
      g.fillStyle = '#cfcabd';
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
      g.fillStyle = '#4a2d1c';
      g.beginPath();
      g.arc(0, 0, i ? 36 : 50, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgb(255 255 255 / .1)';
      g.lineWidth = 1;
      for (let k = 26; k < (i ? 36 : 50); k += 4) {
        g.beginPath();
        g.arc(0, 0, k, 0, TAU);
        g.stroke();
      }
      g.rotate(this.turn * (i ? 1.25 : 0.95));
      // 盤面三個開口，露出裡面的帶子；轉起來才看得出在轉
      g.fillStyle = '#e8e3d5';
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      for (let k = 0; k < 3; k++) {
        const a = (k * TAU) / 3;
        g.moveTo(Math.cos(a + 0.18) * 24, Math.sin(a + 0.18) * 24);
        g.arc(0, 0, 53, a + 0.12, a + TAU / 3 - 0.42);
        g.arc(0, 0, 24, a + TAU / 3 - 0.5, a + 0.18, true);
        g.closePath();
      }
      g.fill('evenodd');
      g.fillStyle = '#c02b18';
      g.beginPath();
      g.arc(0, 0, 11, 0, TAU);
      g.fill();
      g.fillStyle = '#e8e3d5';
      for (let k = 0; k < 3; k++) {
        g.rotate(TAU / 3);
        g.fillRect(-1.6, -9, 3.2, 6);
      }
      g.restore();
      g.strokeStyle = 'rgb(0 0 0 / .4)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.stroke();
      g.strokeStyle = 'rgb(255 255 255 / .75)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, r - 1.6, Math.PI * 1.02, Math.PI * 1.55);
      g.stroke();
    });

    tube(g, crt, warm, () => {
      graticule(g, crt.x, crt.y, crt.w, crt.h, 12, 3);
      const s = this.sigma();
      const { speed } = this;
      const half = crt.w / 2;
      const base = crt.y + crt.h / 2;
      // 左半：留下的聲音
      glowStroke(g, () => {
        for (let i = 0; i <= 140; i++) {
          const u = (i / 140 - 0.5) * 9;
          g.lineTo(crt.x + 6 + (i / 140) * (half - 14), base - Math.exp(-(u * u) / (4 * s * s)) * Math.cos(u * 9 * speed) * 25);
        }
      }, BEAM, 1.6);
      // 右半：它是哪個音，越右邊越高。兩邊寬度相乘固定
      const k = spreadK(s);
      glowStroke(g, () => {
        for (let i = 0; i <= 140; i++) {
          const q = (i / 140 - 0.5) * 12 - 9 * (speed - 1);
          g.lineTo(crt.x + half + 8 + (i / 140) * (half - 14), crt.y + crt.h - 9 - Math.exp(-(q * q) / (4 * k * k)) ** 2 * 45);
        }
      }, '#ffcf6e', 1.8);
    });
  }

  settle() {
    this.clock = 1.9;
    this.turn = 0.7;
  }
}

/* ---------------- 雙狹縫 ---------------- */

class Slit implements Screen {
  live = false;
  private rng = createRng(8);
  private film = offscreen(576, 256);
  private clock = 0;
  private owed = 0;
  private fresh: { x: number; y: number; age: number }[] = [];
  count = 0;

  update(dt: number) {
    this.clock += dt;
    if (this.clock > 24) {
      this.film.g.clearRect(0, 0, 576, 256);
      this.clock = this.count = this.owed = 0;
    }
    // 一開始一秒兩三顆，看得清楚是一顆一顆；十秒後快到數不清
    if (this.clock < 19) this.owed += dt * Math.min(900, 2.4 * Math.exp(this.clock * 0.46));
    for (; this.owed >= 1; this.owed--) this.land();
    for (const f of this.fresh) f.age += dt;
    this.fresh = this.fresh.filter((f) => f.age < 0.45);
  }

  private land() {
    const x = 288 + (landPhoton(this.rng) / SLIT.half) * 288;
    const y = 8 + this.rng.next() * 240;
    this.count++;
    const { g } = this.film;
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgb(255 190 40 / .62)';
    g.beginPath();
    g.arc(x, y, 1.9, 0, TAU);
    g.fill();
    if (this.fresh.length < 30) this.fresh.push({ x: x / 2, y: y / 2, age: 0 });
    if (this.live) sound.click({ id: 'photon', gap: 42, freq: 2900 + this.rng.next() * 900, gain: 0.07 });
  }

  draw(g: G, warm: number) {
    const { film, count, lamp } = SPOT['physics-double-slit'];
    if (warm > 0) {
      g.save();
      g.beginPath();
      g.rect(film.x, film.y, film.w, film.h);
      g.clip();
      g.globalAlpha = clamp(warm * 1.5, 0, 1);
      // 安全燈從右上照下來
      const red = g.createRadialGradient(lamp.x - 20, film.y - 14, 10, lamp.x - 20, film.y, 330);
      red.addColorStop(0, 'rgb(150 22 8 / .85)');
      red.addColorStop(1, 'rgb(60 6 4 / .32)');
      g.fillStyle = red;
      g.fillRect(film.x, film.y, film.w, film.h);
      g.globalCompositeOperation = 'lighter';
      g.drawImage(this.film.canvas, film.x, film.y, film.w, film.h);
      for (const f of this.fresh) {
        g.globalAlpha = 1 - f.age / 0.45;
        glowDot(g, film.x + f.x, film.y + f.y, 1.6 + f.age * 3, '#ffd166', 1.4);
      }
      g.restore();
      g.save();
      g.globalAlpha = clamp(warm, 0, 1);
      glowDot(g, lamp.x, lamp.y + 3, 14, '#ff3a1c', 1.5);
      g.restore();
    }
    g.fillStyle = warm > 0.5 ? '#ffcf6e' : '#4b3d22';
    g.font = mono(17);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(warm > 0.5 ? String(this.count).padStart(5, '0') : '-----', count.x + count.w / 2, count.y + count.h / 2 + 1);
  }

  settle() {
    for (let i = 0; i < 60 * 17; i++) this.update(1 / 60);
    this.fresh = [];
  }
}

/* ---------------- 穿隧 ---------------- */

/** 十五次大約過一次，等得到又不會太常發生 */
const LEAK = tunnelChance(2, 3, 1.4);

class Wall implements Screen {
  live = false;
  private rng = createRng(41);
  private hits = 0;
  private through = 0;
  /** 這一顆走到哪：0 出發、1 撞牆、2 消失 */
  private p = 0;
  private lucky = false;
  private glow = 0;
  private flip = [1, 1];

  update(dt: number) {
    const before = this.p;
    this.p += dt * 1.9;
    this.glow = Math.max(0, this.glow - dt * 1.4);
    this.flip = this.flip.map((f) => Math.min(1, f + dt * 7));
    if (before < 1 && this.p >= 1) {
      this.hits++;
      this.flip[0] = 0;
      this.lucky = this.rng.chance(LEAK);
      if (this.live) sound.thud({ id: 'wall', freq: 120, gain: 0.3, release: 0.09 });
      if (this.lucky) {
        this.through++;
        this.flip[1] = 0;
        this.glow = 1;
        if (this.live) sound.tone({ id: 'lucky', freq: 'E6', release: 0.7, gain: 0.16, delay: 0.05 });
      }
    }
    if (this.p >= 2) {
      this.p = 0;
      if (this.hits >= 999) this.hits = this.through = 0;
    }
  }

  private reel(g: G, b: { x: number; y: number; w: number; h: number }, value: number, digits: number, flip: number, on: boolean) {
    const w = b.w / digits;
    const now = String(value).padStart(digits, '0');
    const old = String(Math.max(0, value - 1)).padStart(digits, '0');
    g.font = mono(b.h * 0.78);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < digits; i++) {
      const x = b.x + i * w;
      const mid = b.y + b.h / 2;
      const card = (text: string, clip: 'top' | 'bottom', squash = 1) => {
        g.save();
        g.translate(0, mid);
        g.scale(1, squash);
        g.beginPath();
        g.rect(x + 1.5, clip === 'top' ? -b.h / 2 + 1 : 0.8, w - 3, b.h / 2 - 1.8);
        g.clip();
        g.fillStyle = clip === 'top' ? '#2e2d26' : '#25241e';
        g.fillRect(x, -b.h / 2, w, b.h);
        g.fillStyle = on ? '#fbf3dc' : '#77715f';
        g.fillText(text, x + w / 2, 2);
        g.restore();
      };
      // 上半先倒下來，再換成新數字的下半
      const moving = flip < 1 && now[i] !== old[i];
      card(now[i], 'top');
      card(moving ? old[i] : now[i], 'bottom');
      if (moving) flip < 0.5 ? card(old[i], 'top', 1 - flip * 2) : card(now[i], 'bottom', flip * 2 - 1);
    }
  }

  draw(g: G, warm: number) {
    const { left, right, track, wall, lamp } = SPOT['physics-tunneling'];
    const on = warm > 0.3;
    this.reel(g, left, this.hits, 3, this.flip[0], on);
    this.reel(g, right, this.through, 3, this.flip[1], on);
    const face = wall.x - 9;
    const goes = this.lucky && this.p > 1;
    const out = this.p - 1;
    // 粒子到牆前是一顆；撞上之後，不是彈回來就是整顆出現在另一邊，不會分成兩半
    const x = this.p < 1 ? lerp(10, face, this.p) : goes ? lerp(wall.x + wall.w + 9, 392, out) : lerp(face, 10, out);
    if (on) {
      g.save();
      g.globalAlpha = this.p < 0.12 ? this.p / 0.12 : out > 0.8 ? (1 - out) * 5 : 1;
      g.fillStyle = '#0003';
      g.beginPath();
      g.arc(x + 2, track + 2.4, 9, 0, TAU);
      g.fill();
      g.fillStyle = goes ? '#2fd07a' : '#f0ead9';
      g.beginPath();
      g.arc(x, track, 9, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgb(0 0 0 / .5)';
      g.lineWidth = 1.4;
      g.stroke();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x - 3, track - 3, 2.4, 0, TAU);
      g.fill();
      g.restore();
    }
    g.fillStyle = '#3a382f';
    g.beginPath();
    g.arc(lamp.x - 6, lamp.y - 6, 8, 0, TAU);
    g.fill();
    g.fillStyle = '#173f28';
    g.beginPath();
    g.arc(lamp.x - 6, lamp.y - 6, 5.6, 0, TAU);
    g.fill();
    if (on && this.glow > 0) {
      g.save();
      g.globalAlpha = this.glow;
      glowDot(g, lamp.x - 6, lamp.y - 6, 6, '#4dff95', 1.8);
      g.restore();
    }
  }

  settle() {
    for (let i = 0; i < 60 * 64; i++) this.update(1 / 60);
    while (!(this.lucky && this.p > 1.3 && this.p < 1.6)) this.update(1 / 60);
    this.glow = 1;
  }
}

/* ---------------- 貝爾 ---------------- */

class Booths implements Screen {
  live = false;
  private rng = createRng(3);
  private round: BellRound = bellRound(this.rng);
  private clock = 0;
  private wins = 0;
  private rounds = 0;
  private told = false;

  update(dt: number) {
    this.clock += dt * 1.7;
    if (!this.told && this.clock > 0.45) {
      this.told = true;
      this.rounds++;
      this.wins += +this.round.win;
      if (this.live) {
        sound.tone({ id: 'bell-a', freq: this.round.a ? 520 : 390, release: 0.12, gain: 0.08, pan: -0.7 });
        sound.tone({ id: 'bell-b', freq: this.round.b ? 520 : 390, release: 0.12, gain: 0.08, pan: 0.7, delay: 0.02 });
      }
    }
    if (this.clock > 1) {
      this.clock = 0;
      this.told = false;
      this.round = bellRound(this.rng);
      // 只看最近的樣子就好，但要夠多回合數字才穩
      if (this.rounds >= 999) this.rounds = this.wins = 0;
    }
  }

  draw(g: G, warm: number) {
    const { a, b, dome, board } = SPOT['physics-bell'];
    const on = warm > 0.3;
    const { round } = this;
    const lampAt = (x: number, y: number, r: number, lit: string | null, off: string) => {
      g.fillStyle = '#1b1a15';
      g.beginPath();
      g.arc(x, y, r + 3, 0, TAU);
      g.fill();
      g.fillStyle = off;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      if (lit) glowDot(g, x, y, r, lit, 1.5);
      g.strokeStyle = 'rgb(255 255 255 / .6)';
      g.lineWidth = 2;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(x, y, r * 0.66, Math.PI * 1.05, Math.PI * 1.45);
      g.stroke();
    };
    for (const [x, ask, says] of [[a, round.askA, round.a], [b, round.askB, round.b]] as const) {
      lampAt(x, dome - 5, 15, on ? (ask ? '#ff4022' : '#2468ff') : null, on ? (ask ? '#8c1f10' : '#12307a') : '#47443a');
      lampAt(x - 25, 120, 15, on && this.told && says ? '#ffd36b' : null, '#5a4a26');
      lampAt(x + 25, 120, 15, on && this.told && !says ? '#ffd36b' : null, '#5a4a26');
      g.strokeStyle = on && this.told ? 'rgb(30 20 0 / .8)' : 'rgb(255 255 255 / .35)';
      g.lineWidth = 2.6;
      g.beginPath();
      g.arc(x - 25, 120, 5.6, 0, TAU);
      g.moveTo(x + 20.5, 115.5);
      g.lineTo(x + 29.5, 124.5);
      g.moveTo(x + 29.5, 115.5);
      g.lineTo(x + 20.5, 124.5);
      g.stroke();
    }
    // 輝光管
    const rate = this.rounds ? (this.wins / this.rounds) * 100 : 0;
    const text = this.rounds < 12 ? '··' : String(Math.round(rate));
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = mono(34, 400);
    g.strokeStyle = 'rgb(255 190 130 / .12)';
    [0, 1].forEach((i) => {
      const x = board.x + 25 + i * 33;
      g.beginPath();
      g.roundRect(x - 15, board.y + 4, 30, board.h - 8, 13);
      g.stroke();
      if (!on) return;
      g.globalCompositeOperation = 'lighter';
      for (const [blur, alpha] of [[16, 0.7], [5, 0.9], [0, 1]]) {
        g.shadowColor = '#ff6a1f';
        g.shadowBlur = blur;
        g.globalAlpha = alpha * Math.min(1, warm);
        g.fillStyle = '#ff9a4a';
        g.fillText(text[i], x, board.y + board.h / 2 + 2);
      }
      g.shadowBlur = 0;
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    });
    g.font = mono(17, 700);
    g.fillStyle = on ? '#ff9a4a' : '#4b3424';
    g.fillText('%', board.x + 88, board.y + board.h / 2 + 8);
    g.restore();
  }

  settle() {
    while (this.rounds < 400 || !this.round.askA || this.round.askB || !this.told) this.update(1 / 60);
  }
}

/* ---------------- N 體 ---------------- */

const STAR = ['#ffd27a', '#8fd0ff', '#ff9c86'];

class Stars implements Screen {
  live = false;
  private sky = new FigureEight();
  private trail: number[][] = [[], [], []];
  private owed = 0;
  private steps = 0;
  private pace = 1.1;
  /** 尾巴畫幾個點。永遠記著一整圈（351 點），所以停住不動時也拉得長 */
  private length = 246;

  tune(name: string, value: number) {
    // 轉到底是停住不動
    if (name === 'pace') this.pace = 1.1 * (value / 5) ** 2;
    else this.length = Math.round(4 + value * 34.7);
  }

  update(dt: number) {
    const s = this.sky.s;
    this.owed += dt * this.pace;
    while (this.owed > 0.001) {
      this.owed -= 0.001;
      this.sky.step(0.001);
      // 照星星走的時間取點，不照畫面的幀，轉快時尾巴才不會變成折線
      if (++this.steps % 18) continue;
      this.trail.forEach((t, i) => {
        t.unshift(s[i * 4], s[i * 4 + 1]);
        if (t.length > 702) t.length = 702;
      });
    }
    if (this.live && this.pace) {
      const freq = 98 * (this.pace / 1.1) ** 0.4;
      sound.tone({ id: 'star', gap: 900, freq, attack: 0.5, hold: 0.4, release: 0.9, gain: 0.09 });
      sound.tone({ id: 'star2', gap: 900, freq: freq * 1.5 + Math.abs(s[8]) * 14, attack: 0.5, hold: 0.4, release: 0.9, gain: 0.05 });
    }
  }

  draw(g: G, warm: number) {
    const { x, y, r } = SPOT.nbody;
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.clip();
    tube(g, { x: x - r, y: y - r, w: r * 2, h: r * 2 }, warm, () => {
      const rng = createRng(77);
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgb(200 220 255 / ${0.12 + rng.next() * 0.4})`;
        g.fillRect(x - r + rng.next() * r * 2, y - r + rng.next() * r * 2, 1.2, 1.2);
      }
      g.strokeStyle = 'rgb(120 170 230 / .17)';
      g.lineWidth = 1;
      for (const k of [0.33, 0.66]) {
        g.beginPath();
        g.arc(x, y, r * k, 0, TAU);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(x - r, y);
      g.lineTo(x + r, y);
      g.moveTo(x, y - r);
      g.lineTo(x, y + r);
      g.stroke();
      const scale = r * 0.76;
      // 圓頭會在每一節交界疊亮一點，淡掉的尾巴就變成一串珠子
      g.lineCap = 'butt';
      g.globalCompositeOperation = 'lighter';
      this.trail.forEach((t, i) => {
        const end = Math.min(t.length, this.length * 2);
        for (let k = 0; k + 3 < end; k += 2) {
          const fade = (1 - k / end) ** 1.6;
          g.strokeStyle = STAR[i];
          for (const [w, a] of [[9, 0.12], [2.6, 0.8]]) {
            g.globalAlpha = fade * a;
            g.lineWidth = w * (0.35 + 0.65 * fade);
            g.beginPath();
            g.moveTo(x + t[k] * scale, y - t[k + 1] * scale * 1.35);
            g.lineTo(x + t[k + 2] * scale, y - t[k + 3] * scale * 1.35);
            g.stroke();
          }
        }
        g.globalAlpha = 1;
        if (t.length) glowDot(g, x + t[0] * scale, y - t[1] * scale * 1.35, 6.5, STAR[i], 1.5);
      });
    });
    g.restore();
  }

  settle() {
    for (let i = 0; i < 300; i++) this.update(1 / 60);
  }
}

/* ---------------- 交通 ---------------- */

/** 攤平圖一格代表幾秒，圖上同時看得到幾格 */
const ROW = 0.55;
const ROWS = 168;

class Traffic implements Screen {
  live = false;
  private road = new RingRoad();
  private rows: { x: Float64Array; a: Float64Array; v: Float64Array }[] = [];
  private owed = 0;
  private sinceRow = 0;
  private pace = 4;
  private speed = 0;

  tune(name: string, value: number) {
    if (name === 'cars') this.road.cars = value;
    else this.pace = value;
  }

  constructor() {
    // 波要一兩分鐘才長成，開機前先讓它塞好
    this.road.tap();
    for (let i = 0; i < 3600; i++) this.advance(0.05);
  }

  private advance(h: number) {
    this.road.step(h);
    this.sinceRow += h;
    if (this.sinceRow < ROW) return;
    this.sinceRow -= ROW;
    this.rows.unshift({ x: this.road.x.slice(), a: this.road.a.slice(), v: this.road.v.slice() });
    if (this.rows.length > ROWS + 2) this.rows.pop();
    this.speed = lerp(this.speed, this.road.speed, 0.12);
  }

  update(dt: number) {
    this.owed += dt * this.pace;
    while (this.owed > 0.05) {
      this.owed -= 0.05;
      this.advance(0.05);
    }
    if (this.live) sound.noise({ id: 'road', gap: 480, attack: 0.25, hold: 0.1, release: 0.4, gain: 0.05, filter: { freq: 420, q: 0.6 } });
  }

  draw(g: G, warm: number) {
    const { ring, map } = SPOT.traffic;
    const cx = ring.x + ring.w / 2;
    const cy = ring.y + ring.h / 2;
    const radius = 112;
    tube(g, ring, warm, () => {
      g.strokeStyle = '#1c2025';
      g.lineWidth = 30;
      g.beginPath();
      g.arc(cx, cy, radius, 0, TAU);
      g.stroke();
      g.strokeStyle = 'rgb(230 225 200 / .32)';
      g.lineWidth = 1.2;
      for (const r of [radius - 15, radius + 15]) {
        g.beginPath();
        g.arc(cx, cy, r, 0, TAU);
        g.stroke();
      }
      const { x, a, v } = this.road;
      for (let i = 0; i < x.length; i++) {
        const angle = (x[i] / ROAD.length) * TAU;
        g.save();
        g.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
        g.rotate(angle + Math.PI / 2);
        // 車頭燈打在前面的路上
        const beam = g.createLinearGradient(6, 0, 34, 0);
        beam.addColorStop(0, 'rgb(255 244 205 / .42)');
        beam.addColorStop(1, 'rgb(255 244 205 / 0)');
        g.fillStyle = beam;
        g.beginPath();
        g.moveTo(6, -3);
        g.lineTo(34, -9);
        g.lineTo(34, 9);
        g.lineTo(6, 3);
        g.fill();
        g.fillStyle = '#59616b';
        g.fillRect(-7, -4, 14, 8);
        g.fillStyle = '#fff4cd';
        g.fillRect(5.5, -3.6, 2, 2.4);
        g.fillRect(5.5, 1.2, 2, 2.4);
        const brake = a[i] < -0.12 || v[i] < 0.4;
        if (brake) glowDot(g, -7.5, 0, 3.6, '#ff2a12', 2);
        else {
          g.fillStyle = '#7a1a10';
          g.fillRect(-7.6, -3.6, 1.8, 2.4);
          g.fillRect(-7.6, 1.2, 1.8, 2.4);
        }
        g.restore();
      }
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#e6dcb8';
      g.font = mono(40);
      g.fillText(`${x.length}台`, cx, cy - 14);
      g.font = mono(16, 400);
      g.fillText(`平均時速 ${Math.round(this.speed)} 公里`, cx, cy + 24);
    });
    tube(g, map, warm, () => {
      // 最下面是現在，舊的往上推，所以由上往下讀就是時間在走：車往右開，紅的那段往左退
      const step = map.h / ROWS;
      const slide = this.sinceRow / ROW;
      this.rows.forEach((row, k) => {
        const y = map.y + map.h - (k + slide) * step - 1;
        for (let i = 0; i < row.x.length; i++) {
          const slow = clamp(1 - row.v[i] / 4.6, 0, 1);
          g.fillStyle = slow > 0.45 ? `rgb(255 ${Math.round(110 - slow * 80)} 22 / ${0.35 + slow * 0.65})` : 'rgb(214 206 176 / .34)';
          g.fillRect(map.x + (row.x[i] / ROAD.length) * map.w - 1.5, y, 3, 2);
        }
      });
    });
  }

  settle() {}
}

const MAKE: Record<MachineId, () => Screen & { settle(): void }> = {
  'physics-coupled-oscillator': () => new Coupled(),
  'physics-ising': () => new IsingView(),
  'physics-uncertainty': () => new Tape(),
  'physics-double-slit': () => new Slit(),
  'physics-tunneling': () => new Wall(),
  'physics-bell': () => new Booths(),
  nbody: () => new Stars(),
  traffic: () => new Traffic(),
};

/** still：直接跳到最看得懂的那一刻，給「減少動態效果」用 */
export function createScreen(id: MachineId, still = false): Screen {
  const screen = MAKE[id]();
  if (still) screen.settle();
  return screen;
}
