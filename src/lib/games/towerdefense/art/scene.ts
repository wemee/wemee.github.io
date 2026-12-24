/** 把一局遊戲畫出來。只讀 core 的狀態和事件，不改它；沒有 DOM，node 裡也能畫。 */
import { clamp, createParticles, createShake, createSpring, damp, ease, lerp } from '@/lib/kit/juice';
import { HAND, ITEMS, RECIPES, type Layout } from '../config';
import type { TowerDefense } from '../core';
import type { Nav } from '../nav';
import type { Match } from '../recipes';
import type { Ant, AntKind, GameEvent, Item, ItemKind, Point, RecipeId } from '../types';
import { antShadow, createAntSprites, drawGecko, drawHand, drawHelmet, drawRoach, type AntSprites } from './ants';
import { CAKE_H, drawCake, drawCrumb, drawPlate } from './cake';
import { drawBolt, drawChain, drawGust, drawPop, drawReach, drawStamp, drawTag, drawThanks, drawTrail, stampSize } from './fx';
import { drawGloss, drawGround, drawItem, drawPuddles, drawSlipper, flame, type ItemPose } from './items';
import { CREAM, INK, RED, TAU, label, noise, oval, sheet, type Ctx } from './pen';
import { HEM, clipToTable, drawCup, drawRemote, drawTable, type Rect } from './table';
import { overlap, placeTags, tagBox, tagUnit, type Box, type Tag } from './tags';

export interface Ghost {
  kind: ItemKind | 'slipper';
  x: number;
  y: number;
  ok: boolean;
  /** 放不下的理由，寫在東西旁邊 */
  why: string;
  level: number;
  angle: number;
  /** 搬動中的那一個 */
  id?: number;
  /** 放下去之後螞蟻會怎麼走 */
  nav?: Nav;
}

export interface Ui {
  ghost: Ghost | null;
  selected: number;
  /** 教學：把 kind 從 from 拖到 to */
  coach: { kind: ItemKind; from: Point; to: Point; text: string } | null;
  /** 手上的東西放在這裡會跟哪一樣湊成一道菜 */
  match: Match | null;
  /** 第一次湊到的食譜，章蓋大一點 */
  fresh: Set<RecipeId>;
  calm: boolean;
  /** 湊到過的菜，拖東西時叫得出名字；沒湊過的只給一個問號 */
  known: Set<RecipeId>;
  /** 被頁面上的按鈕蓋住的地方（桌子座標），紙條要避開 */
  taken: Box[];
}

/** 畫布上哪一塊給桌子：css px */
export interface Placement {
  width: number;
  height: number;
  dpr: number;
  scale: number;
  ox: number;
  oy: number;
  /** 木頭比桌子座標 0 再往外多少 */
  rim: { x: number; top: number };
}

interface Corpse {
  kind: AntKind;
  x: number;
  y: number;
  a: number;
  age: number;
  how: 'zap' | 'salt' | 'burn' | 'flat' | 'gone';
}

interface Standee {
  y: number;
  x: number;
  top: number;
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

const TRAIL_POINTS = 56;
/** 浮出來的字往上飄多少 */
const RISE = 24;

export class Scene {
  time = 0;
  /** 0～1，大連鎖的時候四周暗下來 */
  dusk = 0;
  overAge = -1;
  private bg: HTMLCanvasElement | null = null;
  private place!: Placement;
  private sprites!: AntSprites;
  /** 珍奶和遙控器站在桌上，會擋住後面的東西，不能畫在底圖裡 */
  private props: Standee[] = [];
  private plate: Standee | null = null;
  private cakeSheet: { key: string; canvas: HTMLCanvasElement; scale: number } | null = null;

  private bolts: { from: Point; to: Point; age: number; seed: number }[] = [];
  private pops: { x: number; y: number; age: number; size: number; color: string }[] = [];
  private corpses: Corpse[] = [];
  private falls: { kind: AntKind; x: number; y: number; a: number; age: number; vx: number; vy: number }[] = [];
  private gusts: { item: Item; age: number; fire: boolean }[] = [];
  private grains: { from: Point; to: Point; age: number }[] = [];
  private returns: { id: number; x: number; y: number; age: number }[] = [];
  private tongues: { x: number; y: number; to: Point; age: number }[] = [];
  private slams: { x: number; y: number; age: number; hits: number }[] = [];
  private texts: { text: string; x: number; y: number; age: number; size: number; color: string; life: number; box: Box }[] = [];
  /** 蛋糕被搬走幾口。連著丟就加上去，不會一行疊一行 */
  private loss = { n: 0, age: 9, pop: createSpring({ hz: 5, damping: 0.4 }) };
  private tags: { tag: Tag; x: number; y: number; age: number; alpha: number }[] = [];
  private tagKey: unknown[] = [];
  private stamps: { id: RecipeId; box: Box; age: number; fresh: boolean }[] = [];
  private live = new Map<number, number>();
  private flash = new Map<number, number>();
  private born = new Map<number, number>();
  private shakes = new Map<number, number>();
  private pops3 = new Map<number, number>();
  /** 桌上的殘留：鹽粒、醬油腳印、焦痕 */
  private marks: { x: number; y: number; age: number; life: number; kind: 'salt' | 'soy' | 'ash' | 'crumb'; r: number }[] = [];
  private chain = { n: 0, x: 0, y: 0, age: 9, pop: createSpring({ hz: 5, damping: 0.35 }) };
  private trails = new Map<number, { points: Point[]; alpha: number }>();
  private sparks = createParticles(500);
  private shake = createShake({ max: 13 });

  resize(game: TowerDefense, place: Placement) {
    this.place = place;
    const { width, height, dpr, scale, ox, oy } = place;
    const [canvas, g] = sheet(width * dpr, height * dpr);
    g.setTransform(scale * dpr, 0, 0, scale * dpr, ox * dpr, oy * dpr);
    drawTable(g, game.layout, this.view(), scale * dpr, place.rim);
    this.bg = canvas;
    this.sprites = createAntSprites(scale * dpr);
    const k = scale * dpr;
    const { cake, plate } = game.layout;
    const { cup, remote } = game.layout.props;
    const stand = (at: Point, w: number, h: number, paint: (c: Ctx) => void) => {
      const [c, t] = sheet(w * k, h * k);
      t.scale(k, k);
      t.translate(w / 2 - at.x, h / 2 - at.y);
      paint(t);
      return { y: at.y, x: at.x - w / 2, top: at.y - h / 2, canvas: c, w, h };
    };
    // 醬油流到盤子底下，不是盤子上面
    this.plate = stand(cake, plate * 2 + 60, plate * 2 + 60, (t) => drawPlate(t, cake, plate));
    this.props = [
      stand(cup, 230, 190, (t) => drawCup(t, cup.x, cup.y, cup.r)),
      stand(remote[1], 170, 170, (t) => drawRemote(t, game.layout)),
    ];
    this.cakeSheet = null;
  }

