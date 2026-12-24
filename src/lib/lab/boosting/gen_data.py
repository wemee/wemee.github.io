"""八堂 boosting 課互動格要用的資料，先在電腦上算好存成 data/*.json。

    uv run --python 3.13 --exclude-newer 2026-05-30 --with xgboost --with lightgbm --with shap --with scikit-learn \
        python src/lib/lab/boosting/gen_data.py cancer forest curve leafwise terrain kaggle

不給名字就全部重算。每一段都照那一課 notebook 的切分、亂數種子與參數，
套件版本用 notebook 執行那天（2026-05-29）最新的，數字才對得上。macOS 上需要 libomp。
"""

import base64
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.datasets import load_breast_cancer, make_classification
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split

OUT = Path(__file__).parent / "data"
OUT.mkdir(exist_ok=True)


def save(name, data):
    path = OUT / f"{name}.json"
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{name}.json {path.stat().st_size / 1024:.1f} KB")


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def cancer():
    """03、04、07：乳癌資料分好箱（切點是 xgboost 自己量的），瀏覽器拿來真的訓練。"""
    import shap
    import xgboost as xgb
    from xgboost import XGBClassifier

    d = load_breast_cancer()
    X, y = d.data, d.target
    X_tmp, X_test, y_tmp, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    X_train, X_val, y_train, y_val = train_test_split(X_tmp, y_tmp, test_size=0.25, random_state=42, stratify=y_tmp)

    def table(train, parts):
        # 切點要訓練過一輪才會算出來
        dm = xgb.DMatrix(train, label=np.zeros(len(train)), nthread=1)
        xgb.train({"tree_method": "hist", "objective": "binary:logistic", "nthread": 1, "base_score": 0.5}, dm, 1)
        indptr, cuts = dm.get_quantile_cut()
        # 每一欄的第一個值是下界，不是切點，丟掉
        cuts = [cuts[a + 1 : b] for a, b in zip(indptr, indptr[1:])]
        assert all(np.diff(c).min() > 0 and c[-1] > train[:, j].max() for j, c in enumerate(cuts))
        out = []
        for Z in parts:
            Z = Z.astype(np.float32)
            b = np.stack([np.searchsorted(c, Z[:, j], side="right").clip(0, len(c) - 1) for j, c in enumerate(cuts)])
            assert b.max() < 256
            out.append(b64(b.astype(np.uint8)))
        return [len(c) for c in cuts], out, cuts

    sizes, (a_tr, a_te), cuts = table(X_tmp, [X_tmp, X_test])
    sizes4, (b_tr, b_va, b_te), _ = table(X_train, [X_train, X_val, X_test])

    params = dict(learning_rate=0.1, max_depth=3, eval_metric="logloss", random_state=42)
    m3 = XGBClassifier(n_estimators=300, **params).fit(X_tmp, y_tmp)
    m4 = XGBClassifier(n_estimators=1000, early_stopping_rounds=20, **params)
    m4.fit(X_train, y_train, eval_set=[(X_train, y_train), (X_val, y_val)], verbose=False)
    full = XGBClassifier(n_estimators=1000, **params).fit(X_train, y_train, eval_set=[(X_val, y_val)], verbose=False)
    print("03 準確率", m3.score(X_test, y_test), " 04 best", m4.best_iteration, m4.score(X_test, y_test))

    # 07 只留三個特徵，六條路才畫得下
    three = [27, 22, 21]
    m7 = XGBClassifier(n_estimators=200, max_depth=3, eval_metric="logloss", random_state=42)
    m7.fit(X_tmp[:, three], y_tmp)
    ex = shap.TreeExplainer(m7)
    sv = ex.shap_values(X_test[:, three])
    print("07 三個特徵的準確率", m7.score(X_test[:, three], y_test), "base", ex.expected_value)

    save("cancer", {
        "names": list(d.feature_names),
        "a": {"sizes": sizes, "train": a_tr, "test": a_te, "yTrain": b64(y_tmp.astype(np.uint8)), "yTest": b64(y_test.astype(np.uint8))},
        "b": {"sizes": sizes4, "train": b_tr, "val": b_va, "test": b_te, "yTrain": b64(y_train.astype(np.uint8)), "yVal": b64(y_val.astype(np.uint8)), "yTest": b64(y_test.astype(np.uint8))},
        "three": three,
        "values": np.round(X_test[:, three], 4).tolist(),
    })

    def tree(model, k):
        t = json.loads(model.get_booster().get_dump(dump_format="json", with_stats=True)[k])
        flat = []

        def walk(n):
            if "leaf" in n:
                flat.append({"leaf": n["leaf"], "cover": n["cover"]})
            else:
                f = int(n["split"][1:])
                flat.append({"f": f, "cut": int(np.argmin(np.abs(cuts[f] - n["split_condition"]))), "gain": n["gain"], "cover": n["cover"]})
                walk(n["children"][0])
                walk(n["children"][1])

        walk(t)
        return flat

    lams = {}
    for lam in (0, 1, 4, 16):
        m = XGBClassifier(n_estimators=300, reg_lambda=lam, **params).fit(X_tmp, y_tmp)
        lams[lam] = {"acc": m.score(X_test, y_test), "first": tree(m, 0), "last": tree(m, 99)}
    # 測試拿來對答案的，不會送到瀏覽器
    save("answers", {
        "lambda": lams,
        "acc3": m3.score(X_test, y_test),
        "best4": int(m4.best_iteration), "acc4": m4.score(X_test, y_test),
        "val4": [round(v, 5) for v in full.evals_result()["validation_0"]["logloss"][:400]],
        "shap": np.round(sv, 5).tolist(), "shapBase": float(ex.expected_value),
        "margin": np.round(m7.predict(X_test[:, three], output_margin=True).astype(float), 5).tolist(),
    })


