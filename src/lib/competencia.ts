/**
 * Relevamiento mensual de precios de la competencia.
 *
 * Los datos viven en src/data/competencia-precios.json: un relevamiento por mes,
 * nunca se pisa uno viejo (así se ve cómo se mueve el mercado). Lo actualiza la
 * tarea mensual con un PR; el panel sólo lo lee.
 *
 * Nuestro precio NO se guarda acá: el panel lo calcula en el momento con la
 * tarifa vigente, la misma cuenta con la que cobra la web.
 */
import data from "@/data/competencia-precios.json";

export const ESTADIAS = [1, 3, 7, 14] as const;
export type Estadia = (typeof ESTADIAS)[number];

export type DestinoBench = "aeroparque" | "cruceros";

export interface PrecioCompetidor {
  competidor: string;
  producto: string;
  destino: DestinoBench;
  incluyeTraslado: boolean;
  tipo: "valet" | "autoservicio" | "satelite";
  cubierto: boolean | null;
  precio1d: number | null;
  precio3d: number | null;
  precio7d: number | null;
  precio14d: number | null;
  metodo: string;
  fuente: string;
  visto: string;
  nota?: string;
}

export interface Relevamiento {
  /** Mes relevado, AAAA-MM. */
  mes: string;
  /** Día en que se tomaron los precios, AAAA-MM-DD. */
  fecha: string;
  items: PrecioCompetidor[];
}

export function relevamientos(): Relevamiento[] {
  const list = (data as { relevamientos: Relevamiento[] }).relevamientos ?? [];
  return [...list].sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export function precioDe(item: PrecioCompetidor, dias: Estadia): number | null {
  const key = `precio${dias}d` as const;
  const v = item[key];
  return typeof v === "number" && v > 0 ? v : null;
}

/** Diferencia porcentual de ellos contra nosotros: +20 = ellos cobran 20 % más. */
export function difPct(ellos: number | null, nosotros: number | null): number | null {
  if (!ellos || !nosotros) return null;
  return Math.round(((ellos - nosotros) / nosotros) * 100);
}

export function mediana(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}
