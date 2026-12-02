/**
 * Origen de una reserva, deducido de lo que ya se guarda: los UTMs y clics de
 * anuncio (`attribution`) y el sitio desde el que llegó. No le pregunta nada al
 * cliente.
 *
 * - Las de AA2000 (código AP-…) son anteriores a la web propia.
 * - Si el visitante rechazó las cookies no se guarda nada: queda "Sin dato".
 */
export type OriginKey =
  | "google_ads"
  | "meta_ads"
  | "google_organico"
  | "instagram"
  | "facebook"
  | "whatsapp"
  | "mail"
  | "otro_sitio"
  | "otra_campana"
  | "sin_dato"
  | "aa2000";

export const ORIGIN_LABELS: Record<OriginKey, string> = {
  google_ads: "Google Ads",
  meta_ads: "Meta Ads",
  google_organico: "Google (sin anuncio)",
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  mail: "Mail",
  otro_sitio: "Otro sitio",
  otra_campana: "Otra campaña",
  sin_dato: "Directo / sin dato",
  aa2000: "AA2000",
};

export interface ReservationOrigin {
  key: OriginKey;
  label: string;
  /** Detalle chico: campaña, dominio o fuente. */
  detail?: string;
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase() : "";
}

function make(key: OriginKey, detail?: string): ReservationOrigin {
  return { key, label: ORIGIN_LABELS[key], ...(detail ? { detail } : {}) };
}

export function getReservationOrigin(r: { externalOrderId: string; attribution: unknown }): ReservationOrigin {
  if (!r.externalOrderId.startsWith("KP-")) return make("aa2000");

  const a = (r.attribution && typeof r.attribution === "object" ? r.attribution : {}) as Record<string, unknown>;
  const source = str(a.utm_source);
  const medium = str(a.utm_medium);
  const campaign = typeof a.utm_campaign === "string" ? a.utm_campaign : undefined;
  const paid = /cpc|ppc|paid|ads?$|display|social_paid|paid_social/.test(medium);

  if (a.gclid || a.gbraid || a.wbraid || (source === "google" && paid)) return make("google_ads", campaign);
  if (["meta", "facebook", "fb", "instagram", "ig"].includes(source) && paid) return make("meta_ads", campaign);
  if (source === "instagram" || source === "ig") return make("instagram", medium || undefined);
  if (source === "facebook" || source === "fb") return make("facebook", medium || undefined);
  if (source === "whatsapp" || source === "wa") return make("whatsapp");
  if (source === "email" || source === "mail" || medium === "email") return make("mail", campaign);
  if (source) return make("otra_campana", source);

  // Clic desde Facebook/Instagram sin UTMs (Meta agrega fbclid a todo link).
  if (a.fbclid) return make("facebook", "link con fbclid");

  const ref = str(a.ref);
  if (ref) {
    if (/(^|\.)google\.|(^|\.)bing\.com$|duckduckgo\.com$|search\.yahoo\.com$/.test(ref)) {
      return make("google_organico", ref);
    }
    if (/instagram\.com$/.test(ref)) return make("instagram");
    if (/facebook\.com$|(^|\.)fb\.com$|fb\.me$/.test(ref)) return make("facebook");
    if (/whatsapp\.com$|wa\.me$/.test(ref)) return make("whatsapp");
    if (/mail\.|outlook\.|gmail\./.test(ref)) return make("mail", ref);
    return make("otro_sitio", ref);
  }
  return make("sin_dato");
}
