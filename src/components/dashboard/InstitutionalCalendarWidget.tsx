"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { CalendarioEvento } from "@/types/database.types";
import {
  CALENDAR_MONTHS,
  filterVisibleCalendarEvents,
  formatEventDateLabel,
  formatEventTimeLabel,
  getTodayLocalIso,
  isCalendarManagerRole,
  parseEventDescription,
  sortCalendarEvents,
} from "@/lib/calendarUtils";
import {
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Settings,
  Users,
  Globe,
  UserCheck,
  AlertCircle,
} from "lucide-react";

interface InstitutionalCalendarWidgetProps {
  userRole: string;
  profileId: string;
  roleResolved: boolean;
}

export function InstitutionalCalendarWidget({
  userRole,
  profileId,
  roleResolved,
}: InstitutionalCalendarWidgetProps) {
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth()); // 0..11
  const [viewMode, setViewMode] = useState<"proximos" | "mes">("proximos");
  const [events, setEvents] = useState<CalendarioEvento[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const isManager = isCalendarManagerRole(userRole);
  const todayIso = useMemo(() => getTodayLocalIso(), []);

  useEffect(() => {
    if (!roleResolved) return;

    let cancelled = false;
    async function loadEvents() {
      setLoading(true);
      setLoadError(null);
      try {
        const { data, error } = await (supabase.from("calendario_eventos") as any)
          .select("*")
          .order("fecha", { ascending: true })
          .order("hora_inicio", { ascending: true });

        if (error) throw error;
        if (!cancelled) {
          const raw = (data || []) as CalendarioEvento[];
          setEvents(sortCalendarEvents(raw));
        }
      } catch (err: any) {
        console.error("Error al cargar calendario_eventos:", err);
        if (!cancelled) {
          setLoadError("No se pudieron cargar los eventos institucionales.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadEvents();
    return () => {
      cancelled = true;
    };
  }, [roleResolved]);

  // Aplicación estricta de la regla fail-closed de visibilidad por rol
  const visibleEvents = useMemo(() => {
    if (!roleResolved) return [];
    return filterVisibleCalendarEvents(events, userRole, profileId);
  }, [events, roleResolved, userRole, profileId]);

  const monthPrefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}`;

  const monthEvents = useMemo(
    () => visibleEvents.filter((ev) => String(ev.fecha || "").startsWith(monthPrefix)),
    [visibleEvents, monthPrefix]
  );

  const upcomingEvents = useMemo(
    () => visibleEvents.filter((ev) => String(ev.fecha || "") >= todayIso),
    [visibleEvents, todayIso]
  );

  const displayedEvents = viewMode === "proximos" ? upcomingEvents : monthEvents;

  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
    setViewMode("mes");
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
    setViewMode("mes");
  };

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      {/* Cabecera del widget */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              Calendario y Próximos Eventos
            </h2>
            <p className="text-xs text-slate-500">
              {isManager
                ? "Agenda institucional completa • Visibilidad directiva"
                : "Eventos generales y convocatorias asignadas a tu grupo"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector rápido Próximos vs Por mes */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode("proximos")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === "proximos"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Próximos ({upcomingEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("mes")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === "mes"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {CALENDAR_MONTHS[selectedMonth]} ({monthEvents.length})
            </button>
          </div>

          {/* Filtro rápido por mes y año */}
          <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-1.5 py-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              title="Mes anterior"
              className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              aria-label="Filtrar por mes"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(Number(e.target.value));
                setViewMode("mes");
              }}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer px-1"
            >
              {CALENDAR_MONTHS.map((mName, idx) => (
                <option key={mName} value={idx}>
                  {mName}
                </option>
              ))}
            </select>
            <span className="text-xs font-mono font-bold text-slate-500 px-1">
              {selectedYear}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              title="Mes siguiente"
              className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {isManager && (
            <Link
              href="/dashboard/admin/settings?tab=evaluacion"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 shadow-sm transition-all"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Gestionar en Cronograma</span>
            </Link>
          )}
        </div>
      </div>

      {/* Contenido */}
      {!roleResolved || loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 animate-pulse"
            >
              <div className="h-4 w-24 bg-slate-200 rounded" />
              <div className="h-4 w-3/4 bg-slate-200 rounded" />
              <div className="h-3 w-1/2 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : loadError ? (
        <div className="flex items-center gap-2 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : displayedEvents.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 bg-slate-50/50 text-center">
          <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-xs font-bold text-slate-700">
            {viewMode === "proximos"
              ? "No hay eventos próximos programados."
              : `No hay eventos registrados para ${CALENDAR_MONTHS[selectedMonth]} ${selectedYear}.`}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {isManager
              ? "Puedes agregar nuevos eventos desde Configuración → Cronograma 70/10/20."
              : "Cuando la dirección publique un evento para ti o para todos los docentes, aparecerá aquí."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {displayedEvents.slice(0, 6).map((ev) => {
            const isToday = ev.fecha === todayIso;
            const timeLabel = formatEventTimeLabel(ev.hora_inicio);
            const recipientsCount = Array.isArray(ev.destinatarios_ids)
              ? ev.destinatarios_ids.length
              : 0;
            const parsedDesc = parseEventDescription(ev.descripcion);

            return (
              <div
                key={ev.id}
                className={`p-4 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                  isToday
                    ? "bg-blue-50/50 border-blue-300 shadow-sm"
                    : "bg-slate-50/60 border-slate-200 hover:border-blue-200 hover:bg-white"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-800 bg-blue-100/80 px-2.5 py-0.5 rounded-full">
                      <Calendar className="w-3 h-3" />
                      {formatEventDateLabel(ev.fecha)}
                      {isToday && " • Hoy"}
                    </span>

                    {isManager ? (
                      ev.tipo_audiencia === "todos" ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          <Globe className="w-3 h-3" />
                          Todos los docentes
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                          <Users className="w-3 h-3" />
                          {recipientsCount}{" "}
                          {recipientsCount === 1 ? "docente" : "docentes"}
                        </span>
                      )
                    ) : ev.tipo_audiencia === "todos" ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700">
                        <Globe className="w-3 h-3" />
                        General
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                        <UserCheck className="w-3 h-3" />
                        Para tu grupo
                      </span>
                    )}
                  </div>

                  <h3 className="text-xs font-extrabold text-slate-900 line-clamp-2">
                    {ev.titulo}
                  </h3>

                  {parsedDesc.text && (
                    <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                      {parsedDesc.text}
                    </p>
                  )}

                  {parsedDesc.imageUrl && (
                    <img
                      src={parsedDesc.imageUrl}
                      alt={ev.titulo}
                      className="w-full h-28 object-cover rounded-lg border border-slate-200 mt-1"
                    />
                  )}
                </div>

                {timeLabel && (
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 pt-1 border-t border-slate-200/70">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{timeLabel}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
