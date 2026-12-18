"""
Экспериментальное сравнение моделей рекомендаций на наборе данных RetailRocket.

Запуск:  python experiment.py путь/к/events.csv  [--out results.json]

Протокол:
  * веса событий: view = 1, addtocart = 3, transaction = 5;
  * временное разбиение: последние 7 суток — тест, всё раньше — обучение;
  * оцениваются пользователи, у которых есть события и в обучении, и в тесте;
  * релевантными в тесте считаются товары, с которыми пользователь
    взаимодействовал в тестовом периоде и которых не было в его истории;
  * метрики считаются для k = 10: Precision@k, Recall@k, NDCG@k, MAP@k, HitRate@k,
    а также покрытие каталога (Coverage) и средняя популярность рекомендаций.
"""
import argparse
import json
import os
import time

import numpy as np
import pandas as pd
import scipy.sparse as sp
from implicit.als import AlternatingLeastSquares
from implicit.bpr import BayesianPersonalizedRanking
from implicit.nearest_neighbours import CosineRecommender, bm25_weight

WEIGHTS = {"view": 1.0, "addtocart": 3.0, "transaction": 5.0}
K = 10
TEST_DAYS = 7
SEED = 42


def load(path):
    df = pd.read_csv(path, usecols=["timestamp", "visitorid", "event", "itemid"])
    df["ts"] = pd.to_datetime(df["timestamp"], unit="ms")
    df["w"] = df["event"].map(WEIGHTS).astype("float32")
    return df


def clean(df):
    """Удаление дубликатов и аномально активных посетителей (возможных ботов)."""
    before = len(df)
    df = df.drop_duplicates(["timestamp", "visitorid", "event", "itemid"])
    dups = before - len(df)
    cnt = df.groupby("visitorid").size()
    limit = cnt.quantile(0.999)
    bots = cnt[cnt > limit].index
    df = df[~df["visitorid"].isin(bots)]
    return df, {"duplicates_removed": int(dups), "bot_threshold": float(limit),
                "bots_removed": int(len(bots)), "events_after_cleaning": int(len(df))}


def describe(df):
    return {
        "events": int(len(df)),
        "visitors": int(df["visitorid"].nunique()),
        "items": int(df["itemid"].nunique()),
        "by_type": {k: int(v) for k, v in df["event"].value_counts().items()},
        "period": [str(df["ts"].min().date()), str(df["ts"].max().date())],
        "events_per_visitor_median": float(df.groupby("visitorid").size().median()),
        "share_visitors_single_event": float((df.groupby("visitorid").size() == 1).mean()),
        "density": float(len(df.drop_duplicates(["visitorid", "itemid"]))
                         / (df["visitorid"].nunique() * df["itemid"].nunique())),
    }


def split(df):
    border = df["ts"].max() - pd.Timedelta(days=TEST_DAYS)
    train, test = df[df["ts"] <= border], df[df["ts"] > border]
    return train, test, str(border)


def build_matrix(train):
    g = train.groupby(["visitorid", "itemid"], as_index=False)["w"].sum()
    users = pd.Index(g["visitorid"].unique())
    items = pd.Index(g["itemid"].unique())
    m = sp.csr_matrix(
        (g["w"].values, (users.get_indexer(g["visitorid"]), items.get_indexer(g["itemid"]))),
        shape=(len(users), len(items)), dtype=np.float32)
    return m, users, items


def ground_truth(train, test, users, items):
    test = test[test["visitorid"].isin(users) & test["itemid"].isin(items)]
    seen = train.groupby("visitorid")["itemid"].agg(set)
    gt = {}
    for u, its in test.groupby("visitorid")["itemid"]:
        rel = set(its) - seen.get(u, set())
        if rel:
            gt[users.get_loc(u)] = {items.get_loc(i) for i in rel}
    return gt


def metrics(recs, gt, n_items, pop):
    p = r = nd = ap = hit = 0.0
    shown = set()
    pop_sum = 0.0
    idcg = np.cumsum(1 / np.log2(np.arange(2, K + 2)))
    for u, rel in gt.items():
        rec = list(recs[u])[:K]
        shown.update(rec)
        pop_sum += float(np.mean(pop[rec])) if rec else 0.0
        hits = [1 if i in rel else 0 for i in rec]
        h = sum(hits)
        p += h / K
        r += h / len(rel)
        hit += 1 if h else 0
        nd += sum(x / np.log2(j + 2) for j, x in enumerate(hits)) / idcg[min(len(rel), K) - 1]
        s = c = 0.0
        for j, x in enumerate(hits):
            if x:
                c += 1
                s += c / (j + 1)
        ap += s / min(len(rel), K)
    n = len(gt)
    return {"Precision@10": p / n, "Recall@10": r / n, "NDCG@10": nd / n,
            "MAP@10": ap / n, "HitRate@10": hit / n,
            "Coverage": len(shown) / n_items, "MeanPopularity": pop_sum / n}


