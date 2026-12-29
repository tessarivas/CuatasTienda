"use client";

import * as React from "react";
import { Play } from "lucide-react";
import { STORE_INFO } from "@/lib/store-info";
import type { InstagramPost } from "@/lib/instagram-types";
import { DragMarquee } from "./drag-marquee";
import { InstagramPostDialog } from "./instagram-post-dialog";

// Mínimo por vuelta, para que la fila siempre llene la pantalla.
const MIN_PER_LAP = 8;
// Píxeles por segundo: despacio, para que alcance a verse cada una.
const SPEED = 40;

// Últimas publicaciones de Instagram en una fila que corre sola y se puede
// arrastrar; cada una abre en una ventana aquí mismo. Sin publicaciones (falta el token o
// falló) la sección completa no sale.
//
// `fontClass`: la ventana se dibuja fuera de la página y no hereda Poppins.
export function InstagramFeed({ fontClass }: { fontClass: string }) {
  const [posts, setPosts] = React.useState<InstagramPost[]>([]);
  const [open, setOpen] = React.useState<InstagramPost | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/instagram")
      .then((res) => (res.ok ? res.json() : []))
      .then((data: InstagramPost[]) => !cancelled && setPosts(data))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (posts.length === 0) return null;

  const reps = Math.ceil(MIN_PER_LAP / posts.length);
  const lap = Array.from({ length: reps }, () => posts).flat();

  return (
    <section id="instagram" className="scroll-mt-14 py-14 md:py-20">
      <h2 className="px-4 text-center text-2xl leading-tight font-extrabold tracking-tight md:text-5xl">
        Instagram{" "}
        <a
          href={STORE_INFO.instagramUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="transition-opacity hover:opacity-70"
        >
          {STORE_INFO.social}
        </a>
      </h2>
      <DragMarquee
        className="mt-8"
        trackClassName="gap-3 pl-3"
        items={lap}
        speed={SPEED}
        renderItem={(post, i, clone) => {
          const repeated = clone || i >= posts.length;
          return (
            <a
              key={`${clone ? "b" : "a"}-${post.id}-${i}`}
              href={post.url}
              target="_blank"
              rel="noopener noreferrer"
              // Ctrl/Cmd/Shift + clic sigue abriendo Instagram en otra pestaña.
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.preventDefault();
                setOpen(post);
              }}
              aria-label={post.caption?.slice(0, 100) ?? "Ver publicación"}
              aria-hidden={repeated || undefined}
              tabIndex={repeated ? -1 : undefined}
              className="group relative aspect-4/5 w-[60vw] shrink-0 cursor-pointer [.cursor-grabbing_&]:cursor-grabbing overflow-hidden bg-black/5 sm:w-[40vw] md:w-[20vw]"
            >
              {/* <img> normal: viene de los servidores de Instagram, no de Cloudinary. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={post.image}
                alt=""
                loading="lazy"
                draggable={false}
                referrerPolicy="no-referrer"
                // Si la imagen ya no existe, esa publicación se quita.
                onError={() => setPosts((cur) => cur.filter((p) => p.id !== post.id))}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
              />
              {post.isVideo && (
                <span className="absolute top-1/2 left-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white">
                  <Play className="h-5 w-5 fill-current" />
                </span>
              )}
            </a>
          );
        }}
      />
      <InstagramPostDialog post={open} onClose={() => setOpen(null)} fontClass={fontClass} />
    </section>
  );
}
