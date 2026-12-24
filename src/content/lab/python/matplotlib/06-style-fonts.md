---
title: "樣式與中文字型：style、rcParams"
description: "中文變成一排方塊，不是亂碼，也不是你寫錯。matplotlib 預設的字型裡沒有中文字，印不出來就畫一個空格子。換一套有中文的字型就好。"
track: python
module: matplotlib
order: 6
notebook: python/matplotlib/06-style-fonts.ipynb
preview: /lab/python/matplotlib/06-style-fonts.webp
difficulty: 進階
tags: [matplotlib, style, rcParams, colormap, 中文字型]
---

## 方塊是怎麼來的

每一套字型都是一本圖冊，一個字一張圖。matplotlib 預設用 DejaVu Sans，裡面有英文、希臘文和很多符號，沒有中文。查不到的字，就畫一個空的方框，台灣習慣叫它豆腐。

瀏覽器和 Word 查不到會自己去翻下一套字型，所以你平常不會遇到。matplotlib 只翻你給它的那幾套。

## 在 Colab 換字型

先裝字型，每次開新的執行階段都要裝一次：

```python
!apt-get -qq install fonts-noto-cjk > /dev/null
```

再告訴 matplotlib：

```python
from matplotlib import font_manager

# 名單在 import 的時候就記好了，後來裝的要自己加進去
for path in font_manager.findSystemFonts():
    if "NotoSansCJK" in path:
        font_manager.fontManager.addfont(path)

plt.rcParams["font.family"] = "Noto Sans CJK JP"
```

名字是 JP，沒有寫錯。那個檔案裡有日、韓、簡、繁、港五套，matplotlib 3.10 以前只讀得到第一套。繁體字裡面都有，只是少數字的筆畫會照日本的寫法。3.11 開始才能直接寫 `"Noto Sans CJK TC"`。

在自己的電腦上就不用裝，macOS 填 `"Heiti TC"`，Windows 填 `"Microsoft JhengHei"`。

## 還是方塊的話

- **名字打錯**，或字型不在名單裡。`print(sorted(f.name for f in font_manager.fontManager.ttflist))` 會列出它認得的每一套。
- **樣式蓋掉了**。`seaborn-v0_8` 自己帶字型清單，套上去就把你設的換掉。把設定字型那行搬進 `with` 裡面。
- **只有負號是方塊**。有些中文字型沒有數學用的負號，加一行 `plt.rcParams["axes.unicode_minus"] = False`，改用鍵盤上的 `-`。
- **只有表情符號是方塊**。中文字型裡一樣沒有，要另外找有它的字型。

## 樣式

```python
with plt.style.context("ggplot"):   # 只在這個區塊裡有效
    fig, ax = plt.subplots()
```

`plt.style.available` 會列出全部。樣式只是一包設定，自己一條一條改也可以，改了之後，這個執行階段後面的每張圖都會套用：

```python
plt.rcParams["axes.grid"] = True
plt.rcParams["font.size"] = 12
```

## 用顏色表示數字

散佈圖的 `c=` 可以給一欄數字，`cmap=` 選色盤，`fig.colorbar()` 補上對照的尺。色盤先用 `viridis`，它從暗到亮一路變，印成黑白也讀得出大小。不要用 `jet`，它中間有幾段特別亮，會讓你看到資料裡沒有的界線。

notebook 四件事都有：樣式、rcParams、色盤、中文字型。
