import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Para o healthcheck do container: responde sem login (o middleware deixa passar) e só diz se o
// banco respondeu.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (erro) {
    console.error("[saúde] o banco não respondeu", erro);
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
