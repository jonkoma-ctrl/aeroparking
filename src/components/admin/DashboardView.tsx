"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts";
import { formatPrice } from "@/lib/utils";
import { ORIGIN_LABELS, type ReservationOrigin } from "@/lib/reservation-origin";
import type { DeltaKPIBlock, DayBucket, DestinationBucket } from "@/lib/dashboard-stats";
import { Calendar, TrendingUp, TrendingDown, Car, AlertTriangle, XCircle } from "lucide-react";

interface Props {
  kpis: DeltaKPIBlock;
  byDay: DayBucket[];
  byCreatedDay: DayBucket[];
  byDest: DestinationBucket[];
  destinations: { slug: string; label: string }[];
  from: string;
  to: string;
  destFilter: string;
  statusFilter: string;
  recent: RecentReservation[];
  byOrigin: OriginKpi[];
  originFilter: string;
}

const DESTINATION_COLORS = ["#3b82f6", "#0ea5e9", "#8b5cf6", "#f59e0b", "#10b981", "#f43f5e"];

const STATUS_OPTIONS = [
  { value: "todos", label: "Todos los estados" },
  { value: "pending", label: "Pendientes" },
  { value: "confirmed", label: "Confirmadas" },
  { value: "checked_in", label: "En sede" },
  { value: "completed", label: "Completadas" },
  { value: "cancelled", label: "Canceladas" },
  { value: "no_show", label: "No show" },
];

