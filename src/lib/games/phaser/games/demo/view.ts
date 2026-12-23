/**
 * 把一場遊戲畫出來。同一份規則可以同時給兩個 View 畫（分隔線左邊灰、右邊彩），
 * 差別只在 is(id) 回答什麼。位置全部由遊戲時間算出來，所以頓格時整個畫面自然停住。
 */
import Phaser from 'phaser';
import { clamp, ease, lerp, reducedMotion } from '@/lib/kit/juice';
import {
  common, crate, drawAwning, drawCounter, drawSign, drawStrip, drawWall, drawWord, FLAVORS, giftbox, INK, JAR, jarHalf, SPLATS, sprites,
} from './art';
import type { Clock } from './clock';
import { fullness, RULES, type Bar, type Box, type GameEvent, type JuiceCore } from './core';
import { feel } from './feel';
import { SWITCHES, type SwitchId } from './switches';

export const DISPLAY = '"Dela Gothic One"';
const MONO = 'ui-monospace, "SF Mono", Menlo, "PingFang TC", "Microsoft JhengHei", monospace';
const STRIPS = ['西瓜汁', '木瓜牛乳', '火龍果', '芒果冰', '柳丁汁'];
const hex = (color: string) => parseInt(color.slice(1), 16);
const INK_HEX = hex(INK);
const SKIN_HEX = 0xf3b58c;

export interface Stage {
  w: number;
  h: number;
  dpr: number;
  /** 一個箱子幾個像素 */
  u: number;
  wide: boolean;
  /** 直著站但上面不夠高（手機瀏覽器有網址列的時候）：招牌要橫著掛 */
  low: boolean;
  counter: number;
  hit: { x: number; y: number };
  hero: { x: number; y: number };
  /** y 是杯底，k 是杯子的縮放 */
  jar: { x: number; y: number; k: number };
}

/** 桌機橫著排，手機直著排：同一場遊戲，兩種站位，哪一種畫得比較大就用哪一種 */
export function layout(w: number, h: number, dpr: number): Stage {
  const wide = w / h > 1.45;
  const u = wide ? Math.min(h / 6.2, w / 11) : Math.min(w / 6.3, h / 7.4);
  const counter = h - u * 0.42;
  const x = wide ? w * 0.47 : w * 0.5;
  const k = u * 0.92;
  return {
    w, h, dpr, u, wide, low: !wide && h < u * 8, counter,
    hit: { x, y: counter - u * 1.62 },
    hero: { x: x - u * 1.85, y: counter - u * 1.52 },
    jar: { x: wide ? Math.min(w * 0.82, x + u * 4.3) : w - u * 1.08, y: counter - JAR.base * k, k },
  };
}

/* ---------------------------- 材質 ---------------------------- */

type Draw = (g: CanvasRenderingContext2D) => void;

function bake(scene: Phaser.Scene, key: string, w: number, h: number, draw: Draw) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const texture = scene.textures.createCanvas(key, Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)))!;
  draw(texture.getContext());
  texture.refresh();
}
const centered = (w: number, h: number, u: number, draw: Draw): Draw => (g) => {
  g.translate(Math.ceil(w * u) / 2, Math.ceil(h * u) / 2);
  g.scale(u, u);
  draw(g);
};

/** 和口味無關的圖 */
export function bakeCommon(scene: Phaser.Scene, s: Stage) {
  const { u } = s;
  for (const [key, { w, h, draw }] of Object.entries(common)) {
    const scale = key.startsWith('jar') ? s.jar.k : u;
    bake(scene, key, w * scale, h * scale, centered(w, h, scale, draw));
  }
  bake(scene, 'counter', s.w * 1.2, s.h - s.counter + u, (g) => drawCounter(g, s.w * 1.2, s.h - s.counter + u, u));
  bake(scene, 'px', u * 0.13, u * 0.13, (g) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, u, u);
  });
  bake(scene, 'grid', s.w, s.h, (g) => {
    g.fillStyle = '#c4c4c4';
    g.fillRect(0, 0, s.w, s.h);
    g.strokeStyle = '#b6b6b6';
    g.lineWidth = s.dpr;
    g.beginPath();
    for (let x = s.hit.x % u; x < s.w; x += u) {
      g.moveTo(Math.round(x), 0);
      g.lineTo(Math.round(x), s.counter);
    }
    for (let y = s.counter % u; y < s.counter; y += u) {
      g.moveTo(0, Math.round(y));
      g.lineTo(s.w, Math.round(y));
    }
    g.stroke();
    g.fillStyle = '#a3a3a3';
    g.fillRect(0, s.counter, s.w, s.h);
    // 判定框：平常只有寫程式的人看得到
    g.strokeStyle = '#6a6a6a';
    g.lineWidth = 1.5 * s.dpr;
    g.setLineDash([6 * s.dpr, 5 * s.dpr]);
    g.strokeRect(s.hit.x - u / 2, s.hit.y - u / 2, u, u);
  });
  for (const { id, name, color } of SWITCHES) {
    const label = (g: CanvasRenderingContext2D, font: string) => {
      g.fillStyle = INK;
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(name, 0, 0.01);
    };
    bake(scene, `gift-${id}-gray`, u, u, centered(1, 1, u, (g) => {
      giftbox(g, color);
      label(g, `800 0.38px ${MONO}`);
    }));
    bake(scene, `gift-${id}`, u * 1.2, u * 1.2, centered(1.2, 1.2, u, (g) => {
      crate(g, color);
      label(g, `900 0.4px "Juice Black", ${MONO}`);
    }));
  }
}

