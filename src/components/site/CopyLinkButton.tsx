import { useEffect, useRef, useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { useLang } from "@/i18n/language";
import { getContent } from "@/i18n/content";

/** Enlace para compartir una búsqueda abierta (LinkedIn, etc.): abre el aviso con el formulario ya desplegado. */
export function avisoUrl(avisoId: string): string {
  return `https://ar-itservices.com/aviso/${avisoId}?postular=1`;
}

/** Copia al portapapeles. `navigator.clipboard` no existe fuera de contextos seguros (http), por eso el plan B. */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

function useCopy(url: string) {
  const [estado, setEstado] = useState<"idle" | "ok" | "error">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copiar = async () => {
    setEstado((await copyToClipboard(url)) ? "ok" : "error");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setEstado("idle"), 3000);
  };
  return { estado, copiar };
}

/** Botón grande de la página del aviso. */
export function CopyLinkButton({ url }: { url: string }) {
  const { lang } = useLang();
  const c = getContent(lang).careers;
  const { estado, copiar } = useCopy(url);
  return (
    <>
      <button
        type="button"
        onClick={() => void copiar()}
        className="inline-flex cursor-pointer rounded-full border border-white/15 px-6 py-3.5 text-sm font-semibold text-foreground transition-colors hover:border-white/30"
      >
        {c.copyLinkLabel}
      </button>
      <span role="status" aria-live="polite" className="text-xs text-muted-foreground">
        {estado === "ok" ? c.copyLinkDone : estado === "error" ? c.copyLinkFailed : ""}
      </span>
    </>
  );
}

/**
 * Franja para el modal de una postulación: muestra el enlace único de la búsqueda
 * y lo copia con un clic, sin tener que sacarlo de la barra del navegador.
 */
export function CopyLinkBar({ url }: { url: string }) {
  const { lang } = useLang();
  const c = getContent(lang).careers;
  const { estado, copiar } = useCopy(url);
  const ok = estado === "ok";
  return (
    <div className="mt-4">
      <div className="flex items-center gap-2 rounded-full border border-border bg-background/40 py-1.5 pr-1.5 pl-4">
        <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
          {url.replace(/^https?:\/\//, "")}
        </span>
        <button
          type="button"
          onClick={() => void copiar()}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
            ok
              ? "bg-emerald-500/15 text-emerald-300"
              : "bg-primary text-primary-foreground hover:bg-brand-dark hover:text-white"
          }`}
        >
          {ok ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {ok ? c.copyLinkDone : c.copyLinkLabel}
        </button>
      </div>
      <p role="status" aria-live="polite" className="pl-4 text-xs text-red-300">
        {estado === "error" ? c.copyLinkFailed : ""}
      </p>
    </div>
  );
}
