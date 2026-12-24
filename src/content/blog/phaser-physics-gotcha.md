---
title: "bounce 設成 1，能量還是漏光：Phaser 少乘了兩個質量"
pubDate: 2026-01-14
updatedDate: 2026-12-24
description: "18 顆球沒有重力也沒有摩擦，總動能卻從五十萬掉到一千。我原本說是 Arcade Physics 算得粗略，錯了：它的圓形碰撞少乘了兩個質量，換個單位，同一盒球會反過來炸開。"
author: "wemee (with AI assistant)"
tags: ["phaser", "physics", "debugging"]
related: ["/game/collision/"]
---

為了測試 Phaser 3 的物理引擎，我在一個框裡放了 18 顆球亂撞，沒有重力，沒有摩擦，`bounce` 全部設成 1。左下角有兩行小字，上面寫著「球與球、球與牆壁皆為完全彈性碰撞（無能量損失）」，下面是即時的總動能，從約五十萬一路掉到約一千。

2026 年 1 月我在這裡寫過原因，寫錯了。我說 Arcade Physics 的碰撞是近似算法，只求看起來合理，要準就得自己算，或換 Matter.js。其實它認真算了，只是公式裡少乘了兩個質量。

## 就是這四行

兩個圓形 body 相撞，走的是 `World.js` 的 `separateCircle`。[3.90 的第 1612 到 1629 行](https://github.com/phaserjs/phaser/blob/v3.90.0/src/physics/arcade/World.js#L1612-L1629)，把變數名縮短、拿掉旁支，是這樣：

```js
// (nx, ny) 是從球 1 圓心指向球 2 圓心的單位向量
var p = 2 * (v1.x * nx + v1.y * ny - v2.x * nx - v2.y * ny) / (m1 + m2);

v1.x = v1.x - p / m1 * nx;
v1.y = v1.y - p / m1 * ny;
v2.x = v2.x + p / m2 * nx;
v2.y = v2.y + p / m2 * ny;
```

`p` 沒有錯，錯在下面四行。照課本的彈性碰撞，球 1 要減的是 `p * m2`，乘上對方的質量；球 2 要加的是 `p * m1`。Phaser 卻是除以自己的質量。`p / m1` 比 `p * m2` 少乘了 m1 × m2，球 2 那邊也剛好少乘同一個數。

`mass` 預設是 1，乘不乘都一樣，沒動過質量的人永遠碰不到。我那 18 顆的質量照面積設，半徑 12 的小球是 1，半徑 25 的大球是 4.34。

## bounce 寫 1，拿到的可能是 −0.5

兩顆球分開的速度，除以撞之前靠近的速度，就是彈性係數，完全彈性是 1。課本上，一撞要改掉兩倍的靠近速度，一倍拿來煞住，一倍拿來彈開。Phaser 改掉的是 `p / m1 + p / m2`，等於靠近速度的 2 ÷（m1 × m2）倍，扣掉煞住的那一倍，剩下的就是它的彈性係數：

| m1 × m2 | 實際的彈性係數 | 撞完 |
| ---: | ---: | --- |
| 0.5 | 3 | 用三倍的速度彈開 |
| 1 | 1 | 正常 |
| 2 | 0 | 不彈，貼著一起走 |
| 4 | −0.5 | 還在互相靠近，慢了一半 |
| 18.8 | −0.89 | 還在互相靠近，只慢了一成 |

18 顆球兩兩配對，九成以上的乘積超過 2，撞了根本彈不開。

拿兩顆最大的，各用每秒 150 像素迎面對撞。撞到的那一格剩 134，下一格 120，再下一格 107。它們剛被推開就又擠回來，每一格都再撞一次，頂了半秒，剩 5 左右。

## 換個單位，同一盒球就炸了

課本的公式裡，質量的單位上下會約掉，用公斤還是公克算，結果都一樣。Phaser 這一式約不掉，答案會跟著單位變。

我設質量的時候，是拿小球當 1。改成拿大球當 1，每顆等比例縮小，誰比誰重幾倍完全沒變，照理說要撞出一模一樣的結果。把 Phaser 3.90 的物理引擎單獨載進 Node，照原本的設定各跑一百組：

<figure class="mesh-fig">
<svg viewBox="0 0 400 242" role="img" aria-label="對數折線圖，橫軸是 0 到 60 秒，縱軸是總動能為開始時的幾倍。小球質量當 1 的那條一路往下，60 秒剩 0.3%；大球質量當 1 的那條半秒衝上六千倍，之後持平；修好之後的那條是水平線。">
  <line class="link" x1="56" y1="24" x2="376" y2="24"/>
  <text class="t-sm" x="50" y="28" text-anchor="end">1 萬倍</text>
  <line class="link" x1="56" y1="72" x2="376" y2="72"/>
  <text class="t-sm" x="50" y="76" text-anchor="end">100 倍</text>
  <line class="link" x1="56" y1="120" x2="376" y2="120"/>
  <text class="t-sm" x="50" y="124" text-anchor="end">開始時</text>
  <line class="link" x1="56" y1="168" x2="376" y2="168"/>
  <text class="t-sm" x="50" y="172" text-anchor="end">1%</text>
  <line class="link" x1="56" y1="216" x2="376" y2="216"/>
  <text class="t-sm" x="50" y="220" text-anchor="end">0.01%</text>
  <text class="t-sm" x="56" y="234" text-anchor="middle">0</text>
  <text class="t-sm" x="216" y="234" text-anchor="middle">30 秒</text>
  <text class="t-sm" x="376" y="234" text-anchor="end">60 秒</text>
  <path d="M56.0,120.0 L56.5,54.8 L57.1,39.4 L57.6,33.1 L58.1,31.2 L58.7,29.3 L59.2,28.8 L61.3,28.2 L66.7,29.2 L82.7,28.9 L376.0,29.1" style="fill:none;stroke:var(--color-accent-yellow);stroke-width:2.5"/>
  <path d="M56,120 L376,120" style="fill:none;stroke:var(--color-accent-cyan);stroke-width:2.5"/>
  <path d="M56.0,120.0 L61.3,124.3 L66.7,127.9 L72.0,130.8 L77.3,133.6 L82.7,136.0 L88.0,138.7 L93.3,140.8 L98.7,142.5 L104.0,144.0 L109.3,146.1 L136.0,153.6 L162.7,158.7 L189.3,163.9 L216.0,166.5 L242.7,169.6 L269.3,171.7 L296.0,174.8 L322.7,176.4 L349.3,179.3 L376.0,181.1" style="fill:none;stroke:var(--color-accent-red);stroke-width:2.5"/>
  <text class="t-yl" x="374" y="48" text-anchor="end">大球當 1</text>
  <text class="t-cy" x="374" y="112" text-anchor="end">修好之後</text>
  <text class="t-rd" x="374" y="162" text-anchor="end">小球當 1</text>
</svg>
<figcaption>18 顆球的總動能，每往上一條線是一百倍。三條都是一百組亂數的中位數。</figcaption>
</figure>

小球當 1，5 秒剩兩成，30 秒剩百分之一，一分鐘剩千分之三。大球當 1，乘積全都不超過 1，越撞越快，半秒鐘動能變成六千倍，之後就大致停在那裡，因為球速頂到了 Phaser 的上限（`maxVelocity` 預設兩個方向各 10,000）。

## 質量那一項，它以前寫對過

舊文還附了課本的公式，說 Phaser「沒有完整實作」。[3.16.2 的 `separateCircle`](https://github.com/phaserjs/phaser/blob/v3.16.2/src/physics/arcade/World.js#L1611-L1618) 用的就是那條公式，質量乘對了，錯的是方向：斜斜撞上時，切線方向的正負號反了，球會往回彈。拿兩顆一模一樣的球，一顆以 100 往右飛，撞上停在它右下方 30 度的另一顆。它該以 50 往右上方離開，算出來卻是以 50 往左邊倒退。

2019 年 5 月的 3.17 為了修[這個毛病](https://github.com/phaserjs/phaser/issues/4256)，[改寫成現在這種寫法](https://github.com/phaserjs/phaser/blob/v3.17.0/src/physics/arcade/World.js#L1472-L1483)，剛才那一撞算對了，質量卻乘成自己的，`p * m1`，重的球反而比較容易被撞飛。隔年 7 月的 3.24 發現了，[更新紀錄](https://github.com/phaserjs/phaser/blob/v3.90.0/changelog/3.24/CHANGELOG-v3.24.md)說質量讓慣性變小而不是變大，於是把乘號換成除號。重的球是變得難撞動了，可是該改的是後面的 m1，換成 m2 才對。

從 3.24.0 到 2026 年 12 月的 [4.3.0](https://github.com/phaserjs/phaser/blob/v4.3.0/src/physics/arcade/World.js#L1673-L1690)，30 個正式版全都是除號。

## 修法

不需要輕重之分，就讓質量留在 1。上面那 18 顆改成全部是 1，跑一分鐘，動能一點都沒掉。

需要的話，在 `processCallback` 裡自己算，最後回傳 `false`，Phaser 就不會再跑它那四行：

```js
this.physics.add.collider(balls, balls, null, (a, b) => {
  const b1 = a.body, b2 = b.body;
  const dx = b2.center.x - b1.center.x;
  const dy = b2.center.y - b1.center.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist, ny = dy / dist;

  const closing = (b1.velocity.x - b2.velocity.x) * nx + (b1.velocity.y - b2.velocity.y) * ny;
  if (closing > 0) {
    const p = (2 * closing) / (b1.mass + b2.mass);
    b1.velocity.x -= p * b2.mass * nx; // 乘對方的質量
    b1.velocity.y -= p * b2.mass * ny;
    b2.velocity.x += p * b1.mass * nx;
    b2.velocity.y += p * b1.mass * ny;
  }

  // 疊在一起的部分，一顆退一半
  const push = (b1.halfWidth + b2.halfWidth - dist) / 2;
  b1.x -= push * nx; b1.y -= push * ny; b1.updateCenter();
  b2.x += push * nx; b2.y += push * ny; b2.updateCenter();
  return false;
});
```

圖裡那條水平線就是這段跑出來的。它固定是完全彈性，想要 0.8，就把 `2 * closing` 的 2 換成 1.8。回傳 `false` 之後，`collideCallback` 也不會被呼叫，撞擊的音效要放進 `if (closing > 0)` 裡面。

舊文也有一段修正碼，它把 `body.x` 當成球的位置，但那是外框的左上角，[Phaser 3.17.0](https://github.com/phaserjs/phaser/blob/v3.17.0/src/physics/arcade/World.js#L1467-L1471) 也這樣算過。兩顆一樣大的時候沒差；最小的球水平撞上最大的，方向會歪掉 28 度。這種錯盯著總動能看不出來，因為方向歪了，動能照樣守恆。

## 方塊錯在另一邊

沒有設 `setCircle` 的 body 走的是另一條路，`SeparateX` 和 `SeparateY`，舊文把帳算在它們頭上。質量 1、速度 100 的方塊，撞上停著不動、質量 4 的方塊：

| | 質量 1 的速度 | 質量 4 的速度 | 總動量 | 總動能 |
| --- | ---: | ---: | ---: | ---: |
| 撞之前 | 100 | 0 | 100 | 5,000 |
| 應該變成 | −60 | 40 | 100 | 5,000 |
| Phaser 算的 | 0 | 50 | 200 | 5,000 |

它讓兩個方塊交換動能，再各自換算回速度，所以動能一點也沒少，動量卻憑空多了一倍。圓形剛好相反，動量守住了，不對的是動能。方塊的質量都是 1 的話，也不會有事。

[那一頁](/game/collision/)從來沒用過舊文的修正碼，「無能量損失」就這樣掛了十一個月。現在整頁重做，碰撞自己算，不靠 Phaser。18 顆球還在最下面那張桌子上，按「以前那 18 顆」，放著一分鐘，它們還是撞得一樣兇。
