import { NextResponse } from "next/server";
import { loadAppData, resetAppData, saveAppData } from "@/lib/db";
import { migrateAppData } from "@/lib/migrate";
import type { AppData } from "@/lib/types";

export const runtime = "nodejs";

function isAppData(value: unknown): value is AppData {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.clients) &&
    Array.isArray(v.linguists) &&
    Array.isArray(v.projects) &&
    Array.isArray(v.invoices)
  );
}

export async function GET() {
  const result = loadAppData();
  return NextResponse.json(result);
}

export async function PUT(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const raw =
    body && typeof body === "object" && "data" in body
      ? (body as { data: unknown }).data
      : body;

  if (!isAppData(raw)) {
    return NextResponse.json({ error: "Invalid app data" }, { status: 400 });
  }

  const data = migrateAppData(raw);
  saveAppData(data);
  return NextResponse.json({ ok: true, data });
}

export async function POST(request: Request) {
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    // empty body is fine for reset
  }

  const action =
    body && typeof body === "object" && "action" in body
      ? (body as { action?: string }).action
      : undefined;

  if (action === "reset") {
    const data = resetAppData();
    return NextResponse.json({ ok: true, data });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
