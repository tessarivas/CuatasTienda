-- Copia guardada de las publicaciones de Instagram para la página pública y
-- el token (que se renueva solo). Una sola fila (id 1).
CREATE TABLE "InstagramFeed" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "accessToken" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "tokenRefreshedAt" TIMESTAMP(3) NOT NULL,
    "posts" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstagramFeed_pkey" PRIMARY KEY ("id")
);

-- Guarda un token: los roles públicos de Supabase no deben poder leerla.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "InstagramFeed" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "InstagramFeed" FROM authenticated;
  END IF;
END $$;
