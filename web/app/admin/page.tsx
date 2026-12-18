import { sql, activeVersion } from "@/lib/db";
import SyncButton from "./SyncButton";

export const dynamic = "force-dynamic";

type M = Record<string, number>;
const COLS = ["Precision@10", "Recall@10", "NDCG@10", "MAP@10", "HitRate@10", "Coverage"];

export default async function Admin() {
  if (!(await activeVersion())) return <><h1>Модели и метрики</h1><p className="muted">Модель ещё не загружена в базу данных.</p><SyncButton /></>;
  const runs = await sql`SELECT version, started_at, params, metrics, active FROM model_runs ORDER BY started_at DESC LIMIT 5`;
  const active = runs.find(r => r.active) ?? runs[0];
  const results: Record<string, M> = active?.metrics?.results ?? {};
  const data = active?.metrics?.data ?? {};
  const best = Object.entries(results).sort((a, b) => b[1]["NDCG@10"] - a[1]["NDCG@10"])[0]?.[0];
  const counts = await sql`SELECT (SELECT count(*) FROM items)::int AS items,
    (SELECT count(*) FROM user_recs WHERE model_version = ${active?.version ?? ""})::int AS users,
    (SELECT count(*) FROM events)::int AS events`;
  return (
    <>
      <h1>Модели и метрики</h1>
      <p className="muted">Активная версия: <b>{active?.version ?? "—"}</b>. Временное разбиение: последние 7 суток — тест.</p>
      <SyncButton />
      <h2>Сравнение моделей (k = 10)</h2>
      <table>
        <thead><tr><th>Модель</th>{COLS.map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{Object.entries(results).map(([name, m]) => (
          <tr key={name} className={name === best ? "best" : ""}>
            <td>{name}{name === best ? " ★" : ""}</td>
            {COLS.map(c => <td key={c}>{m[c] != null ? m[c].toFixed(4) : "—"}</td>)}
          </tr>))}
        </tbody>
      </table>
      <h2>Данные</h2>
      <table><tbody>
        <tr><td>Событий в обучающем наборе</td><td>{data.train_events?.toLocaleString("ru-RU") ?? "—"}</td></tr>
        <tr><td>Посетителей в оценке</td><td>{data.eval_users?.toLocaleString("ru-RU") ?? "—"}</td></tr>
        <tr><td>Товаров в каталоге сервиса</td><td>{counts[0].items.toLocaleString("ru-RU")}</td></tr>
        <tr><td>Посетителей с персональными рекомендациями</td><td>{counts[0].users.toLocaleString("ru-RU")}</td></tr>
        <tr><td>Новых событий, собранных сервисом</td><td>{counts[0].events.toLocaleString("ru-RU")}</td></tr>
      </tbody></table>
      <h2>История обучения</h2>
      <table><thead><tr><th>Версия</th><th>Дата</th><th>Активна</th></tr></thead>
        <tbody>{runs.map(r => <tr key={r.version}><td>{r.version}</td>
          <td>{new Date(r.started_at).toLocaleString("ru-RU")}</td><td>{r.active ? "да" : ""}</td></tr>)}</tbody></table>
    </>
  );
}