const baked = new Map<number, string>();
/** 一種口味的水果、人和店面。n 從 1 開始 */
export function bakeFlavor(scene: Phaser.Scene, s: Stage, n: number, fresh = false) {
  const stamp = `${s.w}x${s.h}`;
  if (!fresh && baked.get(n) === stamp) return;
  baked.set(n, stamp);
  const { u, w, h } = s;
  const f = n - 1;
  for (const [name, art] of Object.entries(sprites(f))) {
    const key = name === 'whole' ? `fruit-${n}` : `${name}-${n}`;
    bake(scene, key, art.w * u, art.h * u, centered(art.w, art.h, u, art.draw));
  }
  bake(scene, `wall-${n}`, w * 1.16, h * 1.16, (g) => drawWall(g, w * 1.16, h * 1.16, u, f));
  bake(scene, `awning-${n}`, w * 1.16, u * 1.02, (g) => drawAwning(g, w * 1.16, u * 0.98, u, f));
  const [tw, th] = stripSize(s);
  STRIPS.forEach((text, i) => bake(scene, `strip${i}-${n}`, tw, th, (g) => drawStrip(g, text, tw, th, u, DISPLAY, FLAVORS[f].awning)));
  const [sw, sh] = signSize(s);
  bake(scene, `sign-${n}`, sw, sh, (g) => drawSign(g, sw, sh, u, f, DISPLAY));
  // 果汁淹滿時的大字
  const { name } = FLAVORS[f];
  const size = Math.min(u * 1.6, (w * 0.8) / name.length);
  const nw = size * (name.length * 1.06 + 0.4), nh = size * 1.6;
  bake(scene, `name-${n}`, nw, nh, (g) => drawWord(g, name, nw, nh, size, DISPLAY));
}
const stripSize = (s: Stage) => [s.u * 0.64, s.u * (s.wide ? 1.95 : 1.56)];
const signSize = (s: Stage) => (s.wide ? [s.u * 3.9, s.u * 1.2] : s.low ? [s.u * 3.2, s.u * 0.98] : [s.u * 1.16, s.u * 3.3]);
/** 右上角那顆靜音鈕佔掉的寬度（CSS px），店裡的東西不要掛到它後面 */
const MUTE = 66;

/* ---------------------------- 動作（遊戲時間的函式） ---------------------------- */

interface Spot {
  x: number;
  y: number;
}
const FLOOD = { wait: 14, rise: 14, hold: 14, drain: 14 };
export const FLOOD_TURN = FLOOD.wait + FLOOD.rise + 4;

export class View {
  readonly root: Phaser.GameObjects.Container;
  /** 哪一箱裝了哪個開關，打中之後飛出去還要認得 */
  readonly opened = new Map<number, SwitchId>();
  private s: Stage;
  private is: (id: SwitchId) => boolean = () => false;
  private n: (id: SwitchId) => number = () => 1;

  /* 兩套皮 */
  private gray!: Phaser.GameObjects.Container;
  private shop!: Phaser.GameObjects.Container;
  private front!: Phaser.GameObjects.Container;
  private wall!: Phaser.GameObjects.Image;
  private awning!: Phaser.GameObjects.Image;
  private sign!: Phaser.GameObjects.Image;
  private bulbs: Phaser.GameObjects.Image[] = [];
  private strips: Phaser.GameObjects.Image[] = [];
  private figure!: Phaser.GameObjects.Text;
  private beside = true;
  private caption!: Phaser.GameObjects.Text;
  private splats: Phaser.GameObjects.Image[] = [];
  private crumbs: Phaser.GameObjects.Image[] = [];
  private jar!: Phaser.GameObjects.Container;
  private juice!: Phaser.GameObjects.Graphics;
  private body!: Phaser.GameObjects.Image;
  private head!: Phaser.GameObjects.Image;
  private arm!: Phaser.GameObjects.Graphics;
  private fist!: Phaser.GameObjects.Image;
  private debugText!: Phaser.GameObjects.Text;
  private grayBody!: Phaser.GameObjects.Rectangle;
  private grayArm!: Phaser.GameObjects.Rectangle;
  private grayJar!: Phaser.GameObjects.Container;
  private grayFill!: Phaser.GameObjects.Rectangle;

  private boxes: Phaser.GameObjects.Image[] = [];
  private twos: Phaser.GameObjects.Text[] = [];
  private ghosts: Phaser.GameObjects.Image[] = [];
  private star!: Phaser.GameObjects.Image;
  private drops!: Phaser.GameObjects.Particles.ParticleEmitter;
  private words: { image: Phaser.GameObjects.Image; key: string; born: number; life: number; plain: boolean; verdict: boolean }[] = [];
  /** 這一箱之前是不是已經出手太早了 */
  private tooEarly = -999;
  /** 聲音看得見的樣子：疊幾層就幾圈 */
  private rings!: Phaser.GameObjects.Graphics;
  private flood!: Phaser.GameObjects.Graphics;
  private floodText!: Phaser.GameObjects.Image;

  /* 發生過的事 */
  private now = 0;
  private hitAt = -999;
  private hitReal = -999;
  private hitPower = 0;
  private missAt = -999;
  private greatAt = -999;
  private cupAt = -999;
  private lastFill = 0;
  private surge = 0;
  private surgeSpeed = 0;
  private level = 0;
  private flavor = 0;
  private skin: boolean | null = null;
  private nextSplat = 0;
  private nextCrumb = 0;
  private closeness = 0;
  private quiet = true;

  constructor(
    private scene: Phaser.Scene,
    readonly camera: Phaser.Cameras.Scene2D.Camera,
    stage: Stage,
    private name: string,
  ) {
    this.s = stage;
    this.root = scene.add.container(0, 0);
    this.build();
  }

  /** 尺寸變了：材質已經重畫，物件全部重建最不會出錯 */
  relayout(stage: Stage) {
    this.s = stage;
    this.root.removeAll(true);
    this.boxes = [];
    this.twos = [];
    this.ghosts = [];
    this.words = [];
    this.splats = [];
    this.crumbs = [];
    this.bulbs = [];
    this.strips = [];
    this.skin = null;
    this.flavor = 0;
    this.build();
  }

  /** 換人打，從頭開始 */
  restart() {
    this.hitAt = this.missAt = this.greatAt = this.cupAt = this.tooEarly = -999;
    this.hitReal = -999;
    this.level = 0;
    this.closeness = 0;
    this.opened.clear();
    this.wipe();
    for (const word of this.words) word.image.setVisible(false);
  }