  /** 換一局：特效清掉，桌子不用重畫 */
  reset() {
    this.bolts = [];
    this.pops = [];
    this.corpses = [];
    this.falls = [];
    this.gusts = [];
    this.grains = [];
    this.returns = [];
    this.tongues = [];
    this.slams = [];
    this.texts = [];
    this.stamps = [];
    this.marks = [];
    this.trails.clear();
    this.live.clear();
    this.flash.clear();
    this.born.clear();
    this.sparks.clear();
    this.chain.age = 9;
    this.loss.age = 9;
    this.tags = [];
    this.tagKey = [];
    this.dusk = 0;
    this.overAge = -1;
  }

  /** 桌上的人突然被收走（示範換手時），螞蟻四散 */
  scatter(game: TowerDefense) {
    const { cake } = game.layout;
    for (const ant of game.ants) {
      const a = Math.atan2(ant.y - cake.y, ant.x - cake.x) + (noise(ant.id) - 0.5);
      this.falls.push({ kind: ant.kind, x: ant.x, y: ant.y, a, age: 0, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420 });
    }
  }

  private view(): Rect {
    const { width, height, scale, ox, oy } = this.place;
    return { x: -ox / scale, y: -oy / scale, width: width / scale, height: height / scale };
  }

  /** 桌子（含木頭）看得到的範圍，浮出來的字都要留在裡面 */
  private room({ w, h }: Layout): Box {
    const v = this.view();
    const { scale, rim } = this.place;
    const x = Math.max(v.x + 5 / scale, -rim.x);
    const y = -rim.top;
    return { x, y, width: Math.min(v.x + v.width - 5 / scale, w + rim.x) - x, height: h - y };
  }

  /** 桌上現在有字的地方：浮字、章、連鎖、少一口、紙條 */
  private words({ layout }: TowerDefense): Box[] {
    const out = [...this.texts.map((t) => t.box), ...this.stamps.map((s) => s.box), ...this.tags.map((t) => tagBox(t.tag))];
    if (this.chain.age < 1.1 && this.chain.n >= 4) {
      const { x, y } = this.chainAt(layout);
      const size = 40 + Math.min(this.chain.n, 30) * 1.7;
      out.push({ x: x - size * 1.15, y: y - size * 0.65, width: size * 2.4, height: size * 1.3 });
    }
    if (this.loss.age < 1.7) out.push({ x: layout.cake.x - 60, y: layout.cake.y + layout.plate + 4, width: 120, height: 40 });
    return out;
  }
  /** 想寫在 (x, y)，但不出畫面、也不疊到別的字：上下挪一挪，挑最空的 */
  private clearSpot(x: number, y: number, w: number, h: number, game: TowerDefense): Box {
    const room = this.room(game.layout);
    const taken = this.words(game);
    const cx = clamp(x, room.x + w / 2, room.x + room.width - w / 2);
    let best!: Box;
    let bestCost = Infinity;
    for (let k = 0; k < 13; k++) {
      const cy = clamp(y + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 18, room.y + h / 2, room.y + room.height - h / 2);
      const box = { x: cx - w / 2, y: cy - h / 2, width: w, height: h };
      const cost = taken.reduce((sum, t) => sum + overlap(box, t), 0) + k;
      if (cost < bestCost) [best, bestCost] = [box, cost];
    }
    return best;
  }
  /** 浮出來的字 */
  say(text: string, x: number, y: number, game: TowerDefense, { size = 20, color = INK, life = 1.3 } = {}) {
    const h = size * 1.4 + RISE;
    const box = this.clearSpot(x, y - RISE / 2, size * (text.length + 0.5), h, game);
    this.texts.push({ text, x: box.x + box.width / 2, y: box.y + h - size * 0.7, age: 0, size, color, life, box });
  }
  private chainAt({ w, h }: Layout): Point {
    return { x: clamp(this.chain.x, 120, w - 130), y: clamp(this.chain.y - 74 - this.chain.age * 12, 54, h - 30) };
  }

