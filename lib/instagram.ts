import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/client";
import { STORE_INFO } from "@/lib/store-info";
import type { InstagramPost, InstagramSlide } from "@/lib/instagram-types";

// Publicaciones de la cuenta de la tienda, con la API oficial (Instagram API
// with Unified Login, la única para apps nuevas de Meta). Se guardan en la base
// y se vuelven a pedir como mucho cada hora; si Instagram falla se usa lo
// último guardado.
//
// El token sale de INSTAGRAM_ACCESS_TOKEN y no se renueva solo: la duración se
// elige al crear la configuración en Meta ("nunca caduca").
const GRAPH = "https://graph.facebook.com";
const VERSION = "v27.0";
const LIMIT = 12;
const HOUR = 60 * 60 * 1000;
const FEED_TTL = HOUR;
// Tras un error se espera antes de reintentar, para no pedirle a Instagram en
// cada visita.
const RETRY_AFTER = 5 * 60 * 1000;
let failedAt = 0;
// Subirlo cuando cambie la forma de InstagramPost: lo guardado con la forma
// anterior se vuelve a pedir en vez de servirse.
const SHAPE = 2;

async function graph(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetch(`${GRAPH}/${path}?${new URLSearchParams(params)}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) {
    // Sólo el mensaje: la URL lleva el token y no debe acabar en los logs.
    throw new Error(`Instagram ${res.status}: ${body?.error?.message ?? "respuesta inválida"}`);
  }
  return body;
}

type Media = {
  id: string;
  media_type: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  caption?: string;
  children?: { data: Omit<Media, "children">[] };
};

// De un video media_url es el archivo; su foto es la portada.
function toSlide(m: Omit<Media, "children">): InstagramSlide | null {
  const isVideo = m.media_type === "VIDEO";
  const image = isVideo ? m.thumbnail_url : m.media_url;
  return image ? { image, isVideo, video: isVideo ? (m.media_url ?? null) : null } : null;
}

async function fetchPosts(token: string): Promise<InstagramPost[]> {
  const accounts = await graph(`${VERSION}/me/assigned_instagram_accounts`, {
    fields: "id,username",
    access_token: token,
  });
  const username = STORE_INFO.social.replace("@", "");
  const account = (accounts.data as { id: string; username: string }[]).find((a) => a.username === username);
  if (!account) throw new Error(`El token de Instagram no tiene acceso a ${STORE_INFO.social}`);
  const media = await graph(`${VERSION}/${account.id}/media`, {
    fields: "id,media_type,media_url,thumbnail_url,permalink,caption,children{id,media_type,media_url,thumbnail_url}",
    limit: String(LIMIT),
    access_token: token,
  });
  return (media.data as Media[]).flatMap((m) => {
    const cover = toSlide(m);
    if (!cover || !m.permalink) return [];
    const children = (m.children?.data ?? []).map(toSlide).filter((s) => s !== null);
    return [
      {
        id: m.id,
        image: cover.image,
        url: m.permalink,
        caption: m.caption ?? null,
        isVideo: cover.isVideo,
        slides: children.length > 0 ? children : [cover],
      },
    ];
  });
}

export async function getInstagramPosts(): Promise<InstagramPost[]> {
  const row = await prisma.instagramFeed.findUnique({ where: { id: 1 } });
  const saved = (row?.posts ?? []) as InstagramPost[];

  const envToken = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  const envHash = envToken ? createHash("sha256").update(`${SHAPE}:${envToken}`).digest("hex") : null;
  const isNewToken = envHash !== null && envHash !== row?.sourceHash;

  const now = Date.now();
  if (row && !isNewToken && now - row.fetchedAt.getTime() < FEED_TTL) return saved;
  if (now - failedAt < RETRY_AFTER) return saved;

  const accessToken = isNewToken ? envToken : row?.accessToken;
  if (!accessToken) return saved;
  const tokenRefreshedAt = isNewToken || !row ? new Date(now) : row.tokenRefreshedAt;

  try {
    const posts = await fetchPosts(accessToken);
    const data = {
      accessToken,
      sourceHash: envHash ?? row?.sourceHash ?? "",
      tokenRefreshedAt,
      posts,
      fetchedAt: new Date(now),
    };
    await prisma.instagramFeed.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    return posts;
  } catch (err) {
    failedAt = now;
    console.error("Leer Instagram falló", err);
    return saved;
  }
}
