/**
 * Países que acepta AR Recruiting para la ficha de un candidato. Tiene que coincidir con `PAISES_CANDIDATO`
 * de talent-insights-hub (src/lib/paises-candidato.ts): el servidor de allá rechaza cualquier otro valor, y así
 * no aparecen variantes como "argentina" y "Argentina" en la base.
 */
export const PAISES_POSTULACION = [
  "Argentina",
  "Bolivia",
  "Brasil",
  "Chile",
  "Colombia",
  "Costa Rica",
  "Ecuador",
  "El Salvador",
  "España",
  "Estados Unidos",
  "Guatemala",
  "Honduras",
  "México",
  "Nicaragua",
  "Panamá",
  "Paraguay",
  "Perú",
  "Portugal",
  "Reino Unido",
  "República Dominicana",
  "Uruguay",
  "Venezuela",
] as const;
