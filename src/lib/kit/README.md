# kit：遊戲與互動作品的小工具箱

只給機能，不帶任何外觀，畫面、配色、字、按鈕長相都由作品自己決定。沒有相依套件，要用哪個拿哪個，都可以單獨使用。

```ts
import { createLoop, fitCanvas, sound } from '@/lib/kit';
```

細節寫在每個檔案的檔頭與型別註解。測試：`npx vitest run src/lib/kit`。

## 一件作品的最小骨架

```ts
import { createKeys, createLoop, debug, fitCanvas, lerp, mountMuteButton, sound } from '@/lib/kit';

const view = fitCanvas(document.querySelector<HTMLElement>('#stage')!, {
  world: { width: 400, height: 300 },
  onResize: () => loop.step(0), // 改大小會清空畫面，要立刻重畫
});
const keys = createKeys({ left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], jump: ['Space'] });
const player = { x: 200, before: 200 };

const loop = createLoop({
  element: view.canvas,
  update(dt) {
    player.before = player.x;
    player.x += keys.axis('left', 'right') * 160 * dt;
    if (keys.take('jump')) sound.sweep(300, 700, 0.15);
  },
  render(alpha) {
    view.clear('#ffc61a');
    view.ctx.fillRect(lerp(player.before, player.x, alpha) - 10, 200, 20, 40);
  },
});
loop.start();
mountMuteButton(document.querySelector<HTMLButtonElement>('#mute')!);
debug({ loop, player, win: () => (player.x = 400) });
```

## loop.ts：固定步長的迴圈

```ts
const loop = createLoop({
  element: canvas, // 捲出畫面就停，分頁切走也會停，回來不補跑
  update(dt) {}, // dt 永遠是 1/60
  render(alpha, frame) {}, // 位置畫 lerp(上一步, 這一步, alpha)；frame 是真實秒數，給震動和 UI
  onVisible: (visible) => visible || loop.pause(), // 要不要切走就暫停，自己決定
});
loop.start();
loop.timeScale = 0.3; // 慢動作
loop.freeze(80); // 頓格
loop.step(600); // 立刻跑 10 秒，搭配 ?debug 很好用
```

沒有做插值的話，120Hz 螢幕上看起來只有 60 格。純規則、一格一格走的遊戲（貪吃蛇）不必管 alpha。

## canvas.ts：自動調整大小的 canvas

```ts
const view = fitCanvas(box, { onResize: () => redraw() }); // box 要有高度
view.clear('#123');
view.ctx.fillRect(0, 0, view.width, view.height);
canvas.onclick = (event) => console.log(view.point(event));
```

- 給 `world` 就固定用那個座標系，等比縮放置中；滿版背景畫 `view.bounds`，多出來的邊才不會空著。
- `onResize` 建立當下不會叫，回傳時尺寸已經是對的。

## input.ts：拖曳、鍵盤、虛擬按鍵、手勢

```ts
onDrag(canvas, {
  point: view.point,
  start: (p) => Math.hypot(p.x - knob.x, p.y - knob.y) < 24, // false＝沒抓到，手機照常捲頁
  move: (p) => {
    knob.x += p.dx; // 用位移，抓在邊上也不會瞬間跳過去
    knob.y += p.dy;
  },
});

const keys = createKeys({ left: ['ArrowLeft'], fire: ['Space'] }, { press: (action) => console.log(action) });
keys.held('left'); // 正按著
keys.take('fire'); // 上次問過之後按過（問一次就清掉）
keys.bindButton(document.querySelector<HTMLElement>('#left')!, 'left'); // 手機按鍵，可以滑著換鍵

onGesture(canvas, {
  swipe: (direction) => turn(direction),
  tap: () => rotate(),
  hold: () => drop(),
  continuous: true, // 不放手一直滑，每 24px 再觸發一次
});
```

- 鍵名用 `KeyboardEvent.code`，開著注音輸入法也收得到。輸入框內、Cmd／Ctrl 組合鍵不攔。
- 用 Tab 走到的按鈕，空白鍵和 Enter 留給它；用滑鼠點過的不留，所以按完「開始」直接按空白鍵就是跳。

## sound.ts：合成音效與音樂

```ts
sound.click();
sound.thud({ freq: 90 });
sound.tone({ freq: 'C5', to: 'C6', type: 'square', release: 0.12, gain: 0.15 });
sound.noise({ release: 0.4, filter: { freq: 3000, to: 200 } }); // 爆炸
sound.chord(['C4', 'E4', 'G4', 'C5'], { strum: 0.06 }); // 過關
sound.pluck('E4', { pan: -0.4 });
sound.tone({ freq: 500 + Math.random() * 200, id: 'brick' }); // 一次碎 20 塊也只響一聲

const engine = sound.tone({ freq: 60, type: 'sawtooth', hold: Infinity, gain: 0.1 });
engine.glide(120, 0.5);
engine.stop();

const riff = ['C4', 'E4', 'G4', 'E4'];
const music = sound.sequence({ bpm: 110, play: (step, at) => sound.pluck(riff[step % 4], { at, gain: 0.2 }) });
music.start(); // 解鎖前就能叫，第一次操作之後才會響
music.stop();
```

