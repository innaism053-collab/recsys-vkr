"use client";
import { useState } from "react";

// Загружает в базу последнюю версию модели из репозитория (шаги /api/import)
export default function SyncButton() {
  const [log, setLog] = useState<string>("");
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    let step = 0;
    try {
      for (;;) {
        const r = await fetch(`/api/import?step=${step}`, { method: "POST" }).then(x => x.json());
        if (r.done) { setLog(r.message); break; }
        setLog(`шаг ${r.next - 1} из ${r.total}${r.file ? ": " + r.file : ""}`);
        step = r.next;
      }
      setTimeout(() => location.reload(), 800);
    } catch (e) { setLog("ошибка: " + String(e)); }
    setBusy(false);
  }
  return (
    <p>
      <button onClick={run} disabled={busy}>{busy ? "Загрузка…" : "Обновить модель из репозитория"}</button>{" "}
      <span className="muted">{log}</span>
    </p>
  );
}
