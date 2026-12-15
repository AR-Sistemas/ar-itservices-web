import { createServerFn } from "@tanstack/react-start";
import { Resend } from "resend";
import { enviarPostulacionAlHub } from "@/lib/postulacion.server";
import { PAISES_POSTULACION } from "@/lib/paises";
import {
  asuntoPostulacion,
  htmlPostulacion,
  textoPostulacion,
  type PostulacionEmailDatos,
} from "@/lib/postulacion-email";
import { crearLimitador, enteroDeEntorno } from "@/lib/rate-limit";
import { getRequestIP } from "@tanstack/react-start/server";

/**
 * Envía el formulario de #contacto por mail vía Resend (API HTTP — a
 * diferencia de SMTP crudo, funciona sin importar dónde termine
 * desplegado el sitio). El destinatario depende del tipo de consulta
 * elegido en el formulario (pedido de gerencia, sept. 2026):
 *  - "empresa"    -> arconsultores@arconsultores.com.ar
 *  - "postulante" -> rrhh@arconsultores.com.ar
 *  - "consulta"   -> arconsultores@arconsultores.com.ar
 *
 * Requiere la env var RESEND_API_KEY en el servidor (nunca con prefijo
 * VITE_, que la expondría al bundle del cliente).
 *
 * Anti-spam (pedido de gerencia, sept. 2026): sin captcha de terceros (no
 * hacía falta sumar otra cuenta/servicio para esto), dos chequeos simples
 * del lado del servidor que filtran la enorme mayoría de bots de spam:
 *  - Honeypot: un campo oculto para humanos (CSS) que los bots que
 *    autocompletan todo el formulario sí llenan.
 *  - Trampa de tiempo: un bot que llena y manda el formulario en menos de
 *    ~1.5s no es una persona escribiendo. El timestamp de inicio lo manda
 *    el cliente, pero se valida contra el reloj del servidor.
 * En ambos casos se responde como si el envío fuera exitoso (sin mandar
 * el mail) para no darle pistas al bot de que fue detectado.
 */

const RECIPIENTS: Record<string, string> = {
  empresa: "arconsultores@arconsultores.com.ar",
  postulante: "rrhh@arconsultores.com.ar",
  consulta: "arconsultores@arconsultores.com.ar",
};

const FROM_ADDRESS = "Sitio AR IT Services <no-responder@arconsultores.com.ar>";

const MIN_FILL_TIME_MS = 1500;

// Tope de envíos por visitante. Es un freno de mejor esfuerzo (el sitio puede correr en funciones sin estado);
// el límite que manda para las postulaciones es el de AR Recruiting, que recibe la IP en `x-client-ip`.
const limitePorHora = crearLimitador({
  ventanaMs: 3_600_000,
  max: enteroDeEntorno("CONTACTO_LIMITE_HORA", 8),
});
const limitePorDia = crearLimitador({
  ventanaMs: 24 * 3_600_000,
  max: enteroDeEntorno("CONTACTO_LIMITE_DIA", 20),
});

// Límites validados en el servidor (los `accept`/`required` del formulario solo
// valen para el navegador y se saltean con un POST directo).
const MAX_FIELD_LENGTH = 200;
const MAX_MESSAGE_LENGTH = 5000;
// Vercel corta los requests a ~4.5 MB; dejamos margen para el resto del form.
const MAX_CV_BYTES = 4 * 1024 * 1024;
const CV_EXTENSIONS = [".pdf", ".docx"];
const POSTULANTE_TELEFONO_RE = /^[+()\-.\s\d]{6,40}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function buildBody(data: ContactFormData) {
  const lines = [
    `Tipo de consulta: ${data.contactType}`,
    `Nombre: ${data.nombre || "—"}`,
    data.original?.get("apellido") && `Apellido: ${String(data.original.get("apellido"))}`,
    data.original?.get("pais") &&
      `Ubicación: ${[data.original.get("localidad"), data.original.get("provincia"), data.original.get("pais")].filter(Boolean).join(", ")}`,
    data.original?.get("linkedin") && `LinkedIn: ${String(data.original.get("linkedin"))}`,
    `Email: ${data.email || "—"}`,
    data.empresa && `Empresa: ${data.empresa}`,
    data.telefono && `Teléfono: ${data.telefono}`,
    data.tipo && `Tipo de proyecto: ${data.tipo}`,
    data.puesto && `Puesto: ${data.puesto}`,
    // Cuando la postulación viene de una búsqueda del feed, el id permite
    // cruzarla contra el aviso en AR Recruiting. Vacío = espontánea.
    data.avisoId && `Aviso (AR Recruiting): ${data.avisoId}`,
    data.producto && `Producto de interés: ${data.producto}`,
    "",
    "Mensaje:",
    data.mensaje || "(sin mensaje)",
  ].filter((line): line is string => Boolean(line));
  return lines.join("\n");
}

