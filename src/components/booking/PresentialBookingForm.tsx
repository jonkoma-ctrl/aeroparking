"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Calendar,
  Car,
  Plane,
  Ship,
  Bus,
  Train,
  User,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Phone,
  Copy,
  AlertCircle,
  RotateCcw,
  Clock,
} from "lucide-react";
import {
  presentialReservationSchema,
  type PresentialReservationInput,
} from "@/lib/validations";
import { CONTACT, MIN_ADVANCE_HOURS, CRUISE_TERMINAL } from "@/lib/constants";
import { formatPrice } from "@/lib/utils";
import { CarPicker } from "./CarPicker";
import { decodePrefill } from "@/lib/booking-prefill";
import type { Destino } from "@/lib/pricing";
import type { DestinationMeta } from "@/lib/destinos";
import { webServiceTypeFor } from "@/lib/web-tariff";

import { readAttribution } from "@/lib/attribution";
import { readGaIds } from "@/lib/ga-cookies";
import { readMetaIds } from "@/lib/meta-cookies";
import { trackWidgetEvent } from "@/lib/analytics";
import { cleanBusinessName, formatCuit, isValidBusinessName, isValidCuit } from "@/lib/invoice";
import DateInput from "@/components/ui/DateInput";

// Mapeo iconKey (DB) → componente Lucide
const ICON_BY_KEY: Record<string, typeof Plane> = {
  plane: Plane,
  ship: Ship,
  bus: Bus,
  car: Car,
  train: Train,
};

// Mapeo accentColor (DB) → Tailwind class
const ACCENT_BY_COLOR: Record<string, string> = {
  blue: "text-blue-600",
  sky: "text-sky-600",
  violet: "text-violet-600",
  amber: "text-amber-600",
  emerald: "text-emerald-600",
  rose: "text-rose-600",
  indigo: "text-indigo-600",
};

type DbServiceType = "drop_go" | "larga_estadia" | "cruceros";

interface Props {
  destino: Destino;
  /// Service type por defecto. Para Aeroparque y Ezeiza usamos "larga_estadia"
  /// (el cliente deja el auto en BA Ferial (ex Costa Salguero), lo trasladamos al aeropuerto).
  /// Para Puerto, "cruceros".
  defaultServiceType?: DbServiceType;
  /// Meta dinámica desde DB. Si se pasa, sobrescribe los defaults hardcoded.
  destinationMeta?: DestinationMeta;
  /// Contenido opcional renderizado arriba del header (ej: picker de destino).
  headerSlot?: React.ReactNode;
  /// Llegó con el destino elegido (anuncio o link directo): encabezado corto
  /// para que las fechas queden a la vista sin scrollear en el celular.
  compact?: boolean;
  /// Si viene, muestra el link chico "Cambiar destino".
  onChangeDestination?: () => void;
}

interface FormState {
  // Step 1 — Fechas
  startDate: string;
  checkInTime: string;
  endDate: string;
  arrivalTime: string;
  passengers: string;

  // Step 2 — Vehículo
  licensePlate: string;
  carBrand: string;
  carModel: string;

  // Step 3 — Vuelo / crucero
  departureAirline: string;
  departureFlight: string;
  arrivalAirline: string;
  arrivalFlight: string;
  arrivalTerminal: "" | "nacional" | "internacional";
  cruiseLine: string;
  terminal: string;

  // Step 4 — Contacto
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  notes: string;
  wantsInvoiceA: boolean;
  invoiceCuit: string;
  invoiceBusinessName: string;
}

const initialState: FormState = {
  startDate: "",
  checkInTime: "",
  endDate: "",
  arrivalTime: "",
  passengers: "1",
  licensePlate: "",
  carBrand: "",
  carModel: "",
  departureAirline: "",
  departureFlight: "",
  arrivalAirline: "",
  arrivalFlight: "",
  arrivalTerminal: "",
  cruiseLine: "",
  terminal: CRUISE_TERMINAL.name, // única terminal: va fija
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  notes: "",
  wantsInvoiceA: false,
  invoiceCuit: "",
  invoiceBusinessName: "",
};

const destinoMeta: Record<Destino, { label: string; icon: typeof Plane; accentColor: string; tripLabel: string }> = {
  aeroparque: {
    label: "Aeroparque Jorge Newbery",
    icon: Plane,
    accentColor: "text-blue-600",
    tripLabel: "vuelo",
  },
  ezeiza: {
    label: "Aeropuerto de Ezeiza",
    icon: Plane,
    accentColor: "text-sky-600",
    tripLabel: "vuelo",
  },
  puerto: {
    label: "Terminal de Cruceros Quinquela Martín",
    icon: Ship,
    accentColor: "text-violet-600",
    tripLabel: "crucero",
  },
};

const STEP_NAMES: Record<number, string> = {
  1: "fechas",
  2: "vehiculo",
  3: "viaje",
  4: "contacto",
  5: "resumen",
};

const STEPS = [
  { id: 1, label: "Fechas", icon: Calendar },
  { id: 2, label: "Vehículo", icon: Car },
  { id: 3, label: "Viaje", icon: Plane },
  { id: 4, label: "Contacto", icon: User },
];

