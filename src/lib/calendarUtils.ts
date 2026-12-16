import { CalendarioEvento } from "@/types/database.types";

export const CALENDAR_MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

export const CALENDAR_WEEKDAYS = [
  "Lun",
  "Mar",
  "Mié",
  "Jue",
  "Vie",
  "Sáb",
  "Dom",
] as const;

/** Roles con permiso de gestión y visibilidad completa del calendario institucional */
export function isCalendarManagerRole(rol?: string | null): boolean {
  const clean = String(rol || "").trim().toLowerCase();
  return clean === "admin" || clean === "directora" || clean === "rectorado";
}

/**
 * Regla fail-closed de visibilidad:
 * - directora / admin / rectorado ven todos los eventos.
 * - docente ve únicamente los eventos con `tipo_audiencia === 'todos'`
 *   o donde su `profileId` esté incluido en `destinatarios_ids`.
 * - cualquier otro caso o perfil sin resolver retorna [].
 */
export function filterVisibleCalendarEvents(
  events: CalendarioEvento[],
  rol?: string | null,
  profileId?: string | null
): CalendarioEvento[] {
  if (isCalendarManagerRole(rol)) {
    return events;
  }

  const cleanRole = String(rol || "").trim().toLowerCase();
  if (cleanRole !== "docente") {
    return [];
  }

  return events.filter((ev) => {
    if (ev.tipo_audiencia === "todos") return true;
    if (ev.tipo_audiencia === "grupo") {
      return (
        Boolean(profileId) &&
        Array.isArray(ev.destinatarios_ids) &&
        ev.destinatarios_ids.includes(profileId!)
      );
    }
    return false;
  });
}

/** Ordena eventos cronológicamente por `fecha` y luego `hora_inicio` */
export function sortCalendarEvents(events: CalendarioEvento[]): CalendarioEvento[] {
  return [...events].sort((a, b) => {
    const dateCmp = String(a.fecha || "").localeCompare(String(b.fecha || ""));
    if (dateCmp !== 0) return dateCmp;
    return String(a.hora_inicio || "99:99").localeCompare(
      String(b.hora_inicio || "99:99")
    );
  });
}

/** Formatea `YYYY-MM-DD` sin desfases de zona horaria (ej. "04 Dic 2026") */
export function formatEventDateLabel(isoDate: string): string {
  const parts = String(isoDate || "").split("-");
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = parts[2].padStart(2, "0");
  const monthShort = (CALENDAR_MONTHS[monthIdx] || "").slice(0, 3);
  return `${day} ${monthShort} ${year}`;
}

/** Formatea `HH:mm:ss` o `HH:mm` a `HH:mm` */
export function formatEventTimeLabel(hora?: string | null): string {
  if (!hora) return "";
  return String(hora).slice(0, 5);
}

/** Devuelve la fecha local actual en formato `YYYY-MM-DD` */
export function getTodayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Genera celdas (lunes a domingo) para la cuadrícula de un mes (month: 0-11) */
export function buildMonthGrid(
  year: number,
  month: number
): ({ day: number; iso: string } | null)[] {
  const firstDay = new Date(year, month, 1);
  // getDay(): 0=Dom..6=Sáb -> convertimos a 0=Lun..6=Dom
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: ({ day: number; iso: string } | null)[] = [];

  for (let i = 0; i < startOffset; i++) {
    cells.push(null);
  }
  const monthStr = String(month + 1).padStart(2, "0");
  for (let day = 1; day <= daysInMonth; day++) {
    const dayStr = String(day).padStart(2, "0");
    cells.push({
      day,
      iso: `${year}-${monthStr}-${dayStr}`,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function parseEventDescription(rawDesc?: string | null): {
  text: string;
  imageUrl: string | null;
} {
  const raw = String(rawDesc || "");
  const match = raw.match(/\[IMG:(https?:\/\/[^\]\s]+)\]/i);
  const imageUrl = match ? match[1].trim() : null;
  const text = raw.replace(/\n?\[IMG:https?:\/\/[^\]\s]+\]/gi, "").trim();
  return { text, imageUrl };
}

export function buildEventDescriptionWithImage(
  text: string,
  imageUrl?: string | null
): string | null {
  const cleanText = text.trim();
  const cleanImg = (imageUrl || "").trim();
  if (!cleanText && !cleanImg) return null;
  if (!cleanImg) return cleanText;
  if (!cleanText) return `[IMG:${cleanImg}]`;
  return `${cleanText}\n[IMG:${cleanImg}]`;
}

export function to24HourTime(
  hour12: string,
  minute: string,
  period: "AM" | "PM"
): string {
  const h = Number(hour12);
  if (!hour12 || !Number.isFinite(h) || h < 1 || h > 12) return "";
  const m = Number(minute);
  const safeMin = Number.isFinite(m) && m >= 0 && m <= 59 ? m : 0;
  let h24 = h % 12;
  if (period === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${String(safeMin).padStart(2, "0")}`;
}

export function from24HourTime(hhmm?: string | null): {
  hour12: string;
  minute: string;
  period: "AM" | "PM";
} {
  const match = String(hhmm || "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return { hour12: "", minute: "00", period: "AM" };
  const h24 = Number(match[1]);
  const m = Number(match[2]);
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour12: String(h12).padStart(2, "0"),
    minute: String(m).padStart(2, "0"),
    period,
  };
}
