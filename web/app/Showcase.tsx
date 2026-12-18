"use client";
import { useEffect, useState } from "react";
import type { Item } from "@/lib/db";

type Recs = { source: string; model_version: string | null; items: Item[] };

export default function Showcase({ visitors }: { visitors: string[] }) {
  const [visitor, setVisitor] = useState<string>(visitors[0] ?? "new");
  const [recs, setRecs] = useState<Recs | null>(null);

  useEffect(() => {
    const q = visitor === "new" ? "" : `visitor=${visitor}&`;
    setRecs(null);
    fetch(`/api/recommendations?${q}n=12`).then(r => r.json()).then(setRecs);
    if (visitor !== "new") localStorage.setItem("rs_vid", visitor);
  }, [visitor]);

  return (
    <>
      <p>
        Посетитель:{" "}
        <select value={visitor} onChange={e => setVisitor(e.target.value)}>
          {visitors.map(v => <option key={v} value={v}>№ {v}</option>)}
          <option value="new">Новый посетитель (без истории)</option>
        </select>
      </p>
      <h2>
        {recs?.source === "personal" ? "Рекомендуем вам" : "Популярное"}{" "}
        {recs && <span className="badge">{recs.source === "personal" ? "персонально" : "холодный старт"}</span>}
      </h2>
      {!recs ? <p className="muted">Загрузка…</p> :
        <div className="grid">{recs.items.map(it => (
          <a key={it.item_id} className="card" href={`/item/${it.item_id}`}>
            <div className="thumb">фото</div>
            <div>{it.title}</div>
            <div className="muted">{it.category_id != null ? `Категория ${it.category_id}` : "Без категории"}</div>
          </a>))}
        </div>}
      {recs && <p className="muted">Версия модели: {recs.model_version}</p>}
    </>
  );
}
