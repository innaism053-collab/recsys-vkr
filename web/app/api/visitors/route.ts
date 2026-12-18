import { NextResponse } from "next/server";
import { sql, activeVersion } from "@/lib/db";

// Несколько посетителей с персональными рекомендациями — для демонстрации на витрине
export async function GET() {
  const v = await activeVersion();
  const rows = await sql`SELECT visitor_id::text FROM user_recs WHERE model_version = ${v}
                         ORDER BY visitor_id LIMIT 12`;
  return NextResponse.json({ visitors: rows.map(r => r.visitor_id) });
}
