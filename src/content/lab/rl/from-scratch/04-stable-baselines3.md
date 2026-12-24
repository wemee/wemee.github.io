---
title: "站在巨人肩上 · stable-baselines3"
description: "把 PPO 三個字換成 DQN，其他一個字都沒改，二十隻企鵝就倒了一地。現成的函式庫讓換演算法變得很便宜，但挑哪一個還是你的事。"
track: rl
module: from-scratch
order: 4
notebook: rl/from-scratch/04-stable-baselines3.ipynb
preview: /lab/rl/from-scratch/04-stable-baselines3.webp
difficulty: 進階
tags: [rl, stable-baselines3, ppo, tensorboard]
---

一樣練三萬步，PPO 每一回合都撐滿 500 步，DQN 平均 97 步。拉到六萬步，DQN 也才 234，而且這已經是三個種子裡最好的一次。

這不代表 DQN 比較差，是預設值不適合這一題。stable-baselines3 的 DQN 預設是照著 Atari 那種要練上千萬步的遊戲訂的：

- `target_update_interval=10_000`：target network 一萬步才同步一次。練三萬步，它只換過三次。
- `learning_rate=1e-4`：PPO 的預設是它的三倍。
- `train_freq=4`：走四步才更新一次。

CartPole 很小，這三個都要調過才練得快。換演算法只要改一個名字，換完能不能用就要自己看數字。

## 三行做完上一課

```python
model = PPO("MlpPolicy", env, verbose=0)
model.learn(total_timesteps=30_000)
action, _ = model.predict(obs, deterministic=True)
```

- `"MlpPolicy"`：用一般的全連接網路，兩層 64 個神經元。看圖片的環境換成 `"CnnPolicy"`。
- `total_timesteps`：總共走幾步，不是幾回合。PPO 一次收 2,048 步才更新，所以寫 30,000 實際上會走到 30,720。
- `deterministic=True`：挑機率最大的動作。訓練時它是照機率抽的，考試時不要抽。

## 評估要跑很多回合

一回合的分數運氣成分很大。notebook 跑 20 回合取平均，這已經是下限。比較兩個演算法的時候，連訓練本身也要換幾個種子重來，只看一次很容易下錯結論：同樣是 PPO 練兩千步，三個種子分別是 124、157、423 步。

## PPO 是什麼

PPO（Proximal Policy Optimization）是下一課「策略梯度」那一家的。每次更新它會看新策略跟舊策略差多少，差太多就不再往那邊推，所以不容易一步踩壞。它不一定最省步數，但預設值換到很多環境都能用，通常拿來當第一個試的。

## TensorBoard

建模型時給了 `tensorboard_log`，訓練過程就會寫成紀錄檔。Colab 裡用 `%tensorboard --logdir ./tb_cartpole` 打開，先看兩條：

- `rollout/ep_rew_mean`：最近 100 回合的平均分數，要往上。
- `train/approx_kl`：每次更新策略變了多少。突然衝高，代表步子太大。

## 這本 notebook

1. 用 PPO 練 30,000 步，跑 20 回合算平均。
2. 把 `PPO` 換成 `DQN` 再練一次。這一格沒有評估，自己補上，你就會看到差多少。
3. 打開 TensorBoard。
