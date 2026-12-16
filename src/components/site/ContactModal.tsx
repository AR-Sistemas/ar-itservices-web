import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { RequiredMark } from "./RequiredMark";
import { CopyLinkBar, avisoUrl } from "./CopyLinkButton";
import { PAISES_POSTULACION } from "@/lib/paises";
import * as Dialog from "@radix-ui/react-dialog";
import { useServerFn } from "@tanstack/react-start";
import { X } from "lucide-react";
import { toast } from "sonner";
import { sendContactEmail } from "@/lib/contact.server";
import { useLang } from "@/i18n/language";
import { getContent } from "@/i18n/content";
import { mensajeDeCamposFaltantes } from "@/lib/contact-errores";

export type ContactType = "empresa" | "postulante" | "consulta";

export type OpenContactOptions = {
  /** Pestaña con la que abre (por defecto, "empresa"). */
  type?: ContactType;
  /** Mensaje precargado. */
  message?: string;
  /** Nombre del producto de interés (va en el mail como "Producto de interés"). */
  producto?: string;
  /**
   * Postulación a una búsqueda concreta del feed de AR Recruiting. Con `avisoId`
   * el modal queda fijo en "postulante" (sin pestañas), el puesto va de título y
   * no se puede editar, y el mail lleva el id del aviso.
   */
  avisoId?: string;
  puesto?: string;
  /** Limita las opciones que se pueden elegir en el formulario. */
  allowedTypes?: ContactType[];
  /** Abre un único formulario sin mostrar el selector de tipo. */
  hideTypeSelector?: boolean;
};

/**
 * Qué formulario abre cada botón (un solo modal, mismo diseño y mismos campos):
 *  - "Hablemos" del navbar y CTA generales      → "empresa" (por defecto).
 *  - CTA de una solución ("Conversemos…")       → "consulta" + producto: quiere
 *    saber de un producto, no encargar un proyecto; la empresa es opcional.
 *  - "Dejanos tu CV" / "Hablemos" del bloque de equipo → "postulante".
 *  - "Postularme" de una búsqueda               → "postulante" fijo con `avisoId`.
 */
const ContactModalContext = createContext<(options?: OpenContactOptions) => void>(() => {});

/**
 * Abre el formulario de contacto en un modal desde cualquier página, en lugar
 * de redirigir a la sección #contacto de la home.
 */
export function useContactModal() {
  return useContext(ContactModalContext);
}

export function ContactModalProvider({ children }: { children: ReactNode }) {
  // `key` cambia en cada apertura: el modal se monta de cero (formulario limpio
  // y trampa de tiempo reiniciada).
  const [state, setState] = useState<{ key: number; options: OpenContactOptions } | null>(null);
  const open = useCallback(
    (options: OpenContactOptions = {}) =>
      setState((prev) => ({ key: (prev?.key ?? 0) + 1, options })),
    [],
  );
  const close = useCallback(() => setState(null), []);

  return (
    <ContactModalContext.Provider value={open}>
      {children}
      {state && <ContactModal key={state.key} options={state.options} onClose={close} />}
    </ContactModalContext.Provider>
  );
}

const INPUT = "mt-2 w-full rounded-lg border border-input bg-card px-4 py-3 text-sm";

