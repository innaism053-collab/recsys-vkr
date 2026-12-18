import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

const TYPES = new Set(["view", "addtocart", "transaction"]);

// POST /api/events  {"visitor": "123", "item": "456", "type": "view"}
export async function POST(req: NextRequest) {
  let body: { visitor?: unknown; item?: unknown; type?: unknown };
  try { body = JSON.parse(await req.text()); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }
  const visitor = String(body.visitor ?? ""), item = String(body.item ?? ""), type = String(body.type ?? "");
  if (!/^\d{1,18}$/.test(visitor) || !/^\d{1,18}$/.test(item) || !TYPES.has(type)) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  await sql`INSERT INTO events (visitor_id, item_id, event_type) VALUES (${visitor}, ${item}, ${type})`;
  return NextResponse.json({ ok: true });
}
export function OPTIONS() { return new NextResponse(null, { status: 204 }); }