  private build() {
    const { scene, s } = this;
    const { u } = s;
    const image = (key: string, x = 0, y = 0) => scene.add.image(x, y, key);

    /* 灰色原型 */
    const mono = (text: string, size = 13, color = '#4d4d4d') =>
      scene.add.text(0, 0, text, { fontFamily: MONO, fontSize: `${size * s.dpr}px`, color, lineSpacing: 5 * s.dpr });
    this.grayBody = scene.add.rectangle(s.hero.x, s.counter, u * 1.1, u * 2.9, 0x8b8b8b).setOrigin(0.5, 1).setStrokeStyle(2 * s.dpr, 0x6a6a6a);
    this.grayArm = scene.add.rectangle(s.hero.x, s.hit.y, u * 0.5, u * 0.42, 0x6f6f6f).setOrigin(1, 0.5);
    this.grayJar = scene.add.container(s.jar.x, s.counter);
    const jarW = JAR.top * 1.7 * s.jar.k, jarH = (JAR.height + JAR.base) * s.jar.k;
    this.grayFill = scene.add.rectangle(0, 0, jarW, 1, 0x8b8b8b).setOrigin(0.5, 1);
    this.grayJar.add([
      this.grayFill,
      scene.add.rectangle(0, 0, jarW, jarH).setOrigin(0.5, 1).setStrokeStyle(2 * s.dpr, 0x6a6a6a),
      mono('容器').setOrigin(0.5, 0).setPosition(0, -jarH + 8 * s.dpr),
    ]);
    this.debugText = mono('').setPosition(16 * s.dpr, 14 * s.dpr);
    this.gray = scene.add.container(0, 0, [
      image('grid').setOrigin(0),
      this.debugText,
      this.grayBody,
      mono('人').setOrigin(0.5).setPosition(s.hero.x, s.counter - u * 2.5),
      this.grayJar,
      this.grayArm,
    ]);

    /* 果汁攤 */
    bakeFlavor(scene, s, 1);
    this.wall = image('wall-1', s.w / 2, s.h / 2);
    this.awning = image('awning-1', s.w / 2, 0).setOrigin(0.5, 0);
    const [sw, sh] = signSize(s);
    this.sign = s.wide
      ? image('sign-1', u * 0.78 + sw / 2, u * 1.3 + sh / 2)
      : s.low
        ? image('sign-1', u * 0.32 + sw / 2, u * 1.14 + sh / 2)
        : image('sign-1', s.w - u * 0.3 - sw / 2, u * 1.36 + sh / 2);
    // 連打數字：人旁邊放得下就放旁邊，放不下就放頭上
    this.beside = s.wide && s.hero.x - u * 2.1 > u * 1.5;
    this.figure = scene.add
      .text(u * (s.wide ? 0.74 : 0.26), s.counter - u * (this.beside ? 0.05 : 3.12), '', { fontFamily: DISPLAY, fontSize: `${u * (this.beside ? 2.1 : s.low ? 1.25 : 1.4)}px`, color: '#fff' })
      .setOrigin(0, 1);
    this.caption = scene.add
      .text(this.figure.x + u * 0.06, this.figure.y, '連打', { fontFamily: '"Juice Black"', fontStyle: '900', fontSize: `${u * (this.beside ? 0.36 : 0.3)}px`, color: INK })
      .setOrigin(0, 1);
    // 價目條掛在靜音鈕左邊，也不掛到箱子掉下來的那一路上
    const right = s.w - MUTE * s.dpr;
    const across = s.wide || s.low;
    const count = across ? clamp(Math.floor((right - s.hit.x - u * 1.04) / (u * 0.76)), 0, STRIPS.length) : 3;
    for (let i = 0; i < count; i++) {
      const x = across ? right - u * (0.5 + (count - 1 - i) * 0.76) : u * (0.62 + i * 0.75);
      this.strips.push(image(`strip${i}-1`, x, u * 0.78).setOrigin(0.5, 0));
    }
    const splatLayer = scene.add.container(0, 0);
    for (let i = 0; i < 44; i++) this.splats.push(image('splat0').setVisible(false));
    splatLayer.add(this.splats);
    for (let i = 0; i < 90; i++) this.crumbs.push(image('px').setVisible(false));

    this.jar = scene.add.container(s.jar.x, s.jar.y);
    this.juice = scene.add.graphics();
    this.jar.add([image('jarBack'), this.juice, image('jarFront')]);

    const per = across ? 9 : 3, side = across ? 2 : 8;
    const edge = (i: number, m: number, size: number) => ((i + 0.5) / m - 0.5) * size;
    for (let i = 0; i < per; i++) for (const y of [-1, 1]) this.bulbs.push(image('drop', this.sign.x + edge(i, per, sw), this.sign.y + (y * sh) / 2));
    for (let i = 0; i < side; i++) for (const x of [-1, 1]) this.bulbs.push(image('drop', this.sign.x + (x * sw) / 2, this.sign.y + edge(i, side, sh)));

    this.body = image('body-1', s.hero.x, s.hero.y);
    this.head = image('head-idle-1', s.hero.x, s.hero.y);
    this.shop = scene.add.container(0, 0, [
      this.wall, this.figure, this.caption, splatLayer, ...this.strips, this.sign, ...this.bulbs, this.jar, this.awning,
      this.body, this.head,
      image('counter', s.w / 2, s.counter).setOrigin(0.5, 0),
    ]);

    /* 會動的東西，兩套皮共用 */
    for (let i = 0; i < 64; i++) this.ghosts.push(image('graybox').setVisible(false));
    for (let i = 0; i < 14; i++) {
      this.boxes.push(image('graybox').setVisible(false));
      this.twos.push(mono('2', 18, '#3c3c3c').setOrigin(0.5).setVisible(false));
    }
    this.star = image('star').setVisible(false);
    this.arm = scene.add.graphics();
    this.fist = image('fist');
    this.drops = scene.add.particles(0, 0, 'px', { emitting: false, lifespan: 1 });
    this.front = scene.add.container(0, 0, [...this.crumbs, ...this.ghosts, this.star, ...this.boxes, ...this.twos, this.arm, this.fist, this.drops]);
    this.rings = scene.add.graphics();
    this.flood = scene.add.graphics();
    this.floodText = image('name-1', s.w / 2, s.h * 0.48).setVisible(false);
    this.root.add([this.gray, this.shop, this.front, this.rings]);
    for (let i = 0; i < 8; i++) {
      const key = `word-${this.name}-${i}`;
      if (!scene.textures.exists(key)) scene.textures.createCanvas(key, 4, 4);
      const word = image(key).setVisible(false);
      this.words.push({ image: word, key, born: -9, life: 1, plain: false, verdict: false });
      this.root.add(word);
    }
    this.root.add([this.flood, this.floodText]);
    for (const text of [this.figure, this.caption]) text.setPadding(u * 0.12);
  }

  /* ---------------------------- 位置 ---------------------------- */

  /** 杯口中央 */
  private mouth(): Spot {
    const { jar } = this.s;
    return { x: jar.x, y: jar.y - JAR.height * jar.k + this.s.u * 0.35 };
  }

