// Limitador de frecuencia en memoria (ventana deslizante), sin dependencias. Lo usa el formulario de contacto del sitio
// (el límite que manda es el del hub, que sí vive en un solo proceso) para que nadie pueda cargar su CV mil veces ni inundar la base.
//
// En memoria significa por proceso: alcanza para esta app (un solo contenedor `app`); si algún día hubiera varias
// réplicas, el tope real sería N veces mayor y habría que pasarlo a la base. El mapa está acotado para que un
// atacante que rota claves (IP, email) no pueda agotar la memoria.

export type ResultadoLimite = { ok: true } | { ok: false; reintentarEnSeg: number };

export type Limitador = {
  /** Registra un intento para `clave` y dice si entra en el cupo. Un intento rechazado NO suma. */
  consumir: (clave: string, ahora?: number) => ResultadoLimite;
  /** Cuántos intentos vigentes tiene `clave` (para pruebas y registros). */
  usados: (clave: string, ahora?: number) => number;
};

const MAX_CLAVES = 20_000;

export function crearLimitador(opciones: { ventanaMs: number; max: number }): Limitador {
  const { ventanaMs, max } = opciones;
  const intentos = new Map<string, number[]>();

  const vigentes = (clave: string, ahora: number): number[] => {
    const lista = (intentos.get(clave) ?? []).filter((t) => ahora - t < ventanaMs);
    if (lista.length) intentos.set(clave, lista);
    else intentos.delete(clave);
    return lista;
  };

  // Al pasar el tope se descarta el 10 % más viejo (orden de inserción) de una vez: así el costo se reparte y una
  // ráfaga de claves distintas no vuelve cuadrático cada intento.
  const purgar = () => {
    let sobrantes = intentos.size - Math.floor(MAX_CLAVES * 0.9);
    for (const clave of intentos.keys()) {
      if (sobrantes-- <= 0) break;
      intentos.delete(clave);
    }
  };

  return {
    consumir(clave, ahora = Date.now()) {
      const lista = vigentes(clave, ahora);
      if (lista.length >= max) {
        const reintentarEnSeg = Math.max(
          1,
          Math.ceil((ventanaMs - (ahora - (lista[0] ?? ahora))) / 1000),
        );
        return { ok: false, reintentarEnSeg };
      }
      lista.push(ahora);
      intentos.set(clave, lista);
      if (intentos.size > MAX_CLAVES) purgar();
      return { ok: true };
    },
    usados(clave, ahora = Date.now()) {
      return vigentes(clave, ahora).length;
    },
  };
}

/** Lee un entero positivo de una variable de entorno; si falta o es inválido, usa el valor por defecto. */
export function enteroDeEntorno(nombre: string, porDefecto: number): number {
  const crudo = process.env[nombre]?.trim();
  // Una variable vacía (p. ej. `${VAR:-}` en Compose) significa «sin configurar», no «cero».
  if (!crudo) return porDefecto;
  const n = Number(crudo);
  return Number.isInteger(n) && n >= 0 ? n : porDefecto;
}
