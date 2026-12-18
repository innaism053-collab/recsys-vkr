import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { readFileSync } from "node:fs";

// Синхронизация БД с выгрузкой модели из репозитория (data/export).
// Источник — только файлы репозитория, поэтому вызов безопасен: он лишь
// загружает в базу последнюю опубликованную версию модели.
// POST /api/import?step=N — выполняет шаг N; ответ содержит номер следующего шага.
export const maxDuration = 60;

const RAW = process.env.EXPORT_BASE_URL ??
  "https://raw.githubusercontent.com/innaism053-collab/recsys-vkr/main/data/export";

type Manifest = { version: string; params: unknown; metrics: unknown;
  files: Record<"items" | "popular" | "user_recs" | "item_similar", string[]> };

async function manifest(): Promise<Manifest> {
  const r = await fetch(`${RAW}/manifest.json`, { cache: "no-store" });
  if (!r.ok) throw new Error(`manifest: ${r.status}`);
  return r.json();
}

async function rows(file: string): Promise<string[][]> {
  const r = await fetch(`${RAW}/${file}`, { cache: "no-store" });
  if (!r.ok || !r.body) throw new Error(`${file}: ${r.status}`);
  const text = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text();
  return text.split("\n").filter(Boolean).map(l => l.split("\t"));
}

const arr = (s: string) => `{${s.trim().split(" ").filter(Boolean).join(",")}}`;

async function schema() {
  let ddl: string;
  try { ddl = readFileSync(process.cwd() + "/db/schema.sql", "utf8"); }
  catch { ddl = SCHEMA; }
  await sql.unsafe(ddl);
}

export async function GET() {
  const m = await manifest();
  let active: string | null = null;
  try { active = (await sql`SELECT version FROM model_runs WHERE active`)[0]?.version ?? null; } catch {}
  return NextResponse.json({ repo_version: m.version, active_version: active,
    steps: 2 + Object.values(m.files).reduce((a, f) => a + f.length, 0) });
}

export async function POST(req: NextRequest) {
  const step = Number(req.nextUrl.searchParams.get("step") ?? 0);
  const m = await manifest();
  const v = m.version;
  const plan: { table: string; file: string }[] = [];
  for (const t of ["items", "popular", "user_recs", "item_similar"] as const)
    for (const f of m.files[t]) plan.push({ table: t, file: f });

  if (step === 0) {
    await schema();
    const active = (await sql`SELECT version FROM model_runs WHERE active`)[0]?.version;
    if (active === v) return NextResponse.json({ done: true, message: `версия ${v} уже активна` });
    return NextResponse.json({ next: 1, total: plan.length + 1 });
  }
  if (step <= plan.length) {
    const { table, file } = plan[step - 1];
    const data = await rows(file);
    if (table === "items") {
      await sql`INSERT INTO items (item_id, title, category_id, available)
        SELECT * FROM unnest(${sql.array(data.map(r => r[0]))}::bigint[], ${sql.array(data.map(r => r[1]))}::text[],
                             ${sql.array(data.map(r => r[2] || null))}::int[], ${sql.array(data.map(r => r[3] === "t"))}::bool[])
        ON CONFLICT (item_id) DO UPDATE SET category_id = EXCLUDED.category_id, available = EXCLUDED.available, updated_at = now()`;
    } else {
      const ids = sql.array(data.map(r => r[0]));
      const lists = sql.array(data.map(r => arr(r[1])));
      if (table === "popular")
        await sql`INSERT INTO popular (category_id, item_ids, model_version)
          SELECT a, b::bigint[], ${v} FROM unnest(${ids}::int[], ${lists}::text[]) AS t(a, b) ON CONFLICT DO NOTHING`;
      else if (table === "user_recs")
        await sql`INSERT INTO user_recs (visitor_id, item_ids, model_version)
          SELECT a, b::bigint[], ${v} FROM unnest(${ids}::bigint[], ${lists}::text[]) AS t(a, b) ON CONFLICT DO NOTHING`;
      else
        await sql`INSERT INTO item_similar (item_id, similar_ids, model_version)
          SELECT a, b::bigint[], ${v} FROM unnest(${ids}::bigint[], ${lists}::text[]) AS t(a, b) ON CONFLICT DO NOTHING`;
    }
    return NextResponse.json({ next: step + 1, total: plan.length + 1, table, file, rows: data.length });
  }
  // активация версии и удаление старых
  await sql.begin(async tx => {
    await tx`INSERT INTO model_runs (version, params, metrics, active)
             VALUES (${v}, ${tx.json(m.params as never)}, ${tx.json(m.metrics as never)}, false)
             ON CONFLICT (version) DO NOTHING`;
    await tx`UPDATE model_runs SET active = (version = ${v})`;
    await tx`DELETE FROM user_recs WHERE model_version <> ${v}`;
    await tx`DELETE FROM item_similar WHERE model_version <> ${v}`;
    await tx`DELETE FROM popular WHERE model_version <> ${v}`;
  });
  return NextResponse.json({ done: true, message: `версия ${v} активирована` });
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS items (item_id BIGINT PRIMARY KEY, title TEXT, category_id INT,
  price NUMERIC(12,2), available BOOLEAN DEFAULT true, updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS events (id BIGSERIAL PRIMARY KEY, visitor_id BIGINT NOT NULL, item_id BIGINT NOT NULL,
  event_type TEXT CHECK (event_type IN ('view','addtocart','transaction')), created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS events_created_idx ON events (created_at);
CREATE TABLE IF NOT EXISTS model_runs (version TEXT PRIMARY KEY, started_at TIMESTAMPTZ DEFAULT now(),
  params JSONB, metrics JSONB, active BOOLEAN DEFAULT false);
CREATE TABLE IF NOT EXISTS user_recs (visitor_id BIGINT, item_ids BIGINT[], model_version TEXT,
  created_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (visitor_id, model_version));
CREATE TABLE IF NOT EXISTS item_similar (item_id BIGINT, similar_ids BIGINT[], model_version TEXT,
  PRIMARY KEY (item_id, model_version));
CREATE TABLE IF NOT EXISTS popular (category_id INT, item_ids BIGINT[], model_version TEXT,
  PRIMARY KEY (category_id, model_version));`;
