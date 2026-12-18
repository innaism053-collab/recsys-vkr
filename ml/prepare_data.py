"""Готовит компактные файлы данных из архива RetailRocket:
data/events.csv.gz и data/item_props.csv.gz (последние categoryid и available по товару)."""
import sys, zipfile
import pandas as pd

zf = zipfile.ZipFile(sys.argv[1])
with zf.open("events.csv") as f:
    ev = pd.read_csv(f)
ev.to_csv("data/events.csv.gz", index=False, compression="gzip")
parts = []
for name in ("item_properties_part1.csv", "item_properties_part2.csv"):
    with zf.open(name) as f:
        for ch in pd.read_csv(f, chunksize=2_000_000):
            parts.append(ch[ch["property"].isin(["categoryid", "available"])])
pr = pd.concat(parts).sort_values("timestamp").drop_duplicates(["itemid", "property"], keep="last")
pr.to_csv("data/item_props.csv.gz", index=False, compression="gzip")
with zf.open("category_tree.csv") as f:
    pd.read_csv(f).to_csv("data/category_tree.csv", index=False)
print(len(ev), "событий;", len(pr), "свойств")