- 第一次使用者操作前全部安靜，不必自己處理解鎖；手機要到手指離開才算操作。
- 靜音與音量全站共用：`sound.muted`、`sound.volume`、`sound.onChange()`，存在 `wemee:sound`，格式 `{"muted":false,"volume":0.8}`。不想載入這個模組的地方，在 window 發 `new CustomEvent('wemee:sound', { detail: { muted, volume } })` 也會同步。
- 靜音鈕：`mountMuteButton(button)`，樣式寫 `button[aria-pressed='true']`。
- 音效的預設參數只是起點，每件作品要調出自己的聲音。
- 要自己接線路（示波器、特殊合成）用 `sound.ctx` 和 `sound.out`，解鎖前是 null。

## store.ts：安全的 localStorage

```ts
const todos = read<string[]>('todos', [], Array.isArray); // 沒有或壞掉都回 []
write('todos', todos);

const { value, isNew } = best('stairsHighScore', score); // 越小越好加 { lower: true }

const save = createStore<{ coins: number }>({
  key: 'farm',
  version: 2,
  fallback: { coins: 0 },
  migrate: (old, from) => (from === 0 ? { coins: Number(old) } : old), // 0＝還沒有版本的裸資料
});
save.save({ coins: save.load().coins + 1 });
```

舊站的分數與清單都是純 JSON，`read`／`best` 直接接手，key 和格式不變。只有存成裸字串的（例如留言暱稱）不是 JSON，不要用這個讀。

## juice.ts：手感

```ts
const sparks = createParticles(300);
const shake = createShake();
const scale = createSpring({ value: 1, damping: 0.3 });
const points = createCounter((text) => (label.textContent = text));

sparks.burst({ x, y, count: 20, color: ['#e2321f', '#fff'], gravity: 400 });
shake.hit(0.5);
scale.kick(8);
points.to(1200);

// update(dt)
sparks.update(dt);
scale.update(dt);
// render(alpha, frame)：震動用真實時間，頓格時才會繼續震
shake.update(frame);
ctx.translate(shake.x, shake.y);
sparks.each((p, t) => {
  ctx.globalAlpha = 1 - t;
  ctx.fillStyle = p.color;
  ctx.fillRect(p.x, p.y, p.size, p.size);
});
```

另有 `ease.*`、`lerp`、`clamp`、`damp`（和幀率無關的平滑追蹤）、`reducedMotion()`。震動與數字跳動已經尊重「減少動態效果」，粒子沒有，太多的時候自己看著辦。自帶迴圈的（Phaser）頓格用 `createHitStop()`。

## rng.ts：可重現的亂數

```ts
const rng = createRng(1234);
rng.int(1, 6);
rng.pick(['剪刀', '石頭', '布']);
rng.shuffle([1, 2, 3]);
rng.gauss(0, 2);
const daily = createRng(dailySeed('snake')); // 台灣時間午夜換題
```

## fullscreen.ts：全螢幕、轉向、螢幕常亮

```ts
const full = createFullscreen(box, { onChange: (on) => button.setAttribute('aria-pressed', String(on)) });
button.onclick = () => full.toggle();
watchOrientation('landscape', (wrong) => (hint.hidden = !wrong));
const release = keepAwake(); // 不玩了就 release()
```

iPhone 沒有全螢幕 API，會改成固定定位填滿；這個容器的祖先不能有 `transform` 或 `filter`。要全螢幕的是「包住 canvas 與按鈕的容器」，不是 canvas 本身，按鈕才會跟著進去。

## share.ts：分享

```ts
button.onclick = async () => {
  const result = await share({ text: '我活了 312 層', url: location.href });
  if (result === 'copied') hint.textContent = '已複製';
};
await shareCanvas(canvas, { text: '我活了 312 層', name: 'stairs.png' }); // 手機開分享面板；用滑鼠的、不能分享圖片的直接下載
await shareFile(new File([gif], 'fourier.gif', { type: 'image/gif' }), { text: '圓圈照著描的' }); // 已經做好的檔案（GIF、CSV……），規則同上
```

一定要在點擊的處理函式裡呼叫。結果是 `cancelled` 時什麼都不要做。

## debug.ts：驗收用的後門

```ts
debug({ loop, core, win: () => core.win() }); // 網址有 ?debug 才會掛到 window.__work
```
