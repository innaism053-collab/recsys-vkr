import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export async function GET() {
  const runs = await sql`SELECT version, started_at, params, metrics, active
                         FROM model_runs ORDER BY started_at DESC LIMIT 10`;
  return NextResponse.json({ runs });
}