def run(path):
    t0 = time.time()
    df = load(path)
    info = describe(df)
    df, cleaning = clean(df)
    info["cleaning"] = cleaning
    train, test, border = split(df)
    m, users, items = build_matrix(train)
    gt = ground_truth(train, test, users, items)
    eval_users = np.array(sorted(gt))
    pop = np.asarray((m > 0).sum(axis=0)).ravel().astype(float)
    pop_norm = pop / pop.max()
    info.update({"train_events": int(len(train)), "test_events": int(len(test)),
                 "split_border": border, "matrix_shape": list(m.shape),
                 "eval_users": int(len(eval_users))})

    results, timing = {}, {}
    seen = m[eval_users]

    # 1. Популярное (с исключением уже просмотренного)
    t = time.time()
    order = np.argsort(-pop)
    recs = {}
    for u in eval_users:
        s = set(m[u].indices)
        recs[u] = [i for i in order[:K + len(s)] if i not in s][:K]
    results["Popular"] = metrics(recs, gt, m.shape[1], pop_norm)
    timing["Popular"] = time.time() - t

    def score_model(name, model, matrix):
        t = time.time()
        model.fit(matrix, show_progress=False)
        ids, _ = model.recommend(eval_users, seen, N=K, filter_already_liked_items=True)
        rec = {u: ids[j] for j, u in enumerate(eval_users)}
        results[name] = metrics(rec, gt, m.shape[1], pop_norm)
        timing[name] = time.time() - t
        return model

    # 2. Item-kNN (косинусная близость товаров)
    score_model("ItemKNN", CosineRecommender(K=50), m)

    # 3. iALS (Hu, Koren, Volinsky) на BM25-взвешенной матрице
    weighted = sp.csr_matrix(bm25_weight(m, K1=100, B=0.8), dtype=np.float32)
    als = score_model("iALS", AlternatingLeastSquares(
        factors=64, regularization=0.05, iterations=20, alpha=1.0, random_state=SEED), weighted)

    # 4. BPR (Rendle et al.)
    score_model("BPR", BayesianPersonalizedRanking(
        factors=64, learning_rate=0.01, regularization=0.01, iterations=100,
        random_state=SEED), (m > 0).astype(np.float32).tocsr())

    # 5. Гибрид: смесь нормированных скоров ItemKNN и iALS + популярность
    #    для пользователей с короткой историей (холодный старт)
    t = time.time()
    knn = CosineRecommender(K=50)
    knn.fit(m, show_progress=False)
    recs = {}
    for u in eval_users:
        hist = m[u]
        ids_a, sc_a = als.recommend(u, weighted[u], N=100, filter_already_liked_items=True)
        ids_k, sc_k = knn.recommend(u, hist, N=100, filter_already_liked_items=True)
        score = {}
        for ids, sc, w in ((ids_a, sc_a, 0.5), (ids_k, sc_k, 0.5)):
            if len(sc) and sc.max() > 0:
                for i, s in zip(ids, sc / sc.max()):
                    score[i] = score.get(i, 0.0) + w * s
        if hist.nnz <= 1:  # холодный пользователь: подмешиваем популярность
            for i in order[:100]:
                score[i] = score.get(i, 0.0) + 0.3 * pop_norm[i]
            for i in hist.indices:
                score.pop(i, None)
        recs[u] = [i for i, _ in sorted(score.items(), key=lambda x: -x[1])[:K]]
    results["Hybrid"] = metrics(recs, gt, m.shape[1], pop_norm)
    timing["Hybrid"] = time.time() - t

    info["seconds_total"] = time.time() - t0
    return {"data": info, "results": results, "fit_predict_seconds": timing}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("events")
    ap.add_argument("--out", default="results/results.json")
    a = ap.parse_args()
    res = run(a.events)
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=2, default=float)
    print(json.dumps(res, ensure_ascii=False, indent=2, default=float))
