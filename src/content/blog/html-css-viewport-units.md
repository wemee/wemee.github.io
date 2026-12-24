---
title: "100vh 在手機上比畫面還高：一篇 2014 年的 CSS 筆記，和它的勘誤"
pubDate: 2014-12-09
updatedDate: 2026-12-24
description: "手機上的 100vh 會讓最底下的按鈕被工具列壓住，補一行 100dvh 就好。後面附上 2014 年寫的 vh、vw、vmin、screen.width 筆記，和三件要更正的事。"
author: "wemee (with AI assistant)"
tags: ["html", "css", "javascript", "viewport", "rwd"]
---

把網頁的第一個畫面設成 `height: 100vh`，桌機上剛剛好。換手機打開，最底下那顆按鈕被瀏覽器的工具列壓住了。手機的 `100vh` 是照工具列收起來之後的高度算的，工具列還在的時候，就多出那一截。

補一行就好：

```css
.hero {
  height: 100vh;  /* 給不認得 dvh 的舊瀏覽器 */
  height: 100dvh; /* 工具列在不在，都剛好一個畫面 */
}
```

`dvh` 會在工具列收起來時跟著變高，底下的內容也會被推動。想要高度固定，就換成 `100svh`，永遠照工具列還在的時候算，[柏青哥](/game/pachinko/)的機台用的就是它。