interface ContactFormData {
  contactType: string;
  nombre: string;
  email: string;
  empresa: string;
  telefono: string;
  tipo: string;
  puesto: string;
  producto: string;
  mensaje: string;
  cv: File | null;
  avisoId: string;
  /** FormData original: la postulación se reenvía tal cual a AR Recruiting, que vuelve a validar. */
  original: FormData | null;
  isLikelyBot: boolean;
}

/** IP del visitante según el proxy (Vercel/Cloudflare ponen `x-forwarded-for`); null si no se puede saber. */
function clienteIp(): string | null {
  try {
    const ip = getRequestIP({ xForwardedFor: true });
    return ip && /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : null;
  } catch {
    return null;
  }
}

export const sendContactEmail = createServerFn({ method: "POST" })
  .validator((data: unknown): ContactFormData => {
    if (!(data instanceof FormData)) {
      throw new Error("Se esperaba FormData");
    }
    const get = (key: string) => (data.get(key)?.toString() ?? "").trim();
    const cv = data.get("cv");

    // Honeypot: nombre pensado para que los bots que rellenan "todo" un
    // formulario lo completen (ver el input oculto en el form). Cualquier
    // valor acá es señal de bot.
    const honeypot = get("sitio_web");
    const startedAt = Number(get("formStartedAt"));
    const fillTime = Number.isFinite(startedAt) ? Date.now() - startedAt : 0;
    const isLikelyBot =
      honeypot !== "" || !Number.isFinite(startedAt) || fillTime < MIN_FILL_TIME_MS;

    const shortFields = ["nombre", "email", "empresa", "telefono", "tipo", "puesto", "aviso_id"];
    if (shortFields.some((k) => get(k).length > MAX_FIELD_LENGTH)) {
      throw new Error("Campo demasiado largo");
    }
    if (get("mensaje").length > MAX_MESSAGE_LENGTH) {
      throw new Error("Mensaje demasiado largo");
    }
    if (get("email") && !EMAIL_RE.test(get("email"))) {
      throw new Error("Email inválido");
    }
    if (cv instanceof File && cv.size > 0) {
      const name = cv.name.toLowerCase();
      if (cv.size > MAX_CV_BYTES || !CV_EXTENSIONS.some((ext) => name.endsWith(ext))) {
        throw new Error("Archivo no permitido");
      }
    }

    // Campos obligatorios (el formulario ya los exige; acá se vuelve a comprobar).
    const type = get("contactType") || "consulta";
    const missing: string[] = [];
    const need = (key: string) => {
      if (!get(key)) missing.push(key);
    };
    need("nombre");
    need("email");
    need("telefono");
    if (type === "empresa") {
      need("empresa");
    } else if (type === "postulante") {
      // Estos campos garantizan que lo que se carga en AR Recruiting quede consistente
      // (el hub vuelve a validarlos: ver src/lib/public-postulacion.server.ts allá).
      need("apellido");
      need("pais");
      if (!get("aviso_id")) need("puesto");
      if (!(PAISES_POSTULACION as readonly string[]).includes(get("pais"))) missing.push("pais");
      if (!POSTULANTE_TELEFONO_RE.test(get("telefono"))) missing.push("telefono");
      if (!(cv instanceof File) || cv.size === 0) missing.push("cv");
      if (!["on", "true", "1"].includes(get("consentimiento").toLowerCase()))
        missing.push("consentimiento");
    }
    if (missing.length) {
      throw new Error(`Faltan campos obligatorios: ${missing.join(", ")}`);
    }

    return {
      contactType: type,
      nombre: get("nombre"),
      email: get("email"),
      empresa: get("empresa"),
      telefono: get("telefono"),
      tipo: get("tipo"),
      puesto: get("puesto"),
      producto: get("producto"),
      mensaje: get("mensaje"),
      cv: cv instanceof File && cv.size > 0 ? cv : null,
      avisoId: get("aviso_id"),
      original: type === "postulante" ? data : null,
      isLikelyBot,
    };
  })
  .handler(async ({ data }) => {
    // Cada visitante tiene un tope de envíos por hora y por día (aunque el formulario sea de un tipo distinto).
    // Si no se puede leer la IP no hay a quién atribuirlo: un cupo común «sin-ip» bloquearía a personas distintas
    // a partir del noveno envío, así que en ese caso no se aplica (quedan el honeypot y los topes de AR Recruiting).
    const ip = clienteIp();
    if (ip) {
      for (const limitador of [limitePorHora, limitePorDia]) {
        if (!limitador.consumir(ip).ok) throw new Error("demasiados_envios");
      }
    }

    // Se responde éxito sin enviar nada — no le damos pistas al bot de que
    // fue detectado, para no incentivarlo a adaptarse.
    if (data.isLikelyBot) {
      return { ok: true as const };
    }

    // Postulaciones: se cargan en AR Recruiting (candidato + CV + postulación, sin duplicados) Y el mail a RRHH sale
    // siempre, aunque AR Recruiting responda bien o esté caído. Si el hub rechaza el envío (datos inválidos, búsqueda
    // cerrada o límite) la persona ve el error y NO se manda el mail: tendría que reenviar y llegarían dos.
    let cargadoEnHub = false;
    if (data.contactType === "postulante" && data.original) {
      const envio = await enviarPostulacionAlHub(data.original, ip);
      if (!envio.ok) {
        if (envio.motivo === "aviso_no_disponible") throw new Error("aviso_no_disponible");
        if (envio.motivo === "limite") throw new Error("demasiados_envios");
        if (envio.motivo === "invalido") throw new Error("postulacion_invalida");
        // motivo === "no_disponible": igual sale el mail, que entonces es lo único que queda.
      }
      cargadoEnHub = envio.ok;
    }

    try {
      await enviarMailARrhh(data);
    } catch (error) {
      // Con la postulación ya cargada en AR Recruiting no se le muestra un error a la persona (no se perdió nada y
      // reintentar duplicaría); queda registrado para que se vea. Si no quedó en ningún lado, sí es un error.
      if (!cargadoEnHub) throw error;
      console.error("[contacto] no se pudo mandar el mail de la postulación a RRHH", error);
    }

    return { ok: true as const };
  });

