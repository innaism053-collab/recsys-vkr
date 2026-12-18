"""
Обучение моделей и выгрузка рекомендаций в PostgreSQL (Neon).

Режимы:
  python train_and_export.py --csv events.csv [--props item_properties.csv ...] [--metrics results.json]
      первичная загрузка из набора RetailRocket;
  python train_and_export.py
      ежедневное переобучение по таблице events (запуск из GitHub Actions).
Строка подключения берётся из переменной окружения DATABASE_URL.
"""
import argparse
import json
import os
import time

import numpy as np
import pandas as pd
import psycopg
import scipy.sparse as sp
from implicit.als import AlternatingLeastSquares
from implicit.nearest_neighbours import CosineRecommender, bm25_weight

WEIGHTS = {"view": 1.0, "addtocart": 3.0, "transaction": 5.0}
N = 20                 # длина хранимого списка
MIN_USER_EVENTS = 2    # персональные списки храним для посетителей с историей
MIN_ITEM_USERS = 2     # похожие товары считаем для товаров с несколькими посетителями
HISTORY_DAYS = 120
SEED = 42


def load_events(args, con):
    if args.csv:
        df = pd.read_csv(args.csv, usecols=["timestamp", "visitorid", "event", "itemid"])
        df = df.rename(columns={"visitorid": "visitor_id", "itemid": "item_id", "event": "event_type"})
        df = df.drop_duplicates()
        cnt = df.groupby("visitor_id").size()
        df = df[~df["visitor_id"].isin(cnt[cnt > cnt.quantile(0.999)].index)]   # боты
        return df[["visitor_id", "item_id", "event_type"]]
    return pd.read_sql(
        "SELECT visitor_id, item_id, event_type FROM events "
        f"WHERE created_at > now() - interval '{HISTORY_DAYS} days'", con)


