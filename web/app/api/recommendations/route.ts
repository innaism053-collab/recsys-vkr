import { NextRequest, NextResponse } from "next/server";
import { recommendations } from "@/lib/db";

// GET /api/recommendations?visitor=123&category=45&n=10
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const n = Math.min(Math.max(Number(p.get("n") ?? 10) || 10, 1), 20);
  const data = await recommendations(p.get("visitor"), p.get("category"), n);
  return NextResponse.json(data, {
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
  });
}