  private spot(box: Box, t: number): Spot {
    const { hit, u, counter } = this.s;
    const heavy = this.is('gravity');
    const curve = (p: number) => (heavy ? feel.gravity(p, this.n('gravity')) : p);
    if (box.state === 'flying' && t >= box.at) {
      const p = clamp((t - box.at) / RULES.flight, 0, 1);
      const to = this.mouth();
      const from = { x: hit.x + u * 0.12, y: hit.y };
      const lift = heavy ? u * (box.grade === 'perfect' ? 1.75 : 1.2) * (this.n('gravity') / 2) : 0;
      return { x: lerp(from.x, to.x, p), y: lerp(from.y, to.y, p) - lift * 4 * p * (1 - p) };
    }
    const start = -u * 0.7;
    const second = box.big && box.from > 0 && box.need === 1 && t >= box.from;
    if (t <= box.arrive) {
      const p = (t - box.from) / (box.arrive - box.from);
      if (second) {
        // 大箱子挨了第一拳：往上彈，再掉回來
        const q = Math.abs(p * 2 - 1);
        return { x: hit.x, y: hit.y - u * 1.7 * (1 - (heavy ? q ** this.n('gravity') : q)) };
      }
      return { x: hit.x, y: lerp(start, hit.y, p < 0 ? p : curve(p)) };
    }
    const floor = counter - u * 0.42;
    return { x: hit.x, y: lerp(hit.y, floor, Math.min(1, (t - box.arrive) / RULES.drop)) };
  }

  /* ---------------------------- 事件 ---------------------------- */

  /** hurried：他在亂按。這時候每一下是太早還是太晚都是碰運氣，不要輪流喊 */
  on(event: GameEvent, hurried = false) {
    const { s } = this;
    const { u, hit } = s;
    const color = this.is('color');
    const F = FLAVORS[this.flavor - 1] ?? FLAVORS[0];
    if (event.type === 'hit') {
      const strong = event.grade === 'perfect';
      this.hitAt = event.at;
      this.hitReal = this.now;
      this.hitPower = (strong ? 1 : 0.6) * (event.box.big || event.box.gift ? 1.3 : 1);
      if (strong && (event.combo % 8 === 0 || event.box.gift)) this.greatAt = event.at;
      if (this.is('splash')) this.burst(event.box, event.done);
      if (!color) this.judge(strong ? '剛好' : event.at < event.box.arrive ? '早了點' : '晚了點', 0.5);
    } else if (event.type === 'swing') {
      if (event.off === 'early') this.tooEarly = event.at;
      if (event.off) this.judge(hurried ? '太急' : event.off === 'early' ? '太早' : '太晚', 0.6);
    } else if (event.type === 'miss') {
      this.missAt = event.at;
      this.judge(event.combo > 7 ? `${event.combo} 沒了` : !hurried && event.at - this.tooEarly < RULES.meant ? '太早，漏了' : '漏了', 0.9);
    } else if (event.type === 'floor') {
      if (this.is('splash')) {
        this.stain(hit.x, s.counter - u * 0.12, 0.85, color ? F.juice : '#7a7a7a', -Math.PI / 2);
        this.crumble(hit.x, 7);
      }
    } else if (event.type === 'land') {
      this.surgeSpeed += 9;
      if (this.is('splash')) {
        const { x, y } = this.mouth();
        this.spray(x, y, Math.round(this.n('splash') * 0.4), -110, -70, 0.7);
      }
    } else if (event.type === 'cup') {
      this.cupAt = event.at;
      this.lastFill = event.fill;
      const text = fullness(event.fill);
      const x = s.jar.x - (s.wide ? 0 : u * 0.45), y = s.jar.y - JAR.height * s.jar.k * (color ? 0.6 : 1) - (color ? 0 : u * 0.45);
      this.say(text, x, y, color ? { size: 0.86, life: 1, tilt: -0.08 } : { size: 0.28, life: 1.2, plain: true });
    }
  }

  /**
   * 這一拳打得怎樣。同時只留一個，新的出來舊的就收掉。
   * 灰色的寫在人頭上：箱子從旁邊掉、往另一邊飛，永遠蓋不到那裡。
   */
  private judge(text: string, life: number) {
    const { u, hit, hero, counter } = this.s;
    for (const word of this.words) if (word.verdict) word.image.setVisible(false);
    if (this.is('color')) this.say(text, hit.x + u * 1.15, hit.y - u * 0.95, { size: 0.52, life, tilt: 0.06, verdict: true });
    // 示範的時候，那附近是開場白
    else if (!this.quiet) this.say(text, hero.x, counter - u * 3.22, { size: 0.3, life, plain: true, verdict: true });
  }