function ContactModal({ options, onClose }: { options: OpenContactOptions; onClose: () => void }) {
  const { lang } = useLang();
  const c = getContent(lang);
  const f = c.contact.fields;
  const es = lang === "ES";
  // Con aviso es una postulación: el tipo no se elige.
  const locked = Boolean(options.avisoId);
  const allowedTypes = options.allowedTypes ?? ["empresa", "postulante", "consulta"];
  const typeSelectorHidden = locked || options.hideTypeSelector === true;
  const [type, setType] = useState<ContactType>(
    locked ? "postulante" : (options.type ?? "empresa"),
  );
  const [message, setMessage] = useState(
    options.message ??
      (locked && options.puesto
        ? c.contact.applicationDraft.replace("{puesto}", options.puesto)
        : ""),
  );
  const [sending, setSending] = useState(false);
  // Trampa de tiempo anti-bot (ver contact.server.ts): el modal se monta al abrir.
  const [startedAt] = useState(() => Date.now());
  const previousFocus = useRef<HTMLElement | null>(null);
  const send = useServerFn(sendContactEmail);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSending(true);
    send({ data: new FormData(e.currentTarget) })
      .then(() => {
        setSending(false);
        toast.success(c.contact.success);
        onClose();
      })
      .catch((err) => {
        console.error(err);
        setSending(false);
        const code = err instanceof Error ? err.message : "";
        toast.error(
          mensajeDeCamposFaltantes(err, es) ??
            (code === "aviso_no_disponible"
              ? c.contact.applicationErrors.unavailable
              : code === "demasiados_envios"
                ? c.contact.applicationErrors.tooMany
                : code === "postulacion_invalida"
                  ? c.contact.applicationErrors.invalid
                  : c.contact.error),
        );
      });
  };

  const showProduct = Boolean(options.producto) && type !== "postulante";

  return (
    <Dialog.Root
      open={true}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] grid place-items-start overflow-y-auto bg-black/60 p-4 sm:place-items-center">
          <Dialog.Content
            aria-labelledby="contact-modal-title"
            aria-describedby={undefined}
            onOpenAutoFocus={() => {
              previousFocus.current =
                document.activeElement instanceof HTMLElement ? document.activeElement : null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              previousFocus.current?.focus();
            }}
            className="relative my-auto w-full max-w-2xl rounded-2xl border border-primary/40 bg-card p-6 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] sm:p-8"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label={c.frameworkModal.closeLabel}
              className="absolute top-4 right-4 grid h-8 w-8 place-items-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>

            <h2
              id="contact-modal-title"
              className="pr-10 text-2xl font-bold tracking-tight text-balance"
            >
              {locked
                ? options.puesto
                : type === "postulante"
                  ? c.contact.candidateHeading
                  : type === "consulta"
                    ? c.contact.generalHeading
                    : c.contact.heading}
            </h2>
            {locked && options.avisoId && <CopyLinkBar url={avisoUrl(options.avisoId)} />}
            {!locked &&
              (() => {
                const sub =
                  type === "postulante"
                    ? c.contact.candidateSubtitle
                    : type === "consulta"
                      ? c.contact.generalSubtitle
                      : c.contact.subtitle;
                // La bajada de "empresa" se eliminó (queda vacía): no se dibuja un párrafo vacío.
                return sub ? <p className="mt-2 text-sm text-muted-foreground">{sub}</p> : null;
              })()}

            {!typeSelectorHidden && (
              <div
                className={`mt-6 grid gap-1.5 rounded-2xl border border-border bg-background/40 p-1.5 ${allowedTypes.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}
              >
                {(
                  [
                    ["empresa", c.contact.typeLabels.company],
                    ["postulante", c.contact.typeLabels.candidate],
                    ["consulta", c.contact.typeLabels.general],
                  ] as const
                )
                  .filter(([value]) => allowedTypes.includes(value))
                  .map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={type === value}
                      onClick={() => setType(value)}
                      className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl px-2 py-2 text-center text-xs leading-tight font-medium text-balance transition-colors sm:text-sm ${
                        type === value
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 grid gap-5 sm:grid-cols-2">
              <input type="hidden" name="contactType" value={type} />
              <input type="hidden" name="formStartedAt" value={startedAt} />
              {locked && <input type="hidden" name="aviso_id" value={options.avisoId} />}
              {showProduct && <input type="hidden" name="producto" value={options.producto} />}
              {/* Honeypot anti-bot: invisible para personas (ver contact.server.ts). */}
              <input
                type="text"
                name="sitio_web"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="pointer-events-none absolute left-[-9999px] h-0 w-0 opacity-0"
              />

              {showProduct && (
                <p className="rounded-full border border-primary/40 bg-background/40 px-4 py-2 text-sm sm:col-span-2">
                  <span className="text-muted-foreground">{c.contact.productLabel}: </span>
                  <span className="font-semibold">{options.producto}</span>
                </p>
              )}

              {/* Nombre y email ocupan el mismo lugar en todos los tipos: al cambiar
                  de pestaña no se pierde lo que ya se escribió. */}
              <div>
                <label htmlFor="cm-nombre" className="text-sm font-medium">
                  {f.name} <RequiredMark />
                </label>
                <input
                  id="cm-nombre"
                  name="nombre"
                  type="text"
                  required
                  maxLength={80}
                  autoComplete={type === "postulante" ? "given-name" : "name"}
                  placeholder={
                    type === "postulante"
                      ? es
                        ? "Tu nombre"
                        : "Your first name"
                      : es
                        ? "Tu nombre completo"
                        : "Your full name"
                  }
                  className={INPUT}
                />
              </div>
              <div>
                <label htmlFor="cm-email" className="text-sm font-medium">
                  {f.email} <RequiredMark />
                </label>
                <input
                  id="cm-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={es ? "nombre@ejemplo.com" : "name@example.com"}
                  className={INPUT}
                />
              </div>

              {type === "empresa" && (
                <>
                  <div>
                    <label htmlFor="cm-empresa" className="text-sm font-medium">
                      {f.company} <RequiredMark />
                    </label>
                    <input
                      id="cm-empresa"
                      name="empresa"
                      type="text"
                      required
                      autoComplete="organization"
                      placeholder={es ? "Nombre de tu empresa" : "Your company name"}
                      className={INPUT}
                    />
                  </div>
                  <div>
                    <label htmlFor="cm-telefono" className="text-sm font-medium">
                      {f.phone} <RequiredMark />
                    </label>
                    <input
                      id="cm-telefono"
                      name="telefono"
                      type="tel"
                      required
                      autoComplete="tel"
                      placeholder="+54 9 351 123 4567"
                      className={INPUT}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="cm-tipo" className="text-sm font-medium">
                      {f.projectType}
                    </label>
                    <select id="cm-tipo" name="tipo" className={INPUT}>
                      {c.contact.projectOptions.map((opt) => (
                        <option key={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {type === "postulante" && (
                <>
                  {/* Estos campos son obligatorios para que la ficha que se crea en AR Recruiting quede
                      completa y consistente (el servidor los valida de nuevo). */}
                  <div>
                    <label htmlFor="cm-apellido" className="text-sm font-medium">
                      {f.lastName} <RequiredMark />
                    </label>
                    <input
                      id="cm-apellido"
                      name="apellido"
                      type="text"
                      required
                      maxLength={80}
                      autoComplete="family-name"
                      placeholder={es ? "Tu apellido" : "Your last name"}
                      className={INPUT}
                    />
                  </div>
                  <div>
                    <label htmlFor="cm-telefono" className="text-sm font-medium">
                      {f.phone} <RequiredMark />
                    </label>
                    <input
                      id="cm-telefono"
                      name="telefono"
                      type="tel"
                      required
                      minLength={6}
                      maxLength={40}
                      pattern="[+\(\)\-.\s\d]{6,40}"
                      autoComplete="tel"
                      placeholder="+54 9 351 123 4567"
                      className={INPUT}
                    />
                  </div>
                  <div>
                    <label htmlFor="cm-pais" className="text-sm font-medium">
                      {f.country} <RequiredMark />
                    </label>
                    <select
                      id="cm-pais"
                      name="pais"
                      required
                      defaultValue=""
                      autoComplete="country-name"
                      className={INPUT}
                    >
                      <option value="" disabled>
                        {f.countryPlaceholder}
                      </option>
                      {PAISES_POSTULACION.map((pais) => (
                        <option key={pais} value={pais}>
                          {pais}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="cm-provincia" className="text-sm font-medium">
                      {f.province}
                    </label>
                    <input
                      id="cm-provincia"
                      name="provincia"
                      type="text"
                      maxLength={80}
                      autoComplete="address-level1"
                      placeholder={es ? "Ej.: Córdoba" : "e.g. California"}
                      className={INPUT}
                    />
                  </div>
                  <div>
                    <label htmlFor="cm-localidad" className="text-sm font-medium">
                      {f.city}
                    </label>
                    <input
                      id="cm-localidad"
                      name="localidad"
                      type="text"
                      maxLength={80}
                      autoComplete="address-level2"
                      placeholder={es ? "Ej.: Córdoba capital" : "e.g. San Francisco"}
                      className={INPUT}
                    />
                  </div>
                  <div>
                    <label htmlFor="cm-linkedin" className="text-sm font-medium">
                      {f.linkedin}
                    </label>
                    <input
                      id="cm-linkedin"
                      name="linkedin"
                      type="text"
                      maxLength={300}
                      inputMode="url"
                      autoComplete="url"
                      placeholder="https://www.linkedin.com/in/usuario"
                      className={INPUT}
                    />
                  </div>
                  {/* Con aviso el puesto es el de la búsqueda y viaja fijo; sin aviso
                      (postulación espontánea) se escribe a mano. */}
                  {!locked && (
                    <div className="sm:col-span-2">
                      <label htmlFor="cm-puesto" className="text-sm font-medium">
                        {f.position} <RequiredMark />
                      </label>
                      <input
                        id="cm-puesto"
                        name="puesto"
                        type="text"
                        required
                        defaultValue={options.puesto}
                        maxLength={160}
                        placeholder={
                          es ? "Ej.: Desarrollador/a Full Stack" : "e.g. Full Stack Developer"
                        }
                        className={INPUT}
                      />
                    </div>
                  )}
                  {locked && <input type="hidden" name="puesto" value={options.puesto} />}
                  <div className="sm:col-span-2">
                    <label htmlFor="cm-cv" className="text-sm font-medium">
                      {f.resume} <RequiredMark />
                    </label>
                    <input
                      id="cm-cv"
                      name="cv"
                      type="file"
                      required
                      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="mt-2 w-full rounded-lg border border-input bg-card px-4 py-2.5 text-sm file:mr-4 file:rounded-full file:border-0 file:bg-primary file:px-4 file:py-2 file:text-xs file:font-semibold file:text-primary-foreground"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      {c.contact.applicationErrors.cvRequired}
                    </p>
                  </div>
                </>
              )}

              {type === "consulta" && (
                <>
                  <div>
                    <label htmlFor="cm-empresa" className="text-sm font-medium">
                      {f.company}
                    </label>
                    <input
                      id="cm-empresa"
                      name="empresa"
                      type="text"
                      autoComplete="organization"
                      placeholder={es ? "Nombre de tu empresa" : "Your company name"}
                      className={INPUT}
                    />
                  </div>
                  <div>
                    <label htmlFor="cm-telefono" className="text-sm font-medium">
                      {f.phone} <RequiredMark />
                    </label>
                    <input
                      id="cm-telefono"
                      name="telefono"
                      type="tel"
                      required
                      autoComplete="tel"
                      placeholder="+54 9 351 123 4567"
                      className={INPUT}
                    />
                  </div>
                </>
              )}

              <div className="sm:col-span-2">
                <label htmlFor="cm-mensaje" className="text-sm font-medium">
                  {f.message}
                </label>
                <textarea
                  id="cm-mensaje"
                  name="mensaje"
                  rows={6}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={
                    type === "postulante"
                      ? es
                        ? "Contanos por qué te interesa"
                        : "Tell us why you're interested"
                      : es
                        ? "Contanos en qué podemos ayudarte"
                        : "Tell us how we can help"
                  }
                  className={`${INPUT} min-h-36 resize-y`}
                />
              </div>
              {type === "postulante" && (
                <label className="flex cursor-pointer items-start gap-3 text-sm sm:col-span-2">
                  {/* Casilla propia (rojo con tilde blanca) en lugar de la del navegador; el input real sigue
                      presente (accesible por teclado y con validación `required`). */}
                  <input
                    type="checkbox"
                    name="consentimiento"
                    value="true"
                    required
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-white/30 bg-card text-transparent transition-colors peer-checked:border-primary peer-checked:bg-primary peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-primary/60 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background"
                  >
                    <svg
                      viewBox="0 0 16 16"
                      className="h-3.5 w-3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M3 8.5l3.2 3.2L13 4.8" />
                    </svg>
                  </span>
                  <span>
                    {f.consent} <RequiredMark />
                  </span>
                </label>
              )}
              <p className="text-xs text-muted-foreground sm:col-span-2">
                {c.contact.requiredNote}
              </p>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full rounded-full bg-primary px-7 py-3.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-brand-dark hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {sending
                    ? c.contact.submitting
                    : type === "postulante"
                      ? c.careers.applySubmitLabel
                      : c.contact.submit}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