const REINTENTOS_MAIL = 3;
const ESPERA_REINTENTO_MS = 1_500;

/** Manda el mail de contacto/postulación por Resend, con reintentos: un error pasajero no debe perder un mail. */
async function enviarMailARrhh(data: ContactFormData): Promise<void> {
  const apiKey = process.env["RESEND_API_KEY"];
  if (!apiKey) {
    // El detalle queda en el log del servidor; al navegador solo llega un código fijo.
    console.error("[contacto] falta configurar RESEND_API_KEY");
    throw new Error("envio_fallido");
  }

  // En homologación se define CONTACTO_EMAIL_DESTINO y todos los mails llegan a esa casilla en vez de a RRHH.
  // En producción no se define y cada tipo de contacto va a su destinatario.
  const forzado = process.env["CONTACTO_EMAIL_DESTINO"]?.trim();
  const to =
    forzado && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forzado)
      ? forzado
      : (RECIPIENTS[data.contactType] ?? "arconsultores@arconsultores.com.ar");
  const attachments = [];
  if (data.cv) {
    const buffer = Buffer.from(await data.cv.arrayBuffer());
    attachments.push({ filename: data.cv.name, content: buffer });
  }

  // Postulaciones: formato propio, legible de un vistazo. Los demás tipos de consulta no cambian.
  const campo = (k: string) => String(data.original?.get(k) ?? "").trim();
  const postulacion: PostulacionEmailDatos | null =
    data.contactType === "postulante" && data.original
      ? {
          nombre: data.nombre,
          apellido: campo("apellido"),
          email: data.email,
          telefono: data.telefono,
          puesto: data.puesto,
          mensaje: data.mensaje,
          pais: campo("pais"),
          provincia: campo("provincia"),
          localidad: campo("localidad"),
          linkedin: campo("linkedin"),
          avisoId: data.avisoId,
          cvNombre: data.cv?.name ?? null,
        }
      : null;

  const resend = new Resend(apiKey);
  const mensaje = {
    from: FROM_ADDRESS,
    to,
    ...(data.email ? { replyTo: data.email } : {}),
    subject: postulacion
      ? asuntoPostulacion(postulacion)
      : `Nuevo contacto (${data.contactType}) | ${data.nombre || "sin nombre"}`,
    text: postulacion ? textoPostulacion(postulacion) : buildBody(data),
    ...(postulacion ? { html: htmlPostulacion(postulacion) } : {}),
    ...(attachments.length ? { attachments } : {}),
  };

  let ultimoError = "No se pudo enviar el mail.";
  for (let intento = 1; intento <= REINTENTOS_MAIL; intento++) {
    try {
      const { error } = await resend.emails.send(mensaje);
      if (!error) return;
      ultimoError = error.message;
    } catch (error) {
      ultimoError = error instanceof Error ? error.message : String(error);
    }
    if (intento < REINTENTOS_MAIL) {
      await new Promise((r) => setTimeout(r, ESPERA_REINTENTO_MS * intento));
    }
  }
  // El texto de Resend (dominio, claves, límites) es interno: se registra, no se muestra.
  console.error("[contacto] el proveedor de mail rechazó el envío:", ultimoError);
  throw new Error("envio_fallido");
}
