/**
 * 「現打果汁」的入口：Phaser 場景、時鐘、輸入接在一起。頁面只碰這裡回傳的東西。
 */
import Phaser from 'phaser';
import { createKeys } from '@/lib/kit/input';
import { createAudio } from './audio';
import { Clock } from './clock';
import { Coach, type Hint } from './coach';
import { createBot, JuiceCore, type GameEvent } from './core';
import { feel } from './feel';
import { type Board, type SwitchId } from './switches';
import { bakeCommon, FLOOD_TURN, layout, View, type Stage } from './view';

export interface JuiceHooks {
  /** 規則裡發生的每一件事。human 是不是人打的 */
  onEvent?(event: GameEvent, human: boolean): void;
  /** 打中有顏色的箱子，開了哪一個 */
  onOpen?(id: SwitchId): void;
  /** 人一直打不到，或是教過之後打到了 */
  onHint?(hint: Hint): void;
  /** 人接手了 */
  onStart?(): void;
  /** 每格一次，給分隔線與示範用 */
  onFrame?(seconds: number): void;
  onReady?(): void;
}

export function createJuice(parent: HTMLElement, board: Board, hooks: JuiceHooks = {}) {
  const audio = createAudio();
  const clock = new Clock();
  let core = new JuiceCore('demo', { gifts: false });
  let bot = createBot(core, { spread: 1.5 });
  let coach = new Coach();
  /** demo：電腦示範。play：人在打 */
  let mode: 'demo' | 'play' = 'demo';
  let pressed = false;
  let idle = 0;
  /** 電腦幫忙代打（人放著不動太久） */
  let auto = true;
  let generous = 0;
  let split = 0;
  let stage: Stage;
  let main: View;
  let plain: View | null = null;
  let scene: Phaser.Scene;
  let last = 0;
  let lastCup = -1;

  const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
  const size = () => ({ w: Math.max(1, parent.clientWidth), h: Math.max(1, parent.clientHeight) });
  const measure = () => {
    const { w, h } = size();
    const d = dpr();
    stage = layout(Math.round(w * d), Math.round(h * d), d);
    return stage;
  };

  const nothing = () => false;

  // 配樂剛打開的那一杯先給滿編，才聽得出來原來是一首歌；去拖那個數字就照數字算
  let singing = false;
  board.onChange((id) => {
    const on = board.is('music');
    if (on && !singing) generous = core.cup + 1;
    else if (id === 'music') generous = 0;
    singing = on;
  });

  const handle = (event: GameEvent) => {
    if (event.type === 'cup') lastCup = event.at;
    let opened: SwitchId | undefined;
    if (event.type === 'hit' && event.box.gift && mode === 'play' && !auto) {
      opened = board.gift();
      if (opened) {
        main.opened.set(event.box.id, opened);
        plain?.opened.set(event.box.id, opened);
        // 先打開再演，這一拳就會是第一個有感覺的
        board.set(opened, true);
        hooks.onOpen?.(opened);
      }
    }
    if (event.type === 'hit' && board.is('hitstop')) {
      const strength = (event.grade === 'perfect' ? 1 : 0.5) * (event.box.big ? 1.3 : 1);
      feel.hitstop(clock, board.value('hitstop') * strength);
    }
    const human = mode === 'play' && !auto;
    if (opened) coach.hush(event.at);
    const hint = human ? coach.on(event) : undefined;
    main.on(event, coach.hurried);
    plain?.on(event, coach.hurried);
    if (board.is('sound') && mode === 'play') {
      audio.play(event, core, board.value('sound'));
      if (opened) audio.open();
    }
    hooks.onEvent?.(event, human);
    if (hint) hooks.onHint?.(hint);
  };

  const tick = (seconds: number) => {
    // 切走分頁回來不要一次補跑幾百步
    const dt = Math.min(seconds, 0.1);
    idle += dt;
    if (mode === 'play' && !auto && idle > 14) auto = true;
    const steps = clock.advance(dt);
    for (let i = 0; i < steps; i++) {
      const press = auto ? bot() : pressed;
      pressed = false;
      for (const event of core.step(press)) handle(event);
      // 果汁淹滿的那一刻換口味
      if (lastCup > 0 && core.tick === lastCup + FLOOD_TURN && board.is('color')) board.tune('color', (board.value('color') % 6) + 1);
    }
    if (board.is('music') && mode === 'play') {
      const layers = feel.music(core.combo, board.value('music'));
      audio.schedule(core, clock, core.cup < generous ? Math.max(4, layers) : layers);
    }
    const now = core.tick - 1;
    const bar = core.bars.findLast((b) => b.start <= now);
    const shared = { core, clock, dt, bar, value: board.value, nextGift: auto ? undefined : board.gift(), quiet: mode === 'demo' };
    if (split < 1) main.update({ ...shared, is: board.is });
    if (plain && split > 0) {
      plain.update({ ...shared, is: nothing });
      plain.camera.setViewport(0, 0, Math.max(1, Math.round(stage.w * split)), stage.h);
    }
    hooks.onFrame?.(dt);
  };

  class Shop extends Phaser.Scene {
    create() {
      scene = this;
      measure();
      bakeCommon(this, stage);
      this.cameras.main.setBackgroundColor('#c4c4c4');
      main = new View(this, this.cameras.main, stage, 'main');
      last = performance.now();
      hooks.onReady?.();
    }
    update() {
      const now = performance.now();
      tick((now - last) / 1000);
      last = now;
    }
  }

  const start = measure();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: start.w,
    height: start.h,
    backgroundColor: '#c4c4c4',
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / start.dpr },
    // 聲音用自己的合成器，鍵盤也自己接，Phaser 只負責畫
    audio: { noAudio: true },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    banner: false,
    render: { antialias: true, powerPreference: 'high-performance' },
    scene: Shop,
  });

  /* ---- 尺寸 ---- */
  let resizing = 0;
  const resize = () => {
    if (!scene) return;
    const before = stage;
    measure();
    if (before.w === stage.w && before.h === stage.h) return;
    game.scale.setZoom(1 / stage.dpr);
    game.scale.resize(stage.w, stage.h);
    // zoom 剛好是 1 的時候 Phaser 不會更新 CSS 尺寸，畫面會被拉歪
    game.canvas.style.width = `${stage.w / stage.dpr}px`;
    game.canvas.style.height = `${stage.h / stage.dpr}px`;
    bakeCommon(scene, stage);
    main.relayout(stage);
    plain?.relayout(stage);
  };
  const observer = new ResizeObserver(() => {
    clearTimeout(resizing);
    resizing = window.setTimeout(resize, 120);
  });
  observer.observe(parent);

  /* ---- 捲走就停 ---- */
  const seen = new IntersectionObserver(([entry]) => {
    // 看不到遊戲的時候，空白鍵和方向鍵還給網頁捲動
    keys.enabled = entry.isIntersecting;
    if (entry.isIntersecting) {
      last = performance.now();
      game.loop.wake();
    } else game.loop.sleep();
  }, { threshold: 0.05 });
  seen.observe(parent);

  /* ---- 操作 ---- */
  const takeOver = () => {
    if (auto) coach = new Coach();
    if (mode === 'demo') {
      mode = 'play';
      core = new JuiceCore(Date.now() >>> 0);
      bot = createBot(core, { spread: 1.5, seed: Date.now() >>> 0 });
      lastCup = -1;
      main.restart();
      plain?.restart();
      auto = false;
      idle = 0;
      hooks.onStart?.();
      return;
    }
    auto = false;
    idle = 0;
  };
  const punch = () => {
    if (mode === 'demo') return takeOver();
    if (auto) takeOver();
    idle = 0;
    pressed = true;
    coach.press(core.tick);
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    punch();
  };
  parent.addEventListener('pointerdown', down);
  const keys = createKeys({ punch: ['Space', 'KeyJ', 'ArrowRight', 'ArrowDown'] }, { press: punch });

  /** 建第二份畫面要一點時間，先建好，拉分隔線的時候才不會頓 */
  const prepareSplit = () => {
    if (plain) return;
    const camera = scene.cameras.add(0, 0, 1, stage.h).setBackgroundColor('#c4c4c4').setVisible(false);
    plain = new View(scene, camera, stage, 'plain');
    camera.ignore(main.root);
    main.camera.ignore(plain.root);
  };

  return {
    game,
    clock,
    takeOver,
    /** 先讓電腦代打。使用者的手在拖數字，沒有空出拳 */
    lend() {
      if (mode === 'play') auto = true;
    },
    /** 示範演完，從頭再演一次 */
    replay() {
      core = new JuiceCore('demo', { gifts: false });
      bot = createBot(core, { spread: 1.5 });
      lastCup = -1;
      main.restart();
    },
    audio,
    punch,
    /** 驗收用 */
    get view() {
      return main;
    },
    get core() {
      return core;
    },
    get mode() {
      return mode;
    },
    get auto() {
      return auto;
    },
    get stage() {
      return stage;
    },
    get split() {
      return split;
    },
    prepareSplit,
    /** 分隔線左邊幾成是灰色原型，0～1 */
    setSplit(next: number) {
      split = Math.min(1, Math.max(0, next));
      if (split > 0) prepareSplit();
      plain?.camera.setVisible(split > 0);
    },
    /** 驗收用：立刻往前跑幾秒，電腦代打 */
    skip(seconds: number, hit = true) {
      const helper = createBot(core, { spread: 1, seed: 3 });
      for (let i = 0; i < seconds * 60; i++) for (const event of core.step(hit && helper())) handle(event);
    },
    /** 驗收用：停下自動更新，一次只走一格 */
    film(seconds = 1 / 60) {
      game.loop.sleep();
      last = performance.now() - seconds * 1000;
      game.step(performance.now(), seconds * 1000);
    },
    destroy() {
      observer.disconnect();
      seen.disconnect();
      keys.destroy();
      parent.removeEventListener('pointerdown', down);
      game.destroy(true);
    },
  };
}
export type Juice = ReturnType<typeof createJuice>;
