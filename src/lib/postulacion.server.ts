/**
 * Envío de postulaciones a AR Recruiting (POST /api/postulaciones en talent-insights-hub).
 *
 * Lo usan los dos formularios del sitio: «Postularme» de un aviso (con `aviso_id`) y la postulación
 * espontánea de «Trabajá con nosotros» (sin `aviso_id`). Sale solo desde el servidor, con la misma clave
 * compartida del feed de avisos (AVISOS_API_URL / AVISOS_API_KEY), nunca desde el navegador.
 *
 * El hub vuelve a validar todo y es idempotente (mismo email, mismo CV, una sola postulación por búsqueda),
 * así que reintentar un envío incierto no duplica nada.
 */

const TIMEOUT_MS = 20_000;

export type EnvioHub =
  | { ok: true }
  /** Datos inválidos (422): `errores` por campo. */
  | { ok: false; motivo: "invalido"; errores: Record<string, string> }
  /** La búsqueda ya no está publicada (409). */
  | { ok: false; motivo: "aviso_no_disponible" }
  /** Demasiados envíos de esta persona o del sitio (429): NO se cae al mail, sería saltearse el límite. */
  | { ok: false; motivo: "limite" }
  /** El hub no respondió o falló (red, 5xx, clave rechazada): el llamador cae al mail. */
  | { ok: false; motivo: "no_disponible" };

function destino(ip: string | null): { url: string; headers: Record<string, string> } {
  const base = (process.env["AVISOS_API_URL"] ?? "http://localhost:8080").replace(/\/+$/, "");
  const headers: Record<string, string> = { accept: "application/json" };
  const bypass = process.env["AVISOS_BYPASS_SECRET"];
  if (bypass) headers["x-vercel-protection-bypass"] = bypass;
  const key = process.env["AVISOS_API_KEY"];
  if (key) headers["x-site-key"] = key;
  // IP real del visitante: el hub limita por IP y desde acá siempre llegaría la del servidor del sitio.
  if (ip) headers["x-client-ip"] = ip;
  return { url: `${base}/api/postulaciones`, headers };
}

export async function enviarPostulacionAlHub(
  form: FormData,
  ip: string | null = null,
): Promise<EnvioHub> {
  const { url, headers } = destino(ip);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return { ok: true };
    if (res.status === 422) {
      const body = (await res.json().catch(() => ({}))) as { errores?: Record<string, string> };
      return { ok: false, motivo: "invalido", errores: body.errores ?? {} };
    }
    if (res.status === 409) return { ok: false, motivo: "aviso_no_disponible" };
    if (res.status === 429) return { ok: false, motivo: "limite" };
    if (res.status === 401) {
      console.error(
        "[postulacion] el hub rechazó la clave (401): revisar AVISOS_API_KEY / PUBLIC_SITE_API_KEY",
      );
    } else {
      console.error(`[postulacion] el hub respondió ${res.status}`);
    }
    return { ok: false, motivo: "no_disponible" };
  } catch (error) {
    console.error("[postulacion] no se pudo contactar al hub", error);
    return { ok: false, motivo: "no_disponible" };
  }
}
