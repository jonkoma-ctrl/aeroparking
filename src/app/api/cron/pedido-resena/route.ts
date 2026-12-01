import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { formatDate, formatMomentDate } from "@/lib/utils";
import { findReviewRequestReservations } from "@/lib/review-requests";
import { buildGoogleReviewEmail, getGoogleReviewEmailSubject } from "@/lib/email-templates";

export const dynamic = "force-dynamic";

/**
 * GET /api/cron/pedido-resena — una vez por día, 12:00 ART (ver vercel.json).
 *
 * Al cliente que ya retiró el auto le manda UN mail "¿Cómo te fue con
 * KingPark?" con el botón para dejar la reseña en Google (ver
 * lib/review-requests para quién califica).
 *
 * Corrida en seco salvo que estén las dos: GOOGLE_REVIEW_URL (el link de la
 * ficha) y REVIEW_EMAILS_ENABLED = "1". En seco sólo loguea los códigos KP a
 * los que les mandaría. En los logs nunca van nombres ni mails.
 *
 * Idempotente: marca reviewEmailSentAt ANTES de mandar (sólo si sigue en
 * null); si el envío falla, la vuelve a null para reintentar mañana.
 * Vercel manda Authorization: Bearer $CRON_SECRET.
 */
const CRON_SECRET = process.env.CRON_SECRET;

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!CRON_SECRET || auth !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const reviewUrl = (process.env.GOOGLE_REVIEW_URL || "").trim();
  const enabled = process.env.REVIEW_EMAILS_ENABLED === "1" && /^https:\/\//.test(reviewUrl);
  const now = new Date();
  const candidates = await findReviewRequestReservations(prisma, now);
  const codes = candidates.map((r) => r.externalOrderId);

  if (!enabled) {
    const why = !reviewUrl
      ? "falta GOOGLE_REVIEW_URL"
      : !/^https:\/\//.test(reviewUrl)
        ? "GOOGLE_REVIEW_URL no es https"
        : 'REVIEW_EMAILS_ENABLED no es "1"';
    console.log(
      `[cron/pedido-resena] EN SECO (${why}): mandaría ${codes.length} mail(s): ${codes.join(", ") || "ninguno"}`
    );
    return NextResponse.json({ ok: true, dryRun: true, reason: why, wouldSend: codes });
  }

  const sent: string[] = [];
  const failed: string[] = [];
  const skipped: string[] = [];

  for (const r of candidates) {
    // Marcar primero: si dos corridas se pisan, sólo una gana.
    const claim = await prisma.aeroparqueReservation.updateMany({
      where: { id: r.id, reviewEmailSentAt: null },
      data: { reviewEmailSentAt: new Date() },
    });
    if (claim.count === 0) {
      skipped.push(r.externalOrderId);
      continue;
    }
    try {
      await sendEmail({
        to: r.email as string,
        logLabel: r.externalOrderId,
        subject: getGoogleReviewEmailSubject(),
        html: buildGoogleReviewEmail({
          firstName: r.customerName.trim().split(/\s+/)[0] || "",
          reviewUrl,
          // El escaneo de salida es un momento real (hora argentina); el
          // retiro reservado se muestra igual que en los demás mails.
          pickupDate: r.checkedOutAt ? formatMomentDate(r.checkedOutAt) : formatDate(r.endDate),
        }),
      });
      sent.push(r.externalOrderId);
    } catch (err) {
      // Sin el mensaje del error: puede traer la dirección del cliente.
      console.error(
        `[cron/pedido-resena] falló el envío de ${r.externalOrderId}:`,
        err instanceof Error ? err.name : "error"
      );
      await prisma.aeroparqueReservation
        .update({ where: { id: r.id }, data: { reviewEmailSentAt: null } })
        .catch(() => {});
      failed.push(r.externalOrderId);
    }
  }

  console.log(
    `[cron/pedido-resena] enviados: ${sent.join(", ") || "ninguno"} · fallidos: ${failed.join(", ") || "ninguno"}`
  );
  return NextResponse.json({ ok: true, dryRun: false, sent, failed, skipped });
}
