/** 首頁實驗室的規矩：電源、電流、跳電、沒人在的時候自己開幾台。 */
import { fitCanvas } from '@/lib/kit/canvas';
import { debug } from '@/lib/kit/debug';
import { createSpring, reducedMotion } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { sound } from '@/lib/kit/sound';
import { button, clack, knob, toggle } from './controls';
import { ART, type MachineId } from './previews/art';
import { createScreen } from './previews/screens';

const LIMIT = 15;
/** 光暈超出機殼的留邊，要和 Machine.astro 的 .screen 一致 */
const BLEED = 30;

interface Machine {
  id: MachineId;
  amps: number;
  /** 撥桿的位置；真的有沒有電還要看總開關 */
  wants: boolean;
  flip(on: boolean): void;
  refresh(): void;
  setLive(live: boolean): void;
}

export function openRoom(root: HTMLElement) {
  const still = reducedMotion();
  const main = root.querySelector<HTMLButtonElement>('#ph-main')!;
  const meter = root.querySelector<SVGElement>('#ph-amps')!;
  const notice = document.querySelector<HTMLElement>('#ph-trip')!;
  let powered = true;
  /** 跳過一次之後就跟隔壁借了電，不再為難人 */
  let borrowed = false;

  const machines = [...root.querySelectorAll<HTMLElement>('[data-machine]')].map((el): Machine => {
    const id = el.dataset.machine as MachineId;
    const { w, h } = ART[id];
    const screen = createScreen(id, still);
    const view = fitCanvas(el.querySelector<HTMLElement>('.screen')!, {
      world: { width: w + BLEED * 2, height: h + BLEED * 2 },
      onResize: () => loop.step(0),
    });
    let warm = 0;
    const lit = () => powered && machine.wants;
    const loop = createLoop({
      element: el,
      update(dt) {
        warm = Math.min(1, Math.max(0, warm + (lit() ? dt / 0.6 : -dt / 0.32)));
        if (lit() && !still) screen.update(dt);
      },
      render() {
        if (still) warm = lit() ? 1 : 0;
        view.clear();
        view.ctx.save();
        view.ctx.translate(BLEED, BLEED);
        screen.draw(view.ctx, warm);
        view.ctx.restore();
        // 關透了就不必一直重畫；擺要留幾秒慢慢停
        if (!lit() && warm === 0 && (idle += 1) > (still ? 0 : 400)) loop.pause();
      },
    });
    let idle = 0;
    const machine: Machine = {
      id,
      amps: Number(el.dataset.amps),
      wants: false,
      flip(on) {
        machine.wants = power.on = on;
        machine.refresh();
      },
      refresh() {
        idle = 0;
        el.toggleAttribute('data-on', lit());
        loop.start();
        gauge.start();
      },
      setLive: (live) => (screen.live = live),
    };
    const start = () => {
      clack(true);
      machine.flip(true);
      hum(machine);
      check();
    };
    const power = toggle(`power-${id}`, (on) => {
      machine.flip(on);
      if (on) hum(machine);
      check();
    });
    for (const { name } of ART[id].dials ?? []) {
      knob(`${id}-${name}`, (value) => {
        screen.tune?.(name, value);
        // 減少動態時畫面是停的，轉一格就往前走一秒，看得到轉了有差
        if (still) for (let i = 0; i < 60; i++) screen.update(1 / 60);
        if (!powered) return;
        // 跟收音機一樣，關著的時候轉旋鈕就是開機
        if (machine.wants) {
          spotlight(machine);
          machine.refresh();
        } else start();
      });
    }
    // 關著的機器點哪裡都會開，點在旋鈕或操作台的空隙也一樣。旋鈕的觸控會擋掉 click，所以聽 pointerup
    const wake = () => powered && !machine.wants && start();
    for (const dial of el.querySelectorAll('[role="slider"]')) dial.addEventListener('pointerup', wake);
    el.querySelector('.deck')?.addEventListener('click', wake);
    el.querySelector('.face')!.addEventListener('click', (event) => {
      if (lit() || !powered) return;
      event.preventDefault();
      start();
    });
    loop.step(0);
    return machine;
  });

  /** 只有主角出聲 */
  const spotlight = (star: Machine) => machines.forEach((m) => m.setLive(m === star));
  /** 變壓器嗡一下，然後換它當主角 */
  const hum = (star: Machine) => {
    spotlight(star);
    sound.tone({ id: 'hum', freq: 120, type: 'sawtooth', attack: 0.04, hold: 0.12, release: 0.55, gain: 0.07, filter: { freq: 420, to: 160 } });
    sound.sweep(1900, 5200, 0.4, { id: 'warm', gain: 0.012 });
  };

  /* ---------- 電流表 ---------- */
  const load = () => (powered ? machines.reduce((sum, m) => sum + (m.wants ? m.amps : 0), 0) : 0);
  const needle = createSpring({ value: 0, hz: 1.7, damping: 0.42 });
  const gauge = createLoop({
    element: meter,
    update(dt) {
      needle.target = load();
      needle.update(dt);
    },
    render() {
      const shake = still || !load() ? 0 : Math.sin(performance.now() / 41) * 0.035;
      meter.style.setProperty('--amps', String(Math.min(21, Math.max(-0.4, (still ? load() : needle.value) + shake))));
    },
  });
  gauge.start();

  /* ---------- 總開關與跳電 ---------- */
  const all = button('ph-all', () => {
    stopDemo();
    if (!powered) return restore();
    const wanted = machines.some((m) => !m.wants);
    inTurn(machines.filter((m) => m.wants !== wanted), wanted);
  });
  const label = () => (all.text = machines.every((m) => m.wants) ? '全部\n關掉' : '全部\n打開');

  let queue: ReturnType<typeof setTimeout>[] = [];
  /** 一台接一台，不是同時：每一下都要聽得到 */
  const inTurn = (list: Machine[], on: boolean) => {
    queue.forEach(clearTimeout);
    queue = list.map((m, i) =>
      setTimeout(() => {
        clack(on, 0.8);
        m.flip(on);
        if (on) hum(m);
        check();
      }, still ? 0 : i * 270),
    );
  };

  const setMain = (on: boolean) => {
    powered = on;
    main.setAttribute('aria-checked', String(on));
    root.toggleAttribute('data-dark', !on);
    for (const m of machines) m.refresh();
  };
  const check = () => {
    label();
    if (!powered || borrowed || load() <= LIMIT) return;
    // 針先衝進紅區，看得到「慘了」，才跳
    queue.forEach(clearTimeout);
    queue = [setTimeout(trip, 620)];
  };
  const trip = () => {
    if (borrowed || !powered || load() <= LIMIT) return;
    borrowed = true;
    sound.noise({ release: 0.2, gain: 0.5, filter: { freq: 5200, to: 240 } });
    sound.thud({ freq: 74, gain: 0.8, release: 0.34 });
    sound.sweep(620, 38, 0.9, { type: 'sawtooth', gain: 0.07, filter: { freq: 700, to: 90 } });
    for (const m of machines) m.setLive(false);
    setMain(false);
    say('跳電了。九台一起開，這間撐不住。', true);
  };
  const restore = () => {
    if (powered) return;
    sound.thud({ freq: 110, gain: 0.7, release: 0.2 });
    const wanted = machines.filter((m) => m.wants);
    for (const m of wanted) m.wants = false;
    setMain(true);
    inTurn(wanted, true);
    if (wanted.length === machines.length) say('跟隔壁借了一條延長線，這次撐得住。', false, 5200);
    else hush();
  };
  main.addEventListener('click', () => {
    stopDemo();
    if (!powered) return restore();
    queue.forEach(clearTimeout);
    sound.thud({ freq: 90, gain: 0.7, release: 0.2 });
    setMain(false);
    say('整間都關了。', true);
  });

  let hide: ReturnType<typeof setTimeout> | undefined;
  const say = (text: string, action: boolean, ms = 0) => {
    clearTimeout(hide);
    notice.querySelector('[data-say]')!.textContent = text;
    notice.querySelector<HTMLElement>('button')!.hidden = !action;
    notice.hidden = false;
    if (ms) hide = setTimeout(hush, ms);
  };
  const hush = () => (notice.hidden = true);
  notice.querySelector('button')!.addEventListener('click', restore);

  /* ---------- 沒人的時候 ---------- */
  const byId = (id: MachineId) => machines.find((m) => m.id === id)!;
  // 上一個人忘了關
  byId('physics-coupled-oscillator').flip(true);
  label();
  let demo: ReturnType<typeof setTimeout>[] = still
    ? []
    : ([['physics-double-slit', 1800], ['physics-ising', 4600], ['physics-tunneling', 8200]] as const).map(([id, ms]) => setTimeout(() => byId(id).flip(true), ms));
  const stopDemo = () => {
    demo.forEach(clearTimeout);
    demo = [];
  };
  for (const type of ['pointerdown', 'keydown'] as const) root.addEventListener(type, stopDemo, { once: true });

  debug({ machines, load, trip, restore, borrow: () => (borrowed = true), all: () => inTurn(machines, true) });
}
