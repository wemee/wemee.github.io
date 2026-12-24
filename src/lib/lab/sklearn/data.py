# /// script
# dependencies = ["scikit-learn"]
# ///
"""八堂 scikit-learn 互動格要的資料（data.json）與標準答案（answers.json，只有測試會讀）。
    uv run src/lib/lab/sklearn/data.py
切分、種子都跟 notebook 一樣，所以網頁上的準確率和 notebook 印出來的對得起來。
"""
import json
from pathlib import Path

import numpy as np
import sklearn
from sklearn.cluster import KMeans
from sklearn.datasets import load_breast_cancer, load_iris, load_wine
from sklearn.decomposition import PCA
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import accuracy_score, recall_score, roc_auc_score
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

HERE = Path(__file__).parent
iris, wine, cancer = load_iris(), load_wine(), load_breast_cancer()
data, answers = {}, {"sklearn": sklearn.__version__}


def split(y):
    a, b = train_test_split(np.arange(len(y)), test_size=0.25, random_state=42, stratify=y)
    return a.tolist(), b.tolist()


def grid(model, xs, ys):
    """在格點上問一次，答案串成一條字串"""
    xx, yy = np.meshgrid(np.linspace(*xs, 40), np.linspace(*ys, 40))
    return {"x": xs, "y": ys, "z": "".join(map(str, model.predict(np.c_[xx.ravel(), yy.ravel()])))}


def cuts(model, X):
    """樹的每一刀，照「先左後右」的順序；葉子是 0。同樣好的刀 sklearn 會擲骰子，所以直接抄它的"""
    out = []
    for f, at in zip(model.tree_.feature, model.tree_.threshold):
        if f < 0:
            out.append(0)
            continue
        # sklearn 用 float32 比大小，有的資料剛好壓在刀上。挪一點點，讓每一筆都落在原來那一邊
        side = X[:, f].astype(np.float32) <= at
        near = round(float(at), 4)
        out.append([int(f), next(c for c in (near, round(near + 0.0005, 4), round(near - 0.0005, 4)) if ((X[:, f] <= c) == side).all())])
    return out


# ---- iris：01、02、06 ----
tr, te = split(iris.target)
pca = PCA(n_components=2).fit(StandardScaler().fit_transform(iris.data))
X_2d = pca.transform(StandardScaler().fit_transform(iris.data)).round(4)
data["iris"] = {
    "mm": (iris.data * 10).round().astype(int).ravel().tolist(),  # 花萼長寬、花瓣長寬，公釐
    "train": tr,
    "test": te,
    "pca": X_2d.ravel().tolist(),
}
petal, sepal, y = iris.data[:, 2:4], iris.data[:, 0:2], iris.target
answers["worldview"] = {
    name: {"score": m.fit(petal[tr], y[tr]).score(petal[te], y[te]), **grid(m, (0.53, 7.37), (0.03, 2.71))}
    for name, m in {
        "knn": KNeighborsClassifier(),
        "logreg": LogisticRegression(max_iter=1000, tol=1e-8),
        "tree": DecisionTreeClassifier(random_state=42),
        "svc": SVC(tol=1e-6),
    }.items()
}
data["iris"]["tree"] = cuts(DecisionTreeClassifier(random_state=42).fit(petal[tr], y[tr]), petal)
y_wrong = y[tr].copy()
y_wrong[84] = 0
answers["neighbors"] = [
    {"k": k, "score": KNeighborsClassifier(k).fit(sepal[tr], y[tr]).score(sepal[te], y[te]), **grid(KNeighborsClassifier(k).fit(sepal[tr], y_wrong), (4.03, 8.17), (1.83, 4.61))}
    for k in (1, 3, 5, 9, 15, 31, 50)
]
starts = [[48, 49, 47], [13, 12, 133], [9, 41, 48], [8, 1, 10], [100, 60, 20]]
answers["kmeans"] = [
    {"start": s, "steps": m, "inertia": KMeans(3, init=X_2d[s], n_init=1, max_iter=m, tol=0).fit(X_2d).inertia_}
    for s in starts
    for m in (1, 2, 5, 300)
]
answers["kmeans10"] = KMeans(n_clusters=3, random_state=42, n_init=10).fit(X_2d).inertia_

