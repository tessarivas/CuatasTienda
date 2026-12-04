"use client";

import Image from "next/image";
import { IDEAS } from "./content";
import { DragMarquee } from "./drag-marquee";

// Píxeles por segundo: despacio, para que alcance a verse cada foto.
const SPEED = 40;

// "Tú traes la idea": las fotos corren solas y se pueden arrastrar (ver
// drag-marquee.tsx).
export function IdeasCarousel() {
  return (
    <DragMarquee
      items={IDEAS}
      speed={SPEED}
      renderItem={(idea, i, clone) => (
        <div
          key={`${clone ? "b" : "a"}-${i}`}
          aria-hidden={clone || undefined}
          className="aspect-4/5 w-[60vw] shrink-0 pr-1 sm:w-[40vw] md:w-[20vw]"
        >
          <div className="relative h-full w-full bg-black/5">
            <Image
              src={idea.image}
              alt={clone ? "" : idea.alt}
              fill
              draggable={false}
              sizes="(min-width: 768px) 20vw, (min-width: 640px) 40vw, 60vw"
              className="object-cover"
            />
          </div>
        </div>
      )}
    />
  );
}
