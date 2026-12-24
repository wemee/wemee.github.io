/**
 * 十個開關真正做的事，一個一小段。頁面上印的程式碼就是從這個檔案剪出來的（見 snippets.ts），
 * 所以這裡的每一段都要短、讀得懂，n 就是那個可以拖的數字。
 *
 * age 是打中之後過了多久。頓格的時候遊戲的時間停住，但震動和鏡頭用真實時間，不然停格就只是當機。
 */
import type Phaser from 'phaser';
import type { Clock } from './clock';

type Camera = Phaser.Cameras.Scene2D.Camera;
type Sprite = Phaser.GameObjects.Image;

export const feel = {
  hitstop(clock: Clock, n: number) {
    // @hitstop
    clock.freeze(n);
    // @end
  },

  sound(layers: (() => void)[], n: number) {
    // @sound
    // layers = [啪, 咚, 滋, 叮]
    for (const play of layers.slice(0, n)) play();
    // @end
  },

  shake(camera: Camera, age: number, n: number) {
    // @shake
    const power = n * Math.exp(-age / 0.08);
    camera.scrollX += power * Math.cos(age * 75);
    camera.scrollY += power * Math.sin(age * 95) * 0.7;
    // @end
  },

  squash(box: Sprite, age: number, n: number) {
    // @squash
    const s = n * Math.exp(-age / 6) * Math.cos(age * 0.55);
    box.scaleX *= 1 - s;
    box.scaleY *= 1 + s;
    // @end
  },

  splash(drops: Phaser.GameObjects.Particles.ParticleEmitter, x: number, y: number, n: number) {
    // @splash
    drops.explode(n, x, y);
    // @end
  },

  trail(ghosts: Sprite[], placeAt: (ghost: Sprite, stepsAgo: number) => void, n: number) {
    // @trail
    for (let i = 1; i <= n; i++) {
      placeAt(ghosts[i], i * 1.5);
      ghosts[i].setAlpha(0.55 * (1 - i / (n + 1)));
    }
    // @end
  },

  gravity(t: number, n: number) {
    // @gravity
    return t ** n; // t 從 0 走到 1，走到 1 的時間沒變
    // @end
  },

  color(box: Sprite, n: number) {
    // @color
    box.setTexture(`fruit-${n}`); // 其他都沒動
    // @end
  },

  camera(camera: Camera, age: number, n: number) {
    // @camera
    camera.setZoom(1 + n * Math.exp(-age / 0.18));
    // @end
  },

  music(combo: number, n: number) {
    // @music
    return 1 + Math.floor(combo / n); // 疊幾層樂器
    // @end
  },
};