# ---- 多項式：03，亂數抽的順序跟 notebook 一樣 ----
rng = np.random.default_rng(42)
X = np.linspace(0, 10, 80).reshape(-1, 1)
rng.normal(0, 3, 80)
y_curve = (0.5 * X.ravel() ** 2 - 3 * X.ravel() + 5 + rng.normal(0, 4, 80)).round(4)
few, rest = train_test_split(np.arange(80), train_size=10, random_state=57)
data["curve"] = {"y": y_curve.tolist(), "train": sorted(few.tolist())}
answers["poly"] = []
for d in range(1, 10):
    m = make_pipeline(StandardScaler(), PolynomialFeatures(d), LinearRegression()).fit(X[few], y_curve[few])
    answers["poly"].append([m.score(X[few], y_curve[few]), m.score(X[rest], y_curve[rest])])

# ---- wine：04、07 ----
tr, te = split(wine.target)
y = wine.target
data["wine"] = {
    "y": "".join(map(str, y)),
    "alcohol": wine.data[:, 0].tolist(),
    "phenols": wine.data[:, 5].tolist(),
    "proline": wine.data[:, 12].astype(int).tolist(),
    "train": tr,
    "test": te,
}
two = wine.data[:, [0, 12]]
raw = KNeighborsClassifier().fit(two[tr], y[tr])
pipe = make_pipeline(StandardScaler(), KNeighborsClassifier()).fit(two[tr], y[tr])
scaled = pipe[0].transform(two)
answers["scale"] = {
    "raw": raw.score(two[te], y[te]),
    "scaled": pipe.score(two[te], y[te]),
    "raw_near": [sorted(r) for r in raw.kneighbors(two[te], return_distance=False).tolist()],
    "scaled_near": [sorted(r) for r in pipe[1].kneighbors(scaled[te], return_distance=False).tolist()],
}
two = wine.data[:, [0, 5]]
answers["trees"] = []
data["wine"]["trees"] = []
for d in range(1, 9):
    m = DecisionTreeClassifier(max_depth=d, random_state=42).fit(two[tr], y[tr])
    t = m.tree_
    data["wine"]["trees"].append(cuts(m, two))
    answers["trees"].append({"train": m.score(two[tr], y[tr]), "test": m.score(two[te], y[te]), "leaves": int(m.get_n_leaves()), "first": [int(t.feature[0]), float(t.threshold[0])], **grid(m, (11.03, 14.83), (0.98, 3.88))})

# ---- 100 個人：05 ----
# 惡性只有 5%：訓練用 13 惡性＋262 良性，考試用 5＋95。只給它看兩個很弱的特徵
rng = np.random.default_rng(0)
sick = rng.permutation(np.flatnonzero(cancer.target == 0))
fine = rng.permutation(np.flatnonzero(cancer.target == 1))
exam, study = np.r_[sick[:5], fine[:95]], np.r_[sick[5:18], fine[95:]]
weak = cancer.data[:, [1, 8]]  # mean texture、mean symmetry
target = (cancer.target == 0).astype(int)
m = make_pipeline(StandardScaler(), LogisticRegression()).fit(weak[study], target[study])
p = m.predict_proba(weak[exam])[:, 1].round(4)
data["exam"] = {"p": p.tolist(), "sick": 5}
truth = target[exam]
answers["threshold"] = {
    "auc": roc_auc_score(truth, p),
    "at": [[t, accuracy_score(truth, p >= t), recall_score(truth, p >= t), int(((p >= t) & (truth == 0)).sum())] for t in (0.5, 0.25, 0.2, 0.1, 0.07, 0.05, 0.04, 0.02, 0.01)],
}

# ---- 丟銅板：08，拿一小份亂數對 5 折交叉驗證 ----
rng = np.random.default_rng(8)
X, y = rng.normal(size=(50, 2)).round(3), rng.integers(0, 2, 50)
answers["coin"] = {"X": X.tolist(), "y": y.tolist(), "cv": {k: cross_val_score(KNeighborsClassifier(k), X, y, cv=5).mean() for k in (1, 3, 5, 7)}}

(HERE / "data.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")
(HERE / "answers.json").write_text(json.dumps(answers, separators=(",", ":")) + "\n")
print({k: len(json.dumps(v)) for k, v in data.items()}, len(json.dumps(answers)))
print(answers["poly"], answers["threshold"], answers["kmeans"], answers["kmeans10"], [(t["train"], t["test"], t["leaves"], t["first"]) for t in answers["trees"]], sep="\n")
print({k: v["score"] for k, v in answers["worldview"].items()}, [(a["k"], a["score"]) for a in answers["neighbors"]], answers["scale"]["raw"], answers["scale"]["scaled"], pca.explained_variance_ratio_)
