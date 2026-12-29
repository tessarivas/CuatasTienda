import { NextResponse } from "next/server";
import { getInstagramPosts } from "@/lib/instagram";

// Respaldo para los videos: hay bloqueadores de anuncios que no dejan cargar
// nada de fbcdn.net (el servidor de videos de Facebook). Si el video directo
// falla, la página lo pide aquí y sale desde nuestro propio dominio.
//
// La dirección sale siempre de las publicaciones guardadas, nunca de quien
// pide: si no, cualquiera podría usar esta ruta para bajar lo que quisiera.
type Ctx = { params: Promise<{ id: string; slide: string }> };

// Se manda por pedazos (el navegador pide el siguiente solo): el hosting limita
// cuánto y por cuánto tiempo puede responder una función.
const CHUNK = 2 * 1024 * 1024;

export async function GET(req: Request, { params }: Ctx) {
  const { id, slide } = await params;
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") ?? "bytes=0-");
  if (!range) return NextResponse.json({ error: "Rango inválido" }, { status: 416 });
  const start = Number(range[1]);
  const end = Math.min(range[2] ? Number(range[2]) : Infinity, start + CHUNK - 1);

  try {
    const post = (await getInstagramPosts()).find((p) => p.id === id);
    const url = post?.slides[Number(slide)]?.video;
    if (!url) return NextResponse.json({ error: "Video no encontrado" }, { status: 404 });

    const upstream = await fetch(url, {
      headers: { Range: `bytes=${start}-${end}` },
      cache: "no-store",
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(20_000)]),
    });
    if (upstream.status !== 206) {
      await upstream.body?.cancel();
      const status = upstream.status === 416 ? 416 : 502;
      return NextResponse.json({ error: "No se pudo leer el video" }, { status });
    }

    const headers = new Headers({
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
    });
    for (const name of ["content-range", "content-length"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: 206, headers });
  } catch (err) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    console.error("GET video de instagram falló", err);
    return NextResponse.json({ error: "No se pudo leer el video" }, { status: 502 });
  }
}