這篇原本寫於 2014 年，後來跟著舊版 Jekyll 部落格一起封存，網址 `/html-css-/` 也消失了。某天我發現 [iT 邦幫忙有一篇文章](https://ithelp.ithome.com.tw/articles/10281277)引用它。舊部落格只剩這一篇，有人引用它，就讓它繼續活著。原文放在後半。

## 2026 年要改的三件事

### 手機的 vh 照工具列收起來算

原文說 `vh` 是相對於「瀏覽器展示網頁區域的大小」，桌機上沒問題。手機的工具列會隨著捲動收起來、又跑出來，這塊區域就有了兩種高度。[現在的規格](https://drafts.csswg.org/css-values-4/#large-viewport-percentage-units)把 `vh` 定在高的那一種，另外給了三個講清楚的單位：

| 單位 | 照哪個高度算 |
|------|------|
| `svh` | 工具列還在的時候，最矮 |
| `lvh` | 工具列收起來之後，最高，`vh` 等於它 |
| `dvh` | 當下的高度，在前兩個之間變 |

[Chrome 108、Safari 15.4、Firefox 101](https://web.dev/blog/viewport-units) 起，三個都能用。

### 30vw 加 70vw，第二欄會掉下去

`vw` 不扣捲軸。原文那個 3:7 的例子，放進寬 1280px 的視窗，左欄 384px、右欄 896px，加起來正好 1280px。如果捲軸佔掉 15px，放得下的寬度只有 1265px，右欄就掉到左欄下面。

頁面短、沒有捲軸的時候看不出來；拿手機測也看不出來，手機的捲軸浮在內容上，[不佔寬度](https://developer.mozilla.org/en-US/docs/Web/CSS/scrollbar-gutter)。

只用觸控板的 Mac [預設也是這樣](https://www.smashingmagazine.com/2023/12/new-css-viewport-units-not-solve-classic-scrollbar-problem/)。想在 Mac 上看到右欄掉下去，到「系統設定」的「外觀」，把「[顯示捲軸](https://support.apple.com/zh-tw/guide/mac-help/mchlp1225/mac)」選成「總是」。

分欄交給 grid，它分的是扣掉捲軸之後的寬度：

```css
.row {
  display: grid;
  grid-template-columns: 3fr 7fr;
}
```

非用 `100vw` 不可的話，可以在 `html` 加上 `scrollbar-gutter: stable`，[Chrome 145 起](https://www.bram.us/2026/01/15/100vw-horizontal-overflow-no-more/)會先把捲軸的寬度扣掉。[到 2026 年 12 月為止](https://wpt.fyi/results/css/css-values?label=stable&label=master&q=viewport-units-gutter)，只有 Chromium 系的瀏覽器這樣算。

### screen.width 給的是 CSS 像素

原文提醒 `px` 要考慮 Retina 螢幕的兩倍，其實不用。[iPhone 15](https://useyourloaf.com/blog/iphone-15-screen-sizes/) 的面板橫向有 1179 個像素，`screen.width` 拿到的是 393，因為一個 [CSS 像素](https://developer.mozilla.org/en-US/docs/Web/API/Screen/width)是用 3×3 個面板像素畫出來的。元素的 `px` 也是 CSS 像素，拿 `screen.width` 去設寬度，單位本來就一樣。要知道面板有多少像素，才需要再乘上 `window.devicePixelRatio`。

## 2014 年的原文

以下是 2014-12-09 的原文，2026 年重新上架時修過錯字、標點和排版。開頭寫著「編註」的幾句是後來加的。

在[w3school.com](http://www.w3schools.com/)網站，[CSS Units](http://www.w3schools.com/cssref/css_units.asp)有各種與寬度的表示法。

以我使用的頻率來排序：

* `px`：使用螢幕幾個像素（但是還要考慮 Retina 螢幕像素是一般螢幕像素的兩倍）
* `%`：相對父層的大小比例
* `vh`, `vw`：相對於瀏覽器展示網頁區域的大小（不是整個瀏覽器的大小，沒包含瀏覽器的工具列，只有展示網頁的區域）
* `vmin`：`vh`、`vw` 取最小值（另外還有 `vmax` 則是取最大值，但是目前 IE 跟 Safari 不支援）

> 編註：現在的瀏覽器都支援 `vmax` 了。

`px` 與 `%` 很常用，`vh`、`vw` 與 `vmin` 是 CSS3 的新產物，表示相對瀏覽器展示頁面的大小。

---

### 相對視窗大小

這邊先說明，`vh`、`vw` 與 `vmin` 只包含網頁顯示區域的長寬，不包含瀏覽器的工具列。

先從 DOM 的最根本講起好了，一份 HTML 文件，根是 `<html></html>`（雖然沒有嚴格規定，不寫也能顯示），然後這個根的父元件就是瀏覽器的網頁頁面顯示區。

因此，如果對 `<html></html>` 宣告大小是 `100%` 就跟宣告 `100vh` 一樣，因為都是指瀏覽器的網頁頁面顯示區大小。

> 編註：手機上不一樣。工具列還在的時候，`100%` 剛好是看得到的高度，`100vh` 比它高。

這個範例是將 html 設定為 `100vh`：

```html
<html style="height: 100vh">
  <head>
    <script src="https://code.jquery.com/jquery-1.11.1.min.js"></script>
    <script type="text/javascript">
      console.log($('html').height());
    </script>
  </head>
</html>
```

這個範例是將 html 設定為 `100%`：

```html
<html style="height: 100%">
  <head>
    <script src="https://code.jquery.com/jquery-1.11.1.min.js"></script>
    <script type="text/javascript">
      console.log($('html').height());
    </script>
  </head>
</html>
```

這兩者在瀏覽器的 console 應該輸出一樣的大小。

如果從 html、body 到 div，這些 tag 都填入 `100%`，則從頭到尾都填滿整個視窗（當然還要注意 body 預設有 padding、margin 佔有一些寬度，要把他們都設為 0，才會真的佔滿全畫面）。

不過現在有 `vh`、`vw`，就不用這麼麻煩了，可以只設定長度為 `100vh`，寬度為 `100vw`，就可以填滿整個畫面（依然得注意 body 預設佔有 padding 跟 margin）。

> 編註：`body` 預設只有 8px 的 `margin`，沒有 `padding`。

像下面這樣就能把兩個 div 排在一起，並且以瀏覽器寬度 3:7 的比例，分割成兩個區塊：

```html
<html>
  <head></head>
  <body style="margin: 0; padding: 0;">
    <div style="width: 30vw; float:left;">Left...</div>
    <div style="width: 70vw; float:left;">Right...</div>
  </body>
</html>
```

> 編註：捲軸一佔到寬度，右邊這塊就會掉下去，改用上面的 grid。

還有一個問題，以往使用桌上型電腦的螢幕，我們可以預期大部分人的電腦都是寬度大於長度，大部份的人也都是用全螢幕瀏覽網頁。所以我們很信任的將長寬都設定成 `vh` 就可以變成正方形，並且不超過瀏覽器大小。

但是現在手機螢幕，可以拿直的，也可以拿橫的，那要怎麼辦呢？就使用 `vmin` 吧。

譬如我們要顯示一張正方形的圖片，希望以最大張的方式呈現：

```html
<html>
  <head></head>
  <body style="margin: 0; padding: 0;">
    <img src="圖片路徑" style="width: 100vmin; height: 100vmin;">
  </body>
</html>
```

這樣就不怕桌機或手機、螢幕擺直的或橫的，都以最大張、且不會超出瀏覽器範圍來顯示圖片。

> 編註：手機橫拿時 `vmin` 取的是高度，一樣會被工具列遮掉一截，改用 `100svmin`。

---

### 相對螢幕大小

那可不可以相對於使用者整個螢幕的大小？

可以，但是要使用 Javascript 去設定，在 Javascript 裡面直接使用 `screen.height` 與 `screen.width`，就可以取得螢幕大小（關於 `screen` 是什麼？請參考 w3school 的[相關頁面](http://www.w3schools.com/js/js_window_screen.asp)）。

之後再用 DOM 語法，去改你要改的地方。假設你要將所有的 div tag 寬度都隨使用者螢幕寬度改變，這邊使用 jQuery：

```javascript
$('div').width(screen.width);
```

這時候不管使用者怎麼拉動瀏覽器的寬度，所有的 div tag 寬度都等於螢幕寬度。

如果想單純使用 Javascript 的話，語法比較冗長一點，可以參考 w3school 的[頁面](http://www.w3schools.com/jsref/prop_style_height.asp)，注意他傳入的參數後面還要接單位，所以在 `screen.width` 之後記得再加上 `"px"`，之後才當引數傳進去。

回到原本的 jQuery 版本，如果想要 75% 的螢幕大小：

```javascript
$('div').width(screen.width * 0.75);
```

想要 30% 的螢幕大小：

```javascript
$('div').width(screen.width * 0.3);
```

以此類推，我一開始會害怕對 `screen.width` 做數學運算，因為不確定內容是字串還是數字。但是多慮了，Javascript 可以對數字做數學運算，也可以對內容是數字的字串做數學運算：

```javascript
'10' * '10'  // 輸出 100
'10' * 10    // 也輸出 100
```

> 編註：加號例外，`'10' + 10` 會接成 `'1010'`。

如果是在 Ruby，則是輸出 `"10101010101010101010"`，所以在 Javascript 裡面，不用怕，內容是數字，就直接對他做數學運算，不用先檢查型別。（若字串內容不是數字，會輸出 `NaN`，Not a Number 的意思）
