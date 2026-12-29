import { NextResponse } from "next/server";
import { getInstagramPosts } from "@/lib/instagram";

// Publicaciones para la página pública (sin sesión, ver isPublicPath en
// proxy.ts). Nunca incluye el token.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getInstagramPosts());
  } catch (err) {
    console.error("GET instagram falló", err);
    return NextResponse.json({ error: "No se pudieron leer las publicaciones" }, { status: 500 });
  }
}
