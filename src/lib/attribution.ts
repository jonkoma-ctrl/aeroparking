/**
 * De dónde vino el cliente: identificadores de clic y UTMs de la URL de entrada.
 * Se guardan 90 días en el navegador (gana el último anuncio que trajo al
 * cliente) y viajan con la reserva, para poder atribuir el pago a la campaña.
 */
export const ATTRIBUTION_KEYS = [
  "gclid",
  "gbraid",
  "wbraid",
  "fbclid",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  // Sitio desde el que llegó sin UTMs (sólo el dominio: google.com, instagram.com…)
  "ref",
] as const;

export type Attribution = Partial<Record<(typeof ATTRIBUTION_KEYS)[number], string>>;

const STORAGE_KEY = "kp_attribution";
const TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_LENGTH = 512;

/** Deja sólo las claves conocidas, como texto corto. Lo usa también el servidor. */
export function sanitizeAttribution(input: unknown): Attribution | null {
  if (!input || typeof input !== "object") return null;
  const source = input as Record<string, unknown>;
  const clean: Attribution = {};
  for (const key of ATTRIBUTION_KEYS) {
    const value = source[key];
    if (typeof value === "string" && value.trim() && value.length <= MAX_LENGTH) {
      clean[key] = value.trim();
    }
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

/** Dominio externo del referrer (sin www.), o undefined si es el propio sitio o no hay. */
export function externalReferrerHost(referrer: string, ownHost: string): string | undefined {
  try {
    if (!referrer) return undefined;
    const host = new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
    const own = ownHost.replace(/^www\./, "").toLowerCase();
    if (!host || host === own || host.endsWith(`.${own}`)) return undefined;
    // Vuelta desde Mercado Pago después de pagar: no es de dónde vino el cliente.
    if (/(^|\.)mercadopago\.|(^|\.)mercadolibre\./.test(host)) return undefined;
    return host.slice(0, 120);
  } catch {
    return undefined;
  }
}

export function captureAttribution(search: string, referrer = "", ownHost = ""): void {
  try {
    const params = new URLSearchParams(search);
    const found = sanitizeAttribution(Object.fromEntries(params.entries()));
    if (found) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ at: Date.now(), data: found }));
      return;
    }
    // Sin UTMs: guardamos el sitio de origen sólo si no hay ya un anuncio
    // vigente (una visita orgánica posterior no le saca el mérito al anuncio).
    const ref = externalReferrerHost(referrer, ownHost);
    if (ref && !readAttributionEntry()) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ at: Date.now(), data: { ref } }));
    }
  } catch {
    // Sin almacenamiento disponible: la reserva sigue, sin atribución.
  }
}

/** La atribución guardada y cuándo se capturó (ms), o null si no hay o venció. */
export function readAttributionEntry(): { at: number; data: Attribution } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; data?: unknown };
    if (!parsed.at || Date.now() - parsed.at > TTL_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    const data = sanitizeAttribution(parsed.data);
    return data ? { at: parsed.at, data } : null;
  } catch {
    return null;
  }
}

export function readAttribution(): Attribution | null {
  return readAttributionEntry()?.data ?? null;
}

export function clearAttribution(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nada que limpiar.
  }
}