  event(e: GameEvent, game: TowerDefense, ui: Ui) {
    const { cake } = game.layout;
    switch (e.type) {
      case 'place':
      case 'move':
      case 'upgrade':
        this.born.set(e.item.id, this.time);
        this.sparks.burst({ x: e.item.x, y: e.item.y + 4, count: 10, speed: [40, 130], size: [2, 4], life: [0.2, 0.45], drag: 5, color: e.item.kind === 'soy' ? ['#5a2410', '#7a3a18'] : ['#fff3dc', '#f2978a'] });
        break;
      case 'live':
        for (const id of e.items) this.live.set(id, this.time);
        break;
      case 'zap':
        this.bolts.push({ from: { ...e.from }, to: e.to, age: 0, seed: this.time * 60 + e.n });
        this.pops.push({ x: e.to.x, y: e.to.y, age: 0, size: e.wet ? 1.05 : 0.8, color: e.wet ? '#eaf6ff' : '#fff6c8' });
        this.flash.set(e.ant, this.time + 0.13);
        if (e.total >= 5) this.shake.hit(0.13);
        break;
      case 'salt':
        this.shakes.set(e.item.id, this.time);
        this.grains.push({ from: { x: e.item.x, y: e.item.y - 34 }, to: e.to, age: 0 });
        break;
      case 'saltHit':
        this.sparks.burst({ x: e.at.x, y: e.at.y, count: 14, speed: [30, 150], size: [1.4, 2.8], life: [0.15, 0.4], drag: 6, color: ['#fff', '#dfe8f4'] });
        for (let i = 0; i < 9; i++) this.mark('salt', e.at.x + (Math.random() - 0.5) * e.r * 1.8, e.at.y + (Math.random() - 0.5) * e.r * 1.5, 1.4, 5);
        break;
      case 'gust':
        this.gusts.push({ item: e.item, age: 0, fire: e.fire });
        this.shakes.set(e.item.id, this.time);
        break;
      case 'ignite':
        this.sparks.burst({ x: e.ant.x, y: e.ant.y, count: 4, speed: [30, 90], size: [2, 4], life: [0.2, 0.5], gravity: -160, color: ['#ffb02e', '#ff6a1f'] });
        break;
      case 'die': {
        const { ant, cause } = e;
        const how = cause === 'zap' ? 'zap' : cause === 'burn' ? 'burn' : cause === 'slam' ? 'flat' : cause === 'gecko' ? 'gone' : 'salt';
        if (how !== 'gone') this.corpses.push({ kind: ant.kind, x: ant.x, y: ant.y, a: ant.a + (Math.random() - 0.5) * 1.6, age: 0, how });
        if (this.corpses.length > 90) this.corpses.shift();
        if (how === 'zap' || how === 'burn') {
          this.sparks.burst({ x: ant.x, y: ant.y, count: 5, speed: [20, 90], size: [1.5, 3.4], life: [0.3, 0.7], gravity: -60, color: ['#3a3038', '#6b5a62', '#a89aa0'] });
          this.mark('ash', ant.x, ant.y, 9, 7);
        }
        this.flash.delete(ant.id);
        if (ant.kind === 'roach') {
          this.shake.hit(0.6);
          this.say('+25', ant.x, ant.y - 26, game, { size: 26, color: '#8a5207' });
        }
        break;
      }
      case 'fall':
        this.falls.push({ kind: e.ant.kind, x: e.ant.x, y: e.ant.y, a: e.ant.a, age: 0, vx: e.ant.vx * 0.5, vy: e.ant.vy * 0.5 });
        break;
      case 'bite':
        this.sparks.burst({ x: e.at.x, y: e.at.y - 14, count: 9, speed: [20, 90], size: [1.6, 4], life: [0.3, 0.6], gravity: 200, color: ['#f0c56d', '#fffaf0', '#e85055'] });
        this.mark('crumb', e.piece.x + (Math.random() - 0.5) * 20, e.piece.y + (Math.random() - 0.5) * 14, 2.4, 40);
        break;
      case 'drop':
        this.sparks.burst({ x: e.at.x, y: e.at.y, count: 6, speed: [20, 80], size: [1.6, 3], life: [0.2, 0.5], color: ['#f0c56d', '#fffaf0'] });
        break;
      case 'rescue':
        this.returns.push({ id: e.piece.id, x: e.at.x, y: e.at.y, age: 0 });
        break;
      case 'steal':
        // 寫在盤子下面：門口那裡正要貼下一波的紙條
        this.loss.n = this.loss.age < 1.2 ? this.loss.n + e.count : e.count;
        this.loss.age = 0;
        this.loss.pop.kick(8);
        break;
      case 'chain':
        this.chain.n = e.n;
        if (this.chain.age > 0.7) Object.assign(this.chain, { x: e.at.x, y: e.at.y });
        this.chain.x = lerp(this.chain.x, e.at.x, 0.25);
        this.chain.y = lerp(this.chain.y, e.at.y, 0.25);
        this.chain.age = 0;
        this.chain.pop.kick(9);
        if (e.n === 10 || e.n === 20 || e.n === 30) this.shake.hit(0.4);
        break;
      case 'recipe':
        {
          const fresh = ui.fresh.has(e.id);
          const [w, h] = stampSize(RECIPES[e.id].name, fresh);
          this.stamps.push({ id: e.id, age: 0, fresh, box: this.clearSpot(e.at.x, e.at.y + (fresh ? 92 : 58), w, h, game) });
        }
        break;
      case 'slap':
        this.shake.hit(0.22);
        this.pops.push({ x: e.hand.x - (e.hand.x - e.hand.from.x) * 0.06, y: e.hand.y, age: 0, size: 1.7, color: '#fff' });
        this.slapAt = this.time;
        if (e.left <= 0) this.say('噢！', e.hand.x, e.hand.y - 56, game, { size: 34, color: RED });
        break;
      case 'guest':
        if (e.kind === 'roach') this.shake.hit(0.3);
        break;
      case 'tongue':
        this.tongues.push({ x: e.gecko.x + Math.cos(e.gecko.a) * 54, y: e.gecko.y + Math.sin(e.gecko.a) * 54, to: e.to, age: 0 });
        break;
      case 'topple':
        this.shake.hit(0.25);
        this.say('倒了', e.item.x, e.item.y - 48, game);
        break;
      case 'takeoff':
        this.say('牠飛了！', e.ant.x, e.ant.y - 50, game, { size: 34, color: RED, life: 1.6 });
        this.shake.hit(0.5);
        break;
      case 'slam':
        this.slams.push({ x: e.at.x, y: e.at.y, age: 0, hits: e.hits });
        this.shake.hit(0.95);
        this.sparks.burst({ x: e.at.x, y: e.at.y, count: 26, speed: [120, 360], size: [2, 6], life: [0.25, 0.6], drag: 5, color: ['#fff3dc', '#f2978a', '#d6322b'] });
        // 一次只說一句：打空就不「啪」了
        if (e.cake) this.say('那是蛋糕！', cake.x, cake.y - 80, game, { size: 32, color: RED, life: 1.8 });
        else if (!e.hits) this.say('沒打到', e.at.x, e.at.y - 60, game, { size: 27 });
        else this.say('啪！', e.at.x + 56, e.at.y - 46, game, { size: 46, color: RED, life: 0.55 });
        break;
      case 'over':
        this.overAge = 0;
        this.trails.clear();
        break;
    }
  }
  private slapAt = -9;

  private mark(kind: 'salt' | 'soy' | 'ash' | 'crumb', x: number, y: number, r: number, life: number) {
    this.marks.push({ kind, x, y, r, life, age: 0 });
    if (this.marks.length > 420) this.marks.shift();
  }

  /** dt 是遊戲時間（慢動作時跟著慢） */
  update(dt: number, game: TowerDefense) {
    this.time += dt;
    this.sparks.update(dt);
    this.chain.pop.update(dt);
    const older = <T extends { age: number }>(list: T[], life: (o: T) => number) => {
      for (const o of list) o.age += dt;
      return list.filter((o) => o.age < life(o));
    };
    this.bolts = older(this.bolts, () => 0.2);
    this.pops = older(this.pops, () => 0.3);
    this.corpses = older(this.corpses, () => 6);
    this.falls = older(this.falls, () => 0.9);
    this.gusts = older(this.gusts, () => 0.75);
    this.grains = older(this.grains, () => 0.24);
    this.tongues = older(this.tongues, () => 0.22);
    this.slams = older(this.slams, () => 0.8);
    this.texts = older(this.texts, (o) => o.life);
    this.stamps = older(this.stamps, (o) => (o.fresh ? 2 : 1.1));
    this.marks = older(this.marks, (o) => o.life);
    this.chain.age += dt;
    this.loss.age += dt;
    this.loss.pop.update(dt);
    for (const r of this.returns) r.age += dt;
    for (const r of this.returns) if (r.age >= 0.38) this.pops3.set(r.id, this.time);
    this.returns = this.returns.filter((r) => r.age < 0.38);
    this.dusk = damp(this.dusk, 0, 2.6, dt);
    if (this.overAge >= 0) this.overAge += dt;
    for (const f of this.falls) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
    }
    // 沾了醬油的腳印
    for (const ant of game.ants) {
      if (ant.puddle || game.time > ant.wetUntil || Math.random() > dt * 7) continue;
      this.mark('soy', ant.x + (Math.random() - 0.5) * 10, ant.y + (Math.random() - 0.5) * 10, 1.5, 3.5);
    }
  }