def forest():
    """01：兩百棵樹對 569 個病人的票。五折，每個病人都由沒看過他的樹來投。"""
    from sklearn.ensemble import RandomForestClassifier

    X, y = load_breast_cancer(return_X_y=True)
    folds = list(StratifiedKFold(5).split(X, y))
    fold = np.zeros(len(y), np.uint8)
    for k, (_, te) in enumerate(folds):
        fold[te] = k
    out = {"y": b64(y.astype(np.uint8)), "fold": b64(fold)}
    for name, kw in {"mixed": {}, "copied": {"max_features": None, "bootstrap": False}}.items():
        V = np.zeros((200, len(y)), np.uint8)
        for tr, te in folds:
            m = RandomForestClassifier(n_estimators=200, random_state=0, n_jobs=2, **kw).fit(X[tr], y[tr])
            for t, e in enumerate(m.estimators_):
                V[t, te] = e.predict(X[te])
            # 種 k 棵跟種 200 棵再只看前 k 棵是同一座森林，拖 n_estimators 才不必重算
            few = RandomForestClassifier(n_estimators=7, random_state=0, **kw).fit(X[tr], y[tr])
            assert (few.predict(X[te]) == (V[:7, te].mean(0) > 0.5)).all()
        s = cross_val_score(RandomForestClassifier(n_estimators=200, random_state=0, n_jobs=2, **kw), X, y, cv=5)
        acc = [((V[:, te].mean(0) > 0.5) == y[te]).mean() for _, te in folds]
        print(name, f"sklearn {s.mean():.4f} ± {s.std():.4f}  從票算 {np.mean(acc):.4f}  單棵平均 {(V == y).mean():.4f}")
        out[name] = b64(np.packbits(V, axis=1))
    save("forest", out)


def curve():
    """02：notebook 那 120 個點。"""
    from sklearn.tree import DecisionTreeRegressor

    rng = np.random.default_rng(0)
    X = np.linspace(0, 10, 120).reshape(-1, 1)
    y = np.sin(X).ravel() + 0.3 * X.ravel() + rng.normal(0, 0.3, 120)
    out = {}
    for lr, depth in ((0.5, 2), (0.1, 2), (1.0, 2), (0.5, 1), (0.5, 3)):
        pred = np.full_like(y, y.mean())
        mse = []
        for _ in range(60):
            pred = pred + lr * DecisionTreeRegressor(max_depth=depth, random_state=0).fit(X, y - pred).predict(X)
            mse.append(round(float(np.mean((y - pred) ** 2)), 6))
        out[f"{lr},{depth}"] = [mse[k] for k in (0, 1, 2, 9, 59)]
    save("curve", {"y": np.round(y, 6).tolist(), "mse": out})


