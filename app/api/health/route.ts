import { NextResponse } from "next/server";
import { hasSupabaseConfig } from "@/lib/env";

/**
 * Lightweight API health check endpoint (PRD §13 / §14 API boundary).
 * Evaluated at request time via dynamic timestamp.
 */
export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "digital-heroes-platform",
    supabaseConfigured: hasSupabaseConfig(),
    timestamp: new Date().toISOString(),
  });
}