  draw(g: Ctx, game: TowerDefense, alpha: number, frame: number, ui: Ui) {
    const { scale, ox, oy, dpr, width, height } = this.place;
    const { cake } = game.layout;
    const calm = ui.calm;
    this.shake.update(frame);

    g.setTransform(1, 0, 0, 1, 0, 0);
    // 結局鏡頭推向空盤子
    // 減少動態時不推鏡頭，直接切到推近後的畫面，不然結局那張紙會蓋住盤子
    const zoomIn = this.overAge <= 0 ? 0 : calm ? 1 : ease.inOutCubic(clamp(this.overAge / 2.4, 0, 1));
    const zoom = 1 + zoomIn * (width > height ? 0.75 : 0.45);
    const [cx, cy] = [(ox + cake.x * scale) * dpr, (oy + (cake.y - 40) * scale) * dpr];
    const [tx, ty] = [width * dpr * (width <= height ? 0.5 : height < 520 || width < 1100 ? 0.3 : 0.36), height * dpr * (width > height ? 0.56 : 0.36)];
    const camX = lerp(0, tx - cx, zoomIn);
    const camY = lerp(0, ty - cy, zoomIn);
    const base = () => {
      g.setTransform(zoom, 0, 0, zoom, cx - cx * zoom + camX + this.shake.x * dpr * 0.7, cy - cy * zoom + camY + this.shake.y * dpr * 0.7);
    };
    base();
    if (this.bg) g.drawImage(this.bg, 0, 0);
    g.scale(scale * dpr, scale * dpr);
    g.translate(ox / scale, oy / scale);

    this.drawMarks(g);
    const poses = game.items.map((item) => this.pose(item, game, ui));
    this.spill(g, game, () => drawPuddles(g, poses.filter((p) => p.kind === 'soy')));
    const plate = this.plate!;
    g.drawImage(plate.canvas, plate.x, plate.top, plate.w, plate.h);
    for (const p of poses) if (p.kind !== 'soy') drawGround(g, p);
    this.spill(g, game, () => poses.forEach((p) => drawGloss(g, p)));
    // 桌面暗下來、東西不暗，電光才會亮
    if (this.dusk > 0.02 && !calm) {
      const v = this.view();
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `rgba(58,40,120,${0.62 * this.dusk})`;
      g.fillRect(v.x - 40, v.y - 40, v.width + 80, v.height + 80);
      g.restore();
    }
    this.drawLive(g, game);
    this.drawTrails(g, game, ui, frame);
    const chosen = ui.selected && !ui.ghost && game.item(ui.selected);
    if (chosen) drawReach(g, chosen.kind, chosen.x, chosen.y, chosen.level, chosen.angle, true, this.time);

    // 桌上的死螞蟻
    for (const c of this.corpses) this.drawCorpse(g, c);

    // 影子一次畫完
    g.fillStyle = 'rgba(46,18,52,.28)';
    for (const ant of game.ants) {
      if (ant.kind === 'roach') continue;
      antShadow(g, ant.kind, lerp(ant.px, ant.x, alpha), lerp(ant.py, ant.y, alpha));
      g.fill();
    }
    for (const c of game.crumbs) {
      const bob = Math.sin(this.time * 5 + c.id) * 1.4;
      g.strokeStyle = `rgba(255,253,240,${0.55 + 0.35 * Math.sin(this.time * 6 + c.id)})`;
      g.lineWidth = 2.6;
      oval(g, c.x, c.y + 1, 17 + bob, 14 + bob);
      g.stroke();
      drawCrumb(g, c.id, c.x, c.y - 2 - Math.abs(bob), 1.25);
    }

    // 有高度的東西照前後順序畫
    const things: { y: number; draw(): void }[] = [];
    things.push({ y: cake.y + 6, draw: () => this.drawCake(g, game) });
    for (const p of this.props) things.push({ y: p.y, draw: () => g.drawImage(p.canvas, p.x, p.top, p.w, p.h) });
    for (const p of poses) if (p.scale) things.push({ y: p.y, draw: () => drawItem(g, p) });
    for (const ant of game.ants) {
      if (ant.flying) continue;
      const x = lerp(ant.px, ant.x, alpha);
      const y = lerp(ant.py, ant.y, alpha);
      things.push({ y: y - 2, draw: () => this.drawAnt(g, ant, x, y, game) });
    }
    if (game.gecko) things.push({ y: game.gecko.y + 10, draw: () => drawGecko(g, game.gecko!, this.time) });
    things.sort((a, b) => a.y - b.y);
    for (const t of things) t.draw();
    if (this.overAge > 0.9) drawThanks(g, cake.x - 4, cake.y + 12, this.overAge - 0.9);

    for (const t of this.tongues) {
      const u = Math.sin((t.age / 0.22) * Math.PI);
      g.strokeStyle = '#f07a8d';
      g.lineCap = 'round';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(t.x, t.y);
      g.lineTo(lerp(t.x, t.to.x, u), lerp(t.y, t.to.y, u));
      g.stroke();
      g.fillStyle = '#f07a8d';
      oval(g, lerp(t.x, t.to.x, u), lerp(t.y, t.to.y, u), 5);
      g.fill();
    }

    for (const s of this.grains) {
      const u = s.age / 0.24;
      for (let i = 0; i < 11; i++) {
        const k = clamp(u * 1.25 - noise(i) * 0.25, 0, 1);
        const spread = 26 * k;
        const x = lerp(s.from.x, s.to.x + (noise(i + 0.2) - 0.5) * spread * 2, k);
        const y = lerp(s.from.y, s.to.y + (noise(i + 0.6) - 0.5) * spread * 1.6, k) - Math.sin(k * Math.PI) * 26;
        g.fillStyle = i % 3 ? '#fff' : '#c9d7ea';
        g.fillRect(x - 1.4, y - 1.4, 2.8, 2.8);
      }
    }
    for (const b of this.gusts) drawGust(g, b.item.x, b.item.y - 8, b.item.angle, ITEMS.fan.tiers[b.item.level].range, b.age / 0.75, b.fire);
    for (const f of this.falls) {
      const u = f.age / 0.9;
      g.save();
      g.globalAlpha = 1 - u;
      if (f.kind === 'roach') drawRoach(g, f.x, f.y, f.a, 0, this.time, false);
      else {
        g.translate(f.x, f.y);
        g.scale(1 - u * 0.45, 1 - u * 0.45);
        this.sprites.draw(g, f.kind, 0, 0, f.a + u * 5, u * 200);
      }
      g.restore();
    }
    for (const b of this.bolts) drawBolt(g, b.from, b.to, b.age / 0.2, b.seed + Math.floor(b.age * 40) * 13);
    for (const p of this.pops) drawPop(g, p.x, p.y, p.age / 0.3, p.size, p.color);
    this.sparks.each((p, t) => {
      g.globalAlpha = 1 - t * t;
      g.fillStyle = p.color;
      oval(g, p.x, p.y, p.size * (1 - t * 0.5));
      g.fill();
    });
    g.globalAlpha = 1;

    for (const r of this.returns) {
      const u = ease.inOutQuad(r.age / 0.38);
      const piece = game.cake[r.id];
      drawCrumb(g, r.id, lerp(r.x, piece.x, u), lerp(r.y, piece.y - CAKE_H, u) - Math.sin(u * Math.PI) * 60, 1.3 + Math.sin(u * Math.PI) * 0.5, u * 6);
    }

    for (const ant of game.ants) {
      if (!ant.flying) continue;
      const x = lerp(ant.px, ant.x, alpha);
      const y = lerp(ant.py, ant.y, alpha);
      drawRoach(g, x, y, ant.a, ant.walked, this.time, true, 34 + Math.sin(this.time * 7) * 6);
    }
    if (game.hand) {
      const h = game.hand;
      if (h.state === 'warn') {
        // 影子先探進來看一眼，又縮回去
        const peek = Math.sin(clamp(1 - h.timer / HAND.warn, 0, 1) * Math.PI) * 95;
        const n = Math.atan2(cake.y - h.from.y, cake.x - h.from.x);
        drawHand(g, { ...h, x: h.from.x + Math.cos(n) * peek, y: h.from.y + Math.sin(n) * peek }, 0, Math.min(peek / 40, 1));
      } else drawHand(g, h, clamp(1 - (this.time - this.slapAt) / 0.35, 0, 1));
    }
    for (const s of this.slams) this.drawSlam(g, s);

    this.drawTags(g, game, ui, frame);
    if (this.loss.age < 1.7) this.drawLoss(g, game);
    // 選了東西時，價錢那張紙會蓋在同一塊地方
    if (ui.coach && !ui.selected) this.drawCoach(g, ui.coach, !!ui.ghost, game.items);
    if (ui.ghost) this.drawGhost(g, ui.ghost, game, ui);

    if (this.overAge > 0) {
      // 鏡頭推近後，細條會壓在格子布上，上緣壓暗字才看得清楚
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      const shade = g.createLinearGradient(0, 0, 0, 130 * dpr);
      const a = clamp(this.overAge / 1.6, 0, 1);
      shade.addColorStop(0, `rgba(36,30,38,${0.95 * a})`);
      shade.addColorStop(0.42, `rgba(36,30,38,${0.86 * a})`);
      shade.addColorStop(1, 'rgba(36,30,38,0)');
      g.fillStyle = shade;
      g.fillRect(0, 0, width * dpr, 130 * dpr);
      g.restore();
    }

    if (this.chain.age < 1.1 && this.chain.n >= 4) {
      const at = this.chainAt(game.layout);
      drawChain(g, this.chain.n, at.x, at.y, this.chain.pop.value, clamp((1.1 - this.chain.age) / 0.3, 0, 1), this.time);
    }
    for (const s of this.stamps) {
      drawStamp(g, RECIPES[s.id].name, s.box.x + s.box.width / 2, s.box.y + s.box.height / 2, s.age / (s.fresh ? 2 : 1.1), s.fresh);
    }
    for (const t of this.texts) {
      const u = t.age / t.life;
      g.save();
      g.globalAlpha = clamp((1 - u) * 3, 0, 1);
      g.translate(t.x, t.y - ease.outCubic(Math.min(u * 1.6, 1)) * RISE);
      const k = 1 + Math.max(0, 0.16 - t.age) * 3;
      g.scale(k, k);
      label(g, t.text, 0, 0, t.size, { fill: t.color });
      g.restore();
    }
  }

