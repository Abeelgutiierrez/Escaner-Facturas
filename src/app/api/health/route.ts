import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { lectorDisponible, modoSimulado } from "@/server/lector";

export const dynamic = "force-dynamic";

/** Salud para Docker, EasyPanel o un monitor externo. `lector` no cambia el código de respuesta. */
export function GET() {
  try {
    db().prepare("SELECT 1").get();
    return NextResponse.json(
      {
        status: "ok",
        lector: modoSimulado()
          ? "simulado"
          : lectorDisponible()
            ? "ok"
            : "sin-clave",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ status: "error" }, { status: 503 });
  }
}
