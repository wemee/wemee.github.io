/** 翻蛋餅的順序：甩 → 切 → 關 →（重做一份）→ 結帳 → 猜 → 賭。每一幕在自己的檔案裡 */
import { createLoop, debug, mountMuteButton, read, reducedMotion, share, sound, write } from '@/lib/kit';
import { lasts } from './core';
import { createScene } from './scene';
import { tossAct } from './act-toss';
import { cutAct } from './act-cut';
import { gravityAct } from './act-gravity';
import { trayAct } from './act-tray';
import { betAct } from './act-bet';
import { mountPhone } from './phone';
import { $, bill, createShop, type Act, type ActName } from './shop';

const ORDER: ActName[] = ['toss', 'cut', 'gravity', 'tray', 'bet'];

function start() {
  const stage = $('#stage');
  const scene = createScene(stage, reducedMotion());
  const shop = createShop(scene);
  const tabs = $('.tabs');
  const receipt = $('.receipt');
  let seen = read<number>('flip', 0, (v): v is number => typeof v === 'number');

  function go(to: ActName, how?: string) {
    shop.quiet();
    shop.hush();
    shop.offer(null);
    shop.hint(null);
    receipt.hidden = true;
    acts[now].leave();
    now = to;
    shop.act = acts[to];
    document.querySelector<HTMLElement>('.shop')!.dataset.act = to;
    // 第一次玩的人不會看到，玩到第二幕才出現
    seen = Math.max(seen, ORDER.indexOf(to));
    write('flip', seen);
    tabs.hidden = seen === 0;
    for (const b of tabs.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.go === (to === 'bet' ? 'tray' : to)));
    acts[to].enter(how);
  }
  const toss = tossAct(shop, {
    complain: () => shop.guest(['我要往前翻的。', '往前翻的比較香。'], () => { scene.look('table'); shop.offer('拿刀', () => go('cut')); }),
    served: () => pay(),
  });
  const cut = cutAct(shop, () => shop.guest(['我聽到你在切喔。', '我要整條的。'], () => { scene.look('table'); shop.offer('把重力關掉', () => go('gravity')); }));
  const gravity = gravityAct(shop, {
    left() {
      shop.offer(null);
      scene.guest.wake(1);
      shop.guest(['……', '我坐你對面耶。'], () => {
        shop.hush();
        scene.look('seat');
        shop.later(shop.calm ? 0.4 : 1.7, () => shop.guest(['從我這邊看，火腿在右邊。', '你第一份就是對的。'], () => {
          shop.offer('……重做一份', () => go('toss', 'redo'));
        }, false));
      });
    },
  });
  const tray = trayAct(shop, () => go('bet'));
  const bet = betAct(shop);
  const acts: Record<ActName, Act> = { toss, cut, gravity, tray, bet };
  let now: ActName = 'toss';

  function pay() {
    scene.look('table');
    shop.tell('');
    const line = (name: string, value: string) => `<li><span>${name}</span><span>${value}</span></li>`;
    receipt.querySelector('ul')!.innerHTML = [
      line('火腿蛋餅', '45 元'),
      line('往前翻', `${bill.flips} 次`),
      bill.others ? line('平轉、滾（他不要）', `${bill.others} 次`) : '',
      bill.cuts ? line('切短（他不要）', `${bill.cuts} 次`) : '',
      bill.eaten ? line('他偷吃的', `${bill.eaten.toFixed(1)} 公分`) : '',
      bill.gravity ? line('關重力', `${bill.gravity} 次`) : '',
      line('備註', '火腿在左（他的左）'),
    ].join('');
    receipt.hidden = false;
    sound.noise({ attack: 0.02, hold: 0.5, release: 0.1, gain: 0.12, filter: { type: 'bandpass', freq: 3200, q: 2 } });
  }
  $('[data-tray]').addEventListener('click', () => { sound.click(); go('tray'); });
  $('[data-tell]').addEventListener('click', async (e) => {
    const button = e.currentTarget as HTMLButtonElement;
    const did = [bill.cuts ? `切了 ${bill.cuts} 次蛋餅` : '', bill.gravity ? `關了 ${bill.gravity} 次重力` : ''].filter(Boolean).join('、') || `翻了 ${bill.flips} 次蛋餅`;
    const got = await share({ text: `客人說火腿要在左邊，我${did}，結果他坐我對面。`, url: `${location.origin}${location.pathname}` });
    if (got === 'copied') button.textContent = '複製好了';
  });
  for (const b of tabs.querySelectorAll<HTMLButtonElement>('button')) b.addEventListener('click', () => { sound.click(); go(b.dataset.go as ActName); });
  for (const b of document.querySelectorAll<HTMLElement>('[data-jump]')) b.addEventListener('click', () => {
    const [to, how] = b.dataset.jump!.split(':');
    go(to as ActName, how);
    stage.scrollIntoView({ block: 'center', behavior: shop.calm ? 'auto' : 'smooth' });
  });

  // 短文裡那條「手有多穩」：同一套算式，歪多少、撐幾圈
  const steady = $<HTMLInputElement>('[data-steady]');
  const showSteady = () => {
    // 左邊是歪 5 度的手（蛋餅的頭偏 6 公釐），右邊是蛋餅的頭只偏一顆原子（0.1 奈米）
    const [from, to] = [Math.log10(Math.tan((5 * Math.PI) / 180) * 73.8), -7];
    const mm = 10 ** (from + ((to - from) * Number(steady.value)) / 100);
    const atoms = Math.round(mm / 1e-7);
    $('[data-off]').textContent = mm >= 1 ? `${mm.toFixed(0)} 公釐` : mm >= 0.001 ? `${mm.toFixed(mm >= 0.1 ? 1 : mm >= 0.01 ? 2 : 3)} 公釐` : atoms > 1 ? `${atoms.toLocaleString('en-US')} 顆原子` : '一顆原子';
    $('[data-laps]').textContent = lasts((Math.atan(mm / 73.8) * 180) / Math.PI).toFixed(1);
  };
  steady.addEventListener('input', showSteady);
  showSteady();

  const loop = createLoop({
    element: stage,
    update() {},
    render: (_, frame) => scene.render(frame, shop.act.draw(frame) ?? undefined),
  });
  shop.act = toss;
  new ResizeObserver(() => { scene.resize(); shop.act.draw(0); scene.render(0); }).observe(stage);
  const fromHash = () => {
    const [to, how] = location.hash.slice(1).split(':');
    if ((ORDER as string[]).includes(to)) go(to as ActName, how);
  };
  go('toss');
  fromHash();
  addEventListener('hashchange', fromHash);
  loop.start();

  mountMuteButton($<HTMLButtonElement>('[data-mute]'));
  mountPhone((got) => { go('toss'); toss.showThrow(got); });
  debug({ loop, shop, scene, bill, go, pay, acts, now: () => now, state: () => (acts[now] as typeof toss).state() });
}

try {
  start();
} catch (error) {
  console.error(error);
  $('.hint').hidden = true;
  $('.say').textContent = '這個瀏覽器畫不出 3D，換一個試試';
}
