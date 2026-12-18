import { NextRequest, NextResponse } from "next/server";
import { similar } from "@/lib/db";

// GET /api/similar?item=456&n=10
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const item = p.get("item") ?? "";
  if (!/^\d+$/.test(item)) return NextResponse.json({ error: "item required" }, { status: 400 });
  const n = Math.min(Math.max(Number(p.get("n") ?? 10) || 10, 1), 20);
  return NextResponse.json(await similar(item, n), {
    headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
