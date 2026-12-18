import postgres from "postgres";

// Строка подключения: NETLIFY_DB_URL (Netlify Database) или DATABASE_URL (Neon, локальная БД).
// Одно подключение на экземпляр функции; prepare: false — для пулера (PgBouncer).
const url = process.env.NETLIFY_DB_URL ?? process.env.DATABASE_URL ?? "";
const globalForDb = globalThis as unknown as { sql?: ReturnType<typeof postgres> };
export const sql = globalForDb.sql ?? postgres(url, {
  max: 5, idle_timeout: 20, prepare: false,
  ssl: /sslmode=(require|verify|prefer)/.test(url) ? "require" : false,
});
globalForDb.sql = sql;

export type Item = { item_id: string; title: string; category_id: number | null; price: string | null };

export async function activeVersion(): Promise<string | null> {
  try {
    const r = await sql`SELECT version FROM model_runs WHERE active LIMIT 1`;
    return r[0]?.version ?? null;
  } catch { return null; }   // база ещё не инициализирована
}

export async function itemsByIds(ids: (string | number)[]): Promise<Item[]> {
  if (!ids.length) return [];
  const rows = await sql<Item[]>`
    SELECT item_id::text, title, category_id, price::text FROM items
    WHERE item_id = ANY(${sql.array(ids.map(String))}::bigint[]) AND available`;
  const pos = new Map(ids.map((id, i) => [String(id), i]));
  return rows.sort((a, b) => (pos.get(a.item_id) ?? 0) - (pos.get(b.item_id) ?? 0));
}

export async function recommendations(visitor: string | null, category: string | null, n: number) {
  const v = await activeVersion();
  let ids: string[] = [];
  let source = "personal";
  if (visitor && /^\d+$/.test(visitor)) {
    const r = await sql`SELECT item_ids::text[] AS ids FROM user_recs
                        WHERE visitor_id = ${visitor} AND model_version = ${v}`;
    ids = r[0]?.ids ?? [];
  }
  if (ids.length === 0) {
    source = "popular";
    const cat = category && /^\d+$/.test(category) ? Number(category) : 0;
    let r = await sql`SELECT item_ids::text[] AS ids FROM popular WHERE category_id = ${cat} AND model_version = ${v}`;
    if (!r.length) r = await sql`SELECT item_ids::text[] AS ids FROM popular WHERE category_id = 0 AND model_version = ${v}`;
    ids = r[0]?.ids ?? [];
  }
  return { source, model_version: v, items: (await itemsByIds(ids)).slice(0, n) };
}

export async function similar(item: string, n: number) {
  const v = await activeVersion();
  const r = await sql`SELECT similar_ids::text[] AS ids FROM item_similar
                      WHERE item_id = ${item} AND model_version = ${v}`;
  return { model_version: v, items: (await itemsByIds(r[0]?.ids ?? [])).slice(0, n) };
}
