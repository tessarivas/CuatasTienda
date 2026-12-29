"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Instagram, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { STORE_INFO } from "@/lib/store-info";
import type { InstagramPost } from "@/lib/instagram-types";
import { cn } from "@/lib/utils";

// Una publicación de Instagram abierta sin salir de la página: foto, video o
// carrusel, con su texto y un enlace a Instagram.
export function InstagramPostDialog({
  post,
  onClose,
  fontClass,
}: {
  post: InstagramPost | null;
  onClose: () => void;
  fontClass: string;
}) {
  return (
    <Dialog open={post !== null} onOpenChange={(open) => !open && onClose()}>
      {post && (
        <DialogContent
          className={cn(
            "max-h-[90dvh] grid-cols-1 gap-0 overflow-y-auto border-0 bg-white p-0 text-black sm:max-w-md md:max-w-4xl md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:overflow-hidden",
            // La X queda sobre la foto en celular: con fondo para que se vea.
            "[&>[data-slot=dialog-close]]:z-10 [&>[data-slot=dialog-close]]:rounded-full [&>[data-slot=dialog-close]]:bg-white [&>[data-slot=dialog-close]]:p-1.5 [&>[data-slot=dialog-close]]:opacity-100",
            fontClass
          )}
        >
          <Slides key={post.id} post={post} />
          <div className="flex min-h-0 flex-col gap-4 p-5 md:max-h-[90dvh] md:p-6">
            <DialogTitle className="flex shrink-0 items-center gap-2 pr-8 text-base font-bold">
              <Instagram className="h-5 w-5" />
              {STORE_INFO.social}
            </DialogTitle>
            <DialogDescription className="min-h-0 flex-1 text-sm leading-relaxed whitespace-pre-line wrap-break-word text-black/80 md:overflow-y-auto">
              {post.caption ?? "Publicación de Instagram"}
            </DialogDescription>
            <a
              href={post.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-black px-4 text-sm font-semibold transition-colors hover:bg-black hover:text-white"
            >
              Ver en Instagram
            </a>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

const ARROW =
  "absolute top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white text-black shadow-md";

// Las fotos van en una fila que se desliza con el dedo; en compu, con flechas.
function Slides({ post }: { post: InstagramPost }) {
  const row = React.useRef<HTMLDivElement>(null);
  const [index, setIndex] = React.useState(0);
  const { slides } = post;

  const go = (to: number) => row.current?.scrollTo({ left: to * row.current.clientWidth, behavior: "smooth" });

  const onScroll = () => {
    const el = row.current;
    if (!el) return;
    const next = Math.round(el.scrollLeft / el.clientWidth);
    if (next !== index) setIndex(next);
  };

  return (
    <div className="relative min-w-0 bg-black">
      <div
        ref={row}
        onScroll={onScroll}
        className="flex aspect-4/5 max-h-[60dvh] w-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] md:max-h-[90dvh]"
      >
        {slides.map((s, i) => (
          <div key={i} className="h-full w-full shrink-0 snap-center">
            {s.video ? (
              <VideoSlide
                src={s.video}
                fallback={`/api/instagram/video/${post.id}/${i}`}
                poster={s.image}
                active={i === index}
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={s.image}
                alt={`Foto ${i + 1} de ${slides.length}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            )}
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <>
          {index > 0 && (
            <button type="button" aria-label="Foto anterior" onClick={() => go(index - 1)} className={cn(ARROW, "left-3")}>
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          {index < slides.length - 1 && (
            <button type="button" aria-label="Foto siguiente" onClick={() => go(index + 1)} className={cn(ARROW, "right-3")}>
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
          <span className="absolute top-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
            {index + 1}/{slides.length}
          </span>
        </>
      )}
    </div>
  );
}

// Video que empieza solo cuando es el que se está viendo y se detiene al pasar
// a otro. Mientras carga sale un spinner sobre la portada. Si el directo de
// Instagram falla (bloqueador de anuncios), se pide por nuestro servidor.
function VideoSlide({
  src,
  fallback,
  poster,
  active,
}: {
  src: string;
  fallback: string;
  poster: string;
  active: boolean;
}) {
  const ref = React.useRef<HTMLVideoElement>(null);
  const [status, setStatus] = React.useState<"loading" | "ready" | "error">("loading");
  const [useFallback, setUseFallback] = React.useState(false);

  React.useEffect(() => {
    const video = ref.current;
    if (!video || !active) return;
    let cancelled = false;
    video.play().catch((err: unknown) => {
      // El navegador no dejó empezar con sonido: se intenta en silencio (el
      // volumen se activa en los controles).
      if (cancelled || !(err instanceof DOMException) || err.name !== "NotAllowedError") return;
      video.muted = true;
      video.play().catch(() => {});
    });
    return () => {
      cancelled = true;
      video.pause();
    };
  }, [active, useFallback]);

  return (
    <div className="relative h-full w-full">
      <video
        ref={ref}
        src={useFallback ? fallback : src}
        poster={poster}
        controls={status !== "error"}
        playsInline
        preload={active ? "auto" : "none"}
        onWaiting={() => setStatus("loading")}
        onCanPlay={() => setStatus("ready")}
        onPlaying={() => setStatus("ready")}
        onError={() => {
          if (useFallback) return setStatus("error");
          setStatus("loading");
          setUseFallback(true);
        }}
        className="h-full w-full object-contain"
      />
      {active && status === "loading" && (
        <span className="pointer-events-none absolute top-1/2 left-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white">
          <Loader2 className="h-6 w-6 animate-spin" aria-label="Cargando video" />
        </span>
      )}
      {status === "error" && (
        <p className="absolute inset-x-4 bottom-4 rounded-xl bg-black/75 px-4 py-3 text-center text-sm text-white">
          El video no se pudo cargar aquí. Velo con el botón “Ver en Instagram”.
        </p>
      )}
    </div>
  );
}