export function PresentialBookingForm({
  destino,
  defaultServiceType,
  destinationMeta,
  headerSlot,
  compact = false,
  onChangeDestination,
}: Props) {
  // Si nos pasan meta de DB, lo usamos; si no, fallback a los defaults hardcoded.
  const meta = destinationMeta
    ? {
        label: destinationMeta.label,
        icon: ICON_BY_KEY[destinationMeta.iconKey] ?? Plane,
        accentColor: ACCENT_BY_COLOR[destinationMeta.accentColor] ?? "text-blue-600",
        tripLabel: destinationMeta.iconKey === "ship" ? "crucero" : "vuelo",
      }
    : destinoMeta[destino];
  const isCruceros = destinationMeta
    ? destinationMeta.iconKey === "ship"
    : destino === "puerto";
  // Misma regla que el freno del panel de tarifas y la alarma (lib/web-tariff).
  const serviceType: DbServiceType =
    defaultServiceType ?? webServiceTypeFor(isCruceros ? "ship" : "plane");

  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>(initialState);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ code: string } | null>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  // Total a pagar (lo calcula el servidor con la misma cuenta con que cobra)
  const [total, setTotal] = useState<number | null>(null);
  const [totalError, setTotalError] = useState(false);
  // Cuánto se ahorra contra el estacionamiento oficial (sólo Aeroparque)
  const [ahorro, setAhorro] = useState<number | null>(null);

  // Total en vivo: apenas hay fechas pedimos el precio al servidor (la misma
  // cuenta con la que se cobra). Sin horas todavía, usamos la misma hora en
  // ingreso y retiro (días enteros) y lo marcamos como aproximado.
  const totalIsApprox = !form.checkInTime || !form.arrivalTime;
  useEffect(() => {
    if (!form.startDate || !form.endDate || form.endDate < form.startDate) {
      setTotal(null);
      setTotalError(false);
      setAhorro(null);
      return;
    }
    let cancelled = false;
    setTotalError(false);
    const qs = new URLSearchParams({
      destination: destino,
      serviceType,
      startDate: form.startDate,
      checkInTime: form.checkInTime || "10:00",
      endDate: form.endDate,
      arrivalTime: form.arrivalTime || "10:00",
    });
    fetch(`/api/reservas/total?${qs}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (typeof d.total === "number" && d.total > 0) setTotal(d.total);
        else setTotalError(true);
        setAhorro(d.ahorro && typeof d.ahorro.monto === "number" ? d.ahorro.monto : null);
      })
      .catch(() => !cancelled && setTotalError(true));
    return () => {
      cancelled = true;
    };
  }, [destino, serviceType, form.startDate, form.checkInTime, form.endDate, form.arrivalTime]);

  // Medición del embudo: cada paso que se ve (incluido el resumen final).
  useEffect(() => {
    trackWidgetEvent({ name: "booking_step_view", destino, step, step_name: STEP_NAMES[step] ?? String(step) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // Si el cliente cambia de destino a mitad del flujo, se conserva todo lo
  // cargado y el paso. Sólo cambian los datos del paso "Viaje" (vuelo vs.
  // crucero): si ya lo había pasado y faltan los del destino nuevo, vuelve ahí.
  const prevDestino = useRef(destino);
  useEffect(() => {
    if (prevDestino.current === destino) return;
    prevDestino.current = destino;
    setErrors({});
    const tripDone = isCruceros
      ? form.cruiseLine.trim().length >= 2 && form.terminal.trim().length > 0
      : !!(form.departureAirline && form.departureFlight && form.arrivalTerminal);
    if (step > 3 && !tripDone) setStep(3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destino]);

  // Fechas que vienen del cotizador de la portada (?prefill=...): no se cargan dos veces.
  useEffect(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get("prefill");
      if (!raw) return;
      const p = decodePrefill(raw);
      if (!p) return;
      setForm((f) => ({
        ...f,
        startDate: f.startDate || String(p.i).slice(0, 10),
        endDate: f.endDate || String(p.r).slice(0, 10),
      }));
    } catch {
      /* sin prefill */
    }
  }, []);

  // Anticipación mínima: 6 h (Jon, 2-dic-2026; antes 12 h). El día mínimo es el de ahora + 6 h.
  const minDate = useMemo(() => {
    const t = new Date(Date.now() + MIN_ADVANCE_HOURS * 60 * 60 * 1000);
    return t.toISOString().split("T")[0];
  }, []);

  function update<K extends keyof FormState>(field: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => {
      if (!e[field]) return e;
      const next = { ...e };
      delete next[field];
      return next;
    });
  }

  function validateStep(currentStep: number): boolean {
    const stepErrors: Record<string, string> = {};

    if (currentStep === 1) {
      if (!form.startDate) stepErrors.startDate = "Seleccioná la fecha de ingreso";
      if (!form.checkInTime) stepErrors.checkInTime = "Indicá la hora de ingreso";
      if (!form.endDate) stepErrors.endDate = "Seleccioná la fecha de retiro";
      if (!form.arrivalTime) stepErrors.arrivalTime = "Indicá la hora de retiro";

      if (form.startDate && form.endDate) {
        const start = new Date(`${form.startDate}T${form.checkInTime || "00:00"}`);
        const end = new Date(`${form.endDate}T${form.arrivalTime || "00:00"}`);
        if (end <= start) {
          stepErrors.endDate = "La fecha de retiro debe ser posterior al ingreso";
        }
        const minStart = new Date(Date.now() + MIN_ADVANCE_HOURS * 60 * 60 * 1000);
        if (start < minStart) {
          stepErrors.startDate =
            `Las reservas online se aceptan con al menos ${MIN_ADVANCE_HOURS} h de anticipación`;
        }
      }
      const pax = Number(form.passengers);
      if (!pax || pax < 1) stepErrors.passengers = "Mínimo 1 pasajero";
      if (pax > 20) stepErrors.passengers = "Máximo 20 pasajeros";
    }

    if (currentStep === 2) {
      const plate = form.licensePlate.replace(/\s+/g, "").toUpperCase();
      if (!plate) stepErrors.licensePlate = "Ingresá la patente";
      else if (!/^[A-Z0-9]{6,8}$/i.test(plate))
        stepErrors.licensePlate = "Formato de patente inválido";
      if (!form.carBrand || form.carBrand.length < 2)
        stepErrors.carBrand = "Ingresá la marca";
      if (!form.carModel) stepErrors.carModel = "Ingresá el modelo";
    }

    if (currentStep === 3) {
      // Step 3 — Datos de viaje son obligatorios (operador lo necesita para
      // coordinar el traslado y manejar demoras).
      if (isCruceros) {
        if (!form.cruiseLine || form.cruiseLine.trim().length < 2)
          stepErrors.cruiseLine = "Indicá la naviera (ej: MSC, Costa, Royal Caribbean)";
        if (!form.terminal || form.terminal.trim().length < 1)
          stepErrors.terminal = "Indicá la terminal de embarque";
      } else {
        if (!form.departureAirline || form.departureAirline.trim().length < 2)
          stepErrors.departureAirline = "Indicá la aerolínea de salida";
        if (!form.departureFlight || form.departureFlight.trim().length < 2)
          stepErrors.departureFlight = "Indicá el número de vuelo de salida";
        // Regreso: alcanza con saber si llega por arribos nacionales o
        // internacionales (la hora ya la da la hora de retiro). Aerolínea y
        // número de vuelo son opcionales (pedido de Jon, 17-12-2026).
        if (!form.arrivalTerminal)
          stepErrors.arrivalTerminal = "Indicá si volvés en un vuelo nacional o internacional";
      }
    }

    if (currentStep === 4) {
      if (!form.firstName || form.firstName.length < 2)
        stepErrors.firstName = "Ingresá tu nombre";
      if (!form.lastName || form.lastName.length < 2)
        stepErrors.lastName = "Ingresá tu apellido";
      if (!form.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
        stepErrors.email = "Email inválido";
      if (!form.phone || form.phone.length < 8)
        stepErrors.phone = "Ingresá tu teléfono / WhatsApp";
      if (form.wantsInvoiceA && !isValidCuit(form.invoiceCuit))
        stepErrors.invoiceCuit = "Revisá el CUIT: tiene 11 números";
      if (form.wantsInvoiceA && !isValidBusinessName(form.invoiceBusinessName))
        stepErrors.invoiceBusinessName = "Ingresá la razón social";
    }

    setErrors(stepErrors);
    const failed = Object.keys(stepErrors);
    if (failed.length > 0) {
      trackWidgetEvent({
        name: "booking_step_error",
        destino,
        step: currentStep,
        step_name: STEP_NAMES[currentStep] ?? String(currentStep),
        fields: failed.sort().join(","),
      });
    }
    return failed.length === 0;
  }

  // Al cambiar de paso volvemos al principio del FORMULARIO (la barra de
  // progreso), no al tope de la página: arriba está la foto y la elección de
  // destino, que ya se eligió.
  function scrollToForm() {
    requestAnimationFrame(() => progressRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function handleNext() {
    if (validateStep(step)) {
      setStep((s) => Math.min(s + 1, STEPS.length + 1));
      scrollToForm();
    }
  }

  function handleBack() {
    setStep((s) => Math.max(s - 1, 1));
    scrollToForm();
  }

  async function handleSubmit() {
    setSubmitError(null);
    setSubmitting(true);

    const payload: PresentialReservationInput = {
      destination: destino,
      serviceType,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      licensePlate: form.licensePlate.replace(/\s+/g, "").toUpperCase(),
      carBrand: form.carBrand.trim(),
      carModel: form.carModel.trim(),
      passengers: Number(form.passengers) || 1,
      startDate: form.startDate,
      checkInTime: form.checkInTime,
      endDate: form.endDate,
      arrivalTime: form.arrivalTime,
      departureAirline: form.departureAirline.trim() || "",
      departureFlight: form.departureFlight.trim() || "",
      arrivalAirline: form.arrivalAirline.trim() || "",
      arrivalFlight: form.arrivalFlight.trim() || "",
      arrivalTerminal: form.arrivalTerminal,
      cruiseLine: form.cruiseLine.trim() || "",
      terminal: form.terminal.trim() || "",
      notes: form.notes.trim() || "",
      wantsInvoiceA: form.wantsInvoiceA,
      invoiceCuit: form.wantsInvoiceA ? form.invoiceCuit.trim() : "",
      invoiceBusinessName: form.wantsInvoiceA ? cleanBusinessName(form.invoiceBusinessName) : "",
    };

    // Validate one more time before sending
    const result = presentialReservationSchema.safeParse(payload);
    if (!result.success) {
      const flat = result.error.flatten().fieldErrors;
      const firstError = Object.values(flat).flat()[0] as string | undefined;
      setSubmitError(firstError || "Revisá los datos del formulario.");
      setSubmitting(false);
      trackWidgetEvent({ name: "booking_submit_error", destino, reason: "validacion" });
      return;
    }

    try {
      const res = await fetch("/api/reservas/presencial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, attribution: readAttribution(), ga: readGaIds(), meta: readMetaIds() }),
      });
      const data = await res.json();

      if (!res.ok) {
        setSubmitError(data.error || "No pudimos crear la reserva. Intentá de nuevo.");
        setSubmitting(false);
        trackWidgetEvent({ name: "booking_submit_error", destino, reason: `http_${res.status}` });
        return;
      }

      if (data.initPoint) {
        // Al checkout de Mercado Pago. Dejamos "submitting" para que no se
        // pueda volver a tocar el botón mientras carga.
        window.location.href = data.initPoint;
        return;
      }
      setSuccess({ code: data.code });
      setSubmitting(false);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (err) {
      console.error(err);
      setSubmitError("Error de conexión. Probá de nuevo en un momento.");
      setSubmitting(false);
      trackWidgetEvent({ name: "booking_submit_error", destino, reason: "conexion" });
    }
  }

  // ─── Success view ──────────────────────────────────────────────────────────
  if (success) {
    return (
      <main className="min-h-[80vh] bg-gradient-to-b from-brand-50/70 via-white to-white py-12 sm:py-20">
        <div className="container-main px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-xl rounded-3xl bg-white p-8 shadow-lg sm:p-12">
            <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
              <CheckCircle2 className="h-9 w-9 text-green-600" />
            </div>
            <h1 className="text-center text-3xl font-extrabold text-brand-900 sm:text-4xl">
              ¡Reserva confirmada!
            </h1>
            <p className="mt-3 text-center text-base text-brand-600">
              Te enviamos un mail con todos los detalles a{" "}
              <strong className="text-brand-900">{form.email}</strong>.
            </p>

            <div className="mt-8 rounded-2xl border border-brand-200 bg-brand-50 p-6 text-center">
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-500">
                Tu código de reserva
              </p>
              <p className="mt-2 text-3xl font-extrabold tracking-widest text-brand-900 sm:text-4xl">
                {success.code}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                    navigator.clipboard.writeText(success.code);
                  }
                }}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-brand-500 transition-colors hover:text-brand-900"
              >
                <Copy className="h-3.5 w-3.5" />
                Copiar código
              </button>
            </div>

            <div className="mt-8 rounded-xl bg-blue-50 p-5 text-sm leading-relaxed text-blue-900">
              <p className="font-semibold">¿Qué sigue?</p>
              <ul className="mt-2 list-disc pl-5 text-blue-800">
                <li>Llegá a BA Ferial (ex Costa Salguero) en la fecha y hora reservada</li>
                <li>Mostrá este código al personal</li>
                <li>Te esperamos con el QR que te llegó por mail</li>
              </ul>
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <Link
                href={`/mi-reserva?order=${success.code}`}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
              >
                Ver mi reserva
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-brand-200 bg-white px-6 py-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50"
              >
                Volver al inicio
              </Link>
            </div>

            <div className="mt-6 border-t border-brand-100 pt-6 text-center text-xs text-brand-500">
              ¿Necesitás ayuda? <br className="sm:hidden" />
              <a href={`tel:+${CONTACT.whatsapp}`} className="font-semibold text-brand-700 hover:underline">
                WhatsApp {CONTACT.phone}
              </a>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // ─── Form view ─────────────────────────────────────────────────────────────
  const showSummary = step === STEPS.length + 1;
  const Icon = meta.icon;
  const showTotal = !!(total || totalError) && !showSummary;

  return (
    <main
      className={`min-h-[80vh] bg-gradient-to-b from-brand-50/70 via-white to-white ${
        compact ? "pt-4" : "pt-8"
      } ${showTotal ? "pb-28" : "pb-8"} sm:py-12`}
    >
      <div className="container-main px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          {headerSlot}
          {/* Header */}
          {compact ? (
            <div className="mb-4">
              <div className="flex items-center justify-between gap-3">
                <div className={`flex min-w-0 items-center gap-2 text-xs font-semibold uppercase tracking-widest ${meta.accentColor}`}>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{meta.label}</span>
                </div>
                {onChangeDestination && (
                  <button
                    type="button"
                    onClick={onChangeDestination}
                    className="shrink-0 text-xs font-medium text-brand-500 underline underline-offset-2 hover:text-brand-900"
                  >
                    Cambiar destino
                  </button>
                )}
              </div>
              <h1 className="mt-1 text-xl font-extrabold text-brand-900 sm:text-3xl">
                Reservá tu estacionamiento + traslado
              </h1>
            </div>
          ) : (
          <div className="mb-6">
            <Link
              href="/"
              className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-500 transition-colors hover:text-brand-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Volver
            </Link>
            <div className={`mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest ${meta.accentColor}`}>
              <Icon className="h-4 w-4" />
              {meta.label}
            </div>
            <h1 className="text-2xl font-extrabold text-brand-900 sm:text-3xl">
              Reservá tu estacionamiento + traslado
            </h1>
            <p className="mt-1 text-sm text-brand-600">
              Pago online con Mercado Pago · Atención 24 horas
            </p>
          </div>
          )}

          {/* Progress */}
          <div
            ref={progressRef}
            className={`scroll-mt-24 rounded-3xl bg-white shadow-soft ring-1 ring-brand-100 ${
              compact ? "mb-4 p-3" : "mb-6 p-4"
            }`}
          >
            <div className="flex items-center justify-between">
              {STEPS.map((s, idx) => {
                const StepIcon = s.icon;
                const isActive = step === s.id;
                const isDone = step > s.id || showSummary;
                return (
                  <div key={s.id} className="flex flex-1 items-center">
                    <div className="flex flex-col items-center">
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition-all ${
                          isDone
                            ? "bg-green-500 text-white"
                            : isActive
                            ? "bg-brand-600 text-white scale-110 shadow-soft"
                            : "bg-brand-100 text-brand-400"
                        }`}
                      >
                        {isDone ? <CheckCircle2 className="h-5 w-5" /> : <StepIcon className="h-4 w-4" />}
                      </div>
                      <span className={`mt-1 hidden text-[10px] font-semibold uppercase tracking-wide sm:block ${isActive ? "text-brand-900" : "text-brand-400"}`}>
                        {s.label}
                      </span>
                    </div>
                    {idx < STEPS.length - 1 && (
                      <div className={`mx-1 h-0.5 flex-1 transition-colors ${step > s.id || showSummary ? "bg-green-500" : "bg-brand-100"}`} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Precio en vivo */}
          {showTotal && (
            <div className="sticky top-20 z-20 mb-4 hidden items-center justify-between gap-3 rounded-3xl bg-white/95 ring-1 ring-brand-100 px-5 py-3 shadow-soft backdrop-blur sm:flex">
              {total ? (
                <>
                  <div className="text-xs leading-tight text-brand-600">
                    {totalIsApprox ? "Total estimado" : "Total"}
                    <span className="block text-[11px] text-brand-400">Bajo techo · traslado ida y vuelta incluido</span>
                    {ahorro ? (
                      <span className="block text-[11px] font-semibold text-green-700">
                        Ahorrás {formatPrice(ahorro)} frente al estacionamiento oficial del aeropuerto
                      </span>
                    ) : null}
                  </div>
                  <div className="font-display text-2xl font-extrabold tabular-nums text-brand-900">{formatPrice(total)}</div>
                </>
              ) : (
                <p className="text-sm text-red-600">No hay tarifa para esas fechas. Escribinos por WhatsApp.</p>
              )}
            </div>
          )}

          {/* Total fijo abajo en el celular (a la derecha queda lugar para el botón de WhatsApp) */}
          {showTotal && (
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-brand-200 bg-white/95 py-3 pl-4 pr-24 shadow-elevated backdrop-blur print:hidden sm:hidden">
              {total ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs leading-tight text-brand-600">
                    {totalIsApprox ? "Total estimado" : "Total"}
                    <span className="block text-[11px] text-brand-400">Bajo techo · traslado incluido</span>
                    {ahorro ? (
                      <span className="block text-[11px] font-semibold text-green-700">
                        Ahorrás {formatPrice(ahorro)} vs. el oficial
                      </span>
                    ) : null}
                  </div>
                  <div className="font-display text-2xl font-extrabold tabular-nums text-brand-900">{formatPrice(total)}</div>
                </div>
              ) : (
                <p className="text-sm text-red-600">No hay tarifa para esas fechas. Escribinos por WhatsApp.</p>
              )}
            </div>
          )}

          {/* Card */}
          <div className="rounded-3xl bg-white p-6 shadow-soft ring-1 ring-brand-100 sm:p-8">
            {/* Step 1: Fechas */}
            {step === 1 && (
              <div className="space-y-5">
                <SectionHeader
                  icon={Calendar}
                  title="¿Cuándo viajás?"
                  description={
                    compact
                      ? ""
                      : "Necesitamos saber tu fecha y hora de ingreso al estacionamiento, y cuándo lo retirás."
                  }
                />
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <Field label="Fecha de ingreso" error={errors.startDate}>
                    <DateInput
                      min={minDate}
                      value={form.startDate}
                      onChange={(v) => update("startDate", v)}
                      className={inputClass(!!errors.startDate)}
                    />
                  </Field>
                  <Field label="Hora de ingreso" error={errors.checkInTime}>
                    <input
                      type="time"
                      value={form.checkInTime}
                      onChange={(e) => update("checkInTime", e.target.value)}
                      className={inputClass(!!errors.checkInTime)}
                    />
                  </Field>
                  <Field label="Fecha de retiro" error={errors.endDate}>
                    <DateInput
                      min={form.startDate || minDate}
                      value={form.endDate}
                      onChange={(v) => update("endDate", v)}
                      className={inputClass(!!errors.endDate)}
                    />
                  </Field>
                  <Field label="Hora de retiro" error={errors.arrivalTime}>
                    <input
                      type="time"
                      value={form.arrivalTime}
                      onChange={(e) => update("arrivalTime", e.target.value)}
                      className={inputClass(!!errors.arrivalTime)}
                    />
                  </Field>
                </div>
                <TrustStrip showFlightDelay={!isCruceros} />
                <Field label="Pasajeros" error={errors.passengers} helpText="Cuántas personas viajan en el vehículo">
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={form.passengers}
                    onChange={(e) => update("passengers", e.target.value)}
                    className={inputClass(!!errors.passengers)}
                  />
                </Field>
              </div>
            )}

            {/* Step 2: Vehículo */}
            {step === 2 && (
              <div className="space-y-5">
                <SectionHeader
                  icon={Car}
                  title="Tu vehículo"
                  description="Para identificarlo cuando llegues a BA Ferial."
                />
                <Field label="Patente" error={errors.licensePlate} helpText="Sin guiones ni espacios — ej. AB123CD">
                  <input
                    type="text"
                    value={form.licensePlate}
                    onChange={(e) => update("licensePlate", e.target.value.toUpperCase())}
                    className={`${inputClass(!!errors.licensePlate)} font-mono uppercase tracking-wider`}
                    maxLength={10}
                  />
                </Field>
                <CarPicker
                  brand={form.carBrand}
                  model={form.carModel}
                  onBrandChange={(v) => update("carBrand", v)}
                  onModelChange={(v) => update("carModel", v)}
                  brandError={errors.carBrand}
                  modelError={errors.carModel}
                  inputClass={inputClass}
                />
              </div>
            )}

            {/* Step 3: Vuelo / crucero */}
            {step === 3 && (
              <div className="space-y-5">
                <SectionHeader
                  icon={Icon}
                  title={isCruceros ? "Datos del crucero" : "Datos del vuelo"}
                  description={
                    isCruceros
                      ? "Necesitamos estos datos para coordinar el traslado a la terminal y reaccionar ante demoras."
                      : "Necesitamos estos datos para coordinar el traslado y avisarte ante cambios en tu vuelo."
                  }
                />

                {isCruceros ? (
                  <>
                    <Field label="Naviera" error={errors.cruiseLine}>
                      <input
                        type="text"
                        value={form.cruiseLine}
                        onChange={(e) => update("cruiseLine", e.target.value)}
                        placeholder="MSC, Costa, Royal Caribbean..."
                        className={inputClass(!!errors.cruiseLine)}
                      />
                    </Field>
                    <div className="rounded-xl bg-brand-50 p-4 text-sm text-brand-800">
                      <p className="font-semibold">Te llevamos a la {CRUISE_TERMINAL.name}</p>
                      <p className="text-brand-600">{CRUISE_TERMINAL.address}</p>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-semibold uppercase tracking-wider text-brand-500">
                      Vuelo de salida
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Aerolínea" error={errors.departureAirline}>
                        <input
                          type="text"
                          value={form.departureAirline}
                          onChange={(e) => update("departureAirline", e.target.value)}
                          placeholder="Aerolíneas Argentinas"
                          className={inputClass(!!errors.departureAirline)}
                        />
                      </Field>
                      <Field label="Número de vuelo" error={errors.departureFlight}>
                        <input
                          type="text"
                          value={form.departureFlight}
                          onChange={(e) => update("departureFlight", e.target.value)}
                          placeholder="AR1234"
                          className={inputClass(!!errors.departureFlight)}
                        />
                      </Field>
                    </div>

                    <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-brand-500">
                      Vuelo de regreso
                    </p>
                    <Field label="¿Llegás por arribos nacionales o internacionales?" error={errors.arrivalTerminal}>
                      <div className="grid grid-cols-2 gap-2" role="radiogroup">
                        {(["nacional", "internacional"] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            role="radio"
                            aria-checked={form.arrivalTerminal === t}
                            onClick={() => update("arrivalTerminal", t)}
                            className={`rounded-xl px-3 py-3 text-sm font-semibold ring-1 transition-colors ${
                              form.arrivalTerminal === t
                                ? "bg-brand-600 text-white ring-brand-600"
                                : "bg-white text-brand-800 ring-brand-200 hover:bg-brand-50"
                            }`}
                          >
                            {t === "nacional" ? "Nacional" : "Internacional"}
                          </button>
                        ))}
                      </div>
                    </Field>
                    <p className="text-xs text-brand-500">
                      La hora de llegada es la hora de retiro que elegiste. Aerolínea y número de vuelo son opcionales.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Aerolínea (opcional)" error={errors.arrivalAirline}>
                        <input
                          type="text"
                          value={form.arrivalAirline}
                          onChange={(e) => update("arrivalAirline", e.target.value)}
                          placeholder="Aerolíneas Argentinas"
                          className={inputClass(!!errors.arrivalAirline)}
                        />
                      </Field>
                      <Field label="Número de vuelo (opcional)" error={errors.arrivalFlight}>
                        <input
                          type="text"
                          value={form.arrivalFlight}
                          onChange={(e) => update("arrivalFlight", e.target.value)}
                          placeholder="AR1235"
                          className={inputClass(!!errors.arrivalFlight)}
                        />
                      </Field>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Step 4: Contacto */}
            {step === 4 && (
              <div className="space-y-5">
                <SectionHeader
                  icon={User}
                  title="¿Quién hace la reserva?"
                  description="Necesitamos cómo contactarte para confirmaciones y avisos."
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nombre" error={errors.firstName}>
                    <input
                      type="text"
                      value={form.firstName}
                      onChange={(e) => update("firstName", e.target.value)}
                      autoComplete="given-name"
                      autoCapitalize="words"
                      className={inputClass(!!errors.firstName)}
                    />
                  </Field>
                  <Field label="Apellido" error={errors.lastName}>
                    <input
                      type="text"
                      value={form.lastName}
                      onChange={(e) => update("lastName", e.target.value)}
                      autoComplete="family-name"
                      autoCapitalize="words"
                      className={inputClass(!!errors.lastName)}
                    />
                  </Field>
                </div>
                <Field label="Email" error={errors.email}>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => update("email", e.target.value)}
                    autoComplete="email"
                    inputMode="email"
                    placeholder="tu@email.com"
                    className={inputClass(!!errors.email)}
                  />
                </Field>
                <Field
                  label="Teléfono / WhatsApp"
                  error={errors.phone}
                  helpText="Te contactamos por aquí ante cualquier cambio"
                >
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => update("phone", e.target.value)}
                    autoComplete="tel"
                    inputMode="tel"
                    placeholder="11 1234 5678"
                    className={inputClass(!!errors.phone)}
                  />
                </Field>
                <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-4">
                  <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-brand-800">
                    <input
                      type="checkbox"
                      checked={form.wantsInvoiceA}
                      onChange={(e) => {
                        update("wantsInvoiceA", e.target.checked);
                        setErrors(({ invoiceCuit: _cuit, invoiceBusinessName: _name, ...rest }) => rest);
                      }}
                      className="h-5 w-5 shrink-0 rounded border-brand-300 accent-brand-600"
                    />
                    Necesito factura A
                  </label>
                  {form.wantsInvoiceA && (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <Field label="CUIT" error={errors.invoiceCuit} helpText="Con o sin guiones">
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={13}
                          value={form.invoiceCuit}
                          onChange={(e) => update("invoiceCuit", e.target.value)}
                          placeholder="30-12345678-9"
                          className={inputClass(!!errors.invoiceCuit)}
                        />
                      </Field>
                      <Field label="Razón social" error={errors.invoiceBusinessName}>
                        <input
                          type="text"
                          autoComplete="organization"
                          maxLength={120}
                          value={form.invoiceBusinessName}
                          onChange={(e) => update("invoiceBusinessName", e.target.value)}
                          placeholder="Empresa S.A."
                          className={inputClass(!!errors.invoiceBusinessName)}
                        />
                      </Field>
                    </div>
                  )}
                </div>
                <Field label="Observaciones" helpText="Opcional — algo que tengamos que saber">
                  <textarea
                    value={form.notes}
                    onChange={(e) => update("notes", e.target.value)}
                    rows={3}
                    className={inputClass(false)}
                    placeholder="Ej: el cierre del baúl está averiado"
                  />
                </Field>
              </div>
            )}

            {/* Step 5 / Summary */}
            {showSummary && (
              <div className="space-y-5">
                <SectionHeader
                  icon={CheckCircle2}
                  title="Revisá tu reserva"
                  description="Confirmá que todos los datos estén correctos antes de enviar."
                />

                <SummarySection title="Destino y fechas">
                  <Row label="Destino" value={meta.label} />
                  <Row
                    label="Ingreso"
                    value={`${form.startDate} ${form.checkInTime}`}
                  />
                  <Row
                    label="Retiro"
                    value={`${form.endDate} ${form.arrivalTime}`}
                  />
                  <Row label="Pasajeros" value={form.passengers} />
                </SummarySection>

                <SummarySection title="Vehículo">
                  <Row label="Patente" value={form.licensePlate} />
                  <Row label="Marca / modelo" value={`${form.carBrand} ${form.carModel}`} />
                </SummarySection>

                {(form.departureAirline ||
                  form.departureFlight ||
                  form.arrivalAirline ||
                  form.arrivalFlight ||
                  form.arrivalTerminal ||
                  form.cruiseLine ||
                  form.terminal) && (
                  <SummarySection title={isCruceros ? "Crucero" : "Vuelo"}>
                    {form.departureAirline && <Row label="Aerolínea salida" value={form.departureAirline} />}
                    {form.departureFlight && <Row label="Vuelo salida" value={form.departureFlight} />}
                    {form.arrivalTerminal && (
                      <Row label="Regreso por" value={form.arrivalTerminal === "nacional" ? "Arribos nacionales" : "Arribos internacionales"} />
                    )}
                    {form.arrivalAirline && <Row label="Aerolínea regreso" value={form.arrivalAirline} />}
                    {form.arrivalFlight && <Row label="Vuelo regreso" value={form.arrivalFlight} />}
                    {form.cruiseLine && <Row label="Naviera" value={form.cruiseLine} />}
                    {form.terminal && <Row label="Terminal" value={form.terminal} />}
                  </SummarySection>
                )}

                <div className="rounded-2xl border-2 border-brand-900 bg-white p-5">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-sm font-semibold uppercase tracking-wide text-brand-600">
                      Total a pagar
                    </span>
                    <span className="font-display text-3xl font-extrabold tabular-nums text-brand-900">
                      {total ? formatPrice(total) : totalError ? "—" : "Calculando…"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-brand-500">
                    Estacionamiento bajo techo en BA Ferial + traslado ida y vuelta.
                  </p>
                  {ahorro ? (
                    <p className="mt-2 text-sm font-semibold text-green-700">
                      Ahorrás {formatPrice(ahorro)} frente al estacionamiento oficial del aeropuerto.
                    </p>
                  ) : null}
                  {totalError && (
                    <p className="mt-2 text-sm text-red-600">
                      No encontramos una tarifa para esas fechas. Escribinos por WhatsApp y te ayudamos.
                    </p>
                  )}
                </div>

                <SummarySection title="Contacto">
                  <Row label="Nombre" value={`${form.firstName} ${form.lastName}`} />
                  <Row label="Email" value={form.email} />
                  <Row label="Teléfono" value={form.phone} />
                  {form.wantsInvoiceA && (
                    <Row
                      label="Factura A"
                      value={`${cleanBusinessName(form.invoiceBusinessName)} · CUIT ${formatCuit(form.invoiceCuit)}`}
                    />
                  )}
                  {form.notes && <Row label="Observaciones" value={form.notes} />}
                </SummarySection>

                <div className="rounded-xl bg-brand-50 p-5 text-sm leading-relaxed text-brand-700">
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-900" />
                    <span>
                      <strong className="text-brand-900">Pagás online con Mercado Pago</strong>{" "}
                      (tarjeta de crédito, débito o dinero en cuenta). Apenas se aprueba
                      te llega el mail con tu código QR.
                    </span>
                  </p>
                  {destinationMeta?.transferCostPerLeg ? (
                    <p className="mt-2 flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-900" />
                      <span>
                        <strong className="text-brand-900">Traslado opcional:</strong>{" "}
                        {formatPrice(destinationMeta.transferCostPerLeg)} por tramo (ida y/o
                        vuelta). Lo coordinás y abonás al dejar el vehículo.
                      </span>
                    </p>
                  ) : (
                    <p className="mt-2 flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-900" />
                      <span>El traslado ida y vuelta está incluido en el precio.</span>
                    </p>
                  )}
                </div>

                {submitError && (
                  <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}
              </div>
            )}

            {/* Navigation */}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-between">
              {step > 1 && !submitting && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-brand-200 bg-white px-6 py-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 sm:w-auto"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Atrás
                </button>
              )}

              <div className="flex-1" />

              {!showSummary ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
                >
                  Siguiente
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting || !total}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-8 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Te llevamos a Mercado Pago...
                    </>
                  ) : (
                    <>
                      {total ? `Pagar ${formatPrice(total)}` : "Ir a pagar"}
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Help block */}
          <div className="mt-6 rounded-xl border border-brand-200 bg-white p-5 text-center text-sm text-brand-600">
            ¿Necesitás ayuda?{" "}
            <a href={`tel:+${CONTACT.whatsapp}`} className="inline-flex items-center gap-1 font-semibold text-brand-900 hover:underline">
              <Phone className="h-3.5 w-3.5" /> WhatsApp {CONTACT.phone}
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}

// ─── Componentes auxiliares ──────────────────────────────────────────────────

/// Señales de confianza pegadas a las fechas. Sólo frases validadas por Jon
/// (26-nov-2026): no sumar otras sin su OK.
function TrustStrip({ showFlightDelay }: { showFlightDelay: boolean }) {
  const items: { icon: typeof Plane | null; text: string }[] = [
    { icon: null, text: "★ 4.8 · +2.000 viajeros" },
    { icon: Bus, text: "Traslado ida y vuelta incluido" },
    { icon: RotateCcw, text: "Cancelás con devolución del 100 % hasta 24 h antes" },
  ];
  if (showFlightDelay) {
    items.push({ icon: Clock, text: "Vuelo demorado: tenés 4 h de tolerancia sin cargo" });
  }
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Por qué reservar con nosotros">
      {items.map(({ icon: ItemIcon, text }) => (
        <li
          key={text}
          className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-medium leading-tight text-green-800 ring-1 ring-green-200"
        >
          {ItemIcon && <ItemIcon className="h-3.5 w-3.5 shrink-0" />}
          {text}
        </li>
      ))}
    </ul>
  );
}

function SectionHeader({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof Plane;
  title: string;
  description: string;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center gap-2">
        <Icon className="h-5 w-5 text-brand-900" />
        <h2 className="text-xl font-bold text-brand-900">{title}</h2>
      </div>
      {description && <p className="text-sm text-brand-500">{description}</p>}
    </div>
  );
}

function Field({
  label,
  error,
  helpText,
  children,
}: {
  label: string;
  error?: string;
  helpText?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-brand-800">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 flex items-center gap-1 text-xs text-red-600">
          <AlertCircle className="h-3 w-3" />
          {error}
        </span>
      ) : helpText ? (
        <span className="mt-1 block text-xs text-brand-400">{helpText}</span>
      ) : null}
    </label>
  );
}

function inputClass(hasError: boolean) {
  return `w-full rounded-xl border px-4 py-3 text-sm text-brand-900 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-900/10 ${
    hasError
      ? "border-red-300 bg-red-50 focus:border-red-500"
      : "border-brand-200 bg-white focus:border-brand-900"
  }`;
}

function SummarySection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-brand-500">{title}</p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="text-brand-500">{label}</span>
      <span className="text-right font-medium text-brand-900">{value}</span>
    </div>
  );
}