  // ── 零件 ──

  private pose(item: Item, game: TowerDefense, ui: Ui): ItemPose {
    const grown = clamp((this.time - (this.born.get(item.id) ?? -9)) / 0.5, 0, 1);
    const scale = item.kind === 'soy' ? ease.outBack(clamp(grown * 1.3, 0.05, 1)) : grown < 1 ? ease.outElastic(grown) * 0.6 + 0.4 : 1;
    const since = this.time - (this.shakes.get(item.id) ?? -9);
    const tier = ITEMS[item.kind].tiers[item.level];
    let act = 0;
    let aim = 0;
    if (item.kind === 'salt') {
      const u = since / 0.4;
      act = u < 1 ? Math.sin(u * Math.PI) : 0;
      const g = this.grains[this.grains.length - 1];
      aim = g ? Math.atan2(g.to.y - item.y, g.to.x - item.x) : 0;
      if (act > 0) this.aims.set(item.id, g ? aim : (this.aims.get(item.id) ?? 0));
      aim = this.aims.get(item.id) ?? 0;
    } else if (item.kind === 'fan') act = since < 0.75 ? 1 : 0;
    return {
      kind: item.kind, x: item.x, y: item.y, level: item.level, t: this.time + item.id, id: item.id,
      scale: ui.ghost?.id === item.id ? 0 : scale,
      angle: item.angle, act, aim, toppled: item.toppled,
      charge: item.kind === 'zapper' ? (game.time < item.offUntil ? 0 : 1 - clamp(item.cool / tier.every!, 0, 1)) : 1,
      left: item.kind === 'sugar' ? item.bites / tier.damage! : 1,
    };
  }
  private aims = new Map<number, number>();