def load_categories(paths):
    """Последнее известное значение categoryid и available для каждого товара."""
    if not paths:
        return pd.DataFrame(columns=["item_id", "category_id", "available"])
    parts = []
    for p in paths:
        for ch in pd.read_csv(p, chunksize=2_000_000):
            parts.append(ch[ch["property"].isin(["categoryid", "available"])])
    pr = pd.concat(parts).sort_values("timestamp").drop_duplicates(["itemid", "property"], keep="last")
    pr = pr.pivot(index="itemid", columns="property", values="value").reset_index()
    pr = pr.rename(columns={"itemid": "item_id", "categoryid": "category_id"})
    pr["category_id"] = pd.to_numeric(pr.get("category_id"), errors="coerce")
    pr["available"] = pr.get("available", "1").fillna("1").astype(str) != "0"
    return pr[["item_id", "category_id", "available"]]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv")
    ap.add_argument("--props", nargs="*")
    ap.add_argument("--metrics", help="results.json из experiment.py")
    ap.add_argument("--model", default="hybrid", choices=["hybrid", "als", "knn"])
    args = ap.parse_args()
    version = time.strftime("%Y%m%d%H%M")
    t0 = time.time()

    with psycopg.connect(os.environ["DATABASE_URL"]) as con:
        ev = load_events(args, con)
        ev["w"] = ev["event_type"].map(WEIGHTS).astype("float32")
        g = ev.groupby(["visitor_id", "item_id"], as_index=False)["w"].sum()
        users, items = pd.Index(g.visitor_id.unique()), pd.Index(g.item_id.unique())
        m = sp.csr_matrix((g.w.values, (users.get_indexer(g.visitor_id), items.get_indexer(g.item_id))),
                          shape=(len(users), len(items)), dtype=np.float32)
        print(f"матрица {m.shape}, {m.nnz} ненулевых")

        # каталог
        cur = con.cursor()
        if args.csv:
            cat = load_categories(args.props)
            catalog = pd.DataFrame({"item_id": items}).merge(cat, on="item_id", how="left")
            catalog["available"] = catalog["available"].fillna(True).astype(bool)
            cur.execute("TRUNCATE items")
            with cur.copy("COPY items (item_id, title, category_id, available) FROM STDIN") as cp:
                for r in catalog.itertuples(index=False):
                    cid = None if pd.isna(r.category_id) else int(r.category_id)
                    cp.write_row((int(r.item_id), f"Товар № {int(r.item_id)}", cid, bool(r.available)))
        avail_df = pd.read_sql("SELECT item_id, category_id FROM items WHERE available", con)
        avail = np.isin(items.values, avail_df.item_id.values)

        # модели
        weighted = sp.csr_matrix(bm25_weight(m, K1=100, B=0.8), dtype=np.float32)
        als = AlternatingLeastSquares(factors=64, regularization=0.05, iterations=20, alpha=1.0, random_state=SEED)
        als.fit(weighted, show_progress=False)
        knn = CosineRecommender(K=50)
        knn.fit(m, show_progress=False)
        print(f"обучение: {time.time() - t0:.0f} с")

        # популярное: всего и по категориям
        pop = np.asarray((m > 0).sum(axis=0)).ravel()
        pop_s = pd.Series(pop, index=items)[avail]
        rows = [(0, [int(i) for i in pop_s.nlargest(N).index])]
        cats = avail_df.dropna().set_index("item_id")["category_id"]
        bycat = pd.DataFrame({"p": pop_s}).join(cats, how="inner")
        for c, grp in bycat.groupby("category_id"):
            rows.append((int(c), [int(i) for i in grp["p"].nlargest(N).index]))

        # персональные рекомендации
        active_users = np.where(np.diff(m.indptr) >= MIN_USER_EVENTS)[0]
        ok = avail.copy()
        user_rows = []
        B = 5000
        for s in range(0, len(active_users), B):
            uu = active_users[s:s + B]
            ia, sa = als.recommend(uu, weighted[uu], N=100, filter_already_liked_items=True)
            ik, sk = knn.recommend(uu, m[uu], N=100, filter_already_liked_items=True)
            for j, u in enumerate(uu):
                score = {}
                parts = {"als": [(ia[j], sa[j])], "knn": [(ik[j], sk[j])],
                         "hybrid": [(ia[j], sa[j]), (ik[j], sk[j])]}[args.model]
                for ids, sc in parts:
                    good = ids >= 0
                    ids, sc = ids[good], sc[good]
                    if len(sc) and sc.max() > 0:
                        for i, v in zip(ids, sc / sc.max()):
                            if ok[i]:
                                score[i] = score.get(i, 0.0) + v
                top = [int(items[i]) for i, _ in sorted(score.items(), key=lambda x: -x[1])[:N]]
                if top:
                    user_rows.append((int(users[u]), top, version))

        # похожие товары
        hot = np.where(np.asarray((m > 0).sum(axis=0)).ravel() >= MIN_ITEM_USERS)[0]
        sim_rows = []
        for s in range(0, len(hot), B):
            ii = hot[s:s + B]
            ids, _ = knn.similar_items(ii, N=N + 1)
            for j, i in enumerate(ii):
                lst = [int(items[x]) for x in ids[j] if x >= 0 and x != i and ok[x]][:N]
                if lst:
                    sim_rows.append((int(items[i]), lst, version))
        print(f"персональных списков: {len(user_rows)}, списков похожих: {len(sim_rows)}")

        # запись
        if args.metrics:
            metrics = json.load(open(args.metrics, encoding="utf-8"))
        else:  # ежедневный запуск: сохраняем метрики последней оценки
            cur.execute("SELECT metrics FROM model_runs WHERE active")
            prev = cur.fetchone()
            metrics = prev[0] if prev else {}
        params = {"model": args.model, "als": {"factors": 64, "reg": 0.05, "iters": 20, "bm25": [100, 0.8]},
                  "knn": {"K": 50}, "N": N, "min_user_events": MIN_USER_EVENTS}
        cur.execute("INSERT INTO model_runs (version, params, metrics, active) VALUES (%s, %s, %s, false)",
                    (version, json.dumps(params), json.dumps(metrics, default=float)))
        with cur.copy("COPY popular (category_id, item_ids, model_version) FROM STDIN") as cp:
            for c, lst in rows:
                cp.write_row((c, lst, version))
        with cur.copy("COPY user_recs (visitor_id, item_ids, model_version) FROM STDIN") as cp:
            for r in user_rows:
                cp.write_row(r)
        with cur.copy("COPY item_similar (item_id, similar_ids, model_version) FROM STDIN") as cp:
            for r in sim_rows:
                cp.write_row(r)
        # атомарное переключение версии и удаление старых
        cur.execute("UPDATE model_runs SET active = (version = %s)", (version,))
        for t in ("user_recs", "item_similar", "popular"):
            cur.execute(f"DELETE FROM {t} WHERE model_version <> %s", (version,))
        con.commit()
    print(f"готово, версия {version}, {time.time() - t0:.0f} с")


if __name__ == "__main__":
    main()
