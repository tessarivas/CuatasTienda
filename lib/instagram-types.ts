// Lo que regresa GET /api/instagram. Aparte de lib/instagram.ts para que el
// navegador no cargue nada de la base.
// Una foto o video de la publicación. `video` es null si Instagram no lo
// entrega (p. ej. música con derechos): queda la portada.
export type InstagramSlide = { image: string; isVideo: boolean; video: string | null };

export type InstagramPost = {
  id: string;
  image: string;
  url: string;
  caption: string | null;
  isVideo: boolean;
  // Lo que se ve al abrirla: varias en un carrusel, una en lo demás.
  slides: InstagramSlide[];
};