  private drawAnt(g: Ctx, ant: Ant, x: number, y: number, game: TowerDefense) {
    if (ant.kind === 'roach') {
      drawRoach(g, x, y, ant.a, ant.walked, this.time, false);
      if (ant.carry.length) ant.carry.forEach((id, i) => drawCrumb(g, id, x - Math.cos(ant.a) * (i * 11 - 8), y - Math.sin(ant.a) * (i * 11 - 8) - 6, 1.1, ant.a));
      this.health(g, ant, x, y - 32, 54);
      return;
    }
    const zapped = (this.flash.get(ant.id) ?? -1) > this.time;
    const gait = ant.state === 'bite' || ant.state === 'nibble' ? this.time * 26 + ant.id : ant.walked;
    this.sprites.draw(g, ant.kind, x, y, ant.a, gait, zapped ? 'zap' : 'walk');
    if (ant.helmet) drawHelmet(g, ant, x, y);
    if (ant.carry.length) {
      const k = ant.kind === 'soldier' ? 1.6 : 1;
      ant.carry.forEach((id, i) => drawCrumb(g, id, x + Math.cos(ant.a) * 11 * k, y + Math.sin(ant.a) * 11 * k - 5 - i * 9, 1.15, 0));
    }
    if (game.time < ant.burnUntil) {
      const k = ant.kind === 'soldier' ? 1.5 : 1;
      flame(g, x - Math.cos(ant.a) * 5, y - Math.sin(ant.a) * 5, 6.4 * k, this.time * 17 + ant.id, 0.95);
      flame(g, x + Math.cos(ant.a) * 5, y + Math.sin(ant.a) * 5 + 1, 4.6 * k, this.time * 21 + ant.id * 2, 0.95);
    }
    if (ant.kind === 'soldier') this.health(g, ant, x, y - 22, 30);
  }

  /** 只有皮厚的才畫血條，其他的用死掉來表達 */
  private health(g: Ctx, ant: Ant, x: number, y: number, w: number) {
    if (ant.hp >= ant.max) return;
    g.fillStyle = 'rgba(29,20,48,.75)';
    g.fillRect(x - w / 2 - 1.5, y - 1.5, w + 3, 6);
    g.fillStyle = '#ffc61a';
    g.fillRect(x - w / 2, y, w * clamp(ant.hp / ant.max, 0, 1), 3);
  }

  private drawCorpse(g: Ctx, c: Corpse) {
    g.save();
    g.globalAlpha = clamp((6 - c.age) / 1.5, 0, 1) * (c.how === 'burn' || c.how === 'zap' ? 0.92 : 0.85);
    if (c.kind === 'roach') {
      g.translate(c.x, c.y);
      g.scale(1.12, 0.92);
      g.translate(-c.x, -c.y);
      drawRoach(g, c.x, c.y, c.a, 0, 0, false);
    } else {
      const hop = c.age < 0.28 ? Math.sin((c.age / 0.28) * Math.PI) * (c.how === 'flat' ? 0 : 13) : 0;
      const zapped = c.how === 'zap' && c.age < 0.1;
      this.sprites.draw(g, c.kind, c.x, c.y - hop, c.a + hop * 0.1, 0, zapped ? 'zap' : 'dead', c.how === 'flat' ? 1.35 : 1);
      if (c.how === 'salt' && c.age > 0.1) {
        g.fillStyle = 'rgba(255,255,255,.95)';
        for (let i = 0; i < 6; i++) g.fillRect(c.x + (noise(c.x + i) - 0.5) * 20, c.y + (noise(c.y + i) - 0.5) * 11, 2, 2);
      }
      if (c.how === 'zap' && c.age > 0.1 && c.age < 1.6) {
        // 冒一縷煙
        g.strokeStyle = `rgba(70,60,80,${0.5 * (1 - c.age / 1.6)})`;
        g.lineWidth = 2;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(c.x, c.y - 4);
        g.quadraticCurveTo(c.x + Math.sin(c.age * 6 + c.x) * 7, c.y - 12 - c.age * 8, c.x + Math.sin(c.age * 5 + c.y) * 5, c.y - 20 - c.age * 14);
        g.stroke();
      }
    }
    g.restore();
  }

  private drawMarks(g: Ctx) {
    for (const m of this.marks) {
      const a = clamp((m.life - m.age) / (m.life * 0.4), 0, 1);
      if (m.kind === 'salt') {
        g.fillStyle = `rgba(255,255,255,${a})`;
        g.fillRect(m.x, m.y, m.r * 1.5, m.r * 1.5);
      } else if (m.kind === 'soy') {
        g.fillStyle = `rgba(92,38,14,${0.75 * a})`;
        oval(g, m.x, m.y, m.r);
        g.fill();
      } else if (m.kind === 'crumb') {
        g.fillStyle = `rgba(222,166,84,${a})`;
        oval(g, m.x, m.y, m.r, m.r * 0.8);
        g.fill();
      } else {
        g.fillStyle = `rgba(40,22,34,${0.16 * a})`;
        oval(g, m.x, m.y, m.r, m.r * 0.75);
        g.fill();
      }
    }
  }

  /** 靠桌邊擺的醬油會流到桌子外面，流到邊就停 */
  private spill(g: Ctx, game: TowerDefense, draw: () => void) {
    g.save();
    clipToTable(g, game.layout, this.view(), this.place.rim);
    draw();
    g.restore();
  }

  /** 通電的醬油（或圍著方糖的那一圈）整片發光，表面爬滿電 */
  private drawLive(g: Ctx, game: TowerDefense) {
    for (const [id, at] of this.live) {
      const item = game.item(id);
      const u = (this.time - at) / 0.6;
      if (!item || u >= 1) {
        this.live.delete(id);
        continue;
      }
      // 方糖通電的是圍著它的那一圈
      const r = item.kind === 'sugar' ? 50 : ITEMS.soy.tiers[item.level].range;
      const beat = Math.floor(this.time * 36);
      const power = (1 - u * u) * (0.7 + 0.3 * noise(beat + id));
      g.save();
      g.globalCompositeOperation = 'lighter';
      const glow = g.createRadialGradient(item.x, item.y, r * 0.2, item.x, item.y, r * 1.45);
      glow.addColorStop(0, `rgba(40,130,255,${0.55 * power})`);
      glow.addColorStop(0.62, `rgba(50,150,255,${0.85 * power})`);
      glow.addColorStop(0.75, `rgba(50,90,255,${0.4 * power})`);
      glow.addColorStop(1, 'rgba(40,60,255,0)');
      g.fillStyle = glow;
      oval(g, item.x, item.y, r * 1.45);
      g.fill();
      g.lineCap = g.lineJoin = 'round';
      for (let i = 0; i < 5; i++) {
        const seed = beat * 7 + i * 31 + id;
        const a = noise(seed) * TAU;
        const b = a + Math.PI * (0.6 + noise(seed + 1) * 0.8);
        const [x0, y0] = [item.x + Math.cos(a) * r * 0.92, item.y + Math.sin(a) * r * 0.88];
        const [x1, y1] = [item.x + Math.cos(b) * r * 0.92, item.y + Math.sin(b) * r * 0.88];
        g.beginPath();
        g.moveTo(x0, y0);
        for (let k = 1; k < 7; k++) {
          const t = k / 7;
          g.lineTo(lerp(x0, x1, t) + (noise(seed + k * 3) - 0.5) * 26, lerp(y0, y1, t) + (noise(seed + k * 5) - 0.5) * 26);
        }
        g.lineTo(x1, y1);
        g.strokeStyle = `rgba(70,140,255,${0.7 * power})`;
        g.lineWidth = 6;
        g.stroke();
        g.strokeStyle = `rgba(220,245,255,${power})`;
        g.lineWidth = 1.8;
        g.stroke();
      }
      g.restore();
    }
  }

