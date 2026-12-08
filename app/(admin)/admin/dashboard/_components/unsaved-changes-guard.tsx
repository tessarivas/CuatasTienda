"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// Aviso de "trabajo sin guardar" para formularios largos (p. ej. Registrar
// gasto). Mientras `dirty`:
//   - Cerrar o recargar la pestaña: el navegador pregunta (beforeunload).
//   - Clic en un enlace del panel (menú, botones con Link): se detiene la
//     navegación y sale este diálogo; "Salir sin guardar" sigue al destino.
//     El App Router no tiene forma de bloquear una navegación, así que se
//     escuchan los clics en <a> en la fase de captura, antes que Next.
//   - Para los botones propios de la página (Regresar, Cancelar), usar
//     `confirmLeave(href)` que devuelve el hook.
// No cubre la flecha "atrás" del navegador.
export function useUnsavedChangesGuard(dirty: boolean) {
  const router = useRouter();
  const [pendingHref, setPendingHref] = React.useState<string | null>(null);
  const dirtyRef = React.useRef(dirty);
  React.useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  React.useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // nueva pestaña
      const anchor = (e.target as HTMLElement | null)?.closest("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  const confirmLeave = React.useCallback(
    (href: string) => {
      if (dirtyRef.current) setPendingHref(href);
      else router.push(href);
    },
    [router]
  );

  const dialog = (
    <AlertDialog open={pendingHref !== null} onOpenChange={(open) => !open && setPendingHref(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Salir sin guardar?</AlertDialogTitle>
          <AlertDialogDescription>
            Lo que llevas capturado no se ha guardado. Si sales de esta página, se pierde.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="cursor-pointer">Seguir aquí</AlertDialogCancel>
          <AlertDialogAction
            className="cursor-pointer bg-my-red-dark text-white hover:bg-my-red-dark/90"
            onClick={() => {
              const href = pendingHref;
              dirtyRef.current = false; // que el propio push no vuelva a preguntar
              setPendingHref(null);
              if (href) router.push(href);
            }}
          >
            Salir sin guardar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { confirmLeave, dialog };
}
