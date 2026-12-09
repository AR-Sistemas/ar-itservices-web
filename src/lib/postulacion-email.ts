/**
 * Email de respaldo de una postulación (se manda a RRHH solo cuando AR Recruiting no pudo recibirla).
 *
 * Pensado para leerse en diez segundos: qué puesto, quién es, cómo contactarlo y qué hacer. Es HTML con tablas y
 * estilos inline (lo que soportan los clientes de correo, Outlook incluido) más una versión de texto plano.
 * Todo texto escrito por la persona se escapa: nunca se inserta tal cual en el HTML.
 */

const BRAND_RED = "#ff000d";
const INK = "#232234";
const MUTED = "#706f6f";
const FONT = "Arial, Helvetica, sans-serif";

export interface PostulacionEmailDatos {
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  puesto: string;
  mensaje: string;
  pais: string;
  provincia: string;
  localidad: string;
  linkedin: string;
  avisoId: string;
  cvNombre: string | null;
}

function escapar(valor: string): string {
  return valor
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Solo se enlazan URLs http(s): un `javascript:` pegado en LinkedIn nunca se vuelve un enlace. */
function urlSegura(valor: string): string | null {
  const limpio = valor.trim();
  if (!limpio) return null;
  const conEsquema = /^https?:\/\//i.test(limpio) ? limpio : `https://${limpio}`;
  try {
    const u = new URL(conEsquema);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function ubicacion(d: PostulacionEmailDatos): string {
  return [d.localidad, d.provincia, d.pais].filter(Boolean).join(", ");
}

function nombreCompleto(d: PostulacionEmailDatos): string {
  return [d.nombre, d.apellido].filter(Boolean).join(" ");
}

export function asuntoPostulacion(d: PostulacionEmailDatos): string {
  const quien = nombreCompleto(d) || "sin nombre";
  const que = d.puesto || "postulación espontánea";
  // Sin saltos de línea: el asunto sale de datos escritos por el visitante.
  return `Postulación (sin cargar en AR Recruiting): ${quien} · ${que}`
    .replace(/[\r\n]+/g, " ")
    .slice(0, 200);
}

export function textoPostulacion(d: PostulacionEmailDatos): string {
  const origen = d.avisoId
    ? `Búsqueda (aviso): ${d.puesto || "—"} · https://ar-itservices.com/aviso/${encodeURIComponent(d.avisoId)}`
    : `Envío espontáneo (Trabajá con nosotros) · Puesto de interés: ${d.puesto || "—"}`;
  return [
    "AR Recruiting no estaba disponible: esta postulación NO quedó cargada. Cargala a mano.",
    "",
    origen,
    "",
    `Nombre: ${nombreCompleto(d) || "—"}`,
    `Email: ${d.email || "—"}`,
    `Teléfono: ${d.telefono || "—"}`,
    `Ubicación: ${ubicacion(d) || "—"}`,
    `LinkedIn: ${d.linkedin || "—"}`,
    `CV adjunto: ${d.cvNombre ?? "no se adjuntó"}`,
    "",
    "Mensaje:",
    d.mensaje || "(sin mensaje)",
  ].join("\n");
}

function fila(etiqueta: string, valorHtml: string): string {
  return `<tr>
<td style="padding:8px 12px 8px 0;font:600 13px ${FONT};color:${MUTED};white-space:nowrap;vertical-align:top;">${escapar(etiqueta)}</td>
<td style="padding:8px 0;font:14px ${FONT};color:${INK};vertical-align:top;">${valorHtml}</td>
</tr>`;
}

export function htmlPostulacion(d: PostulacionEmailDatos): string {
  const nombre = nombreCompleto(d) || "Sin nombre";
  const linkedin = urlSegura(d.linkedin);
  const avisoUrl = d.avisoId
    ? `https://ar-itservices.com/aviso/${encodeURIComponent(d.avisoId)}`
    : null;
  const origen = d.avisoId
    ? `Postulación a la búsqueda <strong>${escapar(d.puesto || "—")}</strong>${
        avisoUrl ? ` (<a href="${avisoUrl}" style="color:${BRAND_RED};">ver aviso</a>)` : ""
      }`
    : `Envío espontáneo de «Trabajá con nosotros». Puesto de interés: <strong>${escapar(d.puesto || "—")}</strong>`;
  const vacio = `<span style="color:${MUTED};">—</span>`;
  const filas = [
    fila(
      "Email",
      d.email
        ? `<a href="mailto:${escapar(d.email)}" style="color:${BRAND_RED};">${escapar(d.email)}</a>`
        : vacio,
    ),
    fila("Teléfono", d.telefono ? escapar(d.telefono) : vacio),
    fila("Ubicación", ubicacion(d) ? escapar(ubicacion(d)) : vacio),
    fila(
      "LinkedIn",
      linkedin
        ? `<a href="${escapar(linkedin)}" style="color:${BRAND_RED};">${escapar(d.linkedin)}</a>`
        : d.linkedin
          ? escapar(d.linkedin)
          : vacio,
    ),
    fila("CV", d.cvNombre ? `${escapar(d.cvNombre)} (adjunto)` : "No se adjuntó"),
  ].join("");

  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:0;background:#f4f4f6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f6;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;">
<tr><td style="background:${BRAND_RED};padding:14px 24px;font:700 13px ${FONT};color:#ffffff;letter-spacing:0.04em;">NUEVA POSTULACIÓN · SIN CARGAR EN AR RECRUITING</td></tr>
<tr><td style="padding:24px 24px 8px 24px;">
<h1 style="margin:0 0 6px 0;font:700 22px ${FONT};color:${INK};">${escapar(nombre)}</h1>
<p style="margin:0;font:14px ${FONT};color:${MUTED};">${origen}</p>
</td></tr>
<tr><td style="padding:8px 24px 0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e6e6ea;margin-top:12px;">${filas}</table></td></tr>
<tr><td style="padding:8px 24px 0 24px;">
<p style="margin:12px 0 4px 0;font:600 13px ${FONT};color:${MUTED};">Mensaje</p>
<p style="margin:0;font:14px/1.5 ${FONT};color:${INK};white-space:pre-wrap;">${escapar(d.mensaje || "(sin mensaje)")}</p>
</td></tr>
<tr><td style="padding:20px 24px 24px 24px;">
<p style="margin:0;padding:12px 14px;background:#fff4f4;border-left:3px solid ${BRAND_RED};font:13px/1.5 ${FONT};color:${INK};">AR Recruiting no estaba disponible cuando llegó este envío, por eso llega por email. Cargá al candidato a mano en AR Recruiting.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
