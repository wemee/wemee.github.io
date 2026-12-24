import { expect, it } from 'vitest';
import { fit } from '../cells/ml/boosting/03-xgboost';
import { enough } from '../cells/ml/boosting/04-overfitting';
import answers from './data/answers.json';
import { split60 } from './cancer';
import { Booster, Follower, logloss } from './gbdt';

it('04 每一種設定種滿 1000 棵，谷底都在畫面有算到的範圍裡', () => {
  const t = split60();
  for (const depth of [2, 3, 4, 5, 6]) {
    for (const lr of [0.03, 0.05, 0.1, 0.2, 0.3, 0.5]) {
      const model = new Booster(t.train, { eta: lr, depth, lambda: 1 });
      const val = new Follower(model, t.val);
      let best = { i: 0, v: Infinity };
      for (let i = 0; i < 1000; i++) {
        model.step();
        val.catchUp();
        const v = logloss(val.margin, t.val.y);
        if (v < best.v) best = { i, v };
      }
      expect(best.i, `學習率 ${lr}、深度 ${depth}`).toBeLessThan(Math.min(18 / lr, enough(lr)));
    }
  }
}, 120_000);

it.each(Object.entries(answers.lambda))('03 λ=%s：種滿 300 棵，測試準確率跟真的 xgboost 一樣', (key, want) => {
  expect(fit(Number(key)).grow().score).toBeCloseTo(want.acc, 6);
});
