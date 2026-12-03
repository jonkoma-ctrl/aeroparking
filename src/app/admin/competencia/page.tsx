import type { Metadata } from "next";
import { BRAND_NAME } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatPrice } from "@/lib/utils";
import { reservationTotalFor } from "@/lib/reservation-total";
import { webServiceTypeFor } from "@/lib/web-tariff";
import {
  ESTADIAS,
  difPct,
  mediana,
  precioDe,
  relevamientos,
  type DestinoBench,
  type Estadia,
  type PrecioCompetidor,
} from "@/lib/competencia";

export const metadata: Metadata = {
  title: `Admin — Competencia — ${BRAND_NAME}`,
};

export const dynamic = "force-dynamic";

const DESTINOS: { bench: DestinoBench; label: string; iconKey: string; slugs: string[] }[] = [
  { bench: "aeroparque", label: "Aeroparque", iconKey: "plane", slugs: ["aeroparque"] },
  { bench: "cruceros", label: "Cruceros", iconKey: "ship", slugs: ["puerto", "cruceros"] },
];

const TIPO_LABEL: Record<PrecioCompetidor["tipo"], string> = {
  valet: "Valet",
  autoservicio: "Lo estacionás vos",
  satelite: "Predio + traslado",
};

/** Nuestro total para N días, con la tarifa vigente (misma cuenta que cobra la web). */
async function nuestrosPrecios(slug: string, iconKey: string): Promise<Record<Estadia, number | null>> {
  const serviceType = webServiceTypeFor(iconKey);
  const start = new Date();
  start.setDate(start.getDate() + 10);
  start.setHours(10, 0, 0, 0);
  const out = {} as Record<Estadia, number | null>;
  for (const d of ESTADIAS) {
    const end = new Date(start);
    end.setDate(end.getDate() + d);
    const total = await reservationTotalFor(slug, serviceType, start, end);
    out[d] = total > 0 ? total : null;
  }
  return out;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2026-12-03" -> "3 de diciembre de 2026" (sin pasar por Date, para no correr el día por zona horaria). */
function fechaLarga(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
}

/** El relevamiento corre el día 3 de cada mes: el próximo es el 3 del mes siguiente al último. */
function proximaFecha(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return m === 12 ? `3 de enero de ${a + 1}` : `3 de ${MESES[m]} de ${a}`;
}

function Dif({ v }: { v: number | null }) {
  if (v === null) return null;
  const parejo = Math.abs(v) <= 5;
  const color = parejo ? "text-gray-500" : v > 0 ? "text-green-700" : "text-red-600";
  return (
    <span className={`block text-[11px] font-semibold ${color}`}>
      {v > 0 ? "+" : ""}
      {v} %{parejo ? " · parejo" : ""}
    </span>
  );
}

export default async function AdminCompetenciaPage() {
  const lista = relevamientos();
  const actual = lista[0] ?? null;

  const activos = await prisma.destination.findMany({ select: { slug: true, iconKey: true } });
  const bloques = await Promise.all(
    DESTINOS.map(async (d) => {
      const dest = activos.find((a) => d.slugs.includes(a.slug));
      const nuestros = dest ? await nuestrosPrecios(dest.slug, dest.iconKey) : null;
      const items = (actual?.items ?? []).filter((i) => i.destino === d.bench);
      return { ...d, nuestros, items };
    })
  );

  return (
    <div className="section-padding">
      <div className="container-main">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-brand-900">Competencia: precios del mercado</h1>
          <p className="mt-1 text-sm text-brand-500">
            Cuánto cobran los demás por la misma estadía, contra nuestra tarifa de hoy. Se releva una vez por mes.
          </p>
          {actual && (
            <p className="mt-3 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-full border border-brand-100 bg-brand-50 px-3 py-1 text-xs text-brand-700">
              <span>
                <span className="font-semibold">Última actualización:</span> {fechaLarga(actual.fecha)}
              </span>
              <span className="text-brand-400">Próxima: {proximaFecha(actual.fecha)}</span>
            </p>
          )}
          <p className="mt-1 text-xs text-brand-500">
            El porcentaje es cuánto cobra el otro comparado con nosotros: <span className="font-semibold text-green-700">verde (+)</span> = el otro es más caro, nosotros más baratos; <span className="font-semibold text-red-600">rojo (−)</span> = el otro es más barato; <span className="font-semibold text-gray-500">gris</span> = parejo (menos de 5 % de diferencia). Nuestros precios salen de la
            tarifa cargada en <a href="/admin/tarifas" className="underline">Tarifas</a>, con ingreso a las 10:00.
          </p>
        </div>

        {!actual ? (
          <div className="rounded-2xl border border-brand-100 bg-brand-50 py-16 text-center">
            <p className="text-brand-400">Todavía no hay relevamientos cargados.</p>
          </div>
        ) : (
          <div className="space-y-8">
            {bloques.map((b) => {
              const med = Object.fromEntries(
                ESTADIAS.map((d) => [
                  d,
                  mediana(b.items.map((i) => precioDe(i, d)).filter((v): v is number => v !== null)),
                ])
              ) as Record<Estadia, number | null>;
              return (
                <section key={b.bench} className="rounded-2xl border border-brand-100 bg-white p-4 shadow-sm sm:p-6">
                  <h2 className="mb-3 text-lg font-bold text-brand-900">{b.label}</h2>
                  {b.items.length === 0 ? (
                    <p className="text-sm text-brand-400">Sin precios de la competencia en este relevamiento.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] text-sm">
                        <thead>
                          <tr className="border-b border-brand-100 text-left text-xs uppercase tracking-wide text-brand-500">
                            <th className="py-2 pr-3">Quién</th>
                            <th className="py-2 pr-3">Servicio</th>
                            {ESTADIAS.map((d) => (
                              <th key={d} className="py-2 pr-3 text-right">
                                {d} {d === 1 ? "día" : "días"}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-brand-100 bg-brand-50 font-semibold text-brand-900">
                            <td className="py-2 pr-3">KingPark</td>
                            <td className="py-2 pr-3 text-xs font-normal text-brand-600">Predio + traslado ida y vuelta</td>
                            {ESTADIAS.map((d) => (
                              <td key={d} className="py-2 pr-3 text-right">
                                {b.nuestros?.[d] ? formatPrice(b.nuestros[d] as number) : "—"}
                              </td>
                            ))}
                          </tr>
                          {b.items.map((i, idx) => (
                            <tr key={idx} className="border-b border-brand-50 align-top">
                              <td className="py-2 pr-3">
                                <a href={i.fuente} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-900 underline-offset-2 hover:underline">
                                  {i.competidor}
                                </a>
                                <span className="block text-xs text-brand-500">{i.producto}</span>
                              </td>
                              <td className="py-2 pr-3 text-xs text-brand-600">
                                {TIPO_LABEL[i.tipo] ?? i.tipo}
                                {i.incluyeTraslado ? " · con traslado" : " · sin traslado"}
                                {i.cubierto === true ? " · cubierto" : i.cubierto === false ? " · descubierto" : ""}
                                {i.nota ? <span className="mt-0.5 block text-[11px] text-brand-400">{i.nota}</span> : null}
                              </td>
                              {ESTADIAS.map((d) => {
                                const p = precioDe(i, d);
                                return (
                                  <td key={d} className="py-2 pr-3 text-right">
                                    {p ? formatPrice(p) : <span className="text-brand-300">—</span>}
                                    <Dif v={difPct(p, b.nuestros?.[d] ?? null)} />
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                          <tr className="text-xs text-brand-600">
                            <td className="py-2 pr-3 font-semibold" colSpan={2}>
                              Mediana de la competencia
                            </td>
                            {ESTADIAS.map((d) => (
                              <td key={d} className="py-2 pr-3 text-right font-semibold">
                                {med[d] ? formatPrice(med[d] as number) : "—"}
                                <Dif v={difPct(med[d], b.nuestros?.[d] ?? null)} />
                              </td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              );
            })}

            {lista.length > 1 && (
              <section className="rounded-2xl border border-brand-100 bg-white p-4 shadow-sm sm:p-6">
                <h2 className="mb-1 text-lg font-bold text-brand-900">Cómo se movió el mercado</h2>
                <p className="mb-3 text-xs text-brand-500">Mediana de la competencia para 7 días, mes a mes.</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-sm">
                    <thead>
                      <tr className="border-b border-brand-100 text-left text-xs uppercase tracking-wide text-brand-500">
                        <th className="py-2 pr-3">Relevamiento</th>
                        {DESTINOS.map((d) => (
                          <th key={d.bench} className="py-2 pr-3 text-right">
                            {d.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {lista.map((r) => (
                        <tr key={r.fecha} className="border-b border-brand-50">
                          <td className="py-2 pr-3">{r.fecha}</td>
                          {DESTINOS.map((d) => {
                            const m = mediana(
                              r.items
                                .filter((i) => i.destino === d.bench)
                                .map((i) => precioDe(i, 7))
                                .filter((v): v is number => v !== null)
                            );
                            return (
                              <td key={d.bench} className="py-2 pr-3 text-right">
                                {m ? formatPrice(m) : "—"}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
