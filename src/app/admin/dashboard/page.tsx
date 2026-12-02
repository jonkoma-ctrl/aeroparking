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
import { DashboardView, type OriginKpi, type RecentReservation } from "@/components/admin/DashboardView";
import { formatDate, formatDateTime, getServiceTypeLabel, getStatusLabel } from "@/lib/utils";
import { getReservationOrigin, ORIGIN_LABELS, type OriginKey } from "@/lib/reservation-origin";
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
    origen?: string;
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

  const [aeroRowsAll, destinations] = await Promise.all([
    prisma.aeroparqueReservation.findMany({ where, orderBy: { createdAt: "desc" } }),
    listActiveDestinations(),
  ]);

  // Filtro por origen: se calcula acá (el origen se deduce, no es columna).
  const originFilter =
    sp.origen && sp.origen in ORIGIN_LABELS ? (sp.origen as OriginKey) : undefined;
  const originOf = (r: (typeof aeroRowsAll)[number]) => getReservationOrigin(r).key;
  const aeroRows = originFilter ? aeroRowsAll.filter((r) => originOf(r) === originFilter) : aeroRowsAll;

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
  const prevRowsAll = await prisma.aeroparqueReservation.findMany({ where: prevWhere });
  const prevRows = originFilter ? prevRowsAll.filter((r) => originOf(r) === originFilter) : prevRowsAll;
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

  // KPIs por origen: mismo período y filtros (menos el de origen, para poder
  // comparar todos), contra el período anterior.
  const originMap = new Map<OriginKey, { count: number; revenue: number; prevCount: number; prevRevenue: number }>();
  const bucket = (k: OriginKey) => {
    const e = originMap.get(k) ?? { count: 0, revenue: 0, prevCount: 0, prevRevenue: 0 };
    originMap.set(k, e);
    return e;
  };
  for (const r of aeroRowsAll) {
    const e = bucket(originOf(r));
    e.count += 1;
    e.revenue += r.paidAmount ?? r.price ?? 0;
  }
  for (const r of prevRowsAll) {
    const e = bucket(originOf(r));
    e.prevCount += 1;
    e.prevRevenue += r.paidAmount ?? r.price ?? 0;
  }
  const pct = (curr: number, prev: number) => (prev > 0 ? Math.round(((curr - prev) / prev) * 100) : null);
  const byOrigin: OriginKpi[] = Array.from(originMap.entries())
    .filter(([, v]) => v.count > 0 || v.prevCount > 0)
    .map(([key, v]) => ({
      key,
      label: ORIGIN_LABELS[key],
      count: v.count,
      share: aeroRowsAll.length ? Math.round((v.count / aeroRowsAll.length) * 100) : 0,
      revenue: v.revenue,
      ticket: v.count ? Math.round(v.revenue / v.count) : 0,
      prevCount: v.prevCount,
      deltaCount: pct(v.count, v.prevCount),
      deltaRevenue: pct(v.revenue, v.prevRevenue),
    }))
    .sort((a, b) => b.count - a.count || b.prevCount - a.prevCount);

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
      originFilter={originFilter ?? "todos"}
      recent={recent}
      byOrigin={byOrigin}
    />
  );
}
