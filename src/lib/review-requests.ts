import type { AeroparqueReservation, PrismaClient } from "@prisma/client";

/**
 * Reservas web cuyo cliente ya retiró el auto: a quién le mandamos UN mail
 * pidiendo la reseña en Google.
 *
 * "Retiró el auto" =
 *  - si el escáner registró el retiro (checkedOutAt), ese momento;
 *  - si no hay registro de salida, la fecha de retiro reservada (endDate).
 * Califica si ese momento fue hace entre 1 y 7 días, y además:
 *  - es de la web (código KP-) y tiene mail,
 *  - está completada, en sede o confirmada (nunca cancelada, con pedido de
 *    cancelación o extensión, sin pagar ni con el pago en revisión),
 *  - las notas no hablan de cancelación, reembolso, pago duplicado o con
 *    monto distinto, ni reclamo
 *    (no hay un campo propio para eso: los pedidos y cambios quedan en notas),
 *  - todavía no se le mandó este mail,
 *  - ese mail no recibió un pedido de reseña en los últimos 60 días.
 * Si el mismo mail tiene varias reservas que califican, va sólo la del
 * retiro más reciente.
 */

export const REVIEW_MIN_AGE_MS = 24 * 60 * 60 * 1000; // 1 día
export const REVIEW_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 días
const SAME_EMAIL_COOLDOWN_MS = 60 * 24 * 60 * 60 * 1000; // 60 días

const RETIRED_STATUSES = ["completed", "checked_in", "confirmed"];
// Pedidos de cancelación (aunque se hayan resuelto), reembolsos, pagos
// duplicados o con monto distinto, y reclamos: no les pedimos reseña.
const PROBLEM_NOTES =
  /reembols|devoluci[oó]n|devolver|cancelaci|reclamo|queja|duplicado|monto distinto|contracargo/i;

/** Cuándo retiró el auto: el escaneo de salida si existe; si no, el retiro reservado. */
export function pickupMoment(r: Pick<AeroparqueReservation, "checkedOutAt" | "endDate">): Date {
  return r.checkedOutAt ?? r.endDate;
}

export async function findReviewRequestReservations(
  prisma: PrismaClient,
  now: Date = new Date()
): Promise<AeroparqueReservation[]> {
  const from = new Date(now.getTime() - REVIEW_MAX_AGE_MS);
  const to = new Date(now.getTime() - REVIEW_MIN_AGE_MS);

  const candidates = await prisma.aeroparqueReservation.findMany({
    where: {
      externalOrderId: { startsWith: "KP-" },
      status: { in: RETIRED_STATUSES },
      reviewEmailSentAt: null,
      email: { not: null },
      OR: [
        { checkedOutAt: { gte: from, lte: to } },
        { checkedOutAt: null, endDate: { gte: from, lte: to } },
      ],
    },
  });

  // Retiro más reciente primero.
  candidates.sort((a, b) => pickupMoment(b).getTime() - pickupMoment(a).getTime());

  const result: AeroparqueReservation[] = [];
  const seenEmails = new Set<string>();

  for (const r of candidates) {
    const email = (r.email || "").trim();
    if (!email) continue;
    if (r.notes && PROBLEM_NOTES.test(r.notes)) continue;
    const key = email.toLowerCase();
    if (seenEmails.has(key)) continue;
    seenEmails.add(key);

    const recentlyAsked = await prisma.aeroparqueReservation.count({
      where: {
        email: { equals: email, mode: "insensitive" },
        reviewEmailSentAt: { gte: new Date(now.getTime() - SAME_EMAIL_COOLDOWN_MS) },
      },
    });
    if (recentlyAsked > 0) continue;

    result.push(r);
  }

  return result;
}
