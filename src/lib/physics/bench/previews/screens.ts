/**
 * 首頁九台機器會動的部分。模型在 models.ts，這裡只負責時間與畫圖；
 * 座標和 art.ts 的外殼同一組。面板上有旋鈕的（art.ts 的 dials），轉了會叫 tune。
 */
import { createRng } from '@/lib/kit/rng';
import { clamp, damp, lerp } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { BEAM, glowDot, glowStroke, graticule, tube } from '../phosphor';
import { SPOT, type MachineId } from './art';
import { BELL_AT } from '@/lib/physics/lessons/bell.words';
import { CASES } from '@/lib/physics/magnets/cases';
import { HAIR, MAGNETS } from '@/lib/physics/magnets/pendulum';
import { INKS } from '@/lib/physics/magnets/plate';
import { Swing } from '@/lib/physics/magnets/swing';
import { bellRound, FigureEight, HANDOVER, Ising, landPhoton, pushLeft, RingRoad, ROAD, shareRight, SLIT, spreadK, tunnelChance, type BellRound } from './models';

type G = CanvasRenderingContext2D;

export interface Screen {
  /** 現在的主角才出聲，九台一起響會變成菜市場 */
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

/** 銅鈴：頂上一顆鈕，裙邊往外張。y 是下緣 */
function dome(g: G, x: number, y: number, r: number, h: number) {
  const shape = (color: string, left: number, right: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x + left, y);
    g.bezierCurveTo(x + left * 0.78, y - h * 0.3, x + left * 0.86, y - h, x + (left + right) / 2, y - h);
    g.bezierCurveTo(x + right * 0.86, y - h, x + right * 0.78, y - h * 0.3, x + right, y);
    g.fill();
  };
  g.fillStyle = '#26251f';
  g.fillRect(x - r * 0.13, y - h * 1.2, r * 0.26, h * 0.3);
  shape('#c98f24', -r, r);
  shape('#f3c869', -r * 0.72, -r * 0.1);
  g.fillStyle = '#8a5d12';
  g.fillRect(x - r, y - h * 0.09, r * 2, h * 0.13);
}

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
    const { paper, pivots, bar, rod, rail } = SPOT['physics-coupled-oscillator'];
    if (warm <= 0) this.swing *= 0.985;
    const tilt = (v: number) => v * 0.34;
    const bob = pushLeft(this.t).map((v, i) => {
      const angle = tilt(v * this.swing);
      const at = (r: number) => [pivots[i] + Math.sin(angle) * r, bar + Math.cos(angle) * r] as const;
      return { at: at(rod), mid: at(rod * 0.62) };
    });
    const colors = ['#c02b18', '#1f4f8c'];
    const line = (color: string, width: number, path: () => void) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      path();
      g.stroke();
    };
    const block = (color: string, x: number, y: number, w: number, h: number, r: number | number[] = 0) => {
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    };
    g.save();
    g.lineJoin = 'round';

    // 紙：從橫樑後面出來，往下走
    g.save();
    g.beginPath();
    g.rect(paper.x, paper.y + 6, paper.w, paper.h - 10);
    g.clip();
    const roll = (this.t * 9.3) % 16;
    line('#e2b98f', 0.8, () => {
      for (let y = roll - 16; y < paper.h; y += 16) {
        g.moveTo(paper.x + 14, paper.y + y);
        g.lineTo(paper.x + paper.w - 14, paper.y + y);
      }
      for (let x = 14; x < paper.w; x += 24) {
        g.moveTo(paper.x + x, paper.y);
        g.lineTo(paper.x + x, paper.y + paper.h);
      }
    });
    g.fillStyle = '#6a6455';
    for (let y = roll - 8; y < paper.h; y += 16) for (const x of [paper.x + 7, paper.x + paper.w - 7]) {
      g.beginPath();
      g.arc(x, paper.y + y, 2, 0, TAU);
      g.fill();
    }
    const nib = rail + 13;
    pivots.forEach((x, pen) => line(colors[pen], 1.9, () => this.ink.forEach((v, i) => g.lineTo(x + Math.sin(tilt(v[pen])) * rod, nib + i * 0.62))));
    g.restore();

    // 力氣在誰身上
    const face = { x: 130, y: 60 };
    block('#8c3f2b', 101, 26, 58, 43, [0, 0, 7, 7]);
    block('#f7f0dc', 105, 26, 50, 38, [0, 0, 5, 5]);
    colors.forEach((color, i) => line(color, 4, () => g.arc(face.x, face.y, 23, Math.PI * (i ? 1.51 : 1.2), Math.PI * (i ? 1.8 : 1.49))));
    const needle = Math.PI * lerp(1.2, 1.8, lerp(0.5, shareRight(this.t), this.swing));
    g.lineCap = 'round';
    line('#1b1a15', 2.2, () => {
      g.moveTo(face.x, face.y);
      g.lineTo(face.x + Math.cos(needle) * 24, face.y + Math.sin(needle) * 24);
    });
    g.fillStyle = '#1b1a15';
    g.beginPath();
    g.arc(face.x, face.y, 4.4, 0, TAU);
    g.fill();
    g.lineCap = 'butt';

    // 橫桿：筆夾在上面，跟著球左右走
    block('#6c6759', 4, rail - 4.5, 252, 9);
    block('#ded8c8', 4, rail - 4.5, 252, 5);
    for (const x of [0, 246]) block('#1f1e18', x, rail - 8, 14, 16, 2);

    // 中間那條彈簧
    const [a, b] = bob.map((p) => p.mid);
    line('#6a665a', 2, () => {
      g.moveTo(a[0], a[1]);
      for (let i = 1; i < 24; i++) g.lineTo(lerp(a[0], b[0], i / 24), lerp(a[1], b[1], i / 24) + (i > 2 && i < 22 ? (i % 2 ? -5 : 5) : 0));
      g.lineTo(b[0], b[1]);
    });
    bob.forEach(({ at: [x, y] }, i) => {
      line('#26251f', 3.4, () => {
        g.moveTo(pivots[i], bar);
        g.lineTo(x, y);
        g.lineTo(x, rail);
      });
      block('#8a6420', x - 8, rail - 6, 16, 12, 2);
      block('#d9a441', x - 8, rail - 6, 16, 9.5, 2);
      g.fillStyle = colors[i];
      g.beginPath();
      g.moveTo(x - 5, rail + 6);
      g.lineTo(x + 5, rail + 6);
      g.lineTo(x, nib);
      g.fill();
      for (const [r, fill] of [[17, '#0003'], [15, colors[i]]] as const) {
        g.fillStyle = fill;
        g.beginPath();
        g.arc(x + (r - 15), y + (r - 15) * 2, 15, 0, TAU);
        g.fill();
      }
      g.lineCap = 'round';
      line('rgb(255 255 255 / .6)', 2.6, () => g.arc(x, y, 10, Math.PI * 1.05, Math.PI * 1.45));
      g.lineCap = 'butt';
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
    g.fillStyle = 'rgb(102 255 179 / .62)';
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
        glowDot(g, film.x + f.x, film.y + f.y, 1.6 + f.age * 3, '#66ffb3', 1.4);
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
    }
    if (this.p >= 2) {
      this.p = 0;
      if (this.lucky) {
        // 滾到底敲到鈴
        this.lucky = false;
        this.through++;
        this.flip[1] = 0;
        this.glow = 1;
        if (this.live) sound.tone({ id: 'lucky', freq: 'C7', release: 0.9, gain: 0.14 });
      }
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
    const { left, right, track, wall, bell } = SPOT['physics-tunneling'];
    const on = warm > 0.3;
    this.reel(g, left, this.hits, 3, this.flip[0], on);
    this.reel(g, right, this.through, 3, this.flip[1], on);
    const face = wall.x - 9;
    const goes = this.lucky && this.p > 1;
    const out = this.p - 1;
    // 粒子到牆前是一顆；撞上之後，不是彈回來就是整顆出現在另一邊，不會分成兩半
    const x = this.p < 1 ? lerp(10, face, this.p) : goes ? lerp(wall.x + wall.w + 9, bell.x - 16, out) : lerp(face, 10, out);
    if (on) {
      g.save();
      g.globalAlpha = this.p < 0.12 ? this.p / 0.12 : out > 0.8 && !goes ? (1 - out) * 5 : 1;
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
    dome(g, bell.x, bell.y - 3, 11, 9);
    g.fillStyle = '#1b1a15';
    g.fillRect(bell.x - 12, bell.y - 3, 24, 5);
    if (on && this.glow > 0) {
      g.save();
      g.globalAlpha = Math.min(1, this.glow * 1.6);
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.lineCap = 'round';
      for (const r of [19, 25]) for (const [from, to] of [[1.18, 1.42], [1.58, 1.82]]) {
        g.beginPath();
        g.arc(bell.x, bell.y - 3, r, Math.PI * from, Math.PI * to);
        g.stroke();
      }
      g.restore();
    }
  }

  settle() {
    for (let i = 0; i < 60 * 64; i++) this.update(1 / 60);
    while (!(this.lucky && this.p > 1.3 && this.p < 1.6)) this.update(1 / 60);
  }
}

/* ---------------- 貝爾 ---------------- */

/** 一場考幾題，和課裡一樣 */
const EXAM = 400;

class Booths implements Screen {
  live = false;
  private rng = createRng(3);
  /** 眼前這一題；四百題太快，燈照看得清楚的速度換就好，其他的直接記分 */
  private round: BellRound = bellRound(this.rng);
  private beat = 0;
  private told = false;
  private clock = 0;
  private owed = 0;
  private wins = 0;
  private rounds = 0;
  /** 考完幾秒了：等一下、砝碼衝上去敲鈴、停著給人看，再考一場 */
  private after = 0;
  /** 砝碼爬到幾成；鈴晃得多大 */
  private puck = 0;
  private swing = 0;

  private mark(win: boolean) {
    if (this.rounds >= EXAM) return;
    this.rounds++;
    this.wins += +win;
  }

  update(dt: number) {
    this.clock += dt;
    this.swing = Math.max(0, this.swing - dt * 0.7);
    if (this.rounds >= EXAM) return this.finish(dt);
    this.beat += dt * 1.7;
    if (!this.told && this.beat > 0.45) {
      this.told = true;
      this.mark(this.round.win);
      if (this.live) {
        sound.tone({ id: 'bell-a', freq: this.round.a ? 520 : 390, release: 0.12, gain: 0.08, pan: -0.7 });
        sound.tone({ id: 'bell-b', freq: this.round.b ? 520 : 390, release: 0.12, gain: 0.08, pan: 0.7, delay: 0.02 });
      }
    }
    if (this.beat > 1) {
      this.beat = 0;
      this.told = false;
      this.round = bellRound(this.rng);
    }
    // 前兩題慢慢來，後面愈考愈快，四秒左右考完
    this.owed += dt * 2 * Math.exp(Math.max(0, this.clock - 1.2) * 1.9);
    for (; this.owed >= 1; this.owed--) if (this.clock > 1.2) this.mark(bellRound(this.rng).win);
  }

  private finish(dt: number) {
    const before = this.after;
    this.after += dt;
    const top = Math.min(BELL_AT, this.wins / this.rounds);
    if (this.after < 0.4) return;
    if (this.after < 3.4) {
      const was = this.puck;
      this.puck = Math.min(top, this.puck + dt * 3.4);
      if (was < BELL_AT && this.puck >= BELL_AT) {
        this.swing = 1;
        if (this.live) for (const [freq, gain, release] of [[1319, 0.15, 1.4], [3480, 0.05, 0.5]]) sound.tone({ id: `bell-${freq}`, freq, gain, release });
      }
      if (this.live && before < 0.4) sound.thud({ id: 'mallet', freq: 110, gain: 0.35, release: 0.1 });
      return;
    }
    this.puck = Math.max(0, this.puck - dt * 2);
    if (this.puck) return;
    this.rounds = this.wins = this.owed = this.clock = this.after = this.beat = 0;
    this.told = false;
    this.round = bellRound(this.rng);
  }

  draw(g: G, warm: number) {
    const { a, b, dome: roof, board, tower } = SPOT['physics-bell'];
    const on = warm > 0.3;
    const { round } = this;
    const says = 156;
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
    for (const [x, ask, circle] of [[a, round.askA, round.a], [b, round.askB, round.b]] as const) {
      lampAt(x, roof - 5, 15, on ? (ask ? '#ff4022' : '#2468ff') : null, on ? (ask ? '#8c1f10' : '#12307a') : '#47443a');
      lampAt(x - 25, says, 15, on && this.told && circle ? '#ffd36b' : null, '#5a4a26');
      lampAt(x + 25, says, 15, on && this.told && !circle ? '#ffd36b' : null, '#5a4a26');
      g.strokeStyle = on && this.told ? 'rgb(30 20 0 / .8)' : 'rgb(255 255 255 / .35)';
      g.lineWidth = 2.6;
      g.beginPath();
      g.arc(x - 25, says, 5.6, 0, TAU);
      g.moveTo(x + 20.5, says - 4.5);
      g.lineTo(x + 29.5, says + 4.5);
      g.moveTo(x + 29.5, says - 4.5);
      g.lineTo(x + 20.5, says + 4.5);
      g.stroke();
    }

    // 鈴掛在八成的地方，敲到才晃
    g.save();
    g.translate(tower.x, 2);
    if (this.swing > 0) {
      g.strokeStyle = '#ffcf3f';
      g.lineWidth = 3.4;
      g.lineCap = 'round';
      g.globalAlpha = Math.min(1, this.swing * 1.8);
      g.beginPath();
      for (let i = -4; i <= 4; i++) if (i) {
        const [x, y] = [Math.sin(i * 0.36), -Math.cos(i * 0.36)];
        g.moveTo(x * 41, 26 + y * 41);
        g.lineTo(x * 53, 26 + y * 53);
      }
      g.stroke();
      g.globalAlpha = 1;
    }
    g.rotate(Math.sin(this.swing * 34) * this.swing ** 2 * 0.24);
    dome(g, 0, 40, 26, 31);
    g.restore();

    const height = tower.low - (Math.min(on ? this.puck : 0, BELL_AT) / BELL_AT) * tower.rise;
    g.fillStyle = '#7d160b';
    g.fillRect(tower.x - 17, height - 5, 34, 12);
    g.fillStyle = '#d7331f';
    g.fillRect(tower.x - 17, height - 5, 34, 9);
    g.fillStyle = 'rgb(255 255 255 / .45)';
    g.fillRect(tower.x - 17, height - 5, 34, 1.8);

    // 輝光管
    const rate = this.rounds ? (this.wins / this.rounds) * 100 : 0;
    const text = this.rounds < 12 ? '··' : String(Math.round(rate));
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = mono(28, 400);
    g.strokeStyle = 'rgb(255 190 130 / .12)';
    g.lineWidth = 2;
    [0, 1].forEach((i) => {
      const x = board.x + 20 + i * 27;
      g.beginPath();
      g.roundRect(x - 12, board.y + 3, 24, board.h - 6, 11);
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
    g.font = mono(15, 700);
    g.fillStyle = on ? '#ff9a4a' : '#4b3424';
    g.fillText('%', board.x + 73, board.y + board.h / 2 + 6);
    g.restore();
  }

  settle() {
    while (this.after < 0.8) this.update(1 / 60);
    this.told = true;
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

/* ---------------- 三顆磁鐵 ---------------- */

/** 黑桌面上的藍要提亮一點才看得到 */
const PULLED = ['#ff6a48', '#ffd467', '#6db1ff'];

/**
 * 同一個地方放兩次，第二次只歪一根頭髮，停的那顆就換人（起點用課裡挑過的 CASES）。
 * 轉「歪一點」就是自己決定歪幾根頭髮，一格一根。
 */
class Pendulum implements Screen {
  live = false;
  private spot = 0;
  private hairs = 0;
  private mine = false;
  private swing!: Swing;
  /** 上一次走的路，對照用 */
  private last: Swing | null = null;
  /** 被拎去放手的地方，走到幾成 */
  private lift = 1;
  private from = { x: 0, y: 0 };
  private since = 0;

  constructor() {
    this.aim();
    this.from = { x: 0, y: 0.9 };
    this.lift = 0;
  }

  private aim() {
    const { x, y } = CASES[this.spot];
    this.swing = new Swing(x + this.hairs * HAIR, y);
  }
  private again() {
    this.from = this.at;
    this.last = this.swing;
    this.aim();
    this.lift = this.since = 0;
  }
  private get at() {
    if (this.lift >= 1) return this.swing.at;
    const t = this.lift * this.lift * (3 - 2 * this.lift);
    const { x, y } = this.swing.start;
    return { x: lerp(this.from.x, x, t), y: lerp(this.from.y, y, t) };
  }

  tune(_name: string, value: number) {
    this.mine = true;
    this.hairs = value;
    this.again();
  }

  update(dt: number) {
    if (this.lift < 1) {
      this.lift = Math.min(1, this.lift + dt / 0.8);
      return;
    }
    if (this.swing.tick(dt) && this.live) sound.tone({ id: 'mag', freq: [392, 523, 330][this.swing.who!], attack: 0.003, release: 0.5, gain: 0.1 });
    if (this.swing.who === null || (this.since += dt) < 3.4) return;
    // 自己轉過旋鈕的，就停在那裡等他轉下一格
    if (this.mine) return;
    if (this.hairs) {
      this.spot = (this.spot + 1) % CASES.length;
      this.hairs = 0;
      this.again();
      this.last = null;
    } else {
      this.hairs = 1;
      this.again();
    }
  }

  draw(g: G, warm: number) {
    const { hook, table, k, tilt, lamps } = SPOT.magnets;
    /** 桌面上的一點 → 畫面。越後面越窄 */
    const px = (x: number, y: number) => [table.x + x * k * (1 - y * 0.024), table.y - y * k * tilt] as const;
    const trace = (s: Swing, from: number, to: number) => {
      g.beginPath();
      for (let i = from; i <= to; i += 2) g.lineTo(...px(s.trail[i * 2], s.trail[i * 2 + 1]));
      g.stroke();
    };
    const path = (s: Swing, alpha: number, width: number) => {
      const n = s.trail.length / 2 - 1;
      const cut = s.who === null ? n : Math.min(n, s.landed);
      g.globalAlpha = alpha * (0.25 + 0.75 * warm);
      g.lineWidth = width;
      g.strokeStyle = '#e9e2cd';
      trace(s, 0, cut);
      if (s.who === null) return;
      g.strokeStyle = PULLED[s.who];
      trace(s, cut, Math.min(n, cut + 70));
    };
    g.save();
    g.lineJoin = g.lineCap = 'round';
    if (this.last) path(this.last, 0.3, 1.2);
    if (this.lift >= 1) path(this.swing, 0.95, 1.9);

    // 磁鐵：一塊一塊的圓餅，後面的先畫
    const won = this.swing.who;
    MAGNETS.forEach((m, i) => {
      const [x, y] = px(m.x, m.y);
      const disc = (dy: number, r: number, fill: string) => {
        g.fillStyle = fill;
        g.beginPath();
        g.ellipse(x, y + dy, r, r * tilt * 1.15, 0, 0, TAU);
        g.fill();
      };
      g.globalAlpha = 1;
      disc(3, 11, '#0a0d0c');
      disc(0, 11, '#8d8877');
      disc(-3.4, 11, '#f4eedd');
      disc(-3.4, 8.4, INKS[i].light);
    });

    // 誰贏了，桌子前緣那顆燈就亮
    for (let i = 0; i < 3; i++) {
      const x = lamps.x + (i - 1) * lamps.gap;
      g.globalAlpha = 1;
      g.fillStyle = '#15140f';
      g.beginPath();
      g.arc(x, lamps.y, 7.5, 0, TAU);
      g.fill();
      g.fillStyle = INKS[i].dark;
      g.beginPath();
      g.arc(x, lamps.y, 5.4, 0, TAU);
      g.fill();
      if (won !== i || !warm) continue;
      g.globalAlpha = warm;
      glowDot(g, x, lamps.y, 5.4, PULLED[i], 1.7);
    }

    // 影子貼著桌面，球在上面一點
    const { x, y } = this.at;
    const [bx, by] = px(x, y);
    const up = 15 + Math.sin(Math.PI * Math.min(this.lift, 1)) * (this.lift < 1 ? 10 : 0);
    g.globalAlpha = 0.5;
    g.fillStyle = '#000';
    g.beginPath();
    g.ellipse(bx, by, 9, 9 * tilt, 0, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
    for (const [color, width] of [['#26251f', 3], ['#efe8d3', 1.5]] as const) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(hook.x, hook.y);
      g.lineTo(bx, by - up - 9);
      g.stroke();
    }
    for (const [dx, dy, r, fill] of [[0, 0, 10, '#23282a'], [-0.6, -0.8, 8.9, '#8e979a'], [-1.4, -1.8, 6.8, '#c8cfcf'], [-3.2, -3.8, 2.4, '#fff']] as const) {
      g.fillStyle = fill;
      g.beginPath();
      g.arc(bx + dx, by - up + dy, r, 0, TAU);
      g.fill();
    }
    g.restore();
  }

  /** 兩條路都走完：前面疊在一起，後面分家 */
  settle() {
    for (let i = 0; i < 7200 && !(this.hairs === 1 && this.swing.who !== null && this.since > 2.5); i++) this.update(1 / 60);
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
  magnets: () => new Pendulum(),
  traffic: () => new Traffic(),
};

/** still：直接跳到最看得懂的那一刻，給「減少動態效果」用 */
export function createScreen(id: MachineId, still = false): Screen {
  const screen = MAKE[id]();
  if (still) screen.settle();
  return screen;
}