  private say(text: string, x: number, y: number, o: { size: number; life: number; tilt?: number; plain?: boolean; verdict?: boolean }) {
    const word = this.words.reduce((a, b) => (a.born < b.born ? a : b));
    const { u } = this.s;
    const color = this.is('color');
    const size = o.size * u;
    const texture = this.scene.textures.get(word.key) as Phaser.Textures.CanvasTexture;
    const g = texture.getContext();
    const font = color ? DISPLAY : MONO;
    const weight = o.plain ? 600 : 800;
    g.font = color ? `${size}px ${font}` : `${weight} ${size}px ${font}`;
    const w = Math.ceil(g.measureText(text).width + size * 0.6), h = Math.ceil(size * 1.6);
    texture.setSize(w, h);
    // 尺寸剛好一樣時 Phaser 不會清掉上一個字
    g.clearRect(0, 0, w, h);
    if (color) drawWord(g, text, w, h, size, font);
    else {
      g.font = `${weight} ${size}px ${font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#333';
      g.fillText(text, w / 2, h / 2);
    }
    texture.refresh();
    word.born = this.now;
    word.life = o.life;
    word.plain = !!o.plain;
    word.verdict = !!o.verdict;
    word.image.setTexture(word.key).setOrigin(0.5).setPosition(x, y).setRotation(o.tilt ?? 0).setAlpha(1).setVisible(true);
  }

  private spray(x: number, y: number, count: number, from: number, to: number, power = 1) {
    const { u, dpr } = this.s;
    const color = this.is('color');
    const F = FLAVORS[Math.max(0, this.flavor - 1)];
    this.drops.setTexture(color ? 'drop' : 'px');
    this.drops.setConfig({
      emitting: false,
      angle: { min: from, max: to },
      speed: { min: u * 2 * power, max: u * 10 * power },
      gravityY: u * 22,
      lifespan: { min: 260, max: 720 },
      scale: { start: color ? 1.15 : 1, end: color ? 0.35 : 0.6, random: true },
      rotate: color ? 0 : { min: 0, max: 360 },
      tint: color ? [hex(F.juice), hex(F.juice), hex(F.light), hex(F.deep)] : [0x6a6a6a, 0x8b8b8b, 0x555555],
    });
    feel.splash(this.drops, x, y, count);
    void dpr;
  }

  private burst(box: Box, done: boolean) {
    const { hit, u } = this.s;
    const color = this.is('color');
    const F = FLAVORS[Math.max(0, this.flavor - 1)];
    const n = this.n('splash') * (box.big ? 1.4 : 1) * (box.grade === 'perfect' ? 1 : 0.55);
    this.spray(hit.x + u * 0.2, hit.y, Math.round(n), done ? -78 : -150, done ? 28 : -30);
    this.star.setPosition(hit.x + u * 0.15, hit.y).setRotation(Math.random() * 3).setTint(color ? 0xffffff : 0xe9e9e9);
    if (n > 0) {
      // 避開杯子，不然會像噴在杯子裡
      const { jar } = this.s;
      let a = 0, x = 0, y = 0;
      for (let tries = 0; tries < 12; tries++) {
        a = -1.35 + Math.random() * 1.6;
        const r = u * (0.7 + Math.random() ** 1.4 * 2.5);
        x = hit.x + Math.cos(a) * r + u * 0.2;
        y = hit.y + Math.sin(a) * r * 0.95;
        if (Math.abs(x - jar.x) > jar.k * 1.35 || y < jar.y - (JAR.height + 0.5) * jar.k) break;
      }
      this.stain(x, y, 0.32 + Math.random() ** 2 * 0.95, color ? (Math.random() < 0.3 ? F.deep : F.juice) : '#ababab', a);
      this.crumble(hit.x + u * 0.8, color ? 0 : 3);
    }
  }

  /** 噴在牆上的，擦不掉，直到換下一杯 */
  private stain(x: number, y: number, scale: number, color: string, angle: number) {
    const image = this.splats[this.nextSplat++ % this.splats.length];
    image
      .setTexture(`splat${Math.floor(Math.random() * SPLATS)}`)
      .setPosition(x, y).setScale(scale).setRotation(angle).setTint(hex(color)).setAlpha(1).setVisible(true)
      .setData('born', this.now).setData('scale', scale);
  }
  /** 灰色世界沒有果汁，碎屑掉在地上 */
  private crumble(x: number, count: number) {
    if (this.is('color')) return;
    const { u, counter } = this.s;
    for (let i = 0; i < count; i++) {
      this.crumbs[this.nextCrumb++ % this.crumbs.length]
        .setPosition(x + (Math.random() - 0.3) * u * 3.2, counter - u * 0.06 - Math.random() ** 3 * u * 0.2)
        .setAngle(Math.random() * 90).setTint(Math.random() < 0.5 ? 0x6a6a6a : 0x8b8b8b).setVisible(true);
    }
  }
  private wipe() {
    for (const image of [...this.splats, ...this.crumbs]) image.setVisible(false);
  }

  /* ---------------------------- 每一格 ---------------------------- */

  update(o: {
    core: JuiceCore; clock: Clock; dt: number; bar?: Bar;
    is(id: SwitchId): boolean; value(id: SwitchId): number;
    nextGift?: SwitchId;
    /** 示範時左上角是開場白，數字先收起來 */
    quiet?: boolean;
  }) {
    const { core, clock, dt } = o;
    const { s } = this;
    const { u } = s;
    this.is = o.is;
    this.n = o.value;
    this.now += dt;
    const t = core.tick - 1 + clock.alpha;
    const color = o.is('color');
    this.quiet = !!o.quiet;
    this.debugText.setVisible(!o.quiet);
    this.dress(color, o.value('color'));

    const squash = o.is('squash') ? o.value('squash') / 100 : 0;
    const since = t - this.hitAt;
    const real = this.now - this.hitReal;
    const beat = o.bar && o.is('music') ? (((t - o.bar.start) % o.bar.beat) + o.bar.beat) % o.bar.beat : -1;
    const beatNo = o.bar ? Math.floor((t - o.bar.start) / o.bar.beat) : 0;
    /** 每一拍從 1 掉到 0 */
    const pulse = beat < 0 ? 0 : Math.exp(-beat / 7);
    const swing = beat < 0 ? 0 : beatNo % 2 ? 1 : -1;

    this.drawBoxes(core, t, o.nextGift, squash);
    this.drawHero(core, t, squash, pulse, swing);
    this.drawJar(core, t, dt, squash, pulse);
    this.drawShop(core, t, dt, squash, pulse, swing, beatNo);
    this.drawWords();
    this.drawRings(real);
    this.star.setVisible(o.is('splash') && since >= 0 && since < 3.2).setScale((color ? 1.15 : 0.95) * this.hitPower * (1 - since * 0.12));
    if (color) this.drawFlood(t);
    else {
      this.flood.clear();
      this.floodText.setVisible(false);
    }

    /* 鏡頭 */
    const { camera } = this;
    camera.setZoom(1);
    camera.setScroll(0, 0);
    if (!reducedMotion()) {
      if (o.is('camera')) {
        const n = o.value('camera') / 100;
        this.closeness += (Math.min(core.combo, 40) / 40 - this.closeness) * Math.min(1, dt * 2);
        feel.camera(camera, real, n * this.hitPower);
        camera.zoom += n * 0.7 * this.closeness;
        const pull = 1 - 1 / camera.zoom;
        camera.setScroll((s.hit.x + u * 1.2 - s.w / 2) * pull, (s.hit.y - u * 0.4 - s.h / 2) * pull);
        // 遠的東西動得少，才有前後
        this.wall.setPosition(s.w / 2 + camera.scrollX * 0.55, s.h / 2 + camera.scrollY * 0.55);
      } else this.wall.setPosition(s.w / 2, s.h / 2);
      if (o.is('shake')) feel.shake(camera, real, o.value('shake') * s.dpr * this.hitPower);
    }
    // 粒子放在容器裡，Phaser 不會自己推它
    this.drops.preUpdate(0, clock.frozen ? dt * 150 : dt * 1000);
  }

  /** 換皮或換口味。水果、人、店面一起換，位置完全不動 */
  private dress(color: boolean, flavor: number) {
    if (this.skin !== color) {
      this.skin = color;
      this.gray.setVisible(!color);
      this.shop.setVisible(color);
      this.wipe();
      for (const word of this.words) word.image.setVisible(false);
      this.flavor = 0;
    }
    if (!color || this.flavor === flavor) return;
    bakeFlavor(this.scene, this.s, flavor);
    this.flavor = flavor;
    const F = FLAVORS[flavor - 1];
    this.wall.setTexture(`wall-${flavor}`);
    this.awning.setTexture(`awning-${flavor}`);
    this.sign.setTexture(`sign-${flavor}`);
    this.body.setTexture(`body-${flavor}`);
    this.strips.forEach((strip, i) => strip.setTexture(`strip${i}-${flavor}`));
    this.figure.setColor(F.figure);
    this.wipe();
  }

  private lookOf(box: Box, nextGift?: SwitchId): string {
    const color = this.is('color');
    const inside = this.opened.get(box.id) ?? (box.gift && box.state !== 'flying' ? nextGift : undefined);
    if (inside) return color ? `gift-${inside}` : `gift-${inside}-gray`;
    if (!color) return 'graybox';
    if (box.gift) return 'pineapple';
    return box.state === 'flying' ? `cut-${this.flavor}` : `fruit-${this.flavor}`;
  }

  private drawBoxes(core: JuiceCore, t: number, nextGift: SwitchId | undefined, squash: number) {
    const { u } = this.s;
    const color = this.is('color');
    const trail = this.is('trail') ? this.n('trail') : 0;
    const F = FLAVORS[Math.max(0, this.flavor - 1)];
    let g = 0;
    this.boxes.forEach((image, i) => {
      const box = core.boxes[i];
      const two = this.twos[i].setVisible(false);
      const gone = !box || (box.state === 'flying' && t >= box.at + RULES.flight) || (box.state === 'missed' && color && t > box.arrive + RULES.drop) || (box.state === 'missed' && t > box.arrive + RULES.drop + 24);
      image.setVisible(!gone);
      if (gone) return;
      const { x, y } = this.spot(box, t);
      const look = this.lookOf(box, nextGift);
      if (look === `fruit-${this.flavor}`) feel.color(image, this.flavor);
      else image.setTexture(look);
      const size = box.big ? 1.42 : 1;
      image.setPosition(x, y).setScale(size).setRotation(0);
      if (box.big && !color) two.setText(String(box.need)).setPosition(x, y).setVisible(box.need > 0);

      const before = this.spot(box, t - 1);
      const vx = x - before.x, vy = y - before.y;
      const speed = Math.hypot(vx, vy) / u;
      const age = t - box.at;
      const struck = (box.state === 'flying' || (box.big && box.need === 1)) && age >= 0;
      if (squash) {
        if (struck && age < 1.5) image.setScale(size * (1 - squash * 0.95), size * (1 + squash * 0.75));
        else if (box.state === 'flying') {
          const long = squash * Math.min(1, speed * 3.4);
          image.setRotation(Math.atan2(vy, vx)).setScale(size * (1 + long), size * (1 - long * 0.7));
          feel.squash(image, age, squash * 0.5);
        } else if (struck) feel.squash(image, age, squash * 0.6);
        else {
          const long = squash * Math.min(0.5, speed * 2.4);
          image.setScale(size * (1 - long * 0.6), size * (1 + long));
        }
      } else if (box.state === 'flying' && this.is('gravity')) image.setRotation(age * 0.3);
      if (!box.gift && this.is('gravity') && !struck && !squash) image.setRotation(0);

      if (trail && box.state !== 'missed' && !(struck && age < 1.5)) {
        // 掉下來的只留一點點，飛出去的才拉滿
        const n = box.state === 'flying' ? trail : Math.ceil(trail / 3);
        const mine = this.ghosts.slice(g, g + n + 1);
        g += n + 1;
        const first = box.state === 'flying' ? box.at : box.from;
        if (mine.length === n + 1) {
          mine[0].setVisible(false);
          feel.trail(mine, (ghost, ago) => {
            const past = this.spot(box, Math.max(first, t - ago));
            ghost.setTexture(image.texture.key).setPosition(past.x, past.y).setRotation(image.rotation)
              .setScale(image.scaleX * (1 - ago * 0.018), image.scaleY * (1 - ago * 0.018))
              .setTintFill(color ? hex(box.gift ? '#ffc61a' : F.juice) : 0x9a9a9a)
              .setVisible(t - ago > first);
          }, n);
        }
      }
    });
    for (; g < this.ghosts.length; g++) this.ghosts[g].setVisible(false);
  }

  private drawHero(core: JuiceCore, t: number, squash: number, pulse: number, swing: number) {
    const { s } = this;
    const { u, hero, hit } = s;
    const color = this.is('color');
    const since = t - core.swingAt;
    const whiff = !core.swingHit;
    const rest = { x: hero.x + u * 0.62, y: hero.y + u * 0.42 };
    const reach = { x: hit.x - u * (whiff ? 0.35 : 0.5), y: hit.y + (whiff ? u * 0.12 : 0) };
    const hold = whiff ? 9 : 5;
    /** 0 收在身邊，1 打出去 */
    let out = since >= 0 && since < hold ? 1 : 0;
    let back = 0;
    if (squash) {
      if (since >= hold) out = 1 - ease.outCubic(clamp((since - hold) / 8, 0, 1));
      const next = core.boxes.find((b) => b.state === 'falling');
      const wait = next ? next.arrive - t : 99;
      if (out < 0.02 && wait < 14 && wait > -4) back = ease.outQuad(clamp(1 - wait / 14, 0, 1));
    }
    const fx = lerp(rest.x, reach.x, out) - back * u * 0.34 * (squash / 0.45);
    const fy = lerp(rest.y, reach.y, out) + back * u * 0.08;

    const lean = squash ? out * 0.09 - back * 0.05 : 0;
    const crouch = squash ? squash * 0.16 * (out * Math.cos(Math.max(0, since) * 0.6) * Math.exp(-Math.max(0, since) / 7) + back * 0.35) : 0;
    const bob = pulse * 0.03;

    if (!color) {
      this.grayBody.setScale(1 + crouch + bob, 1 - crouch - bob).setRotation(lean);
      this.grayArm.setPosition(Math.max(fx, hero.x + u * 0.62), fy).setSize(Math.max(u * 0.5, fx - hero.x - u * 0.3), u * 0.42);
      this.grayArm.setDisplayOrigin(this.grayArm.width, this.grayArm.height / 2);
      this.arm.clear();
      this.fist.setVisible(false);
      return;
    }
    const foot = s.counter + u * 0.6;
    const drop = (foot - hero.y) * (crouch + bob);
    this.body.setOrigin(0.5, 0.5 + (foot - hero.y) / u / 4.2).setPosition(hero.x, foot).setScale(1 + (crouch + bob) * 0.8, 1 - crouch - bob).setRotation(lean);
    const nod = lean * 1.6 + swing * pulse * 0.05;
    const oops = t - this.missAt < 34 && t > this.missAt;
    const great = t - this.greatAt < 44 && t >= this.greatAt;
    const face = oops ? 'oops' : great ? 'great' : (since >= 0 && since < 12) || back > 0.4 ? 'hit' : t % 190 < 7 ? 'blink' : 'idle';
    this.head
      .setTexture(`head-${face}-${this.flavor}`)
      .setPosition(hero.x + u * 0.06 + lean * u * 1.6, hero.y - u * 0.8 + drop * 1.1 - (oops ? Math.max(0, 1 - (t - this.missAt) / 8) * u * 0.1 : 0))
      .setRotation(nod);

    /* 手臂 */
    const shoulder = { x: hero.x + u * (0.52 + lean), y: hero.y + u * 0.13 + drop };
    const punch = this.fist.setVisible(true).setPosition(fx, fy);
    const bulge = squash && since >= 0 ? squash * Math.exp(-since / 4) : 0;
    punch.setScale(1.3 * (1 + bulge * 0.35), 1.3 * (1 + bulge * 0.35)).setRotation(out > 0.3 ? 0 : -0.9 * (1 - out) - back * 0.15);
    const wrist = { x: fx - Math.cos(punch.rotation) * u * 0.5, y: fy - Math.sin(punch.rotation) * u * 0.5 };
    const elbow = out > 0.3
      ? { x: lerp(shoulder.x, wrist.x, 0.5), y: lerp(shoulder.y, wrist.y, 0.5) + u * 0.06 * (1 - out) }
      : { x: shoulder.x - u * (0.02 + back * 0.3), y: shoulder.y + u * 0.62 };
    const line = (points: Spot[], width: number, tint: number) => {
      this.arm.lineStyle(width, tint, 1);
      for (let i = 1; i < points.length; i++) this.arm.lineBetween(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
      this.arm.fillStyle(tint, 1);
      for (const p of points) this.arm.fillCircle(p.x, p.y, width / 2);
    };
    const sleeve = { x: lerp(shoulder.x, elbow.x, 0.62), y: lerp(shoulder.y, elbow.y, 0.62) };
    this.arm.clear();
    line([shoulder, elbow, wrist], u * 0.42, INK_HEX);
    line([shoulder, elbow, wrist], u * 0.31, SKIN_HEX);
    line([shoulder, sleeve], u * 0.54, INK_HEX);
    line([shoulder, sleeve], u * 0.43, hex(FLAVORS[this.flavor - 1].blouse));
  }

  /** 換杯子：舊的往右滑走，新的滑進來 */
  private slide(t: number): { x: number; fresh: boolean } {
    const p = (t - this.cupAt - 6) / 20;
    const far = this.s.w - this.s.jar.x + this.s.u * 2;
    if (p < 0) return { x: 0, fresh: t < this.cupAt };
    if (p < 1) return { x: far * (this.is('squash') ? ease.inCubic(p) : p), fresh: false };
    if (p < 2) return { x: far * (this.is('squash') ? 1 - ease.outCubic(p - 1) : 2 - p), fresh: true };
    return { x: 0, fresh: true };
  }

  private drawJar(core: JuiceCore, t: number, dt: number, squash: number, pulse: number) {
    const { s } = this;
    const { x, fresh } = this.slide(t);
    const target = Math.min(1.08, t >= this.cupAt && !fresh ? this.lastFill : core.fill);
    this.level += (target - this.level) * (target < this.level - 0.3 ? 1 : Math.min(1, dt * 14));
    // 液面是一條彈簧
    const step = Math.min(dt, 0.033);
    this.surgeSpeed += (-this.surge * 260 - this.surgeSpeed * 5) * step;
    this.surge += this.surgeSpeed * step;

    if (!this.is('color')) {
      this.grayJar.x = s.jar.x + x;
      this.grayFill.setSize(this.grayFill.width, Math.min(1, this.level) * JAR.height * s.jar.k);
      this.grayFill.setDisplayOrigin(this.grayFill.width / 2, this.grayFill.height);
      this.grayJar.setScale(1 + (squash ? this.surge * 0.12 : 0), 1 - (squash ? this.surge * 0.12 : 0) - pulse * 0.02);
      return;
    }
    const k = s.jar.k;
    const tilt = squash ? clamp(-x / s.u, -1, 1) * 0.08 : 0;
    this.jar.setPosition(s.jar.x + x, s.jar.y - pulse * s.u * 0.05).setRotation(tilt);
    this.jar.setScale(1 + (squash ? this.surge * 0.09 : 0), 1 - (squash ? this.surge * 0.09 : 0));
    const F = FLAVORS[this.flavor - 1];
    const g = this.juice.clear();
    const h = Math.min(1, this.level * 0.92);
    if (h < 0.01) return;
    const wave = (0.03 + Math.min(0.13, Math.abs(this.surge) * 0.32 + Math.abs(this.surgeSpeed) * 0.01)) * k;
    const top = -h * JAR.height * k;
    const inset = 0.045 * k;
    const shape = (lift: number) => {
      const points: Spot[] = [{ x: -(JAR.bottom * k - inset), y: -0.05 * k }];
      for (let i = 0; i <= 18; i++) {
        const q = i / 18;
        const y = Math.min(-0.06 * k, top + lift + Math.sin(q * 6 + this.now * 7) * wave + this.surge * 0.4 * k * Math.cos(q * Math.PI));
        const half = jarHalf(clamp(-y / k / JAR.height, 0, 1)) * k - inset;
        points.push({ x: -half + q * half * 2, y });
      }
      points.push({ x: JAR.bottom * k - inset, y: -0.05 * k });
      return points as Phaser.Math.Vector2[];
    };
    g.fillStyle(hex(F.light), 1).fillPoints(shape(0), true);
    g.fillStyle(hex(F.juice), 1).fillPoints(shape(0.09 * k), true);
    // 果肉跟著晃
    g.fillStyle(hex(F.deep), 0.55);
    for (let i = 0; i < 9; i++) {
      const y = -(((i * 0.37 + this.now * 0.05 * (1 + (i % 3))) % 1) * h * 0.86 + 0.06) * JAR.height * k;
      const half = jarHalf(-y / k / JAR.height) * k * 0.8;
      g.fillCircle(Math.sin(i * 5.1 + this.now * 0.8) * half, y, k * (0.022 + (i % 3) * 0.014));
    }
  }

  private drawShop(core: JuiceCore, t: number, dt: number, squash: number, pulse: number, swing: number, beatNo: number) {
    const { s } = this;
    if (!this.is('color')) {
      const percent = Math.round(core.fill * 100);
      const text = `連打 ${core.combo}\n容器 ${percent}%\n第 ${core.cup + 1} 個`;
      if (this.debugText.text !== text) this.debugText.setText(text);
      return;
    }
    const kick = Math.exp(-Math.max(0, t - this.hitAt) / 9);
    this.strips.forEach((strip, i) => {
      const flap = this.is('squash') || this.is('shake') ? Math.sin(this.now * 13 + i) * kick * 0.07 : 0;
      strip.setRotation(flap + swing * pulse * 0.06 * (i % 2 ? 1 : -1));
    });
    const label = core.combo > 1 ? String(core.combo) : '';
    if (this.figure.text !== label) this.figure.setText(label);
    // 最多寫到人旁邊；寫在頭上的時候，寫到箱子掉下來的那一路為止
    const edge = this.beside ? s.hero.x - s.u * 1.35 : s.hit.x - s.u * (s.low ? 1.7 : 0.56);
    const fit = clamp((edge - this.figure.x) / Math.max(1, this.figure.width), 0.4, 1);
    this.figure.setScale(fit * (1 + (squash ? kick * 0.14 : 0) + pulse * 0.03));
    this.caption.setVisible(label !== '');
    // 上面掛了招牌就寫在數字後面，不然寫在數字上面
    if (s.low) this.caption.setPosition(this.figure.x + this.figure.width * this.figure.scaleX, this.figure.y - s.u * 0.2);
    else this.caption.setY(this.figure.y - this.figure.height * this.figure.scaleY * 0.86);
    this.bulbs.forEach((bulb, i) => {
      const lit = pulse > 0 && (i + beatNo) % 2 === 0;
      bulb.setTint(lit ? 0xffe14d : 0xfff6e3).setScale(lit ? 0.85 + pulse * 0.5 : 0.7);
    });
    this.splats.forEach((image) => {
      if (!image.visible || !squash) return;
      const age = this.now - image.getData('born');
      if (age < 0.2) image.setScale(image.getData('scale') * ease.outBack(clamp(age / 0.16, 0, 1)));
    });
    void dt;
  }

  private drawRings(age: number) {
    const g = this.rings.clear();
    const life = 0.3;
    // 收尾細到剩一條線就不畫了
    if (!this.is('sound') || age > life * 0.8) return;
    const { u, hit } = this.s;
    const color = this.is('color');
    const p = age / life;
    const turn = -0.62;
    const half = 0.5;
    for (let i = 0; i < this.n('sound'); i++) {
      const r = u * (0.92 + i * 0.27 + ease.outCubic(p) * 0.34);
      const width = u * 0.1 * this.hitPower * (1 - p);
      if (color) g.lineStyle(width + u * 0.09 * (1 - p), INK_HEX, 1).beginPath().arc(hit.x + u * 0.1, hit.y, r, turn - half - 0.03, turn + half + 0.03).strokePath();
      g.lineStyle(width, color ? 0xfff6e3 : 0x6a6a6a, 1).beginPath().arc(hit.x + u * 0.1, hit.y, r, turn - half, turn + half).strokePath();
    }
  }

  private drawWords() {
    const bouncy = this.is('squash');
    for (const { image: text, born, life, plain } of this.words) {
      if (!text.visible) continue;
      const age = (this.now - born) / life;
      if (age >= 1) {
        text.setVisible(false);
        continue;
      }
      text.setAlpha(age > 0.75 ? (1 - age) * 4 : 1);
      text.setScale(plain || !bouncy ? 1 : ease.outBack(Math.min(1, age * life * 9)));
    }
  }

  /** 果汁淹過整個畫面，退掉之後已經是下一種口味 */
  private drawFlood(t: number) {
    const g = this.flood.clear();
    this.floodText.setVisible(false);
    const age = t - this.cupAt - FLOOD.wait;
    const { rise, hold, drain } = FLOOD;
    if (this.cupAt < 0 || age < 0 || age > rise + hold + drain) return;
    const { w, h, u } = this.s;
    const F = FLAVORS[this.flavor - 1];
    let cover = 1;
    if (age < rise) cover = ease.outQuad(age / rise);
    else if (age > rise + hold) cover = 1 - ease.inQuad((age - rise - hold) / drain);
    const pad = u;
    if (reducedMotion()) {
      g.fillStyle(hex(F.juice), cover).fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
    } else {
      const line = (lift: number) => {
        const y = lerp(h + u * 0.9, -u * 0.9, cover) + lift;
        const points: Spot[] = [{ x: -pad, y: h + pad }];
        for (let i = 0; i <= 72; i++) {
          const x = -pad + ((w + pad * 2) * i) / 72;
          const q = x / u;
          points.push({ x, y: y + Math.sin(q * 1.1 + t * 0.28) * u * 0.16 + Math.sin(q * 0.47 - t * 0.2) * u * 0.3 });
        }
        points.push({ x: w + pad, y: h + pad });
        return points as Phaser.Math.Vector2[];
      };
      g.fillStyle(INK_HEX, 1).fillPoints(line(-u * 0.07), true);
      g.fillStyle(hex(F.light), 1).fillPoints(line(0), true);
      g.fillStyle(hex(F.juice), 1).fillPoints(line(u * 0.22), true);
    }
    if (age >= FLOOD_TURN - FLOOD.wait && age < rise + hold + drain * 0.35) {
      this.floodText.setTexture(`name-${this.flavor}`).setVisible(true).setScale(this.is('squash') ? ease.outBack(clamp((age - rise) / 7, 0, 1)) : 1);
    }
  }
}
