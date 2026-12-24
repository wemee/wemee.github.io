---
title: "從指標到提示詞：那些為 Segfault 熬的夜，我寧願拿去發呆"
pubDate: 2026-01-12
updatedDate: 2026-12-24
description: "二十年前，我坐在 CRT 螢幕前找一個找不到的野指標。這次把那種 bug 重新編譯一遍：寫錯的那一行什麼事都沒有，程式死在另一個函式裡。"
author: "wemee (with AI assistant)"
tags: ["程式開發", "C語言", "Python", "AI", "Claude Code", "回憶錄"]
---

我還記得第一次看到 `Segmentation fault (core dumped)` 時的絕望。

那是二十年前的事了。當時的我，坐在實驗室那台 CRT 螢幕前，盯著一個找不到的野指標（Dangling Pointer），懷疑人生。

如今我坐在同一個姿勢，只是螢幕換成了 4K，而我正在用自然語言「指揮」AI 幫我寫程式。

## 寫錯的那一行，什麼事都沒有

那種 bug 大概長這樣：

```c
char *ptr = malloc(100);
// ... 一百行程式碼後 ...
free(ptr);
// ... 又一百行程式碼後 ...
strcpy(ptr, "Hello");  // 你已經 free 了，兄弟
```

`free` 之後還往裡面寫，在 C 裡叫[未定義行為](https://en.cppreference.com/w/c/memory/free)：可以當掉，也可以一聲不吭。我編譯起來跑，它正常結束，什麼都沒說。

但那塊記憶體已經還回去了，下一個來 `malloc` 的很可能就拿到它。我讓中間多一個人來借：

```c
struct node { struct node *next; };

int count(struct node *n) {
    int total = 0;
    while (n) {
        total++;
        n = n->next;                          // 第 11 行
    }
    return total;
}

int main(void) {
    char *ptr = malloc(16);                   // 第 17 行
    free(ptr);                                // 第 18 行

    struct node *list = malloc(sizeof *list); // 拿到同一塊
    list->next = NULL;

    strcpy(ptr, "Hello");                     // 第 23 行，寫錯的是這裡
    puts("strcpy ok");

    printf("%d\n", count(list));
}
```

`strcpy ok` 印出來了，寫錯的那一行平安通過，接著程式才死。我在 Mac 上跑，遺言是一句 `bus error`，跟 Segfault 一樣，都是碰了不該碰的位址。系統留下的當機紀錄，關鍵是這三行：

```
EXC_BAD_ACCESS (SIGBUS)
KERN_PROTECTION_FAILURE at 0x0000006f6c6c6548
count  late.c:11
```

`count()` 從頭到尾沒碰過 `ptr`。唯一的線索是那個位址：`6f 6c 6c 65 48`，倒過來查 ASCII，是 `Hello`。串列的下一節，被我寫成了一句問候。

真的專案裡，寫錯和死掉常常隔著好幾個檔案。core dump 用 `gdb` 打開，`bt` 一打，也只告訴你死在哪，不會說是誰寫壞的。

同一個檔案，編譯時多加一個 `-fsanitize=address`，印出來的東西，去掉位址和函式庫那幾行，重點是這樣：

```
ERROR: AddressSanitizer: heap-use-after-free
WRITE of size 6
    #1 in main late.c:23
freed by thread T0 here:
    #1 in main late.c:18
previously allocated by thread T0 here:
    #1 in main late.c:17
```

第 23 行寫的，第 18 行還的，第 17 行借的。這個工具 [2012 年才發表](https://www.usenix.org/conference/atc12/technical-sessions/presentation/serebryany)，我坐在 CRT 前面的時候還沒有它。

那時候我們說：「會寫 C 的才是真正的工程師。」現在回頭看，那不過是一種斯德哥爾摩症候群。

## 三行 Python

第一次用 Python 寫程式時，我整個人是懵的：

```python
numbers = [1, 2, 3, 4, 5]
doubled = [x * 2 for x in numbers]
print(doubled)
```

這樣就行了？不用宣告型別？不用編譯？

沒有指標，也沒有 `malloc`，上面那種 bug 想寫都寫不出來。

## 費波那契之後

[2022 年 11 月底](https://openai.com/index/chatgpt/)，ChatGPT 推出。我第一次拿它寫程式，要的是費波那契數列，它真的寫出來了。問題稍微複雜一點，它就開始一本正經地胡說八道。錯得離譜，但語氣篤定，像個資深工程師。

## 標著 0° 的按鈕，按下去是 12.5°

然後是 Claude Code。第一次把整個專案資料夾交給它時，我是帶著懷疑的：「你能看懂這坨義大利麵嗎？」結果它不只看懂了，還幫我重構、抓 bug、補測試。

寫這篇的前一天晚上，我說我要做一個向量內積的視覺化工具。兩支可以拖的箭頭、投影、內積、夾角，AI 做到 90%，11 點 05 分進了 repo。

隔天換我挑毛病：「這邊的角度計算有 bug」「這個 HTML 結構不對」。[那一版](https://github.com/wemee/wemee.github.io/commit/7bfcb59)現在還翻得到：有一顆按鈕寫著「相似 (0°)」，按下去，旁邊的夾角顯示 12.5°。夾角的弧線則從來沒出現過，程式是這樣寫的：

```ts
this.ctx.beginPath();
this.ctx.arc(0, 0, radius, angleB, angleA, /* 一長串判斷 */);
// Arc logic is complex, simple approach:
// Just draw two lines and maybe fill? Let's just draw vectors first.
```

少一行 `stroke()`。它覺得弧線有點複雜，決定先畫箭頭，然後就沒有回來。

這兩個錯跟那行 `strcpy` 一樣安靜，沒有紅字，要有人去按、去看。傍晚 5 點 58 分，改好的版本進了 repo，到了 99%。最後 1% 是我的：一些只有人類才懂的 edge case，一些審美上的微調。

我就這樣從寫程式的人，變成審程式的人。[那一頁](/math/dot-product/)後來又改過幾次，現在按「相似」真的是 0°，弧線也在。

## 想當年啊……

現在的年輕工程師，可能永遠不需要經歷 `Segmentation fault` 的絕望。這是好事。我這個老工程師，就負責在旁邊碎碎念：「想當年啊……」

有時候我會想，如果二十年前就有 Claude Code，我的人生會不會不一樣。那些在實驗室裡 debug 到凌晨的夜晚，那些為了一個 Segfault 翻遍整個 codebase 的週末，讓我理解電腦底層怎麼運作，也讓我學會了耐心。

但說實話，如果可以選擇，我寧願把那些時間拿去陪家人、看書、或者發呆。