export function DashboardView({
  kpis,
  byDay,
  byCreatedDay,
  byDest,
  destinations,
  from,
  to,
  destFilter,
  statusFilter,
  recent,
  byOrigin,
  originFilter,
}: Props) {
  const router = useRouter();
  const [dayMode, setDayMode] = useState<"created" | "start">("created");
  const chartData = (dayMode === "created" ? byCreatedDay : byDay).map((d) => ({
    ...d,
    label: `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`,
  }));
  const busiest = chartData.reduce<(typeof chartData)[number] | null>(
    (best, d) => (d.count > (best?.count ?? 0) ? d : best),
    null,
  );
  const [pendingFrom, setPendingFrom] = useState(from);
  const [pendingTo, setPendingTo] = useState(to);
  const [pendingDest, setPendingDest] = useState(destFilter);
  const [pendingStatus, setPendingStatus] = useState(statusFilter);
  const [pendingOrigin, setPendingOrigin] = useState(originFilter);

  const pieOrigins = byOrigin.filter((o) => o.count > 0);

  function goToOrigin(origin: string) {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (destFilter && destFilter !== "todos") p.set("dest", destFilter);
    if (statusFilter && statusFilter !== "todos") p.set("status", statusFilter);
    if (origin !== "todos") p.set("origen", origin);
    setPendingOrigin(origin);
    router.push(`/admin/dashboard?${p.toString()}`);
  }

  function applyFilters() {
    const p = new URLSearchParams();
    if (pendingFrom) p.set("from", pendingFrom);
    if (pendingTo) p.set("to", pendingTo);
    if (pendingDest && pendingDest !== "todos") p.set("dest", pendingDest);
    if (pendingStatus && pendingStatus !== "todos") p.set("status", pendingStatus);
    if (pendingOrigin && pendingOrigin !== "todos") p.set("origen", pendingOrigin);
    router.push(`/admin/dashboard?${p.toString()}`);
  }

  function exportUrl() {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (destFilter && destFilter !== "todos") p.set("dest", destFilter);
    if (statusFilter && statusFilter !== "todos") p.set("status", statusFilter);
    return `/api/admin/export?${p.toString()}`;
  }

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-brand-900">Dashboard</h1>
        <p className="text-sm text-brand-500">
          Resumen de {from} a {to}
          {destFilter !== "todos" && ` · destino: ${destFilter}`}
          {statusFilter !== "todos" && ` · estado: ${statusFilter}`}
          {originFilter !== "todos" && ` · origen: ${byOrigin.find((o) => o.key === originFilter)?.label ?? originFilter}`}
        </p>
      </div>

      {/* Filtros */}
      <div className="mb-6 rounded-xl border border-brand-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-brand-600">Desde</label>
            <input
              type="date"
              value={pendingFrom}
              onChange={(e) => setPendingFrom(e.target.value)}
              className="rounded border border-brand-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-brand-600">Hasta</label>
            <input
              type="date"
              value={pendingTo}
              onChange={(e) => setPendingTo(e.target.value)}
              className="rounded border border-brand-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-brand-600">Destino</label>
            <select
              value={pendingDest}
              onChange={(e) => setPendingDest(e.target.value)}
              className="rounded border border-brand-200 px-3 py-2 text-sm"
            >
              <option value="todos">Todos</option>
              {destinations.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-brand-600">Estado</label>
            <select
              value={pendingStatus}
              onChange={(e) => setPendingStatus(e.target.value)}
              className="rounded border border-brand-200 px-3 py-2 text-sm"
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-brand-600">Origen</label>
            <select
              value={pendingOrigin}
              onChange={(e) => setPendingOrigin(e.target.value)}
              className="rounded border border-brand-200 px-3 py-2 text-sm"
            >
              <option value="todos">Todos</option>
              {Object.entries(ORIGIN_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={applyFilters}
            className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
          >
            Aplicar
          </button>
          <a
            href={exportUrl()}
            className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50"
          >
            📥 Exportar CSV
          </a>
        </div>
      </div>

      {/* KPI cards */}
      <div className="mb-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <KpiCard
          label="Reservas en el período"
          value={String(kpis.totalReservations)}
          delta={kpis.deltaReservations}
          icon={Calendar}
        />
        <KpiCard
          label="Facturación"
          value={formatPrice(kpis.totalRevenue)}
          delta={kpis.deltaRevenue}
          icon={TrendingUp}
        />
        <KpiCard
          label="Ticket promedio"
          value={kpis.totalReservations > 0 ? formatPrice(kpis.averageTicket) : "—"}
          delta={kpis.deltaTicket}
          icon={TrendingUp}
        />
        <KpiCard
          label="Autos en sede hoy"
          value={String(kpis.carsOnSite)}
          icon={Car}
          accent="emerald"
        />
        <KpiCard
          label="No-show rate"
          value={`${(kpis.noShowRate * 100).toFixed(1)}%`}
          icon={AlertTriangle}
          accent="amber"
        />
        <KpiCard
          label="Cancelación rate"
          value={`${(kpis.cancelRate * 100).toFixed(1)}%`}
          icon={XCircle}
          accent="rose"
        />
      </div>

      {/* Gráficos */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Reservas por día */}
        <div className="rounded-xl border border-brand-200 bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-brand-900">
              {dayMode === "created" ? "Reservas por día en que se hicieron" : "Reservas por día de ingreso"}
            </h3>
            <div className="inline-flex rounded-lg border border-brand-200 p-0.5 text-xs">
              {([
                ["created", "Día de reserva"],
                ["start", "Día de ingreso"],
              ] as const).map(([mode, text]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDayMode(mode)}
                  className={`rounded-md px-3 py-1 font-medium ${
                    dayMode === mode ? "bg-brand-900 text-white" : "text-brand-600 hover:bg-brand-50"
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>
          {busiest && (
            <p className="-mt-2 mb-3 text-xs text-brand-500">
              Día con más reservas: <strong className="text-brand-900">{busiest.label}</strong> ({busiest.count}
              {busiest.revenue ? `, ${formatPrice(busiest.revenue)}` : ""})
            </p>
          )}
          {chartData.length === 0 ? (
            <p className="py-12 text-center text-sm text-brand-400">Sin datos en el rango.</p>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6b7280" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#6b7280" }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }}
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    formatter={(value: any, name: any) => [
                      name === "revenue" ? formatPrice(Number(value) || 0) : value,
                      name === "revenue" ? "Facturación" : "Reservas",
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="count"
                    stroke="#2563eb"
                    strokeWidth={2}
                    name="Reservas"
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Donut por destino */}
        <div className="rounded-xl border border-brand-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-semibold text-brand-900">Por destino</h3>
          {byDest.length === 0 ? (
            <p className="py-12 text-center text-sm text-brand-400">Sin datos.</p>
          ) : (
            <>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={byDest}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={70}
                      paddingAngle={2}
                    >
                      {byDest.map((_, i) => (
                        <Cell key={i} fill={DESTINATION_COLORS[i % DESTINATION_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      formatter={(value: any) => [`${value} reservas`, ""]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-4 space-y-2 text-sm">
                {byDest.map((d, i) => (
                  <li key={d.destination} className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ background: DESTINATION_COLORS[i % DESTINATION_COLORS.length] }}
                      />
                      <span className="text-brand-700">{d.label}</span>
                    </span>
                    <span className="font-mono text-xs text-brand-500">
                      {d.count} · {d.pct.toFixed(1)}%
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      {/* Tabla revenue por destino */}
      {byDest.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-brand-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-brand-50 text-left text-xs uppercase text-brand-500">
              <tr>
                <th className="px-4 py-3">Destino</th>
                <th className="px-4 py-3 text-right">Reservas</th>
                <th className="px-4 py-3 text-right">%</th>
                <th className="px-4 py-3 text-right">Facturación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {byDest.map((d) => (
                <tr key={d.destination}>
                  <td className="px-4 py-3 font-medium text-brand-900">{d.label}</td>
                  <td className="px-4 py-3 text-right font-mono">{d.count}</td>
                  <td className="px-4 py-3 text-right font-mono text-brand-500">
                    {d.pct.toFixed(1)}%
                  </td>
                  <td className="px-4 py-3 text-right font-mono">{formatPrice(d.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* KPIs por origen: de dónde vinieron las reservas del período */}
      {byOrigin.length > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="overflow-x-auto rounded-xl border border-brand-200 bg-white lg:col-span-2">
          <div className="px-4 pt-4 text-sm font-semibold text-brand-900">
            Por origen <span className="font-normal text-brand-400">· vs. período anterior · tocá uno para filtrar</span>
          </div>
          <table className="mt-2 min-w-full text-sm">
            <thead className="bg-brand-50 text-left text-xs uppercase text-brand-500">
              <tr>
                <th className="px-4 py-3">Origen</th>
                <th className="px-4 py-3 text-right">Reservas</th>
                <th className="px-4 py-3 text-right">% del total</th>
                <th className="px-4 py-3 text-right">Facturación</th>
                <th className="px-4 py-3 text-right">Ticket prom.</th>
                <th className="px-4 py-3 text-right">Reservas vs. ant.</th>
                <th className="px-4 py-3 text-right">Fact. vs. ant.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {byOrigin.map((o) => (
                <tr key={o.key} className={originFilter === o.key ? "bg-brand-50" : "hover:bg-brand-50/60"}>
                  <td className="px-4 py-3 font-medium text-brand-900">
                    <button
                      type="button"
                      onClick={() => goToOrigin(originFilter === o.key ? "todos" : o.key)}
                      className="text-left hover:underline"
                    >
                      {o.label}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right font-mono">{o.count}</td>
                  <td className="px-4 py-3 text-right font-mono text-brand-500">{o.share}%</td>
                  <td className="px-4 py-3 text-right font-mono">{formatPrice(o.revenue)}</td>
                  <td className="px-4 py-3 text-right font-mono">{o.ticket ? formatPrice(o.ticket) : "—"}</td>
                  <td className="px-4 py-3 text-right font-mono">
                    <Delta value={o.deltaCount} prev={o.prevCount} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono">
                    <Delta value={o.deltaRevenue} prev={o.prevCount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Torta por origen */}
        <div className="rounded-xl border border-brand-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-semibold text-brand-900">Origen de las reservas</h3>
          {pieOrigins.length === 0 ? (
            <p className="py-12 text-center text-sm text-brand-400">Sin datos.</p>
          ) : (
            <>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieOrigins}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={70}
                      paddingAngle={2}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      onClick={(d: any) => d?.key && goToOrigin(originFilter === d.key ? "todos" : d.key)}
                      className="cursor-pointer"
                    >
                      {pieOrigins.map((o) => (
                        <Cell key={o.key} fill={originColor(o.key)} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      formatter={(value: any, name: any) => [`${value} reservas`, name]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-4 space-y-2 text-sm">
                {pieOrigins.map((o) => (
                  <li key={o.key} className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full" style={{ background: originColor(o.key) }} />
                      <span className="text-brand-700">{o.label}</span>
                    </span>
                    <span className="font-mono text-xs text-brand-500">
                      {o.count} · {o.share}%
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        </div>
      )}

      {/* Reservas del período: cuándo se hizo cada una y para dónde */}
      <div className="mt-6 overflow-x-auto rounded-xl border border-brand-200 bg-white">
        <div className="px-4 pt-4 text-sm font-semibold text-brand-900">
          Reservas del período ({recent.length})
        </div>
        {recent.length === 0 ? (
          <p className="px-4 py-6 text-sm text-brand-400">No hay reservas en este período.</p>
        ) : (
          <table className="mt-2 min-w-full text-sm">
            <thead className="bg-brand-50 text-left text-xs uppercase text-brand-500">
              <tr>
                <th className="px-4 py-3">Reservada el</th>
                <th className="px-4 py-3">Destino</th>
                <th className="px-4 py-3">Servicio</th>
                <th className="px-4 py-3">Día de ingreso</th>
                <th className="px-4 py-3">Origen</th>
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3 text-right">Precio</th>
                <th className="px-4 py-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {recent.map((r) => (
                <tr key={r.id} className="hover:bg-brand-50/60">
                  <td className="whitespace-nowrap px-4 py-3 text-brand-900">{r.createdLabel} hs</td>
                  <td className="px-4 py-3 font-medium text-brand-900">{r.destinationLabel}</td>
                  <td className="px-4 py-3 text-brand-700">{r.serviceLabel}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-brand-700">{r.startLabel}</td>
                  <td className="px-4 py-3 text-brand-700">
                    <div>{r.origin.label}</div>
                    {r.origin.detail && <div className="text-xs text-brand-400">{r.origin.detail}</div>}
                  </td>
                  <td className="px-4 py-3 font-mono">
                    <a href={`/admin/agenda/${r.id}`} className="text-brand-700 hover:underline">
                      {r.code}
                    </a>
                  </td>
                  <td className="px-4 py-3 text-right font-mono">{r.price != null ? formatPrice(r.price) : "—"}</td>
                  <td className="px-4 py-3 text-brand-700">{r.statusLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// Un color fijo por origen, para que no cambie de un período a otro.
const ORIGIN_COLORS: Record<string, string> = {
  google_ads: "#2563eb",
  meta_ads: "#7c3aed",
  google_organico: "#0ea5e9",
  instagram: "#ec4899",
  facebook: "#6366f1",
  whatsapp: "#16a34a",
  mail: "#f59e0b",
  otro_sitio: "#14b8a6",
  otra_campana: "#f97316",
  sin_dato: "#9ca3af",
  aa2000: "#475569",
};
function originColor(key: string): string {
  return ORIGIN_COLORS[key] ?? "#94a3b8";
}

export interface OriginKpi {
  key: string;
  label: string;
  count: number;
  share: number;
  revenue: number;
  ticket: number;
  prevCount: number;
  deltaCount: number | null;
  deltaRevenue: number | null;
}

function Delta({ value, prev }: { value: number | null; prev: number }) {
  if (value === null) return <span className="text-brand-400">{prev === 0 ? "nuevo" : "—"}</span>;
  const tone = value > 0 ? "text-emerald-600" : value < 0 ? "text-rose-600" : "text-brand-500";
  return <span className={tone}>{value > 0 ? "+" : ""}{value}%</span>;
}

export interface RecentReservation {
  id: string;
  code: string;
  createdLabel: string;
  destinationLabel: string;
  serviceLabel: string;
  startLabel: string;
  price: number | null;
  statusLabel: string;
  origin: ReservationOrigin;
}

interface KpiCardProps {
  label: string;
  value: string;
  delta?: number | null;
  icon: React.ComponentType<{ className?: string }>;
  accent?: "default" | "emerald" | "amber" | "rose";
}

function KpiCard({ label, value, delta, icon: Icon, accent = "default" }: KpiCardProps) {
  const accentClass =
    accent === "emerald"
      ? "text-emerald-600 bg-emerald-50"
      : accent === "amber"
      ? "text-amber-600 bg-amber-50"
      : accent === "rose"
      ? "text-rose-600 bg-rose-50"
      : "text-brand-600 bg-brand-50";

  return (
    <div className="rounded-xl border border-brand-200 bg-white p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-brand-500">{label}</p>
          <p className="mt-1 text-2xl font-bold text-brand-900">{value}</p>
        </div>
        <div className={`rounded-lg p-2 ${accentClass}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {delta !== undefined && delta !== null && (
        <p className={`mt-2 text-xs font-medium ${delta >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
          {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}% vs período anterior
        </p>
      )}
      {delta === null && (
        <p className="mt-2 text-xs text-brand-400">Sin datos previos comparables</p>
      )}
    </div>
  );
}