  private drawCake(g: Ctx, game: TowerDefense) {
    const { cake } = game.layout;
    const popping = (id: number) => {
      const at = this.pops3.get(id);
      if (at === undefined) return 0;
      const u = (this.time - at) / 0.4;
      if (u >= 1) {
        this.pops3.delete(id);
        return 0;
      }
      return Math.sin(u * Math.PI) * (1 - u);
    };
    const flying = new Set(this.returns.map((r) => r.id));
    const key = game.cake.map((p) => (p.state === 'cake' && !flying.has(p.id) ? 1 : 0)).join('');
    if (this.pops3.size) {
      drawCake(g, cake, game.cake.filter((p) => !flying.has(p.id)), popping);
      return;
    }
    // 蛋糕沒變就貼上次畫好的
    const k = this.place.scale * this.place.dpr;
    const half = cake.r + 34;
    if (this.cakeSheet?.key !== key) {
      const [canvas, c] = sheet(half * 2 * k, half * 2 * k);
      c.scale(k, k);
      c.translate(half - cake.x, half - cake.y + 8);
      drawCake(c, cake, game.cake.filter((p) => !flying.has(p.id)));
      this.cakeSheet = { key, canvas, scale: k };
    }
    g.drawImage(this.cakeSheet.canvas, cake.x - half, cake.y - half - 8, half * 2, half * 2);
  }

  private drawTrails(g: Ctx, game: TowerDefense, ui: Ui, frame: number) {
    const { gates, cake } = game.layout;
    const ghost = ui.ghost;
    const nav = ghost?.nav ?? game.nav;
    const active = game.phase === 'over' ? [] : game.activeGates();
    for (let i = 0; i < gates.length; i++) {
      let t = this.trails.get(i);
      const on = active.includes(i);
      if (!on && !t) continue;
      const goal = on ? resample(nav.trail(0, gates[i], 8, cake.r + 6), TRAIL_POINTS) : t!.points;
      if (!t) this.trails.set(i, (t = { points: goal, alpha: 0 }));
      // 線像橡皮筋一樣彈到新的位置
      for (let k = 0; k < goal.length; k++) {
        t.points[k] = { x: damp(t.points[k].x, goal[k].x, 16, frame), y: damp(t.points[k].y, goal[k].y, 16, frame) };
      }
      t.alpha = damp(t.alpha, on ? 1 : 0, on ? 5 : 8, frame);
      if (!on && t.alpha < 0.02) this.trails.delete(i);
      else drawTrail(g, t.points, this.time, t.alpha * (game.phase === 'break' ? 1 : 0.62), !!ghost && ghost.kind !== 'slipper');
    }
  }

  /** 休息時，在門口貼一張紙膠帶：來幾隻、什麼樣的 */
  private drawTags(g: Ctx, game: TowerDefense, ui: Ui, frame: number) {
    const showing = game.phase === 'break' && !(game.waiting && ui.coach);
    if (!showing) {
      this.tags = [];
      this.tagKey = [];
      return;
    }
    const { scale, rim } = this.place;
    const css = tagUnit(scale);
    const key = [game.nav, game.wave, this.place, ...ui.taken.flatMap((b) => [b.x, b.y, b.width])];
    if (key.length !== this.tagKey.length || key.some((k, i) => k !== this.tagKey[i])) {
      this.tagKey = key;
      const plan = game.plan(game.wave + 1);
      const gates = game.activeGates();
      const groups = gates.map((gate) => {
        const count = new Map<AntKind, number>();
        for (const gr of plan.groups) if (gr.gate === gate) count.set(gr.kind, (count.get(gr.kind) ?? 0) + gr.count);
        return { gate, counts: [...count] };
      });
      const spots = placeTags({
        layout: game.layout, groups, items: game.items, taken: ui.taken,
        trails: gates.map((i) => game.nav.trail(0, game.layout.gates[i], 8, game.layout.cake.r)),
        room: this.room(game.layout), hem: { x: HEM, top: HEM - 2 }, css,
      });
      this.tags = spots.map((tag) => {
        const old = this.tags.find((t) => t.tag.gate === tag.gate);
        return { tag, x: old?.x ?? tag.x, y: old?.y ?? tag.y, age: old?.age ?? 0, alpha: 1 };
      });
    }
    for (const t of this.tags) {
      const { tag } = t;
      t.age += frame;
      t.x = damp(t.x, tag.x, 14, frame);
      t.y = damp(t.y, tag.y, 14, frame);
      // 手上的東西拖到旁邊，紙條就讓開
      const ghost = ui.ghost;
      const near = !!ghost && overlap(tagBox(tag), { x: ghost.x - 34, y: ghost.y - 54, width: 68, height: 78 }) > 0;
      t.alpha = damp(t.alpha, near ? 0.25 : 1, 14, frame);
      const slap = ui.calm ? 1 : clamp(t.age / 0.16, 0, 1);
      g.save();
      g.globalAlpha = t.alpha * slap;
      const k = 1.35 - 0.35 * slap;
      g.translate(t.x, t.y);
      g.scale(k * css, k * css);
      const [w, h] = [tag.w / css, tag.h / css];
      drawTag(g, 0, 0, w, h, tag.gate % 2 ? 0.035 : -0.035, (c) => {
        for (const cell of tag.cells) {
          const [x, y, wide] = [cell.x / css, cell.y / css, cell.w / css];
          const big = cell.kind === 'soldier';
          c.save();
          c.translate(x - wide / 2 + (big ? 17 : 11), y - (big ? 6 : 0));
          c.scale(0.76, 0.76);
          this.sprites.draw(c, cell.kind, 0, 0, Math.PI / 2, this.time * 30);
          c.restore();
          label(c, String(cell.n), x - wide / 2 + (big ? 37 : 23), y + 1, big ? 23 : 19, { align: 'left', width: 0, bold: 0.9 });
        }
      });
      g.restore();
    }
  }

