"use client";

import { useState } from "react";

/**
 * Campo de fecha que siempre se lee dd-mm-aaaa.
 *
 * El <input type="date"> nativo dibuja la fecha según el idioma del navegador:
 * en un Chrome en inglés sale mm/dd/aaaa (12/07/2026 = 7 de diciembre) y se
 * presta a confusión. Acá el texto lo escribimos nosotros y el input nativo
 * queda invisible encima, sólo para abrir el calendario. El valor sigue siendo
 * el mismo AAAA-MM-DD de siempre, así que formularios y APIs no cambian.
 */
type Props = {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  name?: string;
  min?: string;
  max?: string;
  className?: string;
  "aria-label"?: string;
};

export function formatDdMmAaaa(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}

export default function DateInput({ value, defaultValue, onChange, name, min, max, className, ...rest }: Props) {
  const [inner, setInner] = useState(defaultValue ?? "");
  const current = value !== undefined ? value : inner;
  const shown = formatDdMmAaaa(current);

  return (
    <div className="relative">
      <div className={`${className ?? ""} pointer-events-none select-none tabular-nums`} aria-hidden="true">
        <span className={shown ? "" : "text-brand-300"}>{shown || "dd-mm-aaaa"}</span>
      </div>
      <input
        type="date"
        name={name}
        min={min}
        max={max}
        value={current}
        aria-label={rest["aria-label"]}
        onChange={(e) => {
          if (value === undefined) setInner(e.target.value);
          onChange?.(e.target.value);
        }}
        onClick={(e) => {
          try {
            (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
          } catch {
            /* algunos navegadores no lo permiten: queda el comportamiento nativo */
          }
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
}