def leafwise():
    """06：第一棵樹從任何一片葉子往下切會切成怎樣。使用者亂選也查得到。

    切點是精確搜尋（把每個可能的切點都試過），LightGBM 先分 255 箱再找，兩邊差不到千分之幾。
    """
    from lightgbm import LGBMClassifier
    from xgboost import XGBClassifier

    def best(X, y):
        n = len(y)
        if n < 40 or y.sum() in (0, n):
            return None
        o = np.argsort(X, axis=0, kind="stable")
        c = np.cumsum(y[o], 0)[:-1].astype(float)
        xs = np.take_along_axis(X, o, 0)
        k = np.arange(1, n)[:, None]
        gain = c**2 / k + (y.sum() - c) ** 2 / (n - k) - y.sum() ** 2 / n
        gain[xs[1:] == xs[:-1]] = -1
        gain[:19] = gain[-19:] = -1  # min_child_samples=20
        i, j = np.unravel_index(gain.argmax(), gain.shape)
        return j, (xs[i, j] + xs[i + 1, j]) / 2

    def left_over(t):
        return float(len(t) * t.mean() * (1 - t.mean())) if len(t) else 0.0

    out = {}
    for informative in (2, 15):
        X, y = make_classification(n_samples=40000, n_features=50, n_informative=informative, random_state=42)
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
        nodes = []

        def grow(idx, depth):
            k = len(nodes)
            node = {"n": len(idx), "ones": int(y_train[idx].sum())}
            nodes.append(node)
            cut = best(X_train[idx], y_train[idx]) if depth < 7 else None
            if cut:
                go = X_train[idx, cut[0]] <= cut[1]
                node["f"] = int(cut[0])
                node["l"] = grow(idx[go], depth + 1)
                node["r"] = grow(idx[~go], depth + 1)
            return k

        grow(np.arange(len(y_train)), 0)
        ans = {}
        for L in (2, 4, 6, 8):
            for name, m in {
                "leaf": LGBMClassifier(n_estimators=1, num_leaves=L, verbose=-1, random_state=42),
                "level": XGBClassifier(n_estimators=1, max_leaves=L, max_depth=0, grow_policy="depthwise", random_state=42),
            }.items():
                m.fit(X_train, y_train)
                leaf = m.predict(X_train, pred_leaf=True) if name == "leaf" else m.apply(X_train)
                leaf = np.asarray(leaf).reshape(-1)
                ans[f"{name}{L}"] = round(sum(left_over(y_train[leaf == v]) for v in np.unique(leaf)), 1)
        # 整個模型種完 300 棵，兩種長法差多少
        for name, m in {
            "lgbm300": LGBMClassifier(n_estimators=300, max_depth=6, verbose=-1, random_state=42, n_jobs=2),
            "xgb300": XGBClassifier(n_estimators=300, max_depth=6, eval_metric="logloss", random_state=42, n_jobs=2),
        }.items():
            ans[name] = round(float(m.fit(X_train, y_train).score(X_test, y_test)), 4)
        print(informative, len(nodes), ans)
        # 一個節點四個數字：幾列、幾個 1、左、右（-1 是切不下去了）
        out[str(informative)] = {"nodes": [[d["n"], d["ones"], d.get("l", -1), d.get("r", -1)] for d in nodes], "answers": ans}
    save("leafwise", out)


