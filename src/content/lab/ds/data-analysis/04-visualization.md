---
title: "視覺化說故事 · 讓洞見一眼就懂"
description: "頭等艙的生還率是三等艙的 2.6 倍。把 y 軸的起點從 0 移到 0.2，資料一個字都沒改，看起來就變成 10 倍。"
track: ds
module: data-analysis
order: 4
notebook: ds/data-analysis/04-visualization.ipynb
preview: /lab/ds/data-analysis/04-visualization.webp
difficulty: 入門
tags: [data-science, seaborn, visualization, storytelling]
related: ["python/matplotlib/01-basics", "python/matplotlib/06-style-fonts"]
---

長條圖是用**長度**比大小的，眼睛會直接去比哪條長、長多少。y 軸不從 0 開始，等於把每一條的腳都鋸掉一樣長的一截：0.63 和 0.24 各少 0.2，剩下 0.43 和 0.04，差距就爆開了。

seaborn 的 `barplot` 預設從 0 開始，所以不要去動它。折線圖和散點圖沒有這個問題，它們比的是位置和斜率，y 軸可以只取有資料的那一段。

## 三種圖，回答三種問題

**哪一群比較高？** 用 `barplot`。

```python
sns.barplot(data=df, x="class", y="survived", ax=axes[1])
```

給它原始資料就好，平均它會自己算。頂端那根細線是 **95% 信賴區間**：把這群人重抽很多次，平均大多落在這個範圍。人越少，線越長。Queenstown 只有 77 個人，那根線就特別長。

**數字怎麼分布？** 用 `histplot`。

```python
sns.histplot(data=df, x="age", hue="survived", bins=30, kde=True, alpha=0.5)
```

跑 notebook 時注意 28 歲附近那根特別高的長條。那不是船上有很多 28 歲的人，是第 2 堂補上去的 177 個中位數。左邊 0 到 5 歲那幾條才是真的發現：小孩是少數活下來的比沒活下來的多的年齡。

**哪些欄位一起變？** 用 `heatmap` 畫相關係數，`center=0` 讓 0 剛好落在中間的顏色，正負才分得出來。

## 自己看的圖，和給別人看的圖

自己找規律時，圖要快，預設樣式就夠。給別人看之前，多做三件事：

1. 標題直接寫結論，不要寫「生還率與艙等」，寫「頭等艙的生還率是三等艙的 2.6 倍」。
2. 軸要有名字和單位。
3. 檢查 y 軸從哪裡開始。

notebook 裡的圖用英文標籤，是因為 Colab 沒有中文字型。要放中文，做法在 [matplotlib 第 6 堂](/lab/python/matplotlib/06-style-fonts/)。

## 看別人的圖也一樣

看到差距很誇張的長條圖，先看 y 軸左下角那個數字，不是 0 就自己在心裡把長條補回去。
