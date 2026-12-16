// Mensaje claro para el visitante cuando el envío del formulario falla porque faltan o son inválidos datos
// (en vez del aviso genérico, que no le dice qué corregir).
const ETIQUETAS: Record<string, { es: string; en: string }> = {
  nombre: { es: "nombre", en: "first name" },
  apellido: { es: "apellido", en: "last name" },
  email: { es: "email", en: "email" },
  telefono: { es: "teléfono", en: "phone" },
  pais: { es: "país", en: "country" },
  puesto: { es: "puesto de interés", en: "position" },
  cv: { es: "currículum", en: "résumé" },
  consentimiento: { es: "consentimiento", en: "consent" },
  empresa: { es: "empresa", en: "company" },
};

const PREFIJO = "Faltan campos obligatorios: ";

/** Si el error es de campos faltantes, devuelve el aviso con la lista; si no, null. */
export function mensajeDeCamposFaltantes(error: unknown, es: boolean): string | null {
  const texto = error instanceof Error ? error.message : "";
  if (!texto.startsWith(PREFIJO)) return null;
  const campos = [
    ...new Set(
      texto
        .slice(PREFIJO.length)
        .split(",")
        .map((c) => c.trim()),
    ),
  ]
    .filter(Boolean)
    .map((c) => ETIQUETAS[c]?.[es ? "es" : "en"] ?? c);
  if (!campos.length) return null;
  return es
    ? `Revisá estos datos y volvé a enviar: ${campos.join(", ")}.`
    : `Please check these fields and send again: ${campos.join(", ")}.`;
}
