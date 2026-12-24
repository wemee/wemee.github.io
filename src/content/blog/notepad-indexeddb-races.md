---
title: "刪掉的筆記，自己活過來"
pubDate: 2026-05-27
updatedDate: 2026-12-24
description: "按垃圾桶、按確定，筆記不見了，下一瞬間又回到最上面，裡面的 hello 都在。把它寫回去的是換筆記時「先存一下」的那兩行，而且跟手快手慢沒有關係。"
author: "wemee (with AI assistant)"
tags: ["notepad", "indexeddb", "race-condition", "react", "debugging"]
related: ["/tools/notepad/"]
---

按垃圾桶，按確定，那張筆記不見了。下一瞬間，它回到側欄最上面。打開 DevTools 看 IndexedDB，它真的在裡面，我剛打的 `hello` 也在。

這是[快速記事本](/tools/notepad/)的舊版，2026 年 5 月 26 日才修好。跟這件事有關的程式只有三段，無關的行我拿掉了，先猜猜看是哪一行救了它。

打字的時候，停手一秒才存：

```ts
if (saveTimeoutRef.current) {
    clearTimeout(saveTimeoutRef.current);
}
saveTimeoutRef.current = setTimeout(performSave, AUTO_SAVE_DELAY);
```

存檔，寫完重畫側欄，最近改過的排最上面：

```ts
const performSave = useCallback(async () => {
    if (!db || !currentNoteId || !editorRef.current) return;

    const note: Note = {
        id: currentNoteId,
        content: editorRef.current.innerHTML,
        updatedAt: Date.now(),
    };

    await saveNote(db, note);
    // 重畫側欄
}, [db, currentNoteId]);
```

換到另一張之前，還沒存的先存：

```ts
const loadNote = useCallback(async (note: Note) => {
    if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        await performSave();
    }

    setCurrentNoteId(note.id);
    // 把 note 的內容放進編輯器
}, [performSave]);
```

刪除很單純：從資料庫拿掉，如果刪的是正開著的那張，就用 `loadNote` 打開剩下的第一張。

## 順手存的那一下

1. 按下確定，那張從資料庫拿掉，側欄重畫，它不見了。
2. 接著要打開剩下的第一張。`loadNote` 看到有計時器，先呼叫 `performSave`。
3. `performSave` 記得的 `currentNoteId` 還是剛刪掉的那張，編輯器裡也還是 `hello`。它蓋上現在的時間，寫回去。

`saveNote` 用的是 IndexedDB 的 [`put`](https://developer.mozilla.org/en-US/docs/Web/API/IDBObjectStore/put)，有這筆就覆蓋，沒有就新增一筆。寫一張已經刪掉的筆記，它不會抗議。

## 等它存好再刪，也一樣

如果只有打完立刻刪才會這樣，還能怪手太快。12 月回頭把舊版的元件原樣跑起來，底下換成會記錄每次讀寫的假資料庫，打完 `hello`，等它存好了才刪，照樣活過來。再刪，再活。

`saveTimeoutRef.current` 裡放的是計時器的代號。計時器響過之後，代號還留在那裡，沒有人把它清成 `null`。`loadNote` 卻拿它來判斷有沒有字還沒存，所以頁面打開之後只要打過一次字，答案就永遠是「有」。

側欄的順序會自己跳，也是同一個原因。只是點開別張看一眼，剛離開的那張就跑到最上面。重跑的紀錄長這樣，除了一開始的 `hello`，一個字都沒再打：

```text
點 乙      側欄：hello、乙、丙
點 丙      側欄：乙、hello、丙
點 hello   側欄：丙、乙、hello
點 乙      側欄：hello、丙、乙
```

每次離開都重存一遍，內容沒變，時間變了。

5 月 26 日的[修正](https://github.com/wemee/wemee.github.io/commit/34ff5ae1a168374197b9996a53db6e4de93b7448)在取消計時器的地方補上 `= null`，刪除後的那次 `loadNote` 不准存，`performSave` 也先比對內容，沒變就不寫。

## id 和內容要一起拿

那次修正還漏了一種，重跑就看得到。打完字一秒內按「新筆記」，計時器響的時候，記得的是舊那張的 id，去編輯器拿到的卻是新筆記的空白。修正前，舊那張會整張被存成空白。修正後，「沒變就不寫」剛好擋住，只掉最後那幾個字。

12 月整個重寫，id 和內容改成同一刻取：

```ts
const flush = (): Promise<void> => {
  cancel();
  if (!open) return Promise.resolve();
  const content = read();
  if (content === open.saved || (isBlank(content) && !open.note.updatedAt)) return Promise.resolve();
  open.note = { ...open.note, content, updatedAt: now() };
  open.saved = content;
  return put(open.note);
};
```

`open` 是現在桌上那張。換張之前先 `flush`，拿好了才換紙。刪除時先取消計時器，再把 `open` 設成 `null`，之後不管誰來叫 `flush`，都沒有東西可以存。寫入和刪除排同一條隊，寫到一半按刪除，也是寫完才刪。測試裡有一條就叫「打完馬上揉掉：不會過一秒又活過來」。

現在刪掉的筆記還是能活過來，不過要你自己動手：它會變成桌角的一團紙，關掉分頁之前，按一下就攤平。

## 舊文寫錯的地方

這篇 5 月的版本說，打完半秒就刪掉，滿一秒計時器響了，才把筆記寫回去。照這個時間，計時器根本等不到那一秒：`loadNote` 先把它取消，當場自己寫了。文中標著「還沒修的版本」的 `loadNote` 也貼錯了，裡面已經有 `= null` 那一行。

舊文還說 IndexedDB 的空間大約是磁碟的一半。照 [MDN 的整理](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)，現在一個網站在 Chrome 和 Safari 最多約能用磁碟的 60%，Firefox 預設是 10% 或 10 GiB，取小的。

更該擔心的是 Safari。防追蹤功能開著的時候，用了七天 Safari 都沒碰這個網站，網站用 JavaScript 存的東西會被[整批刪掉](https://webkit.org/tracking-prevention/)，加到主畫面的除外。沒刪的筆記就這樣不見，而且不會自己活過來。重要的請按「帶走」，整疊存成一個檔。
