---
title: "選個字按 Enter，待辦就送出去了"
pubDate: 2026-05-27
updatedDate: 2026-12-24
description: "在 Mac 上用注音打「買牛奶」，按 Enter 選字，待辦清單已經多了一筆。加上 isComposing，Chrome 就好了，Safari 沒有。WebKit 在 2026 年 4 月改對過，6 月又關掉。"
author: "wemee (with AI assistant)"
tags: ["todo", "ime", "javascript"]
related: ["/tools/todo/"]
---

在 Mac 上用注音打「買牛奶」，按 Enter 選字，後面還想接「兩瓶」，清單上已經多了一筆「買牛奶」。

只要送出是這樣寫，就會發生：

```js
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addTodo();
});
```

那一下 Enter 是按給輸入法的，網頁也收得到，`key` 照樣是 `'Enter'`。在 Windows 的 Chrome 上試不出來，那邊[收到的是 `'Process'`](https://github.com/seawind543/keydown-key)。

瀏覽器有個欄位專門說現在是不是在選字，多問一句就好：

```js
if (e.key === 'Enter' && !e.isComposing) addTodo();
```

這篇原本寫到這裡就停，還說接受中文的送出鍵都該這樣寫。那只對了一半，Mac 的 Safari 照樣會送出去。

## Safari 的順序是反的

選字的 Enter 會引出兩個事件：`keydown`，和表示字已經定下來的 `compositionend`。[規格](https://www.w3.org/TR/uievents/#events-composition-key-events)要 `keydown` 先到，Safari 是 `compositionend` 先到。

| 按下 Enter | 順序 | `isComposing` | `keyCode` |
|---|---|---|---|
| Chrome 選字 | `keydown` → `compositionend` | `true` | 229 |
| Safari 選字 | `compositionend` → `keydown` | `false` | 229 |
| 真的要送出 | 只有 `keydown` | `false` | 13 |

Safari 的 `keydown` 到的時候，選字已經結束，`isComposing` 是 `false`。只看這一欄，它跟真的要送出的那一下沒有差別。

分得出來的是 `keyCode`。輸入法正在處理的按鍵，它[一律是 229](https://www.w3.org/TR/uievents/#determine-keydown-keyup-keyCode)。這個站的[待辦清單](/tools/todo/)到 2026 年 12 月改版才補上這一半：

```ts
const picking = (e: KeyboardEvent) => e.isComposing || e.keyCode === 229;
```

`keydown` 進來先問它，是在選字就不理。用 React 的話要傳 `e.nativeEvent` 進去，React 自己的事件上沒有 `isComposing`。

`keyCode` 是[標成棄用](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/keyCode)的老欄位。可是當年寫 `e.keyCode === 13` 的網頁，[本來就沒這個問題](https://developer.chrome.com/docs/modern-web-guidance/guides/forms/ime-safe-enter-submit)，改成 `e.key === 'Enter'` 才開始出事。

## 修好兩個月，又關掉了

Safari 的順序，2016 年 11 月就有人[回報](https://bugs.webkit.org/show_bug.cgi?id=165004)。2026 年 4 月 8 日 WebKit [改對了](https://bugs.webkit.org/show_bug.cgi?id=311717)，[修改說明](https://commits.webkit.org/310826@main)裡還提到，Claude 的網頁也中過。

6 月 15 日，這個改動[又被關掉](https://bugs.webkit.org/show_bug.cgi?id=317127)，理由是「收到太多 regression 回報」。

麻煩的是，2016 年的回報和 4 月的修正都還標著 RESOLVED。2016 年那串停在「已經修好了」，要點進 4 月那則，往下捲到 10 月的留言，才看得到有人說它被撤回了。照著查過去，很容易就把 229 拆掉。到 2026 年 12 月 24 日，WebKit 主線上這個開關[預設還是關的](https://github.com/WebKit/WebKit/blob/main/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml)。

## Android 的 Enter 也可能是 229

2022 年有人用 Pixel 的內建鍵盤打英文，最後一個字底下還畫著自動校正的線，這時按 Enter，Chrome 送來的 [`keyCode` 是 229](https://github.com/froala/wysiwyg-editor/issues/4546)。在待辦清單裡，這一下是真的要送出，`picking` 卻會當成選字，略過。

好在輸入框是 `<textarea>`。選字的 Enter 被輸入法吃掉了，不會留下東西；真的 Enter 就算被略過，框裡也會多一個換行。看到換行就送出：

```js
field.addEventListener('input', (e) => {
  if (field.value.includes('\n') && !e.isComposing) submit();
});
```

那個換行也在 `field.value` 裡，送出前記得去掉。`<input>` 裝不下換行，這招用不了。

想試的話，用 Mac 的 Safari 打開[待辦清單](/tools/todo/)，用注音打一件事。選字的 Enter 按幾下都沒關係，字定下來之後再按一次，才會寫上去。
