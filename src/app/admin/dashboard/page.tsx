import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { BRAND_NAME } from "@/lib/constants";
import { listActiveDestinations } from "@/lib/destinos";
import {
  computeKPIs,
  withDelta,
  groupByDay,
  groupByDestination,
  previousRange,
  type ReservationRow,
} from "@/lib/dashboard-stats";
import { DashboardView, type RecentReservation } from "@/components/admin/DashboardView";
import { formatDate, formatDateTime, getServiceTypeLabel, getStatusLabel } from "@/lib/utils";
import { getReservationOrigin } from "@/lib/reservation-origin";
import { UNPAID_STATUSES } from "@/lib/mp";

export const metadata: Metadata = {
  title: `Admin — Dashboard — ${BRAND_NAME}`,
};

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{
    from?: string;
    to?: string;
    dest?: string;
    status?: string;
  }>;
}

function parseDate(s: string | undefined, fallback: Date): Date {
  if (!s) return fallback;
  const d = new Date(s);
  return isNaN(d.getTime()) ? fallback : d;
}

export default async function DashboardPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const now = new Date();

  // Default: últimos 30 días
  const defaultTo = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  const defaultFrom = new Date(defaultTo.getTime() - 29 * 24 * 60 * 60 * 1000);
  defaultFrom.setHours(0, 0, 0, 0);

  const from = parseDate(sp.from, defaultFrom);
  const to = parseDate(sp.to, defaultTo);
  to.setHours(23, 59, 59, 999);

  const destFilter = sp.dest && sp.dest !== "todos" ? sp.dest : undefined;
  const statusFilter = sp.status && sp.status !== "todos" ? sp.status : undefined;

  // Filtramos por FECHA DE CREACIÓN de la reserva (createdAt), no por la fecha
  // de ingreso al estacionamiento. Así el operador ve las reservas que
  // entraron en el período — incluidas las que son para viajar a futuro
  // (ej: reservas de julio cargadas en junio). Filtrar por startDate escondía
  // todas las reservas con fecha de viaje futura.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = { createdAt: { gte: from, lte: to } };
  if (destFilter) where.destination = destFilter;
  if (statusFilter) where.status = statusFilter;
  else where.status = { notIn: [...UNPAID_STATUSES] };

  const [aeroRows, destinations] = await Promise.all([
    prisma.aeroparqueReservation.findMany({ where, orderBy: { createdAt: "desc" } }),
    listActiveDestinations(),
  ]);

  const reservations: ReservationRow[] = aeroRows.map((r) => ({
    id: r.id,
    destination: r.destination,
    serviceType: r.serviceType,
    startDate: r.startDate,
    endDate: r.endDate,
    price: r.price,
    status: r.status,
    createdAt: r.createdAt,
    rawEmailBody: r.rawEmailBody,
  }));

  // Período anterior para deltas
  const prev = previousRange(from, to);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prevWhere: any = { createdAt: { gte: prev.from, lte: prev.to } };
  if (destFilter) prevWhere.destination = destFilter;
  if (statusFilter) prevWhere.status = statusFilter;
  else prevWhere.status = { notIn: [...UNPAID_STATUSES] };
  const prevRows = await prisma.aeroparqueReservation.findMany({ where: prevWhere });
  const prevReservations: ReservationRow[] = prevRows.map((r) => ({
    id: r.id,
    destination: r.destination,
    serviceType: r.serviceType,
    startDate: r.startDate,
    endDate: r.endDate,
    price: r.price,
    status: r.status,
    createdAt: r.createdAt,
    rawEmailBody: r.rawEmailBody,
  }));

  const currKPIs = computeKPIs(reservations, now);
  const prevKPIs = computeKPIs(prevReservations, now);
  const kpis = withDelta(currKPIs, prevKPIs);

  const labels = Object.fromEntries(destinations.map((d) => [d.slug, d.shortLabel]));
  const byDay = groupByDay(reservations, "start");
  const byCreatedDay = groupByDay(reservations, "created", { from, to });
  const byDest = groupByDestination(reservations, labels);

  // Lista de reservas del período: fecha/hora de creación en hora argentina.
  const recent: RecentReservation[] = aeroRows.map((r) => ({
    id: r.id,
    code: r.externalOrderId,
    createdLabel: formatDateTime(r.createdAt),
    destinationLabel: labels[r.destination ?? ""] ?? r.destination ?? "—",
    serviceLabel: getServiceTypeLabel(r.serviceType),
    startLabel: `${formatDate(r.startDate)}${r.checkInTime ? ` ${r.checkInTime} hs` : ""}`,
    price: r.paidAmount ?? r.price,
    statusLabel: getStatusLabel(r.status),
    origin: getReservationOrigin(r),
  }));

  // Reservas y facturación por origen (mismo período y filtros que arriba).
  const originMap = new Map<string, { label: string; count: number; revenue: number }>();
  for (const r of recent) {
    const e = originMap.get(r.origin.key) ?? { label: r.origin.label, count: 0, revenue: 0 };
    e.count += 1;
    e.revenue += r.price ?? 0;
    originMap.set(r.origin.key, e);
  }
  const byOrigin = Array.from(originMap.values()).sort((a, b) => b.count - a.count);

  return (
    <DashboardView
      kpis={kpis}
      byDay={byDay}
      byCreatedDay={byCreatedDay}
      byDest={byDest}
      destinations={destinations.map((d) => ({ slug: d.slug, label: d.shortLabel }))}
      from={from.toISOString().slice(0, 10)}
      to={to.toISOString().slice(0, 10)}
      destFilter={sp.dest || "todos"}
      statusFilter={sp.status || "todos"}
      recent={recent}
      byOrigin={byOrigin}
    />
  );
}
