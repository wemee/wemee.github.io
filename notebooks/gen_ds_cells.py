"""把 ds 八堂課互動格要用的真實資料與答案算好，存成 TypeScript。

用法（要 pandas、seaborn、scikit-learn、scipy）：
    python notebooks/gen_ds_cells.py

產出：
- src/lib/lab/titanic.data.ts          seaborn 內建的 titanic，891 列，只留互動格用得到的欄位
- src/lib/lab/titanic.forest.ts        31 種欄位組合，隨機森林五折交叉驗證時對每個人的預測
- src/lib/lab/titanic.answers.json     測試用的標準答案（pandas / scipy / sklearn 算的）
"""

import base64
import json
from itertools import combinations
from pathlib import Path

import numpy as np
import pandas as pd
import seaborn as sns
import sklearn
from scipy import stats
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score
from sklearn.model_selection import cross_val_predict, train_test_split

OUT = Path(__file__).resolve().parent.parent / "src/lib/lab"
FEATS = ["pclass", "sex", "age", "fare", "family_size"]
GENERATED = "/** 由 notebooks/gen_ds_cells.py 產生，不要手改。"

raw = sns.load_dataset("titanic")


def rows() -> str:
    """一個人一段：生死、艙等、性別、手足配偶、父母子女、上船的港、年齡（? 是不詳），票價。"""
    out = []
    for r in raw.itertuples():
        age = "?" if pd.isna(r.age) else f"{r.age:g}"
        port = "-" if pd.isna(r.embarked) else r.embarked
        out.append(f"{r.survived}{r.pclass}{r.sex[0]}{r.sibsp}{r.parch}{port}{age},{r.fare:.10g}")
    return ";".join(out)


def tidy() -> pd.DataFrame:
    """第 07、08 課的清理與特徵。"""
    d = raw.copy()
    d["age"] = d["age"].fillna(d["age"].median())
    d["sex"] = d["sex"].map({"male": 0, "female": 1}).astype(int)
    d["family_size"] = d["sibsp"] + d["parch"] + 1
    return d


def forest(d: pd.DataFrame) -> dict[str, str]:
    """欄位組合（一欄一位元，順序同 FEATS）→ 891 個預測，壓成 base64。"""
    out = {}
    for k in range(1, 6):
        for cols in combinations(range(5), k):
            use = [FEATS[i] for i in cols]
            model = RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=2)
            pred = cross_val_predict(model, d[use], d["survived"], cv=5)
            key = "".join("1" if i in cols else "0" for i in range(5))
            out[key] = base64.b64encode(np.packbits(pred.astype(np.uint8)).tobytes()).decode()
            print(f"  {accuracy_score(d['survived'], pred):.4f}  {', '.join(use)}", flush=True)
    return out


def corr_with_survived(col: pd.Series) -> float:
    return round(float(col.astype(float).corr(raw["survived"].astype(float))), 6)


def answers(d: pd.DataFrame) -> dict:
    clean = raw.drop(columns=["deck"]).copy()
    unfilled = int(clean.duplicated().sum())
    clean["age"] = clean["age"].fillna(clean["age"].median())
    clean["embarked"] = clean["embarked"].fillna(clean["embarked"].mode()[0])
    clean["embark_town"] = clean["embark_town"].fillna(clean["embark_town"].mode()[0])
    kept = clean.drop_duplicates()

    def pivot(index: str, columns: str | None) -> dict:
        keys = [index, columns] if columns else [index]
        g = raw.groupby(keys, observed=True)["survived"].agg(["mean", "size"])
        return {"|".join(map(str, k if isinstance(k, tuple) else (k,))): [round(float(v["mean"]), 6), int(v["size"])] for k, v in g.iterrows()}

    def chi2(df: pd.DataFrame) -> list[float]:
        c, p, dof, _ = stats.chi2_contingency(pd.crosstab(df["sex"], df["survived"]))
        return [float(c), float(p), int(dof)]

    X_train, X_test, y_train, y_test = train_test_split(
        d[FEATS], d["survived"], test_size=0.2, random_state=42, stratify=d["survived"]
    )
    model = LogisticRegression(max_iter=1000).fit(X_train, y_train)
    asked = [[3, 0, 28, 7.9, 1], [3, 1, 28, 7.9, 1], [1, 1, 38, 71.2833, 2], [1, 0, 28, 80, 1], [2, 0, 4, 26, 3]]

    fam = raw["sibsp"] + raw["parch"] + 1
    sib = raw["sibsp"] + 1
    return {
        "duplicates": {
            "filled": int(clean.duplicated().sum()),
            "unfilled": unfilled,
            "kept": len(kept),
            "rate": float(kept["survived"].mean()),
        },
        "pivot": {f"{i}|{c or ''}": pivot(i, c) for i in ("sex", "who", "embark_town") for c in (None, "class")},
        "corr": {
            "family_size": corr_with_survived(fam),
            "sibsp+1": corr_with_survived(sib),
            "family 1-1": corr_with_survived(fam.between(1, 1)),
            "family 2-4": corr_with_survived(fam.between(2, 4)),
            "sibsp 2-3": corr_with_survived(sib.between(2, 3)),
        },
        "chi2": {f"{n}/{s}": chi2(raw.sample(n, random_state=s)) for n in (10, 20, 40, 80, 320, 891) for s in (0, 1, 7)},
        "sample": {f"{n}/{s}": raw.sample(n, random_state=s).index[:10].tolist() for n in (10, 20) for s in (0, 1, 7)},
        "logistic": {
            "coef": [float(v) for v in model.coef_[0]],
            "intercept": float(model.intercept_[0]),
            "train_mean": [float(v) for v in X_train.mean()],
            "test_accuracy": float(accuracy_score(y_test, model.predict(X_test))),
            "asked": asked,
            "proba": [float(v) for v in model.predict_proba(pd.DataFrame(asked, columns=FEATS))[:, 1]],
        },
    }


if __name__ == "__main__":
    (OUT / "titanic.data.ts").write_text(
        f"{GENERATED}\n * seaborn 內建的 titanic，891 列。格式見 titanic.ts 的 PEOPLE。 */\nexport const ROWS =\n  '{rows()}';\n", "utf8"
    )
    d = tidy()
    (OUT / "titanic.answers.json").write_text(json.dumps(answers(d), indent=1, ensure_ascii=False) + "\n", "utf8")
    packed = "\n".join(f"  '{k}': '{v}'," for k, v in forest(d).items())
    (OUT / "titanic.forest.ts").write_text(
        f"{GENERATED}\n"
        " * 隨機森林（n_estimators=200, random_state=42）在 31 種欄位組合下，cross_val_predict(cv=5) 對 891 個人的預測。\n"
        f" * 鍵是 {', '.join(FEATS)} 各用了沒有；值是每人一位元。scikit-learn {sklearn.__version__}。 */\n"
        f"export const FOREST: Record<string, string> = {{\n{packed}\n}};\n",
        "utf8",
    )
    print("完成。")