def terrain():
    """05：先把整張地形量好，九棵樹種在哪裡就查哪裡。"""
    from scipy.stats import loguniform, uniform
    from sklearn.metrics import log_loss
    from sklearn.model_selection import ParameterSampler
    from xgboost import XGBClassifier

    X, y = load_breast_cancer(return_X_y=True)
    folds = list(StratifiedKFold(5).split(X, y))
    rates = np.logspace(-3, 0, 25)
    subs = np.linspace(0.6, 1.0, 9)

    def score(lr, sub):
        out = []
        for tr, te in folds:
            m = XGBClassifier(eval_metric="logloss", random_state=42, n_jobs=2, learning_rate=lr, subsample=sub)
            out.append(-log_loss(y[te], m.fit(X[tr], y[tr]).predict_proba(X[te])[:, 1]))
        return round(float(np.mean(out)), 4)

    grid = [[score(lr, s) for lr in rates] for s in subs]
    lists = {"learning_rate": [0.001, 0.03, 1.0], "subsample": [0.6, 0.8, 1.0]}
    spread = {"learning_rate": loguniform(0.001, 1), "subsample": uniform(0.6, 0.4)}
    picks = {}
    for name, dist in {
        "both": spread,
        "rate": {**lists, "learning_rate": spread["learning_rate"]},
        "sub": {**lists, "subsample": spread["subsample"]},
        "grid": lists,
    }.items():
        picks[name] = [
            [[round(float(p["learning_rate"]), 5), round(float(p["subsample"]), 4)] for p in ParameterSampler(dist, 9, random_state=seed)]
            for seed in (range(43) if name != "grid" else [42])
        ]
    # 抽查：格子中間用內插的，跟真的跑一次差多少
    check = [[lr, s, score(lr, s)] for lr, s in picks["both"][42]]
    save("terrain", {"rates": np.round(rates, 5).tolist(), "subs": np.round(subs, 3).tolist(), "score": grid, "picks": picks, "check": check})


def kaggle():
    """08：二十組參數的 CV 分數，和每一組去考測試集的分數。"""
    from scipy.stats import randint, rankdata, uniform
    from sklearn.model_selection import RandomizedSearchCV
    from xgboost import XGBClassifier

    X, y = make_classification(n_samples=8000, n_features=30, n_informative=12, n_redundant=6, weights=[0.7, 0.3], random_state=7)
    X_tmp, X_test, y_tmp, y_test = train_test_split(X, y, test_size=0.2, random_state=7, stratify=y)
    X_train, X_val, y_train, y_val = train_test_split(X_tmp, y_tmp, test_size=0.2, random_state=7, stratify=y_tmp)
    param_dist = {
        "n_estimators": randint(200, 500),
        "max_depth": randint(3, 7),
        "learning_rate": uniform(0.02, 0.2),
        "subsample": uniform(0.7, 0.3),
        "colsample_bytree": uniform(0.7, 0.3),
    }
    search = RandomizedSearchCV(
        XGBClassifier(eval_metric="logloss", random_state=7, n_jobs=1),
        param_dist, n_iter=20, cv=4, scoring="roc_auc", random_state=7, n_jobs=2,
    )
    search.fit(X_train, y_train)
    r = search.cv_results_
    proba = []
    trees = []
    for p in r["params"]:
        # notebook 第 3 步：最佳參數 ＋ early stopping 重訓。這裡二十組都照做一遍
        m = XGBClassifier(**p, eval_metric="logloss", early_stopping_rounds=30, random_state=7, n_jobs=2)
        m.fit(X_train, y_train, eval_set=[(X_val, y_val)], verbose=False)
        proba.append(m.predict_proba(X_test)[:, 1])
        trees.append(int(m.best_iteration))
    proba = np.array(proba)

    def auc(p, t):
        one = t == 1
        a = one.sum()
        return (rankdata(p)[one].sum() - a * (a + 1) / 2) / (a * (len(t) - a))

    rng = np.random.default_rng(0)
    exams = [[auc(p, y_test) for p in proba]]
    for _ in range(200):
        i = rng.integers(0, len(y_test), len(y_test))
        exams.append([auc(p[i], y_test[i]) for p in proba])
    print("CV 最佳", round(search.best_score_, 4), "最佳樹數", trees[search.best_index_], "測試 AUC", round(exams[0][search.best_index_], 4))
    save("kaggle", {
        "params": [{k: round(float(v), 3) for k, v in p.items()} for p in r["params"]],
        "cv": np.round(r["mean_test_score"], 5).tolist(),
        "folds": np.round([r[f"split{k}_test_score"] for k in range(4)], 5).T.tolist(),
        "trees": trees,
        "exams": np.round(np.array(exams) * 1e5).astype(int).tolist(),
    })


if __name__ == "__main__":
    for name in sys.argv[1:] or ["cancer", "forest", "curve", "leafwise", "terrain", "kaggle"]:
        globals()[name]()
