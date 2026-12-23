import { NextRequest, NextResponse } from "next/server";
import { COOKIE } from "@/server/auth";
import { mismoOrigen } from "@/server/http";

export function POST(peticion: NextRequest) {
  const r = new NextResponse(null, {
    status: 303,
    headers: { Location: "/entrar" },
  });
  if (mismoOrigen(peticion)) r.cookies.delete(COOKIE);
  return r;
}