  private drawLoss(g: Ctx, game: TowerDefense) {
    const { cake, plate } = game.layout;
    const { n, age, pop } = this.loss;
    g.save();
    g.globalAlpha = clamp((1.7 - age) / 0.4, 0, 1);
    g.strokeStyle = `rgba(214,50,43,${0.75 * clamp(1 - age / 0.7, 0, 1)})`;
    g.lineWidth = 6;
    oval(g, cake.x, cake.y, plate + 4 + age * 10);
    g.stroke();
    g.translate(cake.x, cake.y + plate + 24);
    const k = 1 + pop.value * 0.35;
    g.scale(k, k);
    label(g, n > 1 ? `少了 ${n} 口` : '少一口', 0, 0, 27, { fill: RED });
    g.restore();
  }

  private drawCoach(g: Ctx, coach: NonNullable<Ui['coach']>, dragging: boolean, items: Item[]) {
    const u = (this.time % 2.1) / 2.1;
    const move = ease.inOutCubic(clamp((u - 0.1) / 0.55, 0, 1));
    const fade = clamp(u / 0.1, 0, 1) * clamp((1 - u) / 0.14, 0, 1);
    const pulse = (this.time * 1.2) % 1;
    g.save();
    g.strokeStyle = CREAM;
    g.lineWidth = 4;
    g.globalAlpha = 1 - pulse;
    oval(g, coach.to.x, coach.to.y, 24 + pulse * 40);
    g.stroke();
    g.globalAlpha = 1;
    g.setLineDash([8, 7]);
    g.lineWidth = 3;
    oval(g, coach.to.x, coach.to.y, 24);
    g.stroke();
    g.setLineDash([]);
    // 上面已經擺了東西，就寫在那樣東西的上面
    const top = items.filter((i) => Math.abs(i.x - coach.to.x) < 90 && i.y < coach.to.y && i.y > coach.to.y - 90).reduce((y, i) => Math.min(y, i.y), coach.to.y);
    label(g, coach.text, coach.to.x, top - 48, 25);
    if (dragging) return g.restore();
    g.globalAlpha = fade * 0.92;
    const x = lerp(coach.from.x, coach.to.x, move);
    const y = lerp(coach.from.y, coach.to.y, move);
    drawItem(g, { kind: coach.kind, x, y: y - 4, level: 0, t: this.time, charge: 1, left: 1, scale: 1.12 });
    // 手指
    g.fillStyle = '#f6c3a0';
    g.strokeStyle = 'rgba(158,74,56,.9)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x + 4, y + 10);
    g.arc(x + 11, y + 10, 7.5, Math.PI, 0);
    g.lineTo(x + 24, y + 46);
    g.lineTo(x + 6, y + 48);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }

  /** 手上的東西跟桌上那一樣湊得起來：連一條線 */
  private drawMatch(g: Ctx, ghost: Ghost, { id, item }: Match, game: TowerDefense, known: Set<RecipeId>) {
    g.save();
    g.lineCap = 'round';
    g.setLineDash([2, 9]);
    g.lineDashOffset = -this.time * 22;
    g.strokeStyle = CREAM;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(item.x, item.y - 8);
    g.lineTo(ghost.x, ghost.y - 8);
    g.stroke();
    g.restore();
    const room = this.room(game.layout);
    label(g, known.has(id) ? RECIPES[id].name : '？', (item.x + ghost.x) / 2, Math.max(Math.min(item.y, ghost.y) - 66, room.y + 18), 26, { fill: RED });
  }

  private drawGhost(g: Ctx, ghost: Ghost, game: TowerDefense, ui: Ui) {
    if (ghost.kind === 'slipper') {
      g.save();
      g.strokeStyle = '#fff';
      g.setLineDash([8, 6]);
      g.lineWidth = 3;
      oval(g, ghost.x, ghost.y, 48);
      g.stroke();
      g.restore();
      drawSlipper(g, ghost.x, ghost.y - 14, 116, 0.5, 30);
      return;
    }
    const pose: ItemPose = { kind: ghost.kind, x: ghost.x, y: ghost.y, level: ghost.level, t: this.time, angle: ghost.angle, charge: 1, left: 1, id: 7 };
    drawReach(g, ghost.kind, ghost.x, ghost.y, ghost.level, ghost.angle, ghost.ok, this.time);
    if (ghost.ok && ui.match) this.drawMatch(g, ghost, ui.match, game, ui.known);
    g.save();
    g.globalAlpha = ghost.ok ? 0.92 : 0.55;
    if (ghost.kind !== 'soy' || ghost.ok) this.spill(g, game, () => drawGround(g, { ...pose }));
    drawItem(g, pose);
    g.restore();
    if (ghost.why) {
      const room = this.room(game.layout);
      const half = 11 * (ghost.why.length + 0.6);
      label(g, ghost.why, clamp(ghost.x, room.x + half, room.x + room.width - half), Math.max(ghost.y - 62, room.y + 16), 22, { fill: RED });
    }
  }

  private drawSlam(g: Ctx, s: { x: number; y: number; age: number }) {
    const u = s.age / 0.8;
    g.save();
    if (s.age < 0.35) {
      const k = s.age / 0.35;
      g.strokeStyle = `rgba(255,253,240,${1 - k})`;
      g.lineWidth = 9 * (1 - k);
      oval(g, s.x, s.y, 48 + k * 74, 40 + k * 62);
      g.stroke();
    }
    g.globalAlpha = clamp((1 - u) * 3, 0, 1);
    drawSlipper(g, s.x, s.y - Math.max(0, u - 0.6) * 90, 128, 0.5, 5 + Math.max(0, u - 0.6) * 60);
    g.restore();
  }
}

/** 把路線重新切成固定點數，換路線時才能一點對一點地滑過去 */
function resample(points: Point[], n: number): Point[] {
  const total = points.length - 1;
  if (total < 1) return Array.from({ length: n }, () => ({ ...points[0] }));
  return Array.from({ length: n }, (_, i) => {
    const at = (i / (n - 1)) * total;
    const k = Math.min(Math.floor(at), total - 1);
    return { x: lerp(points[k].x, points[k + 1].x, at - k), y: lerp(points[k].y, points[k + 1].y, at - k) };
  });
}

